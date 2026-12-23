"""Prometheus metrics at GET /metrics (spec 05 §15.1).

Off (404) until METRICS_TOKEN is set; then the scraper must send it as a bearer token. Labels
are route templates, status codes and provider names only: never a user, a patient, a raw URL or
anything clinical. Each app has its own registry, so tests do not share counts.
"""

import hmac
import logging
from collections.abc import Iterator

from fastapi import APIRouter, Request, Response
from prometheus_client import CollectorRegistry, Counter, Histogram
from prometheus_client.core import GaugeMetricFamily
from prometheus_client.exposition import CONTENT_TYPE_LATEST, generate_latest
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

from app.audit.models import WorkerHeartbeat
from app.core.errors import AppError

log = logging.getLogger("app.metrics")

_METHODS = frozenset({"GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"})
_AI_BUCKETS = (0.5, 1, 2, 4, 8, 15, 30, 60)


class WorkerCollector:
    """Read from the database at scrape time: the workers are separate processes."""

    def __init__(self, sessionmaker) -> None:
        self._sessions = sessionmaker

    def describe(self) -> list:
        return []  # do not query the database when registering

    def collect(self) -> Iterator[GaugeMetricFamily]:
        last = GaugeMetricFamily(
            "medicare_worker_last_success_timestamp_seconds",
            "When the worker last finished a round. Alert when it stops moving.",
            labels=["worker"],
        )
        failing = GaugeMetricFamily(
            "medicare_worker_failing", "1 when the latest round failed.", labels=["worker"]
        )
        try:
            with self._sessions() as db:
                rows = db.scalars(select(WorkerHeartbeat)).all()
        except SQLAlchemyError as exc:  # the scrape still answers with the other metrics
            log.warning("worker_metrics_unavailable", extra={"event": type(exc).__name__})
            return
        for row in rows:
            if row.last_tick_at:
                last.add_metric([row.name], row.last_tick_at.timestamp())
            failing.add_metric([row.name], 1 if row.last_error_at else 0)
        yield last
        yield failing


class Metrics:
    def __init__(self, sessionmaker) -> None:
        self.registry = CollectorRegistry()
        self.requests = Counter(
            "medicare_http_requests",
            "Requests answered.",
            ["method", "route", "status"],
            registry=self.registry,
        )
        self.latency = Histogram(
            "medicare_http_request_duration_seconds",
            "Time to answer a request.",
            ["method", "route"],
            registry=self.registry,
        )
        self.ai_requests = Counter(
            "medicare_ai_requests",
            "Calls to AI providers.",
            ["provider", "outcome"],
            registry=self.registry,
        )
        self.ai_latency = Histogram(
            "medicare_ai_request_duration_seconds",
            "Time an AI provider took.",
            ["provider"],
            buckets=_AI_BUCKETS,
            registry=self.registry,
        )
        self.registry.register(WorkerCollector(sessionmaker))

    def http(self, method: str, route: str, status: int, seconds: float) -> None:
        method = method if method in _METHODS else "OTHER"  # clients can invent methods
        self.requests.labels(method, route, str(status)).inc()
        self.latency.labels(method, route).observe(seconds)

    def ai(self, provider: str, ok: bool, seconds: float) -> None:
        self.ai_requests.labels(provider, "ok" if ok else "error").inc()
        self.ai_latency.labels(provider).observe(seconds)


router = APIRouter()


@router.get("/metrics", include_in_schema=False)
def metrics(request: Request) -> Response:
    token = request.app.state.settings.metrics_token
    if not token:
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")
    sent = request.headers.get("authorization", "")
    if not hmac.compare_digest(sent.encode(), f"Bearer {token}".encode()):
        raise AppError(401, "UNAUTHENTICATED", "Authentication is required.")
    return Response(
        generate_latest(request.app.state.metrics.registry), media_type=CONTENT_TYPE_LATEST
    )

"""V3 phase 1 (spec 05 §15.1, §15.8, §5.2.1): error codes, log content, metrics, job queue."""

import ast
import io
import json
import logging
import re
from datetime import UTC, datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.assistant.provider import FailoverProvider, LLMResult, LLMUnavailable
from app.audit.models import WorkerHeartbeat
from app.core.config import Settings
from app.core.error_codes import ERROR_CODES, to_typescript
from app.core.errors import _STATUS_CODES
from app.core.logging import JsonFormatter, configure_logging, redact
from app.jobs import celery_app
from app.jobs.reminders import LOCK_KEY, build_runner
from app.main import create_app
from app.scripts.error_codes import TARGET
from tests.conftest import TEST_DB_URL

APP = Path(__file__).resolve().parents[1] / "app"
TOKEN = "test-" * 6
CODE = re.compile(r"[A-Z]+(?:_[A-Z]+)*")


# ------------------------------------------------------------------------------ error codes
def _codes_in_source() -> set[str]:
    """Upper-case strings given as arguments wherever an error answer is made."""
    found = set(_STATUS_CODES.values())
    for path in APP.rglob("*.py"):
        for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
            if not isinstance(node, ast.Call):
                continue
            name = getattr(node.func, "id", getattr(node.func, "attr", ""))
            if name in ("AppError", "ScanUnavailable", "error_body"):
                found |= {
                    a.value
                    for a in [*node.args, *(k.value for k in node.keywords)]
                    if isinstance(a, ast.Constant)
                    and isinstance(a.value, str)
                    and CODE.fullmatch(a.value)
                }
    return found


def test_every_error_code_is_in_the_catalogue():
    codes = _codes_in_source()
    assert len(codes) > 60  # the scan itself works
    assert codes - set(ERROR_CODES) == set()


def test_the_web_client_has_the_same_catalogue():
    assert TARGET.read_text(encoding="utf-8") == to_typescript(), (
        "run: python -m app.scripts.error_codes"
    )


# ------------------------------------------------------------------------------ log content
@pytest.mark.parametrize(
    ("message", "secret"),
    [
        ("login password=hunter2-hunter2 ok", "hunter2"),
        ('{"api_key": "aaaabbbbaaaa"}', "aaaabbbb"),
        ("GET https://x.example/v1?access_token=abcdef&x=1", "abcdef"),
        ("Authorization: Bearer abcdef.ghijkl", "abcdef"),
        ("connect postgresql+psycopg://medicare:s3cretpw@db:5432/m", "s3cretpw"),
        ("mail to jane.doe@example.com failed", "jane.doe"),
    ],
)
def test_secrets_in_a_log_message_are_masked(message, secret):
    assert secret not in redact(message)


def test_ordinary_log_messages_are_unchanged():
    line = "doses=3 notifications=1 delivered=1 emails=0 calls=0 call_failures=0"
    assert redact(line) == line
    assert redact("llm_provider_failed provider=groq error=groq request failed (HTTP 429).") == (
        "llm_provider_failed provider=groq error=groq request failed (HTTP 429)."
    )


def test_clinical_values_never_reach_the_log_output(alice):
    """Checks the text that is written, at the most talkative level, not the log records."""
    root, out = logging.getLogger(), io.StringIO()
    configure_logging("DEBUG")
    handler = logging.StreamHandler(out)
    handler.setFormatter(JsonFormatter())
    root.addHandler(handler)
    try:
        added = alice.post(
            "/medications",
            json={
                "display_name": "Zyxomycin",
                "strength_text": "250 mg",
                "reason": "for pyrexosis",
            },
        )
        assert added.status_code == 201, added.text
        alice.get("/medications?q=Zyxomycin")
        # Refused input must not be echoed into the log either.
        bad = alice.post("/medications", json={"display_name": ["Zyxomycin"]})
        assert bad.status_code == 422
    finally:
        root.removeHandler(handler)
        configure_logging("INFO")
    text = out.getvalue()
    assert text.count('"message": "request"') == 3
    for value in ("Zyxomycin", "250 mg", "pyrexosis", alice.email, alice.session_cookie):
        assert value not in text


# ------------------------------------------------------------------------------ metrics
def _metrics_app(settings, outbox, **kwargs):
    return create_app(settings.model_copy(update={"metrics_token": TOKEN}), email=outbox, **kwargs)


def _scrape(client, token=TOKEN):
    return client.get("/metrics", headers={"Authorization": f"Bearer {token}"})


def test_metrics_are_hidden_without_a_token_and_locked_with_one(app, settings, outbox):
    assert TestClient(app).get("/metrics").status_code == 404
    client = TestClient(_metrics_app(settings, outbox))
    assert client.get("/metrics").status_code == 401
    assert _scrape(client, "wrong").status_code == 401
    assert _scrape(client).status_code == 200


def test_requests_are_counted_by_route_template(settings, outbox):
    client = TestClient(_metrics_app(settings, outbox))
    record = "4b0c2c3e-0000-4000-8000-000000000000"
    client.get(f"/api/v1/records/{record}?q=diabetes")
    client.request("BREW", "/api/v1/nowhere/patient-name")
    text = _scrape(client).text
    assert (
        'medicare_http_requests_total{method="GET",route="/api/v1/records/{record_id}",'
        'status="401"} 1.0' in text
    )
    assert 'method="OTHER",route="unmatched"' in text
    for leaked in (record, "diabetes", "patient-name", "BREW"):
        assert leaked not in text


def test_a_crash_is_logged_and_counted_as_500(settings, outbox):
    app = _metrics_app(settings, outbox)

    @app.get("/boom")
    def boom():
        raise RuntimeError("patient Jane has pyrexosis")

    client = TestClient(app, raise_server_exceptions=False)
    assert client.get("/boom").status_code == 500
    assert (
        'medicare_http_requests_total{method="GET",route="/boom",status="500"} 1.0'
        in _scrape(client).text
    )


def test_ai_calls_are_counted_per_provider(settings, outbox):
    class Down:
        name = "down"

        def complete(self, **_):
            raise LLMUnavailable("down")

    class Up:
        name = "up"

        def complete(self, **_):
            return LLMResult("ok", "m", "up")

    app = _metrics_app(settings, outbox, llm=FailoverProvider([Down(), Up()]))
    app.state.llm.complete(system="s", user="u", max_tokens=5)
    text = _scrape(TestClient(app)).text
    assert 'medicare_ai_requests_total{outcome="error",provider="down"} 1.0' in text
    assert 'medicare_ai_requests_total{outcome="ok",provider="up"} 1.0' in text


def test_worker_state_is_read_at_scrape_time(settings, outbox, db):
    client = TestClient(_metrics_app(settings, outbox))
    assert "medicare_worker_failing{" not in _scrape(client).text
    now = datetime.now(UTC)
    db.add(WorkerHeartbeat(name="reminders", last_tick_at=now, last_error_at=now, last_error="X"))
    db.commit()
    text = _scrape(client).text
    assert 'medicare_worker_failing{worker="reminders"} 1.0' in text
    assert 'medicare_worker_last_success_timestamp_seconds{worker="reminders"}' in text


def test_a_short_metrics_token_and_a_queue_without_redis_are_refused():
    for bad in ({"metrics_token": "short"}, {"queue_reminders": True, "redis_url": None}):
        with pytest.raises(ValueError):
            Settings(_env_file=None, **bad)


# ------------------------------------------------------------------------------ job queue
def _queue_settings(settings, **extra):
    return settings.model_copy(update={"redis_url": "redis://localhost:1/0", **extra})


def test_reminders_are_scheduled_only_when_the_flag_is_on(settings):
    assert celery_app.make_celery(_queue_settings(settings)).conf.beat_schedule == {}
    on = celery_app.make_celery(_queue_settings(settings, queue_reminders=True))
    entry = on.conf.beat_schedule["reminders"]
    assert entry["task"] in celery_app.celery.tasks
    assert entry["options"]["expires"] == entry["schedule"] == settings.worker_interval_seconds


def test_a_round_beats_and_is_skipped_while_another_runs(settings, db):
    runner = build_runner(settings)
    try:
        with runner.engine.connect() as other:
            other.exec_driver_sql(f"SELECT pg_advisory_lock({LOCK_KEY})")
            assert runner.run() is None
            assert db.get(WorkerHeartbeat, "reminders") is None  # skipped, not finished
            other.exec_driver_sql(f"SELECT pg_advisory_unlock({LOCK_KEY})")
        assert runner.run() is None
        assert db.get(WorkerHeartbeat, "reminders").last_tick_at is not None
    finally:
        runner.engine.dispose()


def test_a_failed_job_reports_the_error_type_and_nothing_else(settings, monkeypatch, db):
    """Celery writes a job's exception and traceback to the log."""

    def explode(*_):
        raise ValueError("patient Jane has pyrexosis")

    monkeypatch.setattr("app.jobs.reminders.tick", explode)
    runner = build_runner(settings)
    monkeypatch.setattr(celery_app, "_runner", runner)
    result = celery_app.celery.tasks["reminders.round"].apply()
    runner.engine.dispose()
    assert result.failed() and str(result.result) == "ValueError"
    assert "Jane" not in result.traceback and "pyrexosis" not in result.traceback
    assert db.get(WorkerHeartbeat, "reminders").last_error == "ValueError"


def test_the_formatter_reduces_exceptions_to_their_type():
    try:
        raise ValueError("patient Jane")
    except ValueError as exc:
        record = logging.LogRecord("x", 40, "f", 1, "failed", (), (type(exc), exc, None))
    line = json.loads(JsonFormatter().format(record))
    assert line["exc_type"] == "ValueError" and "Jane" not in json.dumps(line)
    assert TEST_DB_URL not in json.dumps(line)

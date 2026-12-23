import asyncio
import contextlib
import logging
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.api.deps import SAFE_METHODS
from app.api.v1 import api_v1
from app.assistant.provider import (
    FailoverProvider,
    LLMProvider,
    build_provider,
    outside_companies,
    resolve_specs,
)
from app.assistant.spend import Budget, rules
from app.core.config import Settings, get_settings
from app.core.db import make_engine, make_sessionmaker
from app.core.errors import error_body, install_error_handlers
from app.core.features import CLIENT_UPGRADE_MESSAGE, client_too_old
from app.core.logging import configure_logging, request_id_ctx
from app.core.metrics import Metrics
from app.core.metrics import router as metrics_router
from app.core.ratelimit import build_limiter
from app.core.scanning import FileScanner, build_scanner
from app.discovery.providers import AppointmentProvider, UnsupportedAppointmentProvider
from app.emergency.providers import AmbulanceDispatchProvider, UnsupportedAmbulanceProvider
from app.exports.service import purge_forever
from app.identity.providers import (
    EmailProvider,
    GoogleOAuthProvider,
    HttpGoogleOAuthProvider,
    MemoryEmailProvider,
    SmtpEmailProvider,
)
from app.identity.service import safe_request_id
from app.safety.authenticity import AuthenticityVerifier, UnsupportedVerifier

log = logging.getLogger("app.request")

API_CSP = "default-src 'none'; frame-ancestors 'none'"
API_PREFIX = "/api/v1"


def _route_template(request: Request) -> str:
    """Matched route template (never the raw URL, which can carry query data)."""
    route = request.scope.get("route")
    path = getattr(route, "path", None)
    if path is None:
        return "unmatched"
    # Nested routers may report the path relative to their mount point.
    if request.url.path.startswith(API_PREFIX) and not path.startswith(API_PREFIX):
        return API_PREFIX + path
    return path


@contextlib.asynccontextmanager
async def _lifespan(app: FastAPI):
    """Old data exports are deleted while the server runs, not only when somebody asks for one."""
    task = asyncio.create_task(
        purge_forever(app.state.sessionmaker, app.state.settings.storage_dir)
    )
    yield
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await task


def create_app(
    settings: Settings | None = None,
    email: EmailProvider | None = None,
    google: GoogleOAuthProvider | None = None,
    authenticity: AuthenticityVerifier | None = None,
    llm: LLMProvider | None = None,
    appointments: AppointmentProvider | None = None,
    ambulance: AmbulanceDispatchProvider | None = None,
    scanner: FileScanner | None = None,
) -> FastAPI:
    settings = settings or get_settings()
    configure_logging(settings.log_level)
    app = FastAPI(
        title="MediCare AI API",
        version="0.1.0",
        lifespan=_lifespan,
        docs_url=None if settings.environment == "production" else "/docs",
        redoc_url=None,
        openapi_url=None if settings.environment == "production" else "/openapi.json",
    )

    engine = make_engine(settings.database_url)
    app.state.settings = settings
    app.state.engine = engine
    app.state.sessionmaker = make_sessionmaker(engine)
    app.state.metrics = Metrics(app.state.sessionmaker)
    app.state.limiter = build_limiter(settings.redis_url)
    if settings.environment == "production" and not settings.redis_url:
        logging.getLogger("app.ratelimit").warning(
            "REDIS_URL is not set: rate limits are per process, not shared"
        )
    app.state.email = email or (
        MemoryEmailProvider()
        if settings.email_backend == "memory"
        else SmtpEmailProvider.from_settings(settings)
    )
    app.state.google = google or (
        HttpGoogleOAuthProvider(
            settings.google_client_id, settings.google_client_secret, settings.google_redirect_uri
        )
        if settings.google_enabled
        else None
    )

    # No authoritative source is integrated yet: the default always says "unable to verify".
    app.state.authenticity = authenticity or UnsupportedVerifier()

    # No model unless configured: the assistant then lists matching records itself.
    app.state.llm = llm or build_provider(settings)
    # Empty: AI needs only the consent to use records, as before.
    app.state.ai_companies = (
        outside_companies(settings) if settings.feature_ai_company_consent else ()
    )
    if isinstance(app.state.llm, FailoverProvider):
        app.state.llm.observer = app.state.metrics.ai
        app.state.llm.budget = Budget(
            app.state.sessionmaker, rules(settings, resolve_specs(settings))
        )

    # No clinic booking system is integrated: provider-mode requests fail with "call the clinic".
    app.state.appointments = appointments or UnsupportedAppointmentProvider()

    # No ambulance service is integrated: dispatch requests fail with "call 112", nothing is sent.
    app.state.ambulance = ambulance or UnsupportedAmbulanceProvider()

    # Uploads are scanned only when ClamAV is configured (then a failed scan refuses the upload).
    app.state.scanner = scanner or build_scanner(settings)
    if settings.environment == "production" and app.state.scanner is None:
        logging.getLogger("app.scanning").warning("CLAMAV_HOST is not set: uploads are not scanned")

    install_error_handlers(app)

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        rid = safe_request_id(request.headers.get("x-request-id")) or uuid.uuid4().hex
        request.state.request_id = rid
        token = request_id_ctx.set(rid)
        started = time.perf_counter()

        def finished(status: int) -> None:
            seconds, route = time.perf_counter() - started, _route_template(request)
            app.state.metrics.http(request.method, route, status, seconds)
            log.info(
                "request",
                extra={
                    "method": request.method,
                    "path": route,
                    "status": status,
                    "duration_ms": round(seconds * 1000, 1),
                },
            )

        try:
            # Cookie-session CSRF defence in depth: reject cross-origin state changes outright.
            origin = request.headers.get("origin")
            if (
                request.method not in SAFE_METHODS
                and origin is not None
                and origin.rstrip("/") not in settings.allowed_origins
            ):
                response = JSONResponse(
                    error_body(request, "ORIGIN_NOT_ALLOWED", "Cross-origin request blocked."),
                    status_code=403,
                )
            elif not request.url.path.startswith(
                (f"{API_PREFIX}/auth/", f"{API_PREFIX}/meta/", "/health/")
            ) and client_too_old(
                settings,
                request.headers.get("x-client-platform"),
                request.headers.get("x-client-version"),
            ):
                response = JSONResponse(
                    error_body(request, "CLIENT_UPGRADE_REQUIRED", CLIENT_UPGRADE_MESSAGE),
                    status_code=426,
                )
            else:
                response = await call_next(request)
            response.headers["X-Request-ID"] = rid
            response.headers["X-Content-Type-Options"] = "nosniff"
            response.headers["Referrer-Policy"] = "no-referrer"
            response.headers["Cache-Control"] = "no-store"
            if settings.cookie_secure:  # i.e. served over HTTPS (production requires it)
                response.headers["Strict-Transport-Security"] = (
                    "max-age=31536000; includeSubDomains"
                )
            if not request.url.path.startswith(("/docs", "/openapi")):
                response.headers["Content-Security-Policy"] = API_CSP
            finished(response.status_code)
            return response
        except Exception:
            # The handler that turns this into a 500 runs outside this middleware. Without this
            # line, crashes would be the one kind of answer missing from the log and the metrics.
            finished(500)
            raise
        finally:
            request_id_ctx.reset(token)

    @app.get("/health/live", tags=["health"])
    def live():
        return {"status": "ok"}

    @app.get("/health/ready", tags=["health"])
    def ready():
        try:
            with engine.connect() as conn:
                conn.execute(text("SELECT 1"))
        except Exception:
            return JSONResponse({"status": "unavailable"}, status_code=503)
        return {"status": "ok"}

    app.include_router(metrics_router)
    app.include_router(api_v1)
    return app


def app_factory() -> FastAPI:
    """Uvicorn entrypoint: `uvicorn app.main:app_factory --factory`."""
    return create_app()

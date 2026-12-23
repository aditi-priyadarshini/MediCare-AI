"""Admin System page: what this server is actually running, as facts.

Shows whether a thing is configured and answering. Never returns a secret, a key fragment, a
connection string or a host name, and never counts anything about an individual patient.
"""

import time
from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Request
from pydantic import BaseModel
from sqlalchemy import func, select, text

from app.api.deps import AdminUser, DbDep, SettingsDep
from app.assistant.provider import FailoverProvider
from app.audit.models import WorkerHeartbeat
from app.audit.service import record
from app.core.features import enabled_features
from app.core.ratelimit import RedisRateLimiter
from app.identity.models import MfaCredential, User
from app.records import extract
from app.records.models import HealthRecord

router = APIRouter(prefix="/admin", tags=["admin"])

REMINDER_WORKER = "reminders"


class CheckOut(BaseModel):
    id: str
    label: str
    state: str  # ok | warning | error | off
    detail: str


class SettingOut(BaseModel):
    name: str
    value: str
    note: str | None = None


class SystemOut(BaseModel):
    environment: str
    checked_at: datetime
    checks: list[CheckOut]
    settings: list[SettingOut]
    features: dict[str, bool]


def _check(id_: str, label: str, state: str, detail: str) -> CheckOut:
    return CheckOut(id=id_, label=label, state=state, detail=detail)


def _database(db) -> CheckOut:
    started = time.perf_counter()
    revision = db.scalar(text("SELECT version_num FROM alembic_version"))
    ms = round((time.perf_counter() - started) * 1000, 1)
    return _check("database", "Database", "ok", f"Answered in {ms} ms. Schema version {revision}.")


def _limits(request: Request, settings) -> CheckOut:
    limiter = request.app.state.limiter
    if not isinstance(limiter, RedisRateLimiter):
        return _check(
            "rate_limits",
            "Shared rate limits",
            "warning" if settings.environment == "production" else "off",
            "Redis is not configured. Limits are counted separately in each server process.",
        )
    if limiter.ping():
        return _check("rate_limits", "Shared rate limits", "ok", "Redis is answering.")
    return _check(
        "rate_limits",
        "Shared rate limits",
        "error",
        "Redis is configured but not answering. Limits are per process until it is back.",
    )


def _worker(db, settings) -> CheckOut:
    row = db.get(WorkerHeartbeat, REMINDER_WORKER)
    label = "Reminder worker"
    if row is None or row.last_tick_at is None:
        return _check("worker", label, "error", "It has never run, so no reminders are being sent.")
    age = datetime.now(UTC) - row.last_tick_at
    minutes = int(age.total_seconds() // 60)
    when = "less than a minute ago" if minutes == 0 else f"{minutes} min ago"
    if age > timedelta(seconds=settings.worker_interval_seconds * 3 + 60):
        return _check(
            "worker", label, "error", f"Last finished {when}. Reminders are not going out."
        )
    if row.last_error_at:  # a good round clears it
        return _check("worker", label, "warning", f"The latest round failed ({row.last_error}).")
    return _check("worker", label, "ok", f"Last finished {when}.")


def _scanning(request: Request) -> CheckOut:
    scanner = request.app.state.scanner
    label = "Virus scanning of uploads"
    if scanner is None:
        return _check("file_scan", label, "warning", "Not configured. Uploads are not scanned.")
    if scanner.ping():
        return _check("file_scan", label, "ok", "ClamAV is answering.")
    return _check(
        "file_scan", label, "error", "ClamAV is not answering. Uploads are being refused."
    )


def _ai(request: Request, settings) -> CheckOut:
    llm = request.app.state.llm
    if not isinstance(llm, FailoverProvider):
        return _check("ai", "AI model", "off", "None configured. The assistant lists records only.")
    members = llm.status()
    paused = sum(1 for m in members if m.cooling_down)
    if llm.budget is not None:
        spent = {m.name: llm.budget.spent(m.name) for m in members}
        if stopped := [n for n, s in spent.items() if s.reached]:
            text = f"Monthly cost limit reached, not used: {', '.join(stopped)}."
            return _check("ai", "AI model", "error", text)
        if near := [n for n, s in spent.items() if s.near]:
            text = f"Over 70% of the monthly cost limit: {', '.join(near)}."
            return _check("ai", "AI model", "warning", text)
    if settings.assistant_open_mode:
        return _check(
            "ai",
            "AI model",
            "warning",
            "Open mode is on: answers come from the model, not only from evidence.",
        )
    if paused == len(members):
        return _check("ai", "AI model", "error", "Every provider is paused after failures.")
    return _check(
        "ai",
        "AI model",
        "warning" if paused else "ok",
        f"{len(members)} configured, {paused} paused. Evidence-only mode.",
    )


def _admin_mfa(db, settings) -> CheckOut:
    admins = db.scalar(
        select(func.count()).select_from(User).where(User.role == "admin", User.is_active)
    )
    protected = db.scalar(
        select(func.count())
        .select_from(User)
        .join(MfaCredential, MfaCredential.user_id == User.id)
        .where(User.role == "admin", User.is_active, MfaCredential.enabled_at.is_not(None))
    )
    rule = "Required." if settings.admin_mfa_required else "Not required by this server."
    return _check(
        "admin_mfa",
        "Two-step sign-in for administrators",
        "ok" if protected == admins else "warning",
        f"{protected} of {admins} administrators have it on. {rule}",
    )


@router.get("/system", response_model=SystemOut)
def system(request: Request, admin: AdminUser, db: DbDep, settings: SettingsDep):
    caps = extract.capabilities(settings.tesseract_cmd) if settings.scan_enabled else None
    files, size = db.execute(
        select(func.count(), func.coalesce(func.sum(HealthRecord.file_size), 0)).where(
            HealthRecord.file_key.is_not(None)
        )
    ).one()
    checks = [
        _database(db),
        _worker(db, settings),
        _limits(request, settings),
        _scanning(request),
        _ai(request, settings),
        _admin_mfa(db, settings),
        _check(
            "ocr",
            "Reading scanned documents",
            "ok" if caps and caps.ocr else "off",
            "Tesseract is available."
            if caps and caps.ocr
            else "Photos can't be read on this server. People type the details instead.",
        ),
        _check(
            "calls",
            "Reminder calls",
            "warning" if settings.calls_enabled else "off",
            "On. Experimental: not proven on real devices." if settings.calls_enabled else "Off.",
        ),
        _check(
            "email",
            "Outgoing email",
            "warning" if settings.email_backend == "memory" else "ok",
            "Test mode: messages are kept in memory and never sent."
            if settings.email_backend == "memory"
            else "Mail server configured. Delivery is not checked here.",
        ),
    ]
    values = [
        SettingOut(name="Session length", value=f"{settings.session_ttl_hours} hours"),
        SettingOut(
            name="Email verification",
            value="Required" if settings.require_email_verification else "Not required",
        ),
        SettingOut(name="Google sign-in", value="On" if settings.google_enabled else "Off"),
        SettingOut(
            name="Largest upload", value=f"{settings.max_upload_bytes / (1024 * 1024):g} MB"
        ),
        SettingOut(
            name="Stored files",
            value=f"{files} files, {size / (1024 * 1024):.1f} MB",
            note="Total for the whole server.",
        ),
        SettingOut(
            name="Assistant mode",
            value="Open (prototype)" if settings.assistant_open_mode else "Evidence only",
        ),
        SettingOut(name="Oldest Android app allowed", value=settings.android_min_version),
        SettingOut(name="Latest Android app", value=settings.android_latest_version),
    ]
    record(db, "admin.system_viewed", request, actor_user_id=admin.id, resource_type="system")
    db.commit()
    return SystemOut(
        environment=settings.environment,
        checked_at=datetime.now(UTC),
        checks=checks,
        settings=values,
        features=enabled_features(settings),
    )

"""One round of reminders, shared by the plain worker loop and the job queue.

A PostgreSQL advisory lock keeps two rounds from running at once, whichever of the two started
them. Even without it a round is idempotent, so the lock only saves duplicate work and switching
between loop and queue cannot send a reminder twice.
"""

import logging
from dataclasses import asdict, dataclass
from datetime import UTC, datetime

from sqlalchemy import Engine, text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

from app.admin.system import REMINDER_WORKER
from app.audit.models import WorkerHeartbeat
from app.calls.push import Notifier, PushProvider, build_notifier, build_push_provider
from app.core.config import Settings
from app.core.db import make_engine, make_sessionmaker
from app.identity.providers import EmailProvider, MemoryEmailProvider, SmtpEmailProvider
from app.medications.worker import tick

log = logging.getLogger("app.worker")
LOCK_KEY = 727_001


def beat(sessions, stats: dict | None = None, error: str | None = None) -> None:
    """Record that a round finished (or failed) for the admin System page. Never raises."""
    now = datetime.now(UTC)
    values = (
        {"last_error_at": now, "last_error": error[:120]}
        if error
        else {"last_tick_at": now, "stats": stats or {}, "last_error_at": None, "last_error": None}
    )
    try:
        with sessions() as db:
            db.execute(
                pg_insert(WorkerHeartbeat)
                .values(name=REMINDER_WORKER, **values)
                .on_conflict_do_update(index_elements=["name"], set_=values)
            )
            db.commit()
    except SQLAlchemyError as exc:
        log.error("worker_heartbeat_failed", extra={"event": type(exc).__name__})


@dataclass
class ReminderRunner:
    engine: Engine
    sessions: sessionmaker[Session]
    email: EmailProvider
    push: PushProvider | None
    settings: Settings
    notifier: Notifier | None = None

    def run(self) -> str | None:
        """Runs one round unless another is running. Returns the type of the error, if any."""
        # The lock is held by this connection for the duration of the round.
        with self.engine.connect() as lock_conn:
            if not lock_conn.scalar(text("SELECT pg_try_advisory_lock(:k)"), {"k": LOCK_KEY}):
                lock_conn.rollback()
                return None
            try:
                with self.sessions() as db:
                    stats = tick(
                        db, datetime.now(UTC), self.email, self.settings, self.push, self.notifier
                    )
                summary = (
                    f"doses={stats.doses_created} notifications={stats.notifications_created} "
                    f"delivered={stats.delivered} emails={stats.emails_sent} "
                    f"notices={stats.notices_sent} calls={stats.calls_rung} "
                    f"call_failures={stats.calls_failed}"
                )
                log.info("worker_tick", extra={"event": summary})
                beat(self.sessions, asdict(stats))
                return None
            except Exception as exc:  # the caller goes on with the next round
                name = type(exc).__name__
                log.error("worker_tick_failed", extra={"event": name})
                beat(self.sessions, error=name)
                return name
            finally:
                lock_conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": LOCK_KEY})
                lock_conn.commit()


def build_runner(settings: Settings) -> ReminderRunner:
    engine = make_engine(settings.database_url)
    email = (
        MemoryEmailProvider()
        if settings.email_backend == "memory"
        else SmtpEmailProvider.from_settings(settings)
    )
    return ReminderRunner(
        engine,
        make_sessionmaker(engine),
        email,
        build_push_provider(settings),
        settings,
        build_notifier(settings),
    )

"""Run the reminder worker.

    python -m app.scripts.run_worker            # loop forever (one tick per interval)
    python -m app.scripts.run_worker --once     # a single tick, for cron or debugging

A PostgreSQL advisory lock keeps two workers from ticking at once; even without it a tick is
idempotent, so the lock only saves duplicate work.
"""

import argparse
import logging
import signal
import time
from dataclasses import asdict
from datetime import UTC, datetime

from sqlalchemy import text
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.exc import SQLAlchemyError

from app.admin.system import REMINDER_WORKER
from app.audit.models import WorkerHeartbeat
from app.calls.push import build_push_provider
from app.core.config import get_settings
from app.core.db import make_engine, make_sessionmaker
from app.core.logging import configure_logging
from app.identity.providers import MemoryEmailProvider, SmtpEmailProvider
from app.medications.worker import tick

log = logging.getLogger("app.worker")
LOCK_KEY = 727_001
_stop = False


def _request_stop(*_):
    global _stop
    _stop = True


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


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()

    settings = get_settings()
    configure_logging(settings.log_level)
    engine = make_engine(settings.database_url)
    sessions = make_sessionmaker(engine)
    email = (
        MemoryEmailProvider()
        if settings.email_backend == "memory"
        else SmtpEmailProvider.from_settings(settings)
    )
    push = build_push_provider(settings)
    signal.signal(signal.SIGTERM, _request_stop)
    signal.signal(signal.SIGINT, _request_stop)

    while not _stop:
        # The lock is held by this connection for the duration of the tick.
        with engine.connect() as lock_conn:
            got = lock_conn.execute(
                text("SELECT pg_try_advisory_lock(:k)"), {"k": LOCK_KEY}
            ).scalar()
            if got:
                try:
                    with sessions() as db:
                        stats = tick(db, datetime.now(UTC), email, settings, push)
                    summary = (
                        f"doses={stats.doses_created} notifications={stats.notifications_created} "
                        f"delivered={stats.delivered} emails={stats.emails_sent} "
                        f"calls={stats.calls_rung} call_failures={stats.calls_failed}"
                    )
                    log.info("worker_tick", extra={"event": summary})
                    beat(sessions, asdict(stats))
                except Exception as exc:  # keep the loop alive
                    log.error("worker_tick_failed", extra={"event": type(exc).__name__})
                    beat(sessions, error=type(exc).__name__)
                finally:
                    lock_conn.execute(text("SELECT pg_advisory_unlock(:k)"), {"k": LOCK_KEY})
                    lock_conn.commit()
            else:
                lock_conn.rollback()
        if args.once:
            break
        for _ in range(settings.worker_interval_seconds):
            if _stop:
                break
            time.sleep(1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

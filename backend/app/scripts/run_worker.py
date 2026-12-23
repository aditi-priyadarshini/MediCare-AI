"""Run the reminder worker.

    python -m app.scripts.run_worker            # loop forever (one round per interval)
    python -m app.scripts.run_worker --once     # a single round, for cron or debugging

With QUEUE_REMINDERS=true the job queue runs the rounds (app/jobs) and this loop only waits, so
the flag can be switched without changing which containers exist.
"""

import argparse
import logging
import signal
import time

from sqlalchemy.exc import SQLAlchemyError

from app.core.config import get_settings
from app.core.logging import configure_logging
from app.jobs.reminders import build_runner

log = logging.getLogger("app.worker")
_stop = False


def _request_stop(*_):
    global _stop
    _stop = True


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()

    settings = get_settings()
    configure_logging(settings.log_level)
    runner = build_runner(settings)
    signal.signal(signal.SIGTERM, _request_stop)
    signal.signal(signal.SIGINT, _request_stop)
    if settings.queue_reminders and not args.once:
        log.info("worker_idle", extra={"event": "QUEUE_REMINDERS is on"})

    while not _stop:
        if args.once or not settings.queue_reminders:
            try:
                runner.run()
            except SQLAlchemyError as exc:  # no database: keep the loop alive and try again
                log.error("worker_tick_failed", extra={"event": type(exc).__name__})
        if args.once:
            break
        for _ in range(settings.worker_interval_seconds):
            if _stop:
                break
            time.sleep(1)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""The job queue (ADR-014, ADR-018). Start it with

    celery -A app.jobs.celery_app worker --beat --concurrency 1 --schedule /tmp/celerybeat

Run exactly one process with --beat. Jobs get ids, never patient data: arguments sit in Redis.
"""

import logging

from celery import Celery
from celery.signals import setup_logging, worker_process_init

from app.core.config import Settings, get_settings
from app.core.logging import configure_logging
from app.jobs.reminders import ReminderRunner, build_runner

log = logging.getLogger("app.jobs")


class JobFailed(Exception):  # noqa: N818 - a statement of fact in the logs
    """Carries only the type of the real error. Celery logs a job's exception text and traceback,
    and those can quote patient data (a database error repeats the row it refused)."""


def make_celery(settings: Settings) -> Celery:
    app = Celery("medicare", broker=settings.redis_url, set_as_current=False)
    app.conf.update(
        task_ignore_result=True,
        task_serializer="json",
        accept_content=["json"],
        timezone="UTC",
        broker_connection_retry_on_startup=True,
        task_default_queue="medicare",
        beat_schedule={},
    )
    if settings.queue_reminders:
        interval = settings.worker_interval_seconds
        app.conf.beat_schedule["reminders"] = {
            "task": "reminders.round",
            "schedule": interval,
            # After an outage one round catches up; a backlog of old ones would add nothing.
            "options": {"expires": interval},
        }
    return app


celery = make_celery(get_settings())
_runner: ReminderRunner | None = None


@setup_logging.connect
def _logging(**_) -> None:
    """Our JSON format and content policy instead of Celery's own handlers."""
    configure_logging(get_settings().log_level)


@worker_process_init.connect
def _fresh_connections(**_) -> None:
    global _runner
    _runner = None  # a forked child must not share its parent's database connections


@celery.task(name="reminders.round")
def reminders_round() -> None:
    """No retry: the next round starts within a minute and repeats whatever was missed."""
    global _runner
    if _runner is None:
        _runner = build_runner(get_settings())
    error = _runner.run()
    if error:
        raise JobFailed(error)

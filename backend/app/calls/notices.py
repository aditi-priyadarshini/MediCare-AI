"""Tells a phone that there is something new, also while the app is closed.

A lock screen is not private and the message passes through Google: it says that something is
waiting and never what, for whom or from whom. Turned on by the person on that phone.
"""

import logging
from collections import defaultdict
from datetime import datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.calls.models import Device
from app.calls.push import Notifier, PushError
from app.core.config import Settings
from app.identity.models import User
from app.medications import service as svc
from app.medications.models import DoseLog, Notification, NotificationPreference
from app.medications.preferences import timely

log = logging.getLogger("app.calls.notices")
WINDOW = timedelta(hours=1)  # later than this it is old news
DOSE = ("Medicine time", "Open MediCare AI to see what is due.")
OTHER = ("Something new for you", "Open MediCare AI to see it.")


def _has_own_alarm(device: Device, dose: DoseLog | None) -> bool:
    """The phone already reminds of this dose by itself. A child's dose, or one planned since
    the app was last open, it does not know."""
    return (
        dose is not None
        and dose.patient_user_id == device.user_id
        and device.reminders_synced_at is not None
        and device.reminders_until is not None
        and dose.created_at <= device.reminders_synced_at
        and dose.scheduled_at <= device.reminders_until
    )


def send_notices(db: Session, now: datetime, notifier: Notifier, settings: Settings) -> int:
    """At most one message per phone and round. Commits per person: what went out stays noted."""
    devices: dict = defaultdict(list)
    for d in db.scalars(
        select(Device)
        .join(User, User.id == Device.user_id)
        .where(
            Device.notifications.is_(True),
            Device.revoked_at.is_(None),
            Device.last_seen_at > now - timedelta(days=settings.device_stale_days),
            User.is_active.is_(True),
        )
    ):
        devices[d.user_id].append(d)
    waiting: dict = defaultdict(list)
    for n, dose in db.execute(
        select(Notification, DoseLog)
        .outerjoin(DoseLog, DoseLog.id == Notification.dose_log_id)
        .where(
            Notification.patient_user_id.in_(devices),
            Notification.delivered_at.is_not(None),
            Notification.push_sent_at.is_(None),
            Notification.read_at.is_(None),
            Notification.due_at > now - timedelta(days=1) - WINDOW,  # quiet hours hold back
        )
    ):
        if dose is None or dose.status == "pending":
            waiting[n.patient_user_id].append((n, dose))

    sent = 0
    for user_id, rows in waiting.items():
        prefs = db.scalar(
            select(NotificationPreference).where(NotificationPreference.user_id == user_id)
        )
        doses = {n.id: dose for n, dose in rows}
        items = timely([n for n, _ in rows], prefs, svc.profile_timezone(db, user_id), now, WINDOW)
        reached = failed = False
        for device in devices[user_id]:
            new = [n for n in items if not _has_own_alarm(device, doses[n.id])]
            if not new:
                continue
            title, body = DOSE if any(n.kind == "dose_due" for n in new) else OTHER
            try:
                notifier.send_notice(device.push_token, title, body, int(WINDOW.total_seconds()))
                reached = True
                sent += 1
            except PushError as exc:
                # INVALID_ARGUMENT can also mean a mistake in the message: no reason to forget
                # everybody's phone.
                if exc.permanent and exc.reason != "INVALID_ARGUMENT":
                    device.revoked_at = now
                else:
                    failed = True
                log.warning("notice_failed", extra={"event": exc.reason[:60]})
            except Exception as exc:  # one phone must not stop the round
                failed = True
                log.warning("notice_failed", extra={"event": type(exc).__name__})
        if reached or not failed:  # tried again next round only if no phone could be reached
            for n in items:
                n.push_sent_at = now
        db.commit()
    return sent

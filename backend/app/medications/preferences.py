"""Which reminder emails go out, and when (spec 05 §6.1, §15.7).

Quiet hours never hold back a dose reminder: the patient chose that time, and an email about it
hours later could lead to a dose taken late or twice.
"""

from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.medications.models import Notification, NotificationPreference

CATEGORY = {
    "dose_due": "email_doses",
    "refill_soon": "email_supplies",
    "out_of_stock": "email_supplies",
    "expiring_soon": "email_supplies",
    "expired": "email_supplies",
    "appointment": "email_appointments",
}


def last_quiet_period(now: datetime, tz: str, start: time, end: time) -> tuple[datetime, datetime]:
    """The quiet period that began most recently: its start and its end, which may lie ahead."""
    zone = ZoneInfo(tz)
    today = now.astimezone(zone).date()
    begins = datetime.combine(today, start, zone)
    if begins > now:
        begins = datetime.combine(today - timedelta(days=1), start, zone)
    day = begins.date() if start < end else begins.date() + timedelta(days=1)
    return begins, datetime.combine(day, end, zone)


def to_email(
    items: list[Notification],
    prefs: NotificationPreference | None,
    tz: str,
    now: datetime,
    window: timedelta,
) -> list[Notification]:
    """What to send now. A reminder is emailed within `window` of being due; one from a quiet
    period within `window` of its end, unless it was read in the meantime."""
    if prefs is None:
        return timely(items, None, tz, now, window)
    return timely([n for n in items if getattr(prefs, CATEGORY[n.kind])], prefs, tz, now, window)


def timely(
    items: list[Notification],
    prefs: NotificationPreference | None,
    tz: str,
    now: datetime,
    window: timedelta,
) -> list[Notification]:
    """Recent, and not held back by quiet hours."""
    oldest = now - window
    if prefs is None or prefs.quiet_from is None or prefs.quiet_to is None:
        return [n for n in items if n.due_at > oldest]
    begins, ends = last_quiet_period(now, tz, prefs.quiet_from, prefs.quiet_to)
    out = []
    for n in items:
        if n.kind == "dose_due":
            send = n.due_at > oldest
        elif now < ends:
            send = False
        elif begins <= n.due_at < ends:
            send = ends > oldest and n.read_at is None
        else:
            send = n.due_at > oldest
        if send:
            out.append(n)
    return out

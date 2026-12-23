"""Which reminder emails go out, and quiet hours (spec 05 §6.1, §15.7)."""

import uuid
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select

from app.identity.models import User
from app.medications import worker
from app.medications.models import Notification

URL = "/notifications/preferences"
NIGHT = {"quiet_from": "22:00", "quiet_to": "07:00"}
DAY = datetime(2027, 3, 10, tzinfo=ZoneInfo("Asia/Kolkata"))  # no data of its own on that day


def at(hour: int, minute: int = 0, day: int = 0) -> datetime:
    return DAY + timedelta(days=day, hours=hour, minutes=minute)


@pytest.fixture
def mails(alice, db, outbox, settings):
    """Add a reminder; run the job; count the emails."""
    alice.put("/consents/reminder_email", json={"granted": True})
    owner = db.scalar(select(User.id).where(User.email == "alice@example.com"))

    class Run:
        def due(self, when, kind="refill_soon", **extra):
            db.add(
                Notification(
                    patient_user_id=owner,
                    kind=kind,
                    dedupe_key=str(uuid.uuid4()),
                    title="t",
                    body="b",
                    due_at=when,
                    **extra,
                )
            )
            db.commit()

        def sent(self, now) -> int:
            return worker.tick(db, now, outbox, settings).emails_sent

    return Run()


def test_defaults_and_saving(alice, bob):
    everything = {"email_doses": True, "email_supplies": True, "email_appointments": True}
    assert alice.get(URL).json() == everything | {"quiet_from": None, "quiet_to": None}
    for body in (NIGHT | {"email_supplies": False}, {"email_doses": False}):
        assert alice.put(URL, json=body).status_code == 200
    assert alice.get(URL).json() == everything | {
        "email_doses": False,
        "quiet_from": None,
        "quiet_to": None,
    }
    assert bob.get(URL).json()["email_doses"] is True


@pytest.mark.parametrize(
    "bad",
    [
        {"quiet_from": "22:00"},
        {"quiet_from": "22:00", "quiet_to": "22:00"},
        {"quiet_from": "22:00:30", "quiet_to": "07:00"},
        {"quiet_from": "25:00", "quiet_to": "07:00"},
    ],
)
def test_bad_quiet_hours(alice, bad):
    assert alice.put(URL, json=bad).status_code == 422


def test_only_the_chosen_kinds_are_emailed_but_all_are_listed(alice, mails):
    alice.put(URL, json={"email_supplies": False})
    mails.due(at(12))
    assert mails.sent(at(12, 1)) == 0
    mails.due(at(12), "appointment")
    assert mails.sent(at(12, 2)) == 1


def test_quiet_hours_hold_an_email_until_they_end(alice, mails):
    alice.put(URL, json=NIGHT)
    mails.due(at(23))
    assert mails.sent(at(23, 5)) == 0
    assert mails.sent(at(6, 59, day=1)) == 0
    assert mails.sent(at(7, 0, day=1)) == 1
    assert mails.sent(at(7, 5, day=1)) == 0


def test_a_reminder_read_at_night_is_not_emailed_in_the_morning(alice, mails):
    alice.put(URL, json=NIGHT)
    mails.due(at(23), read_at=at(23, 10))
    assert mails.sent(at(7, 0, day=1)) == 0


def test_quiet_hours_never_hold_a_dose_reminder(alice, mails):
    alice.put(URL, json=NIGHT)
    mails.due(at(23), "dose_due")
    assert mails.sent(at(23, 5)) == 1


def test_quiet_hours_within_one_day(alice, mails):
    alice.put(URL, json={"quiet_from": "13:00", "quiet_to": "15:00"})
    mails.due(at(12, 30))
    mails.due(at(14))
    assert mails.sent(at(12, 40)) == 1
    assert mails.sent(at(14, 30)) == 0
    assert mails.sent(at(15, 1)) == 1


def test_old_reminders_are_not_sent_when_quiet_hours_are_switched_on(alice, mails):
    mails.due(at(10))  # nothing ran for hours, so its hour has passed
    alice.put(URL, json=NIGHT)
    assert mails.sent(at(18)) == 0
    assert mails.sent(at(7, 0, day=1)) == 0

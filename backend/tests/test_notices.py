"""Ordinary notifications to the phone app: who gets one, what it says, and never twice."""

from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import select

from app.calls import service as call_service
from app.calls.models import Device
from app.calls.push import FcmPushProvider, MemoryPushProvider, PushError, build_notifier
from app.identity.models import User
from app.identity.providers import MemoryEmailProvider
from app.medications import worker
from app.medications.models import Notification
from tests.test_medications import add_dose, make_med, make_schedule

TOKEN = "fcm-token-" + "n" * 40
OTHER_TOKEN = "fcm-token-" + "o" * 40
SECRET_NAME = "Secretdrug"


@pytest.fixture
def phone() -> MemoryPushProvider:
    return MemoryPushProvider()


def register(actor, token=TOKEN, **over):
    body = {"platform": "android", "push_token": token, "notifications": True, **over}
    r = actor.post("/devices", json=body)
    assert r.status_code == 201, r.text
    return r.json()


def due_dose(actor, db, minutes_ago=2):
    med = make_med(actor, display_name=SECRET_NAME)
    sched = make_schedule(actor, med["id"], times=["03:17"])
    at = datetime.now(UTC) - timedelta(minutes=minutes_ago)
    return add_dose(db, "alice@example.com", med["id"], sched["id"], at)


def news(db, email="alice@example.com", key="k1", kind="family_change", at=None):
    at = at or datetime.now(UTC)
    user_id = db.scalar(select(User.id).where(User.email == email))
    note = Notification(patient_user_id=user_id, kind=kind, dedupe_key=key, title=SECRET_NAME,
                        body=SECRET_NAME, due_at=at, delivered_at=at)  # fmt: skip
    db.add(note)
    db.commit()
    return note


def tick(db, settings, phone, now=None):
    now = now or datetime.now(UTC)
    return worker.tick(db, now, MemoryEmailProvider(), settings, None, phone).notices_sent


def test_a_due_dose_is_told_once_and_without_the_name(alice, db, settings, phone):
    register(alice)
    due_dose(alice, db)
    assert tick(db, settings, phone) == 1
    assert phone.notices == [(TOKEN, "Medicine time", "Open MediCare AI to see what is due.")]
    assert tick(db, settings, phone) == 0


def test_a_dose_the_phone_has_an_alarm_for_is_not_told_as_well(alice, db, settings, phone):
    due_dose(alice, db)  # known when the app plans its alarms
    until = datetime.now(UTC) + timedelta(days=7)
    register(alice, reminders_until=until.isoformat())
    assert tick(db, settings, phone) == 0
    due_dose(alice, db)  # added elsewhere since: the phone does not know this one
    assert tick(db, settings, phone) == 1


def test_a_dose_after_the_last_alarm_is_told(alice, db, settings, phone):
    due_dose(alice, db)
    register(alice, reminders_until=(datetime.now(UTC) - timedelta(hours=1)).isoformat())
    assert tick(db, settings, phone) == 1


def test_other_news_says_only_that_there_is_some(alice, db, settings, phone):
    register(alice)
    news(db, key="a")
    news(db, key="b", kind="refill_soon")
    assert tick(db, settings, phone) == 1  # one message for both
    assert phone.notices == [(TOKEN, "Something new for you", "Open MediCare AI to see it.")]


def test_nothing_for_old_or_read_news_or_a_removed_phone(alice, db, settings, phone):
    device = register(alice)
    news(db, key="old", at=datetime.now(UTC) - timedelta(hours=2))
    news(db, key="read").read_at = datetime.now(UTC)
    db.commit()
    assert tick(db, settings, phone) == 0
    alice.delete(f"/devices/{device['id']}")
    news(db, key="new")
    assert tick(db, settings, phone) == 0


def test_each_person_only_gets_their_own(alice, bob, db, settings, phone):
    register(alice)
    register(bob, OTHER_TOKEN)
    news(db, "bob@example.com")
    assert tick(db, settings, phone) == 1
    assert phone.notices[0][0] == OTHER_TOKEN


def test_quiet_hours_hold_back_news_until_the_morning(alice, db, settings, phone):
    register(alice)
    # The clock of the test patient is Asia/Kolkata: 23:00 there.
    night = datetime.now(UTC).replace(hour=17, minute=30, second=0, microsecond=0)
    r = alice.put(
        "/notifications/preferences",
        json={"email_doses": True, "email_supplies": True, "email_appointments": True,
              "quiet_from": "22:00", "quiet_to": "07:00"},
    )  # fmt: skip
    assert r.status_code == 200, r.text
    news(db, at=night)
    assert tick(db, settings, phone, night) == 0
    morning = night + timedelta(hours=8, minutes=5)
    db.query(Device).update({"last_seen_at": morning})
    db.commit()
    assert tick(db, settings, phone, morning) == 1


def test_a_dead_token_is_forgotten_and_a_short_failure_is_tried_again(alice, db, settings, phone):
    register(alice)
    news(db)
    phone.fail_with = PushError("UNAVAILABLE")
    assert tick(db, settings, phone) == 0
    phone.fail_with = PushError("INVALID_ARGUMENT", permanent=True)  # maybe our own mistake
    assert tick(db, settings, phone) == 0
    phone.fail_with = None
    assert tick(db, settings, phone) == 1
    news(db, key="k2")
    phone.fail_with = PushError("UNREGISTERED", permanent=True)
    assert tick(db, settings, phone) == 0
    assert alice.get("/devices").json() == []


def test_this_app_is_never_rung(alice, db, settings):
    assert register(alice)["can_ring"] is False
    user_id = db.scalar(select(User.id).where(User.email == "alice@example.com"))
    assert call_service.active_devices(db, user_id, datetime.now(UTC), settings) == []


def test_the_message_to_google_names_nothing(monkeypatch):
    seen = {}

    def post(url, json, headers, timeout):
        seen.update(json)
        return httpx.Response(200)

    monkeypatch.setattr(httpx, "post", post)
    provider = FcmPushProvider.__new__(FcmPushProvider)
    provider.project_id = "p"
    monkeypatch.setattr(provider, "_token", lambda: "t", raising=False)
    provider.send_notice(TOKEN, "T", "B", 3600)
    message = seen["message"]
    assert set(message) == {"token", "notification", "android"}
    assert message["notification"] == {"title": "T", "body": "B"}
    assert message["android"]["notification"]["channel_id"] == "dose-reminders"


def test_a_missing_key_file_does_not_stop_the_worker(settings, tmp_path):
    assert build_notifier(settings) is None
    wrong = {"fcm_project_id": "p", "fcm_service_account_file": str(tmp_path / "none.json")}
    assert build_notifier(settings.model_copy(update=wrong)) is None

"""Appointments after the request: another day, the visit, own notes (spec 05 §4.7, §7.5)."""

import uuid
from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from app.audit.models import AuditLog
from app.discovery.providers import ProviderUnavailable
from app.main import create_app
from app.medications import worker
from app.medications.models import Notification
from tests.test_discovery import admin, book, tomorrow, world  # noqa: F401


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_visits": True, "feature_timeline": True})


class Clinic:
    down = False

    def submit(self, submission):
        if self.down:
            raise ProviderUnavailable("down")
        return f"REF-{submission.preferred_date}"


@pytest.fixture
def clinic():
    return Clinic()


@pytest.fixture
def app(settings, outbox, google, clinic):
    application = create_app(settings, email=outbox, google=google, appointments=clinic)
    yield application
    application.state.engine.dispose()


def today(offset: int = 0) -> str:
    return (datetime.now(UTC).date() + timedelta(days=offset)).isoformat()


def act(actor, appt, what, **body):
    return actor.post(f"/appointments/{appt['id']}/{what}", json=body)


def code(r):
    return r.status_code, r.json()["error"]["code"]


def test_switched_off(app, alice, world):  # noqa: F811
    appt = book(alice, world["doctor"]("Dr Amy")).json()
    app.state.settings.feature_visits = False
    assert code(act(alice, appt, "complete")) == (404, "FEATURE_DISABLED")
    assert alice.get("/appointments").json()["items"][0]["status"] == "request_only"


def test_another_day_closes_the_old_request(alice, world):  # noqa: F811
    old = book(alice, world["doctor"]("Dr Amy"), reason="Knee").json()
    assert act(alice, old, "reschedule", preferred_date=tomorrow()).status_code == 422
    r = act(alice, old, "reschedule", preferred_date=tomorrow(5), preferred_window="morning")
    assert r.status_code == 201
    new = r.json()
    assert new["rescheduled_from"] == old["id"] and new["reason"] == "Knee"
    assert new["status"] == "request_only" and "NOT been sent" in new["status_text"]
    before = alice.get(f"/appointments/{old['id']}").json()
    assert before["status"] == "rescheduled" and "never notified" in before["status_text"]
    again = act(alice, old, "reschedule", preferred_date=tomorrow(6))
    assert code(again) == (409, "APPOINTMENT_STATE_INVALID")
    assert alice.post(f"/appointments/{old['id']}/cancel").status_code == 409


def test_the_old_request_stays_open_when_the_new_one_fails(alice, world, clinic):  # noqa: F811
    d = world["doctor"]("Dr Bo", booking_mode="provider")
    old = book(alice, d).json()
    clinic.down = True
    failed = act(alice, old, "reschedule", preferred_date=tomorrow(5))
    assert code(failed) == (409, "PROVIDER_UNAVAILABLE")
    page = alice.get("/appointments").json()
    assert [a["status"] for a in page["items"]] == ["sent"]


def test_the_patient_records_a_visit_nothing_is_connected_to(alice, world):  # noqa: F811
    appt = book(alice, world["doctor"]("Dr Amy")).json()
    assert act(alice, appt, "complete", outcome="completed", visit_date=today(3)).status_code == 422
    done = act(alice, appt, "complete", outcome="completed", visit_date=today()).json()
    assert done["status"] == "completed" and done["visit_date"] == today()
    assert done["status_text"] == f"Recorded by you as a visit on {today()}."
    again = act(alice, appt, "complete", outcome="no_show", visit_date=today())
    assert code(again) == (409, "APPOINTMENT_STATE_INVALID")
    events = alice.get("/timeline?categories=appointments").json()["items"]
    assert "visit_recorded" in {e["kind"] for e in events}


def test_only_the_clinics_answer_completes_a_connected_one(alice, admin, world, db):  # noqa: F811
    appt = book(alice, world["doctor"]("Dr Bo", booking_mode="provider")).json()
    visit = {"outcome": "no_show", "visit_date": today()}
    assert code(act(alice, appt, "complete", **visit)) == (409, "CLINIC_RECORDS_THIS")
    url, ref = f"/admin/appointments/{appt['id']}", {"provider_reference": f"REF-{tomorrow()}"}
    assert code(admin.post(f"{url}/complete", json=visit | ref)) == (
        409,
        "APPOINTMENT_STATE_INVALID",
    )
    with pytest.raises(IntegrityError):
        db.execute(
            text(
                "UPDATE appointments SET status='completed', visit_date=now(), completed_at=now()"
                " WHERE id=:i"
            ),
            {"i": appt["id"]},
        )
    db.rollback()
    confirm = admin.post(f"{url}/provider-response", json={"outcome": "confirmed", **ref})
    assert confirm.status_code == 204
    wrong = admin.post(f"{url}/complete", json=visit | {"provider_reference": "X"})
    assert wrong.status_code == 422
    assert admin.post(f"{url}/complete", json=visit | ref).status_code == 204
    got = alice.get(f"/appointments/{appt['id']}").json()
    assert got["status_text"] == f"Recorded by the clinic as a missed visit on {today()}."


def test_notes_are_private_and_not_in_the_audit_log(alice, bob, world, db):  # noqa: F811
    appt = book(alice, world["doctor"]("Dr Amy")).json()
    url = f"/appointments/{appt['id']}/notes"
    assert alice.post(url, json={"note": "   "}).status_code == 422
    made = alice.post(url, json={"note": " Come back in March.\nBring the scan. "}).json()
    assert made["note"] == "Come back in March.\nBring the scan."
    assert [n["id"] for n in alice.get(url).json()] == [made["id"]]
    assert bob.get(url).status_code == 404
    assert bob.post(url, json={"note": "x"}).status_code == 404
    assert bob.delete(f"{url}/{made['id']}").status_code == 404
    other = book(alice, world["doctor"]("Dr Cy")).json()
    assert alice.delete(f"/appointments/{other['id']}/notes/{made['id']}").status_code == 404
    assert alice.delete(f"{url}/{uuid.uuid4()}").status_code == 404
    assert alice.delete(f"{url}/{made['id']}").status_code == 204
    assert alice.get(url).json() == []
    rows = db.scalars(select(AuditLog).where(AuditLog.action.like("appointment.note%"))).all()
    assert {r.action for r in rows} == {"appointment.note_add", "appointment.note_delete"}
    assert "March" not in str([r.event_metadata for r in rows])


def local(day: str, hour: int) -> datetime:
    return datetime.fromisoformat(f"{day}T{hour:02d}:00").replace(tzinfo=ZoneInfo("Asia/Kolkata"))


def reminders(actor, db, when, outbox, settings) -> list[dict]:
    worker.tick(db, when, outbox, settings)
    rows = db.scalars(select(Notification).where(Notification.kind == "appointment")).all()
    return [{"title": r.title, "body": r.body, "due": r.due_at} for r in rows]


def test_the_morning_before(alice, world, db, outbox, settings):  # noqa: F811
    book(alice, world["doctor"]("Dr Amy"), preferred_date=tomorrow(5))
    gone = book(alice, world["doctor"]("Dr Bo"), preferred_date=tomorrow(5)).json()
    alice.post(f"/appointments/{gone['id']}/cancel")
    assert reminders(alice, db, local(tomorrow(4), 8), outbox, settings) == []
    got = reminders(alice, db, local(tomorrow(4), 9), outbox, settings)
    assert [r["title"] for r in got] == ["Tomorrow: Dr Amy"] and "NOT sent" in got[0]["body"]
    assert len(reminders(alice, db, local(tomorrow(4), 12), outbox, settings)) == 1


def test_no_late_reminder(alice, world, db, outbox, settings):  # noqa: F811
    book(alice, world["doctor"]("Dr Amy"), preferred_date=tomorrow(5))
    off = settings.model_copy(update={"feature_visits": False})
    assert reminders(alice, db, local(tomorrow(4), 10), outbox, off) == []
    assert reminders(alice, db, local(tomorrow(5), 10), outbox, settings) == []


def test_a_note_can_remind_without_repeating_itself(alice, world, db, outbox, settings):  # noqa: F811
    url = f"/appointments/{book(alice, world['doctor']('Dr Amy')).json()['id']}/notes"
    assert alice.post(url, json={"note": "x", "remind_on": today(-2)}).status_code == 422
    kept = alice.post(url, json={"note": "Secret scan", "remind_on": tomorrow(30)}).json()
    dropped = alice.post(url, json={"note": "Other", "remind_on": tomorrow(30)}).json()
    assert kept["remind_on"] == tomorrow(30)
    alice.delete(f"{url}/{dropped['id']}")
    got = reminders(alice, db, local(tomorrow(30), 9), outbox, settings)
    assert [r["title"] for r in got] == ["Reminder: Dr Amy"] and "scan" not in got[0]["body"]


def record_of(actor, title: str) -> str:
    r = actor.post("/records", json={"record_type": "other", "title": title})
    assert r.status_code == 201, r.text
    return r.json()["id"]


def test_documents_are_linked_not_copied(alice, bob, world):  # noqa: F811
    url = f"/appointments/{book(alice, world['doctor']('Dr Amy')).json()['id']}/documents"
    letter, theirs = record_of(alice, "Letter"), record_of(bob, "Private")
    for _ in range(2):  # a second tap changes nothing
        assert alice.put(f"{url}/{letter}").status_code == 204
    assert [d["title"] for d in alice.get(url).json()] == ["Letter"]
    assert alice.put(f"{url}/{theirs}").status_code == 404
    assert bob.put(f"{url}/{theirs}").status_code == 404
    assert bob.get(url).status_code == 404
    assert bob.delete(f"{url}/{letter}").status_code == 404
    assert alice.delete(f"{url}/{letter}").status_code == 204
    assert alice.delete(f"{url}/{letter}").status_code == 404
    assert alice.get(url).json() == [] and alice.get(f"/records/{letter}").status_code == 200


def test_a_record_removed_as_a_mistake_disappears_from_the_visit(alice, world):  # noqa: F811
    url = f"/appointments/{book(alice, world['doctor']('Dr Amy')).json()['id']}/documents"
    letter = record_of(alice, "Letter")
    alice.put(f"{url}/{letter}")
    gone = alice.patch(f"/records/{letter}", json={"status": "entered_in_error"})
    assert gone.status_code == 200
    assert alice.get(url).json() == []
    assert alice.put(f"{url}/{letter}").status_code == 404

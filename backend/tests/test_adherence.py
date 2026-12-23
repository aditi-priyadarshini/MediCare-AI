"""Counting recorded doses: honest names, the patient's own days, nobody else's data."""

import uuid
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.identity.models import User
from app.medications.models import DoseLog
from app.patients.models import PatientProfile

NOW = datetime(2026, 12, 20, 12, 0, tzinfo=UTC)  # 17:30 in India


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_analytics": True})


@pytest.fixture(autouse=True)
def clock(monkeypatch):
    monkeypatch.setattr("app.medications.service.utcnow", lambda: NOW)


def med(actor, name="Metformin") -> str:
    resp = actor.post("/medications", json={"display_name": name})
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def dose(db, actor, mid, at, status="pending", planned=True):
    owner = db.scalar(select(User.id).where(User.email == actor.email))
    db.add(
        DoseLog(
            patient_user_id=owner,
            medication_id=uuid.UUID(mid),
            scheduled_at=at if planned else None,
            status=status,
            taken_at=at if status == "taken" else None,
        )
    )
    db.commit()


def get(actor, days=30):
    resp = actor.get(f"/analytics/medication-adherence?days={days}")
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_off_means_not_there(alice, app):
    app.state.settings.feature_analytics = False
    assert alice.get("/analytics/medication-adherence").status_code == 404


def test_counts_per_medicine_and_in_total(alice, bob, db):
    a, b, theirs = med(alice), med(alice, "Aspirin"), med(bob)
    day = timedelta(days=1)
    dose(db, alice, a, NOW - day, "taken")
    dose(db, alice, a, NOW - 2 * day, "taken")
    dose(db, alice, a, NOW - 3 * day, "skipped")
    dose(db, alice, a, NOW - 3 * day - timedelta(hours=2))
    dose(db, alice, b, NOW - 2 * day)
    dose(db, alice, b, NOW - day, "taken", planned=False)
    dose(db, bob, theirs, NOW - day, "taken")
    body = get(alice)
    assert body["total"] == {"planned": 5, "taken": 2, "skipped": 1, "not_recorded": 2}
    assert [(m["display_name"], m["planned"], m["taken"]) for m in body["medicines"]] == [
        ("Aspirin", 1, 0),
        ("Metformin", 4, 2),
    ]
    assert (body["days_with_doses"], body["unplanned_taken"]) == (3, 1)
    assert (body["date_from"], body["date_to"]) == ("2026-11-21", "2026-12-20")
    assert body["timezone"] == "Asia/Kolkata" and body["source"] == "dose_logs"


def test_a_dose_that_is_still_due_does_not_count_yet(alice, db):
    mid = med(alice)
    dose(db, alice, mid, NOW - timedelta(minutes=1))  # due a minute ago
    dose(db, alice, mid, NOW + timedelta(hours=2))  # later today
    assert get(alice)["total"]["planned"] == 0
    dose(db, alice, mid, NOW + timedelta(hours=3), "taken")  # taken early, still today
    assert get(alice)["total"] == {"planned": 1, "taken": 1, "skipped": 0, "not_recorded": 0}


def test_days_are_the_patients_days(alice, db):
    mid = med(alice)
    # The 7 days start on 14 December, 00:00 in India, which is 18:30 UTC the day before.
    dose(db, alice, mid, datetime(2026, 12, 13, 18, 45, tzinfo=UTC), "taken")
    dose(db, alice, mid, datetime(2026, 12, 13, 18, 15, tzinfo=UTC), "taken")
    assert get(alice, 7)["total"]["taken"] == 1
    db.execute(update(PatientProfile).values(timezone="America/New_York"))
    db.commit()
    assert get(alice, 7)["total"]["taken"] == 0  # there it was still the 13th


def test_mistakes_are_left_out_and_periods_are_fixed(alice, db):
    mid = med(alice)
    dose(db, alice, mid, NOW - timedelta(days=1), "taken")
    assert (
        alice.patch(f"/medications/{mid}", json={"status": "entered_in_error"}).status_code == 200
    )
    body = get(alice)
    assert body["total"]["planned"] == 0 and body["medicines"] == []
    assert alice.get("/analytics/medication-adherence?days=31").status_code == 422

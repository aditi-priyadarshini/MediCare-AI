"""The unified health timeline (spec 05 §4.1, §7.1)."""

import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.discovery.models import Appointment, Doctor, ProviderSource
from app.emergency.models import EmergencySimulation
from app.identity.models import User
from app.main import create_app
from app.medications.models import DoseLog, Medication, Prescription
from app.patients.models import PatientAllergy, PatientCondition, PatientProfile
from app.records.models import HealthRecord, LabResult
from app.sharing.models import ShareGrant
from app.timeline.service import CATEGORIES
from app.vitals.models import VitalReading

NOW = datetime.now(UTC)


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_timeline": True})


def _uid(db, actor):
    return db.scalar(select(User.id).where(User.email == actor.email))


def _add(db, model, actor, **values):
    row = model(patient_user_id=_uid(db, actor), **values)
    db.add(row)
    db.commit()
    return row


def _kinds(actor, query=""):
    resp = actor.get(f"/timeline{query}")
    assert resp.status_code == 200, resp.text
    return [e["kind"] for e in resp.json()["items"]]


@pytest.fixture
def full(alice, db):
    """One of everything, on known days (newest first in the expected list)."""
    source = ProviderSource(
        name="Test directory",
        kind="directory",
        jurisdiction="IN",
        retrieved_on=date.today(),
        stale_after_hours=999,
    )
    db.add(source)
    db.flush()
    doctor = Doctor(
        display_name="Dr Test Rao", city="Pune", source_id=source.id, source_observed_at=NOW
    )
    db.add(doctor)
    db.commit()
    _add(
        db,
        PatientCondition,
        alice,
        display_name="Asthma",
        onset_date=date(2020, 1, 1),
        status="resolved",
        resolved_date=date(2021, 1, 1),
    )
    _add(
        db,
        PatientAllergy,
        alice,
        substance="Penicillin",
        reaction="Rash",
        created_at=NOW - timedelta(days=9),
    )
    _add(db, Prescription, alice, prescriber_name="Dr Sen", prescribed_on=date(2022, 1, 1))
    med = _add(
        db,
        Medication,
        alice,
        display_name="Metformin",
        strength_text="500 mg",
        start_date=date(2022, 2, 1),
        end_date=date(2023, 2, 1),
        status="stopped",
    )
    at = NOW - timedelta(days=5)
    _add(db, DoseLog, alice, medication_id=med.id, scheduled_at=at, status="taken", taken_at=at)
    _add(
        db,
        DoseLog,
        alice,
        medication_id=med.id,
        scheduled_at=at - timedelta(days=1),
        status="skipped",
    )
    _add(
        db,
        DoseLog,
        alice,
        medication_id=med.id,
        scheduled_at=at + timedelta(hours=1),
        status="pending",
    )
    _add(
        db,
        LabResult,
        alice,
        test_name="HbA1c",
        value_numeric=7.1,
        unit="%",
        observed_on=date(2023, 5, 1),
    )
    _add(db, VitalReading, alice, kind="pulse", value=64, measured_at=NOW - timedelta(days=4))
    _add(
        db,
        HealthRecord,
        alice,
        record_type="lab_report",
        title="Annual check",
        provider_name="City Lab",
        record_date=date(2023, 6, 1),
    )
    _add(
        db,
        Appointment,
        alice,
        doctor_id=doctor.id,
        preferred_date=date.today(),
        mode="provider",
        status="confirmed",
        provider_reference="X1",
        provider_responded_at=NOW - timedelta(days=2),
        created_at=NOW - timedelta(days=3),
    )
    _add(db, EmergencySimulation, alice, created_at=NOW - timedelta(days=1))
    _add(
        db,
        ShareGrant,
        alice,
        recipient_name="Dr Iyer",
        recipient_email="iyer@example.com",
        token_hash="h" * 64,
        categories=["labs"],
        expires_at=NOW + timedelta(days=1),
        created_at=NOW - timedelta(hours=60),
        revoked_at=NOW,
    )
    return alice  # fmt: skip


def test_every_kind_of_event_in_order(full):
    body = full.get("/timeline").json()
    kinds = [e["kind"] for e in body["items"]]
    assert sorted(kinds) == sorted(
        ["access_withdrawn", "emergency_practice", "appointment_confirmed", "access_given",
         "appointment_requested", "dose_taken", "dose_skipped", "allergy_recorded",
         "pulse_measured", "document_added", "lab_result", "medication_stopped",
         "medication_started", "prescription_added", "condition_resolved", "condition_added"]
    )  # fmt: skip
    assert kinds[0] == "access_withdrawn" and kinds[-1] == "condition_added"
    days = [e["day"] for e in body["items"]]
    assert days == sorted(days, reverse=True)
    assert body["total"] == 16 and body["timezone"] == "Asia/Kolkata"
    assert {e["category"] for e in body["items"]} == set(CATEGORIES)
    lab = next(e for e in body["items"] if e["kind"] == "lab_result")
    assert (lab["title"], lab["detail"], lab["day"]) == ("HbA1c", "7.1 %", "2023-05-01")
    assert next(e for e in body["items"] if e["kind"] == "dose_taken")["title"] == (
        "Metformin 500 mg"
    )


def test_filters_search_and_pages(full):
    assert _kinds(full, "?category=labs&category=documents") == ["document_added", "lab_result"]
    assert not {"dose_taken", "dose_skipped"} & set(_kinds(full, "?include_doses=false"))
    assert _kinds(full, "?from=2022-01-01&to=2022-12-31") == [
        "medication_started",
        "prescription_added",
    ]
    assert _kinds(full, "?q=city lab") == ["document_added"]
    assert _kinds(full, "?q=%25") == ["lab_result"]  # a percent sign, not "anything"
    paged = [
        e for o in (0, 5, 10, 15) for e in full.get(f"/timeline?limit=5&offset={o}").json()["items"]
    ]
    assert [e["event_id"] for e in paged] == [
        e["event_id"] for e in full.get("/timeline").json()["items"]
    ]
    assert full.get("/timeline?from=2023-01-01&to=2022-01-01").status_code == 422
    assert full.get("/timeline?category=nonsense").status_code == 422


def test_another_patient_sees_nothing(full, bob):
    ids = [e["event_id"] for e in full.get("/timeline").json()["items"]]
    assert bob.get("/timeline").json()["total"] == 0
    for event_id in ids:
        assert full.get(f"/timeline/{event_id}").json()["event_id"] == event_id
        assert bob.get(f"/timeline/{event_id}").status_code == 404


@pytest.mark.parametrize("bad", ["x", "lab:", "lab:not-a-uuid", f"nope:{uuid.uuid4()}", "' OR 1=1"])
def test_a_malformed_event_id_is_not_found(alice, bad):
    assert alice.get(f"/timeline/{bad}").status_code == 404


def test_mistakes_leave_the_timeline_and_future_events_are_not_in_it_yet(alice, db):
    row = _add(db, HealthRecord, alice, record_type="other", title="Wrong person")
    med = _add(db, Medication, alice, display_name="Oops", status="entered_in_error")
    _add(db, DoseLog, alice, medication_id=med.id, status="taken", taken_at=NOW)
    _add(db, Medication, alice, display_name="Next week",
         start_date=date.today() + timedelta(days=7))  # fmt: skip
    assert _kinds(alice) == ["document_added"]
    row.status = "entered_in_error"
    db.commit()
    assert _kinds(alice) == []


def test_an_unknown_date_is_shown_as_the_day_it_was_recorded(alice, db):
    _add(db, HealthRecord, alice, record_type="other", title="Undated")
    _add(db, HealthRecord, alice, record_type="other", title="Dated", record_date=date(2020, 1, 1))
    basis = {e["title"]: e["date_basis"] for e in alice.get("/timeline").json()["items"]}
    assert basis == {"Undated": "recorded", "Dated": "event"}


def test_days_follow_the_patients_timezone(alice, db):
    med = _add(db, Medication, alice, display_name="Night pill", start_date=date(2026, 1, 1))
    # 20:00 UTC is already the next day in India (UTC+5:30) and still the same day in London.
    at = datetime(2026, 3, 10, 20, 0, tzinfo=UTC)
    _add(db, DoseLog, alice, medication_id=med.id, scheduled_at=at, status="taken", taken_at=at)

    def day():
        return alice.get("/timeline?category=doses").json()["items"][0]["day"]

    assert day() == "2026-03-11"
    profile = db.scalar(
        select(PatientProfile).where(PatientProfile.user_id == _uid(db, alice))
    ) or PatientProfile(user_id=_uid(db, alice), display_name="Alice")
    profile.timezone = "Europe/London"
    db.add(profile)
    db.commit()
    assert day() == "2026-03-10"


def test_the_feature_flag_hides_it(settings, outbox):
    app = create_app(settings.model_copy(update={"feature_timeline": False}), email=outbox)
    resp = TestClient(app).get("/api/v1/timeline")
    assert resp.status_code == 404 and resp.json()["error"]["code"] == "FEATURE_DISABLED"

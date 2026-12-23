"""Weight, blood pressure and pulse (spec 05 §4.8, §7.6)."""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select

from app.audit.models import AuditLog


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_analytics": True, "feature_timeline": True})


def ago(**kw) -> str:
    return (datetime.now(UTC) - timedelta(**kw)).isoformat()


def add(actor, kind="weight", value=70, **extra):
    return actor.post(
        "/vitals", json={"kind": kind, "value": value, "measured_at": ago(hours=1)} | extra
    )


def readings(actor, kind="weight", **params):
    return actor.get("/analytics/vitals", params={"kind": kind} | params).json()


def test_switched_off(app, alice):
    app.state.settings.feature_analytics = False
    assert add(alice).status_code == 404
    assert alice.get("/analytics/vitals", params={"kind": "weight"}).status_code == 404


def test_readings_come_back_oldest_first_with_unit_and_source(alice, bob):
    add(alice, value=71.5, measured_at=ago(days=2))
    add(alice, value=72.4, measured_at=ago(days=20))
    add(alice, value=80, measured_at=ago(days=200))
    pressure = {"kind": "blood_pressure", "value": 128, "diastolic": 82}
    assert add(alice, **pressure).status_code == 201
    got = readings(alice)
    assert [r["value"] for r in got["readings"]] == [72.4, 71.5]
    assert got["unit"] == "kg" and got["total"] == 2 and got["days"] == 90
    assert got["readings"][0]["source"] == "patient"
    assert readings(alice, days=365)["total"] == 3
    bp = readings(alice, "blood_pressure")
    assert (bp["unit"], bp["readings"][0]["diastolic"]) == ("mmHg", 82)
    assert readings(bob)["readings"] == []


@pytest.mark.parametrize(
    "bad",
    [
        {"value": 700},
        {"value": 70.55},
        {"diastolic": 60},
        {"kind": "blood_pressure", "value": 120},
        {"kind": "blood_pressure", "value": 80, "diastolic": 120},
        {"kind": "blood_pressure", "value": 120, "diastolic": 5},
        {"kind": "glucose"},
        {"measured_at": ago(hours=-2)},
        {"measured_at": "2026-01-01T08:00:00"},  # no time zone
    ],
)
def test_typing_mistakes_are_refused(alice, bad):
    assert add(alice, **bad).status_code == 422


def test_removing_one(alice, bob, db):
    made = add(alice, value=77.7).json()
    assert bob.delete(f"/vitals/{made['id']}").status_code == 404
    assert alice.delete(f"/vitals/{made['id']}").status_code == 204
    assert alice.delete(f"/vitals/{made['id']}").status_code == 404
    assert readings(alice)["total"] == 0
    rows = db.scalars(select(AuditLog).where(AuditLog.action.like("vital.%"))).all()
    assert {r.action for r in rows} == {"vital.add", "vital.remove"}
    assert "77.7" not in str([r.event_metadata for r in rows])


def test_readings_in_the_timeline(alice, bob):
    add(alice, value=70.5, measured_at=ago(days=3))
    add(alice, kind="blood_pressure", value=130, diastolic=85, measured_at=ago(days=2))
    wrong = add(alice, value=99, measured_at=ago(days=1)).json()
    alice.delete(f"/vitals/{wrong['id']}")
    items = alice.get("/timeline", params={"category": "readings"}).json()["items"]
    assert [(i["kind"], i["title"]) for i in items] == [
        ("blood_pressure_measured", "130/85 mmHg"),
        ("weight_measured", "70.5 kg"),
    ]
    assert items[0]["occurred_at"] is not None and items[0]["date_basis"] == "event"
    assert bob.get("/timeline", params={"category": "readings"}).json()["total"] == 0

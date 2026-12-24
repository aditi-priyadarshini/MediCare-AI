"""Children without a login (spec 05 §4.4.1): a guardian looks after them, until they are adults."""

import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import select, text, update
from sqlalchemy.exc import IntegrityError

from app.audit.models import AuditLog
from app.family.models import PERMISSIONS, CaregiverAccessLog, CaregiverGrant, DependentProfile
from app.family.router import _birthday
from app.identity.models import User
from app.medications.models import Notification
from app.patients.models import PatientProfile, UserConsent


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_family": True, "feature_dependents": True})


@pytest.fixture
def boss(make_actor, db):
    actor = make_actor("boss@example.com")
    db.execute(update(User).where(User.email == actor.email).values(role="admin"))
    db.commit()
    return actor


def code(resp):
    return resp.status_code, resp.json()["error"]["code"]


def add(actor, name="Mia", born=None, **over):
    shown = actor.get("/family/grants").json()["guardian_consent"]
    body = {
        "display_name": name,
        "date_of_birth": (born or date.today() - timedelta(days=3000)).isoformat(),
        "relationship": "parent",
        "text_hash": shown["hash"],
        **over,
    }
    return actor.post("/family/dependents", json=body)


def child_of(actor, **kwargs) -> str:
    resp = add(actor, **kwargs)
    assert resp.status_code == 201, resp.text
    return resp.json()["patient_id"]


def come_of_age(db, pid, on=None):
    db.execute(
        update(DependentProfile)
        .where(DependentProfile.user_id == uuid.UUID(pid))
        .values(adult_on=on or date.today() - timedelta(days=1))
    )
    db.commit()


def test_a_guardian_adds_a_child_and_manages_their_medicines(alice, bob, db):
    pid = child_of(alice)
    mine = alice.get("/family/grants").json()
    assert mine["given"] == []
    (g,) = mine["received"]
    assert (g["patient_name"], g["dependent"], g["status"]) == ("Mia", True, "active")
    assert "manage_medications" in g["permissions"] and g["adult_on"]
    url = f"/family/patients/{pid}"
    assert alice.post(f"{url}/medications", json={"display_name": "Syrup"}).status_code == 201
    page = alice.get(f"{url}/summary").json()
    assert page["dependent"] is True
    assert [m["display_name"] for m in page["summary"]["medications"]] == ["Syrup"]
    assert alice.get("/medications").json()["total"] == 0  # not among the guardian's own
    assert alice.get(f"{url}/emergency").json()["display_name"] == "Mia"
    # Nobody else, and no notice to a list that nobody reads.
    assert bob.get(f"{url}/summary").status_code == 404
    assert bob.delete(f"/family/dependents/{pid}").status_code == 404
    assert db.scalar(select(Notification.id).limit(1)) is None


def test_the_declaration_is_recorded(alice, db):
    assert add(alice, text_hash="0" * 64).status_code == 409
    assert db.scalar(select(DependentProfile.id)) is None
    pid = child_of(alice)
    row = db.scalar(select(UserConsent).where(UserConsent.consent_type == "guardian_declaration"))
    profile = db.scalar(select(PatientProfile).where(PatientProfile.user_id == uuid.UUID(pid)))
    assert row.granted and row.patient_profile_id == profile.id
    assert row.scope == {"relationship": "parent"} and row.consent_text_hash
    audit = db.scalar(select(AuditLog).where(AuditLog.action == "family.dependent_create"))
    assert str(audit.resource_id) == pid and "Mia" not in str(audit.event_metadata)


def test_only_children(alice):
    today = date.today()
    grown = date(today.year - 19, 1, 1)
    assert add(alice, born=grown).status_code == 422
    assert add(alice, born=today + timedelta(days=2)).status_code == 422
    assert add(alice, relationship="friend").status_code == 422
    assert add(alice, name="  ").status_code == 422
    for n in range(10):
        child_of(alice, name=f"Child {n}")


def test_ten_children_at_most(alice, settings):
    for n in range(9):
        child_of(alice, name=f"Child {n}")
    pid = child_of(alice, name="Tenth")
    alice.app.state.settings.rate_limit_enabled = False
    assert code(add(alice, name="Eleventh")) == (409, "LIMIT_REACHED")
    assert alice.delete(f"/family/dependents/{pid}").status_code == 204
    assert add(alice, name="Eleventh").status_code == 201


def test_coming_of_age_shrinks_the_access_at_once(alice, db):
    pid = child_of(alice)
    url = f"/family/patients/{pid}"
    mid = alice.post(f"{url}/medications", json={"display_name": "Syrup"}).json()["id"]
    come_of_age(db, pid, date.today() + timedelta(days=2))
    assert alice.get(f"{url}/medications").status_code == 200
    come_of_age(db, pid)
    for resp in (
        alice.get(f"{url}/medications"),
        alice.post(f"{url}/medications", json={"display_name": "Other"}),
        alice.patch(f"{url}/medications/{mid}", json={"status": "stopped"}),
        alice.delete(f"/family/dependents/{pid}"),  # cannot stand in the way either
    ):
        assert code(resp) == (403, "GRANT_PERMISSION_MISSING")
    page = alice.get(f"{url}/summary").json()
    assert page["permissions"] == ["view_profile", "emergency_access"]
    assert page["summary"]["medications"] is None
    assert alice.get("/family/grants").json()["received"][0]["permissions"] == page["permissions"]
    assert alice.get(f"{url}/emergency").status_code == 200


def test_the_day_is_that_of_the_child(alice, db):
    pid = child_of(alice)
    now = datetime.now(UTC)
    # Somewhere it is already the next day, or still the day before.
    for zone, offset in (("Pacific/Kiritimati", 14), ("Pacific/Pago_Pago", -11)):
        db.execute(
            update(PatientProfile)
            .where(PatientProfile.user_id == uuid.UUID(pid))
            .values(timezone=zone)
        )
        there = (now + timedelta(hours=offset)).date()
        come_of_age(db, pid, there)
        assert alice.get(f"/family/patients/{pid}/medications").status_code == 403
        come_of_age(db, pid, there + timedelta(days=1))
        assert alice.get(f"/family/patients/{pid}/medications").status_code == 200


def test_born_on_29_february():
    assert _birthday(date(2012, 2, 29), 18) == date(2030, 3, 1)
    assert _birthday(date(2012, 2, 29), 20) == date(2032, 2, 29)


def test_a_child_is_not_left_alone_but_can_be_closed(alice, db):
    pid = child_of(alice)
    gid = alice.get("/family/grants").json()["received"][0]["id"]
    assert code(alice.delete(f"/family/grants/{gid}")) == (409, "DEPENDENT_NEEDS_GUARDIAN")
    assert alice.delete(f"/family/dependents/{pid}").status_code == 204
    assert alice.get("/family/grants").json()["received"] == []
    assert alice.get(f"/family/patients/{pid}/summary").status_code == 404
    child = db.get(User, uuid.UUID(pid))
    assert child is not None and child.is_active is False  # hidden, not erased
    last = db.scalars(select(UserConsent).order_by(UserConsent.recorded_at.desc())).first()
    assert (last.consent_type, last.granted) == ("guardian_declaration", False)


def test_the_child_cannot_be_signed_in_to(alice, make_actor, db):
    pid = child_of(alice)
    for sql in (
        "UPDATE users SET password_hash = 'x' WHERE id = :id",
        "UPDATE users SET role = 'admin' WHERE id = :id",
        "UPDATE users SET email_verified_at = now() WHERE id = :id",
    ):
        with pytest.raises(IntegrityError):
            db.execute(text(sql), {"id": pid})
        db.rollback()


def test_admins_see_accounts_not_children(alice, boss, db):
    before = boss.get("/admin/overview").json()["users"]
    pid = child_of(alice)
    assert boss.get("/admin/overview").json()["users"] == before
    users = boss.get("/admin/users?limit=100")
    assert users.status_code == 200 and pid not in [u["id"] for u in users.json()["items"]]
    assert boss.post(f"/admin/users/{pid}/deactivate").status_code == 404


def test_switched_off(alice):
    pid = child_of(alice)
    alice.app.state.settings.feature_dependents = False
    assert alice.get("/family/grants").json()["guardian_consent"] is None
    body = {"display_name": "Mia"}
    assert code(alice.post("/family/dependents", json=body)) == (404, "FEATURE_DISABLED")
    assert code(alice.delete(f"/family/dependents/{pid}")) == (404, "FEATURE_DISABLED")


def test_a_grant_between_adults_is_not_touched(alice, bob, db):
    child_of(alice)
    shown = alice.get("/family/grants").json()["consent"]["hash"]
    body = {
        "caregiver_name": "Bob",
        "caregiver_email": bob.email,
        "permissions": ["view_medications"],
        "text_hash": shown,
    }
    gid = alice.post("/family/grants", json=body).json()["id"]
    got = bob.post(f"/family/grants/{gid}/accept").json()
    assert (got["dependent"], got["adult_on"]) == (False, None)
    assert got["permissions"] == ["view_medications"]
    assert bob.delete(f"/family/grants/{gid}").status_code == 204
    assert db.scalar(select(CaregiverGrant.revoked_at).where(CaregiverGrant.id == uuid.UUID(gid)))


ENTRIES = (
    ("conditions", {"display_name": "Asthma"}, {"status": "resolved"}),
    ("allergies", {"substance": "Peanut", "severity": "severe"}, {"status": "entered_in_error"}),
    (
        "emergency/contacts",
        {"name": "Gran", "phone_e164": "+919876543210"},
        {"is_primary": True},
    ),
)


def test_a_guardian_keeps_the_health_entries_of_a_child(alice, db):
    pid = child_of(alice)
    url = f"/family/patients/{pid}"
    ids = {}
    for path, new, _ in ENTRIES:
        resp = alice.post(f"{url}/{path}", json=new)
        assert resp.status_code == 201, resp.text
        ids[path] = resp.json()["id"]
        assert [r["id"] for r in alice.get(f"{url}/{path}").json()["items"]] == [ids[path]]
        assert alice.get(f"/{path}").json()["total"] == 0  # not among the guardian's own
        assert alice.patch(f"/{path}/{ids[path]}", json={}).status_code == 404
    summary = str(alice.get(f"{url}/emergency").json())
    assert "Peanut" in summary and "Gran" in summary
    for path, _, change in ENTRIES:
        assert alice.patch(f"{url}/{path}/{ids[path]}", json=change).status_code == 200
    assert alice.get(f"{url}/allergies").json()["total"] == 0
    contact = f"{url}/emergency/contacts/{ids['emergency/contacts']}"
    assert alice.delete(contact).status_code == 204 and alice.delete(contact).status_code == 404
    row = db.scalar(select(AuditLog).where(AuditLog.action == "allergy.create"))
    me = db.scalar(select(User.id).where(User.email == alice.email))
    assert row.actor_user_id == me
    changes = db.scalars(
        select(CaregiverAccessLog.actor_user_id).where(CaregiverAccessLog.action == "changed")
    ).all()
    assert changes == [me] * 7


def test_entries_of_one_child_are_not_reached_through_another(alice):
    one, two = child_of(alice, name="One"), child_of(alice, name="Two")
    for path, new, change in ENTRIES:
        row = alice.post(f"/family/patients/{one}/{path}", json=new).json()["id"]
        assert alice.patch(f"/family/patients/{two}/{path}/{row}", json=change).status_code == 404
        assert alice.get(f"/family/patients/{two}/{path}").json()["total"] == 0


def refused(actor, pid):
    """Every way in: reading, adding, changing and removing."""
    some = uuid.uuid4()
    for path, new, change in ENTRIES:
        url = f"/family/patients/{pid}/{path}"
        yield actor.get(url)
        yield actor.post(url, json=new)
        yield actor.patch(f"{url}/{some}", json=change)
    yield actor.delete(f"/family/patients/{pid}/emergency/contacts/{some}")


def test_health_entries_are_closed_to_everybody_else(alice, bob, db):
    pid = child_of(alice)
    assert {r.status_code for r in refused(bob, pid)} == {404}
    come_of_age(db, pid)
    assert {code(r) for r in refused(alice, pid)} == {(403, "GRANT_PERMISSION_MISSING")}
    # The caregiver of an adult, with everything that can be given.
    grants = alice.get("/family/grants").json()
    body = {
        "caregiver_name": "Bob",
        "caregiver_email": bob.email,
        "permissions": list(PERMISSIONS),
        "text_hash": grants["consent"]["hash"],
    }
    gid = alice.post("/family/grants", json=body).json()["id"]
    adult = bob.post(f"/family/grants/{gid}/accept").json()["patient_id"]
    assert {code(r) for r in refused(bob, adult)} == {(403, "GRANT_PERMISSION_MISSING")}
    alice.app.state.settings.feature_dependents = False
    assert {code(r) for r in refused(alice, pid)} == {(404, "FEATURE_DISABLED")}

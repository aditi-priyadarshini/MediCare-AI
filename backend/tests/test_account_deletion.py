"""Closing an account: everything goes, nothing of anyone else."""

from datetime import date
from pathlib import Path

import pytest
from sqlalchemy import func, or_, select, text

from app.core.db import Base
from app.family.models import DependentProfile
from app.identity import erasure
from app.identity.models import User
from app.patients.models import PatientProfile
from tests.conftest import PASSWORD

PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF"


def fill(actor):
    ok = lambda r: r.status_code < 300 or pytest.fail(r.text)  # noqa: E731
    record = actor.post("/records", json={"record_type": "lab_report", "title": "Blood test"})
    ok(record)
    ok(actor.post(f"/records/{record.json()['id']}/file", files={"file": ("a.pdf", PDF)}))
    ok(actor.post("/medications", json={"display_name": "Metformin"}))
    ok(actor.post("/emergency/contacts", json={"name": "Ravi", "phone_e164": "+911234567890"}))
    ok(actor.post("/conditions", json={"display_name": "Asthma"}))


def rows_of(db, user_id):
    out = {}
    for t in Base.metadata.sorted_tables:
        mine = [t.c[c] == user_id for c in erasure.OWNER if c in t.c]
        if mine and (n := db.scalar(select(func.count()).select_from(t).where(or_(*mine)))):
            out[t.name] = n
    return out


def delete_account(actor, password=PASSWORD):
    return actor.post("/security/delete-account", json={"password": password})


def test_everything_of_the_person_goes_and_the_address_is_free_again(
    alice, bob, db, settings, make_actor
):  # noqa: E501
    fill(alice)
    fill(bob)
    ids = {u.email: u.id for u in db.scalars(select(User))}
    a, b = ids["alice@example.com"], ids["bob@example.com"]
    others = rows_of(db, b)
    stored = lambda: len([f for f in Path(settings.storage_dir).rglob("*") if f.is_file()])  # noqa: E731
    assert stored() == 2 and {"medications", "health_records"} <= rows_of(db, a).keys()
    db.rollback()

    assert delete_account(alice, "wrong password 1").status_code == 403
    assert delete_account(alice).status_code == 204

    assert rows_of(db, a).keys() <= erasure.KEPT | erasure.EMPTIED
    assert rows_of(db, b) == others
    assert stored() == 1
    user = db.get(User, a)
    assert (user.email, user.password_hash, user.is_active) == (None, None, False)
    profile = db.scalar(select(PatientProfile).where(PatientProfile.user_id == a))
    assert profile is None or profile.display_name == erasure.GONE
    db.rollback()
    assert alice.get("/auth/me").status_code == 401
    login = {"email": "alice@example.com", "password": PASSWORD}
    assert alice.post("/auth/login", json=login, csrf=False).status_code == 401
    assert make_actor("alice@example.com").get("/medications").json()["total"] == 0


def test_every_table_can_be_emptied_in_that_order(alice, db):
    """Runs the deletion against each table's real foreign keys, whatever the features in use."""
    user = db.scalar(select(User).where(User.email == "alice@example.com"))
    owned = erasure._owned(user.id)
    direct = {
        t.name for t in Base.metadata.sorted_tables if any(c in t.c for c in erasure.OWNER)
    } - erasure.KEPT - erasure.EMPTIED  # fmt: skip
    assert direct <= owned.keys()
    assert {"chat_messages", "share_access_logs", "ai_evidence_items"} <= owned.keys()
    # Shared reference data must never be reached.
    assert not owned.keys() & {"medicines", "doctors", "pharmacies", "safety_rules"}
    assert erasure.erase(db, user) == []
    db.rollback()


def test_an_administrator_and_a_guardian_are_told_why_not(alice, bob, db):
    db.execute(text("UPDATE users SET role = 'admin' WHERE email = 'alice@example.com'"))
    guardian = db.scalar(select(User).where(User.email == "bob@example.com"))
    child = User(email=None, role="patient")
    db.add(child)
    db.flush()
    make_child(db, child.id, guardian.id)
    db.commit()
    assert delete_account(alice).json()["error"]["code"] == "ADMIN_ACCOUNT"
    assert delete_account(bob).json()["error"]["code"] == "HAS_CHILD_PROFILES"


def make_child(db, child_id, guardian_id):
    db.add(
        DependentProfile(
            user_id=child_id,
            created_by=guardian_id,
            relationship="parent",
            date_of_birth=date(2020, 1, 1),
            adult_on=date(2038, 1, 1),
        )
    )
    db.flush()

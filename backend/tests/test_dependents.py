"""Children without a login (spec 05 §4.4.1): a guardian looks after them, until they are adults."""

import re
import uuid
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select, text, update
from sqlalchemy.exc import IntegrityError

from app.audit.models import AuditLog
from app.family.models import PERMISSIONS, CaregiverAccessLog, CaregiverGrant, DependentProfile
from app.family.router import _birthday
from app.identity.models import User
from app.identity.providers import MemoryEmailProvider
from app.medications import worker
from app.medications.models import Notification
from app.patients.models import PatientProfile, UserConsent
from tests.conftest import PASSWORD, Actor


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
    yield actor.get(f"/family/patients/{pid}/doses")
    for action in ("take", "skip", "reset"):
        yield actor.post(f"/family/patients/{pid}/doses/{some}/{action}")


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


# ------------------------------------------------------------------- reminders and doses
def tick(db, settings, now):
    return worker.tick(db, now, MemoryEmailProvider(), settings)


def reminded_child(actor, name="Mia"):
    """A child with one medicine, due every day at 08:00 (their time) from tomorrow on."""
    pid = child_of(actor, name=name)
    url = f"/family/patients/{pid}"
    mid = actor.post(f"{url}/medications", json={"display_name": "Syrup"}).json()["id"]
    day = datetime.now(UTC).date() + timedelta(days=1)
    body = {"times": ["08:00"], "start_date": day.isoformat()}
    resp = actor.post(f"{url}/medications/{mid}/reminders", json=body)
    assert resp.status_code == 201, resp.text
    zone = ZoneInfo(resp.json()["timezone"])
    return pid, mid, datetime.combine(day, time(8), zone) + timedelta(minutes=1)


def feed(db):
    db.expire_all()
    return db.scalars(select(Notification).order_by(Notification.due_at)).all()


def test_the_guardian_is_reminded_and_says_what_was_given(alice, bob, settings, db):
    pid, mid, due = reminded_child(alice)
    tick(db, settings, due)
    tick(db, settings, due)  # again: not a second one
    (n,) = feed(db)
    assert n.patient_user_id == db.scalar(select(User.id).where(User.email == alice.email))
    assert n.title == "Mia: Time to take Syrup" and "Family" in n.body
    url = f"/family/patients/{pid}/doses"
    span = {"from": (due - timedelta(hours=1)).isoformat(), "to": due.isoformat()}
    (dose,) = alice.get(url, params=span).json()["items"]
    assert (dose["status"], dose["medication_name"]) == ("pending", "Syrup")  # never by itself
    one = f"{url}/{dose['id']}"
    assert bob.post(f"{one}/take").status_code == 404
    assert alice.post(f"/doses/{dose['id']}/take", json={}).status_code == 404  # not her own
    assert alice.post(f"{one}/take").json()["status"] == "taken"
    assert code(alice.post(f"{one}/take")) == (409, "DOSE_ALREADY_LOGGED")
    assert feed(db)[0].read_at is not None
    assert alice.post(f"{one}/reset").json()["status"] == "pending"
    assert alice.post(f"{one}/skip").json()["status"] == "skipped"
    assert alice.post(f"{one}/delete").status_code == 422
    log = db.scalars(
        select(CaregiverAccessLog).where(CaregiverAccessLog.resource_type == "manage_medications")
    ).all()
    assert len([r for r in log if r.resource_id == uuid.UUID(mid)]) >= 3
    other = child_of(alice, name="Other")
    path = f"/family/patients/{other}/doses/{dose['id']}/reset"
    assert alice.post(path).status_code == 404


def test_two_children_are_told_apart(alice, settings, db):
    reminded_child(alice, "Mia")
    _, _, due = reminded_child(alice, "Noah")
    tick(db, settings, due)
    titles = {n.title for n in feed(db)}
    assert titles == {"Mia: Time to take Syrup", "Noah: Time to take Syrup"}


@pytest.mark.parametrize("end", ["closed", "adult", "guardian switched off"])
def test_nobody_is_reminded_who_may_not_know(alice, settings, db, end):
    pid, _, due = reminded_child(alice)
    if end == "closed":
        assert alice.delete(f"/family/dependents/{pid}").status_code == 204
    elif end == "adult":
        come_of_age(db, pid)
    else:
        db.execute(update(User).where(User.email == alice.email).values(is_active=False))
        db.commit()
    tick(db, settings, due)
    assert feed(db) == []


def test_an_adult_still_gets_their_own_reminders(alice, settings, db):
    child_of(alice)
    mid = alice.post("/medications", json={"display_name": "Tablet"}).json()["id"]
    day = datetime.now(UTC).date() + timedelta(days=1)
    body = {"times": ["08:00"], "start_date": day.isoformat()}
    made = alice.post(f"/medications/{mid}/schedules", json=body).json()
    due = datetime.combine(day, time(8), ZoneInfo(made["timezone"])) + timedelta(minutes=1)
    tick(db, settings, due)
    assert [n.title for n in feed(db)] == ["Time to take Tablet"]


def test_the_guardian_is_told_30_days_ahead_and_once(alice, settings, db):
    pid = child_of(alice)
    noon = datetime.now(UTC).replace(hour=6)  # the same day in India
    today = noon.date()
    for days in (31, 0, -1):
        come_of_age(db, pid, today + timedelta(days=days))
        tick(db, settings, noon)
        assert feed(db) == [], days
    come_of_age(db, pid, today + timedelta(days=30))
    tick(db, settings.model_copy(update={"feature_dependents": False}), noon)
    assert feed(db) == []
    tick(db, settings, noon)
    tick(db, settings, noon + timedelta(days=3))
    (n,) = feed(db)
    day = today + timedelta(days=30)
    assert n.title == f"Mia comes of age on {day.day} {day:%B %Y}"
    assert n.kind == "family_change"  # in the app only, never emailed


def test_nobody_is_told_about_a_closed_profile(alice, settings, db):
    pid = child_of(alice)
    come_of_age(db, pid, datetime.now(UTC).date() + timedelta(days=10))
    assert alice.delete(f"/family/dependents/{pid}").status_code == 204
    tick(db, settings, datetime.now(UTC))
    assert feed(db) == []


# ------------------------------------------------------------------- taking over at 18
CHILD = "mia@example.com"


def address(actor, pid, email=CHILD):
    return actor.put(f"/family/dependents/{pid}/handover-email", json={"email": email})


def start(actor, email=CHILD):
    resp = actor.post("/family/handover/start", json={"email": email})
    assert resp.status_code == 202
    return resp.json()


def claim(actor, code_, email=CHILD, password=PASSWORD):
    body = {"email": email, "code": code_, "password": password}
    return actor.post("/family/handover/claim", json=body)


def sent_code(outbox, to=CHILD):
    mails = [m for m in outbox.outbox if m.to == to and "take over" in m.subject.lower()]
    return re.search(r"\b\d{6}\b", mails[-1].body)[0] if mails else None


def test_the_grown_child_takes_over(alice, bob, app, outbox, settings, db):
    pid, _, due = reminded_child(alice)
    assert address(alice, pid).status_code == 204
    assert alice.get("/family/grants").json()["received"][0]["handover_email"] == CHILD
    # Not before the day, and with the same answer.
    anon = Actor(app, outbox, CHILD, PASSWORD)
    early = start(anon)
    assert sent_code(outbox) is None
    come_of_age(db, pid)
    app.state.settings.rate_limit_enabled = False
    assert start(anon) == early == start(anon, "nobody@example.com")
    code_ = sent_code(outbox)
    wrong = "000000" if code_ != "000000" else "111111"
    assert code(claim(anon, wrong)) == (400, "INVALID_OR_EXPIRED_CODE")
    assert code(claim(anon, code_, password="short")) == (422, "WEAK_PASSWORD")
    assert code(claim(anon, code_, email="nobody@example.com")) == (400, "INVALID_OR_EXPIRED_CODE")
    assert claim(anon, code_).status_code == 200
    assert code(claim(anon, code_)) == (400, "INVALID_OR_EXPIRED_CODE")  # once only

    anon.login()
    assert [m["display_name"] for m in anon.get("/medications").json()["items"]] == ["Syrup"]
    assert anon.get("/profile").json()["onboarding_completed"] is False  # their own consent first
    (given,) = anon.get("/family/grants").json()["given"]
    assert given["permissions"] == ["view_profile", "emergency_access"]
    # The guardian is an ordinary caregiver now.
    assert any("taken over" in n.title for n in feed(db))
    (g,) = alice.get("/family/grants").json()["received"]
    assert (g["dependent"], g["permissions"]) == (False, ["view_profile", "emergency_access"])
    url = f"/family/patients/{pid}"
    assert alice.get(f"{url}/summary").json()["dependent"] is False
    assert alice.get(f"{url}/medications").status_code == 403
    assert alice.get(f"{url}/doses").status_code == 403
    assert alice.delete(f"/family/dependents/{pid}").status_code == 404
    assert address(alice, pid, "other@example.com").status_code == 404
    # Reminders are their own from now on.
    tick(db, settings, due)
    assert [n.title for n in feed(db) if n.kind == "dose_due"] == ["Time to take Syrup"]
    assert anon.delete(f"/family/grants/{given['id']}").status_code == 204
    assert alice.get(f"{url}/summary").status_code == 403


def test_the_guardian_cannot_steer_the_handover(alice, bob, outbox, db):
    pid = child_of(alice)
    assert code(address(alice, pid, alice.email.upper())) == (409, "HANDOVER_EMAIL_NOT_POSSIBLE")
    assert address(bob, pid).status_code == 404
    assert address(alice, pid).status_code == 204
    come_of_age(db, pid)
    start(bob)
    old = sent_code(outbox)
    # On the day the address is fixed.
    late = address(alice, pid, "elsewhere@example.com")
    assert code(late) == (409, "HANDOVER_EMAIL_NOT_POSSIBLE")
    assert claim(bob, old).status_code == 200


def test_an_address_can_still_be_given_after_the_day(alice, db):
    pid = child_of(alice)
    come_of_age(db, pid)
    assert address(alice, pid).status_code == 204


def test_a_changed_address_makes_the_old_code_worthless(alice, bob, outbox, db):
    pid = child_of(alice)
    assert address(alice, pid).status_code == 204
    come_of_age(db, pid)
    start(bob)
    old = sent_code(outbox)
    come_of_age(db, pid, date.today() + timedelta(days=5))  # as if before the day again
    assert address(alice, pid, "new@example.com").status_code == 204
    come_of_age(db, pid)
    assert claim(bob, old).status_code == 400
    assert claim(bob, old, email="new@example.com").status_code == 400


def test_an_address_with_an_account_or_in_use(alice, bob, outbox, db):
    one, two = child_of(alice, name="One"), child_of(alice, name="Two")
    assert address(alice, one).status_code == 204
    assert code(address(alice, two)) == (409, "HANDOVER_EMAIL_NOT_POSSIBLE")
    assert alice.delete(f"/family/dependents/{one}").status_code == 204
    assert address(alice, two, bob.email).status_code == 204  # not said here: who has an account
    come_of_age(db, two)
    start(bob, bob.email)
    done = claim(bob, sent_code(outbox, bob.email), email=bob.email)
    assert code(done) == (409, "EMAIL_ALREADY_REGISTERED")
    assert db.get(User, uuid.UUID(two)).email is None


def test_a_closed_profile_cannot_be_taken_over(alice, bob, outbox, db):
    pid = child_of(alice)
    assert address(alice, pid).status_code == 204
    assert alice.delete(f"/family/dependents/{pid}").status_code == 204
    come_of_age(db, pid)
    start(bob)
    assert sent_code(outbox) is None


def test_the_child_is_written_to_once(alice, settings, outbox, db):
    pid = child_of(alice)
    assert address(alice, pid).status_code == 204
    now = datetime.now(UTC)
    mails = lambda: [m for m in outbox.outbox if m.to == CHILD]  # noqa: E731
    worker.tick(db, now, outbox, settings)
    assert mails() == []  # years ahead
    come_of_age(db, pid, date.today() + timedelta(days=20))
    worker.tick(db, now, outbox, settings)
    worker.tick(db, now, outbox, settings)
    (mail,) = mails()
    assert "/take-over" in mail.body
    assert "Mia" not in mail.body and alice.email not in mail.body


# ------------------------------------------------------------------- more than one guardian
def invite(actor, pid, email, name="Bob"):
    return actor.post(f"/family/dependents/{pid}/guardians", json={"name": name, "email": email})


def join(actor, gid):
    shown = actor.get("/family/grants").json()["guardian_consent"]["hash"]
    body = {"relationship": "grandparent", "text_hash": shown}
    return actor.post(f"/family/grants/{gid}/accept", json=body)


def two_guardians(alice, bob):
    pid, mid, due = reminded_child(alice)
    gid = invite(alice, pid, bob.email).json()["id"]
    assert join(bob, gid).status_code == 200
    return pid, mid, gid, due


def listed(actor, pid):
    return {g["email"]: g for g in actor.get(f"/family/dependents/{pid}/guardians").json()}


def test_a_second_guardian_declares_for_themselves(alice, bob, db):
    pid, _, _ = reminded_child(alice)
    assert address(alice, pid).status_code == 204
    assert invite(bob, pid, "x@example.com").status_code == 404
    gid = invite(alice, pid, bob.email.upper()).json()["id"]
    assert code(invite(alice, pid, bob.email)) == (409, "GRANT_EXISTS")
    assert code(invite(alice, pid, alice.email)) == (409, "GRANT_EXISTS")
    assert invite(alice, pid, CHILD).status_code == 422
    # Before the answer: the name of the child, nothing else.
    (waiting,) = bob.get("/family/grants").json()["received"]
    assert (waiting["status"], waiting["dependent"], waiting["patient_name"]) == (
        "waiting", True, "Mia",
    )  # fmt: skip
    assert waiting["patient_id"] is None and waiting["handover_email"] is None
    assert waiting["invited_by"] == alice.get("/profile").json()["display_name"]
    assert bob.get(f"/family/patients/{pid}/summary").status_code == 404
    assert bob.post(f"/family/grants/{gid}/accept").status_code == 422  # not without it
    assert join(bob, gid).status_code == 200
    me = db.scalar(select(User.id).where(User.email == bob.email))
    row = db.scalar(select(UserConsent).where(UserConsent.user_id == me))
    assert (row.consent_type, row.scope) == (
        "guardian_declaration", {"relationship": "grandparent"},
    )  # fmt: skip
    url = f"/family/patients/{pid}/medications"
    assert bob.post(url, json={"display_name": "Drops"}).status_code == 201
    seen = listed(bob, pid)
    assert seen[bob.email]["you"] and seen[bob.email]["can_end"]
    assert not seen[alice.email]["can_end"]
    assert listed(alice, pid)[bob.email]["can_end"]


def test_both_are_reminded_and_told_of_changes(alice, bob, settings, db):
    pid, mid, _, due = two_guardians(alice, bob)
    ids = dict(db.execute(select(User.email, User.id).where(User.email.is_not(None))).all())
    url = f"/family/patients/{pid}/medications/{mid}"
    assert bob.patch(url, json={"dose_text": "5 ml"}).status_code == 200
    (n,) = feed(db)
    assert n.patient_user_id == ids[alice.email]
    assert n.title.endswith("changed the medicines of Mia") and "5 ml" in n.body
    tick(db, settings, due)
    tick(db, settings, due)
    doses = [n for n in feed(db) if n.kind == "dose_due"]
    assert {n.patient_user_id for n in doses} == {ids[alice.email], ids[bob.email]}
    assert len(doses) == 2
    # Whoever gives it, it is done for both.
    one = f"/family/patients/{pid}/doses/{doses[0].dose_log_id}/take"
    assert bob.post(one).status_code == 200
    assert code(alice.post(one)) == (409, "DOSE_ALREADY_LOGGED")
    assert all(n.read_at for n in feed(db) if n.kind == "dose_due")


def test_who_can_end_what(alice, bob, make_actor):
    pid, _, gid, _ = two_guardians(alice, bob)
    first = listed(alice, pid)[alice.email]["id"]
    assert bob.delete(f"/family/grants/{first}").status_code == 404  # not who invited them
    assert code(alice.delete(f"/family/dependents/{pid}")) == (409, "OTHER_GUARDIAN")
    assert alice.delete(f"/family/grants/{gid}").status_code == 204
    assert bob.get(f"/family/patients/{pid}/summary").status_code == 403
    assert code(alice.delete(f"/family/grants/{first}")) == (409, "DEPENDENT_NEEDS_GUARDIAN")
    # Again, and now the first one leaves.
    again = invite(alice, pid, bob.email).json()["id"]
    assert code(alice.delete(f"/family/grants/{first}")) == (409, "DEPENDENT_NEEDS_GUARDIAN")
    assert join(bob, again).status_code == 200
    assert alice.delete(f"/family/grants/{first}").status_code == 204
    assert alice.delete(f"/family/grants/{again}").status_code == 403  # no longer theirs to end
    assert bob.get(f"/family/patients/{pid}/medications").status_code == 200
    assert code(bob.delete(f"/family/grants/{again}")) == (409, "DEPENDENT_NEEDS_GUARDIAN")
    assert bob.delete(f"/family/dependents/{pid}").status_code == 204


def test_an_invitation_can_be_declined_or_withdrawn(alice, bob, make_actor):
    pid = child_of(alice)
    one = invite(alice, pid, bob.email).json()["id"]
    assert bob.delete(f"/family/grants/{one}").status_code == 204
    two = invite(alice, pid, bob.email).json()["id"]
    assert make_actor("eve@example.com").delete(f"/family/grants/{two}").status_code == 404
    assert alice.delete(f"/family/grants/{two}").status_code == 204
    assert join(bob, two).status_code == 404
    alice.app.state.settings.rate_limit_enabled = False
    for n in range(3):
        assert invite(alice, pid, f"g{n}@example.com").status_code == 201
    assert code(invite(alice, pid, "g9@example.com")) == (409, "LIMIT_REACHED")


def test_guardians_and_the_grown_child(alice, bob, outbox, make_actor, db):
    pid, _, gid, _ = two_guardians(alice, bob)
    taken = address(alice, pid, bob.email)
    assert code(taken) == (409, "HANDOVER_EMAIL_NOT_POSSIBLE")
    late = make_actor("late@example.com")
    open_ = invite(bob, pid, late.email).json()["id"]
    assert address(bob, pid).status_code == 204
    come_of_age(db, pid)
    assert join(late, open_).status_code == 404  # only the grown child can let somebody in now
    assert invite(alice, pid, "x@example.com").status_code == 403
    start(late)
    assert claim(late, sent_code(outbox)).status_code == 200
    db.expire_all()
    assert db.get(CaregiverGrant, uuid.UUID(open_)).revoked_at is not None
    assert alice.delete(f"/family/grants/{gid}").status_code == 404  # the owner's to end now
    for guardian in (alice, bob):
        (g,) = guardian.get("/family/grants").json()["received"]
        assert g["permissions"] == ["view_profile", "emergency_access"]
    assert len([n for n in feed(db) if "taken over" in n.title]) == 2

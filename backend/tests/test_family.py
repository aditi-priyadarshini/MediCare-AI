"""Caregiver access: nobody sees anything unless the patient said so, and only while they do."""

import uuid
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import select, text, update
from sqlalchemy.exc import DBAPIError

from app.audit.models import AuditLog
from app.family.models import CaregiverAccessLog, CaregiverGrant
from app.identity.models import User
from app.medications.models import DoseLog
from app.patients.models import UserConsent
from app.sharing.models import SHARE_CATEGORIES


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_family": True})


def code(resp):
    return resp.status_code, resp.json()["error"]["code"]


def grants(actor):
    resp = actor.get("/family/grants")
    assert resp.status_code == 200, resp.text
    return resp.json()


def give(patient, caregiver_email, *permissions, **extra):
    body = {
        "caregiver_name": "Bob",
        "caregiver_email": caregiver_email,
        "permissions": list(permissions) or ["view_profile"],
        "text_hash": grants(patient)["consent"]["hash"],
        **extra,
    }
    return patient.post("/family/grants", json=body)


def give_and_accept(patient, caregiver, *permissions, **extra) -> tuple[str, str]:
    resp = give(patient, caregiver.email, *permissions, **extra)
    assert resp.status_code == 201, resp.text
    gid = resp.json()["id"]
    ok = caregiver.post(f"/family/grants/{gid}/accept")
    assert ok.status_code == 200, ok.text
    return gid, ok.json()["patient_id"]


def uid(db, actor) -> str:
    return str(db.scalar(select(User.id).where(User.email == actor.email)))


@pytest.fixture
def filled(alice):
    """Alice with one of everything a caregiver could be allowed to see."""
    for path, body in (
        ("/conditions", {"display_name": "Asthma"}),
        ("/allergies", {"substance": "Penicillin", "severity": "severe"}),
        ("/medications", {"display_name": "Metformin", "strength_text": "500 mg"}),
        (
            "/labs",
            {
                "test_name": "HbA1c",
                "value_numeric": 7.1,
                "unit": "%",
                "observed_on": date.today().isoformat(),
            },
        ),
    ):
        resp = alice.post(path, json=body)
        assert resp.status_code == 201, (path, resp.text)
    return alice


def test_off_means_not_there(alice, app):
    app.state.settings.feature_family = False
    assert alice.get("/family/grants").status_code == 404


def test_nothing_is_visible_before_the_person_accepts(filled, bob, make_actor, db, outbox):
    pid = uid(db, filled)
    gid = give(filled, bob.email, "view_profile").json()["id"]
    assert bob.get(f"/family/patients/{pid}/summary").status_code == 404
    waiting = grants(bob)["received"]
    assert [(g["id"], g["status"], g["patient_id"]) for g in waiting] == [(gid, "waiting", None)]
    mail = outbox.outbox[-1]
    assert mail.to == bob.email and "/family" in mail.body
    assert "Asthma" not in mail.body
    # Somebody else can neither see nor take it.
    carol = make_actor("carol@example.com")
    assert grants(carol)["received"] == []
    assert carol.post(f"/family/grants/{gid}/accept").status_code == 404
    assert carol.delete(f"/family/grants/{gid}").status_code == 404
    # The patient cannot accept in their name.
    assert filled.post(f"/family/grants/{gid}/accept").status_code == 404


def test_each_permission_shows_only_its_part(filled, bob, make_actor):
    parts = {
        "view_profile": {"profile", "conditions", "allergies"},
        "view_medications": {"medications"},
        "view_records": {"labs", "records"},
        "view_appointments": set(),
    }
    for n, (permission, expected) in enumerate(parts.items()):
        person = make_actor(f"carer{n}@example.com")
        _, pid = give_and_accept(filled, person, permission)
        body = person.get(f"/family/patients/{pid}/summary").json()
        shown = {
            k
            for k in SHARE_CATEGORIES  # home readings are in none of them
            if body["summary"][k] is not None
        }
        assert shown == expected, permission
        assert (body["appointments"] is not None) == (permission == "view_appointments")
        assert body["timezone"] == "Asia/Kolkata"


def test_ending_access_works_at_once_for_both_sides(filled, bob, make_actor, db):
    gid, pid = give_and_accept(filled, bob, "view_profile")
    assert bob.get(f"/family/patients/{pid}/summary").status_code == 200
    assert filled.delete(f"/family/grants/{gid}").status_code == 204
    assert code(bob.get(f"/family/patients/{pid}/summary")) == (403, "GRANT_REVOKED")
    assert bob.post(f"/family/grants/{gid}/accept").status_code == 404  # cannot be revived
    assert grants(bob)["received"] == []
    assert filled.delete(f"/family/grants/{gid}").status_code == 204  # twice is fine

    carol = make_actor("carol@example.com")
    gid, pid = give_and_accept(filled, carol, "view_profile")
    assert carol.delete(f"/family/grants/{gid}").status_code == 204
    assert code(carol.get(f"/family/patients/{pid}/summary")) == (403, "GRANT_REVOKED")
    assert [g["status"] for g in grants(filled)["given"]] == ["ended", "ended"]


def test_access_runs_out(filled, bob, db):
    gid, pid = give_and_accept(filled, bob, "view_profile", expires_in_days=30)
    db.execute(update(CaregiverGrant).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
    db.commit()
    assert code(bob.get(f"/family/patients/{pid}/summary")) == (403, "GRANT_REVOKED")
    assert grants(filled)["given"][0]["status"] == "expired"
    assert give(filled, bob.email, "view_records").status_code == 201  # makes room for a new one
    assert bob.get(f"/family/patients/{pid}/summary").status_code == 403  # not accepted yet


def test_access_goes_one_way_and_to_one_person(filled, bob, db):
    _, pid = give_and_accept(filled, bob, "view_profile")
    assert filled.get(f"/family/patients/{uid(db, bob)}/summary").status_code == 404
    assert bob.get(f"/family/patients/{uuid.uuid4()}/summary").status_code == 404
    # It opens the family view and nothing else.
    condition = filled.get("/conditions").json()
    condition = (condition["items"] if isinstance(condition, dict) else condition)[0]
    assert bob.delete(f"/conditions/{condition['id']}").status_code in (404, 405)
    assert "Asthma" not in bob.get("/conditions").text


def test_a_closed_account_is_not_shown(filled, bob, db):
    _, pid = give_and_accept(filled, bob, "view_profile")
    db.execute(update(User).where(User.email == filled.email).values(is_active=False))
    db.commit()
    assert bob.get(f"/family/patients/{pid}/summary").status_code == 404
    assert grants(bob)["received"] == []


def test_an_unverified_address_gets_nothing(alice, bob, db):
    gid = give(alice, bob.email).json()["id"]
    db.execute(update(User).where(User.email == bob.email).values(email_verified_at=None))
    db.commit()
    resp = bob.get("/family/grants")
    assert resp.status_code == 403 or resp.json()["received"] == []
    assert bob.post(f"/family/grants/{gid}/accept").status_code in (403, 404)


def test_the_patient_is_not_told_whether_an_account_exists(alice, bob):
    known, unknown = give(alice, bob.email), give(alice, "nobody@example.com")
    drop = {"id", "caregiver_email", "created_at"}
    assert {k: v for k, v in known.json().items() if k not in drop} == {
        k: v for k, v in unknown.json().items() if k not in drop
    }


def test_consent_is_recorded_with_what_it_covers(alice, bob, db):
    assert code(give(alice, bob.email, text_hash="0" * 64)) == (409, "CONSENT_TEXT_CHANGED")
    assert grants(alice)["given"] == []
    gid, _ = give_and_accept(alice, bob, "view_records", "view_profile")
    alice.delete(f"/family/grants/{gid}")
    rows = db.scalars(
        select(UserConsent)
        .where(UserConsent.consent_type == "caregiver_grant")
        .order_by(UserConsent.recorded_at)
    ).all()
    scope = {"grant_id": gid, "permissions": ["view_profile", "view_records"]}
    assert [(r.granted, r.scope) for r in rows] == [(True, scope), (False, scope)]
    assert rows[0].consent_text_hash
    assert "caregiver_grant" not in alice.get("/consents").text  # asked per person, not in general


def test_the_patient_sees_who_looked(filled, bob, db):
    _, pid = give_and_accept(filled, bob, "view_profile", "view_medications")
    bob.get(f"/family/patients/{pid}/summary")
    log = filled.get("/family/access-logs").json()
    assert log["total"] == 2
    assert {(r["caregiver_name"], r["resource_type"], r["action"]) for r in log["items"]} == {
        ("Bob", "view_profile", "viewed"),
        ("Bob", "view_medications", "viewed"),
    }
    assert bob.get("/family/access-logs").json()["total"] == 0
    filled.delete(f"/family/grants/{grants(filled)['given'][0]['id']}")
    bob.get(f"/family/patients/{pid}/summary")
    assert filled.get("/family/access-logs").json()["items"][0]["action"] == "blocked"
    row = db.scalars(select(CaregiverAccessLog)).first()
    assert str(row.actor_user_id) == uid(db, bob)
    for sql in (
        "UPDATE caregiver_access_logs SET action='viewed'",
        "DELETE FROM caregiver_access_logs",
    ):
        with pytest.raises(DBAPIError):
            db.execute(text(sql))
        db.rollback()


def test_the_audit_log_has_no_address(alice, bob, db):
    give_and_accept(alice, bob)
    rows = db.scalars(select(AuditLog).where(AuditLog.action.like("family.%"))).all()
    assert {r.action for r in rows} == {"family.grant_create", "family.grant_accept"}
    assert all(bob.email not in str(r.__dict__) for r in rows)


def test_bad_requests(alice, bob):
    assert give(alice, alice.email.upper()).status_code == 422  # not to yourself
    assert give(alice, bob.email, "manage_medications").status_code == 422  # without seeing them
    assert give(alice, bob.email, "see_everything").status_code == 422  # not offered
    assert give(alice, bob.email, permissions=[]).status_code == 422
    assert give(alice, bob.email).status_code == 201
    assert code(give(alice, bob.email.upper())) == (409, "GRANT_EXISTS")


def test_require_checks_the_named_permission(alice, bob, db):
    from app.core.errors import AppError
    from app.family.access import require

    _, pid = give_and_accept(alice, bob, "view_profile")
    actor = db.scalar(select(User).where(User.email == bob.email))
    assert require(db, uuid.UUID(pid), actor, "view_profile").permissions == ["view_profile"]
    with pytest.raises(AppError) as err:
        require(db, uuid.UUID(pid), actor, "view_records")
    assert err.value.code == "GRANT_PERMISSION_MISSING"


# -------------------------------------------------------------------------- changing medicines
def _med(actor, name="Metformin"):
    return next(m for m in actor.get("/medications?include_inactive=true").json()["items"]
                if m["display_name"] == name)  # fmt: skip


def test_seeing_medicines_is_not_changing_them(filled, bob):
    _, pid = give_and_accept(filled, bob, "view_medications")
    url = f"/family/patients/{pid}/medications"
    for resp in (
        bob.get(url),
        bob.post(url, json={"display_name": "Aspirin"}),
        bob.patch(f"{url}/{_med(filled)['id']}", json={"status": "stopped"}),
    ):
        assert code(resp) == (403, "GRANT_PERMISSION_MISSING")
    assert _med(filled)["status"] == "active"


def test_a_change_is_made_told_and_logged(filled, bob, db):
    _, pid = give_and_accept(filled, bob, "view_medications", "manage_medications")
    url = f"/family/patients/{pid}/medications"
    mid = bob.get(url).json()[0]["id"]
    resp = bob.patch(f"{url}/{mid}", json={"strength_text": " 850 mg ", "status": "paused"})
    assert resp.status_code == 200, resp.text
    med = _med(filled)
    assert (med["strength_text"], med["status"]) == ("850 mg", "paused")
    note = filled.get("/notifications").json()["items"][0]
    assert note["kind"] == "family_change" and note["title"].startswith("Bob")
    assert "“500 mg” to “850 mg”" in note["body"] and "“active” to “paused”" in note["body"]
    top = filled.get("/family/access-logs").json()["items"][0]
    assert (top["action"], top["medicine"]) == ("changed", "Metformin")
    row = db.scalar(select(AuditLog).where(AuditLog.action == "family.medication_update"))
    assert str(row.actor_user_id) == uid(db, bob) and "850" not in str(row.event_metadata)

    resp = bob.post(url, json={"display_name": "  Aspirin ", "strength_text": "75 mg"})
    assert resp.status_code == 201, resp.text
    assert _med(filled, "Aspirin")["verification_status"] == "patient_reported"
    assert bob.get("/medications").json()["total"] == 0  # not in the caregiver's own list
    # Saying the same again changes nothing and tells nobody.
    count = filled.get("/notifications").json()["total"]
    assert bob.patch(f"{url}/{mid}", json={"status": "paused"}).status_code == 200
    assert filled.get("/notifications").json()["total"] == count


def test_a_caregiver_cannot_reach_further(filled, bob, make_actor):
    gid, pid = give_and_accept(filled, bob, "view_medications", "manage_medications")
    url = f"/family/patients/{pid}/medications"
    mid = _med(filled)["id"]
    for bad in (
        {"reason": "x"},
        {"prescription_id": str(uuid.uuid4())},
        {"status": "entered_in_error"},
        {"display_name": "  "},
        {"display_name": None},
        {"strength_text": "x" * 65},
    ):
        assert bob.patch(f"{url}/{mid}", json=bad).status_code == 422, bad
    assert bob.post(url, json={"display_name": ""}).status_code == 422
    assert "reason" not in bob.get(url).json()[0]
    # A medicine of somebody else does not come along under this patient's address.
    carol = make_actor("carol@example.com")
    other = carol.post("/medications", json={"display_name": "Insulin"}).json()["id"]
    assert bob.patch(f"{url}/{other}", json={"status": "stopped"}).status_code == 404
    assert bob.patch(f"/medications/{mid}", json={"status": "stopped"}).status_code == 404
    filled.delete(f"/family/grants/{gid}")
    assert code(bob.patch(f"{url}/{mid}", json={"status": "stopped"})) == (403, "GRANT_REVOKED")
    assert _med(filled)["status"] == "active"


# ------------------------------------------------------------------ reminder times
PLAN = {"times": ["20:00", "08:00"], "start_date": date.today().isoformat()}


def _future_doses(db, actor):
    return db.scalars(
        select(DoseLog.scheduled_at)
        .where(
            DoseLog.patient_user_id == uuid.UUID(uid(db, actor)),
            DoseLog.status == "pending",
            DoseLog.scheduled_at > datetime.now(UTC),
        )
        .order_by(DoseLog.scheduled_at)
    ).all()


def test_changing_medicines_does_not_include_reminder_times(filled, bob):
    _, pid = give_and_accept(filled, bob, "view_medications", "manage_medications")
    mid = _med(filled)["id"]
    sid = filled.post(f"/medications/{mid}/schedules", json=PLAN).json()["id"]
    base = f"/family/patients/{pid}"
    for resp in (
        bob.get(f"{base}/reminders"),
        bob.post(f"{base}/medications/{mid}/reminders", json=PLAN),
        bob.patch(f"{base}/reminders/{sid}", json={"is_active": False}),
    ):
        assert code(resp) == (403, "GRANT_PERMISSION_MISSING")
    assert give(filled, "x@example.com", "manage_reminders").status_code == 422  # sees nothing


def test_reminder_times_are_set_told_and_logged(filled, bob, db):
    _, pid = give_and_accept(filled, bob, "view_medications", "manage_reminders")
    mid, base = _med(filled)["id"], f"/family/patients/{pid}"
    listed = bob.get(f"{base}/reminders").json()
    assert listed["timezone"] == "Asia/Kolkata" and listed["medicines"][0]["schedules"] == []
    resp = bob.post(f"{base}/medications/{mid}/reminders", json=PLAN)
    assert resp.status_code == 201, resp.text
    row = resp.json()
    assert (row["times"], row["timezone"]) == (["08:00", "20:00"], "Asia/Kolkata")
    assert filled.get(f"/medications/{mid}/schedules").json() == [row]
    assert _future_doses(db, filled)
    note = filled.get("/notifications").json()["items"][0]
    assert note["title"] == "Bob changed your reminders"
    assert note["body"].startswith("Metformin: added 08:00, 20:00 every day from ")

    url = f"{base}/reminders/{row['id']}"
    assert bob.patch(url, json={"times": ["09:30"], "days_of_week": [0, 2]}).status_code == 200
    db.expire_all()
    assert {t.astimezone(UTC).strftime("%H:%M") for t in _future_doses(db, filled)} <= {"04:00"}
    note = filled.get("/notifications").json()["items"][0]
    assert "from “08:00, 20:00 every day" in note["body"]
    assert "to “09:30 on Mon, Wed" in note["body"]
    top = filled.get("/family/access-logs").json()["items"][0]
    assert (top["resource_type"], top["action"]) == ("manage_reminders", "changed")
    assert top["medicine"] == "Metformin"

    count = filled.get("/notifications").json()["total"]
    assert bob.patch(url, json={"times": ["09:30"]}).status_code == 200  # the same again
    assert filled.get("/notifications").json()["total"] == count
    assert bob.patch(url, json={"is_active": False}).status_code == 200
    db.expire_all()
    assert _future_doses(db, filled) == []
    assert filled.get("/notifications").json()["items"][0]["body"].endswith("to “off”.")
    assert filled.patch(f"/schedules/{row['id']}", json={"is_active": True}).status_code == 200
    audit = db.scalar(select(AuditLog).where(AuditLog.action == "family.reminder_update"))
    assert str(audit.actor_user_id) == uid(db, bob)


def test_reminder_times_reach_no_further(filled, bob, make_actor):
    gid, pid = give_and_accept(filled, bob, "view_medications", "manage_reminders")
    mid, base = _med(filled)["id"], f"/family/patients/{pid}"
    sid = filled.post(f"/medications/{mid}/schedules", json=PLAN).json()["id"]
    for bad in (
        {"timezone": "Europe/Paris"},
        {"times": []},
        {"times": None},
        {"medication_id": mid},
        {"every_n_days": 3, "days_of_week": [1]},
        {"end_date": "2001-01-01"},
    ):
        assert bob.patch(f"{base}/reminders/{sid}", json=bad).status_code == 422, bad
    bad_zone = {**PLAN, "timezone": "Europe/Paris"}
    assert bob.post(f"{base}/medications/{mid}/reminders", json=bad_zone).status_code == 422
    # Not the medicines themselves, and nothing of somebody else.
    assert code(bob.get(f"{base}/medications")) == (403, "GRANT_PERMISSION_MISSING")
    carol = make_actor("carol@example.com")
    other = carol.post("/medications", json={"display_name": "Insulin"}).json()["id"]
    theirs = carol.post(f"/medications/{other}/schedules", json=PLAN).json()["id"]
    assert bob.post(f"{base}/medications/{other}/reminders", json=PLAN).status_code == 404
    assert bob.patch(f"{base}/reminders/{theirs}", json={"is_active": False}).status_code == 404
    filled.patch(f"/medications/{mid}", json={"status": "stopped"})
    assert bob.get(f"{base}/reminders").json()["medicines"] == []
    assert bob.patch(f"{base}/reminders/{sid}", json={"is_active": False}).status_code == 404
    filled.delete(f"/family/grants/{gid}")
    assert code(bob.get(f"{base}/reminders")) == (403, "GRANT_REVOKED")


# ------------------------------------------------------------------ emergency summary
def test_emergency_access_shows_only_what_the_patient_chose(filled, bob, make_actor):
    contact = {"name": "Ravi", "relationship": "brother", "phone_e164": "+919876543210"}
    assert filled.post("/emergency/contacts", json=contact).status_code == 201
    gid, pid = give_and_accept(filled, bob, "emergency_access")
    url = f"/family/patients/{pid}/emergency"
    body = bob.get(url).json()
    assert [a["substance"] for a in body["allergies"]] == ["Penicillin"]
    assert [c["name"] for c in body["contacts"]] == ["Ravi"]
    assert body["conditions"] is None and body["medications"] is None  # off unless chosen
    assert not any("sent to anyone" in t for t in body["limitations"])
    log = filled.get("/family/access-logs").json()["items"]
    assert [(r["resource_type"], r["action"]) for r in log] == [("emergency_access", "viewed")]
    # Opening the page is not opening the emergency summary, and it shows nothing else.
    page = bob.get(f"/family/patients/{pid}/summary").json()
    assert all(page["summary"][k] is None for k in SHARE_CATEGORIES)
    assert filled.get("/family/access-logs").json()["total"] == 1

    off = {"include_allergies": False, "include_contacts": False, "include_medications": True}
    assert filled.put("/emergency/settings", json=off).status_code == 200
    body = bob.get(url).json()
    assert body["allergies"] is None and body["contacts"] is None
    assert [m["display_name"] for m in body["medications"]] == ["Metformin"]

    other = make_actor("carol@example.com")
    assert other.get(url).status_code == 404
    give_and_accept(filled, other, "view_profile", "view_medications")
    assert code(other.get(url)) == (403, "GRANT_PERMISSION_MISSING")
    filled.delete(f"/family/grants/{gid}")
    assert code(bob.get(url)) == (403, "GRANT_REVOKED")

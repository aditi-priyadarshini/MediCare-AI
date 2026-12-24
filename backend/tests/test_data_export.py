"""A person's copy of their own data (spec 05 §7.7, §15.6)."""

import csv
import io
import json
import os
import time
import uuid
import zipfile
from datetime import UTC, date, datetime, timedelta

import pytest
from sqlalchemy import select, update

from app.assistant.models import ChatMessage, ChatSession
from app.audit.models import AuditLog
from app.exports import content, service
from app.exports.models import DataExport
from app.identity.models import SessionRecord, User
from app.medications.models import Medication
from app.models import Base
from app.patients.models import PatientAllergy, PatientCondition
from app.records.models import LabResult
from app.vitals.models import VitalReading

PDF = b"%PDF-1.4 a made-up report"


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_data_export": True})


def _uid(db, actor):
    return db.scalar(select(User.id).where(User.email == actor.email))


def _ask(actor, password=None):
    return actor.post("/security/data-export", json={"password": password or actor.password})


def _latest(actor):
    return actor.get("/security/data-export").json()["export"]


def _link(actor, export_id):
    return actor.post(f"/security/data-export/{export_id}/link")


def _open(actor) -> zipfile.ZipFile:
    path = _link(actor, _latest(actor)["id"]).json()["path"]
    resp = actor.get(path)
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"] == "application/zip"
    return zipfile.ZipFile(io.BytesIO(resp.content))


def _fill(db, actor, word):
    """Something in the main tables; `word` makes one person's data recognisable."""
    uid = _uid(db, actor)
    chat = ChatSession(patient_user_id=uid, title=f"{word} chat")
    db.add(chat)
    db.flush()
    db.add_all(
        [
            ChatMessage(session_id=chat.id, role="user", content=f"{word} question"),
            PatientCondition(
                patient_user_id=uid, display_name=f"{word} asthma", onset_date=date(2020, 1, 1)
            ),
            PatientAllergy(patient_user_id=uid, substance=f"{word} nuts", reaction="Rash"),
            Medication(patient_user_id=uid, display_name=f"{word} pill", strength_text="5 mg"),
            LabResult(
                patient_user_id=uid,
                test_name=f"={word} HbA1c",
                value_numeric=7.1,
                unit="%",
                observed_on=date(2026, 1, 2),
            ),
            LabResult(
                patient_user_id=uid,
                test_name=f"{word} mistake",
                value_numeric=1,
                observed_on=date(2026, 1, 3),
                status="entered_in_error",
            ),
        ]
    )
    db.commit()


def _upload(actor, title):
    row = actor.post("/records", json={"record_type": "lab_report", "title": title}).json()
    resp = actor.put(f"/records/{row['id']}/file", files={"file": ("../my report.pdf", PDF)})
    if resp.status_code == 405:
        resp = actor.post(f"/records/{row['id']}/file", files={"file": ("../my report.pdf", PDF)})
    assert resp.status_code < 300, resp.text
    return row["id"]


# --------------------------------------------------------------------------------- contents
def test_every_table_with_personal_data_is_exported_or_left_out_on_purpose():
    tables = Base.metadata.tables
    personal, grew = {"users"}, True
    while grew:  # a table is personal when it points at a personal one
        found = {
            t.name
            for t in tables.values()
            if any(f.column.table.name in personal for c in t.columns for f in c.foreign_keys)
        }
        grew = not found <= personal
        personal |= found
    listed = set(content.TABLES) | set(content.LEFT_OUT)
    assert personal - listed == set(), "decide whether these belong in the data export"
    assert listed - set(tables) == set()
    assert not set(content.TABLES) & set(content.LEFT_OUT)


def test_no_secret_column_is_exported():
    risky = ("hash", "secret", "token", "password", "encrypted", "_key")
    allowed = {"file_sha256", "excerpt_hash", "consent_text_hash"}
    for name in content.TABLES:
        for column in Base.metadata.tables[name].columns:
            if any(word in column.name for word in risky) and column.name not in allowed:
                assert column.name in content._HIDDEN, f"{name}.{column.name}"


def test_the_zip_holds_everything_of_the_caller_and_nothing_of_anyone_else(alice, bob, db):
    _fill(db, alice, "ALICE")
    _fill(db, bob, "BOBBY")
    record_id = _upload(alice, "ALICE scan")
    _upload(bob, "BOBBY scan")
    resp = _ask(alice)
    assert resp.status_code == 202, resp.text
    z = _open(alice)
    assert z.testzip() is None
    names = z.namelist()
    fixed = {"export.json", "fhir/bundle.json", "health-summary.html", "timeline.csv", "README.txt"}
    documents = [n for n in names if n.startswith("documents/")]
    assert set(names) == fixed | set(documents)
    assert len(documents) == 1 and ".." not in documents[0]
    assert z.read(documents[0]) == PDF

    everything = "".join(z.read(n).decode() for n in fixed)
    assert "ALICE" in everything and "BOBBY" not in everything
    assert bob.email not in everything and str(_uid(db, bob)) not in everything

    doc = json.loads(z.read("export.json"))
    assert doc["schema_version"] == "1.0"
    assert set(doc["data"]) == set(content.TABLES)
    assert doc["data"]["chat_messages"][0]["content"] == "ALICE question"
    assert doc["data"]["health_records"][0]["file_in_this_export"] == documents[0]
    assert {r["status"] for r in doc["data"]["lab_results"]} == {"active", "entered_in_error"}
    assert "argon2" not in everything

    entries = json.loads(z.read("fhir/bundle.json"))["entry"]
    kinds = sorted(e["resource"]["resourceType"] for e in entries)
    assert kinds == [
        "AllergyIntolerance",
        "Condition",
        "DocumentReference",
        "MedicationStatement",
        "Observation",
        "Patient",
    ]
    assert "ALICE mistake" not in z.read("fhir/bundle.json").decode()
    known = {e["fullUrl"] for e in entries}
    for e in entries:
        r = e["resource"]
        subject = r.get("subject") or r.get("patient")
        assert r["resourceType"] == "Patient" or subject["reference"] in known
    linked = next(e["resource"] for e in entries if e["resource"]["id"] == record_id)
    assert linked["content"][0]["attachment"]["url"] in names


def test_readable_files_are_safe_to_open(alice, db):
    _fill(db, alice, "<script>alert(1)</script>")
    _ask(alice)
    z = _open(alice)
    page = z.read("health-summary.html").decode()
    assert "<script" not in page and "&lt;script&gt;" in page
    assert "7.1 %" in page and "mistake" not in page
    rows = list(csv.reader(io.StringIO(z.read("timeline.csv").decode("utf-8-sig"))))
    assert rows[0][0] == "day" and len(rows) > 4
    titles = [r[4] for r in rows[1:]]
    assert any(t.startswith("'=") for t in titles)  # not run as a formula
    assert not any(t.startswith("=") for t in titles)


def test_the_page_to_print_has_the_home_readings(alice, db):
    at = datetime(2026, 11, 1, 3, 0, tzinfo=UTC)
    pressure = {"kind": "blood_pressure", "value": 130, "diastolic": 85}
    db.add(VitalReading(patient_user_id=_uid(db, alice), measured_at=at, **pressure))
    db.commit()
    page = content.summary_page(db, _uid(db, alice), at)
    assert "<td>2026-11-01</td><td>08:30</td><td>Blood pressure</td><td>130/85 mmHg</td>" in page


def test_an_account_without_any_health_data_still_gets_a_file(alice):
    _ask(alice)
    z = _open(alice)
    assert "Nothing recorded." in z.read("health-summary.html").decode()


def test_a_missing_upload_is_named_and_does_not_stop_the_export(alice, app, settings):
    _upload(alice, "Scan")
    for root, _dirs, files in os.walk(settings.storage_dir):
        for f in files:
            os.unlink(os.path.join(root, f))
    _ask(alice)
    assert "my report.pdf" in _open(alice).read("README.txt").decode()


# ----------------------------------------------------------------------------------- access
def test_asking_needs_the_password(alice, db):
    assert alice.post("/security/data-export", json={}).status_code == 403
    resp = _ask(alice, "wrong-password")
    assert resp.status_code == 403 and resp.json()["error"]["code"] == "REAUTH_FAILED"
    assert _latest(alice) is None


def test_an_account_without_a_password_needs_a_recent_sign_in(alice, db):
    uid = _uid(db, alice)
    db.execute(update(User).where(User.id == uid).values(password_hash=None))
    db.commit()
    assert alice.get("/security/data-export").json()["password_needed"] is False
    assert alice.post("/security/data-export", json={}).status_code == 202
    db.execute(
        update(SessionRecord)
        .where(SessionRecord.user_id == uid)
        .values(created_at=datetime.now(UTC) - timedelta(hours=1))
    )
    db.commit()
    resp = alice.post("/security/data-export", json={})
    assert resp.status_code == 403 and resp.json()["error"]["code"] == "REAUTH_REQUIRED"


def test_a_link_works_once_and_only_for_its_owner(alice, bob, db):
    _ask(alice)
    export_id = _latest(alice)["id"]
    assert _link(bob, export_id).status_code == 404
    path = _link(alice, export_id).json()["path"]
    assert bob.get(path).status_code == 404  # and bob's attempt does not use it up
    assert alice.get(path).status_code == 200
    again = alice.get(path)
    assert again.status_code == 404 and again.json()["error"]["code"] == "EXPORT_LINK_INVALID"
    first, second = (_link(alice, export_id).json()["path"] for _ in range(2))
    assert alice.get(first).status_code == 404  # a new link replaces the old one
    assert alice.get(second).status_code == 200
    actions = set(db.scalars(select(AuditLog.action)))
    assert {
        "security.data_export_requested",
        "security.data_export_ready",
        "security.data_export_downloaded",
    } <= actions


def test_an_old_link_is_refused(alice, db):
    _ask(alice)
    path = _link(alice, _latest(alice)["id"]).json()["path"]
    db.execute(update(DataExport).values(link_expires_at=datetime.now(UTC) - timedelta(seconds=1)))
    db.commit()
    assert alice.get(path).status_code == 404


def test_the_link_is_not_stored_in_clear(alice, db):
    _ask(alice)
    token = _link(alice, _latest(alice)["id"]).json()["path"].split("token=")[1]
    row = db.scalar(select(DataExport))
    assert row.link_hash and token not in row.link_hash


def test_an_export_whose_file_is_gone_is_shown_as_expired(alice, settings):
    """Exports are not in backups, so this is the state after a restore."""
    _ask(alice)
    folder = os.path.join(settings.storage_dir, "exports")
    for name in os.listdir(folder):
        os.unlink(os.path.join(folder, name))
    assert _link(alice, _latest(alice)["id"]).status_code == 404
    assert _latest(alice)["status"] == "expired"


# -------------------------------------------------------------------------------- lifecycle
def _files(settings):
    folder = os.path.join(settings.storage_dir, "exports")
    return os.listdir(folder) if os.path.isdir(folder) else []


def test_only_one_is_made_at_a_time_and_a_new_one_replaces_the_old(alice, db, settings):
    _ask(alice)
    first = _latest(alice)["id"]
    _ask(alice)
    assert len(_files(settings)) == 1
    assert db.get(DataExport, uuid.UUID(first)).status == "expired"
    db.add(DataExport(user_id=_uid(db, alice), status="running"))
    db.commit()
    resp = _ask(alice)
    assert resp.status_code == 409 and resp.json()["error"]["code"] == "EXPORT_IN_PROGRESS"


def test_purge_deletes_old_exports_stray_files_and_gives_up_on_stuck_ones(
    alice, bob, app, db, settings
):
    _ask(alice)
    _ask(bob)
    db.execute(
        update(DataExport)
        .where(DataExport.user_id == _uid(db, alice))
        .values(expires_at=datetime.now(UTC) - timedelta(seconds=1))
    )
    db.add(
        DataExport(
            user_id=_uid(db, alice),
            status="running",
            updated_at=datetime.now(UTC) - timedelta(hours=2),
        )
    )
    db.commit()
    folder = os.path.join(settings.storage_dir, "exports")
    for name, age in (("old.part", 7200), ("fresh.part", 0)):
        open(os.path.join(folder, name), "w").close()
        os.utime(os.path.join(folder, name), (time.time() - age,) * 2)
    assert service.purge(app.state.sessionmaker, settings.storage_dir) == 1
    left = _files(settings)
    assert "fresh.part" in left and "old.part" not in left and len(left) == 2
    db.expire_all()
    of_alice = select(DataExport.status).where(DataExport.user_id == _uid(db, alice))
    assert sorted(db.scalars(of_alice)) == ["expired", "failed"]
    assert _latest(bob)["status"] == "ready"


@pytest.mark.parametrize("broken", ["space", "bug"])
def test_a_failed_build_is_reported_and_leaves_no_file(alice, settings, monkeypatch, broken):
    if broken == "space":
        monkeypatch.setattr(service, "SPARE_BYTES", 10**18)
    else:
        monkeypatch.setattr(content, "collect", lambda *a: 1 / 0)
    assert _ask(alice).status_code == 202
    assert _latest(alice)["status"] == "failed"
    assert _files(settings) == []
    monkeypatch.undo()
    assert _ask(alice).status_code == 202
    assert _latest(alice)["status"] == "ready"


def test_the_server_purges_while_it_runs(alice, app, db, settings):
    from fastapi.testclient import TestClient

    _ask(alice)
    db.execute(update(DataExport).values(expires_at=datetime.now(UTC) - timedelta(seconds=1)))
    db.commit()
    with TestClient(app):
        deadline = time.monotonic() + 10
        while _files(settings) and time.monotonic() < deadline:
            time.sleep(0.05)
    assert _files(settings) == []


def test_off_means_not_there(settings, outbox, google):
    from fastapi.testclient import TestClient

    from app.main import create_app

    app = create_app(
        settings.model_copy(update={"feature_data_export": False}), email=outbox, google=google
    )
    assert TestClient(app).get("/api/v1/security/data-export").status_code in (401, 404)
    app.state.engine.dispose()

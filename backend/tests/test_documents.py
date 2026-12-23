"""Reading a stored document: nothing counts until the person confirms (spec 05 §4.2)."""

import io
import uuid
from datetime import timedelta

import pytest
from PIL import Image
from sqlalchemy import func, select, update

from app.audit.models import AuditLog
from app.documents import service as svc
from app.documents.models import DocumentJob, DocumentReview
from app.main import create_app
from app.medications.models import DoseLog, Medication
from app.records import extract
from app.records.models import HealthRecord, LabResult
from tests.conftest import Actor

LAB = [
    "SUNRISE PATHOLOGY LAB",
    "Patient Name: Somebody Else",
    "Reported: 13/11/2026",
    "COMPLETE BLOOD COUNT",
    "Hemoglobin 11.2 g/dL 12.0 - 15.5",
    "Platelet 250 thou/ul 150 - 400",
]
RX = [
    "Dr. Anita Rao MBBS",
    "Date: 23/11/2026",
    "Diagnosis: Type 2 diabetes",
    "Rx",
    "Tab. Metformin 500 mg 1-0-1 after food",
    "Cap. Omeprazole 20 mg OD before food",
]


def pdf(lines: list[str]) -> bytes:
    """A one-page PDF with a real text layer."""
    text = b" ".join(
        b"(" + ln.replace("(", "[").replace(")", "]").encode() + b") Tj 0 -16 Td" for ln in lines
    )
    stream = b"BT /F1 11 Tf 40 780 Td " + text + b" ET"
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R "
        b"/Resources << /Font << /F1 5 0 R >> >> >>",
        b"<< /Length %d >>\nstream\n%s\nendstream" % (len(stream), stream),
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out, offsets = b"%PDF-1.4\n", []
    for i, obj in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj\n%s\nendobj\n" % (i, obj)
    start = len(out)
    out += b"xref\n0 6\n0000000000 65535 f \n"
    out += b"".join(b"%010d 00000 n \n" % o for o in offsets)
    return out + b"trailer << /Size 6 /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % start


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_documents": True})


def document(actor, lines=LAB, data=None) -> str:
    r = actor.post("/records", json={"record_type": "other", "title": "Scan"})
    rid = r.json()["id"]
    files = {"file": ("a.pdf", data or pdf(lines), "application/pdf")}
    assert actor.post(f"/records/{rid}/file", files=files).status_code == 200
    return rid


def read(actor, rid) -> dict:
    r = actor.post("/documents/process", json={"record_id": rid})
    assert r.status_code == 202, r.text
    got = actor.get(f"/documents/{rid}/extractions")
    assert got.status_code == 200, got.text
    return got.json()


def review(got, **change) -> dict:
    d = got["draft"]
    record = {k: v for k, v in d["record"].items() if k != "date_ambiguous"}
    body = {
        "job_id": got["job"]["id"],
        "record": record | {"title": record["title"] or "My document"},
        "labs": [
            {
                "test_name": r["test_name"],
                "value_numeric": float(r["result"]),
                "unit": r["unit"],
                "ref_low": r["ref_low"],
                "ref_high": r["ref_high"],
                "observed_on": record["record_date"],
            }
            for r in d["labs"]
        ],
        "medicines": [
            {k: m[k] for k in ("display_name", "strength_text", "form", "instructions")}
            for m in d["medicines"]
        ],
    }
    return body | change


def count(db, model) -> int:
    db.expire_all()
    return db.scalar(select(func.count()).select_from(model))


def code(resp) -> tuple[int, str]:
    return resp.status_code, resp.json()["error"]["code"]


# ------------------------------------------------------------------------------ the whole way
def test_nothing_is_saved_until_confirmed(alice, db):
    rid = document(alice)
    got = read(alice, rid)
    assert got["job"]["status"] == "ready" and got["review"] is None
    draft = got["draft"]
    assert [r["test_name"] for r in draft["labs"]] == ["Hemoglobin", "Platelet"]
    assert draft["record"]["record_type"] == "lab_report" and draft["name_fits"] is False
    assert count(db, LabResult) == 0
    assert db.get(HealthRecord, uuid.UUID(rid)).title == "Scan"

    body = review(got)
    body["labs"] = body["labs"][:1]
    body["labs"][0]["value_numeric"] = 11.7  # corrected
    saved = alice.post(f"/documents/{rid}/review", json=body)
    assert saved.status_code == 200, saved.text
    again = alice.get(f"/documents/{rid}/extractions").json()
    assert again["review"]["labs"][0]["value_numeric"] == 11.7
    assert again["draft"]["labs"][0]["result"] == "11.2"  # what was read stays comparable
    assert count(db, LabResult) == 0

    done = alice.post(f"/documents/{rid}/confirm", json={"job_id": body["job_id"]})
    assert done.status_code == 200, done.text
    assert done.json() == {"record_id": rid, "labs_created": 1, "medicines_created": 0}
    (lab,) = db.scalars(select(LabResult)).all()
    assert (float(lab.value_numeric), lab.flag, str(lab.record_id)) == (11.7, "low", rid)
    assert lab.verification_status == "patient_reported"
    assert db.get(HealthRecord, uuid.UUID(rid)).record_type == "lab_report"
    assert alice.get(f"/documents/{rid}/extractions").json()["job"]["status"] == "confirmed"


def test_a_prescription_gives_medicines_without_a_schedule(alice, db):
    alice.post("/medications", json={"display_name": "omeprazole"})
    rid = document(alice, RX)
    got = read(alice, rid)
    listed = {m["display_name"]: m["already_listed"] for m in got["draft"]["medicines"]}
    assert listed == {"Metformin": False, "Omeprazole": True}
    assert got["draft"]["diagnosis"] == "Type 2 diabetes"
    assert got["draft"]["record"]["provider_name"] == "Dr Anita Rao"
    body = review(got)
    body["medicines"] = body["medicines"][:1]
    alice.post(f"/documents/{rid}/review", json=body)
    done = alice.post(f"/documents/{rid}/confirm", json={"job_id": body["job_id"]})
    assert done.json()["medicines_created"] == 1
    med = db.scalar(select(Medication).where(Medication.display_name == "Metformin"))
    assert (med.strength_text, med.instructions) == ("500 mg", "1-0-1 after food")
    assert med.verification_status == "patient_reported"
    assert count(db, DoseLog) == 0
    assert alice.get("/conditions").json()["total"] == 0  # a diagnosis is shown, never added


# ------------------------------------------------------------------------------- order and age
def test_confirming_needs_a_review_and_works_once(alice, db):
    rid = document(alice)
    got = read(alice, rid)
    job = {"job_id": got["job"]["id"]}
    assert code(alice.post(f"/documents/{rid}/confirm", json=job)) == (
        409,
        "EXTRACTION_UNCONFIRMED",
    )
    alice.post(f"/documents/{rid}/review", json=review(got))
    assert alice.post(f"/documents/{rid}/confirm", json=job).status_code == 200
    twice = alice.post(f"/documents/{rid}/confirm", json=job)
    assert code(twice) == (409, "ALREADY_CONFIRMED")
    assert count(db, LabResult) == 2


@pytest.mark.parametrize("change", ["replaced", "removed", "archived", "read again"])
def test_an_outdated_reading_cannot_be_saved(alice, db, change):
    rid = document(alice)
    got = read(alice, rid)
    alice.post(f"/documents/{rid}/review", json=review(got))
    if change == "replaced":
        alice.post(f"/records/{rid}/file", files={"file": ("b.pdf", pdf(RX), "application/pdf")})
    elif change == "removed":
        alice.delete(f"/records/{rid}/file")
    elif change == "archived":
        alice.patch(f"/records/{rid}", json={"status": "entered_in_error"})
    else:
        read(alice, rid)
    resp = alice.post(f"/documents/{rid}/confirm", json={"job_id": got["job"]["id"]})
    assert code(resp) == (409, "DOCUMENT_CHANGED")
    assert count(db, LabResult) == 0


def test_notes_are_kept_unless_changed(alice, db):
    rid = document(alice)
    alice.patch(f"/records/{rid}", json={"notes": "My own words"})
    got = read(alice, rid)
    alice.post(f"/documents/{rid}/review", json=review(got))
    alice.post(f"/documents/{rid}/confirm", json={"job_id": got["job"]["id"]})
    assert db.get(HealthRecord, uuid.UUID(rid)).notes == "My own words"


def test_all_or_nothing(alice, db, monkeypatch):
    rid = document(alice, [RX[1], *LAB[4:], *RX[4:]])
    got = read(alice, rid)
    assert alice.post(f"/documents/{rid}/review", json=review(got)).status_code == 200
    monkeypatch.setattr("app.documents.router.MAX_MEDICATIONS", 1)
    assert len(got["draft"]["labs"]) == len(got["draft"]["medicines"]) == 2
    resp = alice.post(f"/documents/{rid}/confirm", json={"job_id": got["job"]["id"]})
    assert code(resp) == (409, "LIMIT_REACHED")
    assert count(db, LabResult) == count(db, Medication) == 0
    assert db.get(HealthRecord, uuid.UUID(rid)).title == "Scan"


@pytest.mark.parametrize(
    "change",
    [
        {"record": {"record_type": "other", "title": " "}},
        {"labs": [{"test_name": "X", "observed_on": "2999-01-01", "value_text": "1"}]},
        {"medicines": [{"display_name": "  "}]},
        {"medicines": [{"display_name": "A b"}, {"display_name": "a B"}]},
        {"medicines": [{"display_name": "Abc", "verification_status": "clinician_confirmed"}]},
    ],
)
def test_corrections_follow_the_rules_for_typed_entries(alice, db, change):
    rid = document(alice)
    got = read(alice, rid)
    resp = alice.post(f"/documents/{rid}/review", json=review(got, **change))
    assert resp.status_code == 422
    assert count(db, DocumentReview) == 0


# ------------------------------------------------------------------------------------ the job
def test_one_reading_at_a_time_and_a_dead_one_is_given_up(alice, db, monkeypatch):
    rid = document(alice)
    monkeypatch.setattr(svc, "run", lambda *a: None)  # as if the server stopped
    body = {"record_id": rid}
    job = alice.post("/documents/process", json=body).json()
    assert code(alice.post("/documents/process", json=body)) == (409, "DOCUMENT_PROCESSING")
    got = alice.get(f"/documents/{rid}/extractions").json()
    assert got["job"]["status"] == "pending" and got["draft"] is None
    db.execute(update(DocumentJob).values(updated_at=svc.now() - timedelta(minutes=11)))
    db.commit()
    late = alice.get(f"/documents/jobs/{job['id']}").json()
    assert (late["status"], late["error_code"]) == ("failed", "INTERRUPTED")
    assert alice.post("/documents/process", json=body).status_code == 202


@pytest.mark.parametrize(
    "problem,expected",
    [
        (extract.ScanUnavailable("x", "PDF_ENCRYPTED", 422), "PDF_ENCRYPTED"),
        (RuntimeError("Hemoglobin 11.2"), "READING_FAILED"),
        (extract.Extracted(" ", "ocr", 1, 1), "NO_TEXT_FOUND"),
    ],
)
def test_a_failed_reading_says_why_without_quoting_the_page(
    alice, db, monkeypatch, caplog, problem, expected
):
    def fake(*a, **k):
        if isinstance(problem, Exception):
            raise problem
        return problem

    monkeypatch.setattr(extract, "extract_text", fake)
    got = read(alice, document(alice))
    assert (got["job"]["status"], got["job"]["error_code"]) == ("failed", expected)
    assert got["draft"] is None
    assert "Hemoglobin" not in caplog.text


def test_a_busy_scanner_is_waited_for(alice, monkeypatch):
    real, tries = extract.extract_text, []

    def busy_twice(*a, **k):
        tries.append(1)
        if len(tries) < 3:
            raise extract.ScanUnavailable("busy", "SCAN_BUSY", 429)
        return real(*a, **k)

    monkeypatch.setattr(extract, "extract_text", busy_twice)
    monkeypatch.setattr(svc, "BUSY_WAIT_SECONDS", 0)
    assert read(alice, document(alice))["job"]["status"] == "ready"


# --------------------------------------------------------------------------- access and privacy
def test_another_person_reaches_nothing(alice, bob, db):
    rid = document(alice)
    got = read(alice, rid)
    body = review(got)
    for resp in (
        bob.post("/documents/process", json={"record_id": rid}),
        bob.get(f"/documents/jobs/{body['job_id']}"),
        bob.get(f"/documents/{rid}/extractions"),
        bob.post(f"/documents/{rid}/review", json=body),
        bob.post(f"/documents/{rid}/confirm", json={"job_id": body["job_id"]}),
    ):
        assert resp.status_code == 404
    # Nor does a job of one's own open somebody else's record, or the other way round.
    own = document(bob)
    assert bob.post(f"/documents/{own}/review", json=body).status_code == 404


def test_audit_holds_counts_never_values(alice, db):
    rid = document(alice)
    got = read(alice, rid)
    alice.post(f"/documents/{rid}/review", json=review(got))
    alice.post(f"/documents/{rid}/confirm", json={"job_id": got["job"]["id"]})
    rows = db.scalars(select(AuditLog).where(AuditLog.action.like("document.%"))).all()
    assert {r.action for r in rows} == {"document.read", "document.review", "document.confirm"}
    assert "Hemoglobin" not in str([r.event_metadata for r in rows])


def test_a_record_without_a_file_cannot_be_read(alice):
    rid = alice.post("/records", json={"record_type": "other", "title": "x"}).json()["id"]
    assert alice.post("/documents/process", json={"record_id": rid}).status_code == 404
    assert alice.get(f"/documents/{rid}/extractions").status_code == 404


def test_switched_off_it_does_not_exist(settings, outbox, google, make_actor):
    app = create_app(
        settings.model_copy(update={"feature_documents": False}), email=outbox, google=google
    )
    try:
        anyone = Actor(app, outbox, "off@example.com")
        assert anyone.get(f"/documents/{uuid.uuid4()}/extractions").status_code in (401, 404)
        assert app.openapi()  # still starts
    finally:
        app.state.engine.dispose()


# ------------------------------------------------------------------------------------ preview
def _image(resp) -> Image.Image:
    assert resp.status_code == 200, resp.text
    assert resp.headers["content-type"] == "image/jpeg"
    assert resp.headers["cache-control"] == "no-store"
    assert resp.headers["x-content-type-options"] == "nosniff"
    return Image.open(io.BytesIO(resp.content))


def test_a_pdf_page_is_shown_as_a_picture(alice, bob, db):
    rid = document(alice)
    resp = alice.get(f"/documents/{rid}/preview")
    img = _image(resp)
    assert img.width == 1400 and resp.headers["x-page-count"] == "1"
    assert min(img.convert("L").getdata()) < 100  # there is text on it, not an empty sheet
    assert b"PDF" not in resp.content[:20]
    assert alice.get(f"/documents/{rid}/preview?page=2").status_code == 422
    assert alice.get(f"/documents/{rid}/preview?page=0").status_code == 422
    assert bob.get(f"/documents/{rid}/preview").status_code == 404
    seen = db.scalars(select(AuditLog).where(AuditLog.action == "document.preview")).all()
    assert [str(r.resource_id) for r in seen] == [rid]


def test_a_photo_loses_its_hidden_data_and_is_upright(alice):
    exif = Image.Exif()
    exif[0x0112] = 6  # taken with the phone turned
    exif[0x010F] = "SecretPhone"
    raw = io.BytesIO()
    Image.new("RGB", (40, 20), "white").save(raw, "JPEG", exif=exif)
    rid = document(alice, data=raw.getvalue())
    resp = alice.get(f"/documents/{rid}/preview")
    img = _image(resp)
    assert (img.width, img.height) == (20, 40)
    assert not img.getexif() and b"SecretPhone" not in resp.content


@pytest.mark.parametrize("data", [b"%PDF-1.4\nbroken", b"\x89PNG\r\n\x1a\n" + b"\x00" * 32])
def test_a_damaged_file_is_not_an_error_page(alice, data):
    rid = document(alice, data=data)
    assert code(alice.get(f"/documents/{rid}/preview")) == (422, "PREVIEW_UNAVAILABLE")


def test_an_enormous_photo_is_refused(alice, app):
    raw = io.BytesIO()
    Image.new("L", (60, 60)).save(raw, "PNG")
    rid = document(alice, data=raw.getvalue())
    app.state.settings.scan_max_pixels = 1000
    assert alice.get(f"/documents/{rid}/preview").status_code == 422


# ------------------------------------------------------------------- compared with the current list
@pytest.mark.parametrize(
    ("strengths", "expected"),
    [
        (["500 MG"], (True, ["500 MG"], False)),
        (["850 mg"], (True, ["850 mg"], True)),
        (["500 mcg"], (True, ["500 mcg"], True)),  # another unit is another strength
        ([None], (True, [], None)),  # cannot be compared
        (["850 mg", "500mg"], (True, ["850 mg", "500mg"], False)),  # takes both
        (["850 mg", None], (True, ["850 mg"], None)),
        ([], (False, [], None)),
    ],
)
def test_a_different_strength_is_pointed_out(alice, strengths, expected):
    for s in strengths:
        alice.post("/medications", json={"display_name": "metformin", "strength_text": s})
    med = read(alice, document(alice, RX))["draft"]["medicines"][0]
    assert med["display_name"] == "Metformin" and med["strength_text"] == "500 mg"
    assert (med["already_listed"], med["listed_strengths"], med["strength_differs"]) == expected


def test_current_medicines_missing_from_a_prescription(alice, bob):
    alice.post("/medications", json={"display_name": "Aspirin"})
    alice.post("/medications", json={"display_name": "Metformin"})
    old = alice.post("/medications", json={"display_name": "Old one"}).json()["id"]
    alice.patch(f"/medications/{old}", json={"status": "stopped"})
    bob.post("/medications", json={"display_name": "Insulin"})
    assert read(alice, document(alice, RX))["draft"]["not_on_document"] == ["Aspirin"]

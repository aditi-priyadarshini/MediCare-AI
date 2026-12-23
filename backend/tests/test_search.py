"""Search across a person's own health data."""

from datetime import UTC, date, datetime

import pytest
from sqlalchemy import insert, select

from app.assistant.models import ChatMessage, ChatSession
from app.discovery.models import Appointment, Doctor, ProviderSource
from app.identity.models import User
from app.medications.models import Medication, Prescription
from app.patients.models import EmergencyContact, PatientAllergy, PatientCondition
from app.records.models import HealthRecord, LabResult
from app.safety.models import AdverseEventReport
from app.search.service import TYPES, snippet


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_search": True})


def _uid(db, actor):
    return db.scalar(select(User.id).where(User.email == actor.email))


def _find(actor, q):
    resp = actor.post("/search", json={"q": q})
    assert resp.status_code == 200, resp.text
    return resp.json()


def _titles(actor, q):
    return [i["title"] for i in _find(actor, q)["items"]]


def _fill(db, actor, word):
    """One entry of every type that contains `word`."""
    uid = _uid(db, actor)
    source = ProviderSource(
        name=f"Directory of {actor.email}",
        kind="directory",
        jurisdiction="IN",
        retrieved_on=date.today(),
        stale_after_hours=999,
    )
    chat = ChatSession(patient_user_id=uid, title="New chat")
    db.add_all([source, chat])
    db.flush()
    doctor = Doctor(
        display_name=f"Dr {word}",
        city="Pune",
        source_id=source.id,
        source_observed_at=datetime.now(UTC),
    )
    db.add(doctor)
    db.flush()
    db.add_all(
        [
            Medication(patient_user_id=uid, display_name=f"{word} pill", strength_text="5 mg"),
            PatientCondition(patient_user_id=uid, display_name=f"{word} asthma"),
            PatientAllergy(patient_user_id=uid, substance="Nuts", reaction=f"{word} rash"),
            LabResult(
                patient_user_id=uid,
                test_name=f"{word} HbA1c",
                value_numeric=7.10,
                unit="%",
                observed_on=date(2026, 1, 2),
            ),
            HealthRecord(
                patient_user_id=uid, record_type="other", title="Scan", notes=f"see {word} page"
            ),
            Prescription(patient_user_id=uid, prescriber_name=f"Dr {word} Sen"),
            Appointment(
                patient_user_id=uid,
                doctor_id=doctor.id,
                preferred_date=date(2026, 2, 2),
                mode="request_only",
                status="request_only",
            ),
            AdverseEventReport(
                patient_user_id=uid,
                medication_name="Pill",
                reaction=f"{word} itch",
                severity="mild",
            ),
            EmergencyContact(patient_user_id=uid, name=f"{word} aunt", phone_e164="+911234567890"),
            ChatMessage(session_id=chat.id, role="user", content=f"what does {word} mean?"),
        ]
    )
    db.commit()


def test_finds_every_type_and_only_the_callers_own(alice, bob, db):
    _fill(db, alice, "Zebra")
    _fill(db, bob, "Zebra")
    found = _find(alice, "zebra")
    assert [i["type"] for i in found["items"]] == list(TYPES)
    assert found["totals"] == dict.fromkeys(TYPES, 1)
    theirs = {i["id"] for i in _find(bob, "zebra")["items"]}
    assert theirs and not theirs & {i["id"] for i in found["items"]}


def test_every_word_must_be_in_the_same_entry(alice, db):
    _fill(db, alice, "Zebra")
    assert _titles(alice, "5  ZEBRA") == ["Zebra pill 5 mg"]
    assert _titles(alice, "zebra 7.1") == ["Zebra HbA1c"]
    assert _titles(alice, "zebra unicorn") == []


def test_mistakes_are_not_found(alice, db):
    uid = _uid(db, alice)
    db.add_all(
        [
            Medication(patient_user_id=uid, display_name="Oops pill", status="entered_in_error"),
            PatientCondition(patient_user_id=uid, display_name="Oops", status="entered_in_error"),
        ]
    )
    db.commit()
    assert _find(alice, "oops") == {"items": [], "totals": {}}


def test_wildcards_are_ordinary_characters(alice, db):
    uid = _uid(db, alice)
    db.add_all(
        [
            HealthRecord(patient_user_id=uid, record_type="other", title="50% off"),
            HealthRecord(patient_user_id=uid, record_type="other", title="500 off"),
        ]
    )
    db.commit()
    assert _titles(alice, "50%") == ["50% off"]
    assert _titles(alice, "__") == []


def test_at_most_five_of_a_type_with_the_full_count_and_title_matches_first(alice, db):
    uid = _uid(db, alice)
    for n in range(1, 8):
        db.add(
            HealthRecord(
                patient_user_id=uid,
                record_type="other",
                title=f"Heart scan {n}" if n == 1 else f"Scan {n}",
                notes=None if n == 1 else "about the heart",
                record_date=date(2026, 1, n),
            )
        )
    db.commit()
    found = _find(alice, "heart")
    assert [i["title"] for i in found["items"]] == [
        "Heart scan 1",
        "Scan 7",
        "Scan 6",
        "Scan 5",
        "Scan 4",
    ]
    assert found["totals"] == {"record": 7}
    assert found["items"][1]["snippet"] == "about the heart"
    assert found["items"][0]["snippet"] is None


def test_a_chat_is_found_once_by_its_messages(alice, db):
    chat = ChatSession(patient_user_id=_uid(db, alice), title="New chat")
    db.add(chat)
    db.flush()
    for text in ("metformin and food", "Metformin is usually taken with food"):
        db.add(ChatMessage(session_id=chat.id, role="user", content=text))
    db.commit()
    (hit,) = _find(alice, "metformin")["items"]
    assert (hit["type"], hit["id"]) == ("chat", str(chat.id))
    assert "etformin" in hit["snippet"]


def test_snippets_show_the_place_that_matched():
    long = "a " * 60 + "NEEDLE" + " b" * 60
    piece = snippet(long, ["needle"], "title")
    assert "NEEDLE" in piece and piece.startswith("… ") and piece.endswith(" …")
    assert len(piece) < 100
    assert snippet(long, ["needle"], "the needle") is None
    assert snippet(None, ["needle"], "") is None


@pytest.mark.parametrize("q", ["", " ", "a", " a ", "x" * 101])
def test_too_short_or_too_long_is_refused(alice, q):
    assert alice.post("/search", json={"q": q}).status_code == 422


def test_what_was_searched_is_not_logged(alice, log_capture):
    _find(alice, "verysecretillness")
    assert not any("verysecretillness" in str(vars(r)) for r in log_capture)


def test_one_lab_result_can_be_read_by_its_owner_only(alice, bob, db):
    _fill(db, alice, "Zebra")
    lab = next(i for i in _find(alice, "HbA1c")["items"] if i["type"] == "lab")
    assert alice.get(f"/labs/{lab['id']}").json()["test_name"] == "Zebra HbA1c"
    assert bob.get(f"/labs/{lab['id']}").status_code == 404


def test_a_large_account_is_searched_in_one_query(alice, app, db):
    from sqlalchemy import event

    uid = _uid(db, alice)
    db.execute(
        insert(LabResult),
        [
            {
                "patient_user_id": uid,
                "test_name": f"Test {n % 50}",
                "value_numeric": n,
                "observed_on": date(2026, 1, 1),
            }
            for n in range(500)
        ],
    )
    db.commit()
    seen = []
    event.listen(app.state.engine, "before_cursor_execute", lambda *a: seen.append(a[2]))
    found = _find(alice, "test 7")
    assert len(found["items"]) == 5 and found["totals"]["lab"] > 5
    assert sum("UNION ALL" in s for s in seen) == 1

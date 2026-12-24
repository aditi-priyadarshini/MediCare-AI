"""Passages from official US labels in the Safety Checker."""

from datetime import UTC, date, datetime

import pytest
from sqlalchemy import select

from app.safety import labels as L
from app.safety.models import SafetyRule

NOW = datetime(2026, 12, 24, tzinfo=UTC)
K = {k.name: k for k in L.KNOWN}


def label(**sections):
    return L.Label("set-1", date(2026, 12, 1), sections)


SILDENAFIL = label(
    contraindications="4 CONTRAINDICATIONS Hypersensitivity to sildenafil. ( 4 ) Sildenafil is "
    "contraindicated in patients with: Concomitant use of organic nitrates in any form, because "
    "of the greater risk of hypotension [see Warnings and Precautions ( 5.3 )] .",
)
IBUPROFEN = label(
    contraindications="Ibuprofen should not be given to patients who have experienced asthma, "
    "urticaria, or allergic-type reactions after taking aspirin.",
    drug_interactions="The effects of warfarin and NSAIDs on GI bleeding are synergistic. "
    "7.2 Lithium Lithium levels may rise.",
)


def test_a_contraindicated_class_is_recognised_and_quoted_without_references():
    found = L.pair_passage(SILDENAFIL, K["Sildenafil"], K["Isosorbide mononitrate"])
    assert found.contraindicated and found.section == "contraindications"
    assert found.quote.endswith("greater risk of hypotension.")


def test_an_allergy_sentence_is_not_an_interaction():
    assert L.pair_passage(IBUPROFEN, K["Ibuprofen"], K["Aspirin"]) is None
    warfarin = L.pair_passage(IBUPROFEN, K["Ibuprofen"], K["Warfarin"])
    assert warfarin.quote == "The effects of warfarin and NSAIDs on GI bleeding are synergistic."


def test_a_ban_on_some_of_a_class_does_not_ban_all_of_it():
    text = label(
        contraindications="Use with HMG-CoA reductase inhibitors (statins) that are extensively "
        "metabolized by CYP3A4 (lovastatin or simvastatin) is contraindicated."
    )
    me = K["Clarithromycin"]
    assert not L.pair_passage(text, me, K["Atorvastatin"]).contraindicated
    assert L.pair_passage(text, me, K["Simvastatin"]).contraindicated


@pytest.mark.parametrize(
    ("me", "other", "text", "quoted"),
    [
        (
            "Amoxicillin",
            "Cephalexin",
            "Contraindicated in patients who had a hypersensitivity reaction to amoxicillin "
            "or to other antibacterial drugs (e.g., penicillins and cephalosporins).",
            False,
        ),
        (
            "Bupropion",
            "Diazepam",
            "Contraindicated in patients undergoing abrupt discontinuation of benzodiazepines.",
            True,
        ),
        (
            "Ezetimibe",
            "Atorvastatin",
            "When used in combination with a statin, it is contraindicated in patients for whom a "
            "statin is contraindicated.",
            True,
        ),
        (
            "Simvastatin",
            "Azithromycin",
            "Contraindicated: Concomitant use of strong CYP3A4 inhibitors (select azole "
            "antifungals, macrolide antibiotics).",
            True,
        ),
        (
            "Tamoxifen",
            "Apixaban",
            "Contraindicated in women who require concomitant coumarin-type anticoagulant therapy.",
            False,
        ),
    ],
)
def test_real_sentences_that_do_not_ban_taking_both(me, other, text, quoted):
    """Each was read as a ban by an earlier version, on the real labels."""
    found = L.pair_passage(label(contraindications=text), K[me], K[other])
    assert (found is not None) is quoted
    assert not (found and found.contraindicated)


def test_a_coumarin_type_blood_thinner_is_warfarin():
    text = "Contraindicated in women who require concomitant coumarin-type anticoagulant therapy."
    found = L.pair_passage(label(contraindications=text), K["Tamoxifen"], K["Warfarin"])
    assert found.contraindicated


def test_words_are_matched_whole_and_long_text_is_cut_with_marks():
    assert L.find_passage(label(drug_interactions="Keep benzyl alcohol away."), L.FOODS["alcohol"]) is None  # fmt: skip # noqa: E501
    names = ", ".join(f"medicine{i}" for i in range(100))
    found = L.find_passage(label(drug_interactions=f"Such as {names}, digoxin, {names}"), "digoxin")
    assert found.quote.startswith("… ") and found.quote.endswith(" …")
    assert "digoxin" in found.quote and len(found.quote) < L.MAX_QUOTE + 10


def test_only_a_label_for_that_medicine_alone_is_used():
    def result(names, day, **more):
        return {
            "set_id": day,
            "effective_time": day,
            "openfda": {"substance_name": names},
            "contraindications": ["None"],
        } | more

    picked = L.pick(
        [
            result(["TELMISARTAN", "AMLODIPINE"], "20261201", drug_interactions=["x"]),
            result(["TELMISARTAN"], "20261101"),
            result(["TELMISARTAN"], "20260101", drug_interactions=["x"]),
        ],
        "telmisartan",
    )
    assert picked.set_id == "20260101"
    assert L.pick([result(["ASPIRIN"], "20260101")], "warfarin") is None


def test_import_replaces_the_made_up_rules_and_answers_with_quotes(alice, db):
    labels = {"Sildenafil": SILDENAFIL, "Ibuprofen": IBUPROFEN}
    names = ("Isosorbide mononitrate", "Warfarin")
    for n in names:
        labels[n] = label(drug_interactions="Nothing here.")
    assert L.store(db, labels, NOW)["drug_drug"] == 2
    db.commit()
    active = db.scalars(select(SafetyRule).where(SafetyRule.status == "active")).all()
    assert active and all(r.jurisdiction == "US" for r in active)  # no demonstration rule left

    for name in ("Sildenafil", "Isosorbide mononitrate"):
        assert alice.post("/medications", json={"display_name": name}).status_code == 201
    out = alice.post("/safety/drug-drug/check", json={}).json()
    assert out["outcome"] == "findings"
    [finding] = out["findings"]
    assert finding["severity"] == "contraindicated"
    assert finding["source"]["name"] == "US FDA label: Sildenafil"
    assert "organic nitrates" in finding["description"]

    L.store(db, labels, NOW)  # a second import replaces, it does not add
    db.commit()
    assert len(alice.post("/safety/drug-drug/check", json={}).json()["findings"]) == 1

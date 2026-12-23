"""The visit sheet: only facts from the records, in the right comparison, nobody else's."""

from datetime import UTC, date, datetime, timedelta

import pytest


@pytest.fixture
def settings(settings):
    return settings.model_copy(update={"feature_preparation": True, "feature_analytics": True})


def ago(days: int) -> str:
    return (date.today() - timedelta(days=days)).isoformat()


def add(actor, path, **body) -> str:
    resp = actor.post(path, json=body)
    assert resp.status_code == 201, resp.text
    return resp.json()["id"]


def lab(actor, value, days, name="HbA1c", unit="%", low=4, high=6):
    return add(actor, "/labs", test_name=name, value_numeric=value, unit=unit, ref_low=low,
               ref_high=high, observed_on=ago(days))  # fmt: skip


def sheet(actor, query=""):
    resp = actor.get(f"/preparation{query}")
    assert resp.status_code == 200, resp.text
    return resp.json()


def test_off_means_not_there(alice, app):
    app.state.settings.feature_preparation = False
    assert alice.get("/preparation").status_code == 404


def test_an_empty_account_says_what_is_missing(alice):
    body = sheet(alice)
    assert body["questions"] == [] and body["labs"] == []
    assert len(body["missing"]) == 3


def test_labs_show_the_newest_and_compare_only_equal_units(alice, bob):
    lab(alice, 6.5, 200)
    newest = lab(alice, 7.2, 5, name="hba1c")
    lab(alice, 90, 100, name="Glucose", unit="mg/dL", low=70, high=100)
    lab(alice, 5, 3, name="Glucose", unit="mmol/L", low=4, high=6)
    lab(alice, 1, 300, name="Old normal", low=0, high=2)
    lab(alice, 9, 400, name="Old high", low=0, high=2)
    lab(bob, 9, 1, name="Secret")
    got = {x["test_name"]: x for x in sheet(alice)["labs"]}
    assert set(got) == {"hba1c", "Glucose", "Old high"}
    assert (got["hba1c"]["value"], got["hba1c"]["previous_value"]) == ("7.2", "6.5")
    assert got["Glucose"]["previous_value"] is None  # mg/dL and mmol/L are not compared
    first = sheet(alice)["questions"][0]
    assert first["source_id"] == newest and first["source"] == "lab_result"
    assert first["text"].startswith("My hba1c was 7.2 % on ")
    assert "above the range on the report" in first["text"]


def test_medicines_give_questions_but_no_advice(alice, db):
    add(alice, "/medications", display_name="Metformin", strength_text="500 mg", start_date=ago(10))
    add(alice, "/medications", display_name="metformin", strength_text="850 mg")
    paused = add(alice, "/medications", display_name="Aspirin")
    alice.patch(f"/medications/{paused}", json={"status": "paused"})
    add(alice, "/medications", display_name="Zinc", dose_text="20 mg")
    gone = add(alice, "/medications", display_name="Stopped one")
    alice.patch(f"/medications/{gone}", json={"status": "stopped"})
    body = sheet(alice)
    assert [q["text"] for q in body["questions"]] == [
        "Metformin is on my list 2 times (500 mg and 850 mg). Which is right?",
        "I have paused Aspirin. Should I take it again?",
    ]
    assert [(m["display_name"], m["started_in_period"]) for m in body["medicines"]] == [
        ("Aspirin", False),
        ("Metformin", True),
        ("metformin", False),
        ("Zinc", False),
    ]
    assert any("No strength or dose is saved for Aspirin." in m for m in body["missing"])


def test_reports_and_allergies_of_the_period(alice):
    add(alice, "/allergies", substance="Penicillin", reaction="Rash", severity="severe")
    for title, days in (("New scan", 5), ("Old scan", 200)):
        add(alice, "/records", title=title, record_type="imaging", record_date=ago(days))
    body = sheet(alice)
    assert body["allergies"] == ["Penicillin (Rash)"]
    assert [r["title"] for r in body["reports"]] == ["New scan"]
    assert len(sheet(alice, "?days=365")["reports"]) == 2
    assert alice.get("/preparation?days=9999").status_code == 422


def test_home_readings_are_listed_and_not_judged(alice, bob):
    def reading(actor, value, days, **extra):
        when = (datetime.now(UTC) - timedelta(days=days)).isoformat()
        body = {"kind": "weight", "value": value, "measured_at": when} | extra
        return add(actor, "/vitals", **body)

    assert sheet(alice)["vitals"] == []
    for days, (high, low) in enumerate([(131, 84), (136, 91), (142, 88)], start=1):
        reading(alice, high, days, kind="blood_pressure", diastolic=low)
    for days in range(1, 10):
        reading(alice, 70, days)
    reading(alice, 95, 200)  # before the period
    wrong = reading(alice, 200, 1)
    assert alice.delete(f"/vitals/{wrong}").status_code == 204
    reading(bob, 99, 1)
    body = sheet(alice)
    got = {v["kind"]: v for v in body["vitals"]}
    pressure, weight = got["blood_pressure"], got["weight"]
    assert pressure["spread"] == "upper 131 to 142, lower 84 to 91" and pressure["count"] == 3
    assert [r["text"] for r in pressure["newest"]] == ["131/84", "136/91", "142/88"]
    assert (weight["spread"], weight["count"], len(weight["newest"])) == ("70", 9, 7)
    assert body["questions"] == []

"""Different spellings of one test belong together; different tests never do."""

import pytest

from app.records.lab_tests import TESTS, test_key
from app.records.units import loinc


def test_each_name_belongs_to_one_test():
    names = [n for t in TESTS.values() for n in t.names]
    assert len(names) == len(set(names))


@pytest.mark.parametrize(
    ("name", "unit", "code"),
    [
        ("Hb", "gm%", "718-7"),
        ("Haemoglobin", "g/L", "718-7"),
        ("Platelet Count", "lakhs/cumm", "777-3"),
        ("T.L.C", "/cumm", None),  # "t l c" is not a listed spelling
        ("TLC", "/cumm", "6690-2"),
        ("HbA1c", "%", "4548-4"),
        ("HbA1c", "mmol/mol", "59261-8"),
        ("Glucose (Fasting)", "mg/dL", "1558-6"),
        ("Glucose", "mmol/L", "14749-6"),
        ("HDL-Cholesterol", "mg/dL", "2085-9"),
        ("MCV", "fL", "787-2"),
        ("TSH", "mIU/L", "3016-3"),
        ("TSH", "µIU/mL", "3016-3"),
        ("Hemoglobin", None, None),
        ("Creatinine, urine", "mg/dL", None),
        ("Vitamin D", "ng/mL", None),
    ],
)
def test_suggested_codes(name, unit, code):
    assert loinc(name, unit) == code


def test_what_must_stay_apart():
    apart = ["Glucose", "Fasting glucose", "Random glucose", "Glucose PP", "Hemoglobin", "HbA1c",
             "Creatinine", "Urine creatinine", "LDL", "HDL", "VLDL", "Cholesterol", "MCH", "MCHC",
             "Bilirubin (Total)", "Bilirubin Direct"]  # fmt: skip
    assert len({test_key(n) for n in apart}) == len(apart)


def test_spellings_share_one_list_and_trend(alice, bob):
    def add(actor, name, value, day, unit="g/dL"):
        resp = actor.post("/labs", json={"test_name": name, "value_numeric": value, "unit": unit,
                                         "observed_on": day})  # fmt: skip
        assert resp.status_code == 201, resp.text
        return resp.json()

    add(alice, "Hb", 12, "2026-01-01", "gm%")
    add(alice, "HAEMOGLOBIN", 125, "2026-02-01", "g/L")
    last = add(alice, "Hemoglobin", 13, "2026-03-01")
    add(alice, "Hb electrophoresis", 1, "2026-03-02")
    add(bob, "Hb", 9, "2026-03-03")
    assert (last["test_key"], last["loinc_code"]) == ("hemoglobin", "718-7")
    tests = {t["test_name"]: t for t in alice.get("/labs/tests").json()}
    assert set(tests) == {"Hemoglobin", "Hb electrophoresis"}
    one = tests["Hemoglobin"]
    assert (one["count"], one["also_called"], one["known_test"]) == (3, ["HAEMOGLOBIN", "Hb"], True)
    assert not tests["Hb electrophoresis"]["known_test"]
    for name in ("hb", "Hemoglobin"):
        assert alice.get(f"/labs?test_name={name}").json()["total"] == 3
        trend = alice.get(f"/labs/trend?test_name={name}").json()
        assert [p["value"] for p in trend["points"]] == [12, 12.5, 13]
    assert alice.get("/labs?test_name=hb electrophoresis").json()["total"] == 1

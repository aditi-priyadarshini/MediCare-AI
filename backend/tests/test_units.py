"""Every conversion, both ways, against values from the published tables, and what is refused."""

from decimal import Decimal

import pytest

from app.records.units import convert, norm_unit


@pytest.mark.parametrize(
    ("test", "value", "unit", "to", "expected"),
    [
        ("Glucose", 100, "mg/dL", "mmol/L", "5.55"),
        ("Fasting  Glucose", "5.55", "mmol/L", "mg/dL", "100"),
        ("Total cholesterol", 200, "mg/dL", "mmol/L", "5.17"),
        ("HDL-Cholesterol", 1, "mmol/L", "mg/dL", "38.7"),
        ("Triglycerides", 150, "mg/dL", "mmol/L", "1.69"),
        ("Creatinine", 1, "mg/dL", "µmol/L", "88.4"),
        ("Serum creatinine", "88.4", "umol/L", "mg/dl", "1"),
        ("HbA1c", 7, "%", "mmol/mol", "53"),
        ("HbA1c", 48, "mmol/mol", "%", "6.54"),
        ("Hemoglobin", "13.5", "g/dL", "g/L", "135"),
        ("Hemoglobin", 135, "g/L", "gm%", "13.5"),
        ("Platelets", "2.45", "lakhs/cumm", "10^3/µL", "245"),
        ("WBC", 7500, "cells/cumm", "x10³/uL", "7.5"),
        ("CRP", 1, "mg/dL", "mg/L", "10"),
        ("RBC", "4.5", "10^12/L", "million/cumm", "4.5"),
        ("Anything", 3, " IU / L", "iu/l", "3"),
        ("Glucose", 0, "mg/dL", "mmol/L", "0"),
        ("INR", 2, None, "", "2"),
    ],
)
def test_known_conversions(test, value, unit, to, expected):
    assert convert(test, value, unit, to) == Decimal(expected)


@pytest.mark.parametrize(
    ("test", "unit", "to"),
    [
        ("Urea", "mg/dL", "mmol/L"),  # may mean urea or urea nitrogen
        ("Vitamin X", "mg/dL", "mmol/L"),
        ("Glucose", "mg/dL", None),
        ("Glucose", "%", "mmol/mol"),
        ("HbA1c", "%", "g/dL"),
        ("ALT", "U/L", "IU/L"),
        ("Platelets", "10^3/uL", "g/L"),
    ],
)
def test_unknown_conversions_are_refused(test, unit, to):
    assert convert(test, 5, unit, to) is None
    assert convert(test, 5, to, unit) is None


def test_spellings():
    assert {norm_unit(u) for u in ("10^3/uL", "10*3/µL", "x10³/μl", "K/uL", "10^9/L")} == {
        "10*3/ul"
    }
    assert norm_unit("mmol/L") != norm_unit("mol/L")


def test_trend_converts_known_units_and_leaves_out_others(alice):
    def add(day, value, unit):
        resp = alice.post("/labs", json={"test_name": "Glucose", "value_numeric": value,
                                         "unit": unit, "observed_on": day})  # fmt: skip
        assert resp.status_code == 201, resp.text

    add("2026-01-01", 5.55, "mmol/L")
    add("2026-02-01", 4, None)
    add("2026-03-01", 95, " MG/DL")
    add("2026-04-01", 110, "mg/dL")
    trend = alice.get("/labs/trend?test_name=glucose").json()
    assert trend["unit"] == "mg/dL" and trend["excluded"] == 1
    assert [(p["value"], p["original_value"], p["original_unit"]) for p in trend["points"]] == [
        (100, 5.55, "mmol/L"),
        (95, None, None),
        (110, None, None),
    ]

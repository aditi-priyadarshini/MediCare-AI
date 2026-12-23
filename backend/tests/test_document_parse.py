"""Medicines, doctor, diagnosis and kind of document. Pure functions: copied, never guessed."""

from datetime import date

import pytest

from app.documents.parse import parse_medicine, read_fields

TODAY = date(2026, 12, 23)
PRESCRIPTION = """
CITY CARE CLINIC
Dr. Anita Rao MBBS
Patient Name: Mr. Ravi Kumar   Age: 52
Date: 03/12/2026
Diagnosis: Type 2 diabetes
Rx
1. Tab. Metformin 500 mg 1-0-1 after food
2) Cap Omeprazole 20mg OD before food x 14 days
- Syp. Cetirizine 5 mg/5 ml at bedtime
Atorvastatin 10 mg tablet 0-0-1
Tab Shelcal
Referred by Dr. Someone Else
BP 130/80 mmHg   Weight 70 kg
"""


def fields(text=PRESCRIPTION, name="Ravi Kumar"):
    return read_fields(text, name, TODAY)


def test_medicines_are_copied_as_written():
    got = {
        m["display_name"]: (m["strength_text"], m["form"], m["instructions"], m["confidence"])
        for m in fields()["medicines"]
    }
    assert got == {
        "Metformin": ("500 mg", "tablet", "1-0-1 after food", "high"),
        "Omeprazole": ("20mg", "capsule", "OD before food x 14 days", "high"),
        "Cetirizine": ("5 mg/5 ml", "syrup", "at bedtime", "high"),
        "Atorvastatin": ("10 mg", "tablet", "0-0-1", "high"),
        "Shelcal": (None, "tablet", None, "low"),
    }


@pytest.mark.parametrize(
    "line",
    [
        "Hemoglobin 11.2 g/dL 12.0 - 15.5",
        "Fasting glucose 110 mg/dL 70-100",
        "BP 130/80 mmHg",
        "Weight 70 kg",
        "Drink 200 ml water",
        "Patient Name: Tabitha Roy",
        "Capital Hospital, Bhubaneswar",
        "",
    ],
)
def test_other_lines_are_not_medicines(line):
    assert parse_medicine(line) is None


def test_record_fields_of_a_prescription():
    f = fields()
    assert f["record"] == {
        "record_type": "prescription",
        "title": None,
        "record_date": "2026-12-03",
        "date_ambiguous": True,
        "provider_name": "Dr Anita Rao, CITY CARE CLINIC",
    }
    assert f["diagnosis"] == "Type 2 diabetes"
    assert f["labs"] == []


def test_a_certificate_is_recognised():
    text = "MEDICAL CERTIFICATE\nThis is to certify that he is fit.\nDr. A Rao"
    assert fields(text)["record"]["record_type"] == "medical_certificate"


@pytest.mark.parametrize(
    "page,account,fits",
    [
        ("Name: Mrs. Ravi  Age: 4", "Ravi Kumar", True),
        ("Patient Name: Sita Devi  Age: 60", "Ravi Kumar", False),
        ("Hemoglobin 11 g/dL", "Ravi Kumar", None),
        ("Name: रवि कुमार", "रवि कुमार", True),
        ("Name: Ravi", "", None),
    ],
)
def test_another_persons_document_is_noticed(page, account, fits):
    assert fields(page, account)["name_fits"] is fits


def test_the_draft_never_holds_the_patients_name():
    assert "ravi" not in str(fields()).lower()


def test_an_empty_page_gives_an_empty_draft():
    f = fields("")
    assert f["medicines"] == f["labs"] == [] and f["diagnosis"] is None
    assert not any(f["record"].values())

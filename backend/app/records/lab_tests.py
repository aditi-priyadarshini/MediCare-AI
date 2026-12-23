"""Common lab tests: the names they go by and their LOINC codes (spec 05 §15.5).

A code here is a suggestion from the name and the unit on the report. The report itself may mean
another specimen or method, so it is worked out when needed, never stored and never shown as a
fact. Every code was looked up at clinicaltables.nlm.nih.gov on 2026-12-24.

LOINC (https://loinc.org) is copyright Regenstrief Institute, Inc. and available at no cost under
the license at https://loinc.org/license.
"""

import re
from dataclasses import dataclass

from sqlalchemy import ColumnElement, func


@dataclass(frozen=True)
class LabTest:
    names: tuple[str, ...]  # lower case, only letters, digits and single spaces
    codes: dict[str, str]  # kind of unit (units.unit_kind) -> LOINC


TESTS: dict[str, LabTest] = {
    "hemoglobin": LabTest(("hemoglobin", "haemoglobin", "hb", "hgb"), {"mass": "718-7"}),
    "hematocrit": LabTest(
        ("hematocrit", "haematocrit", "hct", "pcv", "packed cell volume"), {"%": "4544-3"}
    ),
    "wbc": LabTest(
        ("wbc", "wbc count", "total wbc count", "white blood cells", "white blood cell count",
         "tlc", "total leucocyte count", "total leukocyte count"),
        {"count": "6690-2"},
    ),
    "rbc": LabTest(
        ("rbc", "rbc count", "red blood cells", "red blood cell count"), {"count": "789-8"}
    ),
    "platelets": LabTest(
        ("platelets", "platelet", "platelet count", "plt"), {"count": "777-3"}
    ),
    "mcv": LabTest(("mcv", "mean corpuscular volume"), {"fl": "787-2"}),
    "mch": LabTest(("mch", "mean corpuscular hemoglobin"), {"pg": "785-6"}),
    "mchc": LabTest(("mchc",), {"mass": "786-4"}),
    "hba1c": LabTest(
        ("hba1c", "hb a1c", "a1c", "hemoglobin a1c", "haemoglobin a1c", "glycated hemoglobin",
         "glycated haemoglobin", "glycosylated hemoglobin", "glycosylated haemoglobin"),
        {"%": "4548-4", "mmol/mol": "59261-8"},
    ),
    # Fasting, random and unspecified glucose stay three tests: they are not comparable.
    "glucose": LabTest(
        ("glucose", "blood glucose", "blood sugar"), {"mass": "2345-7", "molar": "14749-6"}
    ),
    "glucose_random": LabTest(
        ("random glucose", "glucose random", "random blood glucose", "random blood sugar", "rbs"),
        {"mass": "2345-7", "molar": "14749-6"},
    ),
    "glucose_fasting": LabTest(
        ("fasting glucose", "glucose fasting", "fasting blood glucose", "fasting blood sugar",
         "blood sugar fasting", "fbs"),
        {"mass": "1558-6", "molar": "14771-0"},
    ),
    "cholesterol": LabTest(
        ("cholesterol", "total cholesterol", "cholesterol total"),
        {"mass": "2093-3", "molar": "14647-2"},
    ),
    "hdl": LabTest(
        ("hdl", "hdl c", "hdl cholesterol"), {"mass": "2085-9", "molar": "14646-4"}
    ),
    "ldl": LabTest(
        ("ldl", "ldl c", "ldl cholesterol"), {"mass": "2089-1", "molar": "22748-8"}
    ),
    "triglycerides": LabTest(
        ("triglycerides", "triglyceride"), {"mass": "2571-8", "molar": "14927-8"}
    ),
    "creatinine": LabTest(
        ("creatinine", "serum creatinine", "creatinine serum", "s creatinine"),
        {"mass": "2160-0", "molar": "14682-9"},
    ),
    "tsh": LabTest(("tsh", "thyroid stimulating hormone"), {"uiu/ml": "3016-3"}),
}  # fmt: skip
_BY_NAME = {name: key for key, test in TESTS.items() for name in test.names}


def _plain(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", name.lower()).strip()


def known_test(name: str) -> str | None:
    return _BY_NAME.get(_plain(name))


def test_key(name: str) -> str:
    """Equal for two names of one test. Tests not listed above are compared by name only."""
    return known_test(name) or " ".join(name.split()).casefold()


test_key.__test__ = False  # not a test for pytest to collect


def is_test(column, name: str) -> ColumnElement[bool]:
    """The same comparison in SQL."""
    key = known_test(name)
    if key is None:
        return func.lower(column) == " ".join(name.split()).lower()
    plain = func.trim(func.regexp_replace(func.lower(column), "[^a-z0-9]+", " ", "g"))
    return plain.in_(TESTS[key].names)

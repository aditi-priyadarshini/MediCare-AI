"""Which lab values may be compared (spec 05 §15.5).

Two values are comparable when their units mean the same, or when a conversion below is known.
Anything else stays apart. A converted value is never stored and is shown next to the original.

Sources of the factors: Labcorp "SI Unit Conversion Table" and Merck Manuals "SI Chem" (glucose
0.0555, cholesterol 0.0259, triglycerides 0.0113 for mg/dL to mmol/L; creatinine 88.4 to umol/L);
ngsp.org "IFCC Standardization of HbA1c" (NGSP = 0.09148 * IFCC + 2.152).
"""

import re
from decimal import Decimal

from app.records.lab_tests import TESTS, known_test

_CHARS = str.maketrans({"³": "3", "⁶": "6", "⁹": "9", "¹": "1", "²": "2", "×": "x", "μ": "u"})
_SAME = {
    "gm/dl": "g/dl",
    "gms/dl": "g/dl",
    "g%": "g/dl",
    "gm%": "g/dl",
    "mg%": "mg/dl",
    "10*9/l": "10*3/ul",
    "10*12/l": "10*6/ul",
    "k/ul": "10*3/ul",
    "thou/ul": "10*3/ul",
    "thousand/ul": "10*3/ul",
    "million/ul": "10*6/ul",
    "mill/ul": "10*6/ul",
    "cells/ul": "/ul",
    "lakhs/ul": "lakh/ul",
    "lac/ul": "lakh/ul",
}
# Pure arithmetic, true for every test: unit -> (kind, size in the base unit of that kind).
_SCALE = {
    "g/l": ("mass", Decimal(1)),
    "g/dl": ("mass", Decimal(10)),
    "mg/dl": ("mass", Decimal("0.01")),
    "mg/l": ("mass", Decimal("0.001")),
    "mmol/l": ("molar", Decimal(1)),
    "umol/l": ("molar", Decimal("0.001")),
    "/ul": ("count", Decimal(1)),
    "10*3/ul": ("count", Decimal(1000)),
    "lakh/ul": ("count", Decimal(100000)),
    "10*6/ul": ("count", Decimal(1000000)),
}
# Grams per mole, by lab_tests key.
_MOLAR_MASS = {
    **dict.fromkeys(("glucose", "glucose_random", "glucose_fasting"), Decimal("180.156")),
    **dict.fromkeys(("cholesterol", "hdl", "ldl"), Decimal("386.65")),
    "triglycerides": Decimal("885.4"),
    "creatinine": Decimal("113.12"),
}


def norm_unit(unit: str | None) -> str:
    """One spelling per unit, near UCUM but in lower case. The text on the report is kept as is."""
    u = re.sub(r"\s+", "", unit or "").casefold().translate(_CHARS)
    u = re.sub(r"^x?10[\^*e]?(12|3|6|9)/", r"10*\1/", u)
    u = re.sub(r"/(cumm|cu\.mm|mm\^?3)$", "/ul", u).replace("mcg", "ug")
    return _SAME.get(u, u)


def unit_kind(unit: str | None) -> str:
    u = norm_unit(unit)
    if u in ("miu/l", "mu/l", "uu/ml"):  # the same size as uIU/mL
        return "uiu/ml"
    return _SCALE[u][0] if u in _SCALE else u


def loinc(test_name: str, unit: str | None) -> str | None:
    """The likely LOINC code. Without a fitting unit there is none: the unit is part of a code."""
    key = known_test(test_name)
    return TESTS[key].codes.get(unit_kind(unit)) if key else None


def _three_digits(value: Decimal) -> Decimal:
    return value if value == 0 else round(value, 2 - value.adjusted())


def convert(test_name: str, value, unit: str | None, to: str | None) -> Decimal | None:
    """The value in the unit `to`, or None when the two units must not be compared."""
    value, a, b = Decimal(str(value)), norm_unit(unit), norm_unit(to)
    if a == b:
        return value
    if known_test(test_name) == "hba1c" and {a, b} == {"%", "mmol/mol"}:
        if a == "%":
            return _three_digits((value - Decimal("2.152")) / Decimal("0.09148"))
        return _three_digits(value * Decimal("0.09148") + Decimal("2.152"))
    if a not in _SCALE or b not in _SCALE:
        return None
    (kind_a, size_a), (kind_b, size_b) = _SCALE[a], _SCALE[b]
    if kind_a == kind_b:
        return value * size_a / size_b
    grams = _MOLAR_MASS.get(known_test(test_name) or "")
    if grams is None or "count" in (kind_a, kind_b):
        return None
    # g/L and mmol/L differ by grams per mole / 1000.
    base = value * size_a
    base = base * 1000 / grams if kind_a == "mass" else base * grams / 1000
    return _three_digits(base / size_b)

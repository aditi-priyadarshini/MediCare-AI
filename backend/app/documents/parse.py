"""More fields for a stored document: medicines, doctor, diagnosis and medical certificates.

Builds on `records/parse.py` and keeps its rules: every value is copied from a line of the text, a
field that is not found is None, nothing is interpreted. Doses are kept as they are written
("1-0-1"), never turned into a schedule. The patient's name is not returned either: only whether
the name on the page fits the account, so that a relative's report is noticed.
"""

import re
import unicodedata
from dataclasses import asdict, dataclass
from datetime import date

from app.records.parse import _lines, parse_report

MAX_MEDICINES = 30

_FORMS = {
    "tab": "tablet", "tabs": "tablet", "tablet": "tablet", "tablets": "tablet",
    "cap": "capsule", "caps": "capsule", "capsule": "capsule", "capsules": "capsule",
    "syp": "syrup", "syr": "syrup", "syrup": "syrup", "susp": "suspension",
    "suspension": "suspension", "inj": "injection", "injection": "injection",
    "drops": "drops", "drop": "drops", "oint": "ointment", "ointment": "ointment",
    "cream": "cream", "gel": "gel", "inhaler": "inhaler", "sachet": "sachet",
}  # fmt: skip
_FORM = "|".join(sorted(_FORMS, key=len, reverse=True))
_STRENGTH = (
    r"\d+(?:[.,]\d+)?\s?(?:mg|mcg|µg|g|gm|ml|iu|units?|%)"
    r"(?:\s?/\s?\d*(?:\.\d+)?\s?(?:ml|mg|g|dose))?"
)
_BULLET = r"^(?:(?:\d{1,2}\s*[.)]|[-*•·])\s*)?(?:rx\s*[:.]?\s*)?"
# "Tab. Metformin 500 mg 1-0-1 after food"
_WITH_FORM = re.compile(
    rf"{_BULLET}(?P<form>{_FORM})\b\.?\s*:?\s*(?P<name>[A-Za-z][\w\-+/' ]*?)"
    rf"(?:\s+(?P<strength>{_STRENGTH})(?![A-Za-z]))?(?P<rest>(?:\s*[-–,:(]\s*|\s+).*)?$",
    re.IGNORECASE,
)
# "Metformin 500 mg tablet 1-0-1": without a form in front it needs a strength and a dose
_WITH_STRENGTH = re.compile(
    rf"{_BULLET}(?P<name>[A-Za-z][\w\-+/' ]*?)\s+(?P<strength>{_STRENGTH})(?![A-Za-z])"
    rf"\s*(?:(?P<form>{_FORM})\b\.?)?(?P<rest>.*)$",
    re.IGNORECASE,
)
_DOSE = re.compile(
    r"(?<![\d/])[0-3½]\s*[-–]\s*[0-3½]\s*[-–]\s*[0-3½](?!\d)|"
    r"\b(?:o\.?d|b\.?d|b\.?i\.?d|t\.?d\.?s|t\.?i\.?d|q\.?i\.?d|h\.?s|s\.?o\.?s|stat|prn)\b|"
    r"\b(?:once|twice|thrice|daily|nightly|bedtime|weekly|hourly|times\s+a\s+day|every\s+\d+|"
    r"before\s+food|after\s+food|before\s+meals?|after\s+meals?)\b",
    re.IGNORECASE,
)
_DOCTOR = re.compile(r"\bDr\.?\s+(?P<name>[A-Z][A-Za-z.]*(?:\s+[A-Z][A-Za-z.]*){0,3})")
_NOT_THE_AUTHOR = re.compile(r"\b(?:ref(?:erred)?|referring|c/?o)\b", re.IGNORECASE)
_DIAGNOSIS = re.compile(
    r"^(?:(?:final|provisional|primary|clinical)\s+)?(?:diagnosis|impression)\s*[:\-–]\s*(?P<v>\S.*)$",
    re.IGNORECASE,
)
_CERTIFICATE = re.compile(
    r"medical\s+certificate|fitness\s+certificate|certificate\s+of\s+(?:medical\s+)?fitness|"
    r"this\s+is\s+to\s+certify",
    re.IGNORECASE,
)
_PATIENT = re.compile(
    r"^(?:patient(?:'s)?\s+name|patient|name)\s*[:\-–]\s*(?P<v>.+?)"
    r"(?=\s{2,}|\s*(?:age|sex|gender|dob|uhid|id|date)\b|$)",
    re.IGNORECASE,
)
_DEGREES = {"MBBS", "MD", "MS", "DM", "DNB", "MCH", "BDS", "MDS", "FRCS", "MRCP", "BAMS", "BHMS"}
_TITLES = {"mr", "mrs", "ms", "miss", "master", "baby", "dr", "shri", "smt", "sri", "kumari"}


@dataclass(frozen=True)
class MedicineDraft:
    display_name: str
    strength_text: str | None
    form: str | None
    instructions: str | None  # exactly as written
    confidence: str
    source_line: str


def parse_medicine(line: str) -> MedicineDraft | None:
    m = _WITH_FORM.match(line)
    if m is None:
        m = _WITH_STRENGTH.match(line)
        if m is None or not _DOSE.search(m["rest"]):
            return None  # "Hemoglobin 11 g/dL" has a number and a unit too
    name = " ".join(m["name"].split()).strip(" -/")
    if len(name) < 3 or len(name) > 80:
        return None
    rest = (m["rest"] or "").strip(" -–,:")
    form = _FORMS.get((m["form"] or "").lower())
    dosed = bool(_DOSE.search(rest))
    known = sum((bool(m["strength"]), dosed, bool(form)))
    return MedicineDraft(
        display_name=name,
        strength_text=" ".join(m["strength"].split()) if m["strength"] else None,
        form=form,
        instructions=" ".join(rest.split())[:300] or None,
        confidence={3: "high", 2: "medium"}.get(known, "low"),
        source_line=line[:300],
    )


def _words(name: str) -> set[str]:
    plain = unicodedata.normalize("NFKC", name).casefold()
    return {w for w in re.split(r"[^\w]+", plain) if len(w) > 1 and w not in _TITLES}


def name_fits(lines: list[str], account_name: str) -> bool | None:
    """Does the page name this person? None when the page or the account gives no name."""
    account = _words(account_name)
    for line in lines[:40]:
        if m := _PATIENT.match(line):
            page = _words(m["v"])
            return bool(page & account) if page and account else None
    return None


def _doctor(lines: list[str]) -> str | None:
    for line in lines:
        m = _DOCTOR.search(line)
        if m and not _NOT_THE_AUTHOR.search(line[: m.start()]):
            words = m["name"].split()
            while len(words) > 1 and words[-1].strip(".").replace(".", "").upper() in _DEGREES:
                words.pop()
            return "Dr " + " ".join(words).rstrip(".")
    return None


def read_fields(text: str, account_name: str, today: date | None = None) -> dict:
    """The draft that is stored for review. Holds no full text and no name of the patient."""
    base = parse_report(text, today)
    lines = _lines(text)
    medicines: dict[tuple, MedicineDraft] = {}
    for line in lines:
        if found := parse_medicine(line):
            medicines.setdefault((found.display_name.casefold(), found.strength_text), found)
    kind = base.record.record_type
    if _CERTIFICATE.search(text):
        kind = "medical_certificate"
    elif kind is None and medicines:
        kind = "prescription"
    sources = {m.source_line for m in medicines.values()}
    diagnosis = next((m["v"].strip()[:300] for ln in lines if (m := _DIAGNOSIS.match(ln))), None)
    provider = [p for p in (_doctor(lines), base.record.provider_name) if p]
    return {
        "record": {
            "record_type": kind,
            "title": base.record.title,
            "record_date": base.record.record_date.isoformat() if base.record.record_date else None,
            "date_ambiguous": base.record.date_ambiguous,
            "provider_name": ", ".join(provider)[:200] or None,
        },
        "diagnosis": diagnosis,
        "labs": [asdict(r) for r in base.labs if r.source_line not in sources],
        "medicines": [asdict(m) for m in list(medicines.values())[:MAX_MEDICINES]],
        "name_fits": name_fits(lines, account_name),
    }

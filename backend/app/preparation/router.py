"""A sheet for the next doctor visit, made only from the person's records. No AI is used, and
nothing is sent anywhere or stored. Questions ask; they never state a cause or an advice.
"""

import uuid
from collections import defaultdict
from datetime import date, datetime, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbDep
from app.core.features import require_feature
from app.medications import service as medicines
from app.medications.models import DoseLog, Medication
from app.patients.models import PatientAllergy, PatientCondition, PatientProfile
from app.records.lab_tests import test_key
from app.records.models import HealthRecord, LabResult
from app.records.units import norm_unit
from app.vitals.models import KINDS as VITAL_KINDS
from app.vitals.models import VitalReading

router = APIRouter(tags=["preparation"], dependencies=[Depends(require_feature("preparation"))])

MAX_LABS = 40
MAX_REPORTS = 20
MAX_READINGS = 7
Source = Literal["lab_result", "medication"]


class PrepLab(BaseModel):
    id: uuid.UUID
    test_name: str
    value: str
    unit: str | None
    flag: str
    observed_on: date
    # The one before, only when both are numbers in the same unit.
    previous_value: str | None = None
    previous_on: date | None = None


class PrepMedicine(BaseModel):
    id: uuid.UUID
    display_name: str
    strength_text: str | None
    dose_text: str | None
    instructions: str | None
    status: str
    started_in_period: bool


class PrepReport(BaseModel):
    id: uuid.UUID
    title: str
    record_type: str
    record_date: date


class PrepReading(BaseModel):
    text: str  # "128/82"
    measured_at: datetime


class PrepVital(BaseModel):
    """Counted and listed, not judged: there is no range to compare a home reading with."""

    kind: str
    unit: str
    count: int
    spread: str  # lowest to highest in the period
    newest: list[PrepReading]


class PrepQuestion(BaseModel):
    text: str
    source: Source
    source_id: uuid.UUID


class PreparationOut(BaseModel):
    date_from: date
    date_to: date
    display_name: str | None
    date_of_birth: date | None
    conditions: list[str]
    allergies: list[str]
    medicines: list[PrepMedicine]
    labs: list[PrepLab]
    vitals: list[PrepVital]
    reports: list[PrepReport]
    questions: list[PrepQuestion]
    missing: list[str]


def _number(value) -> str:
    return format(float(value), "g") if abs(float(value)) < 1e6 else str(value)


def _value(lab: LabResult) -> str:
    return _number(lab.value_numeric) if lab.value_numeric is not None else lab.value_text or ""


def _day(d: date) -> str:
    return f"{d.day} {d:%b %Y}"


def _latest_labs(rows: list[LabResult], first: date) -> list[PrepLab]:
    """The newest result of each test: those in the period, and older ones outside their range."""
    tests: dict[str, list[LabResult]] = defaultdict(list)
    for r in rows:  # newest first
        tests[test_key(r.test_name)].append(r)
    out = []
    for results in tests.values():
        new = results[0]
        if new.observed_on < first and new.flag not in ("low", "high"):
            continue
        old = next((r for r in results[1:] if r.observed_on < new.observed_on), None)
        comparable = (
            old is not None
            and new.value_numeric is not None
            and old.value_numeric is not None
            and norm_unit(new.unit) == norm_unit(old.unit)
        )
        out.append(
            PrepLab(
                id=new.id,
                test_name=new.test_name,
                value=_value(new),
                unit=new.unit,
                flag=new.flag,
                observed_on=new.observed_on,
                previous_value=_value(old) if comparable else None,
                previous_on=old.observed_on if comparable else None,
            )
        )
    # Outside the range first, then the newest.
    out.sort(key=lambda x: (x.flag not in ("low", "high"), -x.observed_on.toordinal(), x.test_name))
    return out[:MAX_LABS]


def _vitals(rows: list[VitalReading]) -> list[PrepVital]:
    out = []
    for kind, (unit, _, _) in VITAL_KINDS.items():
        mine = [r for r in rows if r.kind == kind]  # newest first
        if not mine:
            continue

        def spread(values: list) -> str:
            low, high = _number(min(values)), _number(max(values))
            return low if low == high else f"{low} to {high}"

        text_ = spread([r.value for r in mine])
        if kind == "blood_pressure":
            lower = spread([r.diastolic for r in mine if r.diastolic is not None])
            text_ = f"upper {text_}, lower {lower}"
        out.append(
            PrepVital(
                kind=kind,
                unit=unit,
                count=len(mine),
                spread=text_,
                newest=[
                    PrepReading(
                        text=_number(r.value)
                        + (f"/{_number(r.diastolic)}" if r.diastolic is not None else ""),
                        measured_at=r.measured_at,
                    )
                    for r in mine[:MAX_READINGS]
                ],
            )
        )
    return out


def _questions(labs: list[PrepLab], meds: list[Medication], skipped: dict) -> list[PrepQuestion]:
    out = []
    for x in labs:
        if x.flag in ("low", "high"):
            side = "below" if x.flag == "low" else "above"
            text_ = (
                f"My {x.test_name} was {x.value}{f' {x.unit}' if x.unit else ''} on "
                f"{_day(x.observed_on)}, {side} the range on the report. "
                "What does that mean for me?"
            )
            out.append(PrepQuestion(text=text_, source="lab_result", source_id=x.id))
    names: dict[str, list[Medication]] = defaultdict(list)
    for m in meds:
        names["".join(m.display_name.split()).casefold()].append(m)
    for same in names.values():
        if len(same) > 1:
            how = " and ".join(m.strength_text or m.dose_text or "no strength" for m in same)
            text_ = (
                f"{same[0].display_name} is on my list {len(same)} times ({how}). Which is right?"
            )
            out.append(PrepQuestion(text=text_, source="medication", source_id=same[0].id))
    for m in meds:
        if m.status == "paused":
            text_ = f"I have paused {m.display_name}. Should I take it again?"
            out.append(PrepQuestion(text=text_, source="medication", source_id=m.id))
        if n := skipped.get(m.id):
            times = "once" if n == 1 else f"{n} times"
            text_ = f"I skipped {m.display_name} {times}. Is there something we should change?"
            out.append(PrepQuestion(text=text_, source="medication", source_id=m.id))
    return out


@router.get("/preparation", response_model=PreparationOut)
def prepare(user: CurrentUser, db: DbDep, days: Annotated[int, Query(ge=7, le=730)] = 90):
    now = medicines.utcnow()
    today = now.astimezone(ZoneInfo(medicines.profile_timezone(db, user.id))).date()
    first = today - timedelta(days=days)
    profile = db.scalar(select(PatientProfile).where(PatientProfile.user_id == user.id))
    meds = db.scalars(
        select(Medication)
        .where(Medication.patient_user_id == user.id, Medication.status.in_(("active", "paused")))
        .order_by(func.lower(Medication.display_name), Medication.created_at)
    ).all()
    lab_rows = db.scalars(
        select(LabResult)
        .where(LabResult.patient_user_id == user.id, LabResult.status == "active")
        .order_by(LabResult.observed_on.desc(), LabResult.created_at.desc())
        .limit(1000)
    ).all()
    labs = _latest_labs(list(lab_rows), first)
    readings = db.scalars(
        select(VitalReading)
        .where(
            VitalReading.patient_user_id == user.id,
            VitalReading.status == "active",
            VitalReading.measured_at >= now - timedelta(days=days),
        )
        .order_by(VitalReading.measured_at.desc(), VitalReading.id)
    ).all()
    reports = db.scalars(
        select(HealthRecord)
        .where(
            HealthRecord.patient_user_id == user.id,
            HealthRecord.status == "active",
            HealthRecord.record_date >= first,
        )
        .order_by(HealthRecord.record_date.desc(), HealthRecord.title)
        .limit(MAX_REPORTS)
    ).all()
    conditions = db.scalars(
        select(PatientCondition.display_name)
        .where(PatientCondition.patient_user_id == user.id, PatientCondition.status == "active")
        .order_by(func.lower(PatientCondition.display_name))
    ).all()
    allergies = db.scalars(
        select(PatientAllergy)
        .where(PatientAllergy.patient_user_id == user.id, PatientAllergy.status == "active")
        .order_by(func.lower(PatientAllergy.substance))
    ).all()
    skipped = dict(
        db.execute(
            select(DoseLog.medication_id, func.count(DoseLog.id))
            .where(
                DoseLog.patient_user_id == user.id,
                DoseLog.status == "skipped",
                DoseLog.scheduled_at >= now - timedelta(days=days),
            )
            .group_by(DoseLog.medication_id)
        ).all()
    )

    missing = []
    if not allergies:
        missing.append("No allergies are saved. If you have none, tell the doctor that.")
    if not meds:
        missing.append("No current medicines are saved.")
    if bare := [m.display_name for m in meds if not (m.strength_text or m.dose_text)]:
        missing.append(f"No strength or dose is saved for {', '.join(bare)}. Bring the pack.")
    if not any(x.observed_on >= first for x in labs):
        missing.append(f"No lab results are saved since {_day(first)}.")

    return PreparationOut(
        date_from=first,
        date_to=today,
        display_name=profile.display_name if profile else None,
        date_of_birth=profile.date_of_birth if profile else None,
        conditions=list(conditions),
        allergies=[
            f"{a.substance} ({a.reaction})" if a.reaction else a.substance for a in allergies
        ],
        medicines=[
            PrepMedicine(
                id=m.id,
                display_name=m.display_name,
                strength_text=m.strength_text,
                dose_text=m.dose_text,
                instructions=m.instructions,
                status=m.status,
                started_in_period=m.start_date is not None and first <= m.start_date <= today,
            )
            for m in meds
        ],
        labs=labs,
        vitals=_vitals(list(readings)),
        reports=[
            PrepReport(id=r.id, title=r.title, record_type=r.record_type, record_date=r.record_date)
            for r in reports
        ],
        questions=_questions(labs, list(meds), skipped),
        missing=missing,
    )

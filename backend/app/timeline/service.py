"""The health timeline (spec 05 §4.1): one read-only query over the tables that already hold the
facts. Nothing is copied, so an edited or withdrawn entry changes the timeline at once.

Rules:
* Only the patient's own rows, and never one marked as entered in error.
* The day is the patient's local day. When the real date of something is unknown the day it was
  written down is used, and `date_basis` says so instead of passing it off as the event's date.
* Practice runs of the emergency flow are named as practice.
"""

import uuid
from dataclasses import dataclass
from datetime import date, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import (
    Date,
    DateTime,
    String,
    Text,
    and_,
    case,
    cast,
    func,
    literal,
    null,
    or_,
    select,
    union_all,
)
from sqlalchemy.orm import Session

from app.discovery.models import Appointment, Doctor
from app.emergency.models import EmergencySimulation
from app.medications.models import DoseLog, Medication, Prescription
from app.medications.service import profile_timezone
from app.patients.models import PatientAllergy, PatientCondition
from app.records.models import HealthRecord, LabResult
from app.sharing.models import ShareGrant
from app.vitals.models import KINDS as VITAL_KINDS
from app.vitals.models import VitalReading

CATEGORIES = (
    "conditions",
    "medications",
    "doses",
    "labs",
    "readings",
    "documents",
    "appointments",
    "emergency",
    "sharing",
)
VALID = "active"


@dataclass(frozen=True)
class Filters:
    date_from: date | None = None
    date_to: date | None = None
    categories: tuple[str, ...] = ()
    include_doses: bool = True
    query: str | None = None


def _events(user_id: uuid.UUID, tz: str):
    def local_day(at):
        return cast(func.timezone(tz, at), Date)

    def branch(model, source, category, kind, title, *where, detail=None, day=None, at=None,
               verification=None, has_file=None):  # fmt: skip
        """`day`: a date the patient gave (may be empty). `at`: the exact time, if one is known."""
        if at is not None:
            the_day, basis, moment = local_day(at), literal("event"), at
        elif day is None:
            the_day, basis = local_day(model.created_at), literal("recorded")
            moment = cast(null(), DateTime(timezone=True))
        else:
            fallback = model.updated_at if source.endswith("_end") else model.created_at
            the_day = func.coalesce(day, local_day(fallback))
            basis = case((day.is_(None), "recorded"), else_="event")
            moment = cast(null(), DateTime(timezone=True))
        return select(
            (literal(source + ":") + cast(model.id, Text)).label("event_id"),
            model.id.label("resource_id"),
            literal(category).label("category"),
            (kind if not isinstance(kind, str) else literal(kind)).label("kind"),
            cast(title, Text).label("title"),
            cast(detail if detail is not None else null(), Text).label("detail"),
            the_day.label("day"),
            moment.label("occurred_at"),
            basis.label("date_basis"),
            cast(verification if verification is not None else null(), String).label(
                "verification_status"
            ),
            (has_file if has_file is not None else literal(False)).label("has_file"),
            model.created_at.label("recorded_at"),
        ).where(model.patient_user_id == user_id, *where)

    C, A, P, M = PatientCondition, PatientAllergy, Prescription, Medication
    H, L, D, E, S = HealthRecord, LabResult, DoseLog, EmergencySimulation, ShareGrant
    not_error = "entered_in_error"
    medicine = func.concat_ws(" ", M.display_name, M.strength_text)
    lab_value = func.concat_ws(
        " ", func.coalesce(cast(func.trim_scale(L.value_numeric), Text), L.value_text), L.unit
    )
    dose_medicine = select(medicine).where(M.id == D.medication_id).scalar_subquery()
    V = VitalReading
    number = func.concat_ws("/", func.trim_scale(V.value), func.trim_scale(V.diastolic))
    unit = case({kind: known[0] for kind, known in VITAL_KINDS.items()}, value=V.kind)
    doctor = select(Doctor.display_name).where(Doctor.id == Appointment.doctor_id).scalar_subquery()
    answered = Appointment.status.in_(("confirmed", "declined"))

    return union_all(
        branch(C, "condition", "conditions", "condition_added", C.display_name,
               C.status != not_error, day=C.onset_date, verification=C.verification_status),
        branch(C, "condition_end", "conditions", "condition_resolved", C.display_name,
               C.status == "resolved", day=C.resolved_date, verification=C.verification_status),
        branch(A, "allergy", "conditions", "allergy_recorded", A.substance, A.status == VALID,
               detail=A.reaction, verification=A.verification_status),
        branch(P, "prescription", "medications", "prescription_added",
               func.coalesce(P.prescriber_name, ""), P.status == VALID, day=P.prescribed_on,
               verification=P.verification_status),
        branch(M, "medication", "medications", "medication_started", medicine,
               M.status != not_error, detail=M.dose_text, day=M.start_date,
               verification=M.verification_status),
        branch(M, "medication_end", "medications", "medication_stopped", medicine,
               M.status == "stopped", day=M.end_date, verification=M.verification_status),
        branch(D, "dose", "doses", case((D.status == "taken", "dose_taken"), else_="dose_skipped"),
               dose_medicine, D.status.in_(("taken", "skipped")),
               D.medication_id.in_(
                   select(M.id).where(M.patient_user_id == user_id, M.status != not_error)),
               at=func.coalesce(D.taken_at, D.scheduled_at)),
        branch(L, "lab", "labs", "lab_result", L.test_name, L.status == VALID, detail=lab_value,
               day=L.observed_on, verification=L.verification_status),
        branch(H, "record", "documents", "document_added", H.title, H.status == VALID,
               detail=H.provider_name, day=H.record_date, verification=H.verification_status,
               has_file=H.file_key.is_not(None)),
        branch(V, "reading", "readings", V.kind + "_measured", func.concat_ws(" ", number, unit),
               V.status == VALID, at=V.measured_at),
        branch(Appointment, "appointment", "appointments", "appointment_requested", doctor,
               detail=cast(Appointment.preferred_date, Text), at=Appointment.created_at),
        branch(Appointment, "appointment_answer", "appointments",
               case((Appointment.status == "confirmed", "appointment_confirmed"),
                    else_="appointment_declined"),
               doctor, answered, detail=cast(Appointment.preferred_date, Text),
               at=Appointment.provider_responded_at),
        branch(Appointment, "appointment_cancel", "appointments", "appointment_cancelled", doctor,
               Appointment.cancelled_at.is_not(None),
               detail=cast(Appointment.preferred_date, Text), at=Appointment.cancelled_at),
        branch(Appointment, "visit", "appointments",
               case((Appointment.status == "completed", "visit_recorded"), else_="visit_missed"),
               doctor, Appointment.visit_date.is_not(None), day=Appointment.visit_date),
        branch(E, "emergency", "emergency", "emergency_practice", literal(""), at=E.created_at),
        branch(S, "share", "sharing", "access_given", S.recipient_name, at=S.created_at),
        branch(S, "share_end", "sharing", "access_withdrawn", S.recipient_name,
               S.revoked_at.is_not(None), at=S.revoked_at),
    ).subquery("events")  # fmt: skip


def _today(tz: str) -> date:
    return datetime.now(ZoneInfo(tz)).date()


def like_pattern(text: str) -> str:
    """The words as typed: % and _ are characters to find here, not wildcards."""
    for char in ("\\", "%", "_"):
        text = text.replace(char, "\\" + char)
    return f"%{text}%"


def list_events(db: Session, user_id: uuid.UUID, f: Filters, limit: int, offset: int):
    tz = profile_timezone(db, user_id)
    e = _events(user_id, tz)
    where = [e.c.day <= _today(tz)]  # a medicine that starts next week has not happened
    if f.date_from:
        where.append(e.c.day >= f.date_from)
    if f.date_to:
        where.append(e.c.day <= f.date_to)
    if f.categories:
        where.append(e.c.category.in_(f.categories))
    if not f.include_doses:
        where.append(e.c.category != "doses")
    if f.query:
        pattern = like_pattern(f.query)
        where.append(or_(e.c.title.ilike(pattern), e.c.detail.ilike(pattern)))
    total = db.scalar(select(func.count()).select_from(e).where(and_(*where))) or 0
    rows = db.execute(
        select(e)
        .where(and_(*where))
        .order_by(
            e.c.day.desc(),
            e.c.occurred_at.desc().nulls_last(),
            e.c.recorded_at.desc(),
            e.c.event_id,  # keeps pages stable when everything else is equal
        )
        .limit(limit)
        .offset(offset)
    ).mappings()
    return [dict(r) for r in rows], total, tz


def get_event(db: Session, user_id: uuid.UUID, event_id: str) -> dict | None:
    e = _events(user_id, profile_timezone(db, user_id))
    row = db.execute(select(e).where(e.c.event_id == event_id)).mappings().first()
    return dict(row) if row else None

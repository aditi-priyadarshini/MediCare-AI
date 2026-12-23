"""Search across a person's own health data (spec 05 §16, phase 2 "Global search").

One query over the existing tables; there is no index and nothing is copied. Every word typed has
to appear somewhere in the same entry. Entries marked as errors are never found. The text inside
uploaded files is not stored, so it cannot be searched.
"""

import re
import uuid
from datetime import date

from sqlalchemy import (
    Date,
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

from app.assistant.models import ChatMessage, ChatSession
from app.discovery.models import Appointment, Doctor
from app.medications.models import Medication, Prescription
from app.medications.service import profile_timezone
from app.patients.models import EmergencyContact, PatientAllergy, PatientCondition
from app.records.models import HealthRecord, LabResult
from app.safety.models import AdverseEventReport
from app.timeline.service import like_pattern

# Also the order in which results are listed.
TYPES = (
    "medication",
    "condition",
    "allergy",
    "lab",
    "record",
    "prescription",
    "appointment",
    "reaction_report",
    "contact",
    "chat",
)
PER_TYPE = 5
MAX_WORDS = 8
_AROUND = 40  # characters shown before and after a word found in a long text
NOT_ERROR = "entered_in_error"


def _branches(user_id: uuid.UUID, words: list[str], tz: str):
    patterns = [like_pattern(w) for w in words]

    def has_all(text):
        return and_(*[text.ilike(p) for p in patterns])

    def branch(kind, model, title, detail, *where, long=None, day=None, status=None):
        """`long`: notes and the like. Searched, but only a piece around the match is shown."""
        text = func.concat_ws(" ", title, detail, long if long is not None else null())
        return select(
            literal(kind).label("type"),
            model.id.label("id"),
            cast(title, Text).label("title"),
            cast(detail, Text).label("detail"),
            cast(long if long is not None else null(), Text).label("long"),
            cast(day if day is not None else null(), Date).label("day"),
            cast(status if status is not None else null(), String).label("status"),
            has_all(func.coalesce(cast(title, Text), "")).label("in_title"),
        ).where(model.patient_user_id == user_id, has_all(text), *where)

    C, A, M, P = PatientCondition, PatientAllergy, Medication, Prescription
    L, H, R, E = LabResult, HealthRecord, AdverseEventReport, EmergencyContact
    nothing = cast(null(), Text)
    value = func.concat_ws(
        " ", func.coalesce(cast(func.trim_scale(L.value_numeric), Text), L.value_text), L.unit
    )
    doctor = select(Doctor.display_name).where(Doctor.id == Appointment.doctor_id).scalar_subquery()
    found = [
        branch("medication", M, func.concat_ws(" ", M.display_name, M.strength_text), M.dose_text,
               M.status != NOT_ERROR, long=func.concat_ws("\n", M.instructions, M.reason),
               day=M.start_date, status=M.status),
        branch("condition", C, C.display_name, nothing, C.status != NOT_ERROR,
               day=C.onset_date, status=C.status),
        branch("allergy", A, A.substance, A.reaction, A.status != NOT_ERROR),
        branch("lab", L, L.test_name, value, L.status != NOT_ERROR, long=L.notes,
               day=L.observed_on),
        branch("record", H, H.title, H.provider_name, H.status != NOT_ERROR,
               long=func.concat_ws("\n", H.notes, H.file_name), day=H.record_date),
        branch("prescription", P, P.prescriber_name, nothing, P.status != NOT_ERROR,
               long=P.notes, day=P.prescribed_on),
        branch("appointment", Appointment, doctor, nothing,
               long=func.concat_ws("\n", Appointment.reason, Appointment.provider_message),
               day=Appointment.preferred_date, status=Appointment.status),
        branch("reaction_report", R, R.medication_name, R.reaction, R.status != NOT_ERROR,
               long=R.notes, day=R.onset_date),
        branch("contact", E, E.name, E.relationship),
    ]  # fmt: skip

    S = ChatSession
    message = (
        select(ChatMessage.content)
        .where(ChatMessage.session_id == S.id, has_all(ChatMessage.content))
        .order_by(ChatMessage.created_at.desc())
        .limit(1)
        .correlate(S)
        .scalar_subquery()
    )
    chats = (
        select(
            literal("chat").label("type"),
            S.id.label("id"),
            cast(S.title, Text).label("title"),
            nothing.label("detail"),
            message.label("long"),
            cast(func.timezone(tz, S.updated_at), Date).label("day"),
            cast(null(), String).label("status"),
            has_all(S.title).label("in_title"),
        )
        .where(S.patient_user_id == user_id)
        .subquery()
    )
    found.append(select(chats).where(or_(chats.c.in_title, chats.c.long.is_not(None))))
    return found


def snippet(long: str | None, words: list[str], shown: str) -> str | None:
    """A piece of the long text, when that is where a word was found."""
    if not long:
        return None
    missing = [w for w in words if w.lower() not in shown.lower()]
    if not missing:
        return None
    hit = next((m for w in missing if (m := re.search(re.escape(w), long, re.IGNORECASE))), None)
    if hit is None:
        return None
    start, end = max(0, hit.start() - _AROUND), min(len(long), hit.end() + _AROUND)
    piece = " ".join(long[start:end].split())
    return f"{'… ' if start else ''}{piece}{' …' if end < len(long) else ''}"


def search(db: Session, user_id: uuid.UUID, query: str) -> tuple[list[dict], dict[str, int]]:
    """The best few of each type, and how many there are of each type in total."""
    words = query.split()[:MAX_WORDS]
    tz = profile_timezone(db, user_id)
    parts = []
    for found in _branches(user_id, words, tz):
        s = found.subquery()
        parts.append(
            select(
                select(s, func.count().over().label("total"))
                .order_by(s.c.in_title.desc(), s.c.day.desc().nulls_last(), s.c.title, s.c.id)
                .limit(PER_TYPE)
                .subquery()
            )
        )
    everything = union_all(*parts).subquery()
    order = case({t: i for i, t in enumerate(TYPES)}, value=everything.c.type)
    rows = db.execute(
        select(everything).order_by(
            order,
            everything.c.in_title.desc(),
            everything.c.day.desc().nulls_last(),
            everything.c.title,
            everything.c.id,
        )
    ).mappings()
    items: list[dict] = []
    totals: dict[str, int] = {}
    for row in rows:
        totals[row["type"]] = row["total"]
        shown = f"{row['title'] or ''} {row['detail'] or ''}"
        day: date | None = row["day"]
        items.append(
            {
                "type": row["type"],
                "id": row["id"],
                "title": row["title"] or "",
                "detail": row["detail"] or None,
                "snippet": snippet(row["long"], words, shown),
                "day": day,
                "status": row["status"],
            }
        )
    return items, totals

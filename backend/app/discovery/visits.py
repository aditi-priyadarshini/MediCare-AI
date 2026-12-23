"""What happens to an appointment after the request: another day, the visit itself, own notes
and documents.

A clinic that takes requests through this app is the only one that can say a visit there took
place (see admin.py). For the others nothing is connected, so it is the patient's own statement
and `status_text` says so.
"""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from app.api.deps import CurrentUser, DbDep
from app.audit.service import record
from app.core.errors import AppError
from app.core.features import require_feature
from app.discovery import service as svc
from app.discovery.models import (
    OPEN_STATUSES,
    Appointment,
    AppointmentDocument,
    AppointmentNote,
)
from app.discovery.router import appointment_out, book, owned_appointment
from app.discovery.schemas import AppointmentOut, NoteIn, NoteOut, RescheduleIn, VisitIn
from app.records.models import HealthRecord
from app.records.schemas import RecordOut
from app.records.service import owned_record_or_404

router = APIRouter(
    prefix="/appointments/{appointment_id}",
    tags=["discovery"],
    dependencies=[Depends(require_feature("visits"))],
)
MAX_NOTES = 50


def set_outcome(appt: Appointment, body: VisitIn) -> None:
    appt.status = body.outcome
    appt.visit_date = body.visit_date
    appt.completed_at = datetime.now(UTC)


@router.post("/reschedule", response_model=AppointmentOut, status_code=201)
def reschedule(
    appointment_id: uuid.UUID, body: RescheduleIn, request: Request, user: CurrentUser, db: DbDep
):
    """A new request for another day; this one is closed. A clinic's confirmation is not carried
    over, because it was for the old day."""
    appt, doctor = owned_appointment(db, user, appointment_id)
    if appt.status not in OPEN_STATUSES:
        raise AppError(409, "APPOINTMENT_STATE_INVALID", "That request is already closed.")
    if (appt.preferred_date, appt.preferred_window) == (body.preferred_date, body.preferred_window):
        raise AppError(422, "VALIDATION_ERROR", "Choose another day or time.")
    if doctor.status != "active":
        raise AppError(
            409, "DOCTOR_NOT_LISTED", "This doctor is no longer listed. Please call the clinic."
        )
    try:
        return book(db, request, user, doctor, body, appt.reason, replaces=appt)
    except AppError:
        db.rollback()  # the old request stays open
        raise


@router.post("/complete", response_model=AppointmentOut)
def complete(
    appointment_id: uuid.UUID, body: VisitIn, request: Request, user: CurrentUser, db: DbDep
):
    appt, doctor = owned_appointment(db, user, appointment_id)
    if appt.mode != "request_only":
        raise AppError(
            409, "CLINIC_RECORDS_THIS", "The clinic records whether this visit happened."
        )
    if appt.status not in OPEN_STATUSES:
        raise AppError(409, "APPOINTMENT_STATE_INVALID", "That request is already closed.")
    set_outcome(appt, body)
    record(
        db,
        "appointment.outcome",
        request,
        actor_user_id=user.id,
        resource_type="appointment",
        resource_id=appt.id,
        metadata={"outcome": body.outcome},
    )
    db.commit()
    return appointment_out(appt, doctor)


@router.get("/notes", response_model=list[NoteOut])
def notes(appointment_id: uuid.UUID, user: CurrentUser, db: DbDep):
    appt, _ = owned_appointment(db, user, appointment_id)
    return db.scalars(
        select(AppointmentNote)
        .where(AppointmentNote.appointment_id == appt.id)
        .order_by(AppointmentNote.created_at, AppointmentNote.id)
    ).all()


@router.post("/notes", response_model=NoteOut, status_code=201)
def add_note(
    appointment_id: uuid.UUID, body: NoteIn, request: Request, user: CurrentUser, db: DbDep
):
    appt, _ = owned_appointment(db, user, appointment_id)
    count = db.scalar(select(func.count()).where(AppointmentNote.appointment_id == appt.id)) or 0
    if count >= MAX_NOTES:
        raise AppError(409, "NOTE_LIMIT", "Delete an older note before adding another.")
    note = AppointmentNote(
        id=uuid.uuid4(),
        appointment_id=appt.id,
        patient_user_id=user.id,
        note=body.note,
        remind_on=body.remind_on,
    )
    db.add(note)
    _audit(db, "appointment.note_add", request, user, appt)
    db.commit()
    return note


@router.delete("/notes/{note_id}", status_code=204)
def delete_note(
    appointment_id: uuid.UUID, note_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep
):
    appt, _ = owned_appointment(db, user, appointment_id)
    note = db.get(AppointmentNote, note_id)
    if note is None or note.appointment_id != appt.id:
        raise svc.not_found("note")
    db.delete(note)
    _audit(db, "appointment.note_delete", request, user, appt)
    db.commit()
    return Response(status_code=204)


@router.get("/documents", response_model=list[RecordOut])
def documents(appointment_id: uuid.UUID, user: CurrentUser, db: DbDep):
    """Records removed as entered by mistake are left out here as everywhere else."""
    appt, _ = owned_appointment(db, user, appointment_id)
    return db.scalars(
        select(HealthRecord)
        .join(AppointmentDocument, AppointmentDocument.record_id == HealthRecord.id)
        .where(
            AppointmentDocument.appointment_id == appt.id,
            HealthRecord.patient_user_id == user.id,
            HealthRecord.status == "active",
        )
        .order_by(AppointmentDocument.created_at, AppointmentDocument.id)
    ).all()


@router.put("/documents/{record_id}", status_code=204)
def link_document(
    appointment_id: uuid.UUID, record_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep
):
    appt, _ = owned_appointment(db, user, appointment_id)
    row = owned_record_or_404(db, record_id, user)
    if row.status != "active":
        raise svc.not_found("record")
    added = db.execute(
        insert(AppointmentDocument)
        .values(id=uuid.uuid4(), appointment_id=appt.id, record_id=row.id, patient_user_id=user.id)
        .on_conflict_do_nothing(index_elements=["appointment_id", "record_id"])
        .returning(AppointmentDocument.id)
    ).first()
    if added:
        _audit(db, "appointment.document_link", request, user, appt)
    db.commit()
    return Response(status_code=204)


@router.delete("/documents/{record_id}", status_code=204)
def unlink_document(
    appointment_id: uuid.UUID, record_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep
):
    """Takes the record off this visit. The record itself is kept."""
    appt, _ = owned_appointment(db, user, appointment_id)
    link = db.scalar(
        select(AppointmentDocument).where(
            AppointmentDocument.appointment_id == appt.id,
            AppointmentDocument.record_id == record_id,
        )
    )
    if link is None:
        raise svc.not_found("record")
    db.delete(link)
    _audit(db, "appointment.document_unlink", request, user, appt)
    db.commit()
    return Response(status_code=204)


def _audit(db, action: str, request: Request, user, appt: Appointment) -> None:
    """Never the words themselves."""
    record(
        db,
        action,
        request,
        actor_user_id=user.id,
        resource_type="appointment",
        resource_id=appt.id,
        metadata={},
    )

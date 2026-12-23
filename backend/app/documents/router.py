"""Document reading (spec 05 §4.2, §7.2): process, look, correct, confirm.

A document is a health record with a file. Reading it fills a draft. Nothing in the draft is used
anywhere until the person confirms, and then only what they kept, as `patient_reported`.
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, DbDep, SettingsDep
from app.audit.service import record
from app.core.errors import AppError
from app.core.features import require_feature
from app.core.ratelimit import enforce
from app.core.storage import LocalFileStore
from app.documents import preview
from app.documents import service as svc
from app.documents.models import DocumentJob, DocumentReview
from app.documents.schemas import (
    ConfirmIn,
    ConfirmOut,
    DraftOut,
    ExtractionOut,
    JobOut,
    ProcessIn,
    ReviewIn,
)
from app.medications.models import Medication
from app.medications.router import MAX_MEDICATIONS
from app.records import extract
from app.records import service as records
from app.records.models import HealthRecord, LabResult
from app.records.router import MAX_LABS_PER_PATIENT

router = APIRouter(
    prefix="/documents", tags=["documents"], dependencies=[Depends(require_feature("documents"))]
)


def _document(db: Session, record_id: uuid.UUID, user) -> HealthRecord:
    row = records.owned_record_or_404(db, record_id, user)
    if row.file_key is None or row.status != "active":
        raise AppError(404, "RESOURCE_NOT_FOUND", "This record has no file to read.")
    return row


@router.post("/process", response_model=JobOut, status_code=202)
def process(
    body: ProcessIn,
    request: Request,
    background: BackgroundTasks,
    user: CurrentUser,
    db: DbDep,
    settings: SettingsDep,
):
    doc = _document(db, body.record_id, user)
    if not settings.scan_enabled or not extract.capabilities(settings.tesseract_cmd).available:
        raise AppError(503, "SCAN_UNAVAILABLE", "Reading documents isn't available here.")
    enforce(request, "scan", str(user.id), settings.scan_requests_per_minute, 60)
    svc.give_up_stuck(db, doc.id)
    job = DocumentJob(patient_user_id=user.id, record_id=doc.id, file_sha256=doc.file_sha256)
    db.add(job)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(
            409, "DOCUMENT_PROCESSING", "This document is still being read. Please wait a moment."
        ) from exc
    background.add_task(svc.run, request.app.state.sessionmaker, settings, job.id)
    return job


@router.get("/jobs/{job_id}", response_model=JobOut)
def get_job(job_id: uuid.UUID, user: CurrentUser, db: DbDep):
    job = db.scalar(
        select(DocumentJob).where(DocumentJob.id == job_id, DocumentJob.patient_user_id == user.id)
    )
    if job is None:
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")
    svc.give_up_stuck(db, job.record_id)
    db.commit()
    db.refresh(job)
    return job


def _draft(db: Session, job: DocumentJob, user) -> DraftOut | None:
    if job.extracted_fields is None:
        return None
    draft = DraftOut(**job.extracted_fields, method=job.method)
    listed = {
        " ".join(n.split()).casefold()
        for n in db.scalars(
            select(Medication.display_name).where(
                Medication.patient_user_id == user.id, Medication.status == "active"
            )
        )
    }
    for m in draft.medicines:
        m.already_listed = m.display_name.casefold() in listed
    return draft


@router.get("/{record_id}/extractions", response_model=ExtractionOut)
def latest_extraction(record_id: uuid.UUID, user: CurrentUser, db: DbDep):
    """The newest reading of this document, with any corrections saved so far."""
    records.owned_record_or_404(db, record_id, user)
    svc.give_up_stuck(db, record_id)
    db.commit()
    job = svc.latest(db, record_id)
    if job is None:
        raise AppError(404, "RESOURCE_NOT_FOUND", "This document has not been read yet.")
    review = db.scalar(select(DocumentReview).where(DocumentReview.job_id == job.id))
    return {
        "job": job,
        "draft": _draft(db, job, user),
        "review": {"job_id": job.id, **review.corrected_fields} if review else None,
    }


@router.get("/{record_id}/preview", response_class=Response)
def show_page(
    record_id: uuid.UUID,
    request: Request,
    user: CurrentUser,
    db: DbDep,
    settings: SettingsDep,
    page: Annotated[int, Query(ge=1, le=preview.MAX_PAGES)] = 1,
):
    """One page as a JPEG, to compare with the fields. `X-Page-Count` says how many there are."""
    doc = _document(db, record_id, user)
    enforce(request, "document_preview", str(user.id), 60, 60)
    try:
        data = LocalFileStore(settings.storage_dir).read(doc.file_key)
        image, pages = preview.draw(
            data, doc.file_content_type or "", page, settings.scan_max_pixels
        )
    except FileNotFoundError:
        raise AppError(404, "RESOURCE_NOT_FOUND", "The file could not be found.") from None
    except preview.NotShown:
        raise AppError(
            422, "PREVIEW_UNAVAILABLE", "This page can't be shown here. Download the file instead."
        ) from None
    if page == 1:  # seeing the document is access to it, like a download; once is enough
        record(db, "document.preview", request, actor_user_id=user.id,
               resource_type="health_record", resource_id=doc.id)  # fmt: skip
        db.commit()
    return Response(image, media_type="image/jpeg", headers={"X-Page-Count": str(pages)})


def _job_to_review(db: Session, record_id: uuid.UUID, job_id: uuid.UUID, user) -> DocumentJob:
    """The newest job of this document, locked, and only while its file is still the same."""
    doc = records.owned_record_or_404(db, record_id, user)
    job = db.scalar(
        select(DocumentJob)
        .where(DocumentJob.id == job_id, DocumentJob.record_id == doc.id)
        .with_for_update()
    )
    if job is None:
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")
    if job.status == "confirmed":
        raise AppError(409, "ALREADY_CONFIRMED", "These fields were already saved.")
    if job.status in ("pending", "running"):
        raise AppError(409, "DOCUMENT_PROCESSING", "This document is still being read.")
    newest = svc.latest(db, doc.id)
    if (
        job.status != "ready"
        or doc.status != "active"
        or doc.file_sha256 != job.file_sha256
        or newest is None
        or newest.id != job.id
    ):
        raise AppError(409, "DOCUMENT_CHANGED", "This reading is out of date. Read it again.")
    return job


@router.post("/{record_id}/review", response_model=ExtractionOut)
def save_review(
    record_id: uuid.UUID, body: ReviewIn, request: Request, user: CurrentUser, db: DbDep
):
    """Keeps the corrections. Still a draft: this creates no result and no medicine."""
    job = _job_to_review(db, record_id, body.job_id, user)
    review = db.scalar(select(DocumentReview).where(DocumentReview.job_id == job.id))
    if review is None:
        review = DocumentReview(job_id=job.id, reviewer_user_id=user.id)
        db.add(review)
    # Only what was sent: a field that is not mentioned keeps its value on the record.
    review.corrected_fields = body.model_dump(mode="json", exclude={"job_id"}, exclude_unset=True)
    review.reviewed_at = svc.now()
    record(db, "document.review", request, actor_user_id=user.id, resource_type="health_record",
           resource_id=record_id)  # fmt: skip
    db.commit()
    return {"job": job, "draft": _draft(db, job, user), "review": body}


@router.post("/{record_id}/confirm", response_model=ConfirmOut)
def confirm(record_id: uuid.UUID, body: ConfirmIn, request: Request, user: CurrentUser, db: DbDep):
    """Saves the reviewed fields: all of them or, if one is refused, none."""
    job = _job_to_review(db, record_id, body.job_id, user)
    review = db.scalar(select(DocumentReview).where(DocumentReview.job_id == job.id))
    if review is None:
        raise AppError(409, "EXTRACTION_UNCONFIRMED", "Check the fields first, then save them.")
    kept = ReviewIn(job_id=job.id, **review.corrected_fields)

    def full(model, new: int, limit: int) -> bool:
        have = select(func.count()).select_from(model).where(model.patient_user_id == user.id)
        return new > 0 and (db.scalar(have) or 0) + new > limit

    if full(LabResult, len(kept.labs), MAX_LABS_PER_PATIENT):
        raise AppError(409, "LIMIT_REACHED", f"You can save up to {MAX_LABS_PER_PATIENT} results.")
    if full(Medication, len(kept.medicines), MAX_MEDICATIONS):
        raise AppError(409, "LIMIT_REACHED", f"You can track up to {MAX_MEDICATIONS} medications.")

    doc = records.owned_record_or_404(db, record_id, user)
    for key, value in kept.record.model_dump(exclude_unset=True).items():
        setattr(doc, key, value)
    doc.verification_status = "patient_reported"
    for item in kept.labs:
        lab = LabResult(
            patient_user_id=user.id,
            verification_status="patient_reported",
            **(item.model_dump() | {"record_id": doc.id}),
        )
        records.validate_lab_state(lab)
        records.apply_flag(lab)
        db.add(lab)
    for medicine in kept.medicines:
        db.add(
            Medication(
                patient_user_id=user.id,
                verification_status="patient_reported",
                **medicine.model_dump(),
            )
        )
    job.status = "confirmed"
    review.review_status, review.reviewed_at = "confirmed", svc.now()
    record(
        db,
        "document.confirm",
        request,
        actor_user_id=user.id,
        resource_type="health_record",
        resource_id=doc.id,
        metadata={"labs": len(kept.labs), "medicines": len(kept.medicines)},
    )
    db.commit()
    return ConfirmOut(
        record_id=doc.id, labs_created=len(kept.labs), medicines_created=len(kept.medicines)
    )

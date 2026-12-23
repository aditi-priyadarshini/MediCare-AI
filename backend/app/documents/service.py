"""Reading a stored file in the background. The job row is the only place its outcome goes."""

import logging
import time
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, update
from sqlalchemy.orm import Session, sessionmaker

from app.audit.service import record
from app.core.config import Settings
from app.core.storage import LocalFileStore
from app.documents.models import DocumentJob
from app.documents.parse import read_fields
from app.documents.schemas import DraftOut
from app.patients.models import PatientProfile
from app.records import extract
from app.records.models import HealthRecord

log = logging.getLogger("app.documents")

STUCK_AFTER = timedelta(minutes=10)
BUSY_WAIT_SECONDS = 2.0
BUSY_TRIES = 60


def now() -> datetime:
    return datetime.now(UTC)


def give_up_stuck(db: Session, record_id: uuid.UUID) -> None:
    """A restart ends running jobs. The next look at the document says so. The caller commits."""
    db.execute(
        update(DocumentJob)
        .where(
            DocumentJob.record_id == record_id,
            DocumentJob.status.in_(("pending", "running")),
            DocumentJob.updated_at < now() - STUCK_AFTER,
        )
        .values(status="failed", error_code="INTERRUPTED", completed_at=now())
    )


def latest(db: Session, record_id: uuid.UUID) -> DocumentJob | None:
    return db.scalar(
        select(DocumentJob)
        .where(DocumentJob.record_id == record_id)
        .order_by(DocumentJob.created_at.desc(), DocumentJob.id)
        .limit(1)
    )


def _read(data: bytes, content_type: str, settings: Settings) -> extract.Extracted:
    for _ in range(BUSY_TRIES):
        try:
            return extract.extract_text(
                data,
                content_type,
                tesseract_cmd=settings.tesseract_cmd,
                languages=settings.ocr_languages,
                timeout=float(settings.scan_timeout_seconds),
                max_pages=settings.scan_max_pages,
                max_pixels=settings.scan_max_pixels,
            )
        except extract.ScanUnavailable as exc:
            if exc.code != "SCAN_BUSY":
                raise
            time.sleep(BUSY_WAIT_SECONDS)  # nobody is waiting on this request
    raise extract.ScanUnavailable("Scanning is busy.", "SCAN_BUSY", 429)


def run(sessions: sessionmaker[Session], settings: Settings, job_id: uuid.UUID) -> None:
    """Runs after the response. Never raises, and logs no text: only the type of an error."""
    with sessions() as db:
        job = db.execute(
            update(DocumentJob)
            .where(DocumentJob.id == job_id, DocumentJob.status == "pending")
            .values(status="running")
            .returning(DocumentJob.record_id, DocumentJob.patient_user_id, DocumentJob.file_sha256)
        ).one_or_none()
        db.commit()
        if job is None:
            return
        doc = db.execute(
            select(
                HealthRecord.file_key, HealthRecord.file_content_type, HealthRecord.file_sha256
            ).where(HealthRecord.id == job.record_id)
        ).one()
        name = db.scalar(
            select(PatientProfile.display_name).where(PatientProfile.user_id == job.patient_user_id)
        )
    try:
        if doc.file_key is None or doc.file_sha256 != job.file_sha256:
            raise extract.ScanUnavailable("The file changed.", "DOCUMENT_CHANGED", 409)
        data = LocalFileStore(settings.storage_dir).read(doc.file_key)
        got = _read(data, doc.file_content_type or "", settings)
        fields = read_fields(got.text, name or "")
        fields |= {"pages_read": got.pages_read, "pages_total": got.pages_total}
        if got.text.strip():
            values = {"status": "ready", "method": got.method, "extracted_fields": fields}
        else:
            values = {"status": "failed", "method": got.method, "error_code": "NO_TEXT_FOUND"}
    except extract.ScanUnavailable as exc:
        values = {"status": "failed", "error_code": exc.code[:40]}
    except Exception as exc:
        log.error("document_job_failed", extra={"event": type(exc).__name__})
        values = {"status": "failed", "error_code": "READING_FAILED"}
    with sessions() as db:
        kept = db.execute(
            update(DocumentJob)
            .where(DocumentJob.id == job_id, DocumentJob.status == "running")
            .values(**values, completed_at=now())
        ).rowcount
        if kept:
            found = values.get("extracted_fields") or {}
            record(
                db,
                "document.read",
                actor_user_id=job.patient_user_id,
                resource_type="health_record",
                resource_id=job.record_id,
                metadata={
                    "status": values["status"],
                    "error_code": values.get("error_code"),
                    "labs": len(found.get("labs", ())),
                    "medicines": len(found.get("medicines", ())),
                },
            )
        db.commit()


def _plain(text_: str) -> str:
    """'500 MG' and '500mg' are the same strength; '5 mg' and '5 mcg' are not."""
    return "".join(text_.split()).casefold()


def compare_with_list(draft: DraftOut, current: list[tuple[str, str | None]]) -> None:
    """Points out differences between a document and the medicines the person takes now. Names and
    strengths are compared as written: nothing is converted, and nothing is decided."""
    by_name: dict[str, list[str | None]] = {}
    for name, strength in current:
        by_name.setdefault(_plain(name), []).append(strength)
    for m in draft.medicines:
        strengths = by_name.get(_plain(m.display_name))
        if strengths is None:
            continue
        m.already_listed = True
        m.listed_strengths = [s for s in strengths if s]
        if m.strength_text and any(
            _plain(s) == _plain(m.strength_text) for s in m.listed_strengths
        ):
            m.strength_differs = False
        elif m.strength_text and all(strengths):
            m.strength_differs = True
    if draft.medicines and draft.record.record_type == "prescription":
        found = {_plain(m.display_name) for m in draft.medicines}
        draft.not_on_document = [name for name, _ in current if _plain(name) not in found]

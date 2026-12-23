import uuid
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin


class DocumentJob(Base, TimestampMixin):
    """One reading of a record's file. `extracted_fields` is a draft and nothing else in the app
    may use it as health data: only confirming creates results and medicines (spec 05 §4.2)."""

    __tablename__ = "document_processing_jobs"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','running','ready','failed','confirmed')", name="status_valid"
        ),
        Index("ix_document_processing_jobs_record", "record_id", "created_at"),
        # Two taps at once still make one job.
        Index(
            "uq_document_processing_jobs_one_in_progress",
            "record_id",
            unique=True,
            postgresql_where=text("status IN ('pending','running')"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    patient_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    record_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("health_records.id", ondelete="RESTRICT"), nullable=False
    )
    file_sha256: Mapped[str] = mapped_column(String(64), nullable=False)  # what was read
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    method: Mapped[str | None] = mapped_column(String(16))  # pdf_text | ocr | pdf_ocr
    extracted_fields: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    error_code: Mapped[str | None] = mapped_column(String(40))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DocumentReview(Base, TimestampMixin):
    """What the person made of the draft. Kept next to it, so the original stays comparable."""

    __tablename__ = "document_extraction_reviews"
    __table_args__ = (
        CheckConstraint("review_status IN ('draft','confirmed')", name="review_status_valid"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    job_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("document_processing_jobs.id", ondelete="RESTRICT"), nullable=False, unique=True
    )
    reviewer_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    corrected_fields: Mapped[dict] = mapped_column(JSONB, nullable=False)
    review_status: Mapped[str] = mapped_column(String(16), nullable=False, default="draft")
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

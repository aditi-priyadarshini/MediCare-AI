import uuid
from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, DateTime, ForeignKey, Index, String, text
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin

EXPORT_STATUSES = ("pending", "running", "ready", "failed", "expired")


class DataExport(Base, TimestampMixin):
    """One request for a copy of everything. The ZIP is deleted when `expires_at` passes; the row
    stays as the record that it was made."""

    __tablename__ = "data_exports"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending','running','ready','failed','expired')", name="status_valid"
        ),
        CheckConstraint("(status = 'ready') = (file_key IS NOT NULL)", name="ready_has_file"),
        Index("ix_data_exports_user_created", "user_id", "created_at"),
        # Two clicks at once still make one export.
        Index(
            "uq_data_exports_one_in_progress",
            "user_id",
            unique=True,
            postgresql_where=text("status IN ('pending','running')"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="pending")
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    file_key: Mapped[str | None] = mapped_column(String(32))
    file_size: Mapped[int | None] = mapped_column(BigInteger)
    error: Mapped[str | None] = mapped_column(String(80))  # exception type only
    # The current download link: stored hashed, used once, valid for minutes.
    link_hash: Mapped[str | None] = mapped_column(String(64))
    link_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_downloaded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

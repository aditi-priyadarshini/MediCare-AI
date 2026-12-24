import uuid
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Index, String, Text, func, text
from sqlalchemy.dialects.postgresql import CITEXT, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base

PERMISSIONS = (
    "view_profile",
    "view_medications",
    "manage_medications",
    "manage_reminders",
    "view_records",
    "view_appointments",
    "emergency_access",
)


class CaregiverGrant(Base):
    """A patient's permission for one other account holder. Nothing is readable before the named
    person accepts. What it allows never changes: a different choice is a new grant."""

    __tablename__ = "caregiver_grants"
    __table_args__ = (
        CheckConstraint(
            "jsonb_typeof(permissions) = 'array' AND permissions <> '[]'::jsonb",
            name="permissions_valid",
        ),
        CheckConstraint("patient_user_id <> caregiver_user_id", name="not_self"),
        CheckConstraint(
            "(accepted_at IS NULL) = (caregiver_user_id IS NULL)", name="accepted_by_someone"
        ),
        Index(
            "uq_caregiver_grants_one_open",
            "patient_user_id",
            "caregiver_email",
            unique=True,
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    patient_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    caregiver_name: Mapped[str] = mapped_column(Text, nullable=False)
    caregiver_email: Mapped[str] = mapped_column(Text, nullable=False, index=True)
    # Set when they accept, never before: the patient is not told whether an account exists.
    caregiver_user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), index=True
    )
    permissions: Mapped[list] = mapped_column(JSONB, nullable=False)
    granted_by: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    revoked_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


# What a guardian may do for a child, and what is left once the child is an adult.
GUARDIAN_PERMISSIONS = (
    "view_profile",
    "view_medications",
    "manage_medications",
    "manage_reminders",
    "emergency_access",
)
ADULT_PERMISSIONS = ("view_profile", "emergency_access")


class DependentProfile(Base):
    """A patient without a login, looked after by a guardian (spec 05 §4.4.1). The guardian's
    access is a CaregiverGrant like any other; `adult_on` cannot be changed, so that nobody can
    put off the day it shrinks."""

    __tablename__ = "dependent_profiles"
    __table_args__ = (
        CheckConstraint(
            "relationship IN ('parent','grandparent','sibling','legal_guardian','other')",
            name="relationship_valid",
        ),
        CheckConstraint("adult_on > date_of_birth", name="adult_after_birth"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, unique=True
    )
    created_by: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    relationship: Mapped[str] = mapped_column(String(16), nullable=False)  # of the guardian
    date_of_birth: Mapped[date] = mapped_column(Date, nullable=False)
    adult_on: Mapped[date] = mapped_column(Date, nullable=False)
    # Where the code for taking over goes. Entered by the guardian, fixed from adult_on.
    handover_email: Mapped[str | None] = mapped_column(CITEXT, unique=True)
    handover_told_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Taken over: from then on an ordinary patient, and this row is only history.
    claimed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class CaregiverAccessLog(Base):
    """Append-only (a trigger refuses changes). Who looked at what kind of thing: no content."""

    __tablename__ = "caregiver_access_logs"
    __table_args__ = (
        CheckConstraint("action IN ('viewed','blocked','changed')", name="action_valid"),
        Index("ix_caregiver_access_logs_patient_created", "patient_user_id", "created_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    patient_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    actor_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    grant_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("caregiver_grants.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    resource_type: Mapped[str] = mapped_column(String(32), nullable=False)
    resource_id: Mapped[uuid.UUID | None] = mapped_column()
    action: Mapped[str] = mapped_column(String(16), nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

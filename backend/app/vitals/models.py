"""Measurements taken at home, or later by a connected device.

Not in `lab_results`: that table holds one value per day from a report, while a blood pressure is
two values belonging together, taken at a time of day and often several times a day. The unit is
fixed by the kind, so nothing has to be converted.
"""

import uuid
from datetime import datetime
from decimal import Decimal

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, Numeric, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, TimestampMixin

# kind: (unit, lowest, highest). Only typing mistakes are refused; no value is judged.
KINDS = {"weight": ("kg", 1, 500), "blood_pressure": ("mmHg", 40, 300), "pulse": ("bpm", 20, 300)}
DIASTOLIC = (20, 200)


class VitalReading(Base, TimestampMixin):
    __tablename__ = "vital_readings"
    __table_args__ = (
        CheckConstraint(
            "(kind = 'weight' AND value BETWEEN 1 AND 500 AND diastolic IS NULL) "
            "OR (kind = 'pulse' AND value BETWEEN 20 AND 300 AND diastolic IS NULL) "
            "OR (kind = 'blood_pressure' AND value BETWEEN 40 AND 300 "
            "AND diastolic IS NOT NULL AND diastolic BETWEEN 20 AND 200 AND diastolic < value)",
            name="value_valid",
        ),
        CheckConstraint("status IN ('active','entered_in_error')", name="status_valid"),
        CheckConstraint("source IN ('patient')", name="source_valid"),
        Index("ix_vital_readings_patient_kind", "patient_user_id", "kind", "measured_at"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=uuid.uuid4)
    patient_user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    value: Mapped[Decimal] = mapped_column(Numeric(5, 1), nullable=False)  # systolic for pressure
    diastolic: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))
    measured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False, default="patient")
    status: Mapped[str] = mapped_column(String(24), nullable=False, default="active")

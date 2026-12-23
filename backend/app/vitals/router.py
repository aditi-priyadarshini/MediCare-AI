"""Write down a measurement, and see the earlier ones (spec 05 §4.8, §7.6).

The readings are shown as they were entered: no ranges, no colours, no advice.
"""

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbDep
from app.audit.service import record
from app.core.errors import AppError
from app.core.features import require_feature
from app.vitals.models import DIASTOLIC, KINDS, VitalReading

router = APIRouter(tags=["vitals"], dependencies=[Depends(require_feature("analytics"))])

Kind = Literal["weight", "blood_pressure", "pulse"]
Number = Annotated[Decimal, Field(max_digits=5, decimal_places=1)]
MAX_POINTS = 1000


class VitalIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    kind: Kind
    value: Number
    diastolic: Number | None = None
    measured_at: AwareDatetime

    @model_validator(mode="after")
    def _plausible(self):
        unit, low, high = KINDS[self.kind]
        if not low <= self.value <= high:
            raise ValueError(f"Enter a value from {low} to {high} {unit}.")
        if self.kind == "blood_pressure":
            if self.diastolic is None:
                raise ValueError("Enter both blood pressure numbers.")
            if not DIASTOLIC[0] <= self.diastolic <= DIASTOLIC[1]:
                raise ValueError(f"Enter a lower number from {DIASTOLIC[0]} to {DIASTOLIC[1]}.")
            if self.diastolic >= self.value:
                raise ValueError("The first blood pressure number is the higher one.")
        elif self.diastolic is not None:
            raise ValueError("Only blood pressure has a second number.")
        now = datetime.now(UTC)
        if self.measured_at > now + timedelta(minutes=5):
            raise ValueError("The time cannot be in the future.")
        if self.measured_at < now - timedelta(days=36525):
            raise ValueError("Check the date.")
        return self


class VitalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    kind: Kind
    value: float
    diastolic: float | None
    measured_at: datetime
    source: str


class VitalsOut(BaseModel):
    kind: Kind
    unit: str
    days: int
    total: int  # in this period; `readings` stops at the newest MAX_POINTS
    readings: list[VitalOut]  # oldest first


@router.get("/analytics/vitals", response_model=VitalsOut)
def vitals(
    user: CurrentUser,
    db: DbDep,
    kind: Annotated[Kind, Query()],
    days: Annotated[int, Query(ge=7, le=3650)] = 90,
):
    mine = (
        VitalReading.patient_user_id == user.id,
        VitalReading.kind == kind,
        VitalReading.status == "active",
        VitalReading.measured_at >= datetime.now(UTC) - timedelta(days=days),
    )
    rows = db.scalars(
        select(VitalReading)
        .where(*mine)
        .order_by(VitalReading.measured_at.desc(), VitalReading.id)
        .limit(MAX_POINTS)
    ).all()
    return VitalsOut(
        kind=kind,
        unit=KINDS[kind][0],
        days=days,
        total=db.scalar(select(func.count(VitalReading.id)).where(*mine)) or 0,
        readings=[VitalOut.model_validate(r) for r in reversed(rows)],
    )


@router.post("/vitals", response_model=VitalOut, status_code=201)
def add_vital(body: VitalIn, request: Request, user: CurrentUser, db: DbDep):
    row = VitalReading(id=uuid.uuid4(), patient_user_id=user.id, **body.model_dump())
    db.add(row)
    _audit(db, "vital.add", request, user, row)
    db.commit()
    return row


@router.delete("/vitals/{vital_id}", status_code=204)
def remove_vital(vital_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep):
    """Marks it as entered by mistake, like every other health entry."""
    row = db.get(VitalReading, vital_id)
    if row is None or row.patient_user_id != user.id or row.status != "active":
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested reading was not found.")
    row.status = "entered_in_error"
    _audit(db, "vital.remove", request, user, row)
    db.commit()
    return Response(status_code=204)


def _audit(db, action: str, request: Request, user, row: VitalReading) -> None:
    """The kind, never the value."""
    record(
        db,
        action,
        request,
        actor_user_id=user.id,
        resource_type="vital_reading",
        resource_id=row.id,
        metadata={"kind": row.kind},
    )

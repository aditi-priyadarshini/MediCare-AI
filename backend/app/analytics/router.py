"""What the person recorded, counted. No scores, no advice.

A planned dose is `taken`, `skipped` or `not_recorded`. The last one is not "missed": the app only
knows that nobody wrote anything down.
"""

import uuid
from datetime import date, datetime, time, timedelta
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Query
from pydantic import AfterValidator, BaseModel
from sqlalchemy import and_, case, func, or_, select

from app.api.deps import CurrentUser, DbDep
from app.core.features import require_feature
from app.medications import service as medicines
from app.medications.models import DoseLog, Medication

router = APIRouter(
    prefix="/analytics", tags=["analytics"], dependencies=[Depends(require_feature("analytics"))]
)


PERIODS = (7, 30, 90)


def _period(days: int) -> int:
    if days not in PERIODS:
        raise ValueError("Choose 7, 30 or 90 days.")
    return days


class Counts(BaseModel):
    planned: int
    taken: int
    skipped: int
    not_recorded: int


class MedicineCounts(Counts):
    medication_id: uuid.UUID
    display_name: str
    strength_text: str | None
    status: str


class AdherenceOut(BaseModel):
    source: Literal["dose_logs"] = "dose_logs"
    date_from: date
    date_to: date
    timezone: str
    days: int
    days_with_doses: int  # coverage: on how many of these days anything was planned
    total: Counts
    medicines: list[MedicineCounts]
    unplanned_taken: int  # as-needed and extra doses; they have no plan to compare with


@router.get("/medication-adherence", response_model=AdherenceOut)
def medication_adherence(
    user: CurrentUser, db: DbDep, days: Annotated[int, AfterValidator(_period), Query()] = 30
):
    """The last `days` days in the patient's own time zone, today included."""
    zone = medicines.profile_timezone(db, user.id)
    tz, now = ZoneInfo(zone), medicines.utcnow()
    today = now.astimezone(tz).date()
    first = today - timedelta(days=days - 1)
    start = datetime.combine(first, time.min, tzinfo=tz)

    mine = and_(DoseLog.patient_user_id == user.id, Medication.status != "entered_in_error")
    # A dose that is still due today is not "not recorded" yet.
    settled = or_(DoseLog.status != "pending", DoseLog.scheduled_at < now - medicines.OVERDUE_AFTER)
    planned = and_(
        mine,
        DoseLog.scheduled_at >= start,
        func.timezone(zone, DoseLog.scheduled_at) < today + timedelta(days=1),
        settled,
    )

    def count(status: str):
        return func.coalesce(func.sum(case((DoseLog.status == status, 1), else_=0)), 0)

    rows = db.execute(
        select(
            Medication, func.count(DoseLog.id), count("taken"), count("skipped"), count("pending")
        )
        .join(DoseLog, DoseLog.medication_id == Medication.id)
        .where(planned)
        .group_by(Medication.id)
        .order_by(func.lower(Medication.display_name), Medication.created_at)
    ).all()
    covered = db.scalar(
        select(func.count(func.distinct(func.date(func.timezone(zone, DoseLog.scheduled_at)))))
        .join(Medication, Medication.id == DoseLog.medication_id)
        .where(planned)
    )
    unplanned = db.scalar(
        select(func.count(DoseLog.id))
        .join(Medication, Medication.id == DoseLog.medication_id)
        .where(mine, DoseLog.scheduled_at.is_(None), DoseLog.taken_at >= start)
    )
    return AdherenceOut(
        date_from=first,
        date_to=today,
        timezone=zone,
        days=days,
        days_with_doses=covered or 0,
        total=Counts(
            planned=sum(r[1] for r in rows),
            taken=sum(r[2] for r in rows),
            skipped=sum(r[3] for r in rows),
            not_recorded=sum(r[4] for r in rows),
        ),
        medicines=[
            MedicineCounts(
                medication_id=m.id,
                display_name=m.display_name,
                strength_text=m.strength_text,
                status=m.status,
                planned=n,
                taken=taken,
                skipped=skipped,
                not_recorded=pending,
            )
            for m, n, taken, skipped, pending in rows
        ],
        unplanned_taken=unplanned or 0,
    )

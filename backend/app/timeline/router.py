import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Path, Query
from pydantic import BaseModel

from app.api.deps import CurrentUser, DbDep
from app.core.errors import AppError
from app.core.features import require_feature
from app.core.pagination import Page, PageDep
from app.timeline import service as svc

Category = Literal[
    "conditions",
    "medications",
    "doses",
    "labs",
    "readings",
    "documents",
    "appointments",
    "emergency",
    "sharing",
]


class TimelineEvent(BaseModel):
    event_id: str
    resource_id: uuid.UUID
    category: str
    kind: str
    title: str
    detail: str | None
    day: date
    occurred_at: datetime | None
    # "event": the date it happened. "recorded": that is unknown, so the day it was written down.
    date_basis: str
    verification_status: str | None
    has_file: bool


class TimelinePage(Page[TimelineEvent]):
    timezone: str  # the zone that `day` is in


router = APIRouter(
    prefix="/timeline", tags=["timeline"], dependencies=[Depends(require_feature("timeline"))]
)


@router.get("", response_model=TimelinePage)
def list_timeline(
    user: CurrentUser,
    db: DbDep,
    params: PageDep,
    date_from: Annotated[date | None, Query(alias="from")] = None,
    date_to: Annotated[date | None, Query(alias="to")] = None,
    category: Annotated[list[Category] | None, Query()] = None,
    include_doses: bool = True,
    q: Annotated[str | None, Query(max_length=100)] = None,
):
    if date_from and date_to and date_from > date_to:
        raise AppError(422, "VALIDATION_ERROR", "The start date is after the end date.")
    filters = svc.Filters(
        date_from, date_to, tuple(category or ()), include_doses, (q or "").strip() or None
    )
    items, total, tz = svc.list_events(db, user.id, filters, params.limit, params.offset)
    return {
        "items": items,
        "total": total,
        "limit": params.limit,
        "offset": params.offset,
        "timezone": tz,
    }


@router.get("/{event_id}", response_model=TimelineEvent)
def get_timeline_event(event_id: Annotated[str, Path(max_length=64)], user: CurrentUser, db: DbDep):
    row = svc.get_event(db, user.id, event_id)
    if row is None:
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")
    return row

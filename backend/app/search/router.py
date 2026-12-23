"""Search across the caller's own health data.

A POST although it changes nothing: what people type here is health information, and addresses end
up in logs and browser history (docs/SECURITY.md).
"""

import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, StringConstraints

from app.api.deps import CurrentUser, DbDep
from app.core.features import require_feature
from app.core.ratelimit import enforce
from app.search import service as svc

router = APIRouter(
    prefix="/search", tags=["search"], dependencies=[Depends(require_feature("search"))]
)


class SearchIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    q: Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


class SearchHit(BaseModel):
    type: str  # clients must cope with types they do not know
    id: uuid.UUID
    title: str
    detail: str | None
    snippet: str | None  # the piece of a note or message that matched
    day: date | None
    status: str | None


class SearchOut(BaseModel):
    items: list[SearchHit]
    totals: dict[str, int]  # per type; `items` holds at most five of each


@router.post("", response_model=SearchOut)
def search(body: SearchIn, request: Request, user: CurrentUser, db: DbDep):
    enforce(request, "search", str(user.id), 120, 60)
    items, totals = svc.search(db, user.id, body.q)
    return {"items": items, "totals": totals}

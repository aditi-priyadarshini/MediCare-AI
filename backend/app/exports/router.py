"""A person's copy of their own data (spec 05 §7.7, §15.6).

Asking for one needs the password again: it is everything about a person in a single file. The
download link works once, for a few minutes, and only in the account that asked for it.
"""

import uuid
from datetime import datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.deps import AuthDep, CurrentUser, DbDep, SettingsDep
from app.audit.service import record
from app.core.errors import AppError
from app.core.features import require_feature
from app.core.ratelimit import enforce
from app.core.security import hash_token, new_session_token
from app.exports import service as svc
from app.exports.models import DataExport
from app.identity.models import SessionRecord
from app.identity.security_router import reauthenticate

router = APIRouter(
    prefix="/security/data-export",
    tags=["security"],
    dependencies=[Depends(require_feature("data_export"))],
)
RECENT_SIGN_IN = timedelta(minutes=15)


class ExportIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    # Accounts that only use Google have no password; they need a recent sign-in instead.
    password: Annotated[str, Field(min_length=1, max_length=256)] | None = None


class ExportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    status: str
    created_at: datetime
    completed_at: datetime | None
    expires_at: datetime | None
    file_size: int | None
    last_downloaded_at: datetime | None


class LatestOut(BaseModel):
    export: ExportOut | None
    password_needed: bool


class LinkOut(BaseModel):
    path: str  # below /api/v1
    file_name: str
    expires_at: datetime


@router.get("", response_model=LatestOut)
def latest_export(user: CurrentUser, db: DbDep):
    return {"export": svc.latest(db, user.id), "password_needed": user.password_hash is not None}


@router.post("", response_model=ExportOut, status_code=202)
def request_export(
    body: ExportIn,
    request: Request,
    background: BackgroundTasks,
    ctx: AuthDep,
    user: CurrentUser,
    db: DbDep,
    settings: SettingsDep,
):
    if user.password_hash is not None:
        reauthenticate(request, user, body.password or "")
    else:
        signed_in = db.scalar(
            select(SessionRecord.created_at).where(
                SessionRecord.session_token_hash == hash_token(ctx.token)
            )
        )
        if signed_in is None or signed_in < svc.now() - RECENT_SIGN_IN:
            raise AppError(403, "REAUTH_REQUIRED", "Sign out, sign in again, then ask for this.")
    enforce(request, "data_export", str(user.id), 5, 86_400)
    svc.expire(db, settings.storage_dir, DataExport.user_id == user.id)  # one copy is enough
    row = DataExport(user_id=user.id, status="pending")
    db.add(row)
    record(db, "security.data_export_requested", request, actor_user_id=user.id,
           resource_type="data_export")  # fmt: skip
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise AppError(409, "EXPORT_IN_PROGRESS", "Your copy is already being made.") from exc
    background.add_task(svc.build, request.app.state.sessionmaker, settings.storage_dir, row.id)
    return row


@router.post("/{export_id}/link", response_model=LinkOut)
def make_link(export_id: uuid.UUID, user: CurrentUser, db: DbDep, settings: SettingsDep):
    row = db.scalar(
        select(DataExport)
        .where(
            DataExport.id == export_id,
            DataExport.user_id == user.id,
            DataExport.status == "ready",
            DataExport.expires_at > svc.now(),
        )
        .with_for_update()
    )
    if row is None:
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")
    if not svc.path_for(settings.storage_dir, row.file_key).is_file():
        # Exports are not in backups, so after a restore the row can outlive its file.
        row.status, row.file_key = "expired", None
        db.commit()
        raise AppError(404, "RESOURCE_NOT_FOUND", "This file is gone. Please make a new one.")
    token = new_session_token()
    row.link_hash, row.link_expires_at = hash_token(token), svc.now() + svc.LINK_FOR
    db.commit()
    return LinkOut(
        path=f"/security/data-export/download?token={token}",
        file_name=_file_name(row),
        expires_at=row.link_expires_at,
    )


def _file_name(row: DataExport) -> str:
    return f"medicare-ai-data-{row.created_at:%Y-%m-%d}.zip"


@router.get("/download", response_class=FileResponse)
def download(
    token: Annotated[str, Query(max_length=128)],
    request: Request,
    user: CurrentUser,
    db: DbDep,
    settings: SettingsDep,
):
    row = svc.use_link(db, user.id, hash_token(token))
    path = svc.path_for(settings.storage_dir, row.file_key) if row else None
    if path is None or not path.is_file():
        db.rollback()
        raise AppError(
            404, "EXPORT_LINK_INVALID", "This link was used or is too old. Get a new one."
        )
    record(db, "security.data_export_downloaded", request, actor_user_id=user.id,
           resource_type="data_export", resource_id=row.id)  # fmt: skip
    db.commit()
    return FileResponse(path, media_type="application/zip", filename=_file_name(row))

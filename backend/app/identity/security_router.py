"""Security centre (spec 05 §7.7): signed-in devices, password, two-step sign-in, own activity.

Everything here is about the caller's own account. Changing a credential needs the current
password again, so an unlocked screen is not enough to take over an account.
"""

import logging
import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import or_, select, update

from app.api.deps import AuthDep, CurrentUser, DbDep, SettingsDep
from app.audit.models import AuditLog
from app.audit.service import record
from app.core.errors import AppError
from app.core.pagination import Page, PageDep, paginate
from app.core.ratelimit import enforce
from app.core.security import hash_password, hash_token, verify_password
from app.core.storage import LocalFileStore
from app.identity import erasure, mfa
from app.identity import service as svc
from app.identity.models import SessionRecord, User

log = logging.getLogger(__name__)
router = APIRouter(prefix="/security", tags=["security"])

Password = Annotated[str, Field(min_length=1, max_length=256)]
MfaCode = Annotated[str, Field(min_length=6, max_length=24)]
ACTIVITY_PREFIXES = ("auth.", "security.")


class SessionOut(BaseModel):
    id: uuid.UUID
    device_name: str | None
    device_platform: str | None
    created_at: datetime
    last_seen_at: datetime | None
    expires_at: datetime
    current: bool


class ActivityOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    action: str
    ip: str | None
    created_at: datetime


class MfaStatus(BaseModel):
    enabled: bool
    enabled_at: datetime | None
    recovery_codes_left: int
    available: bool  # needs a password; Google-only accounts rely on Google's own second step
    required: bool


class PasswordIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    password: Password


class CodeIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: MfaCode


class DisableIn(PasswordIn):
    code: MfaCode


class ChangePasswordIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    current_password: Password
    new_password: Password


class SetupOut(BaseModel):
    secret: str
    otpauth_uri: str


class RecoveryCodesOut(BaseModel):
    recovery_codes: list[str]


def reauthenticate(request: Request, user: User, password: str) -> None:
    enforce(request, "reauth", str(user.id), 10, 900)
    if not verify_password(user.password_hash, password):
        # 403, not 401: the session is fine, so clients must not treat this as signed out.
        raise AppError(403, "REAUTH_FAILED", "That password is not correct.")


# ------------------------------------------------------------------------ close the account
@router.post("/delete-account", status_code=204)
def delete_account(
    body: PasswordIn, request: Request, user: CurrentUser, db: DbDep, settings: SettingsDep
):
    """Deletes the account, everything entered in it and its files, at once and for good."""
    reauthenticate(request, user, body.password)
    erasure.check_can_close(db, user)
    record(db, "security.account_deleted", request, actor_user_id=user.id)
    keys = erasure.erase(db, user)
    db.commit()
    store = LocalFileStore(settings.storage_dir)
    for key in keys:
        try:
            store.delete(key)
        except OSError:
            # Unreachable by anyone now: no record names it. The count is what an operator needs.
            log.error("a file of a deleted account could not be removed")
    response = Response(status_code=204)
    svc.clear_session_cookie(response, settings)
    return response


# ------------------------------------------------------------------------------ sessions
@router.get("/sessions", response_model=list[SessionOut])
def list_sessions(ctx: AuthDep, user: CurrentUser, db: DbDep):
    rows = db.scalars(
        select(SessionRecord)
        .where(
            SessionRecord.user_id == user.id,
            SessionRecord.revoked_at.is_(None),
            SessionRecord.expires_at > svc.now(),
        )
        .order_by(SessionRecord.created_at.desc())
        .limit(100)
    ).all()
    mine = hash_token(ctx.token)
    return [
        SessionOut(
            id=r.id,
            device_name=r.device_name,
            device_platform=r.device_platform,
            created_at=r.created_at,
            last_seen_at=r.last_seen_at,
            expires_at=r.expires_at,
            current=r.session_token_hash == mine,
        )
        for r in rows
    ]


@router.delete("/sessions/{session_id}", status_code=204)
def revoke_session(
    session_id: uuid.UUID, request: Request, ctx: AuthDep, user: CurrentUser, db: DbDep
):
    row = db.scalar(
        select(SessionRecord).where(
            SessionRecord.id == session_id,
            SessionRecord.user_id == user.id,
            SessionRecord.revoked_at.is_(None),
        )
    )
    if row is None:
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")
    if row.session_token_hash == hash_token(ctx.token):
        raise AppError(409, "CURRENT_SESSION", "Use Sign out to end the session you are using.")
    row.revoked_at = svc.now()
    record(
        db,
        "security.session_revoked",
        request,
        actor_user_id=user.id,
        resource_type="session",
        resource_id=row.id,
    )
    db.commit()
    return Response(status_code=204)


def _revoke_others(db, user_id, token: str) -> int:
    result = db.execute(
        update(SessionRecord)
        .where(
            SessionRecord.user_id == user_id,
            SessionRecord.revoked_at.is_(None),
            SessionRecord.session_token_hash != hash_token(token),
        )
        .values(revoked_at=svc.now())
    )
    return result.rowcount


@router.post("/sessions/revoke-others", status_code=204)
def revoke_other_sessions(request: Request, ctx: AuthDep, user: CurrentUser, db: DbDep):
    count = _revoke_others(db, user.id, ctx.token)
    record(
        db,
        "security.other_sessions_revoked",
        request,
        actor_user_id=user.id,
        metadata={"count": count},
    )
    db.commit()
    return Response(status_code=204)


# ------------------------------------------------------------------------------ password
@router.post("/password", status_code=204)
def change_password(
    body: ChangePasswordIn, request: Request, ctx: AuthDep, user: CurrentUser, db: DbDep
):
    if user.password_hash is None:
        raise AppError(
            409, "NO_PASSWORD", "This account signs in with Google and has no password to change."
        )
    reauthenticate(request, user, body.current_password)
    problem = svc.validate_password(body.new_password, user.email)
    if problem:
        raise AppError(422, "WEAK_PASSWORD", problem)
    user.password_hash = hash_password(body.new_password)
    _revoke_others(db, user.id, ctx.token)
    record(db, "security.password_changed", request, actor_user_id=user.id)
    db.commit()
    return Response(status_code=204)


# --------------------------------------------------------------------- two-step sign-in
@router.get("/mfa", response_model=MfaStatus)
def mfa_status(user: CurrentUser, db: DbDep, settings: SettingsDep):
    row = mfa.credential(db, user.id)
    enabled = row is not None and row.enabled_at is not None
    return MfaStatus(
        enabled=enabled,
        enabled_at=row.enabled_at if enabled else None,
        recovery_codes_left=mfa.recovery_codes_left(db, user.id) if enabled else 0,
        available=user.password_hash is not None,
        required=settings.admin_mfa_required and user.role == "admin",
    )


@router.post("/mfa/setup", response_model=SetupOut)
def mfa_setup(
    body: PasswordIn, request: Request, user: CurrentUser, db: DbDep, settings: SettingsDep
):
    if user.password_hash is None:
        raise AppError(409, "NO_PASSWORD", "Set a password first, using Forgot password.")
    reauthenticate(request, user, body.password)
    if mfa.is_enabled(db, user.id):
        raise AppError(409, "MFA_ALREADY_ENABLED", "Two-step sign-in is already on.")
    secret, uri = mfa.begin_setup(db, settings, user)
    db.commit()
    return SetupOut(secret=secret, otpauth_uri=uri)


@router.post("/mfa/verify", response_model=RecoveryCodesOut)
def mfa_verify(body: CodeIn, request: Request, user: CurrentUser, db: DbDep, settings: SettingsDep):
    """Prove the authenticator works. Only then is two-step sign-in switched on."""
    enforce(request, "mfa", str(user.id), 10, 900)
    row = mfa.credential(db, user.id, lock=True)
    if row is None or row.enabled_at is not None:
        raise AppError(409, "MFA_NOT_STARTED", "Start setting up two-step sign-in again.")
    if not mfa.check_code(db, settings, row, body.code):
        raise AppError(422, "MFA_INVALID", "That code is not correct. Try the newest one.")
    row.enabled_at = svc.now()
    codes = mfa.new_recovery_codes(db, settings, user.id)
    record(db, "security.mfa_enabled", request, actor_user_id=user.id)
    db.commit()
    return RecoveryCodesOut(recovery_codes=codes)


@router.post("/mfa/disable", status_code=204)
def mfa_disable(
    body: DisableIn, request: Request, user: CurrentUser, db: DbDep, settings: SettingsDep
):
    reauthenticate(request, user, body.password)
    enforce(request, "mfa", str(user.id), 10, 900)
    if not mfa.verify_second_step(db, settings, user.id, body.code):
        raise AppError(422, "MFA_INVALID", "That code is not correct.")
    mfa.disable(db, user.id)
    record(db, "security.mfa_disabled", request, actor_user_id=user.id)
    db.commit()
    return Response(status_code=204)


@router.post("/mfa/recovery-codes", response_model=RecoveryCodesOut)
def mfa_regenerate(
    body: PasswordIn, request: Request, user: CurrentUser, db: DbDep, settings: SettingsDep
):
    reauthenticate(request, user, body.password)
    if not mfa.is_enabled(db, user.id):
        raise AppError(409, "MFA_NOT_ENABLED", "Two-step sign-in is not on.")
    codes = mfa.new_recovery_codes(db, settings, user.id)
    record(db, "security.mfa_recovery_regenerated", request, actor_user_id=user.id)
    db.commit()
    return RecoveryCodesOut(recovery_codes=codes)


# ------------------------------------------------------------------------------ activity
@router.get("/activity", response_model=Page[ActivityOut])
def own_activity(user: CurrentUser, db: DbDep, params: PageDep):
    query = (
        select(AuditLog)
        .where(
            AuditLog.actor_user_id == user.id,
            or_(*[AuditLog.action.startswith(p, autoescape=True) for p in ACTIVITY_PREFIXES]),
        )
        .order_by(AuditLog.created_at.desc(), AuditLog.id)
    )
    return paginate(db, query, params)

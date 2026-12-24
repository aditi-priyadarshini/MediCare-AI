"""More than one guardian for a child (spec 05 §4.4.1). Everybody makes the declaration for
themselves and has the same access. Whoever invited somebody can end that again, so that a wrong
address can be corrected; nobody can put out the person who invited them."""

import logging
import uuid

from fastapi import APIRouter, Depends, Request
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.api.deps import CurrentUser, DbDep, SettingsDep
from app.audit.service import record
from app.core.errors import AppError
from app.core.features import require_feature
from app.core.ratelimit import enforce
from app.family import access
from app.family.models import GUARDIAN_PERMISSIONS, CaregiverGrant, DependentProfile
from app.family.schemas import GuardianIn, GuardianOut

logger = logging.getLogger("app.family")

MAX_GUARDIANS = 4

router = APIRouter(
    prefix="/family/dependents/{patient_id}/guardians",
    tags=["family"],
    dependencies=[Depends(require_feature("family")), Depends(require_feature("dependents"))],
)


def _child(db, patient_id: uuid.UUID, user, lock: bool = False) -> DependentProfile:
    access.require(db, patient_id, user, "manage_medications")
    child = access.dependent(db, patient_id)
    if child is None:
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")
    if lock:
        db.refresh(child, with_for_update=True)
    return child


def _open(db, patient_id: uuid.UUID) -> list[CaregiverGrant]:
    return list(
        db.scalars(
            select(CaregiverGrant)
            .where(
                CaregiverGrant.patient_user_id == patient_id, CaregiverGrant.revoked_at.is_(None)
            )
            .order_by(CaregiverGrant.created_at, CaregiverGrant.id)
        )
    )


def _out(g: CaregiverGrant, user, active: int) -> GuardianOut:
    you = g.caregiver_user_id == user.id
    return GuardianOut(
        id=g.id,
        name=g.caregiver_name,
        email=g.caregiver_email,
        status=access.status(g),
        you=you,
        can_end=active > 1 if you else g.granted_by == user.id,
    )


@router.get("", response_model=list[GuardianOut])
def list_guardians(patient_id: uuid.UUID, user: CurrentUser, db: DbDep):
    _child(db, patient_id, user)
    active = len(access.guardians(db, patient_id))
    return [_out(g, user, active) for g in _open(db, patient_id)]


@router.post("", response_model=GuardianOut, status_code=201)
def invite(
    patient_id: uuid.UUID,
    body: GuardianIn,
    request: Request,
    user: CurrentUser,
    db: DbDep,
    settings: SettingsDep,
):
    """An invitation. They see the name of the child, and nothing else until they accept."""
    enforce(request, "family-guardian", str(user.id), 5, 3600)
    child = _child(db, patient_id, user, lock=True)
    email = body.email.lower()
    if email == (child.handover_email or "").lower():
        raise AppError(422, "VALIDATION_ERROR", "This is the address of the child.")
    there = _open(db, patient_id)
    exists = AppError(409, "GRANT_EXISTS", "This person already looks after them or was invited.")
    if any(g.caregiver_email == email for g in there):
        raise exists
    if len(there) >= MAX_GUARDIANS:
        raise AppError(409, "LIMIT_REACHED", f"Up to {MAX_GUARDIANS} guardians for one child.")
    grant = CaregiverGrant(
        patient_user_id=patient_id,
        caregiver_name=body.name,
        caregiver_email=email,
        permissions=list(GUARDIAN_PERMISSIONS),
        granted_by=user.id,
    )
    db.add(grant)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise exists from None
    record(db, "family.guardian_invite", request, user.id, "caregiver_grant", grant.id)
    db.commit()
    try:
        request.app.state.email.send(
            email,
            "Someone asks you to look after a child's profile on MediCare AI",
            "Someone asks you to look after a child's profile in MediCare AI together with "
            "them.\n\nSign in, or create an account with this email address, and open Family: "
            f"{settings.frontend_base_url}/family\n\n"
            "If you were not expecting this, ignore this email.",
        )
    except Exception:  # the invitation is waiting in the app either way
        logger.error("family_notification_failed", extra={"event": "family.guardian_invite"})
    return _out(grant, user, 0)

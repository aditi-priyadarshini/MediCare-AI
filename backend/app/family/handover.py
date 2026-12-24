"""A child who came of age takes over their profile (spec 05 §4.4.1).

The guardian enters the address of the child. From the day the child is an adult the guardian can
no longer change it, and whoever reads the code sent there sets a password and owns the account.
Nobody checks that the address really is the child's: that is a limit of this step, and part of
the legal review the age rule needs.
"""

import logging
import uuid
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, DbDep, SettingsDep
from app.audit.service import record
from app.core.config import Settings
from app.core.errors import AppError
from app.core.features import require_feature
from app.core.ratelimit import enforce, rate_limit_ip
from app.core.security import email_digest, hash_password
from app.family import access
from app.family.models import ADULT_PERMISSIONS, CaregiverGrant, DependentProfile
from app.family.schemas import HandoverClaimIn, HandoverEmailIn
from app.identity import service as identity
from app.identity.models import OtpChallenge, User
from app.identity.providers import EmailProvider
from app.identity.schemas import StatusOut
from app.medications.models import Notification
from app.patients.models import PatientProfile

log = logging.getLogger("app.family")

router = APIRouter(
    prefix="/family",
    tags=["family"],
    dependencies=[Depends(require_feature("family")), Depends(require_feature("dependents"))],
)


def _not_possible(message: str) -> AppError:
    return AppError(409, "HANDOVER_EMAIL_NOT_POSSIBLE", message)


@router.put("/dependents/{patient_id}/handover-email", status_code=204)
def set_address(
    patient_id: uuid.UUID, body: HandoverEmailIn, request: Request, user: CurrentUser, db: DbDep
):
    """The guardian says where the child can be reached. Also after the birthday, but only when
    there is no address yet: nobody may move the handover to themselves on the day."""
    enforce(request, "family-handover", str(user.id), 5, 3600)
    access.require(db, patient_id, user, "view_profile")
    child = db.scalar(
        select(DependentProfile)
        .where(DependentProfile.user_id == patient_id, DependentProfile.claimed_at.is_(None))
        .with_for_update()
    )
    if child is None:
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")
    email = identity.normalize_email(body.email)
    looking_after = select(CaregiverGrant.caregiver_email).where(
        CaregiverGrant.patient_user_id == patient_id, CaregiverGrant.revoked_at.is_(None)
    )
    if email in {identity.normalize_email(e) for e in db.scalars(looking_after)}:
        raise _not_possible("Enter the address of the child, not that of a guardian.")
    if child.handover_email == email:
        return
    if child.handover_email and access.today_for(db, patient_id) >= child.adult_on:
        raise _not_possible("They are of age now, so this address can no longer be changed.")
    child.handover_email, child.handover_told_at = email, None
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise _not_possible("Another profile already uses this address.") from None
    db.execute(  # a code sent to the old address is worth nothing now
        update(OtpChallenge)
        .where(
            OtpChallenge.user_id == patient_id,
            OtpChallenge.purpose == identity.PURPOSE_HANDOVER,
            OtpChallenge.consumed_at.is_(None),
        )
        .values(consumed_at=identity.now())
    )
    record(db, "family.handover_email_set", request, user.id, "user", patient_id)
    db.commit()


def _ready(db: Session, email: str) -> tuple[DependentProfile, User] | None:
    """The profile this address may take over today."""
    row = db.execute(
        select(DependentProfile, User)
        .join(User, User.id == DependentProfile.user_id)
        .where(
            DependentProfile.handover_email == identity.normalize_email(email),
            DependentProfile.claimed_at.is_(None),
            User.is_active.is_(True),
        )
    ).first()
    if row is None or access.today_for(db, row[1].id) < row[0].adult_on:
        return None
    return row[0], row[1]


@router.post(
    "/handover/start",
    status_code=202,
    response_model=StatusOut,
    dependencies=[Depends(rate_limit_ip("handover", 10, 900))],
)
def start(body: HandoverEmailIn, request: Request, db: DbDep, settings: SettingsDep):
    enforce(request, "handover-email", email_digest(body.email), 3, 3600)
    found = _ready(db, body.email)
    purpose = identity.PURPOSE_HANDOVER
    if found and not identity.in_resend_cooldown(db, settings, found[1].id, purpose):
        child, user = found
        identity.issue_otp(
            db, settings, request.app.state.email, user, purpose, to=child.handover_email
        )
        record(db, "family.handover_requested", request, None, "user", user.id)
        db.commit()
    # The same answer whether or not there is such a profile.
    return StatusOut(status="if_profile_exists_email_sent")


@router.post(
    "/handover/claim",
    response_model=StatusOut,
    dependencies=[Depends(rate_limit_ip("handover-claim", 20, 900))],
)
def claim(
    body: HandoverClaimIn, request: Request, response: Response, db: DbDep, settings: SettingsDep
):
    problem = identity.validate_password(body.password, body.email)
    if problem:
        raise AppError(422, "WEAK_PASSWORD", problem)
    wrong = AppError(400, "INVALID_OR_EXPIRED_CODE", "That code is incorrect or has expired.")
    found = _ready(db, body.email)
    if found is None or not identity.check_otp(
        db, settings, found[1], identity.PURPOSE_HANDOVER, body.code
    ):
        raise wrong
    # check_otp committed: look again, now with the row locked.
    child = db.scalar(
        select(DependentProfile)
        .where(DependentProfile.id == found[0].id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    user = found[1]
    db.refresh(user, with_for_update=True)
    email = identity.normalize_email(body.email)
    if child.claimed_at is not None or child.handover_email != email or not user.is_active:
        raise wrong
    # Only said to somebody who proved that the address is theirs.
    taken = AppError(
        409, "EMAIL_ALREADY_REGISTERED", "This address already has an account of its own."
    )
    if identity.get_user_by_email(db, email) is not None:
        raise taken
    at = identity.now()
    user.email, user.email_verified_at = email, at
    user.password_hash = hash_password(body.password)
    child.claimed_at = at
    name = db.scalar(select(PatientProfile.display_name).where(PatientProfile.user_id == user.id))
    grants = db.scalars(
        select(CaregiverGrant).where(
            CaregiverGrant.patient_user_id == user.id, CaregiverGrant.revoked_at.is_(None)
        )
    )
    for grant in grants:
        if grant.accepted_at is None:  # an invitation nobody answered: the owner decides now
            grant.revoked_at, grant.revoked_by = at, user.id
            continue
        # an ordinary caregiver now, whom the owner can end or allow more
        grant.permissions = list(ADULT_PERMISSIONS)
        db.add(
            Notification(
                patient_user_id=grant.caregiver_user_id,
                kind="family_change",
                dedupe_key=f"handover:{child.id}",
                title=f"{name} has taken over their profile",
                body="They now decide who can see it. You keep the profile and the emergency "
                "summary until they change that.",
                due_at=at,
            )
        )
    record(db, "family.handover_claimed", request, user.id, "user", user.id)
    try:
        db.commit()
    except IntegrityError:  # registered in the same moment
        db.rollback()
        raise taken from None
    identity.clear_session_cookie(response, settings)  # perhaps the guardian's own session
    return StatusOut(status="profile_claimed")


def tell_dependents(db: Session, now: datetime, email: EmailProvider, settings: Settings) -> int:
    """One email to the child, 30 days ahead or as soon as there is an address. It names nobody
    and nothing about health: email is not a private channel. The caller commits."""
    sent = 0
    rows = db.execute(
        select(DependentProfile, User)
        .join(User, User.id == DependentProfile.user_id)
        .where(
            DependentProfile.handover_email.is_not(None),
            DependentProfile.handover_told_at.is_(None),
            DependentProfile.claimed_at.is_(None),
            DependentProfile.adult_on <= now.date() + access.NOTICE + timedelta(days=1),
            User.is_active.is_(True),
        )
    ).all()
    for child, _ in rows:
        day = f"{child.adult_on.day} {child.adult_on:%B %Y}"
        body = (
            "Someone who looks after you keeps a profile for you in MediCare AI and gave us this "
            f"address.\n\nFrom {day} you can take it over and decide yourself who sees it: "
            f"{settings.frontend_base_url}/take-over\n\n"
            "If you do not know what this is about, ignore this email."
        )
        try:
            email.send(child.handover_email, "Your MediCare AI profile", body)
        except Exception as exc:  # one bad address must not stop the tick
            log.warning("handover_email_failed", extra={"event": type(exc).__name__})
            continue
        child.handover_told_at = now
        sent += 1
    return sent

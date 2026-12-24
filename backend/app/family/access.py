"""The one place that decides whether somebody may see another person's data.

Every route that serves a patient to a caregiver calls `require`. It reads the grant from the
database each time, so ending access works from the next request on.
"""

import uuid
from collections.abc import Iterable
from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.family.models import (
    ADULT_PERMISSIONS,
    GUARDIAN_PERMISSIONS,
    PERMISSIONS,
    CaregiverAccessLog,
    CaregiverGrant,
    DependentProfile,
)
from app.identity.models import User
from app.medications.service import profile_timezone
from app.patients.models import PatientProfile

NOTICE = timedelta(days=30)


def status(grant: CaregiverGrant, at: datetime | None = None) -> str:
    if grant.revoked_at is not None:
        return "ended"
    if grant.expires_at is not None and grant.expires_at <= (at or datetime.now(UTC)):
        return "expired"
    return "active" if grant.accepted_at is not None else "waiting"


def dependent(db: Session, patient_id: uuid.UUID) -> DependentProfile | None:
    """The child behind this patient; None for everyone else, and once they took over."""
    return db.scalar(
        select(DependentProfile).where(
            DependentProfile.user_id == patient_id, DependentProfile.claimed_at.is_(None)
        )
    )


def today_for(db: Session, patient_id: uuid.UUID) -> date:
    return datetime.now(ZoneInfo(profile_timezone(db, patient_id))).date()


def allowed(db: Session, grant: CaregiverGrant) -> list[str]:
    """What this grant allows today. For a child it follows from their age, not from what was
    stored: on the day they come of age the guardian keeps only the minimum."""
    child = dependent(db, grant.patient_user_id)
    if child is None:
        return [p for p in PERMISSIONS if p in grant.permissions]
    grown = today_for(db, grant.patient_user_id) >= child.adult_on
    return list(ADULT_PERMISSIONS if grown else GUARDIAN_PERMISSIONS)


def guardians(db: Session, patient_id: uuid.UUID) -> list[CaregiverGrant]:
    """The grants of everybody who looks after this child now, the first one first."""
    grants = db.scalars(
        select(CaregiverGrant)
        .join(User, User.id == CaregiverGrant.caregiver_user_id)
        .where(CaregiverGrant.patient_user_id == patient_id, User.is_active.is_(True))
        .order_by(CaregiverGrant.accepted_at, CaregiverGrant.id)
    )
    return [g for g in grants if status(g) == "active"]


def reminded_for(
    db: Session, patient_ids: Iterable[uuid.UUID]
) -> dict[uuid.UUID, tuple[list[uuid.UUID], str]]:
    """Who gets the reminders of a child, and the name of the child. Nobody, when nobody may.
    People who are not dependents are left out: they get their own."""
    out = {}
    for child in db.scalars(
        select(DependentProfile).where(
            DependentProfile.user_id.in_(set(patient_ids)), DependentProfile.claimed_at.is_(None)
        )
    ):
        to = [
            g.caregiver_user_id
            for g in guardians(db, child.user_id)
            if "manage_reminders" in allowed(db, g)
        ]
        name = db.scalar(
            select(PatientProfile.display_name).where(PatientProfile.user_id == child.user_id)
        )
        out[child.user_id] = (to, name or "Your child")
    return out


def coming_of_age(db: Session, now: datetime) -> list[dict]:
    """Told once, 30 days ahead (or at once when there is less left): what the guardian will no
    longer be able to do, while there is time to prepare. As rows for `notifications`."""
    around = now.date()
    soon = db.scalars(
        select(DependentProfile).where(
            DependentProfile.claimed_at.is_(None),
            DependentProfile.adult_on > around - timedelta(days=1),
            DependentProfile.adult_on <= around + NOTICE + timedelta(days=1),
        )
    ).all()
    told = reminded_for(db, [c.user_id for c in soon])
    rows = []
    for child in soon:
        to, name = told[child.user_id]
        today = now.astimezone(ZoneInfo(profile_timezone(db, child.user_id))).date()
        if not today < child.adult_on <= today + NOTICE:
            continue
        day = f"{child.adult_on.day} {child.adult_on:%B %Y}"
        rows.extend(
            {
                "id": uuid.uuid4(),
                "patient_user_id": guardian,
                "kind": "family_change",
                "dedupe_key": f"adult:{child.id}",
                "title": f"{name} comes of age on {day}",
                "body": f"From that day you see only the profile and the emergency summary of "
                f"{name}. You can no longer change medicines or record doses, and the reminders "
                "to you stop. Agree now on who will look after the medicines.",
                "due_at": now,
            }
            for guardian in to
        )
    return rows


def log(
    db: Session,
    grant: CaregiverGrant,
    actor_id: uuid.UUID,
    what: str,
    action: str,
    resource_id: uuid.UUID | None = None,
) -> None:
    """The caller commits, together with (never after) handing out the data."""
    db.add(
        CaregiverAccessLog(
            patient_user_id=grant.patient_user_id,
            actor_user_id=actor_id,
            grant_id=grant.id,
            resource_type=what,
            resource_id=resource_id,
            action=action,
        )
    )


def require(
    db: Session, patient_id: uuid.UUID, actor: User, permission: str | None = None
) -> CaregiverGrant:
    """The active grant, or an error. `None` asks only for an active grant."""
    grants = db.scalars(
        select(CaregiverGrant)
        .join(User, User.id == CaregiverGrant.patient_user_id)
        .where(
            CaregiverGrant.patient_user_id == patient_id,
            CaregiverGrant.caregiver_user_id == actor.id,
            User.is_active.is_(True),
        )
        .order_by(CaregiverGrant.created_at.desc())
    ).all()
    if not grants:  # the same answer as for a person who does not exist
        raise AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")
    grant = next((g for g in grants if status(g) == "active"), None)
    if grant is None:
        log(db, grants[0], actor.id, permission or "summary", "blocked")
        db.commit()
        raise AppError(403, "GRANT_REVOKED", "You no longer have access to this person's records.")
    if permission is not None and permission not in allowed(db, grant):
        log(db, grant, actor.id, permission, "blocked")
        db.commit()
        raise AppError(
            403,
            "GRANT_PERMISSION_MISSING",
            "This person has not given you permission for that.",
            details=[{"permission": permission}],
        )
    return grant

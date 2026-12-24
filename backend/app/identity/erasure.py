"""Closing an account for good: what the person entered is deleted, with their files.

The tables are found from the model, not from a list, so a table added later is covered too.

What stays, without a name or any health data:
- the emptied account row, because the entries below point to it;
- security events, consent answers and "who opened shared data" lines. The database refuses to
  change those by design: they are the proof of what was agreed to and who had access.
"""

import uuid
from datetime import UTC, datetime

from sqlalchemy import Table, delete, null, or_, select, update
from sqlalchemy.orm import Session

import app.models  # noqa: F401  (every table must be known)
from app.core.db import Base
from app.core.errors import AppError
from app.family.models import CaregiverGrant, DependentProfile
from app.identity.models import User
from app.patients.models import PatientProfile

OWNER = ("patient_user_id", "user_id")
KEPT = {"users", "audit_logs", "user_consents", "caregiver_access_logs"}
EMPTIED = {"patient_profiles", "caregiver_grants"}  # kept lines point to them
GONE = "Deleted account"


def _owned(user_id: uuid.UUID) -> dict[str, tuple[Table, object]]:
    """Every table with rows of this person, and the condition that selects them. Rows without an
    owner column (chat messages, share log lines) are found through the row they belong to."""
    out: dict[str, tuple[Table, object]] = {}
    for t in Base.metadata.sorted_tables:  # parents first
        if t.name in KEPT | EMPTIED:
            continue
        tests = [t.c[c] == user_id for c in OWNER if c in t.c]
        for fk in t.foreign_keys:
            parent = fk.column.table
            if parent.name in out and parent is not t and fk.ondelete != "SET NULL":
                tests.append(fk.parent.in_(select(fk.column).where(out[parent.name][1])))
        if tests:
            out[t.name] = (t, or_(*tests))
    return out


def check_can_close(db: Session, user: User) -> None:
    if user.role == "admin":
        raise AppError(
            409, "ADMIN_ACCOUNT", "An administrator account is removed on the server, not here."
        )
    children = select(DependentProfile.user_id).join(User, User.id == DependentProfile.user_id)
    still_mine = children.where(
        DependentProfile.created_by == user.id, User.is_active.is_(True), User.email.is_(None)
    )
    if db.scalar(still_mine.limit(1)) is not None:
        raise AppError(
            409,
            "HAS_CHILD_PROFILES",
            "Close the child profiles you look after first, under Family.",
        )


def erase(db: Session, user: User) -> list[str]:
    """Deletes everything in the open transaction. Returns the storage keys of the person's files:
    the caller removes those after the commit, so a failure never leaves records without files."""
    owned = _owned(user.id)
    keys = [
        key
        for t, mine in owned.values()
        if "file_key" in t.c
        for key in db.scalars(select(t.c.file_key).where(mine, t.c.file_key.is_not(None)))
    ]
    for t, mine in reversed(list(owned.values())):
        for fk in t.foreign_keys:  # an appointment that points to the one it replaced
            if fk.column.table is t and fk.parent.nullable:
                db.execute(update(t).where(mine).values({fk.parent.name: null()}))
        db.execute(delete(t).where(mine))

    now, gone = datetime.now(UTC), f"deleted-{user.id}"
    blank = {
        c.name: null() for c in PatientProfile.__table__.columns if c.nullable and c.name != "id"
    }
    db.execute(
        update(PatientProfile)
        .where(PatientProfile.user_id == user.id)
        .values(**blank, display_name=GONE, accessibility_preferences={})
    )
    # People they shared with, and people who shared with them: closed on both sides.
    for g in db.scalars(
        select(CaregiverGrant).where(
            or_(
                CaregiverGrant.patient_user_id == user.id,
                CaregiverGrant.caregiver_user_id == user.id,
            )
        )
    ):
        g.caregiver_name, g.caregiver_email = GONE, f"{gone}-{g.id}"
        if g.revoked_at is None:
            g.revoked_at, g.revoked_by = now, user.id

    user.password_hash = None
    user.email_verified_at = None
    user.phone_e164 = None
    user.phone_verified_at = None
    user.email = None  # type: ignore[assignment]  # the address can be used for a new account
    user.role = "patient"
    user.is_active = False
    db.flush()
    return keys

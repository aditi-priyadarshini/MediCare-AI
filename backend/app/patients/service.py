from collections.abc import Sequence
from typing import get_args

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import AppError
from app.patients import consent_texts as texts
from app.patients.models import PatientProfile, UserConsent
from app.patients.schemas import (
    REQUIRED_CONSENTS,
    ConsentOut,
    ConsentTextOut,
    ConsentType,
)

ALL_CONSENTS: tuple[str, ...] = get_args(ConsentType)


def _latest(db: Session, user_id) -> dict[str, UserConsent]:
    rows = db.scalars(
        select(UserConsent)
        .where(UserConsent.user_id == user_id)
        .order_by(UserConsent.recorded_at.desc(), UserConsent.id)
    ).all()
    latest: dict[str, UserConsent] = {}
    for row in rows:
        latest.setdefault(row.consent_type, row)
    return latest


def _covers_now(row: UserConsent | None, consent_type: str, companies: Sequence[str]) -> bool:
    """A yes counts only for the text, and the companies, it was given for."""
    if row is None or not row.granted:
        return False
    if row.policy_version != texts.current_version(consent_type):
        return False
    if consent_type == texts.AI_COMPANIES:
        return set(companies) <= set((row.scope or {}).get("companies", ()))
    return True


def has_consent(db: Session, user_id, consent_type: str, companies: Sequence[str] = ()) -> bool:
    """The one question every feature asks before it does something that needs consent."""
    row = db.scalar(
        select(UserConsent)
        .where(UserConsent.user_id == user_id, UserConsent.consent_type == consent_type)
        .order_by(UserConsent.recorded_at.desc(), UserConsent.id)
        .limit(1)
    )
    return _covers_now(row, consent_type, companies)


def current_consents(
    db: Session,
    user_id,
    companies: Sequence[str] = (),
    language: str = "en",
    calls: bool = False,
) -> list[ConsentOut]:
    """`companies`: the outside AI companies in use. Without any, that consent is not listed.
    `calls`: whether reminder calls are on. While off, only someone who agreed earlier sees that,
    so they can still withdraw it."""
    latest = _latest(db, user_id)
    out = []
    for ctype in ALL_CONSENTS:
        if ctype == texts.AI_COMPANIES and not companies:
            continue
        row = latest.get(ctype)
        granted = _covers_now(row, ctype, companies)
        if ctype == "reminder_call" and not calls and not granted:
            continue
        review = row is not None and row.granted and not granted
        if ctype == texts.AI_COMPANIES and row is None:
            # New, and AI use of records that was already allowed now waits for it.
            review = _covers_now(latest.get("ai_context"), "ai_context", ())
        shown = texts.current_text(ctype, language, companies)
        out.append(
            ConsentOut(
                consent_type=ctype,
                granted=granted,
                policy_version=row.policy_version if row else None,
                recorded_at=row.recorded_at if row else None,
                required=ctype in REQUIRED_CONSENTS,
                needs_review=review,
                text=ConsentTextOut(
                    language=shown.language,
                    label=shown.label,
                    description=shown.description,
                    hash=shown.hash,
                ),
            )
        )
    return out


def record_consent(
    db: Session,
    user_id,
    consent_type: str,
    granted: bool,
    *,
    text_hash: str | None = None,
    companies: Sequence[str] = (),
    source: str = "web",
    scope: dict | None = None,
    patient_profile_id=None,
) -> UserConsent:
    """Adds a row; the caller commits. Saying no always works, whatever was on screen."""
    known = text_hash is not None and texts.is_current(consent_type, text_hash, companies)
    if granted and text_hash is not None and not known:
        raise AppError(
            409, "CONSENT_TEXT_CHANGED", "This text has changed. Please read it and answer again."
        )
    if granted and consent_type in (texts.AI_COMPANIES, *texts.PER_PERSON) and not known:
        raise AppError(422, "VALIDATION_ERROR", "Say which text was shown (text_hash).")
    first = texts.CATALOGUE[consent_type][0].version
    row = UserConsent(
        user_id=user_id,
        consent_type=consent_type,
        granted=granted,
        policy_version=texts.current_version(consent_type) if known else first,
        consent_text_hash=text_hash if known else None,
        source=source,
        patient_profile_id=patient_profile_id,
        scope={"companies": sorted(companies)} if consent_type == texts.AI_COMPANIES else scope,
    )
    db.add(row)
    return row


def onboarding_completed(db: Session, user_id) -> bool:
    latest = _latest(db, user_id)
    return all(_covers_now(latest.get(c), c, ()) for c in REQUIRED_CONSENTS)


def completeness(profile: PatientProfile, has_emergency_contact: bool) -> int:
    """Share of optional profile facts filled in (not a health score).

    Conditions and allergies are deliberately excluded: "none" is a valid answer and an
    empty list must never make a profile look deficient.
    """
    checks = [
        profile.date_of_birth is not None,
        profile.height_cm is not None and profile.weight_kg is not None,
        profile.blood_group is not None,
        has_emergency_contact,
    ]
    return round(100 * sum(checks) / len(checks))

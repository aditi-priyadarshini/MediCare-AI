"""Caregiver access (spec 05 §4.4, §7.3): give, accept, look, end, and see who looked.

A family relationship gives nobody access. The patient names an email address and ticks what that
person may see; the person accepts from their own account with that verified address.
"""

import logging
import uuid
from datetime import date, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, DbDep, SettingsDep
from app.audit.service import record
from app.core.errors import AppError
from app.core.features import require_feature
from app.core.pagination import Page, PageDep
from app.core.ratelimit import enforce
from app.discovery.models import Appointment, Doctor
from app.emergency.router import build_emergency
from app.emergency.schemas import EmergencySummary
from app.family import access
from app.family.models import (
    GUARDIAN_PERMISSIONS,
    PERMISSIONS,
    CaregiverAccessLog,
    CaregiverGrant,
    DependentProfile,
)
from app.family.schemas import (
    AppointmentLine,
    CaregiverView,
    DependentIn,
    FamilyAccessOut,
    FamilyMedicineIn,
    FamilyMedicineOut,
    FamilyMedicinePatch,
    FamilyReminders,
    FamilyScheduleIn,
    FamilySchedulePatch,
    GrantGiven,
    GrantIn,
    GrantReceived,
    GrantsOut,
    GuardianAcceptIn,
    MedicineReminders,
)
from app.identity.models import User
from app.medications import service as medicines
from app.medications.models import Medication, MedicationSchedule, Notification
from app.medications.router import (
    MAX_MEDICATIONS,
    add_schedule,
    apply_medication_changes,
    apply_schedule_changes,
)
from app.medications.schemas import ScheduleOut
from app.patients import consent_texts as texts
from app.patients.models import PatientProfile
from app.patients.schemas import ConsentTextOut
from app.patients.service import record_consent
from app.sharing.service import build_summary, now

router = APIRouter(
    prefix="/family", tags=["family"], dependencies=[Depends(require_feature("family"))]
)
logger = logging.getLogger("app.family")

MAX_OPEN_GRANTS = 10
MAX_APPOINTMENTS = 50
CONSENT = "caregiver_grant"
DECLARATION = "guardian_declaration"
MAX_DEPENDENTS = 10
SEES = {  # permission -> parts of the shared summary
    "view_profile": ["profile", "conditions", "allergies"],
    "view_medications": ["medications"],
    "manage_medications": [],
    "manage_reminders": [],
    "view_records": ["labs", "records"],
    "view_appointments": [],
    "emergency_access": [],
}


def _not_found() -> AppError:
    return AppError(404, "RESOURCE_NOT_FOUND", "The requested resource was not found.")


def _name(db: Session, user_id) -> str:
    name = db.scalar(select(PatientProfile.display_name).where(PatientProfile.user_id == user_id))
    return name or "A MediCare AI user"


def _profile_id(db: Session, user_id) -> uuid.UUID:
    return db.scalar(select(PatientProfile.id).where(PatientProfile.user_id == user_id))


def _given(g: CaregiverGrant) -> GrantGiven:
    return GrantGiven(
        id=g.id,
        caregiver_name=g.caregiver_name,
        caregiver_email=g.caregiver_email,
        permissions=g.permissions,
        status=access.status(g),
        expires_at=g.expires_at,
        accepted_at=g.accepted_at,
        created_at=g.created_at,
    )


def _received(db: Session, g: CaregiverGrant) -> GrantReceived:
    child = access.dependent(db, g.patient_user_id)
    return GrantReceived(
        id=g.id,
        patient_id=g.patient_user_id if g.accepted_at else None,
        patient_name=_name(db, g.patient_user_id),
        permissions=access.allowed(db, g),
        status=access.status(g),
        expires_at=g.expires_at,
        dependent=child is not None,
        adult_on=child.adult_on if child else None,
        handover_email=child.handover_email if child and g.accepted_at else None,
        invited_by=_name(db, g.granted_by) if child and not g.accepted_at else None,
    )


def _text(consent_type: str, language: str) -> ConsentTextOut:
    shown = texts.current_text(consent_type, language)
    return ConsentTextOut(
        language=shown.language, label=shown.label, description=shown.description, hash=shown.hash
    )


def _addressed_to(user: User):
    """Accepted by this account, or waiting for its verified address."""
    mine = CaregiverGrant.caregiver_user_id == user.id
    if user.email_verified_at is None:
        return mine
    waiting = CaregiverGrant.caregiver_user_id.is_(None) & (
        CaregiverGrant.caregiver_email == user.email.lower()
    )
    return or_(mine, waiting)


@router.get("/grants", response_model=GrantsOut)
def list_grants(
    user: CurrentUser,
    db: DbDep,
    settings: SettingsDep,
    language: Annotated[Literal["en", "hi", "or"], Query()] = "en",
):
    """Access this person gave (ended ones too), and access given to them that is still open."""
    given = db.scalars(
        select(CaregiverGrant)
        .where(CaregiverGrant.patient_user_id == user.id)
        .order_by(CaregiverGrant.revoked_at.is_not(None), CaregiverGrant.created_at.desc())
        .limit(50)
    ).all()
    received = db.scalars(
        select(CaregiverGrant)
        .join(User, User.id == CaregiverGrant.patient_user_id)
        .where(
            _addressed_to(user),
            CaregiverGrant.patient_user_id != user.id,
            CaregiverGrant.revoked_at.is_(None),
            User.is_active.is_(True),
        )
        .order_by(CaregiverGrant.created_at.desc())
        .limit(50)
    ).all()
    return GrantsOut(
        given=[_given(g) for g in given],
        received=[_received(db, g) for g in received if access.status(g) in ("waiting", "active")],
        consent=_text(CONSENT, language),
        guardian_consent=_text(DECLARATION, language) if settings.feature_dependents else None,
    )


@router.post("/grants", response_model=GrantGiven, status_code=201)
def give_access(
    body: GrantIn, request: Request, user: CurrentUser, db: DbDep, settings: SettingsDep
):
    enforce(request, "family-grant", str(user.id), 10, 3600)
    email = body.caregiver_email.strip().lower()
    if email == user.email.lower():
        raise AppError(422, "VALIDATION_ERROR", "Enter another person's email address.")
    at = now()
    open_grants = db.scalars(
        select(CaregiverGrant).where(
            CaregiverGrant.patient_user_id == user.id, CaregiverGrant.revoked_at.is_(None)
        )
    ).all()
    for g in open_grants:  # one that ran out makes room for a new one
        if access.status(g, at) == "expired":
            g.revoked_at, g.revoked_by = at, user.id
    still_open = [g for g in open_grants if g.revoked_at is None]
    if any(g.caregiver_email == email for g in still_open):
        raise AppError(
            409,
            "GRANT_EXISTS",
            "This person already has access or an open request. End that first to change it.",
        )
    if len(still_open) >= MAX_OPEN_GRANTS:
        raise AppError(409, "GRANT_LIMIT_REACHED", "End access you no longer need first.")
    db.flush()

    grant = CaregiverGrant(
        patient_user_id=user.id,
        caregiver_name=body.caregiver_name,
        caregiver_email=email,
        permissions=[p for p in PERMISSIONS if p in body.permissions],
        granted_by=user.id,
        expires_at=at + timedelta(days=body.expires_in_days) if body.expires_in_days else None,
    )
    db.add(grant)
    try:
        db.flush()
    except IntegrityError:  # the same request twice at the same moment
        db.rollback()
        raise AppError(409, "GRANT_EXISTS", "This person already has an open request.") from None
    scope = {"grant_id": str(grant.id), "permissions": grant.permissions}
    record_consent(db, user.id, CONSENT, True, text_hash=body.text_hash, scope=scope)
    # What was allowed, not to whom: the address stays out of the audit log.
    record(db, "family.grant_create", request, user.id, "caregiver_grant", grant.id,
           {"permissions": grant.permissions, "expires": body.expires_in_days})  # fmt: skip
    db.commit()
    try:
        request.app.state.email.send(
            email,
            "Someone wants to give you access on MediCare AI",
            f"{_name(db, user.id)} wants to let you see some of their health information in "
            "MediCare AI.\n\n"
            f"Sign in, or create an account with this email address, and open Family: "
            f"{settings.frontend_base_url}/family\n\n"
            "Nothing is shared until you accept. If you were not expecting this, ignore this "
            "email.",
        )
    except Exception:  # the request is waiting in the app either way
        logger.error("family_notification_failed", extra={"event": "family.grant_create"})
    return _given(grant)


@router.post("/grants/{grant_id}/accept", response_model=GrantReceived)
def accept_access(
    grant_id: uuid.UUID,
    request: Request,
    user: CurrentUser,
    db: DbDep,
    body: GuardianAcceptIn | None = None,
):
    grant = db.scalar(
        select(CaregiverGrant)
        .join(User, User.id == CaregiverGrant.patient_user_id)
        .where(
            CaregiverGrant.id == grant_id,
            CaregiverGrant.patient_user_id != user.id,
            _addressed_to(user),
            User.is_active.is_(True),
        )
        .with_for_update(of=CaregiverGrant)
    )
    if grant is None or access.status(grant) in ("ended", "expired"):
        raise _not_found()
    if grant.accepted_at is None:
        if access.dependent(db, grant.patient_user_id) is not None:
            if "manage_medications" not in access.allowed(db, grant):
                raise _not_found()  # of age meanwhile: only they can give access now
            if body is None:
                raise AppError(422, "VALIDATION_ERROR", "Confirm that you may look after them.")
            record_consent(db, user.id, DECLARATION, True, text_hash=body.text_hash,
                           scope={"relationship": body.relationship},
                           patient_profile_id=_profile_id(db, grant.patient_user_id))  # fmt: skip
        grant.caregiver_user_id, grant.accepted_at = user.id, now()
        record(db, "family.grant_accept", request, user.id, "caregiver_grant", grant.id)
        db.commit()
    return _received(db, grant)


@router.delete("/grants/{grant_id}", status_code=204)
def end_access(grant_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep):
    """Either side can end it, at once. For the caregiver this is also how to say no."""
    grant = db.scalar(
        select(CaregiverGrant)
        .where(
            CaregiverGrant.id == grant_id,
            or_(
                CaregiverGrant.patient_user_id == user.id,
                _addressed_to(user),
                CaregiverGrant.granted_by == user.id,  # a guardian who invited another
            ),
        )
        .with_for_update()
    )
    if grant is None:
        raise _not_found()
    if grant.revoked_at is not None:
        return
    child = access.dependent(db, grant.patient_user_id)
    invited = grant.caregiver_user_id is None and grant.caregiver_email == user.email.lower()
    mine = invited or user.id in (grant.patient_user_id, grant.caregiver_user_id)
    if not mine:
        # Whoever invited a guardian, as long as they look after the child themselves.
        if child is None:
            raise _not_found()
        access.require(db, grant.patient_user_id, user, "manage_medications")
    elif child is not None and grant.accepted_at is not None:
        db.refresh(child, with_for_update=True)  # not both of two at the same moment
        others = [g for g in access.guardians(db, child.user_id) if g.id != grant.id]
        if not others:
            raise AppError(
                409,
                "DEPENDENT_NEEDS_GUARDIAN",
                "This child has no login of their own. Close the profile instead.",
            )
    grant.revoked_at, grant.revoked_by = now(), user.id
    if user.id == grant.patient_user_id:  # only the patient's own answer goes in their ledger
        scope = {"grant_id": str(grant.id), "permissions": grant.permissions}
        record_consent(db, user.id, CONSENT, False, scope=scope)
    record(db, "family.grant_end", request, user.id, "caregiver_grant", grant.id,
           {"by": "patient" if user.id == grant.patient_user_id else "caregiver"})  # fmt: skip
    db.commit()


@router.get("/patients/{patient_id}/summary", response_model=CaregiverView)
def look(patient_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep):
    """Only the parts the patient ticked, as they are now. Read-only."""
    enforce(request, "family-view", str(user.id), 60, 60)
    grant = access.require(db, patient_id, user)
    allowed = access.allowed(db, grant)
    parts = [part for p in allowed for part in SEES[p]]
    appointments = None
    if "view_appointments" in allowed:
        rows = db.execute(
            select(Appointment, Doctor.display_name)
            .join(Doctor, Doctor.id == Appointment.doctor_id)
            .where(
                Appointment.patient_user_id == patient_id,
                Appointment.status.not_in(("cancelled", "rescheduled")),
            )
            .order_by(Appointment.preferred_date.desc(), Appointment.id)
            .limit(MAX_APPOINTMENTS)
        ).all()
        appointments = [  # the reason they wrote for the visit is not shown
            AppointmentLine(
                doctor_name=doctor,
                preferred_date=a.preferred_date,
                preferred_window=a.preferred_window,
                status=a.status,
            )
            for a, doctor in rows
        ]
    profile = db.scalar(select(PatientProfile).where(PatientProfile.user_id == patient_id))
    out = CaregiverView(
        patient_name=_name(db, patient_id),
        dependent=access.dependent(db, patient_id) is not None,
        timezone=profile.timezone if profile else "Asia/Kolkata",
        permissions=allowed,
        summary=build_summary(db, patient_id, parts, None, None),
        appointments=appointments,
    )
    for p in allowed:
        if p.startswith("manage_") or p == "emergency_access":  # opened, and logged, separately
            continue
        access.log(db, grant, user.id, p, "viewed")
    db.commit()
    return out


@router.get("/patients/{patient_id}/emergency", response_model=EmergencySummary)
def emergency(patient_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep):
    """What the patient chose for their emergency summary, as it is now. Nothing more: a part
    they switched off stays hidden, also from somebody who may see it elsewhere."""
    enforce(request, "family-view", str(user.id), 60, 60)
    grant = access.require(db, patient_id, user, "emergency_access")
    out, _ = build_emergency(db, patient_id)
    access.log(db, grant, user.id, "emergency_access", "viewed")
    db.commit()
    return out


# --------------------------------------------------------------- children without a login
def _birthday(born: date, age: int) -> date:
    try:
        return born.replace(year=born.year + age)
    except ValueError:  # born on 29 February
        return date(born.year + age, 3, 1)


@router.post(
    "/dependents",
    response_model=GrantReceived,
    status_code=201,
    dependencies=[Depends(require_feature("dependents"))],
)
def add_dependent(
    body: DependentIn, request: Request, user: CurrentUser, db: DbDep, settings: SettingsDep
):
    """A profile for a child, with this person as guardian. Nobody checks the declaration."""
    enforce(request, "family-dependent", str(user.id), 10, 3600)
    timezone = medicines.profile_timezone(db, user.id)
    today = access.today_for(db, user.id)
    adult_on = _birthday(body.date_of_birth, settings.dependent_adult_age)
    if body.date_of_birth > today:
        raise AppError(422, "VALIDATION_ERROR", "The date of birth cannot be in the future.")
    if adult_on <= today:
        raise AppError(
            422,
            "VALIDATION_ERROR",
            "This is for children only. An adult needs an account of their own and can give you "
            "access from there.",
        )
    db.scalar(select(User.id).where(User.id == user.id).with_for_update())  # one at a time
    count = db.scalar(
        select(func.count())
        .select_from(CaregiverGrant)
        .join(DependentProfile, DependentProfile.user_id == CaregiverGrant.patient_user_id)
        .where(
            CaregiverGrant.caregiver_user_id == user.id,
            CaregiverGrant.revoked_at.is_(None),
            DependentProfile.claimed_at.is_(None),
        )
    )
    if (count or 0) >= MAX_DEPENDENTS:
        raise AppError(409, "LIMIT_REACHED", f"Up to {MAX_DEPENDENTS} children per account.")

    child = User(email=None, role="patient", is_synthetic=user.is_synthetic)
    db.add(child)
    db.flush()
    profile = PatientProfile(
        user_id=child.id,
        display_name=body.display_name,
        date_of_birth=body.date_of_birth,
        timezone=timezone,
    )
    db.add(profile)
    db.add(
        DependentProfile(
            user_id=child.id,
            created_by=user.id,
            relationship=body.relationship,
            date_of_birth=body.date_of_birth,
            adult_on=adult_on,
        )
    )
    grant = CaregiverGrant(
        patient_user_id=child.id,
        caregiver_name=_name(db, user.id),
        caregiver_email=user.email.lower(),
        caregiver_user_id=user.id,
        permissions=list(GUARDIAN_PERMISSIONS),
        granted_by=user.id,
        accepted_at=now(),
    )
    db.add(grant)
    db.flush()
    record_consent(db, user.id, DECLARATION, True, text_hash=body.text_hash,
                   scope={"relationship": body.relationship},
                   patient_profile_id=profile.id)  # fmt: skip
    record(db, "family.dependent_create", request, user.id, "user", child.id)
    db.commit()
    return _received(db, grant)


@router.delete(
    "/dependents/{patient_id}",
    status_code=204,
    dependencies=[Depends(require_feature("dependents"))],
)
def close_dependent(patient_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep):
    """For one added by mistake. Hidden, not erased. Not possible once the child is an adult:
    from then on the profile is waiting for them."""
    profile = access.dependent(db, patient_id)
    if profile is None:
        raise _not_found()
    access.require(db, patient_id, user, "manage_medications")
    db.refresh(profile, with_for_update=True)
    if any(g.caregiver_user_id != user.id for g in access.guardians(db, patient_id)):
        raise AppError(
            409,
            "OTHER_GUARDIAN",
            "Somebody else looks after them too. You can leave instead.",
        )
    profile.handover_email = None  # free for another profile
    child = db.get(User, patient_id)
    child.is_active = False
    at = now()
    for g in db.scalars(
        select(CaregiverGrant).where(
            CaregiverGrant.patient_user_id == patient_id, CaregiverGrant.revoked_at.is_(None)
        )
    ):
        g.revoked_at, g.revoked_by = at, user.id
    record_consent(db, user.id, DECLARATION, False, patient_profile_id=_profile_id(db, patient_id))
    record(db, "family.dependent_close", request, user.id, "user", patient_id)
    db.commit()


# ------------------------------------------------------------------ medicines of the patient
_LABEL = {
    "display_name": "name",
    "strength_text": "strength",
    "dose_text": "dose",
    "instructions": "directions",
    "status": "status",
}


def _tell_patient(
    db: Session, grant: CaregiverGrant, med: Medication, text_: str, what: str = "medicines"
) -> None:
    """In the app only: what changed, from what to what, so the patient can undo it."""
    title = f"{grant.caregiver_name} changed your {what}"
    readers = [grant.patient_user_id]
    child = access.reminded_for(db, readers).get(grant.patient_user_id)
    if child is not None:  # nobody reads the child's own list: the other guardians are told
        readers = [g for g in child[0] if g != grant.caregiver_user_id]
        title = f"{grant.caregiver_name} changed the {what} of {child[1]}"
        text_ = text_.replace("under Medicines", "under Family")
    at = now()
    for reader in readers:
        db.add(
            Notification(
                patient_user_id=reader,
                kind="family_change",
                dedupe_key=f"family:{uuid.uuid4()}",
                title=title,
                body=text_,
                due_at=at,
                delivered_at=at,
                medication_id=med.id,
            )
        )


@router.get("/patients/{patient_id}/medications", response_model=list[FamilyMedicineOut])
def list_medicines(patient_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep):
    """For changing them. Stopped ones too, so that a stop can be undone."""
    enforce(request, "family-view", str(user.id), 60, 60)
    grant = access.require(db, patient_id, user, "manage_medications")
    rows = db.scalars(
        select(Medication)
        .where(Medication.patient_user_id == patient_id, Medication.status != "entered_in_error")
        .order_by(func.lower(Medication.display_name), Medication.created_at)
    ).all()
    out = [FamilyMedicineOut.model_validate(r) for r in rows]
    access.log(db, grant, user.id, "view_medications", "viewed")
    db.commit()
    return out


@router.post(
    "/patients/{patient_id}/medications", response_model=FamilyMedicineOut, status_code=201
)
def add_medicine(
    patient_id: uuid.UUID, body: FamilyMedicineIn, request: Request, user: CurrentUser, db: DbDep
):
    enforce(request, "family-change", str(user.id), 30, 600)
    grant = access.require(db, patient_id, user, "manage_medications")
    if medicines.count_for(db, Medication, patient_id) >= MAX_MEDICATIONS:
        raise AppError(409, "LIMIT_REACHED", f"You can track up to {MAX_MEDICATIONS} medications.")
    med = Medication(patient_user_id=patient_id, **body.model_dump())
    db.add(med)
    db.flush()
    name = " ".join(filter(None, (med.display_name, med.strength_text)))
    _tell_patient(db, grant, med, f"Added {name}. If this is wrong, stop it under Medicines.")
    access.log(db, grant, user.id, "manage_medications", "changed", med.id)
    record(db, "family.medication_create", request, user.id, "medication", med.id)
    db.commit()
    return med


@router.patch(
    "/patients/{patient_id}/medications/{medication_id}", response_model=FamilyMedicineOut
)
def change_medicine(
    patient_id: uuid.UUID,
    medication_id: uuid.UUID,
    body: FamilyMedicinePatch,
    request: Request,
    user: CurrentUser,
    db: DbDep,
):
    enforce(request, "family-change", str(user.id), 30, 600)
    grant = access.require(db, patient_id, user, "manage_medications")
    med = db.scalar(
        select(Medication)
        .where(
            Medication.id == medication_id,
            Medication.patient_user_id == patient_id,
            Medication.status != "entered_in_error",
        )
        .with_for_update()
    )
    if med is None:
        raise _not_found()
    data = {k: v for k, v in body.model_dump(exclude_unset=True).items() if v != getattr(med, k)}
    if not data:
        return med
    old_name = med.display_name
    before = {k: getattr(med, k) for k in data}
    apply_medication_changes(db, med, data)
    lines = [f"{_LABEL[k]} from “{before[k] or 'empty'}” to “{data[k] or 'empty'}”" for k in data]
    _tell_patient(db, grant, med, f"{old_name}: {'; '.join(lines)}.")
    access.log(db, grant, user.id, "manage_medications", "changed", med.id)
    record(db, "family.medication_update", request, user.id, "medication", med.id,
           {"fields": sorted(data)})  # fmt: skip
    db.commit()
    return med


# --------------------------------------------------------------- reminder times of the patient
_DAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")


def _plan(s: MedicationSchedule) -> str:
    """In words, for the notice to the patient."""
    if not s.is_active:
        return "off"
    how = "every day"
    if s.every_n_days > 1:
        how = f"every {s.every_n_days} days"
    elif s.days_of_week is not None and len(s.days_of_week) < 7:
        how = "on " + ", ".join(_DAYS[d] for d in s.days_of_week)
    end = f" until {s.end_date:%d %b %Y}" if s.end_date else ""
    return f"{', '.join(s.times)} {how} from {s.start_date:%d %b %Y}{end}"


def _reminder_medicine(db: Session, patient_id: uuid.UUID, medication_id: uuid.UUID) -> Medication:
    """Locked, so that two changes at the same moment follow each other."""
    med = db.scalar(
        select(Medication)
        .where(
            Medication.id == medication_id,
            Medication.patient_user_id == patient_id,
            Medication.status.in_(("active", "paused")),
        )
        .with_for_update()
    )
    if med is None:
        raise _not_found()
    return med


@router.get("/patients/{patient_id}/reminders", response_model=FamilyReminders)
def list_reminders(patient_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep):
    """When the patient is reminded of what. Not whether a dose was taken."""
    enforce(request, "family-view", str(user.id), 60, 60)
    grant = access.require(db, patient_id, user, "manage_reminders")
    meds = db.scalars(
        select(Medication)
        .where(
            Medication.patient_user_id == patient_id, Medication.status.in_(("active", "paused"))
        )
        .order_by(func.lower(Medication.display_name), Medication.created_at)
    ).all()
    rows = db.scalars(
        select(MedicationSchedule)
        .where(
            MedicationSchedule.patient_user_id == patient_id,
            MedicationSchedule.medication_id.in_([m.id for m in meds]),
        )
        .order_by(MedicationSchedule.created_at, MedicationSchedule.id)
    ).all()
    out = FamilyReminders(
        timezone=medicines.profile_timezone(db, patient_id),
        medicines=[
            MedicineReminders(
                medication_id=m.id,
                display_name=m.display_name,
                strength_text=m.strength_text,
                status=m.status,
                as_needed=m.as_needed,
                schedules=[ScheduleOut.model_validate(s) for s in rows if s.medication_id == m.id],
            )
            for m in meds
        ],
    )
    access.log(db, grant, user.id, "manage_reminders", "viewed")
    db.commit()
    return out


@router.post(
    "/patients/{patient_id}/medications/{medication_id}/reminders",
    response_model=ScheduleOut,
    status_code=201,
)
def add_reminder(
    patient_id: uuid.UUID,
    medication_id: uuid.UUID,
    body: FamilyScheduleIn,
    request: Request,
    user: CurrentUser,
    db: DbDep,
):
    enforce(request, "family-change", str(user.id), 30, 600)
    grant = access.require(db, patient_id, user, "manage_reminders")
    med = _reminder_medicine(db, patient_id, medication_id)
    row = add_schedule(db, med, body.model_dump())
    _tell_patient(db, grant, med, f"{med.display_name}: added {_plan(row)}.", "reminders")
    access.log(db, grant, user.id, "manage_reminders", "changed", med.id)
    record(db, "family.reminder_create", request, user.id, "medication_schedule", row.id)
    db.commit()
    return row


@router.patch("/patients/{patient_id}/reminders/{schedule_id}", response_model=ScheduleOut)
def change_reminder(
    patient_id: uuid.UUID,
    schedule_id: uuid.UUID,
    body: FamilySchedulePatch,
    request: Request,
    user: CurrentUser,
    db: DbDep,
):
    """Change or turn off. Nothing is deleted, so the patient can turn it on again."""
    enforce(request, "family-change", str(user.id), 30, 600)
    grant = access.require(db, patient_id, user, "manage_reminders")
    row = db.scalar(
        select(MedicationSchedule).where(
            MedicationSchedule.id == schedule_id,
            MedicationSchedule.patient_user_id == patient_id,
        )
    )
    if row is None:
        raise _not_found()
    med = _reminder_medicine(db, patient_id, row.medication_id)
    db.refresh(row)  # as it is now that nobody else can change it
    sent = body.model_dump(exclude_unset=True, exclude={"timezone"})
    data = {k: v for k, v in sent.items() if v != getattr(row, k)}
    if not data:
        return row
    before = _plan(row)
    apply_schedule_changes(db, row, data)
    text_ = f"{med.display_name}: from “{before}” to “{_plan(row)}”."
    _tell_patient(db, grant, med, text_, "reminders")
    access.log(db, grant, user.id, "manage_reminders", "changed", med.id)
    record(db, "family.reminder_update", request, user.id, "medication_schedule", row.id,
           {"fields": sorted(data)})  # fmt: skip
    db.commit()
    return row


@router.get("/access-logs", response_model=Page[FamilyAccessOut])
def who_looked(user: CurrentUser, db: DbDep, page: PageDep):
    """For the patient: every time somebody looked, or was stopped."""
    mine = CaregiverAccessLog.patient_user_id == user.id
    rows = db.execute(
        select(CaregiverAccessLog, CaregiverGrant.caregiver_name, Medication.display_name)
        .join(CaregiverGrant, CaregiverGrant.id == CaregiverAccessLog.grant_id)
        .outerjoin(Medication, Medication.id == CaregiverAccessLog.resource_id)
        .where(mine)
        .order_by(CaregiverAccessLog.created_at.desc(), CaregiverAccessLog.id)
        .limit(page.limit)
        .offset(page.offset)
    ).all()
    return {
        "items": [
            FamilyAccessOut(
                id=r.id,
                caregiver_name=name,
                resource_type=r.resource_type,
                action=r.action,
                medicine=medicine,
                created_at=r.created_at,
            )
            for r, name, medicine in rows
        ],
        "total": db.scalar(select(func.count()).select_from(CaregiverAccessLog).where(mine)) or 0,
        "limit": page.limit,
        "offset": page.offset,
    }

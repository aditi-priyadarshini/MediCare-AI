"""What a guardian may do for a child beyond medicines and their times: doses, conditions,
allergies and emergency contacts. Only for a dependent and only until they are an adult; a
caregiver of an adult never gets here, whatever they were allowed."""

import uuid
from datetime import datetime
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.api.deps import CurrentUser, DbDep
from app.audit.service import record
from app.core.errors import AppError
from app.core.features import require_feature
from app.core.pagination import Page, PageDep
from app.core.ratelimit import enforce
from app.family import access
from app.family.models import CaregiverGrant
from app.identity.models import User
from app.medications import router as meds
from app.medications import service as medicines
from app.medications.schemas import DoseOut
from app.patients import router as own
from app.patients.models import EmergencyContact, PatientAllergy, PatientCondition
from app.patients.schemas import (
    AllergyIn,
    AllergyOut,
    AllergyPatch,
    ConditionIn,
    ConditionOut,
    ConditionPatch,
    ContactIn,
    ContactOut,
    ContactPatch,
)

router = APIRouter(
    prefix="/family/patients/{patient_id}",
    tags=["family"],
    dependencies=[Depends(require_feature("family")), Depends(require_feature("dependents"))],
)


def _guardian(db: Session, patient_id: uuid.UUID, user: User) -> CaregiverGrant:
    # Every guardian of a child has this one, and nobody has it once the child is an adult.
    grant = access.require(db, patient_id, user, "manage_medications")
    if access.dependent(db, patient_id) is None:
        access.log(db, grant, user.id, "view_profile", "blocked")
        db.commit()
        raise AppError(
            403, "GRANT_PERMISSION_MISSING", "Only the person themselves can change this."
        )
    return grant


def _list(db: Session, request: Request, user: User, patient_id, model, params, *filters, order):
    enforce(request, "family-view", str(user.id), 60, 60)
    grant = _guardian(db, patient_id, user)
    out = own._page(db, model, patient_id, params, *filters, order=order)
    access.log(db, grant, user.id, "view_profile", "viewed")
    db.commit()
    return out


def _change(db: Session, request: Request, user: User, patient_id, change, *args):
    enforce(request, "family-change", str(user.id), 30, 600)
    grant = _guardian(db, patient_id, user)
    row = change(db, request, patient_id, user.id, *args)
    access.log(db, grant, user.id, "view_profile", "changed")
    db.commit()
    return row


@router.get("/conditions", response_model=Page[ConditionOut])
def list_conditions(
    patient_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep, params: PageDep
):
    return _list(
        db, request, user, patient_id, PatientCondition, params,
        PatientCondition.status != "entered_in_error", order=PatientCondition.created_at.desc(),
    )  # fmt: skip


@router.post("/conditions", response_model=ConditionOut, status_code=201)
def add_condition(
    patient_id: uuid.UUID, body: ConditionIn, request: Request, user: CurrentUser, db: DbDep
):
    return _change(db, request, user, patient_id, own.add_condition, body)


@router.patch("/conditions/{condition_id}", response_model=ConditionOut)
def change_condition(
    patient_id: uuid.UUID,
    condition_id: uuid.UUID,
    body: ConditionPatch,
    request: Request,
    user: CurrentUser,
    db: DbDep,
):
    return _change(db, request, user, patient_id, own.change_condition, condition_id, body)


@router.get("/allergies", response_model=Page[AllergyOut])
def list_allergies(
    patient_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep, params: PageDep
):
    return _list(
        db, request, user, patient_id, PatientAllergy, params,
        PatientAllergy.status == "active", order=PatientAllergy.created_at.desc(),
    )  # fmt: skip


@router.post("/allergies", response_model=AllergyOut, status_code=201)
def add_allergy(
    patient_id: uuid.UUID, body: AllergyIn, request: Request, user: CurrentUser, db: DbDep
):
    return _change(db, request, user, patient_id, own.add_allergy, body)


@router.patch("/allergies/{allergy_id}", response_model=AllergyOut)
def change_allergy(
    patient_id: uuid.UUID,
    allergy_id: uuid.UUID,
    body: AllergyPatch,
    request: Request,
    user: CurrentUser,
    db: DbDep,
):
    return _change(db, request, user, patient_id, own.change_allergy, allergy_id, body)


@router.get("/emergency/contacts", response_model=Page[ContactOut])
def list_contacts(
    patient_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep, params: PageDep
):
    return _list(
        db, request, user, patient_id, EmergencyContact, params, order=EmergencyContact.created_at
    )


@router.post("/emergency/contacts", response_model=ContactOut, status_code=201)
def add_contact(
    patient_id: uuid.UUID, body: ContactIn, request: Request, user: CurrentUser, db: DbDep
):
    return _change(db, request, user, patient_id, own.add_contact, body)


@router.patch("/emergency/contacts/{contact_id}", response_model=ContactOut)
def change_contact(
    patient_id: uuid.UUID,
    contact_id: uuid.UUID,
    body: ContactPatch,
    request: Request,
    user: CurrentUser,
    db: DbDep,
):
    return _change(db, request, user, patient_id, own.change_contact, contact_id, body)


@router.delete("/emergency/contacts/{contact_id}", status_code=204)
def remove_contact(
    patient_id: uuid.UUID, contact_id: uuid.UUID, request: Request, user: CurrentUser, db: DbDep
):
    _change(db, request, user, patient_id, own.remove_contact, contact_id)


# ------------------------------------------------------------------------------------ doses
@router.get("/doses", response_model=Page[DoseOut])
def list_doses(
    patient_id: uuid.UUID,
    request: Request,
    user: CurrentUser,
    db: DbDep,
    params: PageDep,
    date_from: Annotated[datetime | None, Query(alias="from")] = None,
    date_to: Annotated[datetime | None, Query(alias="to")] = None,
):
    enforce(request, "family-view", str(user.id), 60, 60)
    grant = _guardian(db, patient_id, user)
    out = meds.list_doses(db.get(User, patient_id), db, params, date_from, date_to, None, None)
    access.log(db, grant, user.id, "view_medications", "viewed")
    db.commit()
    return out


@router.post("/doses/{dose_id}/{action}", response_model=DoseOut)
def record_dose(
    patient_id: uuid.UUID,
    dose_id: uuid.UUID,
    action: Literal["take", "skip", "reset"],
    request: Request,
    user: CurrentUser,
    db: DbDep,
):
    """The guardian says what happened, now. As for one's own doses, nothing else ever does."""
    enforce(request, "family-change", str(user.id), 30, 600)
    grant = _guardian(db, patient_id, user)
    dose, name, dose_text = meds._one_dose(db, dose_id, db.get(User, patient_id))
    now = medicines.utcnow()
    if action == "take":
        medicines.mark_taken(db, dose, None, None, now)
    elif action == "skip":
        medicines.mark_skipped(db, dose, None, now)
    else:
        medicines.mark_pending(db, dose)
    record(db, f"family.dose_{action}", request, user.id, "dose_log", dose.id)
    access.log(db, grant, user.id, "manage_medications", "changed", dose.medication_id)
    db.commit()
    return meds._dose_out(dose, name, dose_text, now)

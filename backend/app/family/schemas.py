import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, StringConstraints

from app.patients.schemas import ConsentTextOut
from app.sharing.schemas import SharedSummary

Permission = Literal["view_profile", "view_medications", "view_records", "view_appointments"]
GrantStatus = Literal["waiting", "active", "expired", "ended"]


class GrantIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    caregiver_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
    ]
    caregiver_email: EmailStr
    permissions: Annotated[list[Permission], Field(min_length=1, max_length=4)]
    expires_in_days: Annotated[int, Field(ge=1, le=730)] | None = None  # None: until stopped
    text_hash: Annotated[str, Field(min_length=64, max_length=64)]  # the consent text shown


class GrantGiven(BaseModel):
    """What the patient sees. `waiting` never says whether that address has an account."""

    id: uuid.UUID
    caregiver_name: str
    caregiver_email: str
    permissions: list[Permission]
    status: GrantStatus
    expires_at: datetime | None
    accepted_at: datetime | None
    created_at: datetime


class GrantReceived(BaseModel):
    id: uuid.UUID
    patient_id: uuid.UUID | None  # only once accepted
    patient_name: str
    permissions: list[Permission]
    status: GrantStatus
    expires_at: datetime | None


class GrantsOut(BaseModel):
    given: list[GrantGiven]
    received: list[GrantReceived]
    consent: ConsentTextOut


class AppointmentLine(BaseModel):
    doctor_name: str
    preferred_date: date
    preferred_window: str
    status: str


class CaregiverView(BaseModel):
    patient_name: str
    timezone: str
    permissions: list[Permission]
    summary: SharedSummary
    appointments: list[AppointmentLine] | None  # None: not allowed, not "none"


class FamilyAccessOut(BaseModel):
    id: uuid.UUID
    caregiver_name: str
    resource_type: str
    action: Literal["viewed", "blocked"]
    created_at: datetime

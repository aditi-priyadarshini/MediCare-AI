import uuid
from datetime import date, datetime
from typing import Annotated, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from app.medications.schemas import ScheduleIn, ScheduleOut, SchedulePatch, _clean, _squash
from app.patients.schemas import ConsentTextOut
from app.sharing.schemas import SharedSummary

Permission = Literal[
    "view_profile",
    "view_medications",
    "manage_medications",
    "manage_reminders",
    "view_records",
    "view_appointments",
    "emergency_access",
]
GrantStatus = Literal["waiting", "active", "expired", "ended"]


class GrantIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    caregiver_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
    ]
    caregiver_email: EmailStr
    permissions: Annotated[list[Permission], Field(min_length=1, max_length=7)]
    expires_in_days: Annotated[int, Field(ge=1, le=730)] | None = None  # None: until stopped
    text_hash: Annotated[str, Field(min_length=64, max_length=64)]  # the consent text shown

    @model_validator(mode="after")
    def _see_before_change(self):
        if "manage_medications" in self.permissions and "view_medications" not in self.permissions:
            raise ValueError("Someone who changes medicines must also be able to see them.")
        if "manage_reminders" in self.permissions and "view_medications" not in self.permissions:
            raise ValueError("Someone who changes reminder times must also see the medicines.")
        return self


class DependentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
    ]
    date_of_birth: date
    relationship: Literal["parent", "grandparent", "sibling", "legal_guardian", "other"]
    text_hash: Annotated[str, Field(min_length=64, max_length=64)]  # the declaration shown


class HandoverEmailIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


class HandoverClaimIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr
    code: Annotated[str, Field(pattern=r"^\d{6}$")]
    password: Annotated[str, Field(min_length=1, max_length=256)]


Relationship = Literal["parent", "grandparent", "sibling", "legal_guardian", "other"]


class GuardianIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]
    email: EmailStr


class GuardianAcceptIn(BaseModel):
    """Only for a child: everyone who looks after one makes the declaration themselves."""

    model_config = ConfigDict(extra="forbid")

    relationship: Relationship
    text_hash: Annotated[str, Field(min_length=64, max_length=64)]


class GuardianOut(BaseModel):
    """`can_end`: the person asking invited them, or it is themselves and somebody else stays."""

    id: uuid.UUID
    name: str
    email: str
    status: GrantStatus
    you: bool
    can_end: bool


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
    """`dependent`: a child this person looks after, until `adult_on`."""

    id: uuid.UUID
    patient_id: uuid.UUID | None  # only once accepted
    patient_name: str
    permissions: list[Permission]
    status: GrantStatus
    expires_at: datetime | None
    dependent: bool = False
    adult_on: date | None = None
    handover_email: str | None = None  # where the code for taking over goes
    invited_by: str | None = None  # who asks this person to look after the child


class GrantsOut(BaseModel):
    given: list[GrantGiven]
    received: list[GrantReceived]
    consent: ConsentTextOut
    guardian_consent: ConsentTextOut | None = None  # only while dependents can be added


class AppointmentLine(BaseModel):
    doctor_name: str
    preferred_date: date
    preferred_window: str
    status: str


class CaregiverView(BaseModel):
    patient_name: str
    dependent: bool = False
    timezone: str
    permissions: list[Permission]
    summary: SharedSummary
    appointments: list[AppointmentLine] | None  # None: not allowed, not "none"


class FamilyAccessOut(BaseModel):
    id: uuid.UUID
    caregiver_name: str
    resource_type: str
    action: Literal["viewed", "blocked", "changed"]
    medicine: str | None  # which one, for "changed"
    created_at: datetime


# What a caregiver may touch, with the limits and clean-up of the patient's own form. Not:
# prescriptions, dates, stock, reminders, doses, or the private reason.
class _MedicineText(BaseModel):
    model_config = ConfigDict(extra="forbid")

    strength_text: str | None = Field(default=None, max_length=64)
    dose_text: str | None = Field(default=None, max_length=120)
    instructions: str | None = Field(default=None, max_length=1000)

    _tidy = field_validator("strength_text", "dose_text", "instructions")(_clean)


def _name(v: str) -> str:
    v = _squash(v)
    if not v:
        raise ValueError("Medication name is required.")
    return v


MedicineName = Annotated[str, Field(min_length=1, max_length=120), AfterValidator(_name)]


class FamilyMedicineIn(_MedicineText):
    display_name: MedicineName


class FamilyMedicinePatch(_MedicineText):
    """Only the fields that are sent change. A name or status cannot be emptied."""

    display_name: MedicineName = ""
    status: Literal["active", "paused", "stopped"] = "active"


class FamilyMedicineOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    display_name: str
    strength_text: str | None
    dose_text: str | None
    instructions: str | None
    status: Literal["active", "paused", "stopped"]


# Reminder times. The time zone always stays the patient's, so a caregiver cannot send one.
class FamilyScheduleIn(ScheduleIn):
    timezone: None = None


class FamilySchedulePatch(SchedulePatch):
    timezone: None = None


class MedicineReminders(BaseModel):
    medication_id: uuid.UUID
    display_name: str
    strength_text: str | None
    status: Literal["active", "paused"]
    as_needed: bool
    schedules: list[ScheduleOut]


class FamilyReminders(BaseModel):
    timezone: str
    medicines: list[MedicineReminders]

import uuid
from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.medications.schemas import MedicationIn
from app.records.schemas import LabBulkItem, RecordIn, RecordType

JobStatus = Literal["pending", "running", "ready", "failed", "confirmed"]


class ProcessIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    record_id: uuid.UUID


class JobOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    record_id: uuid.UUID
    status: JobStatus
    error_code: str | None
    created_at: datetime
    completed_at: datetime | None


class DraftRecord(BaseModel):
    record_type: RecordType | None
    title: str | None
    record_date: date | None
    date_ambiguous: bool
    provider_name: str | None


class DraftLab(BaseModel):
    test_name: str
    result: str
    unit: str | None
    ref_low: float | None
    ref_high: float | None
    confidence: Literal["high", "medium", "low"]
    source_line: str


class DraftMedicine(BaseModel):
    display_name: str
    strength_text: str | None
    form: str | None
    instructions: str | None
    confidence: Literal["high", "medium", "low"]
    source_line: str
    # A current medicine of the person has this name already.
    already_listed: bool = False
    # Its strength(s) in that list, and whether the page says something else. None: one of the
    # two does not say a strength, so they cannot be compared.
    listed_strengths: list[str] = []
    strength_differs: bool | None = None


class DraftOut(BaseModel):
    record: DraftRecord
    diagnosis: str | None
    labs: list[DraftLab]
    medicines: list[DraftMedicine]
    # Current medicines a prescription does not mention. Not a sign that they should stop.
    not_on_document: list[str] = []
    name_fits: bool | None
    method: str | None
    pages_read: int
    pages_total: int


class ReviewRecord(RecordIn):
    """The record's own fields after the check. Everything stays editable later."""


class ReviewMedicine(BaseModel):
    """The plain facts from a prescription. No schedule: reminders are set up by the person."""

    model_config = ConfigDict(extra="forbid")
    display_name: str = Field(min_length=1, max_length=120)
    strength_text: str | None = Field(default=None, max_length=64)
    form: str | None = Field(default=None, max_length=32)
    instructions: str | None = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def _same_rules_as_typing_it_in(self):
        clean = MedicationIn(**self.model_dump())
        self.display_name, self.strength_text = clean.display_name, clean.strength_text
        self.form, self.instructions = clean.form, clean.instructions
        return self


class ReviewIn(BaseModel):
    """Only what the person wants to keep. Rows they left out are simply not in the lists."""

    model_config = ConfigDict(extra="forbid")
    job_id: uuid.UUID
    record: ReviewRecord
    labs: list[LabBulkItem] = Field(default_factory=list, max_length=60)
    medicines: list[ReviewMedicine] = Field(default_factory=list, max_length=30)

    @field_validator("medicines")
    @classmethod
    def _no_twins(cls, v: list[ReviewMedicine]):
        keys = [(m.display_name.casefold(), (m.strength_text or "").casefold()) for m in v]
        if len(keys) != len(set(keys)):
            raise ValueError("The same medicine is listed twice.")
        return v


class ExtractionOut(BaseModel):
    job: JobOut
    draft: DraftOut | None  # exactly what was read; null until it is ready
    review: ReviewIn | None  # saved corrections, if any


class ConfirmIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    job_id: uuid.UUID


class ConfirmOut(BaseModel):
    record_id: uuid.UUID
    labs_created: int
    medicines_created: int

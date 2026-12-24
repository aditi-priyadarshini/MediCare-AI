import uuid
from datetime import datetime
from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field


class DeviceIn(BaseModel):
    model_config = ConfigDict(extra="forbid")
    platform: Literal["android", "ios"]
    push_token: str = Field(min_length=16, max_length=4096)
    voip_token: str | None = Field(default=None, min_length=16, max_length=4096)
    app_version: str | None = Field(default=None, max_length=32)
    # This app shows notifications and cannot ring.
    notifications: bool = False
    # It has set its own alarms for the doses known now, up to this moment.
    reminders_until: AwareDatetime | None = None


class DeviceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: uuid.UUID
    platform: str
    app_version: str | None
    last_seen_at: datetime
    can_ring: bool


class CallOut(BaseModel):
    """What the app may know about a call before the patient answers: nothing about the
    medicine. Details come from `accept`."""

    id: uuid.UUID
    status: str
    attempt: int
    ring_expires_at: datetime
    answered_at: datetime | None
    ended_at: datetime | None
    end_reason: str | None
    media_connected_at: datetime | None
    created_at: datetime


class DoseBrief(BaseModel):
    dose_id: uuid.UUID
    medication_name: str
    dose_text: str | None
    scheduled_at: datetime | None
    status: str
    spoken_text: str


class AcceptOut(BaseModel):
    call: CallOut
    dose: DoseBrief
    ticket: str
    ws_path: str
    ice_servers: list[dict]
    ticket_ttl_seconds: int


class IceOut(BaseModel):
    ice_servers: list[dict]


class DevTestIn(BaseModel):
    """Development-only request to make a phone ring without waiting for a real dose.

    mode "direct": only create the call; the app opens it straight away (tests WebRTC and the
                   spoken reminder, no Firebase needed).
    mode "push":   create the call and send the real push after `delay_seconds`, so you can lock
                   the phone or close the app first (tests FCM + the ringing screen)."""

    model_config = ConfigDict(extra="forbid")
    mode: Literal["direct", "push"] = "direct"
    delay_seconds: int = Field(default=0, ge=0, le=60)

"""Reminders about appointments, for the notification worker (app/medications/worker.py).

One the morning before an appointment that is still open, one on the day a patient chose in a
note. The first says what is known about the booking, so that nobody travels on a request the
clinic never saw. The words of a note are not repeated.
"""

import uuid
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.discovery.models import OPEN_STATUSES, Appointment, AppointmentNote, Doctor
from app.patients.models import PatientProfile

MORNING = time(9, 0)
DEFAULT_TIMEZONE = "Asia/Kolkata"
KNOWN = {
    "request_only": "It was only saved in this app and NOT sent to the clinic. "
    "Call them if you have not booked.",
    "sent": "The clinic has NOT confirmed it yet. Call them before you travel.",
    "confirmed": "The clinic has confirmed the request.",
}


def _morning(day: date, tz: str | None) -> datetime:
    return datetime.combine(day, MORNING, ZoneInfo(tz or DEFAULT_TIMEZONE))


def appointment_reminders(db: Session, now: datetime) -> list[dict]:
    """Rows for `notifications`. Safe to repeat: `dedupe_key` names the appointment or note."""
    today, out = now.date(), []

    def add(key: str, patient_id: uuid.UUID, title: str, body: str, due: datetime) -> None:
        out.append(
            {
                "id": uuid.uuid4(),
                "patient_user_id": patient_id,
                "kind": "appointment",
                "dedupe_key": key,
                "title": title,
                "body": body,
                "due_at": due,
            }
        )

    # The dates are the patient's own; a day more on each side covers every time zone.
    for appt, doctor, tz in db.execute(
        select(Appointment, Doctor.display_name, PatientProfile.timezone)
        .join(Doctor, Doctor.id == Appointment.doctor_id)
        .outerjoin(PatientProfile, PatientProfile.user_id == Appointment.patient_user_id)
        .where(
            Appointment.status.in_(OPEN_STATUSES),
            Appointment.preferred_date.between(
                today - timedelta(days=1), today + timedelta(days=2)
            ),
        )
    ):
        due = _morning(appt.preferred_date - timedelta(days=1), tz)
        # Not for a request made after that morning, and not once the day has begun.
        if appt.created_at < due <= now < _morning(appt.preferred_date, tz):
            add(
                f"appointment:{appt.id}",
                appt.patient_user_id,
                f"Tomorrow: {doctor}",
                f"You asked for an appointment on {appt.preferred_date:%d %b %Y}. "
                f"{KNOWN[appt.status]}",
                due,
            )

    for note, doctor, tz in db.execute(
        select(AppointmentNote, Doctor.display_name, PatientProfile.timezone)
        .join(Appointment, Appointment.id == AppointmentNote.appointment_id)
        .join(Doctor, Doctor.id == Appointment.doctor_id)
        .outerjoin(PatientProfile, PatientProfile.user_id == AppointmentNote.patient_user_id)
        .where(
            AppointmentNote.remind_on.between(today - timedelta(days=7), today + timedelta(days=1))
        )
    ):
        due = _morning(note.remind_on, tz)
        if due <= now:  # up to a week late, for example after the worker was down
            # A note written later that same day is due from then on.
            add(
                f"appointment-note:{note.id}",
                note.patient_user_id,
                f"Reminder: {doctor}",
                "You asked to be reminded today. Your note is under Find care, Appointments.",
                max(due, note.created_at),
            )
    return out

"""What goes into a data export (spec 05 §15.6): JSON, FHIR, a readable page and the timeline.

Every table that points at a person is listed in TABLES or in LEFT_OUT with a reason. A test
fails when a new table is in neither, so new data cannot be forgotten here.
"""

import csv
import html
import io
import uuid
from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Base
from app.patients.consent_texts import find_text
from app.sharing.service import build_summary
from app.timeline.service import Filters, list_events

SCHEMA_VERSION = "1.0"

# Table -> how its rows lead to the person: a column, or (column, parent table).
TABLES: dict[str, str | tuple[str, str]] = {
    "users": "id",
    "patient_profiles": "user_id",
    "patient_conditions": "patient_user_id",
    "patient_allergies": "patient_user_id",
    "emergency_contacts": "patient_user_id",
    "emergency_settings": "patient_user_id",
    "emergency_simulations": "patient_user_id",
    "health_records": "patient_user_id",
    "lab_results": "patient_user_id",
    "vital_readings": "patient_user_id",
    "document_processing_jobs": "patient_user_id",
    "document_extraction_reviews": ("job_id", "document_processing_jobs"),
    "prescriptions": "patient_user_id",
    "medications": "patient_user_id",
    "medication_schedules": "patient_user_id",
    "medication_supplies": "patient_user_id",
    "dose_logs": "patient_user_id",
    "adverse_event_reports": "patient_user_id",
    "notifications": "patient_user_id",
    "notification_preferences": "user_id",
    "reminder_calls": "patient_user_id",
    "appointments": "patient_user_id",
    "appointment_notes": "patient_user_id",
    "appointment_documents": "patient_user_id",
    "diet_preferences": "patient_user_id",
    "diet_plans": "patient_user_id",
    "chat_sessions": "patient_user_id",
    "chat_messages": ("session_id", "chat_sessions"),
    "ai_evidence_items": ("message_id", "chat_messages"),
    "chat_context_access_logs": "patient_user_id",
    "share_grants": "patient_user_id",
    "share_access_logs": ("grant_id", "share_grants"),
    "caregiver_grants": "patient_user_id",
    "dependent_profiles": "created_by",
    "caregiver_access_logs": "patient_user_id",
    "user_consents": "user_id",
    "feedback": "user_id",
    "oauth_accounts": "user_id",
    "sessions": "user_id",
    "devices": "user_id",
    "mfa_credentials": "user_id",
    "audit_logs": "actor_user_id",
}
LEFT_OUT: dict[str, str] = {
    "otp_challenges": "one-time codes, stored only as hashes",
    "mfa_recovery_codes": "recovery codes, stored only as hashes",
    "share_access_challenges": "one-time codes for people you shared with",
    "data_exports": "the list of these exports",
    "medicine_prices": "reference data entered by administrators",
    "ingredient_effects": "reference data entered by administrators",
    "safety_rules": "reference data entered by administrators",
}
# Secrets, internal keys, and notes written about (not by) the person.
_HIDDEN = {
    "password_hash", "session_token_hash", "token_hash", "secret_encrypted", "last_used_step",
    "push_token", "voip_token", "dedupe_key", "file_key", "error_detail",
    "moderator_note", "moderated_by_user_id",
}  # fmt: skip


def _plain(value):
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, datetime | date | time):
        return value.isoformat()
    if isinstance(value, uuid.UUID):
        return str(value)
    return value


def _owned(name: str, user_id: uuid.UUID):
    """Condition that limits a table to this person's rows."""
    table, link = Base.metadata.tables[name], TABLES[name]
    if isinstance(link, str):
        return table.c[link] == user_id
    column, parent = link
    return table.c[column].in_(
        select(Base.metadata.tables[parent].c.id).where(_owned(parent, user_id))
    )


def collect(db: Session, user_id: uuid.UUID) -> dict[str, list[dict]]:
    out = {}
    for name in TABLES:
        table = Base.metadata.tables[name]
        owner = TABLES[name] if TABLES[name] != "id" else None  # the same on every row
        columns = [c for c in table.columns if c.name not in _HIDDEN and c.name != owner]
        rows = db.execute(select(*columns).where(_owned(name, user_id)).order_by(table.c.id))
        out[name] = [{k: _plain(v) for k, v in row.items()} for row in rows.mappings()]
    for c in out["user_consents"]:  # the words, not only their fingerprint
        companies = (c["scope"] or {}).get("companies", ())
        shown = find_text(c["consent_type"], c["policy_version"], c["consent_text_hash"], companies)
        c["text"] = f"{shown.label}\n{shown.description}" if shown else None
    doctors = Base.metadata.tables["doctors"]
    ids = {uuid.UUID(a["doctor_id"]) for a in out["appointments"]}
    names = dict(
        db.execute(select(doctors.c.id, doctors.c.display_name).where(doctors.c.id.in_(ids)))
        .tuples()
        .all()
    )
    for a in out["appointments"]:
        a["doctor_name"] = names.get(uuid.UUID(a["doctor_id"]))
    return out


# --------------------------------------------------------------------------------- FHIR R4
_FHIR = "http://terminology.hl7.org/CodeSystem/"


def _coded(system: str, code: str) -> dict:
    return {"coding": [{"system": _FHIR + system, "code": code}]}


def _confirmed(row: dict) -> str:
    return "confirmed" if row["verification_status"] == "clinician_confirmed" else "unconfirmed"


def _without_empty(resource: dict) -> dict:
    return {k: v for k, v in resource.items() if v not in (None, "", [], {})}


def fhir_bundle(data: dict[str, list[dict]], files: dict[str, str], made_at: datetime) -> dict:
    """`files` maps a record id to its path inside the ZIP. Entries marked as errors stay out."""
    person, profile = data["users"][0], (data["patient_profiles"] or [{}])[0]
    ref = {"reference": f"urn:uuid:{person['id']}"}

    def good(name):
        return [r for r in data[name] if r["status"] != "entered_in_error"]

    resources = [
        {
            "resourceType": "Patient",
            "id": person["id"],
            "name": [{"text": profile["display_name"]}] if profile.get("display_name") else None,
            "birthDate": profile.get("date_of_birth"),
            "telecom": [{"system": "email", "value": person["email"]}],
        }
    ]
    for r in good("patient_conditions"):
        ended = r["status"] in ("resolved", "inactive")
        resources.append(
            {
                "resourceType": "Condition",
                "id": r["id"],
                "clinicalStatus": _coded("condition-clinical", r["status"]),
                "verificationStatus": _coded("condition-ver-status", _confirmed(r)),
                "code": {"text": r["display_name"]},
                "subject": ref,
                "onsetDateTime": r["onset_date"],
                "abatementDateTime": r["resolved_date"] if ended else None,
                "recordedDate": r["created_at"],
            }
        )
    for r in good("patient_allergies"):
        reaction = None
        if r["reaction"]:
            severity = r["severity"] if r["severity"] in ("mild", "moderate", "severe") else None
            reaction = [
                _without_empty({"manifestation": [{"text": r["reaction"]}], "severity": severity})
            ]
        resources.append(
            {
                "resourceType": "AllergyIntolerance",
                "id": r["id"],
                "clinicalStatus": _coded("allergyintolerance-clinical", "active"),
                "verificationStatus": _coded("allergyintolerance-verification", _confirmed(r)),
                "code": {"text": r["substance"]},
                "patient": ref,
                "recordedDate": r["created_at"],
                "reaction": reaction,
            }
        )
    flags = {"low": "L", "normal": "N", "high": "H"}
    for r in good("lab_results"):

        def quantity(value, unit=r["unit"]):
            return None if value is None else _without_empty({"value": value, "unit": unit})

        limits = _without_empty({"low": quantity(r["ref_low"]), "high": quantity(r["ref_high"])})
        flag = flags.get(r["flag"])
        resources.append(
            {
                "resourceType": "Observation",
                "id": r["id"],
                # Copied from a report by the person, so not presented as a laboratory's "final".
                "status": "unknown",
                "code": {"text": r["test_name"]},
                "subject": ref,
                "effectiveDateTime": r["observed_on"],
                "valueQuantity": quantity(r["value_numeric"]),
                "valueString": r["value_text"] if r["value_numeric"] is None else None,
                "interpretation": [_coded("v3-ObservationInterpretation", flag)] if flag else None,
                "note": [{"text": r["notes"]}] if r["notes"] else None,
                "referenceRange": [limits] if limits else None,
            }
        )
    statuses = {"active": "active", "paused": "on-hold", "stopped": "stopped"}
    for r in good("medications"):
        dosage = " ".join(filter(None, (r["dose_text"], r["instructions"])))
        resources.append(
            {
                "resourceType": "MedicationStatement",
                "id": r["id"],
                "status": statuses[r["status"]],
                "medicationCodeableConcept": {
                    "text": " ".join(filter(None, (r["display_name"], r["strength_text"])))
                },
                "subject": ref,
                "effectivePeriod": _without_empty({"start": r["start_date"], "end": r["end_date"]}),
                "dateAsserted": r["created_at"],
                "reasonCode": [{"text": r["reason"]}] if r["reason"] else None,
                "dosage": [_without_empty({"text": dosage, "asNeededBoolean": r["as_needed"]})],
            }
        )
    for r in good("health_records"):
        if r["id"] not in files:
            continue  # FHIR requires an attachment
        resources.append(
            {
                "resourceType": "DocumentReference",
                "id": r["id"],
                "status": "current",
                "type": {"text": r["record_type"].replace("_", " ")},
                "subject": ref,
                "date": r["created_at"],
                "description": r["title"],
                "content": [
                    {
                        "attachment": _without_empty(
                            {
                                "contentType": r["file_content_type"],
                                "url": files[r["id"]],
                                "size": r["file_size"],
                                "title": r["file_name"],
                                "creation": r["record_date"],
                            }
                        )
                    }
                ],
            }
        )
    return {
        "resourceType": "Bundle",
        "type": "collection",
        "timestamp": made_at.isoformat(),
        "entry": [
            {"fullUrl": f"urn:uuid:{r['id']}", "resource": _without_empty(r)} for r in resources
        ],
    }


# -------------------------------------------------------------------------- readable parts
def timeline_csv(db: Session, user_id: uuid.UUID) -> str:
    def safe(value) -> str:
        # A spreadsheet runs text that starts like a formula.
        text = "" if value is None else str(value)
        return "'" + text if text.startswith(("=", "+", "-", "@", "\t", "\r")) else text

    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(
        ["day", "time_utc", "category", "event", "title", "detail", "date_is", "source"]
    )
    offset = 0
    while True:
        events, total, _tz = list_events(db, user_id, Filters(), 5000, offset)
        for e in events:
            at = e["occurred_at"].isoformat() if e["occurred_at"] else ""
            writer.writerow(
                [
                    e["day"], at, e["category"], e["kind"], safe(e["title"]), safe(e["detail"]),
                    e["date_basis"], e["verification_status"] or "",
                ]
            )  # fmt: skip
        offset += len(events)
        if not events or offset >= total:
            return out.getvalue()


_CATEGORIES = ["profile", "conditions", "allergies", "medications", "labs", "readings", "records"]
_STYLE = (
    "body{font:16px/1.5 system-ui,sans-serif;max-width:60rem;margin:2rem auto;padding:0 1rem;"
    "color:#18212f}table{border-collapse:collapse;width:100%}th,td{border:1px solid #c9d1d9;"
    "padding:.4rem .6rem;text-align:left;vertical-align:top}h2{margin-top:2rem}"
    "@media print{body{margin:0;max-width:none}tr{break-inside:avoid}}"
)


def summary_page(db: Session, user_id: uuid.UUID, made_at: datetime) -> str:
    """One page to print and take to an appointment. Current entries only."""
    s = build_summary(db, user_id, _CATEGORIES, None, None)

    def cell(value) -> str:
        text = "" if value is None else f"{value:g}" if isinstance(value, float) else str(value)
        return html.escape(text.replace("_", " ") if text in _WORDS else text)

    def table(title: str, heads: list[str], rows: list[list]) -> str:
        if not rows:
            return f"<h2>{title}</h2><p>Nothing recorded.</p>"
        head = "".join(f'<th scope="col">{h}</th>' for h in heads)
        body = "".join("<tr>" + "".join(f"<td>{cell(c)}</td>" for c in r) + "</tr>" for r in rows)
        return f"<h2>{title}</h2><table><thead><tr>{head}</tr></thead><tbody>{body}</tbody></table>"

    def limits(x) -> str:
        if x.ref_low is None and x.ref_high is None:
            return ""
        low = "" if x.ref_low is None else f"{x.ref_low:g}"
        high = "" if x.ref_high is None else f"{x.ref_high:g}"
        return f"{low} to {high}" if low and high else f"from {low}" if low else f"up to {high}"

    p = s.profile
    parts = [
        table("About", ["Name", "Date of birth", "Blood group"],
              [[p.display_name, p.date_of_birth, p.blood_group]] if p else []),
        table("Allergies", ["Substance", "Reaction", "Severity", "Source"],
              [[a.substance, a.reaction, a.severity, a.verification_status]
               for a in s.allergies or []]),
        table("Conditions", ["Condition", "Since", "Source"],
              [[c.display_name, c.onset_date, c.verification_status] for c in s.conditions or []]),
        table("Medicines", ["Medicine", "Dose", "Instructions", "Status", "Source"],
              [[" ".join(filter(None, (m.display_name, m.strength_text))), m.dose_text,
                m.instructions, m.status, m.verification_status] for m in s.medications or []]),
        table("Lab results", ["Date", "Test", "Result", "Range on the report", "Source"],
              [[r.observed_on, r.test_name,
                " ".join(filter(None, (f"{r.value_numeric:g}" if r.value_numeric is not None
                                       else r.value_text, r.unit))),
                limits(r), r.verification_status] for r in s.labs or []]),
        *([table("Home readings", ["Date", "Time", "Reading", "Value"],
                 [[r.measured_on, r.measured_time, r.kind.replace("_", " ").capitalize(),
                   f"{r.text} {r.unit}"] for r in s.readings])] if s.readings else []),
        table("Documents", ["Date", "Title", "From"],
              [[r.record_date, r.title, r.provider_name] for r in s.records or []]),
    ]  # fmt: skip
    notes = [
        "Entries are as recorded in MediCare AI. “patient reported” means no clinician checked it.",
        "Very long lists are shortened here. export.json holds everything.",
    ]
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Health summary</title>'
        '<meta name="viewport" content="width=device-width,initial-scale=1">'
        f"<style>{_STYLE}</style></head><body><h1>Health summary</h1>"
        f"<p>Made on {made_at:%d %b %Y}.</p><ul>{''.join(f'<li>{n}</li>' for n in notes)}</ul>"
        f"{''.join(parts)}</body></html>"
    )


_WORDS = {"patient_reported", "clinician_confirmed"}


def readme(made_at: datetime, missing: list[str]) -> str:
    lines = [
        "Your MediCare AI data",
        f"Made on {made_at:%d %b %Y at %H:%M} UTC",
        "",
        "WHAT IS HERE",
        "health-summary.html  Your current health information, to read or print.",
        "timeline.csv         Your history, newest first. Opens in a spreadsheet.",
        "export.json          Everything we hold about you, for another program to read.",
        "                     Entries you removed as mistakes are included and marked",
        '                     "entered_in_error".',
        "fhir/bundle.json     Part of the data as FHIR R4, a format hospitals use. Best effort:",
        "                     it was not checked by another system.",
        "documents/           The files you uploaded.",
        "",
        "NOT IN THE FHIR FILE",
        "Doses and schedules, supplies, prescriptions, appointments, emergency contacts, blood",
        "group, diet plans, chats, sharing, records without a file, and removed entries. All of",
        "these are in export.json.",
        "",
        "NOT IN THIS EXPORT",
        "Passwords and keys (we store them so that they cannot be read), and:",
        *(f"- {why}" for why in sorted(set(LEFT_OUT.values()))),
        "- internal notes on feedback you sent",
    ]
    if missing:
        lines += ["", "FILES THAT COULD NOT BE READ", *(f"- {name}" for name in missing)]
    lines += [
        "",
        "KEEP THIS SAFE",
        "This folder is not encrypted. Anyone who opens it can read your health information.",
        "",
    ]
    return "\r\n".join(lines)

"""Every error code the API can answer with (spec 05 §15.8).

A released code is never renamed, removed or given another meaning: installed apps compare them.
After adding one, run ``python -m app.scripts.error_codes`` to update the web client's copy
(``frontend/lib/error-codes.ts``). Tests fail when a code is missing here or the copy is stale.
"""

ERROR_CODES: dict[str, str] = {
    # General
    "UNAUTHENTICATED": "Sign-in is needed, or the session has ended.",
    "FORBIDDEN": "Signed in, but not allowed to do this.",
    "RESOURCE_NOT_FOUND": "It does not exist, or it belongs to someone else.",
    "METHOD_NOT_ALLOWED": "The address exists but not for this HTTP method.",
    "HTTP_ERROR": "Any other HTTP error without a code of its own.",
    "VALIDATION_ERROR": "The request was invalid; details name the fields.",
    "INTERNAL_ERROR": "Unexpected server error. Quote the request id.",
    "RATE_LIMITED": "Too many attempts; Retry-After says how long to wait.",
    "ORIGIN_NOT_ALLOWED": "A state change came from another website.",
    "CSRF_INVALID": "Missing or stale CSRF token; fetch a new one and retry.",
    "FEATURE_DISABLED": "The feature is switched off on this server.",
    "CLIENT_UPGRADE_REQUIRED": "The app is older than the oldest supported version.",
    "ALREADY_EXISTS": "An identical entry exists.",
    "LIMIT_REACHED": "The account holds the most entries of this kind.",
    # Account and security
    "INVALID_CREDENTIALS": "Wrong email or password.",
    "EMAIL_ALREADY_REGISTERED": "An account with this email exists.",
    "EMAIL_NOT_VERIFIED": "The email address must be verified first.",
    "ALREADY_VERIFIED": "The email address is already verified.",
    "INVALID_OR_EXPIRED_CODE": "The emailed code is wrong or too old.",
    "RESEND_COOLDOWN": "A code was sent moments ago.",
    "WEAK_PASSWORD": "The new password is too weak.",
    "NO_PASSWORD": "The account signs in with Google and has no password.",
    "REAUTH_FAILED": "The current password was wrong.",
    "REAUTH_REQUIRED": "This needs a fresh sign-in first.",
    "EXPORT_IN_PROGRESS": "A copy of the data is already being made.",
    "EXPORT_LINK_INVALID": "The download link was used or is too old.",
    "MFA_REQUIRED": "Password accepted; an authenticator code is needed.",
    "MFA_INVALID": "The authenticator or recovery code is wrong or used.",
    "MFA_SETUP_REQUIRED": "Administrators must turn on two-step sign-in first.",
    "MFA_ALREADY_ENABLED": "Two-step sign-in is already on.",
    "MFA_NOT_ENABLED": "Two-step sign-in is off.",
    "MFA_NOT_STARTED": "Two-step setup was not started or has expired.",
    "CURRENT_SESSION": "The session in use is ended by signing out.",
    "SELF_DEACTIVATION": "Administrators cannot deactivate themselves.",
    # Uploads and scanning
    "FILE_TOO_LARGE": "The upload is over the size limit.",
    "UNSUPPORTED_FILE_TYPE": "The file's content is not an accepted type.",
    "MALWARE_DETECTED": "The virus scanner refused the file. Do not retry it.",
    "FILE_SCAN_UNAVAILABLE": "The virus scanner is down; nothing was saved.",
    "SCAN_UNAVAILABLE": "Reading documents is not available on this server.",
    "SCAN_BUSY": "Too many documents are being read; try again shortly.",
    "SCAN_TIMEOUT": "Reading the document took too long.",
    "SCAN_FAILED": "No text could be read from the picture.",
    "IMAGE_TOO_LARGE": "The picture has too many pixels.",
    "IMAGE_UNREADABLE": "The picture is damaged or not a picture.",
    "PDF_ENCRYPTED": "The PDF needs a password.",
    "PDF_UNREADABLE": "The PDF is damaged.",
    "PDF_NEEDS_OCR": "The PDF holds only pictures and this server cannot read those.",
    # Medications
    "MEDICATION_INACTIVE": "The medication is stopped or marked as an error.",
    "DOSE_ALREADY_LOGGED": "The dose was already taken or skipped.",
    "NOT_UNDOABLE": "This kind of dose cannot be reset.",
    "NOT_DELETABLE": "This kind of dose cannot be deleted.",
    # Medicine safety rules
    "RULE_NOT_ACTIVE": "Only an active rule can be changed this way.",
    "SELF_REVIEW": "The author of a rule cannot review it.",
    # AI
    "AI_NOT_CONFIGURED": "No AI model is connected to this server.",
    "AI_UNAVAILABLE": "Every configured AI model failed.",
    "DOCUMENT_PROCESSING": "This document is still being read.",
    "PREVIEW_UNAVAILABLE": "This page cannot be drawn: damaged, protected or too large.",
    "DOCUMENT_CHANGED": "The file was replaced or removed after it was read. Read it again.",
    "EXTRACTION_UNCONFIRMED": "The fields read from a document were not reviewed yet.",
    "ALREADY_CONFIRMED": "These fields were already confirmed and saved.",
    "CONSENT_REQUIRED": "A permission is missing; details name the consent type.",
    "CONSENT_TEXT_CHANGED": "The consent text changed since it was shown.",
    "AI_CONTEXT_CONSENT_REQUIRED": "The person has not allowed AI to use their records.",
    "IMAGE_NOT_AVAILABLE": "Questions about pictures are off on this server.",
    "SESSION_FULL": "The chat reached its message limit.",
    "SESSION_LIMIT": "Too many saved chats.",
    # Care, diet and emergency
    "PROVIDER_UNAVAILABLE": "An outside service is missing or did not answer.",
    "ALREADY_REQUESTED": "The same appointment was already requested.",
    "APPOINTMENT_LIMIT": "Too many open appointment requests.",
    "NOT_CANCELLABLE": "The appointment request is already closed.",
    "APPOINTMENT_STATE_INVALID": "The appointment is not in a state that allows this.",
    "CLINIC_RECORDS_THIS": "Only the connected clinic can say whether the visit took place.",
    "DOCTOR_NOT_LISTED": "The doctor is no longer in the directory.",
    "NOTE_LIMIT": "The appointment has the most notes allowed.",
    "NOT_AWAITING_RESPONSE": "The appointment is not waiting for a clinic.",
    "PHARMACY_RETIRED": "The pharmacy is no longer listed.",
    "DIETITIAN_REVIEW_REQUIRED": "No plan is made here: a professional should advise.",
    "PREFERENCES_REQUIRED": "Food preferences must be saved first.",
    "PLAN_LIMIT": "Too many saved diet plans.",
    "AMBULANCE_PROVIDER_UNAVAILABLE": "No ambulance service is connected. Call 112.",
    "SIMULATION_OPEN": "A practice run is still open.",
    "SIMULATION_FINISHED": "The practice run has ended.",
    # Sharing
    "SHARE_LIMIT_REACHED": "Too many active shares.",
    "GRANT_EXISTS": "This person already has access or an open request.",
    "GRANT_LIMIT_REACHED": "Too many people have access.",
    "GRANT_REVOKED": "Caregiver access was ended or ran out.",
    "GRANT_PERMISSION_MISSING": "The caregiver may not do this; details name the permission.",
    "SHARE_NOT_ACTIVE": "The share expired or was withdrawn.",
    "SHARE_CODE_INVALID": "The access code is wrong or too old.",
    "SHARE_SESSION_INVALID": "The viewing session ended; open the link again.",
    # Reminder calls
    "CALL_NOT_RINGING": "The call was answered, missed or declined.",
    "NO_DEVICE": "No phone is registered for calls.",
}


def to_typescript() -> str:
    lines = [
        "// Generated from backend/app/core/error_codes.py. Do not edit:",
        "// run `python -m app.scripts.error_codes` in backend/ instead.",
        "export const ERROR_CODES = {",
        *(f'  {code}: "{meaning}",' for code, meaning in ERROR_CODES.items()),
        "} as const;",
        "",
        "export type ErrorCode = keyof typeof ERROR_CODES;",
        "",
    ]
    return "\n".join(lines)

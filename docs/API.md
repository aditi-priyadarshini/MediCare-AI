# API Specification

Base path: `/api/v1`  
Format: JSON over HTTPS  
Authentication: secure session cookie recommended for browser; CSRF protection for state-changing cookie-authenticated requests.

## 1. API conventions

- Use plural resource names.
- Use UUID identifiers.
- Return consistent error format.
- Paginate collections.
- Validate all inputs server-side.
- Enforce ownership and role checks in service layer.
- Use idempotency keys for reminder creation, booking requests and other retryable operations.
- Do not expose internal storage keys or secrets.

Example error:

```json
{
  "error": {
    "code": "RESOURCE_NOT_FOUND",
    "message": "The requested resource was not found.",
    "request_id": "..."
  }
}
```

## 2. Authentication

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Create account |
| POST | `/auth/login` | Sign in |
| POST | `/auth/logout` | Revoke session |
| GET | `/auth/me` | Current identity |
| POST | `/auth/email/verify` | Verify email code |
| POST | `/auth/email/resend` | Resend verification |
| POST | `/auth/otp/request` | Request OTP |
| POST | `/auth/otp/verify` | Verify OTP |
| POST | `/auth/password/forgot` | Request password reset |
| POST | `/auth/password/reset` | Reset password |
| GET | `/auth/google/start` | Begin OAuth |
| GET | `/auth/google/callback` | OAuth callback |

## 3. Patient profile and health

| Method | Path | Purpose |
|---|---|---|
| GET/PUT | `/profile` | Read/update profile |
| GET/POST | `/conditions` | List/create condition |
| PATCH | `/conditions/{id}` | Update condition |
| GET/POST | `/allergies` | List/create allergy |
| PATCH | `/allergies/{id}` | Update allergy |
| GET/POST | `/vitals` | List/create vitals |
| GET/POST | `/medical-events` | List/create event |

## 4. Documents and lab results

| Method | Path | Purpose |
|---|---|---|
| POST | `/documents` | Upload document |
| GET | `/documents` | List documents |
| GET | `/documents/{id}` | Metadata |
| POST | `/documents/{id}/extract` | Start OCR |
| GET | `/documents/{id}/extraction` | Get extraction |
| POST | `/documents/{id}/confirm` | Confirm extracted fields |
| GET/POST | `/lab-reports` | List/create report |
| GET/POST | `/lab-observations` | List/create observation |
| GET | `/lab-observations/trends` | Comparable trend query |

## 5. Medication

| Method | Path | Purpose |
|---|---|---|
| GET | `/medicines` | Search catalogue |
| GET | `/medicines/{id}` | Medicine detail |
| GET/POST | `/medication-statements` | List/add patient medication |
| GET/POST | `/medication-requests` | List/add prescription/order |
| PATCH | `/medication-statements/{id}` | Update status/details |
| GET/POST | `/medication-schedules` | List/create schedule |
| PATCH | `/medication-schedules/{id}` | Update schedule |
| GET/POST | `/dose-logs` | List/record dose |
| GET/POST | `/medicine-batches` | List/add batch |
| GET | `/medicine-batches/expiring` | Expiring stock |
| GET/POST | `/refill-events` | Refill tracking |

## 6. Safety

| Method | Path | Purpose |
|---|---|---|
| POST | `/safety/drug-drug/check` | Ingredient interaction check |
| POST | `/safety/drug-food/check` | Food interaction check |
| POST | `/safety/drug-condition/check` | Condition warning check |
| POST | `/safety/allergy/check` | Allergy warning check |
| GET | `/safety/medicines/{id}/warnings` | Medicine warnings |
| POST | `/safety/overview` | Overall status (`needs_attention`, `review`, `no_matching_record`, `insufficient_data`), ranked issues, side effects to watch for. Body `{foods?}`. General food notes only count towards the status when foods are given |
| POST | `/safety/medicines/{id}/personal-check` | One catalogue medicine against this patient's list, conditions and allergies, plus its adverse effects. Does not add it to their list. Body `{foods?}` |
| POST | `/safety/explain` | Plain-language explanation of the overview, or of one medicine with `{medicine_id}`. AI only with `ai_context` consent and a configured model; the draft is validated, otherwise a plain summary is returned. `mode`: `ai`, `evidence_only`, `fallback`, `consent_required` |
| GET/POST | `/admin/adverse-effects`, `/admin/adverse-effects/{id}/retire` | Curate adverse effects (admin). `/safety/medicines/{id}/warnings` now includes `effects`. The seeded effects are demonstration data, not clinically reviewed |
| POST | `/safety/authenticity/check` | Authenticity check; `unable_to_verify` unless a source is connected |
| GET | `/medicines/{id}/alternatives` | Candidates with sourced, dated prices |
| DELETE | `/adverse-events/{id}` | Soft removal (`entered_in_error`) |
| POST | `/adverse-events` | Patient reaction report |
| GET | `/adverse-events` | Patient's reports |

## 7. AI assistant

| Method | Path | Purpose |
|---|---|---|
| POST | `/assistant/sessions` | Create chat |
| GET | `/assistant/sessions` | List chats |
| GET | `/assistant/sessions/{id}` | Get chat |
| POST | `/assistant/sessions/{id}/messages` | Ask question |
| GET | `/assistant/messages/{id}/evidence` | Inspect evidence |
| PATCH | `/assistant/sessions/{id}/context` | Update context consent |
| DELETE | `/assistant/sessions/{id}` | Delete chat (hard delete; 204) |
| GET | `/assistant/status` | Model mode (`llm` / `evidence_only`), consent state, notices |

Phase 5 behaviour:
- `POST /assistant/sessions` body `{title?, language: en|hi|or, context: {medicines,history,labs,doses,allergies}}`. All context switches default to `false`. Switching any ON without the `ai_context` consent returns 403 `AI_CONTEXT_CONSENT_REQUIRED`; switching OFF never needs consent. `PATCH .../context` merges the given switches.
- `POST .../messages` body `{content}` (1-2000 chars) returns `{user_message, assistant_message}`. The assistant message has `safety_classification` (`answered`, `evidence_only`, `fallback`, `no_data`, `urgent_escalation`, `declined_treatment`, `declined_diagnosis`), `mode` and `evidence[]` (`ref`, `source_type`, `source_record_id`, `source_label`, `recorded_at`, `verification_status`, `cited`). Limits: 20 questions/minute/user, 200 messages and 100 chats per user (409 `SESSION_FULL` / `SESSION_LIMIT`).
- Other users' chats and messages return 404.

## 8. Discovery and providers

| Method | Path | Purpose |
|---|---|---|
| GET | `/pharmacies/search` | Search pharmacies: `q`, `city`, `lat`+`lon`+`radius_km` (both or neither; used for this request only), `medicine_id` (adds a `stock` block per pharmacy), `limit`, `offset` |
| GET | `/pharmacies/{id}` | Pharmacy detail with source and freshness |
| GET | `/pharmacies/{id}/inventory` | Latest stock report per medicine; `feed_available: false` when no source has reported |
| GET | `/doctors/search` | Search doctors: `q`, `specialty`, `city`, `language`, `verified_only`, location as above |
| GET | `/doctors/specialties` | Specialties of active doctors |
| GET | `/doctors/{id}` | Doctor detail with credentials (registration masked) |
| POST | `/appointments` | Request an appointment (`request_only` clinics: saved here, not sent) |
| GET | `/appointments` | List my requests |
| GET | `/appointments/{id}` | One request |
| POST | `/appointments/{id}/cancel` | Cancel a request |

Search results carry a `notice`, a `source` and a `freshness` (`fresh` or `stale`, with a label). Stock is `no_feed` or `reported`, never an assumed state. Errors: `PROVIDER_UNAVAILABLE` (409, nothing stored), `ALREADY_REQUESTED`, `APPOINTMENT_LIMIT`, `NOT_CANCELLABLE`.

## 9. Diet, sharing and emergency

| Method | Path | Purpose |
|---|---|---|
| GET/PUT | `/diet/preferences` | Preferences; GET also returns the review flags that apply now |
| GET/POST | `/diet/plans` | List/create a 7-day educational plan from saved preferences |
| GET/DELETE | `/diet/plans/{id}` | Read or delete a plan |

Plan errors: `PREFERENCES_REQUIRED` (409), `DIETITIAN_REVIEW_REQUIRED` (409, no plan is made), `PLAN_LIMIT`. A plan stores the constraints it used, its flags and the catalogue version.
| POST | `/sharing/grants` | Create share grant |
| GET | `/sharing/grants` | List active grants |
| DELETE | `/sharing/grants/{id}` | Revoke grant |
| GET | `/shared/{token}` | Resolve authorized share |
| GET/POST | `/emergency/contacts` | Emergency contacts |
| POST | `/emergency/requests` | Create request |
| POST | `/ambulance/bookings` | Simulation/provider adapter |
| GET | `/ambulance/bookings/{id}` | Booking status |

## 10. Admin

- `/admin/users`
- `/admin/medicines`
- `/admin/ingredients`
- `/admin/reference-sources`
- `/admin/interactions`
- `/admin/provider-sources` (GET, POST): where directory, stock and credential data came from, with each source's freshness policy
- `/admin/pharmacies` (POST), `/admin/pharmacies/{id}/retire`, `/admin/pharmacies/{id}/inventory` (POST a stock report naming its source and observation time)
- `/admin/doctors` (POST), `/admin/doctors/{id}/retire`, `/admin/doctors/{id}/credentials` (POST; `verified` needs a credential source and time)
- `/admin/appointments/{id}/provider-response` (POST; stand-in for a clinic's reply, needs the matching provider reference)
- `/admin/feedback` (GET `?status=new|reviewed|actioned|dismissed|all`), `/admin/feedback/{id}/moderate` (POST `{status, note}`)
- `/admin/audit-logs` (GET; `action` prefix, `actor_user_id`, `since`, `until`; shows `admin.*`, `auth.*`, `feedback.*` only)
- `/admin/users` (GET), `/admin/users/{id}/deactivate|reactivate` (POST)
- `/admin/medicines` (GET `?q=`, POST), `/admin/overview` (GET counts)
- `/admin/safety-rules/{id}/supersede` (POST a full rule body: new version, old retired), `/history` (GET), `/review` (POST, second administrator), `/retire` (POST)
- `/admin/llm/providers` (GET: ordered chain, health, no keys), `/admin/llm/providers/{name}/test` (POST, 10/min)
- Patient: `POST /feedback`, `GET /feedback` (own only)

Admin endpoints require explicit role and permission checks.

## 11. Example AI request

```json
{
  "message": "How have my HbA1c results changed since my medication was recorded?",
  "context": {
    "use_medications": true,
    "use_lab_results": true,
    "use_conditions": true,
    "use_allergies": false,
    "date_range": {
      "from": "2026-01-01",
      "to": "2026-11-14"
    }
  }
}
```

The server must independently validate patient ownership, consent and context scope. Never trust a patient ID supplied by the browser.

## 12. Example evidence-aware response

```json
{
  "answer": "Your recorded values decreased over the selected period. This is an observed trend, not proof that a particular medicine caused the change.",
  "evidence": [
    {
      "type": "lab_observation",
      "label": "HbA1c",
      "value": 7.4,
      "unit": "%",
      "observed_at": "2026-10-10",
      "verification_status": "patient_confirmed"
    }
  ],
  "limitations": [
    "The available records do not establish causation.",
    "Medication adherence data may be incomplete."
  ],
  "requires_professional_review": true
}
```

All example values are illustrative.

## 13. Phase 8 endpoints (as built)

Patient (cookie session + CSRF):

| Method | Path | Notes |
|---|---|---|
| POST | `/shares/preview` | Body `{categories, date_from?, date_to?}`. Returns exactly what a recipient would see. Creates nothing. |
| POST | `/shares` | Body adds `recipient_name, recipient_email, expires_in_hours (1-720), confirm: true`. 201 `{share, link, notification_sent}`; the link is returned once. 409 `SHARE_LIMIT_REACHED` at 20 active shares. |
| GET | `/shares` | Own shares with computed `status` (`active | expired | revoked`). |
| GET | `/shares/{id}/access` | Own share's access log (event and time only). |
| POST | `/shares/{id}/revoke` | Idempotent. Takes effect on the recipient's next request. |
| GET / PUT | `/emergency/settings` | What the emergency summary includes. |
| GET | `/emergency/summary` | Minimum-necessary summary of the patient's own data. Audited (counts only). |
| GET | `/emergency/status` | `{emergency_number, dispatch_available}`. |
| POST | `/emergency/simulations` | Needs `confirm: true` and `understand_simulation: true`. 409 `SIMULATION_OPEN` if one is running. |
| GET | `/emergency/simulations` | Latest 20. Every item has `is_simulation: true` and a notice. |
| POST | `/emergency/simulations/{id}/advance`, `/cancel` | 409 `SIMULATION_FINISHED` when not open. |
| POST | `/emergency/dispatch-requests` | Body `{latitude, longitude, confirm: true}`. 503 `AMBULANCE_PROVIDER_UNAVAILABLE` with no provider. 201 only with a provider reference. |

Recipient (no cookie, no CSRF, rate limited):

| Method | Path | Notes |
|---|---|---|
| POST | `/share-access/start` | Body `{token}`. Always 202 with the same message; a code is emailed only for an active link. |
| POST | `/share-access/verify` | Body `{token, code}`. 200 `{session_token, expires_in_seconds}` or 400 `SHARE_CODE_INVALID` (same for unknown, expired, revoked, wrong or used codes). |
| GET | `/share-access/summary` | Header `X-Share-Session`. 401 `SHARE_SESSION_INVALID`, 403 `SHARE_NOT_ACTIVE` once revoked or expired. |

## 14. Reminder-call endpoints (WebRTC; see `docs/REMINDER_CALLS.md`)

Cookie session + CSRF, like everything else. Off unless `CALLS_ENABLED=true`; ringing also needs
the `reminder_call` consent.

| Method | Path | Notes |
|---|---|---|
| POST | `/devices` | Body `{platform: android\|ios, push_token, voip_token?, app_version?}`. Idempotent per `push_token`; a token last used by another account moves to the caller. `can_ring` is false for an iOS device with no `voip_token`. |
| GET | `/devices` | Own, non-revoked devices. |
| DELETE | `/devices/{id}` | Revokes the device (204). 404 for someone else's. |
| GET | `/calls` | Own recent calls (`?limit=1-100`). No medicine detail. |
| GET | `/calls/ice-servers` | STUN plus TURN with short-lived credentials. |
| GET | `/calls/{id}` | One own call's status. 404 for someone else's. |
| POST | `/calls/{id}/accept` | `ringing -> answered`. Returns `{call, dose{medication_name, dose_text, spoken_text,...}, ticket, ws_path, ice_servers}`. 409 `CALL_NOT_RINGING` (expired or already answered), 409 `DOSE_ALREADY_LOGGED`. Does **not** change the dose. |
| POST | `/calls/{id}/decline` | Final; never retried. Idempotent. |
| POST | `/calls/{id}/end` | Closes the call. Idempotent. |
| WS | `/calls/{id}/ws?ticket=` | Signalling. Client sends `{type:"offer", sdp}` (all ICE candidates gathered); server replies `{type:"answer", sdp}`, may send `{type:"info"\|"error", code}`; either side may send `{type:"bye"}`. Close code 4401 for a bad or premature ticket. |

A dose is marked taken only by the existing `POST /doses/{id}/take`.

## 15. Security centre and system status (V3)

| Method and path | Purpose |
|---|---|
| `GET /security/sessions` | Where this account is signed in; the current session is marked |
| `DELETE /security/sessions/{id}`, `POST /security/sessions/revoke-others` | End one session, or all except this one |
| `POST /security/password` | Change the password; ends all other sessions |
| `GET /security/mfa`, `POST /security/mfa/{setup,verify,disable,recovery-codes}` | Two-factor sign-in |
| `GET /security/activity` | Recent security events of this account |
| `GET /admin/system` | Component checks, settings (never secrets) and feature flags; administrators only |

`POST /auth/login` accepts an optional `mfa_code`. With two-factor sign-in on, it answers `401 MFA_REQUIRED` without a code and `401 MFA_INVALID` with a wrong one.

Every version the Android app was built for keeps working: see `backend/tests/api_contract.json` and ADR-017. The app sends `X-Client-Platform` and `X-Client-Version`; versions below `ANDROID_MIN_VERSION` get `426 CLIENT_UPGRADE_REQUIRED`.

## 16. Error codes

Every code the API can return is listed with its meaning in `backend/app/core/error_codes.py`. The web client's typed copy, `frontend/lib/error-codes.ts`, is generated from it with `python -m app.scripts.error_codes`. A released code is never renamed, removed or reused.

## 17. Health timeline (V3, behind `FEATURE_TIMELINE`)

| Endpoint | Purpose |
|---|---|
| `GET /timeline` | The caller's own history, newest first. Filters: `from`, `to`, `category` (repeatable), `include_doses`, `q`, `limit`, `offset` |
| `GET /timeline/{event_id}` | One event. The id is `{source}:{record id}`, as returned by the list |

`date_basis` is `event` when `day` is when it happened, or `recorded` when that is unknown and `day` is when it was written down. Clients must show unknown `kind` values with a general label.

## 18. Copy of my data (V3, behind `FEATURE_DATA_EXPORT`)

| Endpoint | Purpose |
|---|---|
| `POST /security/data-export` | Ask for a new export. Body: `password`; accounts without one need a sign-in from the last 15 minutes (`403 REAUTH_REQUIRED`). Answers `202`. `409 EXPORT_IN_PROGRESS` while one is being made. Five a day |
| `GET /security/data-export` | The newest export (`pending`, `running`, `ready`, `failed`, `expired`) and `password_needed` |
| `POST /security/data-export/{export_id}/link` | A download link, valid for 5 minutes and one use. A new link replaces the last one |
| `GET /security/data-export/download?token=` | The ZIP. Needs the session of the same account as well as the token |

The ZIP holds `export.json` (everything, with `schema_version`), `fhir/bundle.json` (FHIR R4, best effort), `health-summary.html`, `timeline.csv`, `documents/` and `README.txt`. It is deleted after 7 days, or when a new one is asked for.

## 19. Search (V3, behind `FEATURE_SEARCH`)

`POST /search` with `{"q": "..."}` (2 to 100 characters) searches the caller's own data: medicines, conditions, allergies, lab results, records, prescriptions, appointments, reaction reports, emergency contacts and chats. Every word has to appear in the same entry. `items` holds at most five of each type, `totals` the full count per type. `snippet` is the piece of a note or message that matched. Clients must skip `type` values they do not know. It is a `POST` so that what people search for stays out of addresses and logs.

`GET /labs/{lab_id}` returns one of the caller's own lab results.

## 20. Consents

| Endpoint | Purpose |
|---|---|
| `GET /consents?language=en` | Every consent type with its state and the current text (`en`, `hi` or `or`) |
| `PUT /consents/{consent_type}` | Body `{"granted": true, "text_hash": "..."}`. Adds a row to the ledger; nothing is overwritten |

- Clients show `text.label` and `text.description` exactly as they are, and send `text.hash` back. A yes to a text that is no longer current gets `409 CONSENT_TEXT_CHANGED`: load the texts and ask again. A no is always accepted.
- `text_hash` may be left out, as apps released before it do. Such a yes counts for the first version of that text only.
- `granted` is true only while the newest answer is yes **and** covers the current text. `needs_review` is true when a yes no longer covers it, or when `ai_external_provider` was never answered but AI use of records was already allowed. `GET /profile` lists these types in `consents_to_review`.
- `ai_external_provider` names the outside AI companies in use. It exists only with `FEATURE_AI_COMPANY_CONSENT` on and at least one model that does not run on the server itself (otherwise `404 FEATURE_DISABLED`), and a yes always needs `text_hash`. When it is missing, switching records on answers `403 CONSENT_REQUIRED` with `details: [{"consent_type": "ai_external_provider"}]`. A missing `ai_context` is still `403 AI_CONTEXT_CONSENT_REQUIRED`.

## 21. The same file twice

`POST /records/duplicates` with `{"sha256": "<64 lowercase hex digits>"}` returns the caller's active records (newest first, at most five) that hold exactly this file. Apps ask before they save; the upload itself never refuses a copy, so older apps keep working and a person may keep both.

## 22. Reading documents (V3, behind `FEATURE_DOCUMENTS`)

A document is a health record with a file; its id is the record id.

| Endpoint | Purpose |
|---|---|
| `POST /documents/process` | Body `{"record_id"}`. Reads the file in the background. `202` with the job; `409 DOCUMENT_PROCESSING` while one is running; `503 SCAN_UNAVAILABLE` where nothing can be read |
| `GET /documents/jobs/{job_id}` | `status`: `pending`, `running`, `ready`, `failed` (with `error_code`) or `confirmed` |
| `GET /documents/{record_id}/extractions` | The newest job, its draft and the saved corrections |
| `GET /documents/{record_id}/preview?page=1` | One page as a JPEG (at most 1400 px wide, 50 pages); `X-Page-Count` has the number of pages. `422 PREVIEW_UNAVAILABLE` when it cannot be drawn |
| `POST /documents/{record_id}/review` | Saves what the person wants to keep: `job_id`, `record`, `labs`, `medicines`. Still a draft |
| `POST /documents/{record_id}/confirm` | Body `{"job_id"}`. Updates the record and creates the reviewed results and medicines, all or none |

- Before `confirm`, nothing that was read is used anywhere. Without a review it answers `409 EXTRACTION_UNCONFIRMED`; a second time `409 ALREADY_CONFIRMED`; after the file, the record or the reading changed `409 DOCUMENT_CHANGED`.
- Medicines are saved without a schedule, with the directions as written. A diagnosis is only shown, never added to the conditions.
- Each read medicine says how it relates to the current list: `already_listed`, `listed_strengths` and `strength_differs` (`null` when one side gives no strength). They are compared as written; no unit is converted. For a prescription, `not_on_document` names current medicines it does not mention, which is no sign that they should stop. Nothing on the list is changed.
- `name_fits` is `false` when the name on the page does not look like the account's. The name itself is neither stored nor returned.
- A record field that `review` does not mention keeps its value.
- `medical_certificate` is a new `record_type`, also outside this feature.

## 23. Family access (V3, behind `FEATURE_FAMILY`)

A patient lets one named person see chosen parts of their information and, if they tick it, change their medicines or their reminder times. Being family gives nobody access.

| Endpoint | Purpose |
|---|---|
| `GET /family/grants?language=en` | `given` (ended ones too), `received` (waiting or active) and the `consent` text to show |
| `POST /family/grants` | `caregiver_name`, `caregiver_email`, `permissions`, `expires_in_days` (1 to 730, or `null`: until ended), `text_hash`. `409 GRANT_EXISTS`, `409 GRANT_LIMIT_REACHED` (10), `409 CONSENT_TEXT_CHANGED` |
| `POST /family/grants/{id}/accept` | Only by the account that has verified the named address |
| `DELETE /family/grants/{id}` | Ends it at once. Either side may; for a waiting request this is also "no" |
| `GET /family/patients/{patient_id}/summary` | The allowed parts as they are now. A part that is not allowed is `null`, not empty |
| `GET /family/patients/{patient_id}/emergency` | Needs `emergency_access`. The emergency summary with only the parts the patient switched on (`PUT /emergency/settings`). Logged each time; opening `/summary` alone does not count |
| `GET /family/patients/{patient_id}/medications` | Needs `manage_medications`. The medicines with their ids, stopped ones too |
| `POST /family/patients/{patient_id}/medications` | Adds one: `display_name`, `strength_text`, `dose_text`, `instructions` |
| `PATCH /family/patients/{patient_id}/medications/{medication_id}` | Changes those fields or `status` (`active`, `paused`, `stopped`) |
| `GET /family/patients/{patient_id}/reminders` | Needs `manage_reminders`. Active and paused medicines with their `schedules`, and the patient's `timezone` |
| `POST /family/patients/{patient_id}/medications/{medication_id}/reminders` | Adds times, as `POST /medications/{id}/schedules` but without `timezone`: it is always the patient's |
| `PATCH /family/patients/{patient_id}/reminders/{schedule_id}` | Changes them, or turns them off with `is_active: false`. Nothing is deleted |
| `GET /family/access-logs` | For the patient: who looked, changed something (`changed`, with the `medicine`) or was stopped, and when |

- Permissions: `view_profile` (with conditions and allergies), `view_medications`, `manage_medications` and `manage_reminders` (each only together with `view_medications`), `view_records` (lab results and the list of records), `view_appointments`, `emergency_access`. Files, notes and the reason for a visit are never shown.
- `status`: `waiting`, `active`, `expired`, `ended`. A waiting request never tells the patient whether that address has an account.
- After access ended or ran out: `403 GRANT_REVOKED`. A person who never had access gets `404`, the same as for a patient who does not exist.
- `view_medications` is finer than the list in spec 05 §4.4. `emergency_access` is separate from all of them.
- `manage_medications` does not include reminder times, and access given before `manage_reminders` existed does not either. A caregiver cannot touch prescriptions, dates, stock or doses, and does not see the private reason. Pausing or stopping a medicine also ends its reminders.
- Every change creates a `family_change` notification for the patient with the old and the new value. It is never emailed. `403 GRANT_PERMISSION_MISSING` names the missing permission in `details`.

### Children without a login (behind `FEATURE_DEPENDENTS` as well; not complete, keep it off)

- `POST /family/dependents`: `display_name`, `date_of_birth`, `relationship` (`parent`, `grandparent`, `sibling`, `legal_guardian`, `other`), `text_hash` of `guardian_consent` from `GET /family/grants`. Children only; at most 10. The caller becomes the guardian and the child appears in `received` with `dependent: true` and `adult_on`.
- A guardian has `view_profile`, `view_medications`, `manage_medications`, `manage_reminders` and `emergency_access`. From `adult_on` (`DEPENDENT_ADULT_AGE`, 18 by default, counted in the child's time zone) only `view_profile` and `emergency_access` are left. This is checked on every request.
- `DELETE /family/dependents/{patient_id}` closes a profile added by mistake (hidden, not erased), not after `adult_on`. `DELETE /family/grants/{id}` answers `409 DEPENDENT_NEEDS_GUARDIAN` for a child.
- `/family/patients/{patient_id}/conditions`, `/allergies` and `/emergency/contacts` take and answer the same as the patient's own routes, for the guardian of a child only: `403 GRANT_PERMISSION_MISSING` for a caregiver of an adult, and from `adult_on`. Each use is logged.
- Reminders about a child go to the guardian (`title` starts with the name of the child), and to nobody once the profile is closed or the child is an adult. No phone alarm or call yet.
- `GET /family/patients/{patient_id}/doses` (`from`, `to` as `GET /doses`) and `POST /family/patients/{patient_id}/doses/{dose_id}/{take|skip|reset}`: for the guardian, without a body.
- 30 days before `adult_on` the guardian gets a `family_change` notification, once, saying what will end. In the app only.
- `PUT /family/dependents/{patient_id}/handover-email` (`email`): where the child gets the code for taking over. Not the guardian's own address, and fixed from `adult_on` once there is one (`409 HANDOVER_EMAIL_NOT_POSSIBLE`). The child gets one email 30 days before.
- `POST /family/handover/start` (`email`) and `POST /family/handover/claim` (`email`, `code`, `password`), without signing in: from `adult_on` the child sets a password and owns the account. `start` answers the same for every address. An address that already has an account gets `409 EMAIL_ALREADY_REGISTERED` after the right code; joining two accounts is not possible. The guardian becomes an ordinary caregiver with `view_profile` and `emergency_access`, whom the new owner can end. Nobody checks that the address is really the child's.
- `GET /family/dependents/{patient_id}/guardians` and `POST` (`name`, `email`; at most 4) for more than one guardian. The invited person sees who asks (`invited_by`) and makes the declaration for themselves: `POST /family/grants/{id}/accept` needs `relationship` and `text_hash` for a child. All have the same access, get the reminders, and are told when another changes medicines or times.
- `DELETE /family/grants/{id}` for a child: oneself while another guardian stays, an invitation to oneself, or somebody one invited. Nobody can end the person who invited them. `DELETE /family/dependents/{patient_id}` answers `409 OTHER_GUARDIAN` while somebody else looks after the child.
- Not there yet: extra doses and supplies of a child, and phone alarms.

## 24. Recorded doses (V3, behind `FEATURE_ANALYTICS`)

`GET /analytics/medication-adherence?days=30` (7, 30 or 90) counts the caller's planned doses, in total and per medicine, as `taken`, `skipped` or `not_recorded`.

- `not_recorded` means that nothing was marked in the app. It does not mean the dose was missed. There is no percentage or score.
- Days are the patient's own (`timezone`), today included. A dose counts once it was marked, or an hour after its time.
- `days_with_doses` is the coverage: on how many of the days anything was planned. Doses without a reminder time are only in `unplanned_taken`.
- Medicines marked as entered by mistake are left out.

## 25. Purchases

- A supply also takes `seller` and `price_paid_inr` (for the whole pack, in rupees). `received_on` is shown as "Bought on". All three are optional.
- `GET /medications/purchases` lists every pack, newest first, used up and thrown away ones too; packs or medicines entered by mistake are left out. `sum_paid_inr` covers all of them, not only the page, and `without_price` says how many have no price in that sum.

## 26. Prepare for a visit (V3, behind `FEATURE_PREPARATION`)

`GET /preparation?days=90` (7 to 730) returns one sheet for a doctor visit: allergies, conditions, active and paused medicines, the newest result of each test, reports of the period, readings taken at home, questions and what is missing.

- It is made by fixed rules from the caller's own records. No AI is used, nothing is sent to another company and nothing is stored. It therefore needs no AI consent.
- Every question names the record it came from (`source`, `source_id`). Questions never state a cause or an advice.
- An older result is listed too when it is outside its range. `previous_value` is only given when both results are numbers in the same unit.

## 27. Comparing lab values

`GET /labs/trend` returns every point in the unit of the newest result.

- Units that mean the same are recognised (`10^3/uL`, `K/uL`, `10^9/L`; `gm%`, `g/dL`). Known conversions are in `app/records/units.py` with their sources: metric steps, blood cell counts (`lakh/cumm` too), glucose, cholesterol, triglycerides, creatinine and HbA1c.
- A converted point also has `original_value` and `original_unit`. Nothing converted is stored, and `flag` still refers to the range on its own report.
- Results whose unit cannot be compared are left out and counted in `excluded`. A missing unit only matches a missing unit.
- The assistant recognises units that mean the same, but still converts nothing.

## 28. Names and codes of lab tests

- `GET /labs/tests`, `/labs/trend` and `/labs?test_name=` treat the usual names of one test as one: `Hb`, `Hgb` and `Haemoglobin`. The list is in `app/records/lab_tests.py`. Fasting, random and unspecified glucose stay apart, and so does anything from urine.
- `LabTestSummary` has `also_called` (other spellings found), `known_test` (`false`: compared by name and unit only) and `loinc_code`. Each result has `test_key`, equal for results of the same test, and `loinc_code`.
- `loinc_code` is a suggestion from the name and the unit; a report may mean another specimen or method. It is worked out when needed and not stored, unlike spec 05 §15.5, so that it cannot go stale after a correction. A column follows once a source delivers codes itself.
- The assistant still groups by the written name.
- LOINC (https://loinc.org) is copyright Regenstrief Institute, Inc. and available at no cost under the license at https://loinc.org/license.

## 29. After the appointment request (V3, behind `FEATURE_VISITS`)

- `POST /appointments/{id}/reschedule` (`preferred_date`, `preferred_window`) makes a new request and closes the old one as `rescheduled`; `rescheduled_from` links them. A clinic's confirmation is not carried over. If the clinic cannot be reached, the old request stays open.
- `POST /appointments/{id}/complete` (`outcome`: `completed` or `no_show`, `visit_date`) is the patient's own statement and only for requests that were never sent to a clinic (`mode: request_only`). For a clinic connected to this app, `POST /admin/appointments/{id}/complete` records its answer, with its reference, and only after it had confirmed.
- `GET`, `POST /appointments/{id}/notes` and `DELETE /appointments/{id}/notes/{note_id}`: the patient's own notes. Caregivers and the clinic do not see them; they are part of the data export. `remind_on` (optional) puts a reminder in the notifications at 9 in the morning of that day.
- `GET /appointments/{id}/documents`, and `PUT` or `DELETE /appointments/{id}/documents/{record_id}`, link stored health records to a visit. Nothing is copied, and taking a record off a visit keeps the record.
- An open request also gets a reminder at 9 the morning before, which says whether the clinic knows of it or has confirmed. Both use the notification kind `appointment` and the consent for reminder emails; the email itself names nothing. They do not ring the phone or show a push message.
- An installed Android app from before this version cannot show the new states and its appointments page fails. Set `ANDROID_MIN_VERSION` to a version that has them before switching this on.

## 30. Reminder emails

`GET` and `PUT /notifications/preferences`: `email_doses`, `email_supplies`, `email_appointments`, and `quiet_from` with `quiet_to` (wall-clock times in the time zone of the profile, both or none). `PUT` replaces all of them; what is left out goes back to its default.

- They only choose among the emails. Consent to reminder emails stays separate, and `GET /notifications` always lists everything.
- An email that falls into the quiet hours is sent when they end, unless the reminder was read by then. **Reminders to take a medicine are never held back.**
- Phone calls and the reminders the Android app makes itself are not affected.

## 31. Weight, blood pressure and pulse (V3, behind `FEATURE_ANALYTICS`)

- `POST /vitals`: `kind` (`weight` in kg, `blood_pressure` in mmHg with `value` and `diastolic`, `pulse` in bpm) and `measured_at` with a time zone. Impossible values are refused as typing mistakes.
- `GET /analytics/vitals?kind=&days=` (7 to 3650) returns the readings oldest first, with unit and source; at most the newest 1000, `total` counts all of the period.
- `DELETE /vitals/{id}` marks one as entered by mistake.
- No ranges, flags or advice. The weight in the profile is not changed. Readings are in the data export, on the visit sheet, in the timeline (category `readings`) and, when the patient picks the share category `readings`, in shared summaries (the newest 100 of each kind, in the patient's local time). Existing shares and family access do not include them. They are not yet in the assistant.
- They are not in `lab_results`, which has one value per day: a blood pressure is a pair with a time of day.

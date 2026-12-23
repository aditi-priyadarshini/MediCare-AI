# MediCare 360 — V3 Product & Engineering Specification

**Version:** 3.1 (revision of 3.0: repository-verified corrections and cross-cutting engineering requirements)  
**Revised:** 7 December 2026  
**Product direction:** Full Personal Healthcare Operating System  
**Platforms:** Web + Android  
**Development priority:** Balanced — product functionality, security, reliability and user experience  
**Architecture:** Modular monolith  
**Database:** PostgreSQL  
**Deployment:** Docker + OCI  
**Existing repository:** MediCare-AI-main

---

# 0. Document status and precedence

This document is part of the `docs/V3-Redesign/` planning pack.

| Document | Authoritative for |
|---|---|
| `05-V3-PRODUCT-ENGINEERING-SPEC.md` (this document) | Product scope, backend modules, database, API, AI, security, privacy, infrastructure, release scope |
| `02-UI-UX-AND-FRONTEND-SPEC.md` | Design tokens, component workflow, page patterns, frontend performance budgets |
| `03-MOBILE-APP-V3-ROADMAP.md` | Android experience detail, offline and push behaviour |
| `04-IMPLEMENTATION-ROADMAP.md` | Superseded for phase order and release scope by §16 of this document; keep it for its task-level detail |
| `01-EXISTING-FEATURE-AUDIT.md` | Baseline inventory of the existing codebase |
| `docs/UI_REDESIGN/` | Historical; earlier redesign work to reconcile, not restart |

**Conflict rule:** if two documents disagree, this document wins for anything outside visual design; `02` wins for visual design. Fix the losing document in the same change that discovers the conflict.

**Verification rule:** every table, route, module and setting named as "existing" in this document was checked against the repository on 7 December 2026. Re-check before relying on it after significant changes.

### 0.1 Changes from version 3.0

- Corrected §6.2 to the table names that actually exist in the repository.
- Added the existing `calls/` (reminder calls) and `feedback/` modules to §2 and §5.3.
- Renamed the wearable module and API to `health_devices` / `/api/v1/health-devices` because `devices` and `/api/v1/devices` already hold push-token registration.
- Mapped the appointment confirm action onto the existing `provider-response` route.
- Reused the existing `user_consents` ledger, `sessions` table and error envelope instead of proposing new ones.
- Recorded that Redis and a job queue do not exist yet and must be introduced deliberately. (CI already exists in `.github/workflows/`; an earlier draft of 3.1 wrongly said it did not.)
- Recorded that `assistant_open_mode` currently defaults to `True`.
- Marked `health_events` as deferred.
- Added §15 (cross-cutting engineering requirements) and §17 (risk register).
- Split the release into V3.0 and V3.1 (§16).
- Fixed the ambulance wording, the guardian workflow, duplicate-upload detection and admin break-glass access.

---

# 1. Product vision

MediCare 360 should become a unified personal healthcare platform that helps individuals manage their complete healthcare journey.

The platform should connect:

1. Personal health records.
2. Medical history.
3. Laboratory reports and health measurements.
4. Medicine and prescription management.
5. Medication safety and adherence.
6. AI-powered health information and record explanations.
7. Family and caregiver management.
8. Doctors, hospitals and pharmacies.
9. Appointments and consultations.
10. Emergency information and assistance.

### Core product promise

**One platform. Your complete health journey.**

MediCare 360 must remain a patient-centred healthcare coordination application. It must not claim to replace doctors, diagnose diseases autonomously or prescribe treatments.

# 2. Existing functionality preservation

V3 must preserve all working features from V2.

| Existing module | Code location | V3 requirement |
|---|---|---|
| Authentication | `identity/` | Preserve email/password, verification, Google OAuth and reset |
| Patient profile | `patients/` | Extend with richer health profiles |
| Medical history | `patients/` | Preserve conditions, allergies and vitals |
| Consent | `patients/` (`user_consents`) | Preserve the append-only consent ledger; extend it (§15.4) |
| Records | `records/` | Preserve uploads, downloads, categories and scanning |
| Laboratory | `records/` | Preserve results, imports and trend charts |
| Medications | `medications/` | Preserve prescriptions, schedules and dose logs |
| Supplies | `medications/` | Preserve batch, quantity and expiry tracking |
| Medicine safety | `safety/` | Preserve interaction and allergy checks |
| Alternatives | `safety/` | Preserve candidate matching and price information |
| Authenticity | `safety/` | Preserve verification adapter and unsupported state |
| AI assistant | `assistant/` | Upgrade retrieval, context and evidence presentation |
| Voice | web + mobile | Preserve existing speech and voice-command functionality |
| Nutrition | `nutrition/` | Preserve preferences and educational diet plans |
| Discovery | `discovery/` | Preserve doctors, pharmacies and appointment requests |
| Sharing | `sharing/` | Preserve time-limited sharing and revocation |
| Emergency | `emergency/` | Preserve emergency summary and clearly labelled simulation |
| Reminder calls | `calls/` | Preserve push-device registration, WebRTC reminder calls, TTS and the calls worker |
| Feedback | `feedback/` | Preserve user feedback submission and admin moderation |
| Administration | `admin/`, `audit/` | Preserve accounts, reference data, audit and moderation |
| Android | `mobile/` | Preserve authentication, records, medicines and assistant |
| Notifications | `medications/`, `calls/` | Preserve reminders, notifications and optional reminder calls |

**Migration rule:** No existing feature should disappear simply because its UI or internal implementation changes.

# 3. V3 information architecture

Organize the entire application into six primary product areas.

## 3.1 Home

The home dashboard should become the central healthcare overview.

Components:

- Today's health summary.
- Upcoming medication reminders.
- Missed or pending doses.
- Upcoming appointments.
- Recent laboratory results.
- Health timeline.
- Expiring medication alerts.
- Family health overview, when authorized.
- Quick actions.
- AI health assistant entry point.

The dashboard should be configurable, allowing users to hide or rearrange non-essential widgets.

## 3.2 My Health

A unified health profile containing:

- Personal information.
- Medical conditions.
- Allergies.
- Blood group and vitals.
- Medical history.
- Prescriptions.
- Laboratory reports.
- Diagnostic documents.
- Hospitalization history.
- Family health profiles.
- Emergency information.

Introduce a unified chronological health timeline.

Every timeline event must display:
- Event type.
- Date and time.
- Source.
- Verification status.
- Related document.
- Relevant patient or family profile.

Patient-entered, OCR-extracted and clinician-confirmed information must remain distinguishable.

## 3.3 Medications

Preserve the current medication system and extend it.

New capabilities:

- Medication inventory.
- Remaining quantity.
- Refill prediction.
- Prescription expiry.
- Medicine batch tracking.
- Missed-dose analytics.
- Medication history.
- Caregiver reminders.
- Multiple medication schedules.
- Medication reconciliation.

The existing dose workflow remains authoritative. A reminder, AI interaction or phone call must never automatically mark a dose as taken.

## 3.4 AI Health

Create a dedicated AI workspace.

Capabilities:

- Personal health assistant.
- Medical document explanations.
- Laboratory report explanations.
- Historical health comparisons.
- Medication history summaries.
- Appointment preparation.
- Medical record summarization.
- General health education.
- Evidence and citation inspection.

AI should have explicit context permissions and show which records it accessed. The existing `chat_context_access_logs` and `ai_evidence_items` tables are the basis for this.

## 3.5 Care Network

Bring together:

- Doctors.
- Hospitals.
- Pharmacies.
- Appointment requests.
- Consultation history.
- Family caregivers.
- Medical sharing.
- Pharmacy stock information.

Provider data must include its source, verification status and freshness (existing `provider_sources`, `pharmacy_inventory_snapshots`).

Do not claim real-time availability without a live provider integration.

## 3.6 Emergency

Dedicated emergency interface:

- Emergency contact button.
- India emergency number 112.
- Patient emergency summary.
- Blood group and recorded allergies.
- Current medication information.
- Emergency contact details.
- Optional location sharing.
- An ambulance integration interface. In V3 this is simulation only; real dispatch is deferred until there is an operational partner (§20).

The interface must clearly distinguish a real provider-confirmed dispatch from a demonstration simulation.

# 4. New V3 feature specifications

## 4.1 Unified Health Timeline

**Priority: P0**

Create a single timeline combining events from existing modules.

Supported events:

- Condition added or updated.
- Allergy recorded.
- Prescription created.
- Medication started or discontinued.
- Dose taken or skipped.
- Laboratory report uploaded.
- Laboratory observation recorded.
- Medical document uploaded.
- Appointment requested or completed.
- Emergency event.
- Caregiver access granted or revoked.

Features:

- Chronological display.
- Date-range filtering.
- Category filtering.
- Search.
- Document preview.
- Exportable timeline.
- Family-member filtering.

Use existing database records as the primary source. Build the timeline as a read-side query (a `UNION ALL` across source tables, or a database view) inside the `timeline/` service. Do not duplicate every existing event into another table unnecessarily (see §6.1 on `health_events`).

## 4.2 Advanced Medical Document Intelligence

**Priority: P0**

Upgrade the current scan-to-fill functionality (`docs/SCAN_TO_FILL.md`).

Supported document types:

- Prescriptions.
- Blood test reports.
- Diagnostic reports.
- Discharge summaries.
- Medical certificates.
- Imaging reports.
- Other medical documents.

Workflow:

1. Upload or photograph a document.
2. Validate file type and size.
3. Compute a SHA-256 content hash. If the same patient already has a document with the same hash, show the existing document and ask whether to continue instead of creating a silent duplicate.
4. Scan for malware.
5. Extract text using an OCR adapter.
6. Identify document category.
7. Extract structured fields.
8. Display a review screen.
9. Allow the patient to correct fields.
10. Confirm and save.
11. Preserve the original document.

Extraction fields:

- Patient name.
- Doctor name.
- Hospital or laboratory.
- Document date.
- Medicine name.
- Strength.
- Dosage instructions as written.
- Test name.
- Result.
- Unit.
- Reference range.
- Reported diagnosis or clinical notes.

Never convert an OCR result into confirmed clinical information without user review.

OCR accuracy on Hindi and Odia documents is a known risk (§17). The review screen is the safety control, not OCR accuracy.

## 4.3 Personal Health Intelligence

**Priority: P1**

Upgrade the existing assistant from a basic conversation interface into a context-aware personal health assistant.

Example questions:

- What are my latest laboratory results?
- How have my recorded test results changed?
- Summarize my current medications.
- Prepare a summary for my next appointment.
- Which reports should I bring to my doctor?
- Explain the terms used in this report.
- Show my medication history over the last six months.

Requirements:

- Retrieval based on authorized patient records.
- Record-level source references.
- Date and verification status.
- Missing-data detection.
- Conflicting-record detection.
- Comparable-unit validation (§15.5).
- Explicit uncertainty.
- Context selection.
- User consent (§15.4).
- AI provider fallback.
- Response validation.

Introduce separate modes:

**Records mode:** Only explains retrieved patient information.

**Education mode:** Answers general health-literacy questions using approved references.

**Document mode:** Explains uploaded documents after processing and review.

**Preparation mode:** Generates appointment summaries and questions for the doctor.

Do not allow the model to autonomously diagnose, prescribe or alter medication schedules.

## 4.4 Family Health Management

**Priority: P1**

Introduce family profiles and delegated access.

A primary account holder should be able to manage multiple authorized profiles.

Capabilities:

- Add family member.
- Invite family member.
- Link an existing account.
- Request access.
- Accept or reject access.
- Configure permissions.
- Revoke permissions.
- View authorized health information.
- Manage permitted medication reminders.

Permission levels:

| Permission | Example |
|---|---|
| View profile | Basic health information |
| View records | Reports and documents |
| Manage medications | Add or update medication records |
| Manage reminders | Configure reminder preferences |
| View appointments | Appointment information |
| Emergency access | Minimum necessary emergency summary |

Family relationships must not automatically grant access to health information.

Every delegated action must identify the acting user.

### 4.4.1 Dependent and guardian workflow

- A **dependent profile** is a patient profile with no login of its own, managed by one or more guardians.
- The guardian declares the relationship and confirms that they have authority to manage the dependent's health information. Record the declaration (who, when, text version) in the consent ledger (§15.4). V3 does not verify guardianship documents; say so in the UI.
- A dependent profile stores a date of birth. When the dependent reaches **18 years of age** (the threshold is configurable; get legal review before relying on it, §11.5):
  1. The guardian and the dependent (if an email is on file) are notified 30 days in advance.
  2. On the date, guardian grants are reduced to *view profile* and *emergency access* until the dependent claims the profile.
  3. The dependent claims the profile by creating or linking an account. Claiming makes them the owner; existing guardian grants become ordinary caregiver grants that the new owner can keep or revoke.
  4. Guardians cannot block or delay the transfer.
- A dependent profile can have more than one guardian. Each guardian's actions are logged under their own user id.

## 4.5 Medication Intelligence

**Priority: P1**

Extend the existing medication and supply modules.

New features:

- Inventory consumption tracking.
- Refill prediction.
- Low-stock warnings.
- Medication adherence analytics.
- Prescription expiry.
- Medication history.
- Medicine reconciliation.
- Caregiver notification preferences.
- Medicine purchase history.

Inventory prediction:

`Estimated remaining quantity = recorded quantity - explicitly logged consumption`

Prediction should account for the prescribed schedule, but must not assume that a patient took an unconfirmed dose.

Never generate an automatic prescription or substitution.

## 4.6 Wearable and Health Device Integration

**Priority: P2**

Add an integration layer for:

- Android Health Connect.
- Compatible wearable devices.
- Blood pressure monitors.
- Glucose monitors.
- Supported activity trackers.

Potential measurements:

- Heart rate.
- Steps.
- Activity.
- Sleep.
- Weight.
- Blood pressure.
- Blood glucose.

Requirements:

- Explicit device connection.
- Permission management.
- Source identification.
- Timestamp and timezone.
- Duplicate detection.
- Imported versus manually entered status.
- Device disconnection.
- Data synchronization status.

Android Health Connect should be the first wearable integration.

Do not assume that all devices expose the same measurements.

**Naming:** the backend module is `health_devices/` and the API is `/api/v1/health-devices`. The names `devices` (table) and `/api/v1/devices` (routes) already belong to push-token registration in `calls/` and must not be reused.

## 4.7 Appointment Management

**Priority: P1**

Upgrade the current appointment-request functionality. Appointments already exist in `discovery/` (table `appointments`; routes `POST/GET /appointments`, `GET /appointments/{id}`, `POST /appointments/{id}/cancel`, `POST /appointments/{id}/provider-response`).

Capabilities:

- Appointment requests.
- Appointment status.
- Consultation history.
- Appointment reminders.
- Doctor information.
- Consultation notes.
- Follow-up reminders.
- Uploaded consultation documents.

Appointment states:

`requested → confirmed → completed`

Additional states:

`rejected`, `cancelled`, `rescheduled`, `no_show`

Real appointment confirmation requires a connected provider or an authorized administrator acting on the provider's response. The existing `provider-response` route remains the confirmation path (§7.5).

## 4.8 Healthcare Analytics

**Priority: P2**

Create a health analytics section.

Features:

- Historical laboratory results.
- Comparable test trends.
- Weight history.
- Blood pressure history.
- Glucose history.
- Medication adherence.
- Activity trends.
- Health document history.

Charts must include units, dates, data source and reference ranges where available.

Do not create unsupported disease-risk predictions.

## 4.9 Multilingual Voice Assistant

**Priority: P2**

Extend the existing voice functionality.

Languages:

- English.
- Hindi.
- Odia.

Capabilities:

- Voice questions.
- Spoken answers.
- Voice navigation.
- Medication reminder narration.
- Voice-assisted document workflows.
- Accessibility commands.

Voice-based changes to medical records must always require explicit confirmation.

Voice recognition should remain optional.

# 5. Technical architecture

## 5.1 Architecture decision

Continue with a modular monolith.

Do not split the backend into microservices in V3.

Recommended architecture:

```text
                 WEB APPLICATION
                 Next.js / React
                        |
                        |
                 HTTPS REST API
                        |
                 FASTAPI BACKEND
                        |
        +---------------+----------------+
        |               |                |
     Identity        Healthcare        AI Engine
        |               |                |
        |         +-----+------+         |
        |         |     |      |         |
        |       Records Meds  Safety     |
        |         |     |      |         |
        |         +-----+------+         |
        |               |                |
        +---------------+----------------+
                        |
                 PostgreSQL 16
                        |
              Redis / Job Queue   (new in V3)
                        |
                Background Worker
                        |
        +---------------+----------------+
        |               |                |
       OCR          Notifications       AI Providers
        |               |                |
        +---------------+----------------+
                        |
               Private Object Storage
```

Android communicates with the same FastAPI backend.

## 5.2 Technology stack

| Layer | Technology | Status in repository |
|---|---|---|
| Web | Next.js 15+ | Existing (15.5) |
| Frontend | React + TypeScript | Existing (React 19) |
| Styling | Tailwind CSS | Existing (3.4) |
| UI components | Existing design system + 21st.dev-inspired components | Existing |
| Mobile | Expo + React Native | Existing |
| Backend | FastAPI | Existing |
| Validation | Pydantic | Existing |
| ORM | SQLAlchemy | Existing |
| Migrations | Alembic | Existing (head `0013_security_center`) |
| Database | PostgreSQL 16 | Existing |
| Cache | Redis | **New** — not in `requirements.txt` or either compose file |
| Background jobs | Redis-backed queue | **New** — today a custom worker (`calls/worker.py` and the compose `worker` service) |
| AI | Provider-neutral adapter | Existing provider chain |
| OCR | Tesseract initially, replaceable OCR adapter | Existing scan-to-fill |
| File storage | Private OCI Object Storage or compatible storage | Today a local `uploads` volume |
| Notifications | Email, FCM and supported push providers | Existing |
| Observability | OpenTelemetry + structured logs (§15.1) | **New** |
| Deployment | Docker Compose | Existing |
| CI/CD | GitHub Actions | Existing — `.github/workflows/ci.yml` (lint, tests on PostgreSQL, bandit, `alembic check`, pip-audit, web build, gitleaks) and `deploy.yml` (build, push to GHCR, deploy over SSH) |
| Reverse proxy | Existing Nginx setup | Existing |

Use the existing project stack wherever possible. Avoid replacing working libraries without a measurable reason.

### 5.2.1 Job queue decision

Redis and the job queue are new infrastructure and must be added deliberately in Phase 0/1, not assumed.

- **Default choice: Celery with a Redis broker,** for its built-in retry and backoff, scheduled tasks (beat), result tracking and documentation.
- **Alternative:** arq (async, lighter, fits FastAPI's async code). Choose it only if Celery's sync worker model causes real friction with the existing async services.
- Record the final choice and its reason in `docs/ARCHITECTURE.md` before Phase 1 ends.
- Migrate the existing custom worker's jobs (reminder calls, reminder notifications) onto the queue one at a time, behind a feature flag (§15.2), keeping the old path until the new one has run in production without defects.
- Replace `core/ratelimit.py`'s `InMemoryRateLimiter` with a Redis-backed limiter with the same interface, so rate limits hold across multiple backend processes.

## 5.3 Backend module structure

Retain existing modules and introduce new boundaries.

```text
backend/app/
    # existing
    core/
    api/
    identity/
    patients/
    records/
    medications/
    safety/
    assistant/
    discovery/
    nutrition/
    sharing/
    emergency/
    calls/            # reminder calls: push devices, WebRTC signaling, TTS, worker
    feedback/
    admin/
    audit/

    # new in V3
    family/
    timeline/
    appointments/     # see note below
    integrations/
    health_devices/   # wearables / Health Connect (not "devices": name taken by calls/)
    analytics/
    documents/
    notifications/
    workers/
```

Notes:

- **`calls/` and `workers/`:** `workers/` hosts the shared queue setup and job registry. `calls/` keeps its domain logic; its scheduling loop moves onto the queue as a registered job. Do not move or rename `calls/` in V3.
- **`notifications/`:** wraps the existing `notifications` table and delivery code (currently under `medications/`) behind a service interface, then adds preferences and delivery tracking. Existing callers move to the service; the table is not replaced.
- **`appointments/`:** the appointment model and routes currently live in `discovery/`. Either extend them in place, or move them to `appointments/` while keeping every existing route path and response shape working. Do not run two appointment implementations at once.

Each module should contain:

- models.py
- schemas.py
- router.py
- service.py
- repository.py where needed
- tests/

Keep cross-module communication through service interfaces.

Do not put all business logic inside API route handlers.

# 6. Database V3 specification

Continue using PostgreSQL and Alembic.

The migration head was `0011_reminder_calls` when this was written; it is now `0013_security_center`.

The next migration should be additive and should not drop or rename existing tables without a separately planned compatibility migration.

## 6.1 New database entities

### Family and delegation

`family_groups`

- id
- owner_user_id
- name
- created_at
- status

`family_members`

- id
- family_group_id
- patient_id
- relationship
- display_name
- date_of_birth (dependents only; drives §4.4.1)
- is_dependent
- created_at
- status

`caregiver_grants`

- id
- patient_id
- caregiver_user_id
- permissions JSONB
- granted_by
- expires_at
- revoked_at
- created_at

`caregiver_access_logs`

- id
- patient_id
- actor_user_id
- resource_type
- resource_id
- action
- created_at

### Health timeline

`health_events` — **deferred.** Do not create it in V3.0.

The timeline is derived from existing tables at read time (§4.1). Create `health_events` only if one of these is measured, not assumed:

- the derived timeline misses the performance target in §15.10, or
- an event must be kept unchanged even after its source record is edited or soft-deleted.

If it is created, it has these columns:

- id
- patient_id
- event_type
- source_module
- source_record_id
- event_date
- summary
- verification_status
- created_at

### Document intelligence

`document_processing_jobs`

- id
- patient_id
- document_id
- processing_status
- ocr_provider
- extracted_fields JSONB
- error_code
- created_at
- completed_at

`document_extraction_reviews`

- id
- job_id
- reviewer_user_id
- corrected_fields JSONB
- review_status
- reviewed_at

Add to the existing `health_records` table:

- content_sha256 (indexed with the patient id, for §4.2 duplicate detection; not unique, because the user may choose to keep a duplicate)

### Wearable integration

`connected_health_devices` (not `connected_devices`, to avoid confusion with the existing `devices` table)

- id
- patient_id
- provider
- external_device_id
- connection_status
- permissions JSONB
- last_sync_at
- created_at

`health_device_sync_jobs`

- id
- connected_health_device_id
- sync_status
- started_at
- completed_at
- error_code

Imported measurements should use the existing `lab_results` model, or the vitals fields on the patient profile, wherever compatible.

Add source/device references rather than creating a parallel clinical measurement system.

### Appointment enhancements

Extend the existing `appointments` table with:

- provider_reference
- confirmed_at
- completed_at
- rescheduled_from
- consultation_summary_id

Introduce `consultation_notes`:

- id
- appointment_id
- patient_id
- author_user_id
- note
- visibility
- created_at

### Notifications

Extend the existing notification architecture (table `notifications`) with:

`notification_preferences`

- id
- user_id
- channel
- category
- enabled
- quiet_hours
- timezone

`notification_deliveries`

- id
- notification_id
- channel
- delivery_status
- attempts
- provider_reference
- last_attempt_at
- delivered_at

### Security

Extend the existing `sessions` table (model `SessionRecord`) with:

- device_name
- device_platform
- last_seen_at

(`revoked_at` already exists.)

`mfa_credentials`

- id
- user_id
- method
- secret_reference
- enabled_at
- revoked_at

`mfa_recovery_codes`

- id
- user_id
- code_hash
- used_at
- created_at

Never store unencrypted MFA secrets.

### Consent

Extend the existing `user_consents` ledger instead of adding a new table. See §15.4.

### Synthetic data

Add `is_synthetic boolean not null default false` to `users`. See §15.9.

### Feature flags

`feature_flags` (only if flags need to change without a redeploy; see §15.2)

- key (primary key)
- enabled
- rollout JSONB (for example an allowlist of user ids)
- updated_by
- updated_at

## 6.2 Existing entities to reuse

Do not create duplicate tables for the existing entities below. These are the actual table names in the repository; V3.0 of this specification listed some that do not exist.

| Concept | Existing table(s) |
|---|---|
| Users, auth | `users`, `sessions`, `oauth_accounts`, `otp_challenges` |
| Consent | `user_consents` |
| Patient profile, vitals, blood group | `patient_profiles` |
| Conditions, allergies | `patient_conditions`, `patient_allergies` |
| Emergency | `emergency_contacts`, `emergency_settings`, `emergency_simulations` |
| Medical documents | `health_records` |
| Laboratory results | `lab_results` |
| Medicine reference data | `medicines`, `active_ingredients`, `medicine_ingredients`, `ingredient_effects`, `medicine_prices` |
| Prescriptions and medications | `prescriptions`, `medications` |
| Schedules and doses | `medication_schedules`, `dose_logs` |
| Supply, batch, expiry | `medication_supplies` |
| Interaction rules | `safety_rules` |
| Adverse events | `adverse_event_reports` |
| Reminders | `notifications`, `reminder_calls` |
| Push devices | `devices` |
| Assistant | `chat_sessions`, `chat_messages`, `chat_context_access_logs`, `ai_evidence_items` |
| Sharing | `share_grants`, `share_access_challenges`, `share_access_logs` |
| Discovery | `doctors`, `doctor_credentials`, `pharmacies`, `pharmacy_inventory_snapshots`, `appointments`, `provider_sources` |
| Nutrition | `diet_preferences`, `diet_plans` |
| Reference provenance | `reference_sources` |
| Feedback | `feedback` |
| Audit | `audit_logs` |

There is no separate vitals table, no `medication_requests`/`medication_statements` split and no separate `lab_reports`/`lab_observations` pair. Do not add them to match a standard such as FHIR; map to FHIR at the export boundary instead (§15.6).

Extend existing models through Alembic migrations.

## 6.3 Database rules

- UUID identifiers for externally exposed resources.
- Foreign-key constraints.
- Appropriate indexes on patient_id and created_at.
- Unique constraints for idempotency.
- Timezone-aware timestamps.
- Decimal values for clinical measurements and money.
- Explicit units, using UCUM codes for new measurement columns (§15.5).
- Source and verification metadata.
- Soft removal for clinical history.
- Append-only audit records.
- Encryption for sensitive secrets.
- Retention and deletion policies.

Use JSONB for genuinely variable metadata, not as a replacement for relational modelling.

### 6.4 Migration testing

Every new migration must:

1. Upgrade cleanly from `0011_reminder_calls` on a database containing representative synthetic data.
2. Downgrade cleanly, or document in the migration file why it cannot.
3. Pass a test that runs upgrade → downgrade → upgrade in CI.

# 7. API V3 specification

Preserve the existing `/api/v1` prefix and existing endpoints.

Introduce new endpoints without breaking current clients (§15.3).

## 7.1 Timeline

```http
GET /api/v1/timeline
GET /api/v1/timeline/{event_id}
```

Filters:

- from
- to
- category
- source
- patient_profile_id
- page
- limit

Because events are derived (§4.1), `event_id` is a composite reference of the form `{source_module}:{source_record_id}`, not a row id.

## 7.2 Document intelligence

```http
POST /api/v1/documents/process
GET  /api/v1/documents/jobs/{job_id}
GET  /api/v1/documents/{id}/extractions
POST /api/v1/documents/{id}/review
POST /api/v1/documents/{id}/confirm
```

Processing must be asynchronous.

## 7.3 Family management

```http
POST   /api/v1/family/groups
GET    /api/v1/family/groups
POST   /api/v1/family/invitations
POST   /api/v1/family/invitations/{id}/accept
GET    /api/v1/family/members
GET    /api/v1/family/grants
POST   /api/v1/family/grants
DELETE /api/v1/family/grants/{id}
GET    /api/v1/family/access-logs
POST   /api/v1/family/members/{id}/claim     # dependent claims own profile (§4.4.1)
```

All operations require ownership and permission checks.

## 7.4 Health devices

```http
GET    /api/v1/health-devices
POST   /api/v1/health-devices/connect
POST   /api/v1/health-devices/{id}/sync
GET    /api/v1/health-devices/{id}/status
DELETE /api/v1/health-devices/{id}
```

`/api/v1/devices` is the existing push-device registration API and is unchanged.

Use OAuth or supported device authorization mechanisms where applicable.

## 7.5 Appointment enhancements

Existing routes (keep unchanged):

```http
GET  /api/v1/appointments
POST /api/v1/appointments
GET  /api/v1/appointments/{id}
POST /api/v1/appointments/{id}/cancel
POST /api/v1/appointments/{id}/provider-response
```

New routes:

```http
POST /api/v1/appointments/{id}/reschedule
POST /api/v1/appointments/{id}/complete
GET  /api/v1/appointments/{id}/notes
POST /api/v1/appointments/{id}/notes
```

Confirmation and rejection continue to go through `provider-response`. Do not add a separate `/confirm` route that duplicates it.

Only authorized actors can confirm or complete provider appointments.

## 7.6 Health analytics

```http
GET /api/v1/analytics/overview
GET /api/v1/analytics/labs
GET /api/v1/analytics/vitals
GET /api/v1/analytics/medication-adherence
GET /api/v1/analytics/activity
```

Every analytics response must contain the relevant source, date range and data coverage.

## 7.7 Security and sessions

```http
GET    /api/v1/security/sessions
DELETE /api/v1/security/sessions/{id}
POST   /api/v1/security/mfa/setup
POST   /api/v1/security/mfa/verify
POST   /api/v1/security/mfa/disable
POST   /api/v1/security/mfa/recovery-codes   # regenerate; invalidates old codes
GET    /api/v1/security/activity
GET    /api/v1/security/data-export
POST   /api/v1/security/data-deletion
```

MFA setup must include secure recovery procedures: one-time recovery codes shown once, stored hashed, and a re-authentication step before disabling MFA or regenerating codes.

## 7.8 API conventions

All endpoints must follow the existing API conventions:

- Pydantic validation.
- Consistent error responses using the existing envelope in `core/errors.py`: `{"error": {"code", "message", "request_id", "details?"}}`, with codes from the catalogue in §15.8.
- Pagination.
- Authorization dependencies.
- Audit events.
- Rate limiting.
- Idempotency for sensitive operations (an `Idempotency-Key` request header, stored with the result for 24 hours).
- OpenAPI documentation.
- Additive-only response changes (§15.3).

Do not expose patient ownership IDs as trusted client-controlled parameters.

# 8. AI architecture V3

AI is one of the most important parts of MediCare 360, but it must be implemented with strict boundaries.

## 8.1 AI orchestration

Create a central orchestration service.

Responsibilities:

1. Authenticate the user.
2. Determine the active patient profile.
3. Validate consent (§15.4).
4. Classify the request.
5. Select authorized context.
6. Retrieve relevant records.
7. Normalize units and timestamps (§15.5, §15.7).
8. Build an evidence package.
9. Select the configured provider.
10. Validate the generated response.
11. Return citations and limitations.
12. Record an appropriate audit event (existing `chat_context_access_logs`).

## 8.2 AI provider management

Preserve the existing provider adapters (`docs/AI_CONFIGURATION.md`, migration `0009_ai_provider_chain`).

Support the configured providers already implemented in the repository, including the existing provider-chain mechanism.

Add:

- Provider health monitoring.
- Request timeout.
- Retry policy.
- Cost estimation and usage tracking.
- Model configuration.
- Provider-specific data disclosure.
- Response evaluation.
- Failure fallback.
- Rate limits.
- Admin configuration.
- A monthly cost ceiling per provider; on reaching it, fall back to the next provider or to the evidence-only response (§17).

The AI provider must never receive database credentials or arbitrary SQL access.

## 8.3 AI security

- **Disable prototype open mode by default.** Today `core/config.py` sets `assistant_open_mode: bool = True`. Change the default to `False` in Phase 0 (§16).
- Use evidence-only behaviour as the safe default.
- Treat uploaded document content as untrusted.
- Prevent prompt injection from becoming an instruction.
- Validate citations.
- Reject unsupported numerical claims.
- Minimize external data disclosure.
- Record which provider receives patient information.
- Keep clinical safety logic outside the model.

## 8.4 AI evaluation

Create a test dataset using synthetic patients (§15.9).

Evaluate:

- Unsupported medical claims.
- Incorrect citations.
- Incorrect lab comparisons.
- Missing-data handling.
- Prompt injection.
- Cross-patient data leakage.
- Medication modification requests.
- Emergency symptom escalation.
- Provider outage behaviour.

A successful API response is not proof of a clinically correct answer.

# 9. Web UI/UX redesign

The current application already has a reusable component system, sidebar, navigation, dashboard widgets, cards, forms and mobile navigation.

V3 should modernize this foundation instead of replacing it blindly. Visual detail lives in `02-UI-UX-AND-FRONTEND-SPEC.md`.

## 9.1 Design direction

Visual inspiration:

- Vercel dashboard simplicity.
- Linear-style navigation and organization.
- Modern healthcare dashboards.
- 21st.dev component patterns.
- Clean, accessible typography.
- Minimal unnecessary decoration.

Suggested visual system:

- Primary: deep medical navy.
- Accent: teal or emerald.
- Background: soft neutral.
- Cards: white or subtle tinted surfaces.
- Borders: light neutral.
- Status colors: consistent and accessible.

Avoid excessive gradients, oversized cards, too many dashboard widgets and unnecessary animations.

## 9.2 Web layout

Desktop:

```text
+------------------------------------------------------+
| Logo       Search              Notifications Profile |
+-------------+----------------------------------------+
|             |                                        |
| Home        |  Dashboard                              |
|             |                                        |
| My Health   |  Health summary                         |
|             |                                        |
| Medicines   |  Medication reminders                   |
|             |                                        |
| AI Health   |  Recent health timeline                 |
|             |                                        |
| Care        |  Appointments                           |
|             |                                        |
| Emergency   |  Recent reports                         |
|             |                                        |
| Settings    |                                        |
+-------------+----------------------------------------+
```

Use a responsive sidebar on desktop and bottom navigation on smaller screens.

## 9.3 Important screens

Build or upgrade:

1. Home dashboard.
2. Unified health timeline.
3. Health profile.
4. Medical history.
5. Records library.
6. Laboratory analytics.
7. Medication inventory.
8. Medication schedule.
9. Medicine safety.
10. AI health workspace.
11. Family management.
12. Device integrations.
13. Appointment management.
14. Care discovery.
15. Emergency dashboard.
16. Security center.
17. User settings.

## 9.4 UX requirements

- Skeleton loading states.
- Empty states with meaningful actions.
- Error recovery, with messages driven by the error code catalogue (§15.8).
- Toast notifications.
- Confirmation dialogs for sensitive actions.
- Search and filtering.
- Accessible forms.
- Keyboard navigation.
- Screen-reader labels.
- Consistent page headers.
- Responsive tables and charts.
- Clear patient/profile switching.
- Synthetic (demo) accounts visibly labelled as demo data (§15.9).

Do not hide important medical information inside decorative dashboard cards.

# 10. Android V3 application

Preserve the existing Expo application until the Capacitor app has passed feature parity and real-device testing (owner decision, December 2026: [`MOBILE_ARCHITECTURE_DECISION.md`](../MOBILE_ARCHITECTURE_DECISION.md)).

The Android app must use the same backend, authorization rules and business logic as the web application.

## 10.1 Main navigation

Bottom navigation:

1. Home.
2. Health.
3. Medicines.
4. AI.
5. More.

## 10.2 New Android capabilities

- Family profile switching.
- Document camera scanning.
- Secure file viewing.
- Push notification center.
- Health Connect integration.
- Device synchronization.
- Medication inventory.
- Appointment reminders.
- Voice-first interaction.
- Emergency information.
- Biometric application unlock.
- Offline access to selected cached information.
- Forced-update screen when the installed version is below the supported minimum (§15.3).

## 10.3 Offline architecture

Support limited offline capabilities.

Allowed cached information:

- Selected patient profile.
- Previously downloaded documents.
- Medication schedules.
- Emergency contacts.
- Previously synchronized summaries.

Offline changes must be queued and synchronized carefully. Every queued write carries an idempotency key and the `updated_at` of the record it was based on; the server rejects it with `STALE_WRITE` (§15.8) if the record has changed since.

Never silently overwrite newer server-side medical records.

Sensitive local data must be encrypted, access-controlled and removable on logout or account revocation.

## 10.4 Android release requirements

- Native build testing.
- Notification permission handling.
- Push-token lifecycle.
- Background execution tests.
- Battery optimization handling.
- Camera permission handling.
- Biometric security.
- Deep-link security.
- App update compatibility (§15.3).

Reminder calls must remain optional until thoroughly tested on real devices and checked against applicable Play Store policies.

iOS is outside the V3 delivery scope; keep the backend contracts platform-neutral so it can be added later.

# 11. Security and privacy requirements

Security is a release requirement, not a later enhancement.

## 11.1 Authentication

- Argon2id password hashing.
- Secure cookie sessions for web.
- Appropriate token/session protection for Android.
- MFA, with recovery codes.
- Session revocation.
- Device management.
- Login rate limits (Redis-backed, §5.2.1).
- OTP expiration and attempt limits.
- Password reset protection.
- Secure Google OAuth.

## 11.2 Authorization

- Patient-level ownership.
- Family-level delegation.
- Doctor share permissions.
- Resource-level access checks.
- Admin permission boundaries, including break-glass access (§13.1).
- Immediate grant revocation.

Test every parameterized resource endpoint for IDOR. Extend the existing `test_authorization_matrix.py` and `test_ownership.py` rather than starting new suites.

## 11.3 File security

- Malware scanning.
- File signature validation.
- Upload size limits.
- Private object storage.
- Random object keys.
- Short-lived authorized downloads.
- Safe file processing.
- No public medical document buckets.

## 11.4 Infrastructure

- Redis-backed distributed rate limiting.
- Database backups.
- Restore testing.
- TLS.
- Security headers.
- Secret rotation.
- Dependency scanning.
- Container scanning.
- Monitoring and alerting (§15.1).
- Structured logs without patient medical content (§15.1).

## 11.5 Privacy

Implement:

- Consent management (§15.4).
- Data export (§15.6).
- Data deletion requests.
- Data retention rules.
- External provider disclosure.
- Access history.
- Caregiver access revocation.
- Security activity history.

Review applicable Indian data protection, healthcare and medical-software obligations with qualified professionals before using real patient records. This includes the age of majority and guardian consent rules used in §4.4.1.

Do not advertise legal or clinical compliance without the appropriate assessment.

# 12. Notifications and background processing

The current custom worker should evolve into a reliable job-processing system (§5.2.1).

Recommended job categories:

- Medication reminders.
- Refill reminders.
- Expiry reminders.
- Appointment reminders.
- OCR processing.
- Document processing.
- AI report generation.
- Device synchronization.
- Notification retries.
- Data export generation.
- Dependent-profile transfer notices (§4.4.1).

Requirements:

- Redis-backed queue.
- Idempotency keys.
- Retry with exponential backoff.
- Dead-letter handling.
- Delivery tracking.
- Job status.
- Failure monitoring.
- Timezone-aware scheduling (§15.7).

A notification being delivered must never mean that a medical action was completed.

# 13. Administration dashboard V3

Preserve the existing admin console and extend it.

New sections:

**Overview**
- User statistics (excluding synthetic accounts, §15.9).
- System status.
- Job queue health.
- Storage usage.
- Provider health.
- Notification delivery.

**Reference management**
- Medicines.
- Ingredients.
- Interaction rules.
- Data sources.
- Verification status.

**AI management**
- Configured providers.
- Model configuration.
- Usage tracking and cost against ceiling.
- Failure statistics.
- Evaluation results.

**Platform management**
- Accounts.
- Feedback.
- Audit events.
- Security incidents.
- Integration health.
- Feature flags (§15.2).

**Data governance**
- Consent statistics.
- Data retention workflows.
- Export requests.
- Deletion requests.

Administrators must not receive unrestricted access to patient medical records merely because they have an admin role.

## 13.1 Break-glass access

When an administrator genuinely needs to see a patient's medical records (for example, to investigate a reported data error the patient has asked them to fix):

1. The administrator requests access to **one patient**, choosing a scope (profile, records, medications) and entering a written reason. Free text is required; a dropdown alone is not enough.
2. Access lasts at most **60 minutes** and cannot be extended. A new request needs a new reason.
3. Every grant and every record viewed during it is written to `audit_logs` with the reason.
4. The patient can see break-glass access in their access history (§11.5). A notification is sent to the patient unless the reason is flagged as a security investigation, and that flag is itself audited.
5. Break-glass access is read-only. Administrators cannot edit clinical data through it.
6. A periodic report of all break-glass use is visible in the admin overview.

# 14. Testing strategy

V3 requires a proper automated testing structure. The repository already has backend tests in `backend/tests/` and web tests with Vitest, Testing Library and axe; extend these.

## Backend

- Unit tests.
- API integration tests.
- PostgreSQL migration tests (§6.4).
- Authorization tests.
- IDOR tests.
- Session tests.
- Consent tests.
- Worker tests.
- AI evaluation tests.
- File upload tests.
- Error-code contract tests (every new code in §15.8 has at least one test that produces it).

## Web

- Component tests.
- Form validation tests.
- Accessibility tests.
- API client tests.
- Playwright end-to-end tests.

## Android

- TypeScript type checking.
- Authentication tests.
- Navigation tests.
- Offline synchronization tests.
- Notification tests.
- Device integration tests.
- Real-device reminder tests.
- Minimum-version / forced-update tests.

## Infrastructure

- Docker Compose smoke tests.
- Database restoration tests.
- Deployment tests.
- Container health checks.
- Dependency scanning.
- Load testing against the targets in §15.10.

Every new feature must include backend, frontend and database tests where applicable.

# 15. Cross-cutting engineering requirements

## 15.1 Observability

The repository already has structured JSON logging with a request id (`core/logging.py`, `request_id_ctx`) and returns `request_id` in error bodies. Build on that.

- **Tracing:** add OpenTelemetry instrumentation for FastAPI, SQLAlchemy, outbound HTTP (AI providers, OCR, push) and queue jobs. Carry the request id into every job enqueued during a request, so one id links the API call, the background job and the AI provider call.
- **Metrics:** at minimum, request rate, error rate and latency per route; queue depth, job failures and dead-letter count; AI provider latency, error rate and cost; notification delivery success rate.
- **Exporter:** OTLP to whatever backend fits the OCI VM's resources. A self-hosted Grafana stack or a hosted free tier are both acceptable; record the choice.
- **Alerts:** at minimum on API error rate, dead-letter growth, backup failure, disk usage over 80% and certificate expiry.

**Log content policy:**

- Never log: request or response bodies for clinical routes, document text, OCR output, AI prompts or completions, lab values, medication names, diagnoses, free-text notes, passwords, tokens, OTPs or MFA secrets.
- Allowed: user id, patient id, resource type and id, route, status code, error code, durations, request id.
- Enforce this with a logging filter that drops or redacts known sensitive keys, and a test that sends a clinical request and asserts that no clinical value appears in captured logs.
- The same policy applies to span attributes in tracing.

## 15.2 Feature flags and rollout

Every new V3 module ships behind a flag so unfinished phases can be merged to `main` and deployed switched off.

- **Simple flags:** environment variables read by `core/config.py` (`FEATURE_FAMILY=false`, `FEATURE_TIMELINE=false`, …). This is the default.
- **Runtime flags:** only if a flag must change without a redeploy, use the `feature_flags` table (§6.1), cached briefly and editable from the admin console.
- When a flag is off, the module's routes return `FEATURE_DISABLED` (§15.8) and the web and Android clients hide the entry points. Clients learn which flags are on from a `GET /api/v1/meta/features` endpoint.
- Remove a flag once its feature has been switched on in production for one full release without problems. Flags are not permanent configuration.
- Safety defaults such as `assistant_open_mode` are settings, not feature flags, and are not removed.

## 15.3 API versioning and client compatibility

Installed Android builds keep calling the API long after the backend changes.

- **Additive-only rule:** within `/api/v1`, never remove a response field, change its type or meaning, make an optional request field required, or narrow an accepted enum. New fields and new enum values are allowed; clients must ignore unknown fields and handle unknown enum values with a generic fallback.
- **Breaking changes** need a new route or a `/api/v2` prefix, with the old one kept until the minimum supported app version no longer uses it.
- **Minimum client version:** clients send `X-Client-Platform` and `X-Client-Version`. `GET /api/v1/meta/client-config` returns `min_supported_version` and `latest_version` per platform. Below the minimum, the API returns `CLIENT_UPGRADE_REQUIRED` (HTTP 426) on everything except auth and meta routes, and the app shows a forced-update screen. Between minimum and latest, the app shows a dismissible update prompt.
- **Contract tests:** generate the OpenAPI schema in CI and fail the build if a change breaks the additive-only rule compared to the last release (for example with `oasdiff`).

## 15.4 Consent model

Consent already exists as an append-only ledger: `user_consents` (`user_id`, `consent_type`, `policy_version`, `granted`, `recorded_at`), with routes `GET /consents` and `PUT /consents/{consent_type}`. The current state is the latest row per `consent_type`. Keep this design and extend it.

Add columns:

- `patient_id` (nullable) — for consent given about a specific patient profile, e.g. a guardian consenting for a dependent.
- `actor_user_id` — who recorded it, if different from `user_id` (guardian, delegated caregiver).
- `scope` JSONB (nullable) — extra detail where a type needs it, e.g. which AI provider, which caregiver grant.
- `source` — `web`, `android`, `voice`, `admin`.
- `consent_text_hash` — hash of the exact text the user saw, alongside `policy_version`.

V3 consent types (in addition to any already in use):

| `consent_type` | Covers | Required before |
|---|---|---|
| `ai_records_context` | Assistant may read the patient's records | Records, document and preparation modes (§4.3) |
| `ai_external_provider` | Patient data may be sent to an external AI provider; `scope` names the provider | Any call to that provider containing patient data |
| `caregiver_grant` | Patient agrees to a specific caregiver grant | Activating the grant |
| `guardian_declaration` | Guardian declares authority over a dependent | Creating a dependent profile |
| `health_device_import` | Importing data from a connected health device | First sync |
| `location_sharing` | Sharing location in emergency flows | Sending location |

Rules:

- Withdrawal is a new row with `granted = false`; nothing is updated or deleted.
- Withdrawal takes effect immediately for new requests. Data already processed is not recalled, and the UI says so.
- A change of `policy_version` for a type re-prompts the user before the next action that needs it.
- Consent checks run in the service layer, not only in the UI. A missing or withdrawn consent returns `CONSENT_REQUIRED` (§15.8) with the `consent_type` in `details`.

## 15.5 Clinical units and coding

- **Units:** store units as UCUM codes (e.g. `mg/dL`, `mmol/L`, `10*3/uL`) on new measurement data, with the original unit text kept as written. Comparable-unit validation (§4.3) and trend charts (§4.8) only combine values whose units are identical or have a known conversion. Maintain the conversion table in reference data with its source, and cover every conversion with a unit test.
- **Lab codes:** add an optional LOINC code to `lab_results`. Map the common tests first (complete blood count components, lipid panel, HbA1c, fasting glucose, creatinine, TSH and similar). Unmapped tests still work, compared by normalized name and unit only, and labelled as such.
- **Medicines:** keep the existing `medicines` / `active_ingredients` model as the source of truth. Do not adopt an external drug-coding system in V3.
- **No silent conversion:** when a value is converted for display or comparison, show the original value and unit alongside it.

## 15.6 Data export and interoperability

- **Export format (`GET /api/v1/security/data-export`):** a ZIP generated asynchronously (§12) containing:
  - `export.json` — all of the user's data in the API's own schemas, with a schema version.
  - `fhir/bundle.json` — a FHIR R4 `Bundle` of type `collection` for the parts that map cleanly (`Patient`, `Condition`, `AllergyIntolerance`, `Observation`, `MedicationStatement`, `DocumentReference`). Mark it best-effort; fields that do not map are left out and listed in `README.txt`.
  - `documents/` — the original uploaded files.
  - `README.txt` — what is included, what is not, and the export date.
- The download link is short-lived and single-use, and the export is deleted from storage after 7 days.
- **Import:** V3 imports only the documents and health-device data described in §4.2 and §4.6. FHIR import is deferred.
- **ABDM / ABHA:** India's Ayushman Bharat Digital Mission is a possible future integration. V3 makes no claim of ABDM support or compliance. The FHIR export and consent ledger are designed so that integration would not need a schema rewrite.

## 15.7 Time and timezone rules

The repository already stores timezone-aware timestamps and copies the profile's IANA timezone onto each `medication_schedules` row at creation, so changing the profile timezone never silently moves existing doses. Keep that rule and apply it everywhere:

1. **Storage:** all timestamps are stored in UTC (`timestamptz`). Wall-clock schedule times (`"08:00"`) are stored with an explicit IANA timezone.
2. **Patient-local "today":** "today", "missed", "this week" and adherence periods are computed in the patient profile's current timezone, not the server's and not the viewer's.
3. **Caregivers in another timezone:** a caregiver sees the patient's times in the patient's timezone, labelled with that zone, with the caregiver's local time as secondary text.
4. **Travel:** when the device timezone differs from the profile timezone, the app asks whether to update the profile timezone. Updating it does **not** move existing schedules; the app offers to move them, one schedule at a time or all together, as an explicit action.
5. **DST and missing times:** a scheduled time that does not exist on a given day (spring-forward) fires at the next valid minute; a time that occurs twice (fall-back) fires once, on the first occurrence. Cover this in tests even though India does not observe DST, because users may travel.
6. **Quiet hours** (§6.1 `notification_preferences`) are evaluated in the recipient's timezone.
7. **Imported device data** keeps the device's original timestamp and offset; never re-interpret it as local time.

## 15.8 Error code catalogue

Errors use the existing envelope from `core/errors.py`. Existing generic codes (`UNAUTHENTICATED`, `FORBIDDEN`, `RESOURCE_NOT_FOUND`, `METHOD_NOT_ALLOWED`, `RATE_LIMITED`, validation errors) are unchanged. Codes are `UPPER_SNAKE_CASE` and, once released, never renamed or reused for a different meaning.

New V3 codes:

| Code | HTTP | Meaning | Client behaviour |
|---|---|---|---|
| `CONSENT_REQUIRED` | 403 | A required consent is missing or withdrawn; `details` names the `consent_type` | Open the consent prompt for that type |
| `GRANT_REVOKED` | 403 | The caregiver grant used for this request has been revoked or has expired | Remove the profile from the switcher; return to own profile |
| `GRANT_PERMISSION_MISSING` | 403 | The grant exists but does not include the needed permission | Explain which permission is missing |
| `EXTRACTION_UNCONFIRMED` | 409 | Tried to use document-extracted data that has not been reviewed and confirmed | Open the review screen |
| `DUPLICATE_DOCUMENT` | 409 | Same file content already uploaded for this patient; `details` has the existing document id | Show the existing document; offer to keep both |
| `DOCUMENT_PROCESSING` | 409 | Job still running | Poll job status |
| `MALWARE_DETECTED` | 422 | Upload rejected by the malware scanner | Explain; do not offer a retry of the same file |
| `UNSUPPORTED_FILE_TYPE` | 415 | File signature not on the allow-list | List accepted types |
| `PROVIDER_UNAVAILABLE` | 503 | All configured AI/OCR/external providers failed or are over budget | Show the evidence-only result if present; offer retry later |
| `AI_RESPONSE_REJECTED` | 502 | The model's answer failed validation (unsupported claim, bad citation) | Show the evidence without an AI summary |
| `MFA_REQUIRED` | 401 | Password accepted; MFA step needed | Show the MFA prompt |
| `MFA_INVALID` | 401 | Wrong or expired MFA code | Let the user retry; rate-limited |
| `REAUTH_REQUIRED` | 401 | Sensitive action needs recent re-authentication | Prompt for password/MFA, then retry |
| `STALE_WRITE` | 409 | Offline or concurrent edit based on an outdated version | Show both versions; let the user choose |
| `IDEMPOTENCY_CONFLICT` | 409 | Same `Idempotency-Key` sent with a different request body | Treat as a client bug; log it |
| `APPOINTMENT_STATE_INVALID` | 409 | Transition not allowed from the current state | Refresh the appointment |
| `HEALTH_DEVICE_DISCONNECTED` | 409 | Sync requested for a disconnected or revoked device | Offer reconnect |
| `FEATURE_DISABLED` | 404 | Route belongs to a feature flag that is off | Hide the entry point |
| `CLIENT_UPGRADE_REQUIRED` | 426 | Client version below the supported minimum | Show the forced-update screen |

Keep the catalogue in one backend module (e.g. `core/error_codes.py`) and export it to the web and Android clients (generated TypeScript constants), so all three share the same list and user-facing messages.

## 15.9 Seed, demo and synthetic data

- Add `users.is_synthetic` (§6.1). Every account created by seed scripts, the demo flow (`docs/DEMO.md`) or the AI evaluation dataset has it set to `true`.
- Synthetic accounts are excluded from admin statistics, consent statistics, AI cost reports and any analytics used for decisions.
- Synthetic accounts are visibly labelled "Demo data" in the web and Android clients.
- Synthetic patient data must be generated, not copied or adapted from real people. It must never be presented as real medical information.
- Production may contain synthetic accounts (for demos), but a production seed script must refuse to run unless an explicit flag is passed.
- The AI evaluation dataset (§8.4) lives in the repository as fixtures and is loaded only into test databases.

## 15.10 Performance targets

These targets are for the production OCI VM, measured with synthetic data. They are release gates for the features they cover (§19). Frontend bundle and rendering budgets are in `02-UI-UX-AND-FRONTEND-SPEC.md` §8.

| Operation | Target |
|---|---|
| Typical authenticated read API (profile, lists, single record) | p95 < 300 ms |
| Timeline page of 50 events, patient with 5,000 events across all sources | p95 < 500 ms |
| Analytics endpoint over 2 years of data | p95 < 1 s |
| Document upload accepted (before async processing) | p95 < 1 s for a 10 MB file |
| OCR + extraction job, single-page document | p95 < 30 s from upload to review-ready |
| OCR + extraction job, 10-page document | p95 < 2 min |
| AI assistant first token (streamed) | p95 < 4 s, excluding provider outages |
| Medication reminder delivery | 95% delivered within 60 s of the scheduled time |
| Concurrent users the single VM must sustain without breaching the above | 200 |

If a target turns out to be unrealistic on the VM, change it here with the measurement that justifies the change. Do not quietly drop it.

# 16. Implementation roadmap

This is the recommended sequence for a solo-developer project building on the existing repository. Each phase is a vertical slice (see the final engineering directive).

## 16.1 Release scope: V3.0 and V3.1

The full roadmap is roughly 14–18 weeks of work. To guarantee a real stopping point, it is split into two releases.

**V3.0 — "Trusted foundation"** (Phases 0–3 plus the core of Phase 4, about 6–8 weeks)

- Phase 0 — Stabilization.
- Phase 1 — Security and reliability.
- Phase 2 — Unified health experience.
- Phase 3 — Document intelligence.
- Phase 4 (core only) — family and caregiver **data model, permission checks, grants, revocation, access logs and their tests**, with a minimal web UI to grant and revoke. No invitations UI, no dependent-profile transfer, no Android profile switcher yet.

V3.0 is a complete, releasable product: the acceptance criteria in §19 apply to the features it includes.

**V3.1 — "Connected care"**

- Phase 4 (remainder) — invitations, dependent profiles and transfer, full family UI, Android profile switching.
- Phases 5–9.

Work on V3.1 starts only after V3.0 is released and stable in production.

## Phase 0 — Stabilization

**Estimated: 1 week** · V3.0

- Review existing migrations.
- Audit all API routes.
- Establish baseline test results.
- **Extend CI.** `.github/workflows/ci.yml` already runs backend lint and tests against PostgreSQL 16, bandit, `alembic check`, pip-audit, the web lint/typecheck/tests/build and gitleaks, and `deploy.yml` reuses it. Add a Redis service for the backend tests and a mobile typecheck job (done in phase 0). The test harness already downgrades to base and upgrades to head every run, which covers most of §6.4. The OpenAPI compatibility check (§15.3) needs a released baseline schema, so it moves to phase 1.
- **Disable prototype AI mode by default.** Change `assistant_open_mode` in `backend/app/core/config.py` from `True` to `False`. Expect this to break `test_open_mode.py` tests that assume the default is on; update them to set open mode explicitly. Update `docs/DEMO.md` and `docs/AI_CONFIGURATION.md`, because demo behaviour will change. Any environment that still wants open mode must set `ASSISTANT_OPEN_MODE=true` deliberately.
- Review production environment variables.
- Verify backup and restore.
- **Add Redis** to `docker-compose.yml` and `docker-compose.prod.yml` (not publicly reachable) and the Python client to `requirements.txt`. Choose the job queue (§5.2.1).
- Add Redis-backed rate limiting.
- Add the feature-flag mechanism (§15.2) and `users.is_synthetic` (§15.9).
- Confirm web and Android compatibility.
- Create V3 development branch.

Exit criteria: Existing V2 workflows continue to work, and CI is green on `main`.

## Phase 1 — Security and reliability

**Estimated: 1–2 weeks** · V3.0

- MFA with recovery codes.
- Session management.
- Redis rate limiting.
- File malware scanning.
- Background job reliability: job queue in place; the existing worker's jobs migrated behind a flag (§5.2.1).
- Audit improvements.
- Observability: tracing, metrics, alerts and the log content policy (§15.1).
- Error code catalogue scaffolding (§15.8) and client minimum-version check (§15.3).
- Security testing.
- Error monitoring.

Exit criteria: No known critical authorization or data-exposure defects.

## Phase 2 — Unified health experience

**Estimated: 1–2 weeks** · V3.0

- Health timeline (derived, §4.1).
- Dashboard redesign.
- Global search.
- Health profile improvements.
- Record filtering.
- Exportable health summary and full data export (§15.6).
- Consent ledger extensions (§15.4).

Exit criteria: Existing health records can be explored through one consistent interface, within the performance targets (§15.10).

## Phase 3 — Document intelligence

**Estimated: 1–2 weeks** · V3.0

- OCR job pipeline.
- Advanced extraction.
- Document classification.
- Review and correction.
- Duplicate detection by content hash.
- Secure document preview.

Exit criteria: Extraction never creates unconfirmed clinical records.

## Phase 4 — Family and caregiver system

**Estimated: 2 weeks** · core in V3.0, remainder in V3.1

- Family profiles.
- Invitations. *(V3.1)*
- Delegation.
- Permission management.
- Caregiver audit.
- Revocation.
- Dependent profiles and transfer at 18 (§4.4.1). *(V3.1)*
- Android profile switching. *(V3.1)*

Exit criteria: Cross-profile access is fully enforced and tested.

## Phase 5 — Medication intelligence

**Estimated: 1–2 weeks** · V3.1

- Inventory management.
- Refill prediction.
- Medication analytics.
- Reconciliation.
- Improved caregiver reminders.

Exit criteria: All medication actions remain explicitly recorded and auditable.

## Phase 6 — AI health intelligence

**Estimated: 2 weeks** · V3.1

- Central AI orchestration.
- Context-aware retrieval.
- Appointment preparation.
- Health summaries.
- Document explanations.
- AI evaluation suite.
- Provider usage monitoring and cost ceilings.
- Units and LOINC mapping for lab comparisons (§15.5).

Exit criteria: AI answers are traceable, consent-gated and safety-validated.

## Phase 7 — Connected healthcare

**Estimated: 2 weeks** · V3.1

- Health Connect.
- Appointment lifecycle.
- Device synchronization.
- Provider integrations.
- Notification improvements.

Exit criteria: External data is sourced and synchronization status is visible.

## Phase 8 — Analytics and Android polish

**Estimated: 1–2 weeks** · V3.1

- Health analytics.
- Improved Android navigation.
- Offline caching.
- Accessibility.
- Voice enhancements.
- Real-device testing.

Exit criteria: Major web and Android workflows work consistently.

## Phase 9 — Release readiness

**Estimated: 1 week** · run once for V3.0 (shortened) and once for V3.1

- Full regression testing.
- Security review.
- Performance testing against §15.10.
- Backup restoration.
- Documentation.
- Production deployment.
- Monitoring.
- Rollback verification.

These are planning estimates, not guaranteed delivery dates. Real provider integrations and device compatibility can extend the schedule.

# 17. Risk register

| # | Risk | Likelihood | Impact | Early warning | Fallback |
|---|---|---|---|---|---|
| R1 | **Health Connect access is delayed or rejected.** Google Play requires a declaration and review for Health Connect data types, and may reject or delay it. | Medium | Delays Phase 7 device features | Play Console review pending > 2 weeks, or rejection | Ship V3.1 with manual entry plus CSV import of device exports; keep the `health_devices/` module behind its flag |
| R2 | **Play Store policy blocks reminder calls.** Full-screen intents, foreground services and call-style notifications are restricted. | Medium | Reminder calls unavailable on Android | Policy warning or rejection during review | Keep reminder calls optional and off by default (already required in §10.4); fall back to high-priority notifications |
| R3 | **OCR accuracy on Hindi and Odia documents is poor.** Tesseract's results on handwritten or low-quality Indic documents are often weak. | High | Extraction feels useless for many documents | Field-level correction rate above 50% on the test set | The review screen still works; label extraction as "draft"; allow fully manual entry from the same screen; evaluate a replacement OCR adapter only with a measured comparison |
| R4 | **AI provider costs grow faster than expected.** | Medium | Budget overrun; forced shutdown of AI features | Monthly spend reaches 70% of the ceiling | Per-provider monthly ceiling (§8.2); fall back to cheaper providers or evidence-only answers; per-user daily limits |
| R5 | **Solo-developer time runs out.** 14–18 weeks of work is a lot for one person, alongside other commitments. | High | V3 never ships | Any V3.0 phase overruns its estimate by more than 50% | V3.0 / V3.1 split (§16.1); cut scope inside V3.1, never inside security or tests |
| R6 | **Redis and job-queue migration breaks existing reminders.** | Medium | Missed medication reminders | Reminder delivery rate below target (§15.10) in staging | Migrate one job type at a time behind a flag (§5.2.1); keep the old worker path until the new one is proven |
| R7 | **Legal or regulatory obligations are misunderstood** (data protection, guardian consent, medical-software rules). | Medium | Cannot use real patient data | No qualified review done before real users | Keep the "academic / demo" labelling (`docs/KNOWN_LIMITATIONS.md`) until a review is done (§11.5) |

Review this register at the end of every phase and update likelihood, impact and status.

# 18. Deployment architecture

Continue using the existing OCI deployment model (`deploy/`, `docker-compose.prod.yml`).

Production services:

```text
OCI VM
 |
 +-- Nginx / TLS
 |
 +-- Frontend container
 |
 +-- FastAPI backend
 |
 +-- Migrate job (existing; runs Alembic before rollout)
 |
 +-- Background worker
 |
 +-- PostgreSQL
 |
 +-- Redis            (new)
 |
 +-- Private file storage
 |
 +-- Monitoring       (new, §15.1)
 |
 +-- TURN service (existing coturn, for reminder calls)
```

Deployment requirements:

- GitHub Actions CI/CD (existing; extended in Phase 0).
- Docker image tagging.
- Alembic migration before application rollout.
- Health checks.
- Environment-based configuration, including feature flags (§15.2).
- Backup before destructive migrations.
- Rollback strategy.
- Container image cleanup.
- Storage monitoring.

Keep PostgreSQL and Redis inaccessible from the public internet.

Do not run resource-heavy AI or OCR jobs synchronously in the API request process.

# 19. V3 acceptance criteria

V3 should not be considered complete until all of these are satisfied. For V3.0, the rows apply to the features V3.0 includes (§16.1).

| Area | Completion requirement | Release |
|---|---|---|
| Existing functionality | All working V2 workflows preserved | V3.0 |
| Database | Additive migrations and tested rollback/recovery strategy | V3.0 |
| Authentication | MFA and secure sessions | V3.0 |
| Authorization | Cross-user and delegated-access tests | V3.0 |
| Timeline | Existing health events accessible chronologically | V3.0 |
| Documents | Secure extraction and manual confirmation | V3.0 |
| Consent | Consent checks enforced in the service layer | V3.0 |
| Observability | Tracing, alerts and log content policy in place and tested | V3.0 |
| Compatibility | Additive-only API check in CI; minimum client version enforced | V3.0 |
| Performance | Targets in §15.10 met for included features | V3.0 / V3.1 |
| Medications | Reliable inventory and dose history | V3.1 |
| Family | Permission-based delegated management | V3.0 (core) / V3.1 (full) |
| AI | Consent, evidence and safety validation | V3.1 |
| Devices | Working synchronization with supported devices | V3.1 |
| Appointments | Correct lifecycle and authorization | V3.1 |
| Web | Responsive and accessible experience | V3.0 / V3.1 |
| Android | Real-device workflow testing | V3.0 / V3.1 |
| Notifications | Retry and delivery tracking | V3.1 |
| Administration | Controlled access, break-glass auditing and auditability | V3.0 |
| Infrastructure | Tested backups, restoration and rollback | V3.0 |
| Release | Security and regression checks passed | V3.0 / V3.1 |

# 20. Features explicitly deferred

Do not let V3 become an endless development project.

Defer these until the core platform is reliable:

- Autonomous diagnosis.
- Autonomous prescription generation.
- Automatic medicine substitution.
- AI-based disease prediction.
- Real ambulance dispatch without an operational partner.
- Unverified live pharmacy stock.
- Hospital EHR replacement.
- Insurance claims processing.
- Complex hospital billing.
- Full telemedicine marketplace.
- iOS application.
- FHIR import and ABDM/ABHA integration (§15.6).
- Materialized `health_events` table, unless the conditions in §6.1 are met.

These can be separate future product initiatives.

# 21. Final product definition

MediCare 360 V3 should have three defining capabilities:

**1. Complete Health Management**

One place for records, medication, laboratory results, appointments, history and family healthcare.

**2. Personal Health Intelligence**

An evidence-aware AI system that understands authorized patient information and helps users understand their healthcare journey.

**3. Connected Care**

A secure ecosystem connecting patients, caregivers, doctors, pharmacies, supported devices and emergency information.

The product should be designed around patient trust, reliable data and usability rather than the number of features.

---

# Final engineering directive

Build V3 on top of the existing MediCare AI repository.

Do not recreate the backend, frontend, database or Android application from scratch.

Do not delete existing modules, migrations, API endpoints, tests or working functionality.

Use Alembic for database changes. Preserve backward compatibility. Reuse existing services and UI components. Introduce new modules only when they provide a clear architectural boundary.

Implement each phase as a complete vertical slice:

1. Database changes.
2. Backend services and APIs.
3. Web interface.
4. Android interface.
5. Authorization and security.
6. Automated tests.
7. Documentation.

Never use synthetic reference data as real medical information. Never expose patient records to external services without appropriate authorization and disclosure.

**Definition of done:** A feature is not complete when its screen looks finished. It is complete when its database, API, permissions, user experience, tests and failure handling all work.

**Product goal: MediCare 360 — Your complete personal healthcare operating system.**

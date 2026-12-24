# System Architecture

## 1. Architecture decision

Use a **modular monolith** with a separately deployed web frontend and API backend. Do not start with microservices. A solo developer needs clear module boundaries without distributed-system overhead.

## 2. High-level architecture

```mermaid
flowchart TB
    U[Patient / Caregiver / Doctor / Admin] --> WEB[Next.js Web Application]
    WEB -->|HTTPS REST| API[FastAPI Application]
    API --> AUTH[Identity & Access]
    API --> HEALTH[Health Records Module]
    API --> MED[Medication Module]
    API --> SAFE[Drug Safety Module]
    API --> AI[AI Orchestration Module]
    API --> CARE[Care Discovery Module]
    API --> SHARE[Sharing & Emergency Module]
    AUTH --> DB[(PostgreSQL)]
    HEALTH --> DB
    MED --> DB
    SAFE --> DB
    AI --> DB
    CARE --> DB
    SHARE --> DB
    API --> OBJ[Private Object Storage]
    API --> Q[Redis / Background Worker]
    Q --> NOTIF[Email / SMS / Reminder Delivery]
    AI --> LLM[External LLM Adapter]
    HEALTH --> OCR[OCR Adapter]
    CARE --> MAP[Maps / Provider Adapters]
    SAFE --> REF[Curated Reference Data]
```

## 3. Technology choices

| Layer | Choice | Reason |
|---|---|---|
| Web | Next.js + TypeScript | Mature React framework, routing and typed UI |
| UI | Tailwind + shadcn-compatible components | Consistent tokens and reusable patterns |
| API | FastAPI | Typed Python API and OpenAPI |
| Validation | Pydantic | Input/output schemas |
| ORM | SQLAlchemy 2.x | Explicit relational modelling |
| Migrations | Alembic | Versioned schema changes |
| DB | PostgreSQL | Relational integrity and JSONB where justified |
| Jobs | Redis + Celery | Reminders, OCR and report tasks |
| AI | Provider-neutral adapter | Avoid hard vendor lock-in |
| OCR | Adapter around PaddleOCR or provider | Replaceable extraction implementation |
| Maps | OSM-compatible provider | Geographic discovery |
| Files | Private object storage | Protect prescriptions and reports |
| Tests | Pytest, Vitest, Playwright | Unit, API and browser coverage |
| Runtime | Docker Compose | Reproducible development |

## 4. Backend module boundaries

```text
backend/app/
  core/              # config, security, logging, errors
  api/               # versioned routers and dependencies
  identity/          # users, sessions, OAuth, OTP
  patients/           # profiles, conditions, allergies, consent
  records/            # documents, observations, lab results
  medications/        # catalogue, medication statements, schedules
  reminders/          # notification generation and delivery
  safety/             # interactions, warnings, ADR
  assistant/          # context retrieval, prompts, citations
  discovery/          # pharmacies, doctors, appointments
  nutrition/          # diet preferences and educational plans
  sharing/            # consent grants, access logs, PDF summaries
  emergency/          # emergency contacts and ambulance adapter
  admin/              # catalogue and reference-data administration
  integrations/       # external provider adapters
  workers/            # background tasks
  tests/
```

Each module owns its schemas, service layer and repository/data-access functions. Cross-module calls should go through service interfaces, not import another module's private internals.

## 5. Frontend boundaries

```text
frontend/
  app/
    (auth)/
    (patient)/
    (caregiver)/
    (doctor-share)/
    admin/
  components/
    ui/
    layout/
    health/
    medications/
    records/
    safety/
    assistant/
    discovery/
    emergency/
  features/
  lib/
    api-client.ts
    auth.ts
    formatters.ts
    permissions.ts
  hooks/
  types/
```

The frontend is not an authorization boundary. Every API request must enforce permissions.

## 6. Data flow rules

- Browser → API over HTTPS.
- API → database using least-privileged service credentials.
- Browser never connects directly to PostgreSQL or Redis.
- Uploaded documents go to private storage; API issues short-lived signed access only after authorization.
- Background workers receive identifiers, not broad copies of patient data.
- External AI receives minimum necessary context and no direct identifiers unless strictly required and consented.
- External integrations are isolated behind adapters with timeouts, retries and circuit-breaker behaviour where appropriate.

## 7. AI and retrieval architecture

```mermaid
flowchart TD
    Q[Patient question] --> CONSENT[Check context consent]
    CONSENT --> CLASS[Intent and safety classification]
    CLASS --> RET[Retrieve authorized records]
    RET --> NORM[Normalize dates, units and provenance]
    NORM --> EVID[Build evidence bundle]
    EVID --> LLM[LLM explanation]
    LLM --> CHECK[Validate citations and safety constraints]
    CHECK --> RESP[Answer with sources and uncertainty]
```

AI must not query the database with arbitrary generated SQL. The backend exposes narrow retrieval tools such as:
- `get_current_medications(patient_id, as_of)`
- `get_medication_timeline(patient_id, medicine_id)`
- `get_lab_observations(patient_id, test_code, date_range)`
- `get_conditions(patient_id)`
- `get_allergies(patient_id)`
- `get_recent_vitals(patient_id)`

Every tool performs authorization and returns only required fields.

## 8. Reminder architecture

- Schedule records are authoritative.
- A worker generates due reminder events.
- Use idempotency keys to prevent duplicate notifications.
- Store intended local timezone and schedule rule.
- Delivery status is separate from dose status.
- Notification sent does not mean dose taken.
- Patient action creates a dose log.
- Retry delivery safely without creating duplicate dose records.

## 9. External integration adapters

Define interfaces, not provider-specific logic inside business services:

- `EmailProvider`
- `SmsOtpProvider`
- `GoogleOAuthProvider`
- `DrugReferenceProvider`
- `MedicineVerificationProvider`
- `PharmacyInventoryProvider`
- `DoctorDirectoryProvider`
- `AppointmentProvider`
- `AmbulanceDispatchProvider`
- `MapsProvider`
- `OcrProvider`
- `LlmProvider`
- `SpeechProvider`

Each adapter returns source metadata and explicit unsupported/unavailable states.

## 10. Deployment

Development Compose:
- frontend
- backend
- postgres
- redis
- worker
- optional mail catcher

Production:
- reverse proxy / TLS termination
- frontend
- backend
- worker
- PostgreSQL managed or secured service
- Redis private network
- private object storage
- monitoring and backups

Only reverse proxy ports should be public. Do not expose database or Redis ports publicly.

## 11. Architecture Decision Records

### ADR-001: Modular monolith
Accepted. Microservices add deployment and debugging complexity without benefit at this scale.

### ADR-002: PostgreSQL as source of truth
Accepted. Health records and medication data require relational integrity and auditability.

### ADR-003: Separate clinical reference data from patient-entered data
Accepted. A patient statement is not the same as a verified clinical reference.

### ADR-004: AI is an explanation layer, not the clinical rules engine
Accepted. Safety decisions must be based on curated, versioned data and validated logic.

### ADR-005: Provider integrations are replaceable
Accepted. Inventory, doctor, ambulance and medicine verification integrations may be unavailable during academic development.

### ADR-006: Same-origin proxy with cookie sessions and bound CSRF tokens
Accepted (Phase 1). The browser only talks to the Next.js origin; `/api/v1/*` is proxied to FastAPI.
Session cookies are therefore first-party and no CORS is needed. Sessions are opaque random tokens
(SHA-256 hashed at rest), `HttpOnly`, `SameSite=Lax`, `Secure` in production. State-changing
authenticated requests require an `X-CSRF-Token` equal to an HMAC bound to the session (returned by
`/auth/login`, `/auth/register`, `/auth/me`), and any unsafe request with a non-allowed `Origin` is
rejected. Sessions rotate on login and on email verification and are all revoked on password reset.

### ADR-007: Consent ledger drives onboarding state
Accepted (Phase 1). `user_consents` is append-only; the current state is the latest row per type.
"Onboarding complete" is derived (terms + privacy + health-data processing granted) rather than
stored, so withdrawing a required consent returns the patient to onboarding without extra state.

### ADR-008: Soft removal of patient-reported clinical entries
Accepted (Phase 1). Conditions and allergies are never hard-deleted; patients mark them
`entered_in_error`, which hides them by default but preserves history (DATABASE.md principle).
Editing the content of a confirmed entry resets it to `patient_reported`. Emergency contacts are
not clinical history and are hard-deleted.

### ADR-009: Assistant answers only from retrieved evidence
Accepted (Phase 5). Retrieval is fixed, owner-scoped code gated by the `ai_context` consent and per-chat switches; the model has no tools, SQL or memory and receives de-identified, escaped evidence. Safety-critical behaviour is outside the model: pre-model policy for urgent/treatment/diagnosis requests, post-model validation (citations, numbers, advice and causal claims) with fallback to the plain records, and server-added disclaimers. No evidence means no model call. Consequence: answers are less fluent than a free-form chatbot, by design.

### ADR-010: Evidence-only mode is first class
Accepted (Phase 5). `LLM_PROVIDER=none` is the default and a supported configuration, so the demo works offline and a provider outage degrades to listing records rather than failing. The provider sits behind `LLMProvider` (ADR-005).

### ADR-011: Speech through browser adapters; voice can navigate, never change data
Accepted (Phase 6). Recognition and synthesis use the Web Speech API behind `lib/speech.ts`, so no audio reaches MediCare AI servers and a provider can be swapped in later. Browser recognition may use the vendor's cloud, which the UI discloses. Voice is opt-in (`voice_enabled`). Spoken commands are classified by a pure function that can only yield navigate / blocked / emergency / unknown, so voice cannot alter medicine data by construction. Text is read only in a voice matching its language. Consequence: Odia recognition and voices depend on the device and are often missing; the UI says so and falls back to typing.

### ADR-012: Care discovery data is sourced, timestamped and never inferred
Accepted (Phase 7). Pharmacy, doctor and stock data live in tables that always reference a `provider_sources` row and carry the source's own observation time; freshness is judged against that source's `stale_after_hours` and shown, never used to hide data. Stock is stored as append-only reports and displayed as "reported by X at T"; absence of a report is "no stock information", never "out of stock". Appointment status mirrors what actually happened: `request_only` means recorded here and not sent, and `confirmed`/`declined` are impossible without a provider reference and response time (database check constraints). Credential status is `unverified`, `source_listed` or `verified`, and `verified` requires a credential source and time. Maps are an OpenStreetMap link-out rather than embedded tiles, which avoids the public tile servers' usage limits and sending the viewed area to a third party. Consequence: until real feeds and a booking integration exist, the app is mostly honest about not knowing, and the UI says "call to confirm".

### ADR-013: The diet planner is deterministic and screens before it plans
Accepted (Phase 7). Plans are built by a pure function from a small versioned catalogue of meal ideas, not by a model, so the same preferences give the same plan and every constraint can be tested. Tags are derived from ingredient words. Recorded allergies and conditions are applied and screened without the patient opting in. Unmatchable terms are flagged, constraints are never relaxed to fill a slot, and certain situations (kidney disease, eating disorder history, a child) produce no plan at all. Consequence: the plan is plain and repetitive by design; adding variety means growing the catalogue, with review, not asking a model.

### ADR-014: Redis for shared state; Celery chosen for the V3 job queue
Accepted (V3 phase 0). Redis is added as shared infrastructure. Its first use is the rate limiter: with `REDIS_URL` set, `RedisRateLimiter` keeps an atomic sliding window per key in a sorted set (one Lua script), so limits hold across every backend process. If Redis is unreachable the limiter falls back to per-process limits and logs a warning, rather than either turning limits off or locking everyone out. Without `REDIS_URL` the in-memory limiter is used; production logs a warning but still starts, so a server whose compose file has no Redis service is not taken down by an upgrade. For the job queue (phase 1), Celery with the Redis broker is chosen over arq for its built-in retry with backoff, scheduled tasks (beat), result tracking and documentation; arq stays the fallback if Celery's synchronous workers prove awkward with the async services. The existing custom worker's jobs move onto the queue one at a time behind a feature flag. Consequence: Redis becomes a production dependency the moment the queue lands; it must stay off the public network and be monitored.

### ADR-015: V3 features ship behind flags
Accepted (V3 phase 0). Each new V3 module is guarded by a `FEATURE_<NAME>` setting (`app/core/features.py`). While a flag is off its routes answer 404 `FEATURE_DISABLED` and `GET /api/v1/meta/features` reports it off so the web and Android clients hide the entry points. This lets unfinished phases merge to `main` and deploy switched off. Flags are removed after a feature has been on in production for a full release. Safety settings such as `ASSISTANT_OPEN_MODE` are not flags and stay.

### ADR-016: One web app for browser and Android
The Android app packs a static export of the web app with Capacitor (decision and evidence: [`MOBILE_ARCHITECTURE_DECISION.md`](MOBILE_ARCHITECTURE_DECISION.md)). `frontend/lib/platform.ts` holds the only build flag. Phone features live in `frontend/lib/native.ts`, which the website never loads. Pages must therefore work without a Next.js server: no route handlers, server actions, middleware or unbounded dynamic routes. CI builds the static bundle to enforce this.

### ADR-017: The API contract only grows
Installed apps keep calling the API they were built for. `backend/tests/api_contract.json` records every operation, required input and response field; the test fails when one is removed, retyped or newly required.

### ADR-018: One reminder round, two ways to start it
Accepted (V3 phase 1). `app/jobs/reminders.py` holds the round. The plain loop (`run_worker`) runs it by default; with `QUEUE_REMINDERS=true` Celery beat does (`app/jobs/celery_app.py`) and the loop only waits. Both take the same PostgreSQL advisory lock and a round is idempotent, so switching either way cannot send a reminder twice. Rounds are not retried: the next one starts within a minute and repeats what was missed. Celery logs a job's exception text and traceback, which can quote patient data, so jobs raise `JobFailed` with the error type only. Exactly one process may run `--beat`. Consequence: jobs that carry work of their own (document reading, phase 3) still need retries, a dead-letter record and a job-status table; those come with the first such job, not before.

### ADR-019: Metrics are pulled, private and free of identities
Accepted (V3 phase 1). `GET /metrics` serves Prometheus text on the backend port only (the web proxy forwards nothing but `/api/v1`), and answers 404 until `METRICS_TOKEN` is set. Labels are route templates, status codes and provider names. Worker health comes from the heartbeat table at scrape time, so the workers need no port. Consequence: counts restart with the process and are per process; run one backend process per scrape target. Alerts do not use these metrics: see `deploy/watch.sh` below. Tracing (OpenTelemetry) and alerts on the API error rate are still to do and need a chosen monitoring host.

Alerts are a dead man's switch: cron on the server runs `deploy/watch.sh`, which reads container health, the worker's heartbeat, disk use, backup age and the certificate, and calls an outside address. That service alerts on a reported failure and on silence, which also covers a dead server, a dead network and a dead cron. It needs no monitoring stack on a small server and sends no health data.

### ADR-020: The health timeline is a query, not a table
Accepted (V3 phase 2). `app/timeline/service.py` builds the timeline with one `UNION ALL` over the existing tables, limited to the patient's own rows. Nothing is copied, so corrections show at once and entries marked as errors disappear. Days are in the patient's timezone. If the date of an event is unknown, the day it was recorded is used and `date_basis` says `recorded`. Measured on a 2-core laptop with 5,000 events for one patient: p95 190 to 380 ms depending on the filter (target 500 ms), so the `health_events` table stays deferred. The list uses `limit` and `offset` like every other list, not the `page` parameter in spec 05 §7.1.

### ADR-021: Data exports are built by the API process
Accepted (V3 phase 2). `app/exports` builds the ZIP after the response is sent, in the backend container, because that is the only one that holds the uploaded files. It does not use the job queue, which is not running in production. A restart during a build leaves a row that the hourly clean-up marks as failed; the person asks again. The clean-up also deletes exports after 7 days and runs inside the API process. `export.json` holds table rows without secret columns, not the API's response schemas as spec 05 §15.6 says: several tables have no such schema, and rows cannot silently leave something out. A test fails when a new table with personal data is neither exported nor listed as left out. Exports are excluded from `deploy/backup.sh`, otherwise they would outlive their deletion. Spec 05 names only a `GET`; asking changes state, so it is a `POST`.

### ADR-022: Search reads the tables directly
Accepted (V3 phase 2). `app/search/service.py` runs one `UNION ALL` of pattern matches over the caller's own rows, without a search index or a copy. Measured on a 2-core laptop for one account with 1,500 lab results, 500 records with notes and 4,000 chat messages: medians of 51 to 219 ms, slowest 344 ms. Matching is by the letters typed: no spelling correction and no matching between scripts. Text inside uploaded files is not stored, so it is not found; that can change with document reading in phase 3. The request is a `POST` and results link by id only, so health words stay out of addresses. Pages stay above health results in the search box, so Enter does not change its target when the answer arrives.

### ADR-023: The server owns the consent texts
Accepted (V3 phase 2). Setup and Settings used to show different words for the same consent, and nothing recorded which. Texts now live in `app/patients/consent_texts.py`, versioned and in three languages; clients display them and return the hash. Released texts never change: a test pins their hashes, and new words mean a new version. A new version switches the old yes off until the person answers again: required ones through a short review page, optional ones through a notice. `patients.service.has_consent` is the only place that decides, also for reminder emails and calls.

Consent to outside AI companies is separate from consent to AI use of records and lists the companies, so adding one asks again and removing one does not. It is behind `FEATURE_AI_COMPANY_CONSENT`, because switching it on stops AI use of records for everybody until they answer. It covers what is taken from the records, not what a person types or attaches to a question. A company behind a router such as OpenRouter is not visible to us; the router is what is named.

### ADR-024: Duplicate files are looked up before saving
Accepted (V3 phase 3). The app computes the SHA-256 of a chosen file and asks the server whether the person already has it, before it creates a record. Spec `05` §15.8 describes a `409 DUPLICATE_DOCUMENT` on upload instead; in today's flow the record is created before its file is sent, so that answer would leave an empty record behind. The existing `file_sha256` column is used as it is, without a new index: a person has at most 100 files. Only identical files are found, not a second photo of the same page. If the check cannot run, saving goes on.

### ADR-025: A read document stays a draft until it is confirmed
Accepted (V3 phase 3). The job row holds the draft and the review row what the person made of it; clinical tables are written only by `confirm`, in one transaction. The draft is tied to the SHA-256 of the file that was read, so a reading of a replaced file cannot be saved. Reading uses the local engine of scan-to-fill: no page leaves the server. The full text is not stored, only the found fields with the line each came from. Jobs run after the response in the API process, like data exports, because the queue does not run in production yet; a job that a restart ends is reported as `INTERRUPTED` after ten minutes and can be started again.

### ADR-026: Documents are shown as pictures drawn by the server
Accepted (V3 phase 3). The preview never sends the original for display: a PDF can carry scripts, links and forms, and a photo its place and time. The server draws one page at a time as a new JPEG, keeps nothing, and logs the first page as access. The original is still available as a download. PDF drawing holds a lock, because the library is not safe in two threads; the scan uses the same lock.

### ADR-027: Caregivers read through one check, on their own account
Accepted (V3 phase 4, core). A patient names an address and ticks what that person may see; the person accepts from their own account with that verified address. `app/family/access.py` is the only place that decides, and it reads the grant from the database on every request, so ending access works at once. A grant is never edited: another choice is a new grant with its own consent. Caregivers get a separate read-only view instead of the patient's own routes, so those keep their simple owner check. Every look and every refusal goes to `caregiver_access_logs`, which a trigger keeps append-only and the patient can read. `family_groups` and `family_members` wait for dependants (V3.1), because nothing would use them yet.

### ADR-028: A caregiver's change applies at once, and the patient is told
Accepted (V3 phase 4). Changing medicines is its own permission, never ticked beforehand. A change takes effect without waiting for approval, because the people who need this help may not be able to approve. Instead the patient gets a notification with the old and the new value, the log names who did it, and stopping can be undone. Doses stay with the patient: only they know what they took.

## 12. Operational requirements

- `/health/live` and `/health/ready` endpoints.
- Structured logs with request IDs.
- Never log passwords, OTPs, tokens, report contents or full health chat messages.
- Database migrations run as a controlled deployment step.
- Encrypted backups and tested restore process.
- Dependency and container scanning in CI.

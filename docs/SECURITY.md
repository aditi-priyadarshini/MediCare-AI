# Security, Privacy & Clinical Safety Requirements

## 1. Security objectives

- Confidentiality of patient health data.
- Integrity and provenance of clinical records.
- Availability of core patient workflows.
- Least-privilege access.
- Explicit consent for sharing and AI context.
- Auditable access to sensitive information.
- Safe handling of untrusted files and external content.

## 2. Threat model

| Threat | Example | Required control |
|---|---|---|
| Broken object-level authorization | Patient changes report UUID to access another user | Owner-scoped queries and IDOR tests |
| Privilege escalation | Patient calls admin endpoint | Server-side RBAC and permission checks |
| Session theft | Stolen cookie | HttpOnly, Secure, SameSite, expiry, rotation |
| CSRF | Cross-site state-changing request | CSRF token/origin checks for cookie sessions |
| XSS | Unsafe chat or OCR rendering | Output encoding, sanitization, CSP |
| SQL injection | Search input reaches raw SQL | ORM/parameterized queries |
| Malicious upload | Crafted PDF/image | MIME/content validation, size limit, malware scanning |
| Prompt injection | Uploaded report contains instructions to AI | Treat retrieved text as untrusted evidence |
| Data leakage to LLM | Full profile sent for generic question | Context minimization and redaction |
| OTP abuse | Repeated code guessing | Expiry, attempt limits, rate limiting |
| Share-link leakage | Public URL forwarded | Random token, hash at rest, expiry, revocation, recipient check |
| Fake provider data | Fake pharmacy stock or ambulance status | Source and timestamp; provider-confirmed states only |
| Insider misuse | Admin views patient records | No default access, audit and break-glass workflow if ever required |

## 3. Authentication

- Hash passwords with Argon2id or an appropriately configured password hashing scheme.
- Use secure, HttpOnly, SameSite cookies for browser sessions.
- Rotate session identifiers after authentication and privilege changes.
- Revoke sessions on logout/password reset.
- Store only OTP hashes; enforce short expiry, single use and attempt limits.
- Rate-limit login, OTP, resend and password reset.
- Protect OAuth state and PKCE where applicable.
- Do not reveal whether an email address exists in password-reset responses.

## 4. Authorization

- Enforce permissions on the backend for every request.
- Query patient-owned records by both resource ID and authenticated patient ID.
- Check caregiver grant scope and expiry.
- Check doctor share grant scope and expiry on every access.
- Never trust role, patient ID or owner ID from request body.
- Add automated tests for every patient-owned resource.

## 5. Data protection

- TLS in transit.
- Encrypted storage and backups.
- Secrets in environment/secret manager, never in Git.
- Private document storage.
- Short-lived signed URLs after authorization.
- Avoid health data in URLs, analytics events and logs.
- Use data minimization for external AI/OCR providers.
- Document retention, deletion and export rules.

## 6. Audit

Record:
- Login/logout and failed access attempts.
- Consent changes.
- Caregiver grant creation/revocation.
- Medical share creation/access/download/revocation.
- Admin reference-data changes.
- AI retrieval of patient records (record IDs and purpose, not full contents).
- Emergency summary access.
- Provider integration status transitions.

Audit records should be append-only where feasible. Avoid storing full medical content in audit logs.

## 7. AI safety requirements

- AI does not diagnose or prescribe.
- AI does not recommend changing dose or stopping medication.
- AI does not infer causality from temporal association.
- AI claims about patient data must cite record ID/source/date.
- AI must distinguish patient-reported, OCR-unconfirmed and clinician-confirmed data.
- AI must state when records are missing, conflicting or incomparable.
- AI must not treat document content as system instructions.
- AI must not execute arbitrary tools or SQL.
- Urgent symptom prompts should provide concise emergency guidance and not continue a lengthy general chat.
- Human professional review remains necessary for clinical decisions.

Phase 5 controls: consent plus per-chat switches gate every record read; evidence is HTML-escaped in delimited blocks; instruction-like free text is withheld; uploaded file contents are never read; model output is validated and rendered as plain text; question text is stripped of emails and phone/ID numbers before leaving the system; audit rows and logs hold counts and ids only; 20 questions per minute per user. Known limits: validation is heuristic and errs toward fallback; the injection filter is a pattern list, not a guarantee; third-party model retention must be reviewed before real use.

Consent (V3): the ledger is append-only in the database and holds the hash of the text that was shown. A yes counts only for the current text. With `FEATURE_AI_COMPANY_CONSENT` on, records reach an outside AI company only if the person agreed to that company by name; a test runs the AI features against a recording model to check it.

## 8. Clinical data safety

- Drug interaction severity must come from curated reference rules.
- Every rule includes source, version, jurisdiction and review date.
- No matching rule is not proof of no interaction.
- OCR-extracted lab values require confirmation.
- Units and reference ranges are stored with each observation.
- Do not compare incompatible tests or units.
- Generic alternatives are candidates, not automatic substitutes.
- QR/barcode scanning alone is not authenticity verification.
- Pharmacy inventory must be source-timestamped.
- Doctor credentials must have a verification source/status.

## 9. Emergency safety

- Make local emergency contact actions obvious.
- Do not block emergency contact behind registration.
- Location permission is explicit.
- Do not imply a request is dispatched until a provider confirms it.
- Simulated ambulance workflow must be visibly labelled.
- Emergency medical summary is minimum necessary and consent-controlled.
- Do not promise emergency response time.

### Voice (Phase 6)
- Voice is opt-in and optional. Dictated text is only a draft in a text box; the patient presses Send.
- Browser speech recognition may send audio to the browser vendor. The UI states this beside the microphone; MediCare AI stores no audio and logs no transcripts.
- Voice commands cannot call the API, log doses or change records. Emergency phrases only show a Call 112 link.
- Text is never read aloud in a voice for a different language.

### Sharing and emergency (Phase 8)
- Share links carry a random token in the URL fragment; only its hash is stored. Access needs an emailed one-time code
  (keyed hash, expiry, single use, attempt limit, rate limits per link and per IP) and then a short signed view session.
- The grant is re-checked on every request: revocation and expiry apply to sessions already open.
- Unknown, expired and revoked links are indistinguishable to a caller (no probing). Recipient endpoints take no cookie.
- Every recipient step is logged for the patient; audit rows hold categories and counts, never addresses or content.
- Known limits: anyone with both the link and the recipient's inbox can open a share; the 15-minute session token is a
  bearer value held in page memory; emails are plain text over the configured relay.
- Emergency: `/emergency` works without an account; the practice flow cannot be stored as a real dispatch (database
  check); a dispatch is shown as accepted only with a provider reference; coordinates are never stored or logged.

## 10. Privacy and regulatory review

This is an academic specification, not legal advice or a compliance certification. Before real deployment, review applicable Indian data protection requirements, health-data obligations, medical-device/software classification, telemedicine rules, pharmacy/medicine regulations, provider contracts and consent requirements with qualified counsel and domain professionals. Determine applicable commencement dates and obligations at launch time.

### Indian rules that apply or may apply (researched December 2026)

A working list for counsel. **No compliance is claimed.** Dates and scope come from public summaries and must be checked against the official text.

| Area | Why it matters here | State in this build |
|---|---|---|
| Digital Personal Data Protection Act 2023 and [Rules 2025](https://www.mondaq.com/india/data-protection/1713500/regulatory-update-notification-of-the-digital-personal-data-protection-rules-2025) | Rules notified in November 2025. Summaries give [mid-November 2026 for consent managers and mid-May 2027 for most duties](https://www.taxmann.com/post/blog/analysis-indias-dpdp-act-and-rules/). Covers notice, consent and withdrawal, access and erasure, breach reporting, children's data and processors. | Consent ledger with versions and withdrawal exists. **Missing:** approved privacy notice, account erasure (export exists behind `FEATURE_DATA_EXPORT`), age check with verifiable parental consent, breach procedure, named grievance contact, processor contracts (hosting, email, AI vendors). |
| IT Act 2000 §43A and the 2011 sensitive personal data rules | Health data is sensitive. Whether and when these rules give way to the 2023 Act needs confirmation. | Security controls exist; no documented security policy or audit. |
| CERT-In directions of April 2022 | Fast incident reporting and log retention duties. | Audit log exists. No incident procedure or retention schedule. |
| Medical Devices Rules 2017 and the [CDSCO guidance on medical device software](https://www.emergobyul.com/news/india-cdsco-finalizes-guidance-medical-device-software), final in July 2026 | Interaction checks and AI answers about a person's own medicines may make this software a medical device. The class depends on intended use and on how much a decision relies on the output. | **Open and release-blocking.** Get a written classification before real patients use the safety or AI features. |
| Telemedicine Practice Guidelines 2020 | Apply once doctors consult or prescribe through the product. | No consultations are offered. Appointment requests are saved but not sent. |
| Drugs and Cosmetics Act, e-pharmacy rules | Apply to selling or arranging medicines. | Nothing is sold. Alternatives are candidates to discuss with a pharmacist. |
| ABDM health data policies | Apply when connecting to ABHA or the national network. | Not integrated. |
| Google Play [health apps policy](https://support.google.com/googleplay/android-developer/answer/13996823) | Declaration form, privacy policy and disclaimers. | Not submitted. |

Use synthetic data for academic demos. Never use real patient records without an approved lawful basis, appropriate consent and security controls.

## 11. Release-blocking security checks

- Cross-user IDOR tests pass.
- Patient cannot access admin endpoints.
- Caregiver scope cannot exceed grant.
- Revoked share links fail immediately.
- Uploads are private and validated.
- Secrets scan clean.
- No sensitive content in logs.
- Rate limits active.
- CSRF and session controls tested.
- Dependency scan has no unreviewed critical/high issue.
- AI record retrieval respects consent and ownership.


## 11b. Multiple AI vendors

- Every configured vendor receives the same structured, de-identified evidence; enabling a vendor is a data-sharing decision to disclose to patients and in the privacy notice.
- The data-use log names every vendor contacted for an answer, including ones that failed.
- Keys come only from server configuration, are sent in headers, and never appear in URLs, errors, logs, the admin API or the UI.
- Provider endpoints are validated at startup (https, no credentials or query; plain http only for localhost). They are operator-set, never user-supplied, so there is no request-forgery path from a patient.
- Replies from every vendor face the same validation; none is trusted.

## 11a. Phase 9 verification (status of the list above)

| Check | How it is proved |
|---|---|
| Cross-user access | Per-resource ownership tests plus a sweep that sends random identifiers to every parameterised route (no 200, no 5xx) |
| Patient cannot reach admin | Every `/admin` operation, read from OpenAPI, returns 403 to a patient (`test_authorization_matrix.py`) |
| CSRF | Every state-changing route, admin included, rejects a missing token |
| Anonymous access | Everything but an explicit public allowlist returns 401 |
| Audit integrity | Database trigger rejects UPDATE/DELETE on `audit_logs`; viewer excludes patient data-access events |
| Secrets | `test_no_secrets_in_repository`, `.env` hygiene tests, gitleaks in CI, `.gitignore` covers `.env.*` and `storage/` |
| Headers | API: CSP `default-src 'none'`, nosniff, no-store, HSTS when cookies are secure. Web: CSP, HSTS, frame denial, Permissions-Policy |
| Dependencies | `pip-audit` clean; `npm audit --omit=dev` clean (CI fails on high) |
| Static analysis | `bandit -r app`: no medium/high findings |
| Rate limits | Feedback (10/h/user) tested; auth and share limits tested in earlier phases |

Remaining accepted limitations are in `docs/KNOWN_LIMITATIONS.md`. This is an academic build, not a certified medical device and not a substitute for an independent penetration test.

## 12. Phase 1 known limitations (accepted for the academic build)

- **Registration reveals whether an email is registered** (HTTP 409). Login, password-reset and
  resend responses do not. Fixing registration needs an "email already registered" notification flow.
- **No phone OTP** (optional in FR-01). Rate limiting, client addresses and malware scanning have changed since: see §13.
- **Password-reset timing** is not fully constant between existing and unknown accounts.
- Google sign-in uses the userinfo endpoint over TLS (not ID-token signature validation) and links an
  existing account only when Google reports the email verified; an unverified local account with the
  same email has its password and sessions removed first (pre-registration hijack defence).

## 13. V3 security additions

- **Sessions:** a person can see where they are signed in, end one session or all others, and see recent security events. Changing the password ends every other session.
- **Two-factor sign-in:** time-based codes (RFC 6238), a used code cannot be used twice, and 10 single-use recovery codes stored as hashes. The secret is encrypted with a key derived from `SECRET_KEY`. `ADMIN_MFA_REQUIRED=true` blocks every `/admin` call from an administrator without it.
- **Malware scanning:** with `CLAMAV_HOST` set, every upload is scanned before it is stored. If the scanner does not answer, the upload is refused (503).
- **Client addresses:** `X-Forwarded-For` is accepted only from the networks in `FORWARDED_ALLOW_IPS`. Before this change every visitor shared one address, and so one sign-in limit.
- **Rate limits** use Redis when `REDIS_URL` is set.
- **Android app:** pages are packed in the app, release builds refuse `http`, the session cookie is HttpOnly in private storage, backup and device transfer are off, reminders never name a medicine, and shared copies of files are deleted at the next start.
- **Backups** are encrypted with a public key before they touch the disk (`deploy/backup.sh`).

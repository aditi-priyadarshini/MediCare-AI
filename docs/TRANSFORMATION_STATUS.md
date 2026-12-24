# Transformation status

Last updated 23 December 2026, branch `v3/transformation`. Update this file whenever a phase changes.

**In short:** the web app, the admin console and the backend changes are built and tested on one development computer. The Android app builds and signs but has never run on a phone. Nothing has been deployed. **This is not ready for real patients**; the blockers are listed below.

## Phases

| Phase | State | What is left |
|---|---|---|
| 0 Audit and documentation | Done | |
| 1 Design system and app shell | Done | |
| 2 Patient web app | Done | Native-speaker review of Hindi and Odia |
| 3 Care features and assistant | Done within what the backend supports | No clinic, stock or ambulance provider is connected. No live AI provider was tested |
| 4 Admin platform | Done | English only. Two endpoints for outside systems have no screen on purpose: appointment provider response and the reported-stock feed |
| 5 Android | Proof of concept | Device testing, server push, reminder calls. Expo stays until then |
| 6 Backend hardening and infrastructure | Partly done | A monitoring host with alert rules (metrics are ready), tracing, the job queue in production, a real restore, a running ClamAV |
| 7 Testing and release readiness | Partly done | Screen-reader pass, load test, penetration test, clinical and legal review |

The table above follows the transformation work. In the phases of spec `05` §16, phase 1 lacks tracing, alerts and the queue in production. Phase 2 has the health timeline (`FEATURE_TIMELINE`) and the data export with a printable summary and the timeline as a spreadsheet (`FEATURE_DATA_EXPORT`), and search across all health data (`FEATURE_SEARCH`). All three are off by default. Consents now record the exact text a person agreed to, and a changed text asks again; a separate consent that names the outside AI companies is ready behind `FEATURE_AI_COMPANY_CONSENT`, also off. That completes the phase 2 list, except that the Hindi and Odia texts still need a native speaker. The consent types for family members, devices and location come with those features. Phase 3 has started with duplicate detection: a file that is already stored is pointed out before it is saved again. Stored documents can be read in the background, checked and corrected, and only then saved as results and medicines (`FEATURE_DOCUMENTS`, off). The document can be shown next to the fields as pictures drawn by the server. That completes the phase 3 list. Reading quality has only been tested with made-up pages. Phase 5 has started: recorded doses can be compared with the plan (`FEATURE_ANALYTICS`, off); stock, refill and expiry warnings existed before. A read document is compared with the current medicines: another strength, or a medicine it does not mention, is pointed out and never changed. Packs can carry where, when and for how much they were bought, with a list of all purchases. That completes the phase 5 list, except for caregiver reminders. Phase 6 has started with a sheet for a doctor visit, made by fixed rules without AI (`FEATURE_PREPARATION`, off). Lab charts compare units on the server and convert known ones with the original value next to them; The usual names of 18 common tests count as one test, with a suggested LOINC code. AI costs are counted per month and can be limited per company; no limit is set by default. An evaluation set tests the safety rules in three languages; it shows that word lists miss most new wording, so urgent-care advice no longer depends on them. Phase 8 has started with weight, blood pressure and pulse, entered by hand and shown over time (also `FEATURE_ANALYTICS`). Phase 7 has started with appointments: move a request to another day, record the visit, keep own notes, link documents and be reminded in the app (`FEATURE_VISITS`, off). Everyone can choose which reminder emails they get and set quiet hours, which never hold back a dose reminder. Health Connect is still to build. Phase 4 has its core: a patient can let a named person see chosen parts of their information, end it at any time and see who looked (`FEATURE_FAMILY`, off). With a separate permission they can also change medicines, and the patient is told each time. They can also manage reminder times and open the emergency summary, each with its own permission. A guardian can keep a profile for a child without a login, together with other guardians, until the child comes of age and takes it over (`FEATURE_DEPENDENTS`, off; the age rule needs a legal review first). Each person has a page of their own, with a row on the start page to switch between them, on the website and in the packed Android app; not tried on a phone. The older Expo app does not have this.

## What the audit found

**The code before this work.** The frontend had 411 tests, of which one failed because it contained a date that had since passed. That test was corrected, not removed.

**Documents that disagreed with each other or with the code**

| Finding | Resolution |
|---|---|
| `docs/README.md` said implementation had not started | Corrected |
| Spec `05` said there was no `.github` folder and that Redis was new | Corrected; both existed |
| Spec `02` and `05` gave different colour directions | `02` wins, as `05` itself says (T-04) |
| Spec `03` ruled out a WebView app; the owner asked for Capacitor | The owner's request wins (T-06) |
| The brief named three documents that did not exist | Two were created, one was not invented (T-02) |

**Problems in the product, now fixed**

- Behind the production proxy every visitor shared one address, so the sign-in limit applied to the whole site at once.
- Tailwind silently dropped colour opacity classes, so some text and backgrounds had the wrong colour.
- Safety pages described AI answers on servers with no AI model.
- Administrators had only a password, and uploads were never scanned for malware.
- The Expo app could not have signed in to an account with two-step sign-in.
- Lab results overflowed the page at 1024 px.
- The Android release build failed, because lint crashed while writing its report.

## Tests actually run

All on 23 December 2026, on Windows with PostgreSQL 16.

| Check | Result |
|---|---|
| Backend tests | 874 passed, 7 skipped, run in five parts. The skipped tests need Tesseract or Redis, which this computer lacks |
| Frontend tests | 436 passed |
| Lint and formatting (`next lint`, `ruff`) | Clean |
| Type checks, web and Expo | Clean |
| Migrations up, check, down | Passed |
| Web production build | Passed, 43 pages |
| Static bundle for Android (`build:native`) | Passed |
| Android `lintRelease`, `assembleRelease`, `bundleRelease`, `lintDebug`, `assembleDebug` | Passed. Signed with a throwaway key that has been deleted. Release APK 2.0 MB |
| No sideways scrolling, one main heading per page | 20 patient and 9 admin pages at 320, 375, 768, 1024 and 1440 px. Labs was fixed and rechecked at 1024 px |
| axe in a real browser at 375 px, with colour contrast | No violations on 18 patient pages |
| Used by hand against the real API | Sign-in by keyboard, onboarding including refused consent, taking and undoing a dose, medicine safety check, all admin pages |

**Not run:** the app on a phone or emulator, the GitHub workflows, `deploy/backup.sh` and `restore.sh`, a real ClamAV, SMTP, Redis, AI or push service, a screen reader, a load test, a penetration test. There is no browser end-to-end suite in the repository. The admin pages were checked with axe in jsdom only, which cannot measure contrast.

## What blocks a release to real patients

1. **Terms of service and a privacy policy do not exist.** Onboarding asks people to accept both, and neither is linked. The text needs a lawyer, not a developer.
2. **Clinical review.** The bundled medicines, rules, prices, doctors and pharmacies are synthetic. All 30 rules await a second reviewer, and an unreviewed rule is live.
3. **Regulatory assessment.** Whether this is a medical device in India, and what the DPDP Act requires, is undecided. See [`SECURITY.md`](SECURITY.md) §10.
4. **Independent security test.**
5. **A practised restore.** Run a backup and restore on the real server, and schedule off-server copies.
6. **Monitoring.** `deploy/watch.sh` can tell you when the server, the reminder worker, the disk or the backup needs attention, but it has to be set up on the server and proved once (README: Alerts). Until then nobody is told. There is no alert on the API error rate.
7. **Production settings:** ClamAV, Redis, `ADMIN_MFA_REQUIRED=true`, HTTPS, working email. *Admin > System status* checks these live.
8. **Accessibility and language review** with a screen reader and native Hindi and Odia speakers.

For Android, also: the device checklist in [`MOBILE_ARCHITECTURE_DECISION.md`](MOBILE_ARCHITECTURE_DECISION.md), a final application id, a signing key, the protected GitHub environments and Google Play's health and data-safety forms. Steps: [`ANDROID_RELEASE.md`](ANDROID_RELEASE.md).

# Known limitations

**Status:** getting ready for launch; what is left is in `LAUNCH.md`. It is not approved as a medical device, not clinically validated, and has had no independent penetration test or privacy-law review.

## Clinical content
- Safety passages come from US labels (openFDA) once `import_labels` has run. They are found by a program and quoted, not reviewed by a clinician. Labels for about 20 medicines on our list were not found, Indian labels can differ, and brand names are only understood when they equal the name of the ingredient. Before the import, the first installation holds a made-up demonstration set.
- Pharmacies, hospitals and clinics come from OpenStreetMap once `import_places` has run. Volunteers enter them: many places are missing and few have a phone number. There is no doctor directory after the import, because the made-up doctors are retired.
- Second-person review is recorded but is not a gate: an unreviewed rule is live. A real deployment should require clinician sign-off before activation.
- No emergency dispatch, clinic booking or stock feed is integrated. The app offers only the `tel:112` link. The practice ambulance run was removed from the app; its API endpoints remain.

## Security
- Rate limits are shared through Redis when `REDIS_URL` is set, as in the production stack. Without it they are per process and reset on restart.
- The web CSP allows `'unsafe-inline'` scripts and styles because Next.js injects inline bootstrap code. A nonce-based CSP is future work.
- Registration reveals whether an email exists (409). Password-reset timing is not fully constant.
- The privacy policy and the terms were written from what the code does. **No lawyer has read them.**
- Deleting an account erases its data and files at once. Backups made earlier still hold them until those are deleted (30 days with `backup.sh`).
- Uploads are scanned for malware only when `CLAMAV_HOST` is set. Without it they are checked by type and size only, and the admin System page says so. The ClamAV client was tested against a fake server, not a running ClamAV.
- Two-factor sign-in (authenticator app) is optional. `ADMIN_MFA_REQUIRED=true` makes it compulsory for the admin area; it is off by default. Rotating `SECRET_KEY` invalidates enrolled authenticators. There are no passkeys.
- Administrators are created on the server (`create_admin`), not in the UI.
- Backup and restore scripts exist (`deploy/backup.sh`, `deploy/restore.sh`), but **no backup has been restored on a real server yet**. CI restores a dump of an empty schema only.
- The FHIR file in a data export is best effort. It has **not been checked with a FHIR validator or another system**. The export ZIP is not encrypted, and its text is English only.
- **Nobody is alerted when something breaks.** The backend offers metrics (`/metrics`, needs `METRICS_TOKEN`), but no scraper, alert rules, tracing or error tracking are set up. There are structured logs, health endpoints and the admin System page.
- The job queue (`QUEUE_REMINDERS`) is off by default and has no service in the production compose file yet.
- `npm audit` reports moderate issues in development tooling (ESLint chain); none ship in the production build.

## Product
- Admin and feedback pages are English only; other pages have machine-generated Hindi and Odia that no native speaker has reviewed.
- Accessibility was checked with automated tools (axe-core in jsdom and in a real browser, including colour contrast). **No manual screen-reader pass has been done.**
- Performance: list endpoints are paginated and capped and the audit log has indexes for its filters, but there has been **no load test**. Do not claim capacity figures.
- Caregiver access is built but off by default (`FEATURE_FAMILY`). An adult's caregiver cannot see whether a dose was taken and is not alerted about it.
- Doctor-side accounts, real notifications to clinics and adverse-event review by administrators are not built.
- AI provider adapters are tested against a fake HTTP layer, not live vendor APIs; vendor request formats and model names change, so run the admin Test button after configuring.
- Provider health counters live in process memory (per instance, reset on restart).

## Android
- The Capacitor app is a proof of concept: it builds, but **has not been run on a phone or emulator**. It has no server push, no reminder calls with the app closed, no read-aloud or dictation, and no Google sign-in. Details: `docs/MOBILE_ARCHITECTURE_DECISION.md`.
- Phone reminders cover the next 7 days and can arrive late or, on some phones, not at all. They are an aid, not a safety system.
- The app needs a connection. Health data is never stored for offline reading.
- The Expo app builds and typechecks, but was not run on a device either. It has no screens for registration, uploads or manual lab entry.

## AI safety review and generics (added after Phase 9)
- The AI's medical statements (interactions, contraindications, allergy cross-reactions, side effects, generic product lists) come from a general-purpose model and have **not** been reviewed by a clinician. They are labelled as such and can be wrong or incomplete; "nothing reported" is not "safe".
- **AI prices are estimates only.** A model has no access to real prices. They are shown as ranges for a stated pack, are not sourced or dated, and may be far from what a pharmacy charges. Treat them as a prompt to ask a pharmacist, not as a quote.
- A suggested generic is checked only for matching active ingredients, strength and form (no unit conversion). Fillers, dyes and bioequivalence are not assessed.
- Brand names are model recall for the Indian market and can be out of date or wrong; products the server cannot match are discarded, which can also hide a real one.
- Not verified against a live provider; every run makes model calls (no caching), so cost and latency grow with the number of medicines (reviews are capped at 12 medicines, generics at 8).

## Reminder calls (WebRTC)
- Planned for after launch (`LAUNCH.md`), and off by default. The backend rules are covered by tests; the push adapters (FCM, APNs VoIP), aiortc media, TURN and the phone app were **not run against real services or devices**. See `docs/REMINDER_CALLS.md` for the full list, including app-store policy and Android battery-optimisation caveats.
- Spoken text is English; there is no two-way audio; only the most recently used phone rings; refill and expiry alerts don't ring.

# Mobile architecture decision: Expo to Capacitor

**Decision (December 2026):** the Android app will be the web app, packaged with Capacitor, with its pages inside the app. A proof of concept is in [`frontend/`](../frontend) (`capacitor.config.ts`, `android/`, `lib/native.ts`).
**The Expo app in [`mobile/`](../mobile) stays** and remains the only app that can ring for a reminder call. It may be removed only when every row of the exit list below is proven on real devices.

## Why

- Two front ends for one product already differed: the Expo app has no registration, onboarding, lab entry, document upload, diet planner or admin pages, and each new feature had to be built twice.
- The web app already works from 320 px with bottom navigation, 44 px targets, large text and three languages.
- FastAPI and PostgreSQL are unchanged. The app is one more client of the same API and the same authorization.

This replaces rule 03 §4 ("do not embed the web UI in a WebView as a shortcut") at the owner's request. The concern behind that rule is still valid, so phone behaviour is built explicitly: Android back button, system insets, local reminders, share sheet, offline state.

## Findings of the evaluation

| Question | Finding |
|---|---|
| Next.js 15 static export | Works. All pages are client-rendered behind the API, with no server actions, route handlers, middleware or `next/image`. One dynamic route blocked it: `/care/book/[doctorId]` is now `/care/book?doctor=<id>`, and the website redirects the old address. |
| Server-side features lost in the export | The `/api/v1` proxy, security headers and redirects. The app calls the API address directly; the content-security policy moves to a `<meta>` tag (`frame-ancestors` and HSTS do not apply to packed pages). |
| Bundled or remote pages | **Bundled.** A remote `server.url` would let whoever controls the website change the app after review, breaks without a connection, and risks rejection as a web wrapper. The cost: a web fix reaches the app only through a new release. The server can refuse old versions (`426 CLIENT_UPGRADE_REQUIRED`). |
| Sessions | Requests go through Android's HTTP client (`CapacitorHttp`), so no CORS rule was added to the server. The session stays in an HttpOnly cookie in the app's private cookie store; backups and device transfer are switched off. CSRF tokens work as on the web. |
| Google sign-in | Hidden in the app. Google blocks OAuth in embedded web views. It needs the native Google sign-in and a new server endpoint. |
| Reloading a deep page | Capacitor answers every address without a file extension with the start page, so a full reload returns to the dashboard. Normal navigation is not affected. |

### Expo integrations

| Expo integration | Capacitor state |
|---|---|
| FCM push | Built with `@capacitor/push-notifications`, off until a Firebase project is set up (`ANDROID_RELEASE.md`). Ordinary notifications only, no ringing. Not tried with a real project. |
| Notifee full-screen incoming call | **Gap.** No official plugin. Needs a small native plugin (full-screen intent, foreground service). |
| react-native-webrtc and in-call manager | WebView has WebRTC, but answering while the app is closed and audio routing need the same native plugin. |
| expo-speech, dictation | **Gap.** Android WebView has neither browser speech recognition nor browser text-to-speech. The app detects this and hides or explains the buttons. |
| Dose reminders | Local notifications for the next 7 days, without a server or Firebase. The Expo app does not have this. |

## Parity

State meaning: *built* = code present and unit-tested; *packed* = included in an APK that builds. **Nothing here has been run on a phone or emulator yet: none was available.**

| Journey | Expo | Capacitor |
|---|---|---|
| Sign in, two-factor code, sign out | built | packed |
| Register, verify email, reset password, onboarding | website only | packed |
| Today, take/skip/undo a dose | built | packed |
| Records: view and search / upload / download | view only | packed (download through the Android share sheet) |
| Labs: trends / manual entry / scan | trends only | packed |
| Safety, assistant, care search, sharing, emergency | built | packed |
| Diet planner, feedback, settings, administration | partly | packed |
| Reminder without a connection | no | packed |
| Server push with the app closed | built, needs Firebase | built, needs Firebase |
| Reminder call that rings with the app closed | built, untested on devices | **missing** |
| Read aloud | reminder calls only | **missing** |
| Dictation | no | **missing** |
| Google sign-in | no | no |

## Risks

1. **WebView differences.** Behaviour depends on the phone's WebView version. Test on the oldest supported Android (8.0, API 26) and on a low-memory phone.
2. **Late reminders.** Android may delay inexact alarms, and some manufacturers stop them. The settings page says reminders can be late. They are an aid, not a safety system.
3. **Store review.** Health apps must complete Google Play's health declaration and publish a privacy policy.
4. **Two packages.** The proof of concept uses `org.example.medicare.web` so both apps can be installed together. The final id must be chosen before the first upload to Google Play and can never change.

## Before Expo can be removed

- [ ] Every *packed* journey passes on at least three physical phones (Android 8, a current version, a low-memory device), with TalkBack and at 200 % font size.
- [ ] The session survives restarting the app and the phone; signing out clears cookies, reminders and shared files.
- [ ] Reminders arrive with the screen off, in battery saver and after a restart of the phone.
- [ ] Server push works against a real Firebase project.
- [ ] Reminder calls ring with the app closed, or the owner decides in writing to drop them.
- [ ] Upload, camera, location and the share sheet work, including after a permission is refused.
- [ ] Existing Expo users have a tested way to move (new package or same signing key).

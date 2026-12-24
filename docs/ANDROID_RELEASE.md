# Android builds and releases (Capacitor)

Why the app is built this way: [`MOBILE_ARCHITECTURE_DECISION.md`](MOBILE_ARCHITECTURE_DECISION.md). The Expo app has its own guide in `mobile/ANDROID_SETUP_AND_TEST.md`.

## Build a debug APK on your computer

Needs Node 24 or newer (the Capacitor CLI refuses older versions), JDK 21 and the Android SDK (`ANDROID_HOME`). Gradle downloads SDK platform 37 by itself if the licences are accepted.

```bash
cd frontend
npm ci
# 10.0.2.2 is this computer seen from the Android emulator. For a real phone use the computer's address.
MOBILE_API_ORIGIN=http://10.0.2.2:8000 MOBILE_ALLOW_HTTP=1 npm run build:native
cd android && ./gradlew assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

PowerShell: set the variables first with `$env:MOBILE_API_ORIGIN = "http://10.0.2.2:8000"`. Stop `next dev` before building; both use `.next`.

Plain `http` works only in debug builds. Release builds refuse it twice: in `build-native.mjs` and in the Android manifest.

| Variable | Meaning |
|---|---|
| `MOBILE_API_ORIGIN` | Server address, without a path. It is fixed inside the app. |
| `MOBILE_VERSION` | Version name such as `1.2.0`, also sent to the server as `X-Client-Version` |
| `MOBILE_VERSION_CODE` | Whole number that must rise with every Google Play upload |
| `ANDROID_KEYSTORE_PATH`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD` | Signing. Without them a release build is left unsigned. |

## GitHub Actions (`.github/workflows/android.yml`)

| Trigger | Result |
|---|---|
| Pull request touching `frontend/` | Debug APK as an artifact. `ci.yml` runs all tests and also proves that the static bundle builds. No secrets are used. |
| *Run workflow* with a version | All of `ci.yml`, then signed APK and AAB with checksums, kept 90 days |
| *Run workflow* with **publish** ticked, from `main` | As above, then waits for approval and uploads a **draft** to the internal testing track |

### One-time setup

1. Create the upload key on your own computer. Keep a copy in a password manager or safe, and never commit it (`*.jks` and `*.keystore` are ignored by Git).
   ```bash
   keytool -genkeypair -v -keystore medicare-upload.jks -alias medicare -keyalg RSA -keysize 4096 -validity 10000
   ```
2. In *Settings > Environments* create **`android-release`**, limited to the `main` branch, with these secrets:
   `ANDROID_KEYSTORE_BASE64` (`base64 -w0 medicare-upload.jks`), `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.
3. Create **`play-store`** with **required reviewers** and the secret `PLAY_SERVICE_ACCOUNT_JSON`. **Without required reviewers there is no approval step**, because GitHub creates a missing environment without any protection.
4. Add the repository variable `MOBILE_API_ORIGIN`, for example `https://app.example.com`.
5. In Google Play Console create the app, enrol in Play App Signing and upload the first bundle by hand. The API cannot create an app.

## Before the first public release

- [x] Application id: `com.aditi.medicare`, in `capacitor.config.ts`, `android/app/build.gradle`, `strings.xml`, the Java package and `android.yml`. It can never change after the first upload.
- [ ] Finish the device checklist in `MOBILE_ARCHITECTURE_DECISION.md`.
- [ ] Publish a privacy policy and complete Play Console's *Health apps* and *Data safety* forms.
- [ ] Check the permissions in the merged manifest against what the app does.
- [ ] Set the server's minimum supported app version only after a newer release is available to everyone.
- [ ] Settle the regulatory questions in [`SECURITY.md`](SECURITY.md) §10.

## Messages while the app is closed (Firebase)

The phone reminds of doses by itself. Messages from the server add what it cannot know: a child's doses, refills, family news, medicines added on another device. They say only that something is waiting. Without these steps the app is built without them:

1. In the [Firebase console](https://console.firebase.google.com) create a project (Analytics is not needed) and add an Android app with the package name `com.aditi.medicare`. Changing the application id later needs a new app here.
2. Put the content of the downloaded `google-services.json` in the repository **variable** `GOOGLE_SERVICES_JSON`. It is part of every APK, so it is not a secret.
3. Project settings > Service accounts > *Generate new private key*. This file **is** a secret: copy it only to the server, as `secrets/firebase.json` in the app directory, readable by user id 10001 (`sudo chown 10001 secrets/firebase.json && sudo chmod 400 secrets/firebase.json`).
4. In the server's `.env`: `FCM_PROJECT_ID=<project id>` and `FCM_SERVICE_ACCOUNT_FILE=/run/call-secrets/firebase.json`, then restart the worker.
5. Install a new build, turn on reminders in Settings, close the app and try it.

## If a release is bad

Stop the rollout in Play Console. Android does not install an older version over a newer one, so ship the previous code again with a higher `MOBILE_VERSION_CODE`. The API contract test (`backend/tests/test_api_contract.py`) keeps the server compatible with apps already installed.

## State

See [`TRANSFORMATION_STATUS.md`](TRANSFORMATION_STATUS.md) for what was actually run. The workflow file has not run on GitHub yet.

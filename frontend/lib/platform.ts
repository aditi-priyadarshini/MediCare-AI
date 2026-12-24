/**
 * One codebase, two builds. `npm run build` makes the website; `npm run build:native` makes the
 * static bundle that Capacitor packs into the Android app. The flag is fixed at build time, so the
 * website never downloads native code and the app never shows website-only features.
 */
export const IS_NATIVE = process.env.NEXT_PUBLIC_NATIVE === "1";

/** The website talks to its own origin (Next proxies /api/v1). The app needs the server's address. */
const API_ORIGIN = IS_NATIVE ? (process.env.NEXT_PUBLIC_API_ORIGIN ?? "") : "";

export const apiUrl = (path: string) => `${API_ORIGIN}/api/v1${path}`;

/** Lets the server refuse app versions it no longer supports (426 CLIENT_UPGRADE_REQUIRED). */
export const CLIENT_HEADERS: Record<string, string> = IS_NATIVE
  ? { "X-Client-Platform": "android", "X-Client-Version": process.env.NEXT_PUBLIC_APP_VERSION ?? "0.0.0" }
  : {};

/**
 * True only when android/app/google-services.json was there at build time (scripts/build-native.mjs).
 * Without Firebase's settings, registering for messages would crash the app.
 */
export const HAS_PUSH = IS_NATIVE && process.env.NEXT_PUBLIC_PUSH === "1";

/** Fired in the app after a successful change, so phone reminders can follow it. */
export const CHANGED_EVENT = "medicare:changed";
/** Fired in the app when the server no longer accepts this version. */
export const UPGRADE_EVENT = "medicare:upgrade";

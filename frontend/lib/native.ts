"use client";

/**
 * Everything that calls a phone feature. Import it only behind `IS_NATIVE` with `await import(...)`,
 * so the website bundle never contains it.
 */
import { App } from "@capacitor/app";
import { SystemBars, SystemBarsStyle } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { LocalNotifications } from "@capacitor/local-notifications";
import { PushNotifications } from "@capacitor/push-notifications";
import { Share } from "@capacitor/share";
import { ApiError, api } from "./api-client";
import { MAX_REMINDERS, planReminders, REMINDER_DAYS } from "./dose-reminders";
import { apiUrl, CLIENT_HEADERS, HAS_PUSH } from "./platform";
import type { Dose, Page } from "./types";

const CHANNEL = "dose-reminders";
const PREF = "medicare.phoneReminders";
const SHARE_DIR = "shared-files";

/* ------------------------------------------------------------------ reminders */
export const remindersOn = () => window.localStorage.getItem(PREF) === "1";

async function clearScheduled() {
  const { notifications } = await LocalNotifications.getPending();
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) });
}

export interface ReminderText {
  title: string;
  body: string;
  channel: string;
}

let running: Promise<number> = Promise.resolve(0);

/** Replaces the phone's pending reminders with what the server says is due. Returns how many are set. */
export function syncReminders(text: ReminderText): Promise<number> {
  // One at a time: two overlapping runs could cancel each other's work.
  running = running.catch(() => 0).then(async () => {
    if (!remindersOn()) return 0;
    if ((await LocalNotifications.checkPermissions()).display !== "granted") return 0;
    const now = new Date();
    const to = new Date(now.getTime() + REMINDER_DAYS * 86_400_000);
    const doses = await api<Page<Dose>>(
      `/doses?from=${encodeURIComponent(now.toISOString())}&to=${encodeURIComponent(to.toISOString())}&status=pending&limit=100`,
    );
    const plan = planReminders(doses.items, now);
    await LocalNotifications.createChannel({ id: CHANNEL, name: text.channel, importance: 4, visibility: 0 });
    await clearScheduled();
    if (plan.length) {
      await LocalNotifications.schedule({
        notifications: plan.map((p) => ({
          id: p.id,
          title: text.title,
          body: text.body,
          channelId: CHANNEL,
          schedule: { at: p.at, allowWhileIdle: true },
        })),
      });
    }
    // Up to when this phone reminds by itself: the server sends a message only for what lies beyond,
    // or was added since. Cut short when there were more doses than alarms.
    const cut = plan.length === MAX_REMINDERS || doses.total > doses.items.length;
    // Not waited for: on a phone without Google's services the answer may never come.
    void registerPush(cut ? (plan.at(-1)?.at ?? now) : to).catch(() => undefined);
    return plan.length;
  });
  return running;
}

/* ------------------------------------------------------------------ messages from the server */
let token: Promise<string> | null = null;
const tokenListeners: Array<{ remove: () => Promise<void> }> = [];

/** Firebase's address of this installation. Asked for once each time the app starts. */
function pushToken(): Promise<string> {
  token ??= new Promise<string>((resolve, reject) => {
    void (async () => {
      tokenListeners.push(
        await PushNotifications.addListener("registration", (t) => resolve(t.value)),
        await PushNotifications.addListener("registrationError", (e) => reject(new Error(e.error))),
      );
      await PushNotifications.register();
    })().catch(reject);
  });
  token.catch(() => (token = null));
  return token;
}

async function registerPush(until: Date) {
  if (!HAS_PUSH) return;
  const push_token = await pushToken();
  if (!remindersOn()) return; // turned off while waiting
  await api("/devices", {
    method: "POST",
    body: { platform: "android", push_token, app_version: CLIENT_HEADERS["X-Client-Version"], notifications: true, reminders_until: until.toISOString() },
  });
}

/** Makes the address invalid, which also works when nobody is signed in any more. */
async function stopPush() {
  if (!HAS_PUSH) return;
  token = null;
  for (const l of tokenListeners.splice(0)) await l.remove(); // the one for taps stays
  await PushNotifications.unregister();
}

/** Asks Android for permission. Call only from a button press. */
export async function turnRemindersOn(text: ReminderText): Promise<{ allowed: boolean; count: number }> {
  const { display } = await LocalNotifications.requestPermissions();
  if (display !== "granted") return { allowed: false, count: 0 };
  window.localStorage.setItem(PREF, "1");
  try {
    return { allowed: true, count: await syncReminders(text) };
  } catch (e) {
    window.localStorage.removeItem(PREF);
    throw e;
  }
}

export async function turnRemindersOff() {
  window.localStorage.removeItem(PREF);
  await running.catch(() => 0);
  await clearScheduled();
  await stopPush();
}

/* ------------------------------------------------------------------ files */
const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

/** Copies made for sharing live in the app's private cache and are removed the next time it starts. */
export const clearSharedFiles = () =>
  Filesystem.rmdir({ path: SHARE_DIR, directory: Directory.Cache, recursive: true }).catch(() => undefined);

/** Downloads a private file with the current session and opens Android's save/share sheet. */
export async function openFile(path: string, fileName: string) {
  const res = await fetch(apiUrl(path), { headers: CLIENT_HEADERS, credentials: "include", cache: "no-store" });
  if (!res.ok) throw new ApiError(res.status, "FILE", "The file could not be downloaded. Try again.");
  const safeName = fileName.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(-100) || "file";
  const { uri } = await Filesystem.writeFile({
    path: `${SHARE_DIR}/${safeName}`,
    directory: Directory.Cache,
    data: await toBase64(await res.blob()),
    recursive: true,
  });
  try {
    await Share.share({ title: safeName, files: [uri] });
  } catch (e) {
    // Closing the sheet without choosing is not an error.
    if (!/cancel/i.test(String((e as Error)?.message))) throw e;
  }
}

/* ------------------------------------------------------------------ app events */
export interface BridgeHandlers {
  onResume: () => void;
  onReminderTap: () => void;
  onMessageTap: () => void;
}

/** Clock and battery stay readable: light on the dark theme, dark on the light one. Follows every change. */
export function matchSystemBars(): () => void {
  const root = document.documentElement;
  const apply = () => void SystemBars.setStyle({ style: root.dataset.theme === "dark" ? SystemBarsStyle.Dark : SystemBarsStyle.Light }).catch(() => undefined);
  apply();
  const watch = new MutationObserver(apply);
  watch.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  return () => watch.disconnect();
}

/** Android back button, return to the app, and taps on a reminder. Returns a function that removes them. */
export async function connect({ onResume, onReminderTap, onMessageTap }: BridgeHandlers): Promise<() => void> {
  const handles = await Promise.all([
    App.addListener("backButton", ({ canGoBack }) => {
      // An open dialog or drawer closes first: they already listen for Escape.
      const open = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"], [role="menu"]')].pop();
      if (open) {
        open.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        return;
      }
      const home = ["/", "/dashboard", "/login"].includes(window.location.pathname);
      if (canGoBack && !home) window.history.back();
      else void App.minimizeApp();
    }),
    App.addListener("resume", onResume),
    LocalNotifications.addListener("localNotificationActionPerformed", onReminderTap),
    ...(HAS_PUSH ? [PushNotifications.addListener("pushNotificationActionPerformed", onMessageTap)] : []),
  ]);
  return () => handles.forEach((h) => void h.remove());
}

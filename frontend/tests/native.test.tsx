/** The Android build: address, headers, reminders, back button and start-up without a connection. */
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_REMINDERS, planReminders } from "@/lib/dose-reminders";
import type { Dose } from "@/lib/types";

const cap = vi.hoisted(() => ({
  listeners: {} as Record<string, (e: { canGoBack: boolean }) => void>,
  minimize: vi.fn(),
  permission: "granted",
  pending: [] as Array<{ id: number }>,
  schedule: vi.fn(),
  cancel: vi.fn(),
  write: vi.fn(async () => ({ uri: "file:///cache/shared-files/x" })),
  share: vi.fn(async () => ({})),
  register: vi.fn(async () => undefined),
  unregister: vi.fn(async () => undefined),
}));
const on = (name: string, fn: never) => {
  cap.listeners[name] = fn;
  return Promise.resolve({ remove: vi.fn() });
};
vi.mock("@capacitor/app", () => ({ App: { addListener: on, minimizeApp: cap.minimize } }));
vi.mock("@capacitor/local-notifications", () => ({
  LocalNotifications: {
    addListener: on,
    checkPermissions: async () => ({ display: cap.permission }),
    requestPermissions: async () => ({ display: cap.permission }),
    getPending: async () => ({ notifications: cap.pending }),
    createChannel: vi.fn(),
    schedule: cap.schedule,
    cancel: cap.cancel,
  },
}));
vi.mock("@capacitor/filesystem", () => ({ Directory: { Cache: "CACHE" }, Filesystem: { writeFile: cap.write, rmdir: vi.fn(async () => undefined) } }));
vi.mock("@capacitor/push-notifications", () => ({ PushNotifications: { addListener: on, register: cap.register, unregister: cap.unregister } }));
vi.mock("@capacitor/share", () => ({ Share: { share: cap.share } }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const TEXT = { title: "Medicine time", body: "Open the app", channel: "Reminders" };
const dose = (over: Partial<Dose>) => ({ id: "d", status: "pending", scheduled_at: "2026-12-01T08:00:00Z", medication_name: "Metformin", ...over }) as Dose;
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const NOW = new Date("2026-12-01T00:00:00Z");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_NATIVE", "1");
  vi.stubEnv("NEXT_PUBLIC_API_ORIGIN", "https://api.example.com");
  vi.stubEnv("NEXT_PUBLIC_APP_VERSION", "1.2.3");
  vi.resetModules();
  window.localStorage.clear();
  document.body.innerHTML = "";
  cap.permission = "granted";
  cap.pending = [];
  vi.clearAllMocks();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("planReminders", () => {
  it("plans one reminder per future moment and skips answered or past doses", () => {
    const plan = planReminders(
      [dose({}), dose({ medication_name: "Aspirin" }), dose({ status: "taken", scheduled_at: "2026-12-01T09:00:00Z" }), dose({ scheduled_at: "2026-11-30T09:00:00Z" }), dose({ scheduled_at: null })],
      NOW,
    );
    expect(plan.map((p) => p.at.toISOString())).toEqual(["2026-12-01T08:00:00.000Z"]);
  });
  it("uses stable ids that fit a 32-bit integer, soonest first, up to the limit", () => {
    const many = Array.from({ length: 90 }, (_, i) => dose({ scheduled_at: new Date(NOW.getTime() + (90 - i) * 3_600_000).toISOString() }));
    const plan = planReminders(many, NOW);
    expect(plan).toHaveLength(MAX_REMINDERS);
    expect(plan[0]!.at < plan[1]!.at).toBe(true);
    expect(plan.every((p) => Number.isInteger(p.id) && p.id < 2 ** 31)).toBe(true);
    expect(planReminders(many, NOW)).toEqual(plan);
  });
});

describe("requests from the app", () => {
  it("go to the server address with the version headers, and announce changes", async () => {
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);
    const changed = vi.fn();
    window.addEventListener("medicare:changed", changed);
    const { api } = await import("@/lib/api-client");
    await api("/doses");
    expect(changed).not.toHaveBeenCalled();
    await api("/doses/1/take", { method: "POST", body: {} });
    expect(changed).toHaveBeenCalledTimes(1);
    window.removeEventListener("medicare:changed", changed);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.example.com/api/v1/doses");
    expect(init.headers).toMatchObject({ "X-Client-Platform": "android", "X-Client-Version": "1.2.3" });
    expect(init.credentials).toBe("include");
  });
  it("on the website stay same-origin without those headers", async () => {
    vi.stubEnv("NEXT_PUBLIC_NATIVE", "");
    const fetchMock = vi.fn(async () => json({}));
    vi.stubGlobal("fetch", fetchMock);
    const { api } = await import("@/lib/api-client");
    await api("/doses");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/doses");
    expect(init.headers).toEqual({});
    expect(init.credentials).toBe("same-origin");
  });
});

describe("a version the server no longer accepts", () => {
  it("covers the app with an update message and keeps the emergency number", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({ error: { code: "CLIENT_UPGRADE_REQUIRED", message: "old" } }, 426)));
    cap.pending = [{ id: 1 }];
    const { api } = await import("@/lib/api-client");
    const { AuthProvider } = await import("@/lib/auth-context");
    const { NativeEvents } = await import("@/components/native/NativeBridge");
    render(<AuthProvider><NativeEvents /></AuthProvider>);
    await act(async () => void (await api("/profile").catch(() => undefined)));
    expect(await screen.findByRole("heading", { name: "Update MediCare AI to continue" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /112/ })).toHaveAttribute("href", "tel:112");
    // Nobody is signed in, so the phone's reminders go too. Waiting also keeps this out of the next test.
    await waitFor(() => expect(cap.cancel).toHaveBeenCalledWith({ notifications: [{ id: 1 }] }));
  });
});

describe("phone reminders", () => {
  it("replace old ones, never carry a medicine name, and stop when turned off", async () => {
    const soon = new Date(Date.now() + 3_600_000).toISOString();
    vi.stubGlobal("fetch", vi.fn(async () => json({ items: [dose({ scheduled_at: soon })], total: 1, limit: 100, offset: 0 })));
    cap.pending = [{ id: 7 }];
    const n = await import("@/lib/native");
    expect(await n.syncReminders(TEXT)).toBe(0); // off until the person turns it on
    expect(cap.schedule).not.toHaveBeenCalled();
    expect(await n.turnRemindersOn(TEXT)).toEqual({ allowed: true, count: 1 });
    expect(cap.cancel).toHaveBeenCalledWith({ notifications: [{ id: 7 }] });
    expect(JSON.stringify(cap.schedule.mock.calls)).not.toContain("Metformin");
    await n.turnRemindersOff();
    expect(n.remindersOn()).toBe(false);
    expect(cap.cancel).toHaveBeenCalledTimes(2);
  });
  it("stay off when Android refuses, or when the schedule cannot be read", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => json({}, 500)));
    const n = await import("@/lib/native");
    cap.permission = "denied";
    expect(await n.turnRemindersOn(TEXT)).toEqual({ allowed: false, count: 0 });
    cap.permission = "granted";
    await expect(n.turnRemindersOn(TEXT)).rejects.toThrow();
    expect(n.remindersOn()).toBe(false);
  });
});

describe("messages from the server", () => {
  const TOKEN = "firebase-address-of-this-phone";
  const answerToken = () => (cap.listeners.registration as unknown as (t: { value: string }) => void)({ value: TOKEN });
  function server() {
    const soon = new Date(Date.now() + 3_600_000).toISOString();
    const calls: Array<{ path: string; body: Record<string, unknown> }> = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === "POST") calls.push({ path: new URL(url).pathname, body: JSON.parse(String(init.body)) as Record<string, unknown> });
      return json({ items: [dose({ scheduled_at: soon })], total: 1, limit: 100, offset: 0 });
    }));
    return calls;
  }

  it("tell the server which phone this is, and up to when it reminds by itself", async () => {
    vi.stubEnv("NEXT_PUBLIC_PUSH", "1");
    const calls = server();
    const changed = vi.fn();
    window.addEventListener("medicare:changed", changed);
    const n = await import("@/lib/native");
    // Turned on although Google has not answered, and may never do so.
    expect(await n.turnRemindersOn(TEXT)).toEqual({ allowed: true, count: 1 });
    await waitFor(() => expect(cap.register).toHaveBeenCalledTimes(1));
    expect(calls).toEqual([]);
    answerToken();
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toMatchObject({ path: "/api/v1/devices", body: { platform: "android", push_token: TOKEN, notifications: true, app_version: "1.2.3" } });
    const days = (new Date(String(calls[0]!.body.reminders_until)).getTime() - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(7);
    expect(changed).not.toHaveBeenCalled(); // or registering would start the next round, for ever
    window.removeEventListener("medicare:changed", changed);
    await n.syncReminders(TEXT);
    await waitFor(() => expect(calls).toHaveLength(2));
    expect(cap.register).toHaveBeenCalledTimes(1);
    await n.turnRemindersOff();
    expect(cap.unregister).toHaveBeenCalledTimes(1);
  });

  it("are never asked for in a build without Firebase, where that would crash the app", async () => {
    server();
    const n = await import("@/lib/native");
    await n.turnRemindersOn(TEXT);
    await n.turnRemindersOff();
    expect(cap.register).not.toHaveBeenCalled();
    expect(cap.unregister).not.toHaveBeenCalled();
  });
});

describe("files and the back button", () => {
  it("shares a private file from the app cache under a safe name", async () => {
    // Node's Response makes a Node Blob, which jsdom's FileReader refuses. A WebView has only one Blob.
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, blob: async () => new Blob(["pdf"]) })));
    const n = await import("@/lib/native");
    await n.openFile("/records/1/file", "../../blood test.pdf");
    const arg = (cap.write.mock.calls as unknown as Array<[{ path: string; directory: string; data: string }]>)[0]![0];
    expect(arg.data).toBe(btoa("pdf"));
    expect(arg.path).toBe("shared-files/.._.._blood test.pdf");
    expect(arg.directory).toBe("CACHE");
    expect(cap.share).toHaveBeenCalled();
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    await expect(n.openFile("/records/1/file", "x")).rejects.toThrow("could not be downloaded");
  });
  it("closes an open dialog first, then goes back, and leaves the app from the dashboard", async () => {
    const n = await import("@/lib/native");
    await n.connect({ onResume: vi.fn(), onReminderTap: vi.fn(), onMessageTap: vi.fn() });
    const back = vi.spyOn(window.history, "back").mockImplementation(() => undefined);
    const escape = vi.fn();
    document.body.innerHTML = '<div role="dialog"></div>';
    document.querySelector("div")!.addEventListener("keydown", (e) => escape(e.key));
    cap.listeners.backButton!({ canGoBack: true });
    expect(escape).toHaveBeenCalledWith("Escape");
    expect(back).not.toHaveBeenCalled();
    document.body.innerHTML = "";
    window.history.pushState({}, "", "/labs");
    cap.listeners.backButton!({ canGoBack: true });
    expect(back).toHaveBeenCalledTimes(1);
    window.history.pushState({}, "", "/dashboard");
    cap.listeners.backButton!({ canGoBack: true });
    expect(cap.minimize).toHaveBeenCalledTimes(1);
  });
});

describe("start-up without a connection", () => {
  it("does not claim the person is signed out, and recovers", async () => {
    const fetchMock = vi.fn(async (): Promise<Response> => { throw new TypeError("offline"); });
    vi.stubGlobal("fetch", fetchMock);
    const { AuthProvider, useAuth } = await import("@/lib/auth-context");
    const { Unreachable, OfflineBanner } = await import("@/components/layout/Connection");
    function Probe() {
      const { status } = useAuth();
      return status === "unreachable" ? <Unreachable /> : <p>{status}</p>;
    }
    render(<AuthProvider><OfflineBanner /><Probe /></AuthProvider>);
    expect(await screen.findByText("We can’t reach MediCare AI")).toBeInTheDocument();
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event("offline")));
    expect(screen.getByText(/You are offline/)).toBeInTheDocument();
    fetchMock.mockImplementation(async () => json({ error: { code: "UNAUTHENTICATED", message: "x" } }, 401));
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() => expect(screen.getByText("anonymous")).toBeInTheDocument());
  });
});

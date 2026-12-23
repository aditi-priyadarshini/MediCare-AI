import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import * as axeMatchers from "vitest-axe/matchers";
import { beforeEach, describe, expect, it, vi } from "vitest";

expect.extend(axeMatchers);
const axe = configureAxe({ rules: { region: { enabled: false } } });
declare module "vitest" {
  interface Assertion {
    toHaveNoViolations(): void;
  }
}

const router = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/dashboard" }));
const logout = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/auth-context", () => ({
  useAuth: () => ({ status: "authenticated", user: { role: "patient", email_verified: true, display_name: "Asha", email: "a@x.in" }, logout }),
}));
vi.mock("@/components/native/NativeBridge", () => ({ ReminderSync: () => null }));
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));

import AppLayout from "@/app/(app)/layout";
import { ConsentCard } from "@/components/settings/ConsentCard";
import { ApiError } from "@/lib/api-client";
import { ExperienceProvider } from "@/lib/experience";
import type { Consent, ConsentType } from "@/lib/types";

const consent = (consent_type: ConsentType, over: Partial<Consent> = {}): Consent => ({
  consent_type, required: false, granted: false, needs_review: false, policy_version: null, recorded_at: null,
  text: { language: "en", label: `Label ${consent_type}`, description: "What it means.", hash: `h-${consent_type}` },
  ...over,
});
let consents: Consent[];
let profile: { onboarding_completed: boolean; consents_to_review?: string[] };
let failWith: ApiError | null;
const puts = () => apiMock.mock.calls.filter(([, o]) => o?.method === "PUT").map(([p, o]) => [p, o.body]);

beforeEach(() => {
  router.replace.mockClear();
  logout.mockClear();
  failWith = null;
  profile = { onboarding_completed: true, consents_to_review: [] };
  apiMock.mockReset().mockImplementation(async (path: string, o?: { method?: string; body?: { granted: boolean } }) => {
    if (path === "/profile") {
      return { display_name: "Asha", preferred_language: "en", accessibility_preferences: {}, ...profile };
    }
    if (path.startsWith("/consents/") && o?.method === "PUT") {
      if (failWith) throw failWith;
      const type = path.split("/")[2];
      consents = consents.map((c) => (c.consent_type === type ? { ...c, granted: o.body!.granted, needs_review: false } : c));
      const open = consents.filter((c) => c.needs_review).map((c) => c.consent_type);
      profile = { onboarding_completed: consents.every((c) => !c.required || c.granted), consents_to_review: open };
      return consents;
    }
    if (path.startsWith("/consents")) return consents;
    if (path.startsWith("/notifications/unread-count")) return { count: 0 };
    return { items: [], total: 0, limit: 20, offset: 0 };
  });
});

describe("settings", () => {
  it("shows the server's text and sends its hash with the answer", async () => {
    consents = [consent("ai_context")];
    const user = userEvent.setup();
    render(<ConsentCard />);
    await user.click(await screen.findByRole("checkbox", { name: /Label ai_context/ }));
    await waitFor(() => expect(screen.getByRole("checkbox")).toBeChecked());
    expect(puts()).toEqual([["/consents/ai_context", { granted: true, text_hash: "h-ai_context" }]]);
    expect(screen.getByText(/already sent or done cannot be taken back/)).toBeInTheDocument();
  });

  it("asks openly about a changed text instead of showing an unticked box", async () => {
    consents = [consent("reminder_email", { needs_review: true, policy_version: "2026-11-14" })];
    const user = userEvent.setup();
    const { container } = render(<ConsentCard />);
    expect(await screen.findByText("The wording changed since you agreed")).toBeInTheDocument();
    expect(screen.queryByRole("checkbox")).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
    await user.click(screen.getByRole("button", { name: "No, keep it off" }));
    expect(await screen.findByRole("checkbox")).not.toBeChecked();
    expect(puts()).toEqual([["/consents/reminder_email", { granted: false, text_hash: "h-reminder_email" }]]);
  });

  it("calls a permission that was never asked before new, not changed", async () => {
    consents = [consent("ai_external_provider", { needs_review: true })];
    render(<ConsentCard />);
    expect(await screen.findByText("A new permission needs your answer")).toBeInTheDocument();
  });

  it("loads the new text when it changed in the meantime", async () => {
    consents = [consent("ai_context")];
    failWith = new ApiError(409, "CONSENT_TEXT_CHANGED", "This text has changed.");
    const user = userEvent.setup();
    render(<ConsentCard />);
    await user.click(await screen.findByRole("checkbox"));
    expect(await screen.findByText("This text has changed.")).toBeInTheDocument();
    expect(apiMock.mock.calls.filter(([p]) => String(p).startsWith("/consents?"))).toHaveLength(2);
    expect(screen.getByRole("checkbox")).not.toBeChecked();
  });
});

describe("the gate in front of the app", () => {
  const app = () => render(<ExperienceProvider><AppLayout><h1>Dashboard</h1></AppLayout></ExperienceProvider>);

  it("asks only the open questions when a required text changed, then opens the app", async () => {
    consents = [
      consent("terms_of_service", { required: true, granted: true, policy_version: "1" }),
      consent("privacy_policy", { required: true, needs_review: true, policy_version: "1" }),
      consent("ai_context", { granted: true, policy_version: "1" }),
      consent("reminder_email", { needs_review: true, policy_version: "1" }),
    ];
    profile = { onboarding_completed: false, consents_to_review: ["privacy_policy", "reminder_email"] };
    const user = userEvent.setup();
    const { container } = app();
    const title = await screen.findByRole("heading", { name: "Please read this again" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(router.replace).not.toHaveBeenCalled();
    expect(screen.getAllByRole("checkbox")).toHaveLength(2);
    for (const box of screen.getAllByRole("checkbox")) expect(box).not.toBeChecked();
    expect(await axe(container)).toHaveNoViolations();

    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please accept the required items");
    expect(puts()).toEqual([]);

    await user.click(screen.getByRole("checkbox", { name: /Label privacy_policy/ }));
    await user.click(screen.getByRole("button", { name: "Save and continue" }));
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(puts()).toEqual([
      ["/consents/privacy_policy", { granted: true, text_hash: "h-privacy_policy" }],
      ["/consents/reminder_email", { granted: false, text_hash: "h-reminder_email" }],
    ]);
  });

  it("lets somebody who does not agree sign out", async () => {
    consents = [consent("privacy_policy", { required: true, needs_review: true })];
    profile = { onboarding_completed: false, consents_to_review: ["privacy_policy"] };
    app();
    await userEvent.setup().click(await screen.findByRole("button", { name: "Sign out" }));
    expect(logout).toHaveBeenCalled();
  });

  it("only shows a notice when the open question is optional", async () => {
    consents = [];
    profile = { onboarding_completed: true, consents_to_review: ["reminder_email"] };
    app();
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review it in Settings" })).toHaveAttribute("href", "/settings#privacy");
  });

  it("still sends a new person to the full setup, also with an older server", async () => {
    consents = [];
    profile = { onboarding_completed: false };
    app();
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/onboarding"));
  });
});

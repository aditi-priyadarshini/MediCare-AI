/** Whole-page checks for screens that had none: they render, state the truth, and pass axe. */
import { render, screen, waitFor } from "@testing-library/react";
import { configureAxe } from "vitest-axe";
import * as axeMatchers from "vitest-axe/matchers";
import { beforeEach, describe, expect, it, vi } from "vitest";

expect.extend(axeMatchers);
const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));
const auth = vi.hoisted(() => ({ status: "anonymous", role: "admin", pathname: "/admin" }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ status: auth.status, user: { id: "me", email: "boss@example.com", role: auth.role }, logout: vi.fn() }) }));
vi.mock("next/navigation", () => ({ usePathname: () => auth.pathname, useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/profile-context", () => ({ useProfile: () => ({ profile: { timezone: "Asia/Kolkata" } }), useOptionalProfile: () => null }));

import AdminDirectoryPage from "@/app/(app)/admin/directory/page";
import AdminSystemPage from "@/app/(app)/admin/system/page";
import NotificationsPage from "@/app/(app)/notifications/page";
import SafetyAiPage from "@/app/(app)/safety/ai/page";
import SafetyPage from "@/app/(app)/safety/page";
import Home from "@/app/page";
import { AdminShell } from "@/components/layout/AdminShell";
import { I18nProvider } from "@/lib/i18n";
import { ADMIN_PAGES } from "@/lib/nav";

const page = (items: unknown[], total = items.length) => ({ items, total, limit: 20, offset: 0, notice: "" });
const replies: Record<string, unknown> = {};
beforeEach(() => {
  auth.status = "anonymous";
  for (const k of Object.keys(replies)) delete replies[k];
  apiMock.mockReset();
  apiMock.mockImplementation(async (path: string) => {
    const key = Object.keys(replies).find((k) => path.startsWith(k));
    if (!key) throw new Error(`unexpected call ${path}`);
    return replies[key];
  });
});
const show = (ui: React.ReactNode) => render(<I18nProvider language="en">{ui}</I18nProvider>);

describe("landing page", () => {
  it("offers sign-in and registration, labels the sample, and passes axe", async () => {
    const { container } = show(<Home />);
    const join = screen.getAllByRole("link", { name: "Create your account" }); // at the top and at the end
    expect(join).toHaveLength(2);
    join.forEach((link) => expect(link).toHaveAttribute("href", "/register"));
    // Every picture of the app says that it is an example: five screens in the large phone, five beside the text.
    expect(container.querySelectorAll(".phone-screen")).toHaveLength(10);
    expect(screen.getAllByText("Example")).toHaveLength(10);
    expect(screen.getByText(/not a medical device/)).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(await axe(container)).toHaveNoViolations();
  });
  it("sends a signed-in visitor back to the dashboard", () => {
    auth.status = "authenticated";
    show(<Home />);
    expect(screen.getAllByRole("link", { name: "Open my dashboard" })[0]).toHaveAttribute("href", "/dashboard");
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });
});

describe("safety pages say where answers come from", () => {
  it("does not mention AI answers when no model is connected", async () => {
    replies["/assistant/status"] = { mode: "evidence_only", consent_granted: false, notices: [] };
    const { container } = show(<SafetyPage />);
    await waitFor(() => expect(apiMock).toHaveBeenCalled());
    expect(await screen.findByText(/limited set of sourced rules/)).toBeInTheDocument();
    expect(screen.queryByText(/written by AI/i)).toBeNull();
    expect(await axe(container)).toHaveNoViolations();
  });
  it("offers the AI tools only once a model is connected", async () => {
    replies["/assistant/status"] = { mode: "llm", consent_granted: false, notices: [] };
    show(<SafetyPage />);
    expect(await screen.findByRole("link", { name: /Ask the AI about medicines/ })).toHaveAttribute("href", "/safety/ai");
    expect(screen.getByText("Some answers here are written by AI")).toBeInTheDocument();
  });
  it("replaces the AI page with a way forward when there is no model", async () => {
    replies["/assistant/status"] = { mode: "evidence_only", consent_granted: false, notices: [] };
    show(<SafetyAiPage />);
    expect(await screen.findByRole("link", { name: "Check my medicines" })).toHaveAttribute("href", "/safety/medicines");
  });
});

describe("notifications page", () => {
  it("groups by day, pages, and passes axe", async () => {
    replies["/notifications/unread-count"] = { count: 1 };
    replies["/notifications?"] = page([
      { id: "a", title: "Dose due", body: "Open the app", due_at: "2026-11-17T08:00:00Z", read_at: null },
      { id: "b", title: "Refill", body: "Running low", due_at: "2026-11-16T08:00:00Z", read_at: "x" },
    ], 45);
    const { container } = show(<NotificationsPage />);
    expect(await screen.findByText("Refill")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(2);
    expect(screen.getByText("1–20 of 45")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("admin", () => {
  it("shows every admin page in its own navigation and a way back, and passes axe", async () => {
    const { container } = show(<AdminShell><h1>Page</h1></AdminShell>);
    const nav = screen.getByRole("navigation", { name: "Administration" });
    expect([...nav.querySelectorAll("a")].map((a) => a.getAttribute("href")).sort()).toEqual(ADMIN_PAGES.map((p) => p.href).sort());
    expect(screen.getByRole("link", { name: "Patient app" })).toHaveAttribute("href", "/dashboard");
    expect(await axe(container)).toHaveNoViolations();
  });
  it("lists problems before passing checks", async () => {
    replies["/admin/system"] = {
      environment: "production", checked_at: "2026-12-01T00:00:00Z", features: { scan: true }, settings: [{ name: "Session length", value: "24 hours", note: null }],
      checks: [{ id: "db", label: "Database", state: "ok", detail: "Answered." }, { id: "worker", label: "Reminder worker", state: "error", detail: "Never ran." }],
    };
    const { container } = show(<AdminSystemPage />);
    const rows = await screen.findAllByText(/Database|Reminder worker/);
    expect(rows.map((r) => r.textContent)).toEqual(["Reminder worker", "Database"]);
    expect(screen.getByText("Problem")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
  it("shows an error, not an all-clear, when the system check fails", async () => {
    show(<AdminSystemPage />);
    expect(await screen.findByText("Could not check the system")).toBeInTheDocument();
  });
  it("needs a named source before a doctor can be added", async () => {
    replies["/doctors/search"] = page([]);
    replies["/pharmacies/search"] = page([]);
    replies["/admin/provider-sources"] = page([]);
    const { container } = show(<AdminDirectoryPage />);
    await screen.findByText("No doctors yet");
    screen.getByRole("button", { name: "Add a doctor" }).click();
    expect(await screen.findByText("Add a source first")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    expect(await axe(container)).toHaveNoViolations();
  });
});

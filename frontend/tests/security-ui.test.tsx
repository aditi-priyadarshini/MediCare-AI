import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import * as axeMatchers from "vitest-axe/matchers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";

expect.extend(axeMatchers);
const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { id: "u1", email: "a@example.com", role: "patient" } }) }));

import { SecuritySection } from "@/components/settings/SecuritySection";

const sessions = [
  { id: "s1", device_name: "Chrome on Windows", device_platform: "web", created_at: "2026-12-01T08:00:00Z", last_seen_at: null, expires_at: "2026-12-30T08:00:00Z", current: true },
  { id: "s2", device_name: "Android app", device_platform: "android", created_at: "2026-12-02T08:00:00Z", last_seen_at: "2026-12-03T08:00:00Z", expires_at: "2026-12-30T08:00:00Z", current: false },
];
let enabled = false;
let verify: () => unknown = () => ({ recovery_codes: ["aaaa-bbbb", "cccc-dddd"] });

beforeEach(() => {
  enabled = false;
  verify = () => ({ recovery_codes: ["aaaa-bbbb", "cccc-dddd"] });
  apiMock.mockReset();
  apiMock.mockImplementation(async (path: string) => {
    if (path === "/security/mfa") return { enabled, enabled_at: null, recovery_codes_left: enabled ? 2 : 0, available: true, required: false };
    if (path === "/security/sessions") return sessions;
    if (path === "/security/mfa/setup") return { secret: "ABCDEFGH", otpauth_uri: "otpauth://totp/x?secret=ABCDEFGH" };
    if (path === "/security/mfa/verify") { const out = verify(); enabled = true; return out; }
    if (path.startsWith("/security/activity")) return { items: [{ id: "a", action: "auth.login_failed", ip: "10.0.0.1", created_at: "2026-12-01T08:00:00Z" }], total: 1, limit: 10, offset: 0 };
    return undefined;
  });
});

describe("SecuritySection", () => {
  it("turns on two-step sign-in: password, key, code, then recovery codes once", async () => {
    render(<SecuritySection />);
    await userEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Your password"), "my password");
    await userEvent.click(within(dialog).getByRole("button", { name: "Continue" }));
    expect(await within(dialog).findByText("ABCD EFGH")).toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("6-digit code from the app"), "123456");
    await userEvent.click(within(dialog).getByRole("button", { name: "Continue" }));
    expect(await within(dialog).findByText("aaaa-bbbb")).toBeInTheDocument();
    expect(apiMock).toHaveBeenCalledWith("/security/mfa/verify", { method: "POST", body: { code: "123456" } });
    await userEvent.click(within(dialog).getByRole("button", { name: "I have saved them" }));
    expect(await screen.findByText("2 recovery codes left. Create new ones before you run out.")).toBeInTheDocument();
    expect(screen.queryByText("aaaa-bbbb")).toBeNull();
  });

  it("keeps the dialog open and shows the server's message when the code is wrong", async () => {
    verify = () => { throw new ApiError(422, "MFA_INVALID", "That code is not right."); };
    render(<SecuritySection />);
    await userEvent.click(await screen.findByRole("button", { name: "Turn on" }));
    await userEvent.type(screen.getByLabelText("Your password"), "pw");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await userEvent.type(await screen.findByLabelText("6-digit code from the app"), "000000");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText("That code is not right.")).toBeInTheDocument();
  });

  it("signs another device out only after a confirmation, and never offers it for this device", async () => {
    render(<SecuritySection />);
    await userEvent.click(await screen.findByRole("button", { name: "Sign out Android app" }));
    expect(screen.queryByRole("button", { name: "Sign out Chrome on Windows" })).toBeNull();
    expect(apiMock).not.toHaveBeenCalledWith("/security/sessions/s2", expect.anything());
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/security/sessions/s2", { method: "DELETE" }));
  });

  it("puts a wrong current password beside its field", async () => {
    apiMock.mockImplementation(async (path: string) => {
      if (path === "/security/password") throw new ApiError(403, "REAUTH_FAILED", "Your current password is not correct.");
      if (path === "/security/sessions") return sessions;
      return { enabled: false, recovery_codes_left: 0, available: true, required: false };
    });
    render(<SecuritySection />);
    await userEvent.click(screen.getByRole("button", { name: "Change password" }));
    await userEvent.type(screen.getByLabelText("Current password"), "wrong");
    await userEvent.type(screen.getByLabelText("New password"), "a long enough passphrase");
    await userEvent.click(screen.getByRole("button", { name: "Save password" }));
    expect(await screen.findByText("Your current password is not correct.")).toBeInTheDocument();
    expect(screen.getByLabelText("Current password")).toHaveAttribute("aria-invalid", "true");
  });

  it("has no axe violations", async () => {
    const { container } = render(<SecuritySection />);
    await screen.findByText("Chrome on Windows");
    expect(await axe(container)).toHaveNoViolations();
  });
});

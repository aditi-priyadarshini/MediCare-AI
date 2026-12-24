/** Policies open without an account, and closing an account takes more than one tap. */
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import * as axeMatchers from "vitest-axe/matchers";
import { beforeEach, describe, expect, it, vi } from "vitest";

expect.extend(axeMatchers);
const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
const logout = vi.hoisted(() => vi.fn(async () => undefined));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ logout }) }));

import DeleteAccountPage from "@/app/delete-account/page";
import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";
import { DeleteAccount } from "@/components/settings/DeleteAccount";
import { ApiError } from "@/lib/api-client";
import { I18nProvider } from "@/lib/i18n";

const show = (ui: React.ReactNode) => render(<I18nProvider language="en">{ui}</I18nProvider>);

describe("policy pages", () => {
  it.each([
    ["Privacy policy", PrivacyPage],
    ["Terms of service", TermsPage],
    ["Delete your MediCare AI account", DeleteAccountPage],
  ])("%s has one heading, links to the others and passes axe", async (title, Page) => {
    const { container } = show(<Page />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(title);
    for (const name of ["Privacy", "Terms", "Delete your account"]) expect(screen.getByRole("link", { name })).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
});

describe("deleting the account", () => {
  const assign = vi.fn();
  beforeEach(() => {
    apiMock.mockReset();
    logout.mockClear();
    assign.mockReset();
    vi.stubGlobal("location", { ...window.location, assign });
  });
  const fill = async () => {
    show(<DeleteAccount />);
    await userEvent.click(screen.getByRole("button", { name: "Delete my account" }));
    await userEvent.type(screen.getByLabelText("Your password"), "secret-password-1");
  };

  it("needs the password and the tick, then signs out", async () => {
    apiMock.mockResolvedValue(undefined);
    await fill();
    expect(screen.getByRole("button", { name: "Delete for good" })).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox", { name: /cannot be brought back/ }));
    await userEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    expect(apiMock).toHaveBeenCalledWith("/security/delete-account", { method: "POST", body: { password: "secret-password-1" } });
    await waitFor(() => expect(assign).toHaveBeenCalledWith("/"));
    expect(logout).toHaveBeenCalled();
  });

  it("stays signed in and says why when the server refuses", async () => {
    apiMock.mockRejectedValue(new ApiError(403, "REAUTH_FAILED", "That password is not correct."));
    await fill();
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    expect(await screen.findByText("That password is not correct.")).toBeInTheDocument();
    expect(logout).not.toHaveBeenCalled();
  });
});

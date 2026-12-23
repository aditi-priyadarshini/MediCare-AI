import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import * as axeMatchers from "vitest-axe/matchers";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";

expect.extend(axeMatchers);
const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));

import { DataExport } from "@/components/settings/DataExport";

const row = (status: string) => ({
  id: "e1", status, created_at: "2026-12-23T08:00:00Z",
  expires_at: status === "ready" ? "2026-12-30T08:00:00Z" : null, file_size: status === "ready" ? 2048 : null,
});
let current: ReturnType<typeof row> | null;
let passwordNeeded: boolean;
let onPost: () => unknown;

beforeEach(() => {
  current = null;
  passwordNeeded = true;
  onPost = () => (current = row("pending"));
  apiMock.mockReset();
  apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
    if (path.endsWith("/link")) return { path: "/security/data-export/download?token=t", file_name: "data.zip" };
    if (opts?.method === "POST") return onPost();
    return { export: current, password_needed: passwordNeeded };
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("DataExport", () => {
  it("asks for the password, then says the file is being made", async () => {
    const { container } = render(<DataExport />);
    await userEvent.click(await screen.findByRole("button", { name: "Make my file" }));
    const dialog = screen.getByRole("dialog");
    expect(await axe(container)).toHaveNoViolations();
    await userEvent.type(within(dialog).getByLabelText("Your password"), "my password");
    await userEvent.click(within(dialog).getByRole("button", { name: "Make my file" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Making your file"));
    expect(apiMock).toHaveBeenCalledWith("/security/data-export", { method: "POST", body: { password: "my password" } });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("button", { name: "Make my file" })).toBeDisabled();
  });

  it("keeps the dialog open with the reason when the password is wrong", async () => {
    onPost = () => { throw new ApiError(403, "REAUTH_FAILED", "That password is not correct."); };
    render(<DataExport />);
    await userEvent.click(await screen.findByRole("button", { name: "Make my file" }));
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Your password"), "wrong");
    await userEvent.click(within(dialog).getByRole("button", { name: "Make my file" }));
    expect(await within(dialog).findByText("That password is not correct.")).toBeInTheDocument();
  });

  it("does not ask for a password the account does not have", async () => {
    passwordNeeded = false;
    render(<DataExport />);
    await userEvent.click(await screen.findByRole("button", { name: "Make my file" }));
    expect(screen.queryByLabelText("Your password")).toBeNull();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Make my file" }));
    await waitFor(() => expect(apiMock).toHaveBeenCalledWith("/security/data-export", { method: "POST", body: {} }));
  });

  it("notices by itself when the file is ready", async () => {
    current = row("running");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<DataExport />);
    expect(await screen.findByText(/Making your file/)).toBeInTheDocument();
    current = row("ready");
    await act(() => vi.advanceTimersByTimeAsync(3100));
    expect(await screen.findByText(/^Ready: 2.* KB, made on 23 Dec 2026\. We delete it on 30 Dec 2026\.$/)).toBeInTheDocument();
  });

  it("gets a fresh link for each download", async () => {
    current = row("ready");
    const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.getAttribute("href")).toContain("/security/data-export/download?token=t");
    });
    render(<DataExport />);
    await userEvent.click(await screen.findByRole("button", { name: "Download" }));
    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(apiMock).toHaveBeenCalledWith("/security/data-export/e1/link", { method: "POST" });
  });

  it("says so when making the file failed", async () => {
    current = row("failed");
    render(<DataExport />);
    expect(await screen.findByText(/could not be made/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Make my file" })).toBeEnabled();
  });
});

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import * as axeMatchers from "vitest-axe/matchers";
import { beforeEach, describe, expect, it, vi } from "vitest";

expect.extend(axeMatchers);
const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));

import { TimelineView } from "@/components/timeline/TimelineView";
import { ToastProvider } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import { FeaturesProvider, useFeatures } from "@/lib/features";
import { I18nProvider } from "@/lib/i18n";
import type { TimelineEvent } from "@/lib/timeline";

const ev = (over: Partial<TimelineEvent>): TimelineEvent => ({
  event_id: `x:${over.title}`, resource_id: "r1", category: "labs", kind: "lab_result", title: "HbA1c", detail: "7.1 %", day: "2026-05-02",
  occurred_at: null, date_basis: "event", verification_status: "patient_reported", has_file: false, ...over,
});
const EVENTS = [
  ev({}),
  ev({ title: "Annual check", category: "documents", kind: "document_added", detail: "City Lab", date_basis: "recorded", has_file: true }),
  ev({ title: "", event_id: "e:1", category: "emergency", kind: "emergency_practice", detail: null, day: "2026-04-01", occurred_at: "2026-04-01T04:30:00Z", verification_status: null }),
  ev({ title: "Something new", category: "future", kind: "from_a_newer_server", day: "2026-03-01" }),
];
const RECORD = {
  id: "r1", record_type: "lab_report", title: "Annual check", record_date: null, provider_name: "City Lab", notes: null, status: "active",
  verification_status: "patient_reported", has_file: false, file_name: null, file_content_type: null, file_size: null, created_at: "2026-05-02T00:00:00Z",
};
let items: TimelineEvent[];
beforeEach(() => {
  items = EVENTS;
  apiMock.mockReset();
  apiMock.mockImplementation(async (p: string) => {
    if (p.startsWith("/timeline?")) return { items, total: items.length === 0 ? 0 : 120, limit: 50, offset: 0, timezone: "Asia/Kolkata" };
    if (p === "/records/r1") return RECORD;
    throw new Error(`unexpected ${p}`);
  });
});
const show = () => render(<I18nProvider language="en"><ToastProvider><TimelineView /></ToastProvider></I18nProvider>);
const lastQuery = () => new URLSearchParams(String(apiMock.mock.calls.filter((c) => String(c[0]).startsWith("/timeline")).at(-1)![0]).split("?")[1]);

describe("health timeline", () => {
  it("groups by day, is honest about dates and practice runs, and passes axe", async () => {
    const { container } = show();
    const day = (await screen.findByRole("heading", { name: "2 May 2026" })).closest("section")!;
    expect(within(day).getAllByRole("listitem")).toHaveLength(2);
    expect(within(day).getByText(/Date not known/)).toBeInTheDocument();
    expect(screen.getByText("Nobody was contacted")).toBeInTheDocument();
    expect(screen.getByText(/10:00 am/i)).toBeInTheDocument(); // 04:30 UTC on the patient's clock
    expect(screen.getByText("Health event")).toBeInTheDocument();
    expect(await axe(container)).toHaveNoViolations();
  });
  it("leaves doses out until asked, and starts again at the first page when a filter changes", async () => {
    const user = userEvent.setup();
    show();
    await screen.findByText("HbA1c");
    expect(lastQuery().get("include_doses")).toBe("false");
    await user.click(screen.getByRole("button", { name: /Next/ }));
    await waitFor(() => expect(lastQuery().get("offset")).toBe("50"));
    await user.click(screen.getByRole("checkbox", { name: /every dose/ }));
    await waitFor(() => expect(lastQuery().get("include_doses")).toBe("true"));
    expect(lastQuery().get("offset")).toBe("0");
    await user.selectOptions(screen.getByLabelText("Show"), "doses");
    await waitFor(() => expect(lastQuery().get("category")).toBe("doses"));
    await user.type(screen.getByLabelText(/^Search/), "met 5%");
    await waitFor(() => expect(lastQuery().get("q")).toBe("met 5%"));
  });
  it("opens a document in place", async () => {
    show();
    await userEvent.click(await screen.findByRole("button", { name: "Open Annual check" }));
    expect(await screen.findByRole("dialog", { name: "Annual check" })).toBeInTheDocument();
  });
  it("shows the answer to the newest filter even when an older one arrives late", async () => {
    let releaseOld = () => {};
    apiMock.mockImplementation((p: string) => {
      const labs = p.includes("category=labs");
      const reply = { items: [ev({ title: labs ? "Right" : "Wrong" })], total: 1, limit: 50, offset: 0, timezone: "Asia/Kolkata" };
      return labs ? Promise.resolve(reply) : new Promise((r) => (releaseOld = () => r(reply)));
    });
    show();
    await userEvent.selectOptions(screen.getByLabelText("Show"), "labs");
    expect(await screen.findByText("Right")).toBeInTheDocument();
    releaseOld();
    await waitFor(() => expect(apiMock.mock.calls.length).toBeGreaterThan(2));
    expect(await screen.findByText("Right")).toBeInTheDocument();
    expect(screen.queryByText("Wrong")).toBeNull();
  });
  it("tells an empty record from an empty search, and says when it is switched off", async () => {
    items = [];
    const { unmount } = show();
    expect(await screen.findByText("Nothing here yet")).toBeInTheDocument();
    await userEvent.selectOptions(screen.getByLabelText("Show"), "labs");
    expect(await screen.findByText("Nothing matches")).toBeInTheDocument();
    unmount();
    apiMock.mockRejectedValue(new ApiError(404, "FEATURE_DISABLED", "off"));
    show();
    expect(await screen.findByText("The timeline is not switched on")).toBeInTheDocument();
  });
});

describe("feature switches", () => {
  const Probe = () => <p>{useFeatures().timeline ? "on" : "off"}</p>;
  it("follow the server and stay off when it cannot be asked", async () => {
    apiMock.mockResolvedValue({ features: { timeline: true } });
    const { unmount } = render(<FeaturesProvider><Probe /></FeaturesProvider>);
    expect(await screen.findByText("on")).toBeInTheDocument();
    unmount();
    apiMock.mockRejectedValue(new Error("down"));
    render(<FeaturesProvider><Probe /></FeaturesProvider>);
    expect(screen.getByText("off")).toBeInTheDocument();
  });
});

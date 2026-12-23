import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VitalsView } from "@/components/vitals/VitalsView";
import { eventHref, eventTitle, kindLabel, type TimelineEvent } from "@/lib/timeline";
import { localInput, readingText, vitalsGeometry, type Reading } from "@/lib/vitals";

const api = vi.fn();
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  api: (...args: unknown[]) => api(...args),
}));

const bp = (id: string, value: number, diastolic: number, measured_at: string): Reading => ({ id, kind: "blood_pressure", value, diastolic, measured_at, source: "patient" });
const two = [bp("r1", 130, 85, "2026-12-01T02:00:00Z"), bp("r2", 124, 80, "2026-12-11T02:00:00Z")];

beforeEach(() => {
  api.mockReset();
  api.mockImplementation(async (path: string) => {
    const kind = new URLSearchParams(path.split("?")[1]).get("kind");
    return { kind, unit: kind === "weight" ? "kg" : "mmHg", days: 90, total: kind === "weight" ? 0 : 2, readings: kind === "weight" ? [] : two };
  });
});

describe("VitalsView", () => {
  it("shows readings with unit, time and source, and no judgement", async () => {
    const { container } = render(<VitalsView />);
    expect(await screen.findByRole("img", { name: /Latest 124\/80 mmHg/ })).toBeInTheDocument();
    expect(within(screen.getAllByRole("listitem")[0]!).getByText("124/80 mmHg")).toBeInTheDocument();
    expect(screen.getAllByText(/entered by you/)).toHaveLength(2);
    expect(container.textContent).not.toMatch(/normal|too high|healthy|hypertension/i);
    expect((await axe(container)).violations).toEqual([]);
  });

  it("needs both numbers of a blood pressure, then sends them", async () => {
    render(<VitalsView />);
    await userEvent.type(screen.getByLabelText("Upper number (mmHg)"), "128");
    await userEvent.click(screen.getByRole("button", { name: "Save reading" }));
    expect(await screen.findByText("Enter both numbers and the time.")).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Lower number (mmHg)"), "82");
    await userEvent.click(screen.getByRole("button", { name: "Save reading" }));
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    const sent = api.mock.calls.find((c) => c[0] === "/vitals")![1];
    expect(sent.body).toMatchObject({ kind: "blood_pressure", value: 128, diastolic: 82, measured_at: expect.stringMatching(/Z$/) });
  });

  it("asks before removing one, and says when there is nothing", async () => {
    render(<VitalsView />);
    await userEvent.click((await screen.findAllByRole("button", { name: /^Remove 124/ }))[0]!);
    await userEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" }));
    expect(api).toHaveBeenCalledWith("/vitals/r2", { method: "DELETE" });
    await userEvent.selectOptions(screen.getByLabelText("Show"), "weight");
    expect(await screen.findByText("Nothing in this period")).toBeInTheDocument();
  });
});

describe("helpers", () => {
  it("spaces points by time and copes with one reading", () => {
    const g = vitalsGeometry([...two.slice(0, 1), bp("m", 120, 80, "2026-12-02T02:00:00Z"), two[1]!], 100, 100, 10);
    expect(g.upper.map((p) => Math.round(p.x))).toEqual([10, 18, 90]);
    expect(vitalsGeometry(two.slice(0, 1), 100, 100).upper[0]!.x).toBe(50);
  });
  it("writes readings and local times", () => {
    expect(readingText({ value: 70.5, diastolic: null }, "kg")).toBe("70.5 kg");
    expect(localInput(new Date(2026, 0, 5, 7, 3))).toBe("2026-01-05T07:03");
  });
});

it("the timeline names a reading and links to the readings page", () => {
  const event = { category: "readings", kind: "blood_pressure_measured", title: "130/85 mmHg" } as TimelineEvent;
  expect([kindLabel(event.kind), eventTitle(event), eventHref(event)]).toEqual(["Blood pressure", "130/85 mmHg", "/vitals"]);
});

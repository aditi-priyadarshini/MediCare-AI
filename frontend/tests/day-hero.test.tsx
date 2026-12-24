import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { DayHero } from "@/components/dashboard/DayHero";
import type { Dose } from "@/lib/types";

vi.mock("@/components/family/ProfileSwitcher", () => ({ HomeSwitcher: () => null }));

const H = 3_600_000;
const dose = (id: string, hours: number, over: Partial<Dose> = {}): Dose => ({
  id, medication_id: id, schedule_id: "s", scheduled_at: new Date(Date.now() + hours * H).toISOString(), status: "pending", taken_at: null,
  note: null, supply_id: null, units_used: null, overdue: false, medication_name: `Medicine ${id}`, dose_text: "5 mg", ...over,
});
const show = (today: Dose[]) => render(<DayHero name="Asha" context="Hi" today={today} timeZone="Asia/Kolkata" />);

describe("top of the home screen", () => {
  it("says in words what the ring shows, and names the dose that comes next", () => {
    const { container, rerender } = show([dose("A", -3, { status: "taken" }), dose("B", 2), dose("C", 5)]);
    expect(screen.getByRole("img", { name: "1 of 3 doses taken today" })).toBeInTheDocument();
    expect(container.querySelectorAll('[role="img"] circle')).toHaveLength(3);
    expect(screen.getByText("Medicine B 5 mg")).toBeInTheDocument();
    expect(screen.getByText(/Next dose/)).toBeInTheDocument();
    expect(screen.queryByText("Medicine C 5 mg")).toBeNull();
    const reel = () => container.querySelector<HTMLElement>(".odometer-reel")!.style.transform;
    expect(reel()).toBe("translateY(-10%)");
    rerender(<DayHero name="Asha" context="Hi" today={[dose("A", -3, { status: "taken" }), dose("B", 2, { status: "taken" })]} timeZone="Asia/Kolkata" />);
    expect(reel()).toBe("translateY(-20%)");
    expect(screen.getByText("No doses are waiting for you today.")).toBeInTheDocument();
  });
  it("never counts a skipped dose as taken, and puts an overdue one first", () => {
    show([dose("A", -5, { status: "skipped" }), dose("B", -3, { overdue: true }), dose("C", 2)]);
    expect(screen.getByRole("img", { name: "0 of 3 doses taken today" })).toBeInTheDocument();
    expect(screen.getByText(/Overdue/)).toBeInTheDocument();
    expect(screen.getByText("Medicine B 5 mg")).toBeInTheDocument();
  });
  it("shows no ring on a day without doses", () => {
    show([]);
    expect(screen.getByRole("heading", { level: 1, name: "Hello, Asha" })).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
  });
});

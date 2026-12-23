import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import { beforeEach, expect, it, vi } from "vitest";

const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));

import { AdherenceView, type Adherence } from "@/components/medications/AdherenceView";

const full: Adherence = {
  date_from: "2026-11-21", date_to: "2026-12-20", timezone: "Asia/Kolkata", days: 30, days_with_doses: 12,
  total: { planned: 20, taken: 15, skipped: 1, not_recorded: 4 }, unplanned_taken: 1,
  medicines: [{ medication_id: "m1", display_name: "Metformin", strength_text: "500 mg", status: "stopped", planned: 20, taken: 15, skipped: 1, not_recorded: 4 }],
};
beforeEach(() => void apiMock.mockReset().mockResolvedValue(full));

it("shows counts with their period, and never calls a gap missed", async () => {
  const { container } = render(<AdherenceView />);
  expect(await screen.findByRole("heading", { name: "15 of 20 doses recorded as taken" })).toBeInTheDocument();
  expect(screen.getByText(/2026-11-21 to 2026-12-20 \(Asia\/Kolkata\)/)).toHaveTextContent("12 of these 30 days");
  expect(screen.getByText("Metformin 500 mg")).toHaveTextContent("now stopped");
  expect(screen.getByText(/does not mean the dose was missed/)).toBeInTheDocument();
  expect(container.textContent).not.toMatch(/%/);
  expect((await axe(container)).violations).toEqual([]);
});

it("changes the period, and says when nothing was planned", async () => {
  render(<AdherenceView />);
  await screen.findByRole("heading", { name: /recorded as taken/ });
  apiMock.mockResolvedValue({ ...full, total: { planned: 0, taken: 0, skipped: 0, not_recorded: 0 }, medicines: [] });
  await userEvent.setup().selectOptions(screen.getByRole("combobox", { name: "Period" }), "7");
  expect(await screen.findByText("No planned doses in this period")).toBeInTheDocument();
  expect(apiMock).toHaveBeenLastCalledWith("/analytics/medication-adherence?days=7");
  expect(screen.getByText(/1 dose without a reminder time/)).toBeInTheDocument();
});

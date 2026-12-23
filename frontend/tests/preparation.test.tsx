import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import { beforeEach, expect, it, vi } from "vitest";

const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));

import { PreparationView, type Preparation } from "@/components/care/PreparationView";

const sheet: Preparation = {
  date_from: "2026-09-25", date_to: "2026-12-24", display_name: "Asha", date_of_birth: "1980-02-01",
  conditions: [], allergies: ["Penicillin (Rash)"],
  medicines: [{ id: "m1", display_name: "Aspirin", strength_text: null, dose_text: null, instructions: null, status: "paused", started_in_period: false }],
  labs: [{ id: "l1", test_name: "HbA1c", value: "7.2", unit: "%", flag: "high", observed_on: "2026-12-19", previous_value: "6.5", previous_on: "2026-06-01" }],
  reports: [], questions: [{ text: "I have paused Aspirin. Should I take it again?", source: "medication", source_id: "m1" }],
  missing: ["No strength is saved for Aspirin. Bring the pack."],
};
beforeEach(() => void apiMock.mockReset().mockResolvedValue(sheet));

it("shows the sheet, adds the person's own questions without sending them, and prints", async () => {
  const user = userEvent.setup();
  const print = vi.spyOn(window, "print").mockImplementation(() => {});
  const { container } = render(<PreparationView />);
  expect(await screen.findByText(/Should I take it again/)).toBeInTheDocument();
  expect(screen.getByText(/Before: 6\.5 on 1 Jun 2026/)).toHaveTextContent("Above report range");
  expect(screen.getByText(/Bring the pack/)).toBeInTheDocument();
  await user.type(screen.getByLabelText(/Your own questions/), "Can I travel?{enter}{enter}  Next visit?");
  expect(screen.getByText("Can I travel?", { selector: "li" })).toBeInTheDocument();
  expect(screen.getByText("Next visit?", { selector: "li" })).toBeInTheDocument();
  expect(apiMock).toHaveBeenCalledTimes(1);
  expect((await axe(container)).violations).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Print this sheet" }));
  expect(print).toHaveBeenCalledOnce();
  await user.selectOptions(screen.getByLabelText("Period"), "365");
  expect(apiMock).toHaveBeenLastCalledWith("/preparation?days=365");
});

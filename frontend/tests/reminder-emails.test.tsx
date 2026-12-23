import { StrictMode } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import { beforeEach, expect, it, vi } from "vitest";
import { ReminderEmailCard } from "@/components/settings/ReminderEmailCard";

const api = vi.fn();
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  api: (...args: unknown[]) => api(...args),
}));

const saved = { email_doses: true, email_supplies: true, email_appointments: true, quiet_from: null, quiet_to: null };
beforeEach(() => {
  api.mockReset(); // in braces: a returned function would be run as clean-up
});

it("saves the chosen kinds and quiet hours", async () => {
  api.mockResolvedValue(saved);
  const { container } = render(<ReminderEmailCard />);
  await userEvent.click(await screen.findByLabelText("Medicines running low, used up or expiring"));
  await userEvent.click(screen.getByLabelText(/Quiet hours/));
  expect(screen.getByLabelText("Quiet from")).toHaveValue("22:00");
  expect((await axe(container)).violations).toEqual([]);
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(await screen.findByText("Saved.")).toBeInTheDocument();
  expect(api).toHaveBeenLastCalledWith("/notifications/preferences", {
    method: "PUT",
    body: { ...saved, email_supplies: false, quiet_from: "22:00", quiet_to: "07:00" },
  });
});

it("switching quiet hours off sends no times", async () => {
  api.mockResolvedValue({ ...saved, quiet_from: "21:30:00", quiet_to: "06:00:00" });
  render(<ReminderEmailCard />);
  expect(await screen.findByLabelText("Quiet from")).toHaveValue("21:30");
  await userEvent.click(screen.getByLabelText(/Quiet hours/));
  await userEvent.click(screen.getByRole("button", { name: "Save" }));
  expect(api.mock.lastCall![1].body).toMatchObject({ quiet_from: null, quiet_to: null });
});

it("keeps what was typed when a second answer arrives late", async () => {
  const answers: Array<(v: unknown) => void> = [];
  api.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
  render(<StrictMode><ReminderEmailCard /></StrictMode>);
  await act(async () => answers.at(-1)!({ ...saved }));
  await userEvent.click(await screen.findByLabelText(/Quiet hours/));
  await act(async () => answers.forEach((resolve) => resolve({ ...saved })));
  expect(screen.getByLabelText(/Quiet hours/)).toBeChecked();
});

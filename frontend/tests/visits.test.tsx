import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { axe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { VisitActions } from "@/components/care/VisitActions";
import { statusBadge, type Appointment } from "@/lib/care";
import { upcomingRequests } from "@/lib/dashboard";

const api = vi.fn();
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  api: (...args: unknown[]) => api(...args),
}));

const appt = (over: Partial<Appointment> = {}): Appointment => ({
  id: "a1", doctor: { id: "d1", display_name: "Dr Amy", clinic_name: null, phone: null, city: "X" },
  preferred_date: "2026-01-10", preferred_window: "any", reason: null, mode: "request_only", status: "request_only",
  status_text: "", provider_reference: null, provider_responded_at: null, provider_message: null, created_at: "2026-01-01T00:00:00Z", ...over,
});

beforeEach(() => api.mockReset());

describe("VisitActions", () => {
  it("records the visit with its day", async () => {
    api.mockResolvedValue({});
    const done = vi.fn();
    const { container, rerender } = render(<VisitActions appointment={appt()} onChange={done} />);
    await userEvent.click(screen.getByRole("button", { name: "Record the visit, Dr Amy" }));
    expect((await axe(container)).violations).toEqual([]);
    await userEvent.selectOptions(screen.getByLabelText("What happened"), "no_show");
    await userEvent.click(screen.getByRole("button", { name: "Save visit" }));
    await waitFor(() => expect(done).toHaveBeenCalled());
    rerender(<VisitActions appointment={appt({ status: "no_show" })} onChange={done} />);
    expect(screen.queryByRole("button", { name: "Save visit" })).not.toBeInTheDocument();
    expect(api).toHaveBeenCalledWith("/appointments/a1/complete", { method: "POST", body: { outcome: "no_show", visit_date: "2026-01-10" } });
  });

  it("leaves the outcome to a connected clinic, and only notes on a closed request", () => {
    const { rerender } = render(<VisitActions appointment={appt({ mode: "provider", status: "confirmed" })} onChange={() => {}} />);
    expect(screen.queryByRole("button", { name: /Record the visit/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Another day/ })).toBeInTheDocument();
    rerender(<VisitActions appointment={appt({ status: "completed" })} onChange={() => {}} />);
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["My notes", "Documents"]);
  });

  it("asks for a day before moving", async () => {
    render(<VisitActions appointment={appt()} onChange={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /Another day/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save new day" }));
    expect(await screen.findByText("Choose a day.")).toBeInTheDocument();
    expect(api).not.toHaveBeenCalled();
  });

  it("deletes a note only after a second tap", async () => {
    api.mockResolvedValue([{ id: "n1", note: "Come back in March", created_at: "2026-01-11T00:00:00Z" }]);
    render(<VisitActions appointment={appt()} onChange={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /My notes/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete note" }));
    expect(api).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Delete for good" }));
    expect(api).toHaveBeenCalledWith("/appointments/a1/notes/n1", { method: "DELETE", body: undefined });
  });
});

describe("a note with a reminder", () => {
  it("sends the chosen day", async () => {
    api.mockResolvedValue([]);
    render(<VisitActions appointment={appt()} onChange={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /My notes/ }));
    await userEvent.type(screen.getByLabelText("New note"), "Back soon");
    fireEvent.change(screen.getByLabelText(/Remind me on/), { target: { value: "2099-03-01" } });
    await userEvent.click(screen.getByRole("button", { name: "Save note" }));
    expect(api).toHaveBeenCalledWith("/appointments/a1/notes", { method: "POST", body: { note: "Back soon", remind_on: "2099-03-01" } });
  });
});

describe("documents", () => {
  const rec = (id: string, title: string) => ({ id, title, record_type: "other", record_date: null, status: "active" });
  it("offers only records that are not linked yet, and links the chosen one", async () => {
    api.mockImplementation(async (path: string) =>
      path === "/appointments/a1/documents" ? [rec("r1", "Letter")] : { items: [rec("r1", "Letter"), rec("r2", "Scan")], total: 2, limit: 100, offset: 0 },
    );
    const { container } = render(<VisitActions appointment={appt()} onChange={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /Documents/ }));
    const pick = await screen.findByLabelText("Add from your records");
    expect([...pick.querySelectorAll("option")].map((o) => o.textContent)).toEqual(["Choose a document", "Scan"]);
    expect((await axe(container)).violations).toEqual([]);
    await userEvent.selectOptions(pick, "r2");
    await userEvent.click(screen.getByRole("button", { name: "Add document" }));
    expect(api).toHaveBeenCalledWith("/appointments/a1/documents/r2", { method: "PUT" });
    await userEvent.click(screen.getByRole("button", { name: "Take off: Letter" }));
    expect(api).toHaveBeenCalledWith("/appointments/a1/documents/r1", { method: "DELETE" });
  });
});

describe("statuses", () => {
  it("survives one it does not know", () => {
    expect(statusBadge("something_new").label).toMatch(/Update the app/);
  });
  it("shows only open requests as upcoming", () => {
    const all = [appt(), appt({ id: "a2", status: "rescheduled" }), appt({ id: "a3", status: "completed" })];
    expect(upcomingRequests(all, "2026-01-01").map((a) => a.id)).toEqual(["a1"]);
  });
});

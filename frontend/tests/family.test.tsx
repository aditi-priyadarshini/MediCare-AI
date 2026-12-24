import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";
import { timesHere, type GrantGiven, type GrantReceived } from "@/lib/family";

const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));

import { FamilyView } from "@/components/family/FamilyView";

const mine: GrantGiven = {
  id: "g1", caregiver_name: "Ravi", caregiver_email: "ravi@example.com", permissions: ["view_medications"],
  status: "active", expires_at: null, accepted_at: "2026-12-20T08:00:00Z", created_at: "2026-12-20T08:00:00Z",
};
const theirs: GrantReceived = {
  id: "g2", patient_id: null, patient_name: "Meera", permissions: ["view_profile", "view_appointments"], status: "waiting", expires_at: null,
};
let given: GrantGiven[];
let received: GrantReceived[];
let onSend: (path: string, opts: { method?: string; body?: Record<string, unknown> }) => unknown;

beforeEach(() => {
  given = [];
  received = [];
  onSend = () => undefined;
  apiMock.mockReset().mockImplementation(async (path: string, opts?: { method?: string; body?: Record<string, unknown> }) => {
    if (opts?.method) return onSend(path, opts);
    if (path.startsWith("/family/grants")) return { given, received, consent: { language: "en", label: "I agree", description: "They see it.", hash: "h".repeat(64) } };
    if (path.startsWith("/family/access-logs"))
      return {
        items: given.length ? [{ id: "l1", caregiver_name: "Ravi", resource_type: "view_medications", action: "viewed", medicine: null, created_at: "2026-12-21T08:00:00Z" }] : [],
        total: given.length, limit: 20, offset: 0,
      };
    return {
      patient_name: "Meera", timezone: "Asia/Kolkata", permissions: theirs.permissions,
      summary: {
        generated_at: "2026-12-21T08:00:00Z", categories: ["conditions"], date_from: null, date_to: null, profile: null,
        conditions: [{ display_name: "Asthma", status: "active", onset_date: null, verification_status: "patient_reported" }],
        allergies: null, medications: null, labs: null, records: null, limitations: [],
      },
      appointments: [{ doctor_name: "Dr Rao", preferred_date: "2027-01-05", preferred_window: "morning", status: "request_only" }],
    };
  });
});

it("gives access only to what was ticked, after agreeing", async () => {
  const user = userEvent.setup();
  const sent = vi.fn(() => ({ ...mine, status: "waiting" }));
  onSend = sent;
  const { container } = render(<FamilyView />);
  expect(await screen.findByText(/Being family gives nobody access/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Give someone access" }));
  for (const box of screen.getAllByRole("checkbox")) expect(box).not.toBeChecked();
  expect((await axe(container)).violations).toEqual([]);
  await user.type(screen.getByRole("textbox", { name: /Their name/ }), "Ravi");
  await user.type(screen.getByRole("textbox", { name: /Their email/ }), "ravi@example.com");
  await user.click(screen.getByRole("button", { name: "Give access" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Choose at least one thing");
  await user.click(screen.getByRole("checkbox", { name: /^Medicines/ }));
  await user.click(screen.getByRole("checkbox", { name: /^I agree/ }));
  await user.click(screen.getByRole("checkbox", { name: /^Appointments/ })); // another choice needs another yes
  expect(screen.getByRole("checkbox", { name: /^I agree/ })).not.toBeChecked();
  await user.click(screen.getByRole("button", { name: "Give access" }));
  expect(sent).not.toHaveBeenCalled();
  await user.click(screen.getByRole("checkbox", { name: /^I agree/ }));
  await user.click(screen.getByRole("button", { name: "Give access" }));
  expect(await screen.findByText(/sees nothing until they accept/)).toBeInTheDocument();
  expect(sent).toHaveBeenCalledWith("/family/grants", {
    method: "POST",
    body: {
      caregiver_name: "Ravi", caregiver_email: "ravi@example.com", permissions: ["view_medications", "view_appointments"],
      expires_in_days: 90, text_hash: "h".repeat(64),
    },
  });
});

it("ends access after asking, and shows who looked", async () => {
  const user = userEvent.setup();
  given = [mine];
  const sent = vi.fn(() => void (given = [{ ...mine, status: "ended" }]));
  onSend = sent;
  render(<FamilyView />);
  expect(await screen.findByText(/Ravi looked at: Medicines/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "End access for Ravi" }));
  expect(sent).not.toHaveBeenCalled();
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "End access" }));
  expect(sent).toHaveBeenCalledWith("/family/grants/g1", { method: "DELETE" });
  expect(await screen.findByText("Ended")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "End access for Ravi" })).toBeNull();
});

it("accepts, then shows the other person's information under their name", async () => {
  const user = userEvent.setup();
  received = [theirs];
  onSend = () => void (received = [{ ...theirs, status: "active", patient_id: "p1" }]);
  const { container } = render(<FamilyView />);
  expect(await screen.findByText("Meera")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Open Meera" })).toBeNull();
  await user.click(screen.getByRole("button", { name: "Accept" }));
  await user.click(await screen.findByRole("button", { name: "Open Meera" }));
  expect(await screen.findByText(/information, not yours/)).toHaveTextContent("Meera");
  expect(screen.getByText("Asthma")).toBeInTheDocument();
  expect(screen.getByText(/Dr Rao/)).toHaveTextContent("Noted here, not sent to the clinic");
  expect((await axe(container)).violations).toEqual([]);
});

it("says so when access was ended meanwhile", async () => {
  const user = userEvent.setup();
  received = [{ ...theirs, status: "active", patient_id: "p1" }];
  const normal = apiMock.getMockImplementation()!;
  apiMock.mockImplementation(async (path: string, opts?: object) => {
    if (path.startsWith("/family/patients")) throw new ApiError(403, "GRANT_REVOKED", "You no longer have access to this person's records.");
    return normal(path, opts);
  });
  render(<FamilyView />);
  await user.click(await screen.findByRole("button", { name: "Open Meera" }));
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("no longer have access"));
});

it("changes a medicine: only what was edited, and asks before stopping", async () => {
  const user = userEvent.setup();
  received = [{ ...theirs, status: "active", patient_id: "p1", permissions: ["view_medications", "manage_medications"] }];
  const normal = apiMock.getMockImplementation()!;
  const med = { id: "m1", display_name: "Metformin", strength_text: "500 mg", dose_text: null, instructions: null, status: "active" };
  apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
    if (path === "/family/patients/p1/medications" && !opts?.method) return [med];
    const out = await normal(path, opts);
    return path.endsWith("/summary") ? { ...out, permissions: received[0]!.permissions } : out;
  });
  const sent = vi.fn();
  onSend = sent;
  const { container } = render(<FamilyView />);
  await user.click(await screen.findByRole("button", { name: "Open Meera" }));
  await user.click(await screen.findByRole("button", { name: "Change Metformin" }));
  const strength = screen.getByRole("textbox", { name: /Strength/ });
  await user.clear(strength);
  await user.type(strength, "850 mg");
  await user.selectOptions(screen.getByRole("combobox", { name: "Status" }), "stopped");
  expect((await axe(container)).violations).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(sent).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Stop it" }));
  expect(sent).toHaveBeenCalledWith("/family/patients/p1/medications/m1", { method: "PATCH", body: { strength_text: "850 mg", status: "stopped" } });
  expect(await screen.findByText("Saved. Meera has been told.")).toBeInTheDocument();
});

it("ticks seeing medicines together with changing them", async () => {
  const user = userEvent.setup();
  render(<FamilyView />);
  await user.click(await screen.findByRole("button", { name: "Give someone access" }));
  await user.click(screen.getByRole("checkbox", { name: /^Change my medicines/ }));
  expect(screen.getByRole("checkbox", { name: /^Medicines/ })).toBeChecked();
  await user.click(screen.getByRole("checkbox", { name: /^Medicines/ }));
  expect(screen.getByRole("checkbox", { name: /^Change my medicines/ })).not.toBeChecked();
});

it("ticks seeing medicines together with reminder times", async () => {
  const user = userEvent.setup();
  render(<FamilyView />);
  await user.click(await screen.findByRole("button", { name: "Give someone access" }));
  await user.click(screen.getByRole("checkbox", { name: /^Reminder times/ }));
  expect(screen.getByRole("checkbox", { name: /^Medicines/ })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: /^Change my medicines/ })).not.toBeChecked();
  await user.click(screen.getByRole("checkbox", { name: /^Medicines/ }));
  expect(screen.getByRole("checkbox", { name: /^Reminder times/ })).not.toBeChecked();
});

it("changes reminder times, and asks before turning one off", async () => {
  const user = userEvent.setup();
  received = [{ ...theirs, status: "active", patient_id: "p1", permissions: ["view_medications", "manage_reminders"] }];
  const normal = apiMock.getMockImplementation()!;
  const plan = { id: "s1", medication_id: "m1", timezone: "Asia/Kolkata", times: ["08:00"], days_of_week: null, every_n_days: 1, start_date: "2026-12-01", end_date: null, is_active: true };
  const med = { medication_id: "m1", display_name: "Metformin", strength_text: "500 mg", status: "active", as_needed: false, schedules: [plan] };
  apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
    if (path === "/family/patients/p1/reminders") return { timezone: "Asia/Kolkata", medicines: [med] };
    const out = await normal(path, opts);
    return path.endsWith("/summary") ? { ...out, permissions: received[0]!.permissions } : out;
  });
  const sent = vi.fn();
  onSend = sent;
  const { container } = render(<FamilyView />);
  await user.click(await screen.findByRole("button", { name: "Open Meera" }));
  expect(await screen.findByText(/change only their reminder times, and they are told/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Add a medicine" })).toBeNull();
  expect(await screen.findByText(/on their phone change when they next open it/)).toBeInTheDocument();
  await user.click(await screen.findByRole("button", { name: /^Change 8:00 am/ }));
  expect(screen.getByText("Times use Meera’s time zone (Asia/Kolkata).")).toBeInTheDocument();
  expect((await axe(container)).violations).toEqual([]);
  const time = screen.getByLabelText("Time 1");
  await user.clear(time);
  await user.type(time, "09:30");
  await user.click(screen.getByRole("button", { name: "Save" }));
  expect(sent).toHaveBeenLastCalledWith("/family/patients/p1/reminders/s1", {
    method: "PATCH",
    body: { times: ["09:30"], days_of_week: null, every_n_days: 1, start_date: "2026-12-01", end_date: null },
  });
  expect(await screen.findByText("Saved. Meera has been told.")).toBeInTheDocument();
  sent.mockClear();
  await user.click(screen.getByRole("button", { name: /^Turn off 8:00 am/ }));
  expect(sent).not.toHaveBeenCalled();
  expect(screen.getByRole("alertdialog")).toHaveTextContent("This does not stop the medicine.");
  await user.click(screen.getByRole("button", { name: "Turn it off" }));
  expect(sent).toHaveBeenCalledWith("/family/patients/p1/reminders/s1", { method: "PATCH", body: { is_active: false } });
});

it("converts the patient's times to the clock here", () => {
  const now = new Date("2026-12-24T10:00:00Z");
  expect(timesHere(["08:00", "02:00"], "Asia/Kolkata", now, "Asia/Kolkata")).toBeNull();
  expect(timesHere(["08:00", "02:00"], "Asia/Kolkata", now, "Europe/London")).toEqual(["02:30", "20:30"]);
  expect(timesHere(["23:00"], "Europe/London", now, "Asia/Kolkata")).toEqual(["04:30"]);
});

it("opens the emergency summary only when asked, with 112 at hand", async () => {
  const user = userEvent.setup();
  received = [{ ...theirs, status: "active", patient_id: "p1", permissions: ["emergency_access"] }];
  const normal = apiMock.getMockImplementation()!;
  let ended = false;
  apiMock.mockImplementation(async (path: string, opts?: object) => {
    if (path.endsWith("/emergency")) {
      if (ended) throw new ApiError(403, "GRANT_REVOKED", "You no longer have access to this person's records.");
      return {
        generated_at: "2026-12-24T08:00:00Z", display_name: "Meera", blood_group: "O+", blood_group_verification_status: "patient_reported",
        allergies: [{ substance: "Penicillin", reaction: "Rash", severity: "severe", verification_status: "patient_reported" }], conditions: null, medications: null,
        contacts: [{ name: "Ravi", relationship: "brother", phone_e164: "+919876543210", is_primary: true }], settings: {}, limitations: ["It may be incomplete."],
      };
    }
    const out = await normal(path, opts);
    return path.endsWith("/summary") ? { ...out, permissions: received[0]!.permissions, appointments: null, summary: { ...out.summary, categories: [], conditions: null, limitations: ["Files are not shared."] } } : out;
  });
  const { container } = render(<FamilyView />);
  await user.click(await screen.findByRole("button", { name: "Open Meera" }));
  expect(await screen.findByRole("link", { name: "Call 112" })).toHaveAttribute("href", "tel:112");
  expect(screen.queryByText("Files are not shared.")).toBeNull(); // nothing else was allowed
  expect(apiMock).not.toHaveBeenCalledWith("/family/patients/p1/emergency");
  await user.click(screen.getByRole("button", { name: "Show summary" }));
  expect(await screen.findByText("Penicillin")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "+919876543210" })).toHaveAttribute("href", "tel:+919876543210");
  expect(screen.queryByText("Medicines listed")).toBeNull();
  expect((await axe(container)).violations).toEqual([]);
  ended = true;
  await user.click(screen.getByRole("button", { name: "Show summary" }));
  expect(await screen.findByText(/no longer have access/)).toBeInTheDocument();
  expect(screen.queryByText("Penicillin")).toBeNull();
});

it("adds a child only after the declaration, and shows the day the access shrinks", async () => {
  const user = userEvent.setup();
  const dose = { id: "d1", medication_id: "m1", schedule_id: "s1", scheduled_at: new Date(Date.now() - 60_000).toISOString(), status: "pending", taken_at: null, note: null, supply_id: null, units_used: null, overdue: false, medication_name: "Syrup", dose_text: "5 ml" };
  const guardian_consent = { language: "en", label: "I may look after this child", description: "Nobody checks this.", hash: "g".repeat(64) };
  const child: GrantReceived = { id: "g9", patient_id: "c1", patient_name: "Mia", permissions: ["view_profile", "view_medications", "manage_medications", "manage_reminders", "emergency_access"], status: "active", expires_at: null, dependent: true, adult_on: "2036-05-01" };
  const normal = apiMock.getMockImplementation()!;
  apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
    if (path === "/family/patients/c1/medications") return [];
    if (path === "/family/dependents/c1/guardians" && !opts?.method) return [{ id: "g9", name: "Me", email: "me@example.com", status: "active", you: true, can_end: false }];
    if (path === "/family/patients/c1/reminders") return { timezone: "Asia/Kolkata", medicines: [] };
    if (path.startsWith("/family/patients/c1/doses?")) return { items: [dose, { ...dose, id: "d2", scheduled_at: new Date(Date.now() + 25 * 3_600_000).toISOString() }], total: 2, limit: 100, offset: 0 };
    if (/^\/family\/patients\/c1\/(allergies|conditions|emergency\/contacts)$/.test(path) && !opts?.method) return { items: [], total: 0, limit: 50, offset: 0 };
    const out = await normal(path, opts);
    if (path.startsWith("/family/grants") && !opts?.method) return { ...out, guardian_consent };
    return path.endsWith("/summary") ? { ...out, patient_name: "Mia", dependent: true, permissions: child.permissions } : out;
  });
  const sent = vi.fn((path: string, opts: { method?: string }) => {
    received = opts.method === "DELETE" ? [] : [child];
    return child;
  });
  onSend = sent;
  const { container } = render(<FamilyView />);
  await user.click(await screen.findByRole("button", { name: "Add a child" }));
  await user.click(screen.getByRole("button", { name: "Add child" }));
  expect(screen.getByText("Enter the child’s name.")).toBeInTheDocument();
  await user.type(screen.getByRole("textbox", { name: "Child’s name" }), "Mia");
  await user.type(screen.getByLabelText(/^Date of birth/), "2018-05-01");
  await user.selectOptions(screen.getByRole("combobox", { name: "You are their" }), "parent");
  expect((await axe(container)).violations).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Add child" }));
  expect(sent).not.toHaveBeenCalled();
  await user.click(screen.getByRole("checkbox", { name: /^I may look after this child/ }));
  await user.click(screen.getByRole("button", { name: "Add child" }));
  expect(sent).toHaveBeenCalledWith("/family/dependents", { method: "POST", body: { display_name: "Mia", date_of_birth: "2018-05-01", relationship: "parent", text_hash: "g".repeat(64) } });
  expect(await screen.findByText(/You manage this profile until 1 May 2036/)).toBeInTheDocument();
  expect(screen.queryByText("People who trust you")).toBeNull();
  await user.click(screen.getByRole("button", { name: "Add their address of Mia" }));
  await user.type(screen.getByRole("textbox", { name: "Email of Mia" }), "mia@example.com");
  await user.click(screen.getByRole("button", { name: "Save address" }));
  expect(sent).toHaveBeenLastCalledWith("/family/dependents/c1/handover-email", { method: "PUT", body: { email: "mia@example.com" } });
  expect(await screen.findByText("Address saved.")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Open Mia" }));
  expect(await screen.findByText(/What you do here is recorded/)).toBeInTheDocument();
  expect(screen.queryByText(/They can see/)).toBeNull(); // there is nobody to tell
  expect(await screen.findByText(/This does not mean Mia has no allergies/)).toBeInTheDocument();
  await user.type(screen.getByRole("textbox", { name: "Allergic to" }), "Peanut");
  await user.click(screen.getByRole("button", { name: "Add allergy" }));
  expect(sent).toHaveBeenLastCalledWith("/family/patients/c1/allergies", { method: "POST", body: { substance: "Peanut", reaction: null, severity: null } });
  expect(apiMock.mock.calls.filter(([p]) => /^\/(allergies|conditions|emergency)/.test(p))).toEqual([]); // never the guardian's own
  expect((await axe(container)).violations).toEqual([]);
  expect(screen.getByText(/The reminders come to your notifications/)).toBeInTheDocument();
  await user.click(await screen.findByRole("button", { name: /^Given: Syrup/ })); // one only: not for tomorrow
  expect(screen.getByText("Upcoming")).toBeInTheDocument();
  expect(sent).toHaveBeenLastCalledWith("/family/patients/c1/doses/d1/take", { method: "POST" });
  await user.click(await screen.findByRole("button", { name: "Remove profile of Mia" }));
  await user.click(screen.getByRole("button", { name: "Remove it" }));
  expect(sent).toHaveBeenLastCalledWith("/family/dependents/c1", { method: "DELETE" });
  expect(await screen.findByText("The profile of Mia is closed.")).toBeInTheDocument();
});

it("says so when a child has come of age", async () => {
  received = [{ id: "g9", patient_id: "c1", patient_name: "Mia", permissions: ["view_profile", "emergency_access"], status: "active", expires_at: null, dependent: true, adult_on: "2026-12-01", handover_email: "mia@example.com" }];
  render(<FamilyView />);
  expect(await screen.findByText(/They came of age on 1 Dec 2026/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Remove profile/ })).toBeNull();
  expect(screen.getByText(/take over the profile with mia@example.com/)).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /address/ })).toBeNull(); // fixed by now
  expect(screen.queryByRole("button", { name: "Add a child" })).toBeNull(); // switched off
});

it("asks a second guardian for their own declaration, and lets somebody invite and end one", async () => {
  const user = userEvent.setup();
  const guardian_consent = { language: "en", label: "I may look after this child", description: "Nobody checks this.", hash: "g".repeat(64) };
  const asked: GrantReceived = { id: "g7", patient_id: null, patient_name: "Mia", permissions: ["view_profile", "manage_medications"], status: "waiting", expires_at: null, dependent: true, adult_on: "2036-05-01", invited_by: "Asha Rao" };
  received = [asked];
  const guardians = [
    { id: "g7", name: "Me", email: "me@example.com", status: "active", you: true, can_end: true },
    { id: "g8", name: "Gran", email: "gran@example.com", status: "waiting", you: false, can_end: true },
  ];
  const normal = apiMock.getMockImplementation()!;
  apiMock.mockImplementation(async (path: string, opts?: { method?: string }) => {
    if (path === "/family/dependents/c1/guardians" && !opts?.method) return guardians;
    const out = await normal(path, opts);
    if (path.startsWith("/family/grants") && !opts?.method) return { ...out, guardian_consent };
    return path.endsWith("/summary") ? { ...out, patient_name: "Mia", dependent: true, permissions: ["view_profile"] } : out;
  });
  const sent = vi.fn((path: string) => {
    if (path.endsWith("/accept")) received = [{ ...asked, patient_id: "c1", status: "active" }];
    return {};
  });
  onSend = sent;
  const { container } = render(<FamilyView />);
  expect(await screen.findByText("Asha Rao")).toBeInTheDocument();
  await user.click(await screen.findByRole("button", { name: "Accept for Mia" }));
  expect(sent).not.toHaveBeenCalled();
  await user.selectOptions(screen.getByRole("combobox", { name: "You are for Mia" }), "grandparent");
  await user.click(screen.getByRole("checkbox", { name: /^I may look after this child/ }));
  expect((await axe(container)).violations).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Accept for Mia" }));
  expect(sent).toHaveBeenLastCalledWith("/family/grants/g7/accept", { method: "POST", body: { relationship: "grandparent", text_hash: "g".repeat(64) } });
  await user.click(await screen.findByRole("button", { name: "Open Mia" }));
  expect(await screen.findByText(/asked, not accepted yet/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Add a guardian" }));
  await user.type(screen.getByRole("textbox", { name: "Their name" }), "Uncle");
  await user.type(screen.getByRole("textbox", { name: "Their email address" }), "uncle@example.com");
  expect((await axe(container)).violations).toEqual([]);
  await user.click(screen.getByRole("button", { name: "Ask them" }));
  expect(sent).toHaveBeenLastCalledWith("/family/dependents/c1/guardians", { method: "POST", body: { name: "Uncle", email: "uncle@example.com" } });
  await user.click(await screen.findByRole("button", { name: "Withdraw for Gran" }));
  await user.click(screen.getByRole("button", { name: "End access" }));
  expect(sent).toHaveBeenLastCalledWith("/family/grants/g8", { method: "DELETE" });
  await user.click(await screen.findByRole("button", { name: "Stop looking after them" }));
  await user.click(screen.getByRole("button", { name: "Stop" }));
  expect(await screen.findByText("You no longer look after Mia.")).toBeInTheDocument();
});

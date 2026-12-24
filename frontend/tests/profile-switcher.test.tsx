import { render, screen, within } from "@testing-library/react";
import { configureAxe } from "vitest-axe";
import { beforeEach, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api-client";

const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
const at = vi.hoisted(() => ({ id: "p1", family: true }));
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));
vi.mock("@/lib/features", () => ({ useFeatures: () => ({ family: at.family }) }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(at.id ? { id: at.id } : {}) }));

import { PersonView } from "@/components/family/PersonView";
import { HomeSwitcher } from "@/components/family/ProfileSwitcher";

const grant = (patient_id: string | null, patient_name: string, status = "active") => ({ id: `g-${patient_name}`, patient_id, patient_name, permissions: ["view_profile"], status, expires_at: null });
const view = (patient_name: string, condition: string) => ({
  patient_name, timezone: "Asia/Kolkata", permissions: ["view_profile"], appointments: null,
  summary: {
    generated_at: "2026-12-24T08:00:00Z", categories: ["conditions"], date_from: null, date_to: null, profile: null,
    conditions: [{ display_name: condition, status: "active", onset_date: null, verification_status: "patient_reported" }],
    allergies: null, medications: null, labs: null, records: null, limitations: [],
  },
});
let received: unknown[];
let second: () => Promise<unknown>;

beforeEach(() => {
  at.id = "p1";
  at.family = true;
  received = [grant("p1", "Meera"), grant("p2", "Mia"), grant(null, "Asked", "waiting")];
  second = async () => view("Mia", "Eczema");
  apiMock.mockReset().mockImplementation(async (path: string) => {
    if (path === "/family/grants") return { given: [], received, consent: {} };
    return path === "/family/patients/p1/summary" ? view("Meera", "Asthma") : second();
  });
});

it("offers only people who can be opened now, and marks whose page this is", async () => {
  const { container } = render(<PersonView />);
  const nav = await screen.findByRole("navigation", { name: "Whose information" });
  expect(within(nav).getAllByRole("link").map((l) => l.textContent)).toEqual(["You", "Meera", "Mia"]);
  expect(within(nav).getByRole("link", { name: "Meera" })).toHaveAttribute("aria-current", "page");
  expect(within(nav).getByRole("link", { name: "You" })).not.toHaveAttribute("aria-current");
  expect(within(nav).getByRole("link", { name: "Mia" })).toHaveAttribute("href", "/family/person?id=p2");
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Meera");
  expect(await screen.findByText("Asthma")).toBeInTheDocument();
  expect((await axe(container)).violations).toEqual([]);
});

it("never leaves one person's data on screen while the next one loads", async () => {
  let answer: (v: unknown) => void = () => {};
  second = () => new Promise((resolve) => (answer = resolve));
  const { rerender } = render(<PersonView />);
  expect(await screen.findByText("Asthma")).toBeInTheDocument();
  at.id = "p2";
  rerender(<PersonView />);
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Mia");
  expect(screen.queryByText("Asthma")).toBeNull();
  answer(view("Mia", "Eczema"));
  expect(await screen.findByText("Eczema")).toBeInTheDocument();
});

it("shows the server's refusal for somebody who ended the access", async () => {
  at.id = "p2";
  received = [grant("p1", "Meera")];
  second = () => Promise.reject(new ApiError(403, "GRANT_REVOKED", "You no longer have access to this person's records."));
  render(<PersonView />);
  expect(await screen.findByText(/no longer have access/)).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Family");
});

it("is on the start page only for somebody who can open another person", async () => {
  const { unmount } = render(<HomeSwitcher />);
  expect(await screen.findByRole("link", { name: "You" })).toHaveAttribute("aria-current", "page");
  unmount();
  received = [grant(null, "Asked", "waiting")];
  const none = render(<HomeSwitcher />);
  await vi.waitFor(() => expect(apiMock).toHaveBeenCalledTimes(2));
  expect(none.container).toBeEmptyDOMElement();
});

it("asks nothing while the feature is off", () => {
  at.family = false;
  const { container } = render(<HomeSwitcher />);
  expect(container).toBeEmptyDOMElement();
  expect(apiMock).not.toHaveBeenCalled();
});

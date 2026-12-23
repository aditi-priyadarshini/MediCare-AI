import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import { beforeEach, expect, it, vi } from "vitest";

const axe = configureAxe({ rules: { region: { enabled: false } } });
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));

import { PurchasesView } from "@/components/medications/PurchasesView";
import { Supplies } from "@/components/medications/Supplies";
import type { Medication } from "@/lib/types";

const bought = { id: "s1", medication_id: "m1", medication_name: "Metformin", strength_text: "500 mg", bought_on: "2026-10-01", quantity: 30, unit: "tablets", seller: "City Pharmacy", price_paid_inr: 1250.5 };
const page = { items: [bought, { ...bought, id: "s2", bought_on: null, seller: null, price_paid_inr: null }], total: 2, limit: 20, offset: 0, sum_paid_inr: 1250.5, without_price: 1 };
beforeEach(() => void apiMock.mockReset().mockResolvedValue(page));

it("lists packs with a total that says what it leaves out, and removes a mistake after asking", async () => {
  const user = userEvent.setup();
  const { container } = render(<PurchasesView />);
  expect(await screen.findByRole("heading", { name: /1,250\.50 paid in total/ })).toBeInTheDocument();
  expect(screen.getByText(/1 has no price and is not in this sum/)).toBeInTheDocument();
  expect(screen.getByText(/City Pharmacy/)).toHaveTextContent("1 Oct 2026 · 30 tablets");
  expect((await axe(container)).violations).toEqual([]);
  await user.click(screen.getAllByRole("button", { name: "Remove Metformin 500 mg" })[0]!);
  expect(apiMock).toHaveBeenCalledTimes(1);
  await user.click(screen.getByRole("button", { name: "Yes, remove it" }));
  expect(apiMock).toHaveBeenCalledWith("/supplies/s1", { method: "PATCH", body: { status: "entered_in_error" } });
});

it("saves where and for how much a pack was bought", async () => {
  const user = userEvent.setup();
  apiMock.mockImplementation(async (_p: string, o?: { method?: string }) => (o?.method ? {} : []));
  render(<Supplies med={{ id: "m1" } as Medication} onChange={() => {}} />);
  await user.click(await screen.findByRole("button", { name: "Add a pack" }));
  await user.type(screen.getByLabelText(/^How many/), "30");
  await user.type(screen.getByLabelText(/^Price paid/), "abc");
  await user.click(screen.getByRole("button", { name: "Save supply" }));
  expect(screen.getByText(/Enter an amount/)).toBeInTheDocument();
  await user.clear(screen.getByLabelText(/^Price paid/));
  await user.type(screen.getByLabelText(/^Price paid/), "120.5");
  await user.type(screen.getByLabelText(/^Bought from/), " City ");
  await user.click(screen.getByRole("button", { name: "Save supply" }));
  const [, sent] = apiMock.mock.calls.find(([, o]) => o?.method === "POST")!;
  expect(sent.body).toMatchObject({ quantity_initial: 30, price_paid_inr: 120.5, seller: "City", received_on: null });
});

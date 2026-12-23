import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import * as axeMatchers from "vitest-axe/matchers";
import { beforeEach, describe, expect, it, vi } from "vitest";

expect.extend(axeMatchers);
const axe = configureAxe({ rules: { region: { enabled: false } } });
const nav = vi.hoisted(() => ({ push: vi.fn(), search: "" }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: nav.push }), useSearchParams: () => new URLSearchParams(nav.search) }));
vi.mock("@/lib/auth-context", () => ({ useAuth: () => ({ user: { role: "patient" } }) }));
const flags = vi.hoisted(() => ({ value: { search: true } as Record<string, boolean> }));
vi.mock("@/lib/features", () => ({ useFeatures: () => flags.value }));
const apiMock = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api: apiMock }));

import { SearchCommand } from "@/components/layout/SearchCommand";
import { I18nProvider } from "@/lib/i18n";
import { useOpenParam } from "@/lib/open-param";

const hit = (over: object = {}) => ({ type: "record", id: "r1", title: "Heart scan", detail: "City Lab", snippet: null, day: "2026-01-02", status: null, ...over });
const answer = (items: object[], totals: Record<string, number> = { record: items.length }) => ({ items, totals });

async function openWith(text: string) {
  render(<I18nProvider language="en"><SearchCommand /></I18nProvider>);
  await userEvent.click(screen.getByRole("button", { name: "Search" }));
  await userEvent.type(screen.getByRole("combobox"), text);
}

beforeEach(() => {
  flags.value = { search: true };
  nav.push.mockReset();
  nav.search = "";
  apiMock.mockReset();
  apiMock.mockResolvedValue(answer([hit()]));
});

describe("search across health data", () => {
  it("lists entries with what kind they are, and opens the chosen one", async () => {
    await openWith("heart");
    const option = await screen.findByRole("option", { name: /Heart scan/ });
    expect(option).toHaveTextContent("City Lab · 2 Jan 2026");
    expect(option).toHaveTextContent("Document");
    expect(await axe(document.body)).toHaveNoViolations();
    await userEvent.click(option);
    expect(nav.push).toHaveBeenCalledWith("/records?open=r1");
  });

  it("asks once after typing stops, in the body and never in the address", async () => {
    await openWith("heart");
    await screen.findByRole("option", { name: /Heart scan/ });
    expect(apiMock.mock.calls).toEqual([["/search", { method: "POST", body: { q: "heart" } }]]);
  });

  it("keeps pages on top, so Enter does not change its target when data arrives", async () => {
    apiMock.mockResolvedValue(answer([hit({ type: "medication", title: "Medicine X", id: "m1" })], { medication: 1 }));
    await openWith("medic");
    await screen.findByRole("option", { name: /Medicine X/ });
    const options = screen.getAllByRole("option");
    expect(options[options.length - 1]).toHaveTextContent("Medicine X");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
  });

  it("drops an old answer that arrives after the text changed", async () => {
    let late: (v: unknown) => void = () => {};
    apiMock.mockImplementationOnce(() => new Promise((r) => (late = r)));
    apiMock.mockResolvedValueOnce(answer([hit({ title: "New answer" })]));
    await openWith("hear");
    await waitFor(() => expect(apiMock).toHaveBeenCalledTimes(1));
    await userEvent.type(screen.getByRole("combobox"), "t");
    await screen.findByRole("option", { name: /New answer/ });
    await act(async () => late(answer([hit({ title: "Old answer" })])));
    expect(screen.queryByText("Old answer")).toBeNull();
  });

  it("says when more exist, and when nothing does", async () => {
    apiMock.mockResolvedValueOnce(answer([hit()], { record: 12 }));
    await openWith("heart");
    expect(await screen.findByText("1 of 12 shown")).toBeInTheDocument();
    apiMock.mockResolvedValueOnce(answer([], {}));
    await userEvent.type(screen.getByRole("combobox"), "zz");
    expect(await screen.findByText(/Nothing matches/)).toBeInTheDocument();
  });

  it("does not pretend nothing was found when the search failed", async () => {
    apiMock.mockRejectedValue(new Error("offline"));
    await openWith("zzzz");
    expect(await screen.findByRole("alert")).toHaveTextContent("could not be searched");
    expect(screen.queryByText(/Nothing matches/)).toBeNull();
  });

  it("skips types this version does not know", async () => {
    apiMock.mockResolvedValue(answer([hit({ type: "hologram", title: "Odd" }), hit()], { hologram: 1, record: 1 }));
    await openWith("heart");
    await screen.findByRole("option", { name: /Heart scan/ });
    expect(screen.queryByText("Odd")).toBeNull();
  });

  it("asks nothing while the feature is off", async () => {
    flags.value = {};
    await openWith("heart");
    expect(screen.getByText(/does not search your health records/)).toBeInTheDocument();
    await new Promise((r) => setTimeout(r, 350));
    expect(apiMock).not.toHaveBeenCalled();
  });
});

describe("useOpenParam", () => {
  it("opens the item once and cleans the address", () => {
    window.history.replaceState(null, "", "/records?open=r1");
    nav.search = "open=r1";
    const onOpen = vi.fn();
    function Probe() {
      useOpenParam(onOpen);
      return null;
    }
    const { rerender } = render(<Probe />);
    rerender(<Probe />);
    expect(onOpen.mock.calls).toEqual([["r1"]]);
    expect(window.location.search).toBe("");
  });
});

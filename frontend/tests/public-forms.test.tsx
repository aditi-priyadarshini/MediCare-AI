import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as feedback } from "@/app/forms/feedback/route.web";
import { POST as waitlist } from "@/app/forms/waitlist/route.web";
import FeedbackDeck from "@/components/landing/feedback/FeedbackDeck";
import { QUESTIONS } from "@/components/landing/feedback/questions";
import { Waitlist } from "@/components/landing/Waitlist";

const sheet = vi.fn();
beforeEach(() => { sheet.mockReset().mockImplementation(async () => new Response('{"ok":true}')); vi.stubGlobal("fetch", sheet); });
afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); });

let visitor = 0;
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://localhost/forms", { method: "POST", headers: { "x-forwarded-for": `10.0.0.${++visitor}`, ...headers }, body: typeof body === "string" ? body : JSON.stringify(body) });
const person = { name: "Asha", email: "asha@example.com", phone: "" };

describe("the routes that pass entries on to the sheets", () => {
  it("saves an entry", async () => {
    expect((await feedback(post({ id: "12345678", answers: ["a"] }))).status).toBe(200);
    expect(JSON.parse(sheet.mock.calls[0]![1].body)).toMatchObject({ id: "12345678", answers: ["a"] });
    expect((await waitlist(post(person))).status).toBe(200);
    expect(String(sheet.mock.calls[1]![1].body)).toContain("email=asha%40example.com");
  });
  it("says so when the sheet did not save, also when Google answers 200 with an error page", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    for (const answer of ['{"ok":false,"error":"could not save"}', "<!DOCTYPE html><title>Error</title>"]) {
      sheet.mockImplementationOnce(async () => new Response(answer));
      expect((await feedback(post({ answers: [] }))).status).toBe(502);
    }
  });
  it("sends nothing on for bots, other sites, broken or oversized entries, and formulas", async () => {
    expect((await waitlist(post({ ...person, website: "x" }))).status).toBe(200);
    expect((await feedback(post({ answers: [] }, { "sec-fetch-site": "cross-site" }))).status).toBe(403);
    expect((await feedback(post("not json"))).status).toBe(400);
    expect((await feedback(post({ answers: ["x".repeat(9000)] }))).status).toBe(413);
    expect((await waitlist(post({ ...person, name: "=IMPORTXML(1)" }))).status).toBe(400);
    expect((await waitlist(post({ ...person, email: "nope" }))).status).toBe(400);
    expect(sheet).not.toHaveBeenCalled();
  });
  it("stops one address from filling the sheet", async () => {
    const same = { "x-forwarded-for": "192.0.2.1" };
    for (let i = 0; i < 20; i++) expect((await waitlist(post(person, same))).status).toBe(200);
    expect((await waitlist(post(person, same))).status).toBe(429);
  });
});

it("the launch list checks what was typed and confirms only after saving", async () => {
  const { container } = render(<Waitlist />);
  const send = () => fireEvent.submit(container.querySelector("form")!);
  send();
  expect(screen.getByRole("alert")).toHaveTextContent("Enter your name.");
  fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Asha" } });
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: "asha@example.com" } });
  sheet.mockImplementationOnce(async () => new Response("{}", { status: 502 }));
  send();
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t save that"));
  send();
  expect(await screen.findByText("You’re on the list.")).toBeInTheDocument();
});

it("the feedback form shows the questions and keeps answers in this browser", async () => {
  const { container } = render(<FeedbackDeck />);
  const form = container.firstElementChild!.shadowRoot!;
  const button = (name: string) => [...form.querySelectorAll<HTMLButtonElement>(".card:not([inert]) button")].find((b) => b.textContent === name)!;
  await waitFor(() => expect(button("Start")).toBeTruthy());
  expect(form.textContent).toContain("Google Sheet");
  fireEvent.click(button("Start"));
  await waitFor(() => expect(form.querySelector("h3[aria-label='What is your age group?']")).toBeTruthy());
  fireEvent.click(button("Next"));
  await waitFor(() => expect(form.textContent).toContain("Pick one answer to continue."));
  fireEvent.click(form.querySelector("#q1-2")!);
  await waitFor(() => expect(JSON.parse(sessionStorage.getItem("medicare-feedback-draft")!).answers[0]).toBe("18–35"));
  expect(QUESTIONS).toHaveLength(20);
});

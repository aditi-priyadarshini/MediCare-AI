import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { configureAxe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const axe = configureAxe({ rules: { region: { enabled: false } } });
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api }));
const features = vi.hoisted(() => ({ documents: true }));
vi.mock("@/lib/features", () => ({ useFeatures: () => features }));

import { RecordDrawer } from "@/components/records/RecordDrawer";
import { ToastProvider } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import type { DocumentDraft } from "@/lib/documents";
import { listNote } from "@/lib/documents";
import type { HealthRecord } from "@/lib/types";

const record = {
  id: "r1", title: "Scan", record_type: "other", record_date: null, provider_name: null, notes: "Mine", status: "active", verification_status: "patient_reported",
  has_file: true, file_name: "a.pdf", file_content_type: "application/pdf", file_size: 3, created_at: "2026-03-04T00:00:00Z",
} as HealthRecord;
const med = (display_name: string, over = {}) => ({
  display_name, strength_text: "500 mg", form: "tablet", instructions: "1-0-1", confidence: "high" as const, source_line: `Tab ${display_name}`, already_listed: false, listed_strengths: [], strength_differs: null, ...over,
});
const draft = (over: Partial<DocumentDraft> = {}): DocumentDraft => ({
  record: { record_type: "prescription", title: null, record_date: "2026-03-04", date_ambiguous: true, provider_name: "Dr Anita Rao" },
  diagnosis: "Type 2 diabetes",
  labs: [{ test_name: "Hemoglobin", result: "11.2", unit: "g/dL", ref_low: 12, ref_high: 15.5, confidence: "high", source_line: "Hemoglobin 11.2" }],
  medicines: [med("Metformin"), med("Omeprazole", { already_listed: true, listed_strengths: ["500 mg"], strength_differs: false }), med("Shelcal", { confidence: "low", strength_text: null })],
  not_on_document: [], name_fits: true, method: "pdf_text", pages_read: 1, pages_total: 1, ...over,
});
const job = (status: string, error_code: string | null = null) => ({ id: "j1", record_id: "r1", status, error_code });
let answers: unknown[]; // for GET extractions, the last one repeats
let confirm: unknown;
const sent = (path: string) => api.mock.calls.filter(([p, o]) => p === path && o?.method === "POST").map(([, o]) => o.body);

beforeEach(() => {
  features.documents = true;
  confirm = { labs_created: 1, medicines_created: 1 };
  answers = [{ job: job("ready"), draft: draft() }];
  api.mockReset().mockImplementation(async (path: string) => {
    const next = path.endsWith("/extractions") ? (answers.length > 1 ? answers.shift() : answers[0]) : path.endsWith("/confirm") ? confirm : {};
    if (next instanceof Error) throw next;
    return next;
  });
});

const start = async () => {
  const user = userEvent.setup();
  const onChanged = vi.fn(async () => {});
  const onClose = vi.fn();
  render(<ToastProvider><RecordDrawer record={record} onClose={onClose} onChanged={onChanged} /></ToastProvider>);
  await user.click(screen.getByRole("button", { name: "Read this document" }));
  return { user, onChanged, onClose };
};

describe("checking a read document", () => {
  it("says which side has no strength", () => {
    expect(listNote(med("A"))).toBeNull();
    expect(listNote(med("A", { already_listed: true }))).toMatch(/no strength is saved there/);
    expect(listNote(med("A", { already_listed: true, strength_text: null }))).toMatch(/No strength was read here/);
  });

  it("points out another strength and what is missing, without deciding", async () => {
    answers = [{ job: job("ready"), draft: draft({
      medicines: [med("Metformin", { already_listed: true, listed_strengths: ["850 mg"], strength_differs: true })], not_on_document: ["Aspirin"],
    }) }];
    const { user } = await start();
    const box = await screen.findByRole("checkbox", { name: /^Metformin/ });
    expect(box).not.toBeChecked();
    expect(screen.getByText("Already in your medicines, but there as 850 mg")).toBeInTheDocument();
    expect(screen.getByText(/Ask your doctor or pharmacist which one is right/)).toHaveTextContent("This document says 500 mg");
    expect(screen.queryByText(/adds a second entry/)).toBeNull();
    await user.click(box);
    expect(screen.getByText(/adds a second entry/)).toBeInTheDocument();
    expect(screen.getByText(/not found on this document: Aspirin/)).toHaveTextContent("does not mean you should stop");
  });

  it("saves only what is ticked, with corrections, and keeps the notes", async () => {
    const { user, onClose, onChanged } = await start();
    const list = await screen.findByRole("list", { name: "Medicines found on the document" });
    const ticks = within(list).getAllByRole("checkbox").map((c) => (c as HTMLInputElement).checked);
    expect(ticks).toEqual([true, false, false]); // on the list already, and unsure
    expect(screen.getByText("Already in your medicines, with this strength")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Title/)).toHaveValue("Scan");
    expect(sent("/documents/r1/review")).toEqual([]); // looking saves nothing
    const strength = screen.getByLabelText(/^Strength/);
    await user.clear(strength);
    await user.type(strength, "850 mg");
    await user.click(screen.getByRole("button", { name: "Save with 1 result and 1 medicine" }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onChanged).toHaveBeenCalled();
    const [body] = sent("/documents/r1/review");
    expect(body.record).toEqual({ record_type: "prescription", title: "Scan", record_date: "2026-03-04", provider_name: "Dr Anita Rao", notes: "Mine" });
    expect(body.medicines).toEqual([{ display_name: "Metformin", strength_text: "850 mg", form: "tablet", instructions: "1-0-1" }]);
    expect(body.labs).toHaveLength(1);
    expect(body.labs[0]).toMatchObject({ test_name: "Hemoglobin", value_numeric: 11.2, observed_on: "2026-03-04" });
    expect(sent("/documents/r1/confirm")).toEqual([{ job_id: "j1" }]);
    expect(await screen.findByText("Saved with 1 result and 1 medicine.")).toBeInTheDocument();
  });

  it("adds the diagnosis to the notes only when asked", async () => {
    const { user } = await start();
    await user.click(await screen.findByRole("checkbox", { name: /written diagnosis/ }));
    await user.click(screen.getByRole("button", { name: /^Save with/ }));
    await waitFor(() => expect(sent("/documents/r1/review")).toHaveLength(1));
    expect(sent("/documents/r1/review")[0].record.notes).toBe("Mine\nDiagnosis on the document: Type 2 diabetes");
  });

  it("will not save results without a date", async () => {
    answers = [{ job: job("ready"), draft: draft({ record: { ...draft().record, record_date: null } }) }];
    const { user } = await start();
    await user.click(await screen.findByRole("button", { name: /^Save with/ }));
    expect(await screen.findByText("Choose the test date.")).toBeInTheDocument();
    expect(sent("/documents/r1/review")).toEqual([]);
  });

  it("warns when the name on the page is somebody else's, and is accessible", async () => {
    answers = [{ job: job("ready"), draft: draft({ name_fits: false }) }];
    await start();
    expect(await screen.findByText("Is this document yours?")).toBeInTheDocument();
    expect((await axe(document.body)).violations).toEqual([]);
  });

  it("offers a new reading when the file changed meanwhile", async () => {
    const { user } = await start();
    confirm = new ApiError(409, "DOCUMENT_CHANGED", "This reading is out of date.");
    await user.click(await screen.findByRole("button", { name: /^Save with/ }));
    await user.click(await screen.findByRole("button", { name: "Read it again" }));
    await waitFor(() => expect(sent("/documents/process")).toEqual([{ record_id: "r1" }]));
  });
});

describe("reading", () => {
  it("starts by itself the first time and waits until it is done", async () => {
    answers = [new ApiError(404, "RESOURCE_NOT_FOUND", "x"), { job: job("pending"), draft: null }, { job: job("ready"), draft: draft() }];
    await start();
    expect(await screen.findByText(/Reading the document/)).toBeInTheDocument();
    expect(sent("/documents/process")).toEqual([{ record_id: "r1" }]);
    expect(await screen.findByRole("button", { name: /^Save with/ }, { timeout: 5000 })).toBeInTheDocument();
  });

  it("says why it failed and can try again", async () => {
    answers = [{ job: job("failed", "PDF_ENCRYPTED"), draft: null }];
    const { user } = await start();
    expect(await screen.findByText(/password protected/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Read it again" }));
    expect(sent("/documents/process")).toHaveLength(1);
  });

  it("does not offer to save the same document twice", async () => {
    answers = [{ job: job("confirmed"), draft: draft() }];
    await start();
    expect(await screen.findByText("Already saved")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Save/ })).toBeNull();
  });

  it("is not there when the server has it switched off", () => {
    features.documents = false;
    render(<ToastProvider><RecordDrawer record={record} onClose={vi.fn()} onChanged={vi.fn(async () => {})} /></ToastProvider>);
    expect(screen.queryByRole("button", { name: "Read this document" })).toBeNull();
  });
});

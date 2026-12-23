import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createHash, webcrypto } from "node:crypto";
import { configureAxe } from "vitest-axe";
import { beforeEach, describe, expect, it, vi } from "vitest";

const axe = configureAxe({ rules: { region: { enabled: false } } });
const api = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client", async (orig) => ({ ...(await orig<typeof import("@/lib/api-client")>()), api }));

import { AddRecordForm } from "@/components/records/AddRecordForm";
import { LabImport } from "@/components/records/LabImport";
import { RecordDrawer } from "@/components/records/RecordDrawer";
import { ToastProvider } from "@/components/ui/Toast";
import type { ScanResult } from "@/lib/scan";
import type { HealthRecord } from "@/lib/types";

const old = {
  id: "old", title: "Blood test, March", record_type: "lab_report", record_date: "2026-03-04", provider_name: null, notes: null, status: "active",
  verification_status: "patient_reported", has_file: true, file_name: "a.pdf", file_content_type: "application/pdf", file_size: 3, created_at: "2026-03-04T00:00:00Z",
} as HealthRecord;
let known: HealthRecord[] | Error;
const paths = () => api.mock.calls.map(([p]) => p).filter((p) => !String(p).startsWith("/records/scan"));
const pdf = () => {
  const f = new File(["abc"], "a.pdf", { type: "application/pdf" });
  Object.defineProperty(f, "arrayBuffer", { value: async () => new TextEncoder().encode("abc") }); // not in jsdom
  return f;
};

beforeEach(() => {
  vi.stubGlobal("crypto", webcrypto);
  known = [old];
  api.mockReset().mockImplementation(async (path: string) => {
    if (path === "/records/duplicates") {
      if (known instanceof Error) throw known;
      return known;
    }
    if (path === "/records/scan/status") return { available: false, photos: false, pdf_text: false, scanned_pdf: false };
    if (path === "/labs/bulk") return [{ id: "l1" }];
    return { ...old, id: "new" };
  });
});

describe("adding a record with a file that is already stored", () => {
  const start = async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const view = render(<AddRecordForm onSaved={onSaved} />);
    await user.type(screen.getByLabelText(/^Title/), "Again");
    await user.upload(view.container.querySelector<HTMLInputElement>('input[type="file"]')!, pdf());
    await user.click(screen.getByRole("button", { name: /Save record/ }));
    return { user, onSaved, ...view };
  };

  it("asks first, names the existing record, and saves nothing when the answer is no", async () => {
    const { user, onSaved, container } = await start();
    const dialog = await screen.findByRole("dialog", { name: "You already have this file" });
    expect(dialog).toHaveTextContent("Blood test, March");
    expect(screen.getByRole("link", { name: /Blood test, March/ })).toHaveAttribute("href", "/records?open=old");
    expect(api).toHaveBeenCalledWith("/records/duplicates", { method: "POST", body: { sha256: createHash("sha256").update("abc").digest("hex") } });
    expect((await axe(container)).violations).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Don’t add it" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /Save record/ })).toBeEnabled());
    expect(paths()).toEqual(["/records/duplicates"]);
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Title/)).toHaveValue("Again");
  });

  it("keeps both when asked to", async () => {
    const { user, onSaved } = await start();
    await user.click(await screen.findByRole("button", { name: "Add it anyway" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(paths()).toEqual(["/records/duplicates", "/records", "/records/new/file"]);
  });

  it("saves without a question when the file is new", async () => {
    known = [];
    const { onSaved } = await start();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("does not stop anybody from saving when the check itself fails", async () => {
    known = new Error("offline");
    const { onSaved } = await start();
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });
});

it("a scanned report that is already stored can still give its results", async () => {
  const user = userEvent.setup();
  const onDone = vi.fn();
  const scan = {
    method: "pdf_text", pages_read: 1, pages_total: 1, text_found: true, warnings: [],
    record: { record_type: "lab_report", title: "CBC", record_date: "2026-03-04", date_ambiguous: false, provider_name: null },
    labs: [{ test_name: "Hemoglobin", result: "11", unit: "g/dL", ref_low: 12, ref_high: 15, confidence: "high", source_line: "Hemoglobin 11" }],
  } as ScanResult;
  render(<LabImport scan={scan} file={pdf()} onDone={onDone} onCancel={vi.fn()} />);
  await user.click(screen.getByRole("button", { name: /^Save/ }));
  await user.click(await screen.findByRole("button", { name: "Don’t add it" }));
  expect(await screen.findByText(/already in Records, so it won’t be added again/)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /^Save/ }));
  await waitFor(() => expect(onDone).toHaveBeenCalled());
  expect(paths()).toEqual(["/records/duplicates", "/labs/bulk"]);
});

it("putting the same file on the same record again is not a duplicate", async () => {
  render(<ToastProvider><RecordDrawer record={old} onClose={vi.fn()} onChanged={vi.fn(async () => {})} /></ToastProvider>);
  await userEvent.setup().upload(document.querySelector<HTMLInputElement>('input[type="file"]')!, pdf());
  await waitFor(() => expect(paths()).toContain("/records/old/file"));
  expect(screen.queryByRole("dialog", { name: "You already have this file" })).toBeNull();
});

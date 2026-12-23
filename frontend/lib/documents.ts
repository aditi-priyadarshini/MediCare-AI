import { api } from "@/lib/api-client";
import { bulkLabsBody, type ReviewRow, type ScanConfidence, type ScanLabRow } from "@/lib/scan";
import type { RecordType } from "@/lib/types";

/* Reading a stored document gives a DRAFT. Only confirming saves results and medicines. */

export interface DocumentJob {
  id: string;
  record_id: string;
  status: "pending" | "running" | "ready" | "failed" | "confirmed";
  error_code: string | null;
}

export interface DraftMedicine {
  display_name: string;
  strength_text: string | null;
  form: string | null;
  /** Exactly as written on the page. */
  instructions: string | null;
  confidence: ScanConfidence;
  source_line: string;
  already_listed: boolean;
  listed_strengths: string[];
  /** null: one of the two gives no strength, so they cannot be compared. */
  strength_differs: boolean | null;
}

export interface DocumentDraft {
  record: { record_type: RecordType | null; title: string | null; record_date: string | null; date_ambiguous: boolean; provider_name: string | null };
  diagnosis: string | null;
  labs: ScanLabRow[];
  medicines: DraftMedicine[];
  /** Current medicines a prescription does not mention. */
  not_on_document: string[];
  /** false: the name on the page does not look like the account's name. null: no name found. */
  name_fits: boolean | null;
  method: "pdf_text" | "ocr" | "pdf_ocr" | null;
  pages_read: number;
  pages_total: number;
}

export interface Extraction {
  job: DocumentJob;
  draft: DocumentDraft | null;
}

export const loadExtraction = (recordId: string) => api<Extraction>(`/documents/${recordId}/extractions`);
export const startReading = (recordId: string) => api<DocumentJob>("/documents/process", { method: "POST", body: { record_id: recordId } });

export interface MedicineRow {
  key: number;
  include: boolean;
  name: string;
  strength: string;
  instructions: string;
  draft: DraftMedicine;
}

/** Unsure rows and medicines that are on the list already start unticked. */
export const medicineRows = (draft: DocumentDraft): MedicineRow[] =>
  draft.medicines.map((m, key) => ({
    key,
    include: m.confidence !== "low" && !m.already_listed,
    name: m.display_name,
    strength: m.strength_text ?? "",
    instructions: m.instructions ?? "",
    draft: m,
  }));

export interface RecordFields {
  record_type: RecordType;
  title: string;
  record_date: string;
  provider_name: string;
  notes: string;
}

/** Saves the checked fields, then confirms them. The server saves all of them or none. */
export async function saveReviewed(recordId: string, jobId: string, record: RecordFields, labs: ReviewRow[], observedOn: string, medicines: MedicineRow[]) {
  await api(`/documents/${recordId}/review`, {
    method: "POST",
    body: {
      job_id: jobId,
      record: {
        record_type: record.record_type,
        title: record.title.trim(),
        record_date: record.record_date || null,
        provider_name: record.provider_name.trim() || null,
        notes: record.notes.trim() || null,
      },
      labs: bulkLabsBody(labs, observedOn, null).items,
      medicines: medicines
        .filter((m) => m.include)
        .map((m) => ({ display_name: m.name.trim(), strength_text: m.strength.trim() || null, form: m.draft.form, instructions: m.instructions.trim() || null })),
    },
  });
  return api<{ labs_created: number; medicines_created: number }>(`/documents/${recordId}/confirm`, { method: "POST", body: { job_id: jobId } });
}

const FAILURES: Record<string, string> = {
  NO_TEXT_FOUND: "No text could be read. Try a sharper photo in good light, with the whole page in view.",
  PDF_ENCRYPTED: "This PDF is password protected. Attach a copy without a password.",
  PDF_UNREADABLE: "This PDF could not be read. The file may be damaged.",
  PDF_NEEDS_OCR: "This PDF is made of pictures, and this server cannot read those.",
  DOCUMENT_CHANGED: "The file was replaced while it was being read.",
  INTERRUPTED: "Reading was interrupted.",
};
export const failureText = (code: string | null) => FAILURES[code ?? ""] ?? "This document could not be read.";

/** How a medicine on the page relates to the person's current list. */
export function listNote(m: DraftMedicine): string | null {
  if (!m.already_listed) return null;
  if (m.strength_differs) return `Already in your medicines, but there as ${m.listed_strengths.join(" and ")}`;
  if (m.strength_differs === false) return "Already in your medicines, with this strength";
  if (!m.strength_text) return "Already in your medicines. No strength was read here, so compare it yourself";
  return "Already in your medicines, but no strength is saved there, so compare it yourself";
}

"use client";

import { ArrowLeft } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { LabRows } from "@/components/records/LabRows";
import { PagePreview } from "@/components/records/PagePreview";
import { ErrorState } from "@/components/ui/ErrorState";
import { Alert, Button, CheckboxField, SelectField, Skeleton, TextField } from "@/components/ui/primitives";
import { ApiError, errorMessage, hasCode } from "@/lib/api-client";
import { type DocumentDraft, type Extraction, failureText, listNote, loadExtraction, medicineRows, saveReviewed, startReading } from "@/lib/documents";
import { RECORD_TYPES, todayISO } from "@/lib/records";
import { CONFIDENCE_LABEL, dateProblem, reviewProblems, reviewRows } from "@/lib/scan";
import type { HealthRecord, RecordType } from "@/lib/types";

const POLL_MS = 2000;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Reads a stored document, waits for the result, and shows it for checking. */
export function DocumentReview({ record, onBack, onSaved }: { record: HealthRecord; onBack: () => void; onSaved: (message: string) => void | Promise<void> }) {
  const [got, setGot] = useState<Extraction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const alive = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const status = got?.job.status;
  const working = status === "pending" || status === "running";

  const load = useCallback(
    async (again: boolean) => {
      setError(null);
      if (again) setGot(null);
      try {
        if (again) await startReading(record.id);
        const next = await loadExtraction(record.id);
        if (alive.current) setGot(next);
      } catch (err) {
        // Never read before: opening this is the request to do it.
        if (!again && err instanceof ApiError && err.status === 404) return load(true);
        if (again && hasCode(err, "DOCUMENT_PROCESSING")) return load(false);
        if (alive.current) setError(errorMessage(err));
      }
    },
    [record.id],
  );

  useEffect(() => {
    alive.current = true;
    heading.current?.focus();
    void load(false);
    return () => {
      alive.current = false;
    };
  }, [load]);

  useEffect(() => {
    if (!working) return;
    const timer = setTimeout(() => void load(false), POLL_MS);
    return () => clearTimeout(timer);
  }, [working, got, load]);

  return (
    <div className="space-y-4">
      <Button variant="ghost" onClick={onBack}>
        <ArrowLeft className="h-4 w-4" aria-hidden /> Back to the record
      </Button>
      <h3 ref={heading} tabIndex={-1} className="text-h3 text-navy-900 outline-none">
        What the document says
      </h3>
      {error ? (
        <ErrorState title="This didn’t work" onRetry={() => void load(false)}>
          {error}
        </ErrorState>
      ) : !got || working ? (
        <div role="status" className="space-y-3">
          <p className="text-sm text-ink">Reading the document… A photo can take up to a minute. You can close this and come back.</p>
          <Skeleton className="h-24 w-full" />
        </div>
      ) : status === "failed" ? (
        <ErrorState title="The document could not be read" onRetry={() => void load(true)} retryLabel="Read it again">
          {failureText(got.job.error_code)}
        </ErrorState>
      ) : status === "confirmed" ? (
        <Alert tone="success" title="Already saved">
          You checked this document and saved what is on it. You can change results in Lab results and medicines in Medications.
        </Alert>
      ) : (
        got.draft && <ReviewForm key={got.job.id} record={record} jobId={got.job.id} draft={got.draft} onSaved={onSaved} onReadAgain={() => void load(true)} />
      )}
    </div>
  );
}

function ReviewForm({ record, jobId, draft, onSaved, onReadAgain }: { record: HealthRecord; jobId: string; draft: DocumentDraft; onSaved: (message: string) => void | Promise<void>; onReadAgain: () => void }) {
  const read = draft.record;
  const readDate = read.record_date && read.record_date <= todayISO() ? read.record_date : null;
  const [form, setForm] = useState({
    record_type: read.record_type ?? record.record_type,
    title: read.title ?? record.title,
    record_date: readDate ?? record.record_date ?? "",
    provider_name: read.provider_name ?? record.provider_name ?? "",
  });
  const [labs, setLabs] = useState(() => reviewRows({ labs: draft.labs }, ""));
  const [medicines, setMedicines] = useState(() => medicineRows(draft));
  const [addDiagnosis, setAddDiagnosis] = useState(false);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ text: string; stale: boolean } | null>(null);

  const set = <K extends keyof typeof form>(k: K, v: (typeof form)[K]) => setForm((f) => ({ ...f, [k]: v }));
  const patch = (key: number, change: Partial<(typeof medicines)[number]>) => setMedicines((all) => all.map((m) => (m.key === key ? { ...m, ...change } : m)));
  const problems = useMemo(() => reviewProblems(labs, form.record_date), [labs, form.record_date]);
  const nLabs = labs.filter((r) => r.include).length;
  const kept = medicines.filter((m) => m.include);
  const dateErr = nLabs > 0 || form.record_date ? dateProblem(form.record_date) : null;

  async function save() {
    setTried(true);
    setFailure(null);
    if (!form.title.trim() || dateErr || (nLabs > 0 && problems.size > 0) || kept.some((m) => !m.name.trim())) {
      return setFailure({ text: "Some fields need a look first. They are marked above.", stale: false });
    }
    const words = `Diagnosis on the document: ${draft.diagnosis}`;
    const notes = addDiagnosis && draft.diagnosis && !record.notes?.includes(words) ? [record.notes, words].filter(Boolean).join("\n") : (record.notes ?? "");
    setBusy(true);
    try {
      const done = await saveReviewed(record.id, jobId, { ...form, notes }, labs, form.record_date, medicines);
      const parts = [done.labs_created && plural(done.labs_created, "result"), done.medicines_created && plural(done.medicines_created, "medicine")].filter(Boolean);
      await onSaved(parts.length ? `Saved with ${parts.join(" and ")}.` : "Record updated.");
    } catch (err) {
      setFailure({ text: errorMessage(err), stale: hasCode(err, "DOCUMENT_CHANGED") });
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <Alert tone="warning" title="Check before saving">
        Compare every field with the document; reading can get a character wrong. Untick what you don’t want to keep.
      </Alert>
      <PagePreview recordId={record.id} pages={draft.pages_total} />
      {draft.name_fits === false && (
        <Alert tone="danger" title="Is this document yours?">
          The name on it looks different from the name on this account. Only save it if it is about you.
        </Alert>
      )}
      {draft.pages_read < draft.pages_total && (
        <p className="text-sm text-ink-soft">
          Only the first {draft.pages_read} of {draft.pages_total} pages were read.
        </p>
      )}

      <section aria-label="About the document" className="space-y-3">
        <SelectField label="Type" value={form.record_type} onChange={(e) => set("record_type", e.target.value as RecordType)} options={RECORD_TYPES} />
        <TextField label="Title" value={form.title} onChange={(e) => set("title", e.target.value)} maxLength={200} error={tried && !form.title.trim() ? "Give this record a title." : undefined} />
        <TextField
          label="Date on the document"
          type="date"
          max={todayISO()}
          value={form.record_date}
          onChange={(e) => set("record_date", e.target.value)}
          error={(tried && dateErr) || undefined}
          hint={readDate && read.date_ambiguous ? "Read as day first. Check that day and month are not swapped." : nLabs > 0 ? "It applies to every result below." : undefined}
        />
        <TextField label="Doctor or lab" optional value={form.provider_name} onChange={(e) => set("provider_name", e.target.value)} maxLength={200} />
        {draft.diagnosis && (
          <CheckboxField
            label="Add the written diagnosis to the notes"
            description={`“${draft.diagnosis}” It is not added to your health conditions.`}
            checked={addDiagnosis}
            onChange={(e) => setAddDiagnosis(e.target.checked)}
            disabled={busy}
          />
        )}
      </section>

      {labs.length > 0 && (
        <section aria-labelledby="doc-labs" className="space-y-3">
          <h4 id="doc-labs" className="text-sm font-semibold text-navy-900">Results</h4>
          <LabRows rows={labs} onRows={setLabs} problems={problems} tried={tried} disabled={busy} />
        </section>
      )}

      {medicines.length > 0 && (
        <section aria-labelledby="doc-meds" className="space-y-3">
          <h4 id="doc-meds" className="text-sm font-semibold text-navy-900">Medicines</h4>
          <p className="text-sm text-ink-soft">Saved ones appear in Medications without reminders; you set the times there.</p>
          <ul className="space-y-3" aria-label="Medicines found on the document">
            {medicines.map((m) => (
              <li key={m.key} className={`space-y-3 rounded-lg border border-line p-3 ${m.include ? "" : "bg-canvas"}`}>
                <CheckboxField
                  label={m.name || "Medicine"}
                  description={listNote(m.draft) ?? (m.draft.confidence === "high" ? "Name, strength and dose read" : CONFIDENCE_LABEL[m.draft.confidence])}
                  checked={m.include}
                  onChange={(e) => patch(m.key, { include: e.target.checked })}
                  disabled={busy}
                />
                {m.draft.strength_differs && (
                  <p className="text-sm text-ink">
                    This document says <strong>{m.draft.strength_text}</strong>. Ask your doctor or pharmacist which one is right, then change it in Medications.
                    {m.include && " Saving it here adds a second entry and leaves the old one."}
                  </p>
                )}
                {m.include && (
                  <div className="grid gap-3">
                    <TextField label="Medicine name" value={m.name} onChange={(e) => patch(m.key, { name: e.target.value })} maxLength={120} error={tried && !m.name.trim() ? "Enter the name." : undefined} />
                    <TextField label="Strength" optional value={m.strength} onChange={(e) => patch(m.key, { strength: e.target.value })} maxLength={64} />
                    <TextField label="Directions as written" optional value={m.instructions} onChange={(e) => patch(m.key, { instructions: e.target.value })} maxLength={1000} />
                    <p className="text-xs text-ink-soft">
                      Read from: <span className="break-words font-mono">{m.draft.source_line}</span>
                    </p>
                  </div>
                )}
              </li>
            ))}
          </ul>
          {draft.not_on_document.length > 0 && (
            <p className="text-sm text-ink-soft">
              Also in your medicines, but not found on this document: {draft.not_on_document.join(", ")}. That does not mean you should stop them.
            </p>
          )}
        </section>
      )}

      {labs.length + medicines.length === 0 && <p className="text-sm text-ink-soft">No results or medicines were found on it. You can still save the details above.</p>}

      {failure && (
        <Alert tone="danger">
          <p>{failure.text}</p>
          {failure.stale && <Button variant="secondary" className="mt-2" onClick={onReadAgain}>Read it again</Button>}
        </Alert>
      )}
      <Button onClick={() => void save()} loading={busy}>
        {nLabs + kept.length === 0 ? "Save the details" : `Save with ${[nLabs && plural(nLabs, "result"), kept.length && plural(kept.length, "medicine")].filter(Boolean).join(" and ")}`}
      </Button>
      <p className="text-xs text-ink-soft">What you save is marked “Patient reported”. The original file stays as it is.</p>
    </div>
  );
}

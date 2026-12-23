"use client";

import { CheckboxField, TextField } from "@/components/ui/primitives";
import { CONFIDENCE_LABEL, type ReviewRow } from "@/lib/scan";

/** The results read from a report, each with a tick and the fields of the "Add a result" form. */
export function LabRows({
  rows,
  onRows,
  problems,
  tried,
  disabled,
}: {
  rows: ReviewRow[];
  onRows: (rows: ReviewRow[]) => void;
  problems: Map<number, Record<string, string>>;
  tried: boolean;
  disabled: boolean;
}) {
  const patch = (key: number, change: Partial<ReviewRow["form"]>) => onRows(rows.map((r) => (r.key === key ? { ...r, form: { ...r.form, ...change } } : r)));
  const toggle = (key: number, include: boolean) => onRows(rows.map((r) => (r.key === key ? { ...r, include } : r)));
  return (
    <ul className="space-y-3" aria-label="Results found on the report">
      {rows.map((r) => {
        const p = problems.get(r.key) ?? {};
        const show = tried ? p : {};
        return (
          <li key={r.key} className={`space-y-3 rounded-lg border p-3 ${r.include ? "border-line" : "border-line bg-canvas opacity-70"}`}>
            <CheckboxField label={r.form.test_name || "Result"} description={CONFIDENCE_LABEL[r.confidence]} checked={r.include} onChange={(e) => toggle(r.key, e.target.checked)} disabled={disabled} />
            {r.include && (
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField label="Test name" value={r.form.test_name} onChange={(e) => patch(r.key, { test_name: e.target.value })} error={show.test_name} maxLength={200} />
                <TextField label="Result" value={r.form.result} onChange={(e) => patch(r.key, { result: e.target.value })} error={show.result} maxLength={200} />
                <TextField label="Unit" optional value={r.form.unit} onChange={(e) => patch(r.key, { unit: e.target.value })} maxLength={40} />
                <div className="grid grid-cols-2 gap-3">
                  <TextField label="Range low" optional inputMode="decimal" value={r.form.ref_low} onChange={(e) => patch(r.key, { ref_low: e.target.value })} error={show.ref_low} />
                  <TextField label="Range high" optional inputMode="decimal" value={r.form.ref_high} onChange={(e) => patch(r.key, { ref_high: e.target.value })} error={show.ref_high} />
                </div>
                <p className="text-xs text-ink-soft sm:col-span-2">
                  Read from: <span className="break-words font-mono">{r.source_line}</span>
                </p>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

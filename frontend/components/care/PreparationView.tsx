"use client";

import { Printer } from "lucide-react";
import { useState } from "react";
import { ErrorState } from "@/components/ui/ErrorState";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button, Card, PageLoading, SelectField } from "@/components/ui/primitives";
import { api } from "@/lib/api-client";
import { useAsync } from "@/lib/hooks";
import { IS_NATIVE } from "@/lib/platform";
import { formatDate, recordTypeLabel } from "@/lib/records";
import { flagText } from "@/lib/sharing";
import type { RecordType } from "@/lib/types";
import { KINDS, when } from "@/lib/vitals";

export interface Preparation {
  date_from: string;
  date_to: string;
  display_name: string | null;
  date_of_birth: string | null;
  conditions: string[];
  allergies: string[];
  medicines: Array<{ id: string; display_name: string; strength_text: string | null; dose_text: string | null; instructions: string | null; status: string; started_in_period: boolean }>;
  labs: Array<{ id: string; test_name: string; value: string; unit: string | null; flag: "low" | "normal" | "high" | "unknown"; observed_on: string; previous_value: string | null; previous_on: string | null }>;
  /** Missing from a server older than this app. */
  vitals?: Array<{ kind: string; unit: string; count: number; spread: string; newest: Array<{ text: string; measured_at: string }> }>;
  reports: Array<{ id: string; title: string; record_type: RecordType; record_date: string }>;
  questions: Array<{ text: string; source: "lab_result" | "medication"; source_id: string }>;
  missing: string[];
}

const PERIODS = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 3 months" },
  { value: "180", label: "Last 6 months" },
  { value: "365", label: "Last year" },
];
const join = (...parts: Array<string | null | false>) => parts.filter(Boolean).join(" · ");

function Section({ title, empty, children }: { title: string; empty?: string; children: React.ReactNode[] }) {
  return (
    <section className="space-y-2">
      <h2 className="text-lg font-semibold text-ink">{title}</h2>
      {children.length === 0 ? <p className="text-sm text-ink-soft">{empty}</p> : <ul className="list-disc space-y-2 break-words pl-5 text-sm text-ink">{children}</ul>}
    </section>
  );
}

/** One sheet to take to the doctor. Every line comes from a saved record; nothing is written by AI. */
export function PreparationView() {
  const [days, setDays] = useState("90");
  const data = useAsync(() => api<Preparation>(`/preparation?days=${days}`), [days]);
  const [own, setOwn] = useState("");
  const d = data.data;
  const mine = own.split("\n").map((q) => q.trim()).filter(Boolean);

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0 print:hidden"
        title="Prepare for a doctor visit"
        description="One sheet with what you saved, and questions you could ask."
        actions={
          <LinkButton href="/care?tab=appointments" variant="secondary">
            Back to appointments
          </LinkButton>
        }
      />
      <div className="space-y-4 print:hidden">
        <SelectField label="Period" options={PERIODS} value={days} onChange={(e) => setDays(e.target.value)} className="max-w-xs" />
        <div>
          <label htmlFor="own-q" className="block text-sm font-medium text-ink">
            Your own questions <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <textarea
            id="own-q"
            rows={3}
            maxLength={2000}
            value={own}
            onChange={(e) => setOwn(e.target.value)}
            aria-describedby="own-h"
            className="mt-1 w-full rounded-lg border border-line-strong bg-surface p-3 text-base text-ink"
          />
          <p id="own-h" className="text-xs text-ink-soft">
            One on each line. They appear on the sheet but are not saved: they are gone when you leave this page.
          </p>
        </div>
        {!IS_NATIVE && (
          <Button onClick={() => window.print()} disabled={!d || data.loading}>
            <Printer className="h-4 w-4" aria-hidden /> Print this sheet
          </Button>
        )}
      </div>
      {data.error ? (
        <ErrorState title="Could not make the sheet" onRetry={() => void data.reload()} />
      ) : !d || data.loading ? (
        <PageLoading label="Collecting your records" />
      ) : (
        <Card className="space-y-6">
          <div>
            <p className="text-lg font-semibold text-ink">{d.display_name ?? "For my doctor visit"}</p>
            <p className="text-sm text-ink-soft">
              {join(d.date_of_birth && `Born ${formatDate(d.date_of_birth)}`, `${formatDate(d.date_from)} to ${formatDate(d.date_to)}`)}
            </p>
            <p className="text-sm text-ink-soft">Made from what the patient saved in MediCare AI. It may be incomplete.</p>
          </div>
          <Section title="Questions to ask" empty="Your records gave no questions. Add your own above.">
            {[...mine.map((q, i) => <li key={`own-${i}`}>{q}</li>), ...d.questions.map((q) => <li key={`${q.source_id}-${q.text}`}>{q.text}</li>)]}
          </Section>
          <Section title="Allergies" empty="None saved.">
            {d.allergies.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </Section>
          <Section title="Conditions" empty="None saved.">
            {d.conditions.map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </Section>
          <Section title="Current medicines" empty="None saved.">
            {d.medicines.map((m) => (
              <li key={m.id}>
                {[m.display_name, m.strength_text].filter(Boolean).join(" ")}
                <span className="block text-ink-soft">{join(m.dose_text, m.instructions, m.status === "paused" && "Paused", m.started_in_period && "Started in this period")}</span>
              </li>
            ))}
          </Section>
          <Section title="Latest lab results" empty="None in this period.">
            {d.labs.map((l) => (
              <li key={l.id}>
                {l.test_name}: {[l.value, l.unit].filter(Boolean).join(" ")}
                <span className="block text-ink-soft">
                  {join(formatDate(l.observed_on), flagText(l.flag), l.previous_value !== null && `Before: ${l.previous_value} on ${formatDate(l.previous_on)}`)}
                </span>
              </li>
            ))}
          </Section>
          {d.vitals && d.vitals.length > 0 && (
            <Section title="Measured at home">
              {d.vitals.map((v) => (
                <li key={v.kind}>
                  {KINDS.find((k) => k.value === v.kind)?.label ?? v.kind}: {v.spread} {v.unit} ({v.count} reading{v.count === 1 ? "" : "s"})
                  <span className="block text-ink-soft">
                    {v.count > v.newest.length ? "Newest: " : ""}
                    {v.newest.map((r) => `${r.text} on ${when(r.measured_at)}`).join("; ")}
                  </span>
                </li>
              ))}
            </Section>
          )}
          <Section title="Reports to bring" empty="None in this period.">
            {d.reports.map((r) => (
              <li key={r.id}>
                {r.title}
                <span className="block text-ink-soft">{join(recordTypeLabel(r.record_type), formatDate(r.record_date))}</span>
              </li>
            ))}
          </Section>
          {d.missing.length > 0 && (
            <div className="print:hidden">
              <details className="text-sm text-ink-soft"><summary className="min-h-[44px] cursor-pointer py-3 font-medium">Not in your records</summary>
                <ul className="list-disc space-y-1 pl-5">
                  {d.missing.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </details>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}

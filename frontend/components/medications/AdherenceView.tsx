"use client";

import { useState } from "react";
import { ErrorState } from "@/components/ui/ErrorState";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Card, EmptyState, PageLoading, SelectField } from "@/components/ui/primitives";
import { api } from "@/lib/api-client";
import { useAsync } from "@/lib/hooks";

interface Counts {
  planned: number;
  taken: number;
  skipped: number;
  not_recorded: number;
}
export interface Adherence {
  date_from: string;
  date_to: string;
  timezone: string;
  days: number;
  days_with_doses: number;
  total: Counts;
  medicines: Array<Counts & { medication_id: string; display_name: string; strength_text: string | null; status: string }>;
  unplanned_taken: number;
}

const PERIODS = [
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];
const LEFT: Record<string, string> = { paused: "paused", stopped: "stopped" };
const doses = (n: number) => `${n} ${n === 1 ? "dose" : "doses"}`;

/** Counts of what was written down. No percentage or score: a gap in the notes is not a missed dose. */
export function AdherenceView() {
  const [days, setDays] = useState("30");
  const data = useAsync(() => api<Adherence>(`/analytics/medication-adherence?days=${days}`), [days]);
  const d = data.data;
  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title="Doses you recorded"
        description="What you marked as taken or skipped, compared with your reminder times."
        actions={
          <LinkButton href="/medications" variant="secondary">
            Back to medicines
          </LinkButton>
        }
      />
      <SelectField label="Period" options={PERIODS} value={days} onChange={(e) => setDays(e.target.value)} className="max-w-xs" />
      {data.error ? (
        <ErrorState title="Could not load your doses" onRetry={() => void data.reload()} />
      ) : !d || data.loading ? (
        <PageLoading label="Counting your doses" />
      ) : d.total.planned === 0 ? (
        <EmptyState title="No planned doses in this period">
          {d.unplanned_taken > 0 ? `You recorded ${doses(d.unplanned_taken)} without a reminder time.` : "Give a medicine reminder times, then mark each dose here."}
        </EmptyState>
      ) : (
        <Card aria-labelledby="adh-h" className="space-y-4">
          <div>
            <h2 id="adh-h" className="text-lg font-semibold text-ink">
              {d.total.taken} of {doses(d.total.planned)} recorded as taken
            </h2>
            <p className="mt-1 text-sm text-ink-soft">
              {d.date_from} to {d.date_to} ({d.timezone}). Doses were planned on {d.days_with_doses} of these {d.days} days.
              {d.unplanned_taken > 0 && ` You also recorded ${doses(d.unplanned_taken)} without a reminder time.`}
            </p>
          </div>
          <ul className="divide-y divide-line">
            {d.medicines.map((m) => (
              <li key={m.medication_id} className="py-3">
                <p className="break-words font-medium text-ink">
                  {[m.display_name, m.strength_text].filter(Boolean).join(" ")}
                  {LEFT[m.status] && <span className="font-normal text-ink-soft"> (now {LEFT[m.status]})</span>}
                </p>
                <dl className="mt-1 grid grid-cols-3 gap-2 text-sm">
                  {(
                    [
                      ["Taken", m.taken],
                      ["Skipped", m.skipped],
                      ["Not recorded", m.not_recorded],
                    ] as const
                  ).map(([name, n]) => (
                    <div key={name}>
                      <dt className="text-ink-soft">{name}</dt>
                      <dd className="tnum font-medium text-ink">
                        {n} <span className="font-normal text-ink-soft">of {m.planned}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <p className="text-sm text-ink-soft">
            “Not recorded” only means nothing was marked in the app. It does not mean the dose was missed. Do not take extra to catch up; ask your doctor or pharmacist.
          </p>
        </Card>
      )}
    </div>
  );
}

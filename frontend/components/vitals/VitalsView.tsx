"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { ConfirmationDialog } from "@/components/ui/Dialog";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Alert, Button, Card, EmptyState, PageLoading, SelectField, TextField } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { TABLE_QUERY, useAsync, useMediaQuery } from "@/lib/hooks";
import { KINDS, localInput, readingText, vitalsGeometry, when, type Reading, type VitalKind, type Vitals } from "@/lib/vitals";

const PERIODS = [
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 3 months" },
  { value: "365", label: "Last year" },
  { value: "3650", label: "Last 10 years" },
];
const SHOWN = 10;
const W = 560;
const H = 220;

export function VitalsView() {
  const [kind, setKind] = useState<VitalKind>("blood_pressure");
  const [days, setDays] = useState("90");
  const data = useAsync(() => api<Vitals>(`/analytics/vitals?kind=${kind}&days=${days}`), [kind, days]);
  const [wrong, setWrong] = useState<Reading | null>(null);
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const label = KINDS.find((k) => k.value === kind)!.label;
  const d = data.data?.kind === kind ? data.data : null; // not the numbers of the kind chosen before
  const newest = d ? [...d.readings].reverse() : [];

  async function remove() {
    if (!wrong) return;
    setBusy(true);
    setFailure(null);
    try {
      await api(`/vitals/${wrong.id}`, { method: "DELETE" });
      await data.reload();
    } catch (e) {
      setFailure(errorMessage(e));
    } finally {
      setWrong(null);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title="Weight and blood pressure"
        description="Write down what you measured and see it over time."
        back={{ href: "/labs", label: "Lab results" }}
      />
      <p className="max-w-[75ch] text-sm text-ink-soft">
        If a reading worries you, ask your doctor. If you feel very unwell, call 112.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <SelectField label="Show" value={kind} onChange={(e) => setKind(e.target.value as VitalKind)} options={KINDS} />
        <SelectField label="Period" value={days} onChange={(e) => setDays(e.target.value)} options={PERIODS} />
      </div>
      <AddReading key={kind} kind={kind} label={label} onSaved={() => data.reload()} />
      {failure && <Alert tone="danger" title="Could not remove the reading">{failure}</Alert>}
      {data.error != null ? (
        <ErrorState title="Could not load your readings" retryLabel="Try again" onRetry={() => void data.reload()}>{errorMessage(data.error)}</ErrorState>
      ) : !d ? (
        <PageLoading label="Loading your readings" />
      ) : newest.length === 0 ? (
        <Card><EmptyState title="Nothing in this period">Add a reading above, or choose a longer period.</EmptyState></Card>
      ) : (
        <Card aria-labelledby="vit-h" className="space-y-4">
          <h2 id="vit-h" className="text-h3 text-navy-900">{label}</h2>
          <Chart data={d} label={label} />
          {d.total > d.readings.length && <p className="text-sm text-ink-soft">Only the newest {d.readings.length} of {d.total} readings are shown.</p>}
          <ul className="divide-y divide-line">
            {(all ? newest : newest.slice(0, SHOWN)).map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 py-2">
                <div>
                  <p className="tnum font-medium text-ink">{readingText(r, d.unit)}</p>
                  <p className="text-xs text-ink-soft">{when(r.measured_at)}, {r.source === "patient" ? "entered by you" : r.source}</p>
                </div>
                <Button variant="ghost" aria-label={`Remove ${readingText(r, d.unit)}, ${when(r.measured_at)}`} onClick={() => setWrong(r)}>Remove</Button>
              </li>
            ))}
          </ul>
          {!all && newest.length > SHOWN && <Button variant="secondary" onClick={() => setAll(true)}>Show all {newest.length}</Button>}
        </Card>
      )}
      <ConfirmationDialog
        open={wrong !== null}
        title="Remove this reading?"
        confirmLabel="Remove"
        destructive
        loading={busy}
        onConfirm={() => void remove()}
        onCancel={() => setWrong(null)}
      >
        {wrong && d ? `${readingText(wrong, d.unit)}, ${when(wrong.measured_at)}. Do this if it was entered by mistake.` : ""}
      </ConfirmationDialog>
    </div>
  );
}

function AddReading({ kind, label, onSaved }: { kind: VitalKind; label: string; onSaved: () => Promise<void> }) {
  const [value, setValue] = useState("");
  const [lower, setLower] = useState("");
  const [at, setAt] = useState(() => localInput());
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const pressure = kind === "blood_pressure";
  const wide = useMediaQuery(TABLE_QUERY);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaved(false);
    if (!value || (pressure && !lower) || !at) return setFailure(pressure ? "Enter both numbers and the time." : "Enter the number and the time.");
    setBusy(true);
    setFailure(null);
    try {
      await api("/vitals", {
        method: "POST",
        body: { kind, value: Number(value), diastolic: pressure ? Number(lower) : undefined, measured_at: new Date(at).toISOString() },
      });
      setValue("");
      setLower("");
      setAt(localInput());
      setSaved(true);
      await onSaved();
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const number = { type: "number", inputMode: "decimal", step: "0.1", min: 1 } as const;
  return (
    <Card aria-labelledby="add-h">
      <details open={wide || undefined}>
        <summary className="flex min-h-control cursor-pointer items-center gap-2 text-navy-900 [&::-webkit-details-marker]:hidden">
          <Plus className="h-5 w-5 text-teal-700" aria-hidden />
          <h2 id="add-h" className="text-h3">Add a reading: {label.toLowerCase()}</h2>
        </summary>
      <form noValidate className="mt-3 space-y-3" onSubmit={save}>
        <div className="grid gap-3 sm:grid-cols-3">
          {pressure ? (
            <>
              <TextField {...number} label="Upper number (mmHg)" hint="Systolic, the higher one" value={value} onChange={(e) => setValue(e.target.value)} />
              <TextField {...number} label="Lower number (mmHg)" hint="Diastolic" value={lower} onChange={(e) => setLower(e.target.value)} />
            </>
          ) : (
            <TextField {...number} label={kind === "weight" ? "Weight (kg)" : "Pulse (beats per minute)"} value={value} onChange={(e) => setValue(e.target.value)} />
          )}
          <TextField label="Measured at" type="datetime-local" max={localInput()} value={at} onChange={(e) => setAt(e.target.value)} />
        </div>
        {kind === "weight" && <p className="text-sm text-ink-soft">The weight in your profile is not changed.</p>}
        {failure && <Alert tone="danger" title="Not saved">{failure}</Alert>}
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" loading={busy}>Save reading</Button>
          <p role="status" className="text-sm font-medium text-success-700">{saved ? "Saved." : ""}</p>
        </div>
      </form>
      </details>
    </Card>
  );
}

function Chart({ data, label }: { data: Vitals; label: string }) {
  const { readings, unit } = data;
  const g = vitalsGeometry(readings, W, H);
  const [first, last] = [readings[0]!, readings[readings.length - 1]!];
  const line = (points: Array<{ x: number; y: number }>) => points.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const summary = `${readings.length} reading${readings.length === 1 ? "" : "s"}, ${when(first.measured_at)} to ${when(last.measured_at)}. Lowest ${g.low}, highest ${g.high} ${unit}. Latest ${readingText(last, unit)}.`;
  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${label}: ${summary}`} className="w-full rounded-lg border border-line bg-surface">
        <path d={line(g.upper)} fill="none" strokeWidth={2} className="stroke-teal-700" />
        {g.lower.length > 0 && <path d={line(g.lower)} fill="none" strokeWidth={2} strokeDasharray="6 5" className="stroke-navy-900" />}
        {g.upper.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={4} className="fill-teal-700" />)}
        {g.lower.map((p, i) => <rect key={i} x={p.x - 4} y={p.y - 4} width={8} height={8} className="fill-navy-900" />)}
      </svg>
      <figcaption className="text-sm text-ink-soft">
        {g.lower.length > 0 && "Circles: upper number. Squares, dashed line: lower number. "}
        {summary}
      </figcaption>
    </figure>
  );
}

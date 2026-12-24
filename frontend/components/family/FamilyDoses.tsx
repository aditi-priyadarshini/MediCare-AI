"use client";

import { Check, RotateCcw, SkipForward } from "lucide-react";
import { useState } from "react";
import { StatusBadge, type StatusTone } from "@/components/ui/StatusBadge";
import { Alert, Button, PageLoading } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { useAsync } from "@/lib/hooks";
import { dayKey, dayLabel, doseState, doseWhen, formatInstant, groupDosesByDay, type DoseState } from "@/lib/medications";
import type { Dose, Page } from "@/lib/types";

const STATE: Record<DoseState, { label: string; tone: StatusTone }> = {
  overdue: { label: "Overdue", tone: "caution" },
  due: { label: "Due now", tone: "info" },
  upcoming: { label: "Upcoming", tone: "neutral" },
  taken: { label: "Given", tone: "success" },
  skipped: { label: "Skipped", tone: "neutral" },
};

/** Doses of a child, from a day ago to a day ahead. Only the guardian's own tap changes one. */
export function FamilyDoses({ patientId, patientName, timezone }: { patientId: string; patientName: string; timezone: string }) {
  const url = `/family/patients/${patientId}/doses`;
  const list = useAsync(() => api<Page<Dose>>(`${url}?limit=100`), [url]);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const now = new Date();
  const today = dayKey(now, timezone);

  async function act(d: Dose, action: "take" | "skip" | "reset") {
    setBusy(d.id);
    setFailure(null);
    try {
      await api(`${url}/${d.id}/${action}`, { method: "POST" });
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      await list.reload();
      setBusy(null);
    }
  }

  return (
    <section aria-label={`Doses of ${patientName}`} className="space-y-3">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">Doses</h3>
      {failure && (
        <Alert tone="danger" title="Not saved">
          {failure}
        </Alert>
      )}
      {list.error ? (
        <Alert tone="danger" title="Not shown">
          {errorMessage(list.error)}
        </Alert>
      ) : !list.data ? (
        <PageLoading label="Loading the doses" />
      ) : (
        <>
          <p className="text-sm text-ink-soft">
            {list.data.items.length === 0 ? "No doses to show. They appear once a medicine has reminder times." : "A dose counts as given only when you say so here. Reminders never do this for you."}
          </p>
          {groupDosesByDay(list.data.items, timezone).map((g) => (
            <div key={g.key} className="space-y-2">
              <h4 className="text-sm font-semibold text-ink-soft">{dayLabel(g.key, now, timezone)}</h4>
              <ul className="space-y-2">
                {g.doses.map((d) => {
                  const state = STATE[doseState(d, now)];
                  const about = `${d.medication_name}, ${formatInstant(doseWhen(d), timezone)}`;
                  return (
                    <li key={d.id} className="space-y-2 rounded-lg border border-line p-3 text-sm text-ink">
                      <p className="break-words font-medium">
                        <span className="tnum">{formatInstant(doseWhen(d), timezone)}</span> {d.medication_name}
                        {d.dose_text && <span className="font-normal text-ink-soft"> {d.dose_text}</span>}
                      </p>
                      <StatusBadge tone={state.tone}>{state.label}</StatusBadge>
                      <div className="flex flex-wrap gap-2">
                        {/* Not for a later day: one slip would record a dose that nobody has given. */}
                        {d.status === "pending" && g.key > today ? null : d.status === "pending" ? (
                          <>
                            <Button variant="secondary" disabled={busy !== null} aria-label={`Given: ${about}`} onClick={() => void act(d, "take")}>
                              <Check className="h-4 w-4" aria-hidden /> Given
                            </Button>
                            <Button variant="ghost" disabled={busy !== null} aria-label={`Skip: ${about}`} onClick={() => void act(d, "skip")}>
                              <SkipForward className="h-4 w-4" aria-hidden /> Skip
                            </Button>
                          </>
                        ) : (
                          <Button variant="ghost" disabled={busy !== null} aria-label={`Undo: ${about}`} onClick={() => void act(d, "reset")}>
                            <RotateCcw className="h-4 w-4" aria-hidden /> Undo
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

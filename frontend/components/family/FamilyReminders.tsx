"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { ScheduleFields } from "@/components/medications/ScheduleFields";
import { ConfirmationDialog, Dialog } from "@/components/ui/Dialog";
import { Alert, Button, PageLoading } from "@/components/ui/primitives";
import { api, errorMessage, fieldErrors } from "@/lib/api-client";
import { timesHere, type FamilyReminders } from "@/lib/family";
import { useAsync } from "@/lib/hooks";
import { dayKey, defaultScheduleDraft, draftFromSchedule, formatClock, medicationTitle, scheduleDraftToBody, scheduleSummary } from "@/lib/medications";
import type { Schedule } from "@/lib/types";

type Medicine = FamilyReminders["medicines"][number];
interface Target {
  medicine: Medicine;
  schedule: Schedule | null;
}

function ReminderForm({ patientId, patientName, timezone, target, onDone, onClose }: { patientId: string; patientName: string; timezone: string; target: Target; onDone: () => void; onClose: () => void }) {
  const { medicine, schedule } = target;
  const zone = schedule?.timezone ?? timezone;
  const [draft, setDraft] = useState(() => (schedule ? draftFromSchedule(schedule) : defaultScheduleDraft(dayKey(new Date(), zone))));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    const { errors: found, body } = scheduleDraftToBody(draft);
    setErrors(found);
    setFailure(null);
    if (!body) return;
    setBusy(true);
    try {
      const base = `/family/patients/${patientId}`;
      if (schedule) await api(`${base}/reminders/${schedule.id}`, { method: "PATCH", body });
      else await api(`${base}/medications/${medicine.medication_id}/reminders`, { method: "POST", body });
      onDone();
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} title={`Reminder times of ${patientName} for ${medicationTitle(medicine)}`}>
      <form onSubmit={(e) => void save(e)} noValidate className="space-y-4">
        <ScheduleFields draft={draft} setDraft={setDraft} errors={errors} timezone={zone} owner={patientName} />
        {failure && (
          <Alert tone="danger" title="Not saved">
            {failure}
          </Alert>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" loading={busy}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** When the other person is reminded. It never shows whether a dose was taken.
 * `own`: for a child, where the reminders come to the person looking at this. */
export function FamilyRemindersCard({ patientId, patientName, own = false, onChanged }: { patientId: string; patientName: string; own?: boolean; onChanged?: () => void }) {
  const list = useAsync(() => api<FamilyReminders>(`/family/patients/${patientId}/reminders`), [patientId]);
  const [editing, setEditing] = useState<Target | null>(null);
  const [stopping, setStopping] = useState<Target | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const saved = () => {
    setEditing(null);
    setStopping(null);
    setNotice(own ? "Saved." : `Saved. ${patientName} has been told.`);
    void list.reload();
    onChanged?.();
  };

  async function turn(s: Schedule, on: boolean) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      await api(`/family/patients/${patientId}/reminders/${s.id}`, { method: "PATCH", body: { is_active: on } });
      saved();
    } catch (err) {
      setStopping(null);
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={`Reminder times of ${patientName}`} className="space-y-3">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">Reminder times</h3>
      <div role="status">{notice && <Alert tone="success" title={notice} />}</div>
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
        <PageLoading label="Loading their reminder times" />
      ) : (
        <>
          <p className="text-sm text-ink-soft">Times are in {patientName}’s time zone ({list.data.timezone}). {own ? "The reminders come to your notifications. There is no alarm on your phone for them yet." : "If they use the Android app, reminders on their phone change when they next open it."}</p>
          {list.data.medicines.length === 0 && <p className="text-sm text-ink-soft">No current medicines.</p>}
          <ul className="space-y-2">
            {list.data.medicines.map((m) => (
              <li key={m.medication_id} className="space-y-2 rounded-lg border border-line p-3 text-sm text-ink">
                <p className="break-words font-medium">
                  {medicationTitle(m)}
                  {m.status === "paused" && <span className="font-normal text-ink-soft"> (paused, so no reminders now)</span>}
                </p>
                {m.schedules.length === 0 && <p className="text-ink-soft">{m.as_needed ? "Taken only when needed." : "No reminder times."}</p>}
                {m.schedules.map((s) => {
                  const here = timesHere(s.times, s.timezone);
                  const about = `${scheduleSummary(s)}, ${m.display_name}`;
                  return (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-2">
                      <div className="min-w-0 tnum">
                        <p>
                          {scheduleSummary(s)}
                          {!s.is_active && <span className="text-ink-soft"> (off)</span>}
                        </p>
                        {here && <p className="text-xs text-ink-soft">{here.map(formatClock).join(", ")} where you are</p>}
                        {s.timezone !== list.data!.timezone && <p className="text-xs text-ink-soft">These times use {s.timezone}.</p>}
                        {s.end_date && <p className="text-xs text-ink-soft">Until {s.end_date}</p>}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" aria-label={`Change ${about}`} onClick={() => setEditing({ medicine: m, schedule: s })}>
                          Change
                        </Button>
                        <Button variant="ghost" disabled={busy} aria-label={`${s.is_active ? "Turn off" : "Turn on"} ${about}`} onClick={() => (s.is_active ? setStopping({ medicine: m, schedule: s }) : void turn(s, true))}>
                          {s.is_active ? "Turn off" : "Turn on"}
                        </Button>
                      </div>
                    </div>
                  );
                })}
                <Button variant="ghost" aria-label={`Add times for ${m.display_name}`} onClick={() => setEditing({ medicine: m, schedule: null })}>
                  <Plus className="h-4 w-4" aria-hidden /> Add times
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}
      {editing && list.data && (
        <ReminderForm patientId={patientId} patientName={patientName} timezone={list.data.timezone} target={editing} onDone={saved} onClose={() => setEditing(null)} />
      )}
      {stopping?.schedule && (
        <ConfirmationDialog
          open
          title={`Turn off this reminder for ${patientName}?`}
          confirmLabel="Turn it off"
          cancelLabel="Go back"
          destructive
          loading={busy}
          onCancel={() => setStopping(null)}
          onConfirm={() => void turn(stopping.schedule!, false)}
        >
          {own ? "You" : patientName} will no longer be reminded of {medicationTitle(stopping.medicine)} at these times: {scheduleSummary(stopping.schedule)}. This does not stop the medicine.
        </ConfirmationDialog>
      )}
    </section>
  );
}

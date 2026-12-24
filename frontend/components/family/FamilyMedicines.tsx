"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { ConfirmationDialog, Dialog } from "@/components/ui/Dialog";
import { Alert, Button, PageLoading, SelectField, TextField } from "@/components/ui/primitives";
import { api, errorMessage, fieldErrors } from "@/lib/api-client";
import type { FamilyMedicine } from "@/lib/family";
import { useAsync } from "@/lib/hooks";

const STATUS = [
  { value: "active", label: "Taking it" },
  { value: "paused", label: "Paused" },
  { value: "stopped", label: "Stopped" },
];
type Draft = Record<"display_name" | "strength_text" | "dose_text" | "instructions" | "status", string>;
const draftOf = (m: FamilyMedicine | null): Draft => ({
  display_name: m?.display_name ?? "",
  strength_text: m?.strength_text ?? "",
  dose_text: m?.dose_text ?? "",
  instructions: m?.instructions ?? "",
  status: m?.status ?? "active",
});

function MedicineForm({ patientId, patientName, tells, medicine, onDone, onClose }: { patientId: string; patientName: string; tells: boolean; medicine: FamilyMedicine | null; onDone: (text: string) => void; onClose: () => void }) {
  const [start] = useState(() => draftOf(medicine));
  const [draft, setDraft] = useState(start);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const set = (key: keyof Draft) => (e: { target: { value: string } }) => setDraft((d) => ({ ...d, [key]: e.target.value }));
  const turnsOff = draft.status !== "active" && start.status === "active";

  async function save() {
    // Only what was changed, so a change the patient made meanwhile is not undone.
    const changed = Object.fromEntries((Object.keys(draft) as (keyof Draft)[]).filter((k) => draft[k] !== start[k] && (medicine || k !== "status")).map((k) => [k, draft[k].trim() || null]));
    if (medicine && Object.keys(changed).length === 0) return onClose();
    setBusy(true);
    setErrors({});
    setFailure(null);
    try {
      const base = `/family/patients/${patientId}/medications`;
      await api(medicine ? `${base}/${medicine.id}` : base, { method: medicine ? "PATCH" : "POST", body: changed });
      onDone(tells ? `Saved. ${patientName} has been told.` : "Saved.");
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
      setAsking(false);
    }
  }

  if (asking) {
    return (
      <ConfirmationDialog
        open
        title={`${draft.status === "paused" ? "Pause" : "Stop"} ${start.display_name} for ${patientName}?`}
        confirmLabel={draft.status === "paused" ? "Pause it" : "Stop it"}
        cancelLabel="Go back"
        destructive
        loading={busy}
        onCancel={() => setAsking(false)}
        onConfirm={() => void save()}
      >
        Their reminders for it end too. Do this only if their doctor said so.
      </ConfirmationDialog>
    );
  }
  return (
    <Dialog open onClose={onClose} title={medicine ? `Change ${medicine.display_name} for ${patientName}` : `Add a medicine for ${patientName}`}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (turnsOff) setAsking(true);
          else void save();
        }}
      >
        <TextField label="Medicine name" value={draft.display_name} onChange={set("display_name")} required maxLength={120} error={errors.display_name} />
        <TextField label="Strength" optional value={draft.strength_text} onChange={set("strength_text")} maxLength={64} error={errors.strength_text} />
        <TextField label="Dose" optional value={draft.dose_text} onChange={set("dose_text")} maxLength={120} hint="As written on the label or prescription." error={errors.dose_text} />
        <TextField label="Directions" optional value={draft.instructions} onChange={set("instructions")} maxLength={1000} error={errors.instructions} />
        {medicine && <SelectField label="Status" options={STATUS} value={draft.status} onChange={set("status")} />}
        {!medicine && <p className="text-sm text-ink-soft">Saving this does not set reminder times.</p>}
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

export function FamilyMedicines({ patientId, patientName, tells = true, onChanged }: { patientId: string; patientName: string; /** False for a child: there is nobody to tell. */ tells?: boolean; onChanged: () => void }) {
  const list = useAsync(() => api<FamilyMedicine[]>(`/family/patients/${patientId}/medications`), [patientId]);
  const [editing, setEditing] = useState<FamilyMedicine | "new" | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <section aria-label={`Change ${patientName}’s medicines`} className="space-y-3">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">Change medicines</h3>
      <div role="status">{notice && <Alert tone="success" title={notice} />}</div>
      {list.error ? (
        <Alert tone="danger" title="Not shown">
          {errorMessage(list.error)}
        </Alert>
      ) : !list.data ? (
        <PageLoading label="Loading their medicines" />
      ) : (
        <ul className="space-y-2">
          {list.data.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3 text-sm text-ink">
              <span className="min-w-0 break-words">
                {[m.display_name, m.strength_text].filter(Boolean).join(" ")}
                {m.status !== "active" && <span className="text-ink-soft"> ({STATUS.find((s) => s.value === m.status)?.label})</span>}
              </span>
              <Button variant="secondary" onClick={() => setEditing(m)}>
                Change<span className="sr-only"> {m.display_name}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <Button variant="secondary" onClick={() => setEditing("new")}>
        <Plus className="h-4 w-4" aria-hidden /> Add a medicine
      </Button>
      {editing && (
        <MedicineForm
          patientId={patientId}
          patientName={patientName}
          tells={tells}
          medicine={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={(text) => {
            setEditing(null);
            setNotice(text);
            void list.reload();
            onChanged();
          }}
        />
      )}
    </section>
  );
}

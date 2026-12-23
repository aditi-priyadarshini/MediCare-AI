"use client";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Card, CheckboxField, TextField } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { useAsync } from "@/lib/hooks";

interface Preferences {
  email_doses: boolean;
  email_supplies: boolean;
  email_appointments: boolean;
  quiet_from: string | null;
  quiet_to: string | null;
}

const KINDS = [
  { key: "email_doses", label: "Time to take a medicine" },
  { key: "email_supplies", label: "Medicines running low, used up or expiring" },
  { key: "email_appointments", label: "Appointments and visit notes" },
] as const;

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : "");

/** Which reminder emails to send, and when not to. The list in the app always shows everything. */
export function ReminderEmailCard() {
  const saved = useAsync(() => api<Preferences>("/notifications/preferences"), []);
  const [form, setForm] = useState<Preferences | null>(null);
  const [quiet, setQuiet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  // Only the first answer fills the form: a later one must not undo what was typed.
  const filled = useRef(false);
  useEffect(() => {
    if (!saved.data || filled.current) return;
    filled.current = true;
    setForm(saved.data);
    setQuiet(Boolean(saved.data.quiet_from));
  }, [saved.data]);

  const change = (part: Partial<Preferences>) => {
    setDone(false);
    setForm((f) => f && { ...f, ...part });
  };

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    if (quiet && (!form.quiet_from || !form.quiet_to)) return setFailure("Give the start and the end of the quiet hours.");
    setBusy(true);
    setFailure(null);
    try {
      await api("/notifications/preferences", {
        method: "PUT",
        body: { ...form, quiet_from: quiet ? hhmm(form.quiet_from) : null, quiet_to: quiet ? hhmm(form.quiet_to) : null },
      });
      setDone(true);
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="set-mail" className="space-y-4">
      <div>
        <h2 id="set-mail" className="text-h3 text-navy-900">Reminder emails</h2>
        <p className="mt-1 text-sm text-ink-soft">
          Only sent if you allowed reminder emails under Privacy. The list in the app always shows every reminder.
        </p>
      </div>
      {saved.error != null && <Alert tone="danger" title="Could not load your choices">{errorMessage(saved.error)}</Alert>}
      {form && (
        <form noValidate className="space-y-4" onSubmit={save}>
          <fieldset className="space-y-3">
            <legend className="mb-2 text-sm font-medium text-ink">Email me about</legend>
            {KINDS.map((k) => (
              <CheckboxField key={k.key} label={k.label} checked={form[k.key]} onChange={(e) => change({ [k.key]: e.target.checked })} />
            ))}
          </fieldset>
          <CheckboxField
            label="Quiet hours"
            description="Emails wait until the quiet hours are over. Reminders to take a medicine are still sent at the time you set."
            checked={quiet}
            onChange={(e) => {
              setQuiet(e.target.checked);
              change(e.target.checked && !form.quiet_from ? { quiet_from: "22:00", quiet_to: "07:00" } : {});
            }}
          />
          {quiet && (
            <div className="grid gap-3 sm:grid-cols-2">
              <TextField label="Quiet from" type="time" value={hhmm(form.quiet_from)} onChange={(e) => change({ quiet_from: e.target.value })} />
              <TextField label="Quiet until" type="time" value={hhmm(form.quiet_to)} onChange={(e) => change({ quiet_to: e.target.value })} />
            </div>
          )}
          {failure && <Alert tone="danger" title="Not saved">{failure}</Alert>}
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" loading={busy}>Save</Button>
            <p role="status" className="text-sm font-medium text-success-700">{done ? "Saved." : ""}</p>
          </div>
        </form>
      )}
    </Card>
  );
}

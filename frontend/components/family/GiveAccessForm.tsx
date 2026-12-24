"use client";

import { useState } from "react";
import { Alert, Button, CheckboxField, SelectField, TextField } from "@/components/ui/primitives";
import { api, errorMessage, fieldErrors } from "@/lib/api-client";
import { DURATIONS, NEEDS_MEDICINES, PERMISSIONS, type GrantGiven, type Grants, type Permission } from "@/lib/family";

/** Nothing is ticked beforehand: what somebody may see is always the patient's own choice. */
export function GiveAccessForm({ consent, onDone, onCancel }: { consent: Grants["consent"]; onDone: (g: GrantGiven) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [picked, setPicked] = useState<Permission[]>([]);
  const [days, setDays] = useState("90");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);

  function toggle(id: Permission, on: boolean) {
    // Changing medicines or reminder times includes seeing the medicines, so these move together.
    const also: Permission[] = on && NEEDS_MEDICINES.includes(id) ? ["view_medications"] : !on && id === "view_medications" ? NEEDS_MEDICINES : [];
    const moved = [id, ...also];
    setPicked((cur) => [...cur.filter((p) => !moved.includes(p)), ...(on ? moved : [])]);
    setAgreed(false); // the yes was for the earlier choice
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErrors({});
    setFailure(null);
    if (picked.length === 0) return setFailure("Choose at least one thing they may do.");
    if (!agreed) return setFailure("Tick the box to agree first.");
    setBusy(true);
    try {
      const grant = await api<GrantGiven>("/family/grants", {
        method: "POST",
        body: {
          caregiver_name: name,
          caregiver_email: email,
          permissions: picked,
          expires_in_days: days ? Number(days) : null,
          text_hash: consent.hash,
        },
      });
      onDone(grant);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} aria-label="Give someone access" className="space-y-4 rounded-lg border border-line p-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Their name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="off" error={errors.caregiver_name} />
        <TextField
          label="Their email address"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          autoComplete="off"
          hint="They need an account with this address."
          error={errors.caregiver_email}
        />
      </div>
      <fieldset className="space-y-3">
        <legend className="mb-2 text-sm font-medium text-ink">What they may do</legend>
        {PERMISSIONS.map((p) => (
          <CheckboxField key={p.id} label={p.label} description={p.hint} checked={picked.includes(p.id)} onChange={(e) => toggle(p.id, e.target.checked)} />
        ))}
      </fieldset>
      <SelectField label="For how long" options={DURATIONS} value={days} onChange={(e) => setDays(e.target.value)} />
      <div lang={consent.language}>
        <CheckboxField label={consent.label} description={consent.description} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
      </div>
      {failure && (
        <Alert tone="danger" title="Not sent">
          {failure}
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          Give access
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

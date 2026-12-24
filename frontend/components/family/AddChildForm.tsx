"use client";

import { useState } from "react";
import { Alert, Button, CheckboxField, SelectField, TextField } from "@/components/ui/primitives";
import { api, errorMessage, fieldErrors } from "@/lib/api-client";
import { RELATIONSHIPS, type GrantReceived, type Grants } from "@/lib/family";
import { todayISO } from "@/lib/records";

export function AddChildForm({ consent, onDone, onCancel }: { consent: NonNullable<Grants["guardian_consent"]>; onDone: (g: GrantReceived) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [born, setBorn] = useState("");
  const [relationship, setRelationship] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setFailure(null);
    const found: Record<string, string> = {};
    if (!name.trim()) found.display_name = "Enter the child’s name.";
    if (!born) found.date_of_birth = "Enter the date of birth.";
    if (!relationship) found.relationship = "Choose one.";
    setErrors(found);
    if (Object.keys(found).length) return;
    if (!agreed) return setFailure("Tick the box to confirm first.");
    setBusy(true);
    try {
      onDone(await api<GrantReceived>("/family/dependents", { method: "POST", body: { display_name: name, date_of_birth: born, relationship, text_hash: consent.hash } }));
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void submit(e)} noValidate aria-label="Add a child" className="space-y-4 rounded-lg border border-line p-4">
      <TextField label="Child’s name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" error={errors.display_name} />
      <TextField label="Date of birth" type="date" max={todayISO()} value={born} onChange={(e) => setBorn(e.target.value)} hint="Check it carefully. It cannot be changed later." error={errors.date_of_birth} />
      <SelectField label="You are their" options={[{ value: "", label: "Choose" }, ...RELATIONSHIPS]} value={relationship} onChange={(e) => setRelationship(e.target.value)} error={errors.relationship} />
      <div lang={consent.language}>
        <CheckboxField label={consent.label} description={consent.description} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
      </div>
      {failure && (
        <Alert tone="danger" title="Not added">
          {failure}
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          Add child
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

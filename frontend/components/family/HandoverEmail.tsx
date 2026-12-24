"use client";

import { useState } from "react";
import { Alert, Button, TextField } from "@/components/ui/primitives";
import { api, errorMessage, fieldErrors } from "@/lib/api-client";
import type { GrantReceived } from "@/lib/family";
import { isEmail } from "@/lib/validation";

/** Where the child gets the code for taking over. The server fixes it once they are of age. */
export function HandoverEmail({ child, grown, onSaved }: { child: GrantReceived; grown: boolean; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState(child.handover_email ?? "");
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setFailure(null);
    if (!isEmail(email)) return setError("Enter a valid email address.");
    setError(undefined);
    setBusy(true);
    try {
      await api(`/family/dependents/${child.patient_id}/handover-email`, { method: "PUT", body: { email: email.trim() } });
      setEditing(false);
      onSaved();
    } catch (err) {
      setError(fieldErrors(err).email);
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (!editing) {
    return (
      <div className="text-sm text-ink-soft">
        <p className="break-words">
          {child.handover_email ? `They can take over the profile with ${child.handover_email}.` : "To take over the profile as an adult, they need an email address of their own."}
        </p>
        {!(grown && child.handover_email) && (
          <Button variant="ghost" onClick={() => setEditing(true)}>
            {child.handover_email ? "Change address" : "Add their address"}
            <span className="sr-only"> of {child.patient_name}</span>
          </Button>
        )}
      </div>
    );
  }
  return (
    <form onSubmit={(e) => void save(e)} noValidate aria-label={`Email of ${child.patient_name}`} className="space-y-3">
      <TextField
        label={`Email of ${child.patient_name}`}
        type="email"
        inputMode="email"
        autoComplete="off"
        autoCapitalize="none"
        spellCheck={false}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        hint={grown ? "Their own, not yours. It cannot be changed afterwards." : "Their own, not yours. It cannot be changed once they are of age."}
        error={error}
      />
      {failure && (
        <Alert tone="danger" title="Not saved">
          {failure}
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy}>
          Save address
        </Button>
        <Button variant="ghost" onClick={() => setEditing(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

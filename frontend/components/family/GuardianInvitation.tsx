"use client";

import { useState } from "react";
import { Alert, Button, CheckboxField, SelectField } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { RELATIONSHIPS, type GrantReceived, type Grants } from "@/lib/family";

/** Asked to look after a child together with somebody. Everyone makes the declaration themselves. */
export function GuardianInvitation({ invitation, consent, onDone }: { invitation: GrantReceived; consent: Grants["guardian_consent"]; onDone: (notice: string) => void }) {
  const name = invitation.patient_name;
  const [relationship, setRelationship] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [failure, setFailure] = useState<string | null>(null);

  async function run(call: () => Promise<unknown>, notice: string) {
    setBusy(true);
    setFailure(null);
    try {
      await call();
      onDone(notice);
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }
  function accept() {
    setFailure(null);
    setError(relationship ? undefined : "Choose one.");
    if (!relationship || !consent) return;
    if (!agreed) return setFailure("Tick the box to confirm first.");
    void run(() => api(`/family/grants/${invitation.id}/accept`, { method: "POST", body: { relationship, text_hash: consent.hash } }), `You now look after the profile of ${name}.`);
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-ink">
        <strong>{invitation.invited_by ?? "Somebody"}</strong> asks you to look after the profile of <strong>{name}</strong> together. Accept only if you know them.
      </p>
      {consent && (
        <>
          <SelectField label={`You are for ${name}`} options={[{ value: "", label: "Choose" }, ...RELATIONSHIPS]} value={relationship} onChange={(e) => setRelationship(e.target.value)} error={error} />
          <div lang={consent.language}>
            <CheckboxField label={consent.label} description={consent.description} checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          </div>
        </>
      )}
      {failure && (
        <Alert tone="danger" title="Not saved">
          {failure}
        </Alert>
      )}
      <div className="flex flex-wrap gap-2">
        {consent && (
          <Button loading={busy} onClick={accept}>
            Accept<span className="sr-only"> for {name}</span>
          </Button>
        )}
        <Button variant="secondary" disabled={busy} onClick={() => void run(() => api(`/family/grants/${invitation.id}`, { method: "DELETE" }), "You said no.")}>
          No, thank you
        </Button>
      </div>
    </div>
  );
}

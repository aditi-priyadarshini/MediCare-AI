"use client";

import { Phone } from "lucide-react";
import { useState } from "react";
import { EmergencySummaryView } from "@/components/emergency/EmergencySummaryView";
import { Alert, Button, buttonClass } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { CALL_HREF, EMERGENCY_NUMBER, type EmergencySummary } from "@/lib/emergency";

/** Asked for with a tap, because the patient sees each time it was opened. */
export function FamilyEmergency({ patientId, patientName, tells = true }: { patientId: string; patientName: string; tells?: boolean }) {
  const [summary, setSummary] = useState<EmergencySummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  async function show() {
    setBusy(true);
    setFailure(null);
    try {
      setSummary(await api<EmergencySummary>(`/family/patients/${patientId}/emergency`));
    } catch (err) {
      setSummary(null); // access may have ended meanwhile
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label={`Emergency summary of ${patientName}`} className="space-y-3">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">Emergency</h3>
      <p className="text-sm text-ink">In an emergency, call {EMERGENCY_NUMBER} first. {tells ? `The summary shows what ${patientName} chose for a responder. They can see when you open it.` : `The summary is what you can show a responder about ${patientName}.`}</p>
      <div className="flex flex-wrap gap-2">
        <a href={CALL_HREF} className={buttonClass({ variant: "danger" })}>
          <Phone className="h-4 w-4" aria-hidden /> Call {EMERGENCY_NUMBER}
        </a>
        <Button variant="secondary" loading={busy} onClick={() => void show()}>
          Show summary
        </Button>
      </div>
      {failure && (
        <Alert tone="danger" title="Not shown">
          {failure}
        </Alert>
      )}
      {summary && <EmergencySummaryView summary={summary} />}
    </section>
  );
}

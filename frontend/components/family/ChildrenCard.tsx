"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { AddChildForm } from "@/components/family/AddChildForm";
import { GuardianInvitation } from "@/components/family/GuardianInvitation";
import { Guardians } from "@/components/family/Guardians";
import { HandoverEmail } from "@/components/family/HandoverEmail";
import { PatientView } from "@/components/family/PatientView";
import { ConfirmationDialog } from "@/components/ui/Dialog";
import { Alert, Button, Card } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import type { GrantReceived, Grants } from "@/lib/family";
import { formatDate } from "@/lib/records";

/** Children without a login. Adding one needs the declaration; at 18 the server cuts the access down. */
export function ChildrenCard({ items, consent, onChanged }: { items: GrantReceived[]; consent: Grants["guardian_consent"]; onChanged: () => Promise<unknown> }) {
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [closing, setClosing] = useState<GrantReceived | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  async function close(child: GrantReceived) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      await api(`/family/dependents/${child.patient_id}`, { method: "DELETE" });
      setNotice(`The profile of ${child.patient_name} is closed.`);
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setClosing(null);
      setBusy(false);
      await onChanged();
    }
  }

  return (
    <Card aria-labelledby="family-children-h" className="space-y-4">
      <div>
        <h2 id="family-children-h" className="text-lg font-semibold text-ink">
          Children you look after
        </h2>
        <p className="text-sm text-ink-soft">A child’s profile has no login of its own. For an adult, ask them to give you access from their own account.</p>
      </div>
      <div role="status">{notice && <Alert tone="success" title={notice} />}</div>
      {failure && (
        <Alert tone="danger" title="Not changed">
          {failure}
        </Alert>
      )}
      {items.length > 0 && (
        <ul className="space-y-4">
          {items.map((g) => {
            if (g.status === "waiting") {
              return (
                <li key={g.id} className="rounded-lg border border-line p-4">
                  <GuardianInvitation
                    invitation={g}
                    consent={consent}
                    onDone={(said) => {
                      setFailure(null);
                      setNotice(said);
                      void onChanged();
                    }}
                  />
                </li>
              );
            }
            const full = g.permissions.includes("manage_medications");
            return (
              <li key={g.id} className="space-y-3 rounded-lg border border-line p-4">
                <div>
                  <p className="break-words font-medium text-ink">{g.patient_name}</p>
                  {g.adult_on && (
                    <p className="text-sm text-ink-soft">
                      {full
                        ? `You manage this profile until ${formatDate(g.adult_on)}. From then on you see only the profile and the emergency summary.`
                        : `They came of age on ${formatDate(g.adult_on)}. You see only the profile and the emergency summary.`}
                    </p>
                  )}
                </div>
                <HandoverEmail
                  child={g}
                  grown={!full}
                  onSaved={() => {
                    setNotice("Address saved.");
                    void onChanged();
                  }}
                />
                <div className="flex flex-wrap gap-2">
                  <Button aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                    {open === g.id ? "Close" : "Open"}
                    <span className="sr-only"> {g.patient_name}</span>
                  </Button>
                  {full && (
                    <Button variant="ghost" onClick={() => setClosing(g)}>
                      Remove profile<span className="sr-only"> of {g.patient_name}</span>
                    </Button>
                  )}
                </div>
                {open === g.id && g.patient_id && full && consent && (
                  <Guardians
                    patientId={g.patient_id}
                    childName={g.patient_name}
                    onLeft={() => {
                      setNotice(`You no longer look after ${g.patient_name}.`);
                      void onChanged();
                    }}
                  />
                )}
                {open === g.id && g.patient_id && <PatientView patientId={g.patient_id} />}
              </li>
            );
          })}
        </ul>
      )}
      {consent &&
        (adding ? (
          <AddChildForm
            consent={consent}
            onCancel={() => setAdding(false)}
            onDone={(g) => {
              setAdding(false);
              setFailure(null);
              setNotice(`${g.patient_name} was added.`);
              void onChanged();
            }}
          />
        ) : (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" aria-hidden /> Add a child
          </Button>
        ))}
      <ConfirmationDialog
        open={closing !== null}
        title={`Remove the profile of ${closing?.patient_name ?? ""}?`}
        confirmLabel="Remove it"
        cancelLabel="Keep it"
        destructive
        loading={busy}
        onCancel={() => setClosing(null)}
        onConfirm={() => closing && void close(closing)}
      >
        Do this only if it was added by mistake. You will no longer see it and cannot bring it back yourself. The entries are hidden, not erased.
      </ConfirmationDialog>
    </Card>
  );
}

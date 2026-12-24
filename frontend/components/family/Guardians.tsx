"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { ConfirmationDialog } from "@/components/ui/Dialog";
import { Alert, Button, PageLoading, TextField } from "@/components/ui/primitives";
import { api, errorMessage, fieldErrors } from "@/lib/api-client";
import type { Guardian } from "@/lib/family";
import { useAsync } from "@/lib/hooks";
import { isEmail } from "@/lib/validation";

/** Who looks after this child. The server says which of them the person may end. */
export function Guardians({ patientId, childName, onLeft }: { patientId: string; childName: string; onLeft: () => void }) {
  const url = `/family/dependents/${patientId}/guardians`;
  const list = useAsync(() => api<Guardian[]>(url), [url]);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [ending, setEnding] = useState<Guardian | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function invite(e: React.FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!name.trim()) found.name = "Enter their name.";
    if (!isEmail(email)) found.email = "Enter a valid email address.";
    setErrors(found);
    setFailure(null);
    setNotice(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      await api(url, { method: "POST", body: { name, email: email.trim() } });
      setNotice(`${name.trim()} was asked. They see nothing until they accept.`);
      setAdding(false);
      setName("");
      setEmail("");
      await list.reload();
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function end(g: Guardian) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      await api(`/family/grants/${g.id}`, { method: "DELETE" });
      if (g.you) return onLeft();
      setNotice(`${g.name} no longer looks after ${childName}.`);
      await list.reload();
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setEnding(null);
      setBusy(false);
    }
  }

  return (
    <section aria-label={`Who looks after ${childName}`} className="space-y-3">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">Who looks after {childName}</h3>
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
        <PageLoading label="Loading who looks after them" />
      ) : (
        <ul className="space-y-2">
          {list.data.map((g) => (
            <li key={g.id} className="space-y-2 rounded-lg border border-line p-3 text-sm text-ink">
              <p className="break-words font-medium">
                {g.you ? "You" : g.name}
                {g.status === "waiting" && <span className="font-normal text-ink-soft"> (asked, not accepted yet)</span>}
              </p>
              {!g.you && <p className="break-all text-ink-soft">{g.email}</p>}
              {g.can_end && (
                <Button variant="ghost" onClick={() => setEnding(g)}>
                  {g.you ? "Stop looking after them" : g.status === "waiting" ? "Withdraw" : "End access"}
                  {!g.you && <span className="sr-only"> for {g.name}</span>}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {adding ? (
        <form onSubmit={(e) => void invite(e)} noValidate aria-label={`Ask somebody to look after ${childName}`} className="space-y-3 rounded-lg border border-line p-3">
          <p className="text-sm text-ink-soft">They can see and change the same as you. Each of you is told when the other changes medicines or reminder times.</p>
          <TextField label="Their name" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} autoComplete="off" error={errors.name} />
          <TextField label="Their email address" type="email" inputMode="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} />
          <div className="flex flex-wrap gap-2">
            <Button type="submit" loading={busy}>
              Ask them
            </Button>
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button variant="ghost" onClick={() => setAdding(true)}>
          <UserPlus className="h-4 w-4" aria-hidden /> Add a guardian
        </Button>
      )}
      <ConfirmationDialog
        open={ending !== null}
        title={ending?.you ? `Stop looking after ${childName}?` : `End access for ${ending?.name ?? ""}?`}
        confirmLabel={ending?.you ? "Stop" : "End access"}
        cancelLabel="Go back"
        destructive
        loading={busy}
        onCancel={() => setEnding(null)}
        onConfirm={() => ending && void end(ending)}
      >
        {ending?.you ? "You will no longer see the profile or get its reminders. Another guardian has to invite you again." : `They can no longer open the profile of ${childName}. What they have already seen cannot be taken back.`}
      </ConfirmationDialog>
    </section>
  );
}

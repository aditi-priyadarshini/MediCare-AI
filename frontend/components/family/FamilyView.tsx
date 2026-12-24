"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { ChildrenCard } from "@/components/family/ChildrenCard";
import { GiveAccessForm } from "@/components/family/GiveAccessForm";
import { PatientView } from "@/components/family/PatientView";
import { ConfirmationDialog } from "@/components/ui/Dialog";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Alert, Button, Card, PageLoading } from "@/components/ui/primitives";
import { StatusBadge, type StatusTone } from "@/components/ui/StatusBadge";
import { api, errorMessage } from "@/lib/api-client";
import { permissionLabel, permissionList, until, type FamilyAccess, type Grants, type GrantStatus } from "@/lib/family";
import { useAsync } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import type { Page } from "@/lib/types";

const BADGE: Record<GrantStatus, { tone: StatusTone; label: string }> = {
  waiting: { tone: "caution", label: "Waiting for them" },
  active: { tone: "success", label: "Has access" },
  expired: { tone: "neutral", label: "Ran out" },
  ended: { tone: "neutral", label: "Ended" },
};
const LOG_PAGE = 20;

function AccessLog({ version }: { version: number }) {
  const [offset, setOffset] = useState(0);
  const log = useAsync(() => api<Page<FamilyAccess>>(`/family/access-logs?limit=${LOG_PAGE}&offset=${offset}`), [offset, version]);
  return (
    <Card aria-labelledby="family-log-h" className="space-y-3">
      <h2 id="family-log-h" className="text-lg font-semibold text-ink">
        What they did
      </h2>
      {log.error ? (
        <p className="text-sm text-danger-700">Could not load this list. Try again later.</p>
      ) : !log.data ? (
        <p className="text-sm text-ink-soft">Loading…</p>
      ) : log.data.total === 0 ? (
        <p className="text-sm text-ink-soft">Nobody has looked at your information here.</p>
      ) : (
        <>
          <ul className="space-y-2 text-sm text-ink">
            {log.data.items.map((r) => (
              <li key={r.id}>
                <time dateTime={r.created_at} className="block text-ink-soft sm:inline sm:pr-3">
                  {new Date(r.created_at).toLocaleString()}
                </time>
                {r.action === "changed"
                  ? `${r.caregiver_name} changed${r.resource_type === "manage_reminders" ? " the reminder times" : ""}: ${r.medicine ?? "a medicine"}`
                  : `${r.caregiver_name} ${r.action === "viewed" ? "looked at" : "was stopped from opening"}: ${permissionLabel(r.resource_type)}`}
              </li>
            ))}
          </ul>
          <Pagination total={log.data.total} limit={LOG_PAGE} offset={offset} onChange={setOffset} busy={log.loading} />
        </>
      )}
    </Card>
  );
}

export function FamilyView() {
  const { language } = useT();
  const grants = useAsync(() => api<Grants>(`/family/grants?language=${language}`), [language]);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [ending, setEnding] = useState<{ id: string; title: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      await work();
      setNotice(done);
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setEnding(null);
      setBusy(false);
      await grants.reload();
      setVersion((v) => v + 1);
    }
  }
  const end = (id: string) => run(() => api(`/family/grants/${id}`, { method: "DELETE" }), "Access has ended.");

  const header = <PageHeader className="mb-0" title="Family" description="Let someone you trust see chosen parts of your health information, or see theirs." />;
  if (!grants.data) {
    return (
      <div className="space-y-6">
        {header}
        {grants.error ? <ErrorState title="Could not load this page" onRetry={() => void grants.reload()} /> : <PageLoading label="Loading who has access" />}
      </div>
    );
  }
  const { given, consent, guardian_consent } = grants.data;
  const children = grants.data.received.filter((g) => g.dependent);
  const received = grants.data.received.filter((g) => !g.dependent);

  return (
    <div className="space-y-6">
      {header}
      <div role="status">{notice && <Alert tone="success" title={notice} />}</div>
      {failure && (
        <Alert tone="danger" title="Not changed">
          {failure}
        </Alert>
      )}

      {received.length > 0 && (
        <Card aria-labelledby="family-received-h" className="space-y-4">
          <h2 id="family-received-h" className="text-lg font-semibold text-ink">
            People who trust you
          </h2>
          <ul className="space-y-4">
            {received.map((g) => (
              <li key={g.id} className="space-y-3 rounded-lg border border-line p-4">
                <div>
                  <p className="font-medium text-ink">{g.patient_name}</p>
                  <p className="text-sm text-ink-soft">
                    {permissionList(g.permissions)}. {until(g.expires_at)}.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {g.status === "waiting" ? (
                    <>
                      <Button disabled={busy} onClick={() => void run(() => api(`/family/grants/${g.id}/accept`, { method: "POST" }), `You can now see ${g.patient_name}’s information.`)}>
                        Accept
                      </Button>
                      <Button variant="secondary" disabled={busy} onClick={() => void end(g.id)}>
                        No, thank you
                      </Button>
                    </>
                  ) : (
                    <>
                      <Button aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)}>
                        {open === g.id ? "Close" : "Open"}
                        <span className="sr-only"> {g.patient_name}</span>
                      </Button>
                      <Button
                        variant="secondary"
                        onClick={() => setEnding({ id: g.id, title: `Stop seeing ${g.patient_name}’s information?`, text: "To see it again, they have to give you access again." })}
                      >
                        Leave
                      </Button>
                    </>
                  )}
                </div>
                {open === g.id && g.patient_id && <PatientView patientId={g.patient_id} />}
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(children.length > 0 || guardian_consent) && <ChildrenCard items={children} consent={guardian_consent} onChanged={grants.reload} />}

      <Card aria-labelledby="family-given-h" className="space-y-4">
        <h2 id="family-given-h" className="text-lg font-semibold text-ink">
          Who can see your information
        </h2>
        {given.length === 0 && !adding && <p className="text-sm text-ink-soft">Nobody. Being family gives nobody access: you decide, person by person.</p>}
        {given.length > 0 && (
          <ul className="grid gap-4 lg:grid-cols-2">
            {given.map((g) => (
              <li key={g.id} className="space-y-2 self-start rounded-lg border border-line p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 break-words font-medium text-ink">
                    {g.caregiver_name} <span className="block break-all font-normal text-ink-soft">{g.caregiver_email}</span>
                  </p>
                  <StatusBadge tone={BADGE[g.status].tone}>{BADGE[g.status].label}</StatusBadge>
                </div>
                <p className="text-sm text-ink-soft">
                  {permissionList(g.permissions)}.{g.status === "active" || g.status === "waiting" ? ` ${until(g.expires_at)}.` : ""}
                </p>
                {(g.status === "active" || g.status === "waiting") && (
                  <Button
                    variant="secondary"
                    onClick={() => setEnding({ id: g.id, title: `End access for ${g.caregiver_name}?`, text: "They can no longer open your information. What they have already seen cannot be taken back." })}
                  >
                    End access<span className="sr-only"> for {g.caregiver_name}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {adding ? (
          <GiveAccessForm
            consent={consent}
            onCancel={() => setAdding(false)}
            onDone={(g) => {
              setAdding(false);
              setFailure(null);
              setNotice(`Request sent. ${g.caregiver_name} sees nothing until they accept.`);
              void grants.reload();
            }}
          />
        ) : (
          <Button onClick={() => setAdding(true)}>
            <UserPlus className="h-4 w-4" aria-hidden /> Give someone access
          </Button>
        )}
      </Card>

      <AccessLog version={version} />

      <ConfirmationDialog
        open={ending !== null}
        title={ending?.title ?? ""}
        confirmLabel="End access"
        cancelLabel="Keep"
        destructive
        loading={busy}
        onCancel={() => setEnding(null)}
        onConfirm={() => ending && void end(ending.id)}
      >
        {ending?.text}
      </ConfirmationDialog>
    </div>
  );
}

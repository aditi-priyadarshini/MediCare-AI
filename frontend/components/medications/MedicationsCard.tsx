"use client";

import { Pill, Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { MedicationDetails } from "@/components/medications/MedicationDetails";
import { MedicationCard, MedicationsTable, type MedRowData } from "@/components/medications/MedicationCard";
import { ConfirmationDialog } from "@/components/ui/Dialog";
import { Drawer } from "@/components/ui/Drawer";
import { ErrorState } from "@/components/ui/ErrorState";
import { useToast } from "@/components/ui/Toast";
import { Alert, Button, Card, EmptyState, Skeleton, VerificationBadge } from "@/components/ui/primitives";
import { SegmentedPill, segmentedItem, segmentedRow } from "@/components/ui/Segmented";
import { cn } from "@/lib/cn";
import { api, errorMessage } from "@/lib/api-client";
import { TABLE_QUERY, useMediaQuery, type AsyncState } from "@/lib/hooks";
import { alertsFor, medicationTitle, medsForTab, nextPendingDose, type MedTab } from "@/lib/medications";
import { useT } from "@/lib/i18n";
import { useOpenParam } from "@/lib/open-param";
import { useProfile } from "@/lib/profile-context";
import type { Dose, MedAlert, Medication, Page } from "@/lib/types";

const TABS: MedTab[] = ["active", "paused", "completed"];

/** Tabs with counts. A plain button group (not role=tab) because the panel below is one shared list. */
function TabBar({ tab, counts, onChange }: { tab: MedTab; counts: Record<MedTab, number>; onChange: (t: MedTab) => void }) {
  const { t } = useT();
  return (
    <div role="group" aria-label={t("med.tab.group")} className={cn("mb-4", segmentedRow)}>
      {TABS.map((id) => (
        <button
          key={id}
          type="button"
          aria-pressed={tab === id}
          onClick={() => onChange(id)}
          className={segmentedItem(tab === id)}
        >
          {tab === id && <SegmentedPill group="medicines" />}
          <span className="relative">{t(`med.tab.${id}`)} <span className="tnum font-medium text-ink-soft">({counts[id]})</span></span>
        </button>
      ))}
    </div>
  );
}

/** Status changes for one medicine. Stopping asks first: it moves the medicine to Completed. */
function MedicationDrawerBody({ med, onChange, onClose }: { med: Medication; onChange: () => void; onClose: () => void }) {
  const { show } = useToast();
  const { t } = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmStop, setConfirmStop] = useState(false);

  async function setStatus(status: Medication["status"], done: string) {
    setBusy(true);
    setError(null);
    try {
      await api<Medication>(`/medications/${med.id}`, { method: "PATCH", body: { status } });
      show(done, "success");
      onChange();
      return true;
    } catch (err) {
      setError(errorMessage(err));
      return false;
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <VerificationBadge status={med.verification_status} />
        {med.status !== "entered_in_error" && <span>{t(`med.tab.${med.status === "stopped" ? "completed" : med.status}`)}</span>}
      </div>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-wrap gap-2">
        {med.status === "active" && (
          <Button variant="secondary" disabled={busy} onClick={() => void setStatus("paused", t("med.paused.done"))}>
            {t("med.pause")}
          </Button>
        )}
        {med.status !== "active" && (
          <Button variant="secondary" disabled={busy} onClick={() => void setStatus("active", t("med.resumed.done"))}>
            {t("med.resume")}
          </Button>
        )}
        {med.status !== "stopped" && (
          <Button variant="ghost" disabled={busy} onClick={() => setConfirmStop(true)}>
            {t("med.stop")}
          </Button>
        )}
      </div>
      <div lang="en"><MedicationDetails med={med} onChange={onChange} /></div>
      <ConfirmationDialog
        open={confirmStop}
        destructive
        loading={busy}
        title={t("med.stop.title", { name: medicationTitle(med) })}
        confirmLabel={t("med.stop.confirm")}
        onCancel={() => setConfirmStop(false)}
        onConfirm={() =>
          void setStatus("stopped", t("med.stopped.done")).then((ok) => {
            setConfirmStop(false);
            if (ok) onClose();
          })
        }
      >
        {t("med.stop.body")}
      </ConfirmationDialog>
    </div>
  );
}

export function MedicationsCard({
  meds,
  doses,
  alerts,
  onChange,
  onAdd,
}: {
  meds: AsyncState<Page<Medication>>;
  doses: AsyncState<Page<Dose>>;
  alerts: AsyncState<MedAlert[]>;
  onChange: () => void;
  onAdd: () => void;
}) {
  const { profile } = useProfile();
  const { t } = useT();
  const wide = useMediaQuery(TABLE_QUERY);
  const [tab, setTab] = useState<MedTab>("active");
  const [openId, setOpenId] = useState<string | null>(null);
  useOpenParam(setOpenId);

  const items = useMemo(() => (meds.data?.items ?? []).filter((m) => m.status !== "entered_in_error"), [meds.data]);
  const counts = { active: medsForTab(items, "active").length, paused: medsForTab(items, "paused").length, completed: medsForTab(items, "completed").length };
  const rows: MedRowData[] = medsForTab(items, tab).map((med) => ({
    med,
    next: doses.data ? nextPendingDose(doses.data.items, med.id) : null,
    alerts: alerts.data ? alertsFor(alerts.data, med.id) : [],
  }));
  const open = openId ? (items.find((m) => m.id === openId) ?? null) : null;
  const tz = profile.timezone;

  return (
    <Card aria-labelledby="your-medications">
      <h2 id="your-medications" className="mb-4 text-h3 text-navy-900">
        {t("med.list.title")}
      </h2>
      {meds.error && !meds.data ? (
        <ErrorState title={t("med.list.failed")} onRetry={() => void meds.reload()}>{errorMessage(meds.error)}</ErrorState>
      ) : meds.loading && !meds.data ? (
        <div className="space-y-2" role="status" aria-label={t("med.list.loading")}><Skeleton variant="row" /><Skeleton variant="row" /></div>
      ) : (
        <>
          <TabBar tab={tab} counts={counts} onChange={setTab} />
          {rows.length === 0 ? (
            <EmptyState
              title={t(`med.empty.${tab}`)}
              icon={Pill}
              action={
                tab === "active" ? (
                  <Button onClick={onAdd}>
                    <Plus className="h-4 w-4" aria-hidden /> {t("med.add")}
                  </Button>
                ) : undefined
              }
            >
              {t(`med.empty.${tab}.hint`)}
            </EmptyState>
          ) : wide ? (
            <MedicationsTable rows={rows} timeZone={tz} onOpen={(m) => setOpenId(m.id)} />
          ) : (
            <ul className="space-y-2.5">
              {rows.map((r) => (
                <MedicationCard key={r.med.id} row={r} timeZone={tz} onOpen={(m) => setOpenId(m.id)} />
              ))}
            </ul>
          )}
          {(doses.error || alerts.error) && (
            <p className="mt-3 text-xs text-ink-soft">
              {doses.error ? `${t("med.missing.doses")} ` : ""}
              {alerts.error ? t("med.missing.alerts") : ""}
            </p>
          )}
          <p className="mt-3 text-xs text-ink-soft">
            {t("med.list.note")}
          </p>
        </>
      )}

      <Drawer open={open !== null} onClose={() => setOpenId(null)} title={open ? medicationTitle(open) : t("med.col.medicine")} closeLabel={t("med.close")} className="sm:w-[30rem]">
        {open && <MedicationDrawerBody key={open.id} med={open} onChange={onChange} onClose={() => setOpenId(null)} />}
      </Drawer>
    </Card>
  );
}

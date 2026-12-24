"use client";

import { AlertTriangle, Clock, Pill } from "lucide-react";
import { ItemCard } from "@/components/ui/ItemCard";
import { Button, VerificationBadge } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { useT } from "@/lib/i18n";
import { formatInstant, medicationTitle } from "@/lib/medications";
import type { Dose, MedAlert, Medication } from "@/lib/types";

/** What the list knows about one medicine, already looked up from data the page loaded. */
export interface MedRowData {
  med: Medication;
  /** Earliest dose still waiting in the loaded window; null if none is loaded. */
  next: Dose | null;
  alerts: MedAlert[];
}

const BASIS_CLS = { prescribed: "bg-info-100 text-info-700", self_reported: "bg-mint-100 text-teal-700" } as const;

function BasisBadge({ med }: { med: Medication }) {
  const { t } = useT();
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${BASIS_CLS[med.basis]}`}>{t(`med.basis.${med.basis}`)}</span>;
}

export function NextDose({ next, timeZone, asNeeded }: { next: Dose | null; timeZone: string; asNeeded: boolean }) {
  const { t } = useT();
  if (next && next.scheduled_at) {
    return (
      <span className="tnum">
        {formatInstant(next.scheduled_at, timeZone)}
        {next.overdue && <span className="ml-1 font-medium text-amber-600">{t("med.next.overdue")}</span>}
      </span>
    );
  }
  return <span className="text-ink-soft">{t(asNeeded ? "med.next.asNeeded" : "med.next.none")}</span>;
}

/** Supply status is only what /medications/alerts reports; no alert means none of those conditions apply. */
export function SupplyStatus({ alerts }: { alerts: MedAlert[] }) {
  const { t } = useT();
  if (alerts.length === 0) return <span className="text-ink-soft">{t("med.supply.none")}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {alerts.map((a) => (
        <StatusBadge key={`${a.kind}-${a.supply_id ?? "all"}`} tone={a.kind === "expired" ? "danger" : "caution"} icon={AlertTriangle}>
          {t(`med.alert.${a.kind}`)}
        </StatusBadge>
      ))}
    </span>
  );
}

const details = (m: Medication) => [m.form, m.dose_text].filter(Boolean).join(" · ");

/** One medicine as a card (phones). The whole card opens the details. */
export function MedicationCard({ row, timeZone, onOpen }: { row: MedRowData; timeZone: string; onOpen: (m: Medication) => void }) {
  const { med } = row;
  const { t } = useT();
  return (
    <ItemCard icon={Pill} title={medicationTitle(med)} openLabel={t("med.open", { name: medicationTitle(med) })} onOpen={() => onOpen(med)}>
        {details(med) && <p className="text-sm text-ink-soft">{details(med)}</p>}
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-ink">
          <Clock className="h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
          <span className="sr-only">{t("med.next")}: </span>
          <NextDose next={row.next} timeZone={timeZone} asNeeded={med.as_needed} />
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
          {row.alerts.length > 0 && <SupplyStatus alerts={row.alerts} />}
          <BasisBadge med={med} />
          <VerificationBadge status={med.verification_status} />
        </div>
    </ItemCard>
  );
}

/** Medicines as a table (wider screens). */
export function MedicationsTable({ rows, timeZone, onOpen }: { rows: MedRowData[]; timeZone: string; onOpen: (m: Medication) => void }) {
  const { t } = useT();
  return (
    <div className="relative overflow-x-auto rounded-lg border border-line">
      <table className="w-full min-w-[44rem] text-left text-sm">
        <caption className="sr-only">{t("med.list.title")}</caption>
        <thead className="bg-canvas text-xs uppercase tracking-wide text-ink-soft">
          <tr>
            <th scope="col" className="p-3">{t("med.col.medicine")}</th>
            <th scope="col" className="p-3">{t("med.col.dose")}</th>
            <th scope="col" className="p-3">{t("med.col.source")}</th>
            <th scope="col" className="p-3">{t("med.next")}</th>
            <th scope="col" className="p-3">{t("med.col.supply")}</th>
            <th scope="col" className="p-3"><span className="sr-only">{t("med.col.actions")}</span></th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.med.id} className="border-t border-line align-top">
              <th scope="row" className="p-3 font-medium text-ink">
                <span className="break-words">{medicationTitle(r.med)}</span>
                {r.med.as_needed && <span className="block text-xs font-normal text-ink-soft">{t("med.next.asNeeded")}</span>}
              </th>
              <td className="p-3 text-ink">{details(r.med) || <span className="text-ink-soft">{t("med.notSet")}</span>}</td>
              <td className="p-3">
                <span className="flex flex-wrap items-center gap-1">
                  <BasisBadge med={r.med} />
                  <VerificationBadge status={r.med.verification_status} />
                </span>
              </td>
              <td className="p-3 text-ink"><NextDose next={r.next} timeZone={timeZone} asNeeded={r.med.as_needed} /></td>
              <td className="p-3"><SupplyStatus alerts={r.alerts} /></td>
              <td className="p-3 text-right">
                <Button variant="secondary" aria-label={t("med.open", { name: medicationTitle(r.med) })} onClick={() => onOpen(r.med)}>
                  {t("med.details")}
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

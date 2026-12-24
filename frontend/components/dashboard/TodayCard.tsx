"use client";

import { Check, Clock, SkipForward } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { useState } from "react";
import { DashboardWidget } from "@/components/dashboard/DashboardWidget";
import { Alert, Button, buttonClass, EmptyState } from "@/components/ui/primitives";
import { StatusBadge, type StatusTone } from "@/components/ui/StatusBadge";
import { api, errorMessage } from "@/lib/api-client";
import { todaysDoses } from "@/lib/dashboard";
import type { AsyncState } from "@/lib/hooks";
import { useT, type MessageKey } from "@/lib/i18n";
import { cn } from "@/lib/cn";
import { doseState, doseWhen, formatInstant, type DoseState } from "@/lib/medications";
import { useProfile } from "@/lib/profile-context";
import type { Dose, Page } from "@/lib/types";

/** Marker on the day's rail. It repeats the badge beside it, so it is decorative. */
const DOT: Record<DoseState, string> = {
  overdue: "border-amber-fill bg-amber-fill",
  due: "border-teal-700 bg-surface",
  upcoming: "border-line-strong bg-surface",
  taken: "border-teal-700 bg-teal-700",
  skipped: "border-line-strong bg-line",
};

const STATE: Record<DoseState, { key: MessageKey; tone: StatusTone }> = {
  overdue: { key: "dash.dose.overdue", tone: "caution" },
  due: { key: "dash.dose.due", tone: "info" },
  upcoming: { key: "dash.dose.upcoming", tone: "neutral" },
  taken: { key: "dash.dose.taken", tone: "success" },
  skipped: { key: "dash.dose.skipped", tone: "neutral" },
};

/**
 * Today's doses. "Taken" and "Skip" call the same endpoints as the Medications page and only ever
 * run from the person's own tap; nothing here marks a dose automatically.
 */
export function TodayCard({ doses }: { doses: AsyncState<Page<Dose>> }) {
  const { t } = useT();
  const { profile } = useProfile();
  const tz = profile.timezone;
  const now = new Date();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = doses.data ? todaysDoses(doses.data.items, tz, now) : [];

  // Someone with doses on other days already has a schedule: do not ask them to make one.
  const planned = (doses.data?.items.length ?? 0) > 0;

  async function act(id: string, path: "take" | "skip") {
    setBusyId(id);
    setError(null);
    try {
      await api<Dose>(`/doses/${id}/${path}`, { method: "POST", body: {} });
      await doses.reload();
    } catch (e) {
      setError(errorMessage(e));
      await doses.reload();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <DashboardWidget
      id="today"
      title={t("dash.today.title")}
      icon={Clock}
      loading={doses.loading && !doses.data}
      error={doses.data ? null : doses.error}
      onRetry={() => void doses.reload()}
      action={
        <Link href="/medications" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-teal-700 underline">
          {t("dash.today.all")}
        </Link>
      }
    >
      {error && (
        <Alert tone="danger" className="mb-3">
          {error}
        </Alert>
      )}
      {today.length === 0 ? (
        <EmptyState
          title={t("dash.today.empty")}
          action={!planned && (
            <Link
              href="/medications"
              className={buttonClass({})}
            >
              {t("dash.today.add")}
            </Link>
          )}
        >
          {!planned && t("dash.today.emptyHint")}
        </EmptyState>
      ) : (
        <ol>
          {today.map((d, i) => {
            const state = doseState(d, now);
            const s = STATE[state];
            const busy = busyId === d.id;
            const name = d.medication_name ?? "";
            return (
              <m.li layout="position" key={d.id} className="relative flex flex-wrap items-start justify-between gap-x-3 gap-y-3 pb-5 pl-7 max-sm:flex-nowrap sm:gap-x-4 sm:pb-6 sm:pl-8 last:pb-1">
                {i < today.length - 1 && <span aria-hidden className="absolute bottom-0 left-[7px] top-5 w-0.5 bg-line" />}
                <span aria-hidden className={cn("absolute left-0 top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 text-white", DOT[state])}>
                  {state === "taken" && <Check className="tick-in h-3 w-3" strokeWidth={3} />}
                </span>
                <div className="min-w-0 flex-1 sm:basis-48">
                  <p className="text-sm font-medium text-ink-soft tnum">{formatInstant(doseWhen(d), tz)}</p>
                  <p className="mt-0.5 text-base font-semibold text-ink">
                    <span className="break-words">{name}</span>
                    {d.dose_text && <span className="ml-1.5 font-normal text-ink-soft">{d.dose_text}</span>}
                  </p>
                  <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
                    <StatusBadge tone={s.tone}>{t(s.key)}</StatusBadge>
                    {d.status === "taken" && d.taken_at && <span className="tnum">{t("dash.today.at", { time: formatInstant(d.taken_at, tz) })}</span>}
                  </p>
                </div>
                {d.status === "pending" && (
                  <div className="flex shrink-0 gap-2">
                    <Button variant={state === "upcoming" ? "secondary" : "primary"} loading={busy} onClick={() => void act(d.id, "take")} aria-label={t("dash.today.takeAria", { name })}>
                      <Check className="h-4 w-4" aria-hidden /> {t("dash.today.take")}
                    </Button>
                    <Button variant="secondary" disabled={busy} onClick={() => void act(d.id, "skip")} aria-label={t("dash.today.skipAria", { name })}>
                      <SkipForward className="h-4 w-4" aria-hidden /> <span className="max-sm:sr-only">{t("dash.today.skip")}</span>
                    </Button>
                  </div>
                )}
              </m.li>
            );
          })}
        </ol>
      )}
    </DashboardWidget>
  );
}

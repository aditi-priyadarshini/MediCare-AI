"use client";

import { AlertTriangle, Check, CheckCircle2, ChevronDown, Circle, Clock, Plus, RotateCcw, SkipForward, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { ErrorState } from "@/components/ui/ErrorState";
import { StatusBadge, type StatusTone } from "@/components/ui/StatusBadge";
import { Alert, Button, Card, EmptyState, SelectField, Skeleton } from "@/components/ui/primitives";
import { ReadAloudButton } from "@/components/voice/ReadAloudButton";
import { api, errorMessage } from "@/lib/api-client";
import type { AsyncState } from "@/lib/hooks";
import { useT, type MessageKey } from "@/lib/i18n";
import { dayKey, dayLabel, doseState, doseWhen, formatInstant, groupDosesByDay, type DoseState } from "@/lib/medications";
import { cn } from "@/lib/cn";
import { useProfile } from "@/lib/profile-context";
import { SPEECH_LOCALE } from "@/lib/speech";
import type { Dose, Medication, Page } from "@/lib/types";

/** Icon + words for every state; the colour only reinforces. "Overdue" is caution (amber), never red. */
const STATE_STYLE: Record<DoseState, { label: MessageKey; tone: StatusTone; icon: LucideIcon }> = {
  overdue: { label: "dash.dose.overdue", tone: "caution", icon: AlertTriangle },
  due: { label: "dash.dose.due", tone: "info", icon: Clock },
  upcoming: { label: "dash.dose.upcoming", tone: "neutral", icon: Circle },
  taken: { label: "dash.dose.taken", tone: "success", icon: CheckCircle2 },
  skipped: { label: "dash.dose.skipped", tone: "neutral", icon: SkipForward },
};

/**
 * Doses as a timeline, one day at a time. Only the person's own tap on Taken, I took it or Skip
 * changes a dose; the server decides what is overdue. Reminders never mark anything as taken.
 */
export function DosesCard({ list, meds, onChange }: { list: AsyncState<Page<Dose>>; meds: AsyncState<Page<Medication>>; onChange: () => void }) {
  const { profile } = useProfile();
  const { t, language } = useT();
  const voiceOn = profile.accessibility_preferences.voice_enabled;
  const tz = profile.timezone;
  const now = new Date();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [extraMed, setExtraMed] = useState("");

  async function act(id: string, path: string, body?: unknown) {
    setBusyId(id);
    setError(null);
    try {
      await api<Dose>(`/doses/${id}/${path}`, { method: "POST", body });
      onChange();
    } catch (err) {
      setError(errorMessage(err));
      await list.reload();
    } finally {
      setBusyId(null);
    }
  }

  async function logExtra() {
    if (!extraMed) return;
    setBusyId("extra");
    setError(null);
    try {
      await api<Dose>("/doses", { method: "POST", body: { medication_id: extraMed } });
      setExtraMed("");
      onChange();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  }

  const groups = list.data ? groupDosesByDay(list.data.items, tz) : [];
  const active = (meds.data?.items ?? []).filter((m) => m.status === "active");
  const medOptions = [{ value: "", label: t("med.extra.choose") }, ...active.map((m) => ({ value: m.id, label: m.display_name }))];

  // Pending doses for today, in time order. Reading them aloud is only a reminder: the same
  // doses are on screen and only the patient’s own tap ever marks one as taken.
  const todayKey = dayKey(now, tz);
  const waiting = (list.data?.items ?? [])
    .filter((d) => d.status === "pending" && d.scheduled_at !== null && dayKey(d.scheduled_at, tz) === todayKey)
    .sort((a, b) => a.scheduled_at!.localeCompare(b.scheduled_at!));
  const spoken = [
    t("doses.intro"),
    ...(waiting.length === 0
      ? [t("doses.none")]
      : waiting.map((d) =>
          t("doses.line", {
            time: new Intl.DateTimeFormat(SPEECH_LOCALE[language], { hour: "numeric", minute: "2-digit", hour12: true, timeZone: tz }).format(new Date(d.scheduled_at!)),
            name: d.medication_name ?? "",
            dose: d.dose_text ? ` ${d.dose_text}` : "",
          }),
        )),
    t("doses.reminder"),
  ].join(" ");

  // Today and anything before it stays open. Later days fold away, unless they are all there is.
  const soon = groups.filter((g) => g.key <= todayKey);
  const shown = soon.length > 0 ? soon : groups.slice(0, 1);
  const later = groups.slice(shown.length);
  const day = (g: (typeof groups)[number]) => (
      <section key={g.key} aria-label={dayLabel(g.key, now, tz, language)}>
        <h3 className="mb-2 text-sm font-semibold text-ink-soft">{dayLabel(g.key, now, tz, language)}</h3>
        <ol className="space-y-2.5">
          {g.doses.map((d) => {
            const state = doseState(d, now);
            const style = STATE_STYLE[state];
            const busy = busyId === d.id;
            return (
              <li key={d.id} className={cn("flex items-center justify-between gap-3 rounded-lg p-3 sm:p-3.5", state === "due" || state === "overdue" ? "bg-mint-100 ring-1 ring-inset ring-mint-200" : "bg-sunken")}>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-ink">
                    <span className="block text-sm text-ink-soft">
                      <span className="tnum">{formatInstant(doseWhen(d), tz)}</span>
                      {d.dose_text && <span> · {d.dose_text}</span>}
                    </span>
                    <span className="break-words text-base font-semibold">{d.medication_name}</span>
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs empty:hidden">
                    {state !== "upcoming" && <StatusBadge tone={style.tone} icon={style.icon}>{t(style.label)}</StatusBadge>}
                    {d.scheduled_at === null && <span className="text-ink-soft">{t("med.dose.extra")}</span>}
                    {d.status === "taken" && d.taken_at && d.scheduled_at !== null && (
                      <span className="text-ink-soft">{t("med.dose.at", { time: formatInstant(d.taken_at, tz) })}</span>
                    )}
                  </p>
                </div>
                <div className="flex shrink-0 gap-2">
                  {d.status === "pending" && (
                    <>
                      <Button variant={state === "upcoming" ? "secondary" : "primary"} loading={busy} onClick={() => void act(d.id, "take", {})} aria-label={`${t("dash.today.take")}: ${d.medication_name}`}>
                        <Check className="h-4 w-4" aria-hidden /> {t("dash.today.take")}
                      </Button>
                      <Button variant="secondary" disabled={busy} onClick={() => void act(d.id, "skip", {})} aria-label={`${t("dash.today.skip")} ${d.medication_name}`}>
                        <SkipForward className="h-4 w-4" aria-hidden /> <span className="max-sm:sr-only">{t("dash.today.skip")}</span>
                      </Button>
                    </>
                  )}
                  {d.status === "skipped" && (
                    <Button variant="secondary" loading={busy} onClick={() => void act(d.id, "take", {})}>
                      <Check className="h-4 w-4" aria-hidden /> {t("med.dose.tookIt")}
                    </Button>
                  )}
                  {d.scheduled_at !== null && d.status !== "pending" && (
                    <Button variant="ghost" disabled={busy} onClick={() => void act(d.id, "reset")} aria-label={`${t("med.dose.undo")} ${d.medication_name}`}>
                      <RotateCcw className="h-4 w-4" aria-hidden /> {t("med.dose.undo")}
                    </Button>
                  )}
                  {d.scheduled_at === null && (
                    <Button
                      variant="ghost"
                      disabled={busy}
                      onClick={() => {
                        setBusyId(d.id);
                        api(`/doses/${d.id}`, { method: "DELETE" })
                          .then(onChange)
                          .catch((err: unknown) => setError(errorMessage(err)))
                          .finally(() => setBusyId(null));
                      }}
                    >
                      {t("med.dose.remove")}
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </section>
  );

  return (
    <Card aria-labelledby="doses-heading">
      <h2 id="doses-heading" className="mb-4 flex items-center gap-2 text-h3 text-navy-900">
        <Clock className="h-5 w-5 text-ink-soft" aria-hidden /> {t("med.doses.title")}
      </h2>
      {voiceOn && list.data && (
        <ReadAloudButton text={spoken} language={language} label={t("doses.readAloud")} className="mb-3" />
      )}
      {error && (
        <Alert tone="danger" className="mb-3">
          {error}
        </Alert>
      )}
      {list.error && !list.data ? (
        <ErrorState title={t("med.doses.failed")} onRetry={() => void list.reload()}>{errorMessage(list.error)}</ErrorState>
      ) : list.loading && !list.data ? (
        <div role="status" aria-label={t("med.doses.loading")} className="space-y-2"><Skeleton variant="row" /><Skeleton variant="row" /></div>
      ) : groups.length === 0 ? (
        <EmptyState title={t("med.doses.empty")}>{t("med.doses.empty.hint")}</EmptyState>
      ) : (
        <div className="space-y-5">
          {shown.map(day)}
          {later.length > 0 && (
            <details className="group">
              <summary className="flex min-h-control cursor-pointer items-center gap-1.5 text-sm font-semibold text-teal-700 [&::-webkit-details-marker]:hidden">
                {t("med.doses.later")} <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
              </summary>
              <div className="mt-2 space-y-5">{later.map(day)}</div>
            </details>
          )}
        </div>
      )}

      {active.length > 0 && (
        <div className="mt-6 flex flex-wrap items-end gap-3 border-t border-line pt-4">
          <div className="min-w-[14rem] flex-1">
            <SelectField label={t("med.extra.label")} value={extraMed} onChange={(e) => setExtraMed(e.target.value)} options={medOptions} />
          </div>
          <Button variant="secondary" disabled={!extraMed} loading={busyId === "extra"} onClick={() => void logExtra()}>
            <Plus className="h-4 w-4" aria-hidden /> {t("med.extra.log")}
          </Button>
        </div>
      )}
    </Card>
  );
}

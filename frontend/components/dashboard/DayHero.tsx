"use client";

import { AlarmClock, CircleCheck } from "lucide-react";
import { HomeSwitcher } from "@/components/family/ProfileSwitcher";
import { Odometer } from "@/components/motion/Odometer";
import { cn } from "@/lib/cn";
import { useT } from "@/lib/i18n";
import { doseState, doseWhen, formatInstant, type DoseState } from "@/lib/medications";
import type { Dose } from "@/lib/types";

/** On the dark panel. The list below says the same in words, and so does the ring's own label. */
const SEGMENT: Record<DoseState, string> = {
  taken: "stroke-teal-500",
  overdue: "stroke-[#f2b84b]",
  due: "stroke-white",
  upcoming: "stroke-white/30",
  skipped: "stroke-white/15",
};

/** One segment for each of today's doses, in the order of the day, starting at the top. */
export function DoseRing({ states, className }: { states: DoseState[]; className?: string }) {
  const { t } = useT();
  const taken = states.filter((s) => s === "taken").length;
  const step = 100 / states.length;
  const gap = states.length === 1 ? 0 : Math.min(3, step / 3);
  return (
    <div role="img" aria-label={t("dash.ring.label", { n: taken, total: states.length })} className={cn("relative aspect-square", className)}>
      <svg viewBox="0 0 120 120" className="-rotate-90" aria-hidden>
        {states.map((s, i) => (
          <circle
            key={i}
            cx="60"
            cy="60"
            r="52"
            fill="none"
            pathLength={100}
            strokeWidth={s === "taken" ? 11 : 8}
            strokeDasharray={`${step - gap} ${100 - step + gap}`}
            strokeDashoffset={-(i * step + gap / 2)}
            className={cn("transition-all duration-500 ease-out", SEGMENT[s])}
          />
        ))}
      </svg>
      <div aria-hidden className="absolute inset-0 flex flex-col items-center justify-center">
        <p className="flex items-baseline text-3xl font-semibold tracking-tight">
          <Odometer value={taken} />
          <span className="text-lg font-medium text-white/75">/{states.length}</span>
        </p>
        <p className="mt-0.5 text-xs text-white/80">{t("dash.ring.taken")}</p>
      </div>
    </div>
  );
}

/** Top of the home screen: greeting, how far today's doses are, and the one that comes next. */
export function DayHero({ name, context, today, timeZone }: { name: string; context: string; today: Dose[]; timeZone: string }) {
  const { t } = useT();
  const now = new Date();
  const next = today.find((d) => d.status === "pending");
  const state = next && doseState(next, now);
  return (
    <>
      <HomeSwitcher />
      <header className="relative isolate overflow-hidden rounded-xl bg-brand-900 p-5 text-white shadow-2 sm:p-7">
        <div aria-hidden className="absolute -right-16 -top-24 -z-10 h-64 w-64 rounded-full bg-teal-700/40" />
        <div className="flex items-center gap-5 sm:gap-8">
          <div className="min-w-0 flex-1">
            <h1 className="break-words text-h1">{t("dash.hello", { name })}</h1>
            <p className="mt-1 text-base text-white/85">{context}</p>
          </div>
          {today.length > 0 && <DoseRing states={today.map((d) => doseState(d, now))} className="w-28 shrink-0 sm:w-36" />}
        </div>
        {today.length > 0 && (
          <p className="mt-5 flex items-center gap-3 rounded-lg bg-white/10 px-4 py-3 text-sm">
            {next ? (
              <>
                <AlarmClock className="h-5 w-5 shrink-0 text-teal-500" aria-hidden />
                <span className="min-w-0 break-words">
                  <span className="block text-white/80">
                    {state === "overdue" ? t("dash.dose.overdue") : state === "due" ? t("dash.dose.due") : t("dash.next.title")}
                    <span className="tnum"> · {formatInstant(doseWhen(next), timeZone)}</span>
                  </span>
                  <span className="block text-base font-semibold">
                    {[next.medication_name, next.dose_text].filter(Boolean).join(" ")}
                  </span>
                </span>
              </>
            ) : (
              <>
                <CircleCheck className="h-5 w-5 shrink-0 text-teal-500" aria-hidden /> {t("dash.next.none")}
              </>
            )}
          </p>
        )}
      </header>
    </>
  );
}

import type { Dose } from "./types";

export interface PlannedReminder {
  id: number;
  at: Date;
}

/** Android keeps a limited number of pending alarms per app; a few days ahead is enough. */
export const MAX_REMINDERS = 60;
/** How far ahead to schedule. Opening the app plans the next days again. */
export const REMINDER_DAYS = 7;

/**
 * One reminder per moment, for future doses still waiting for an answer. Two medicines at 8 am give
 * one notification. It carries no medicine name: a lock screen is not private.
 */
export function planReminders(doses: Dose[], now: Date): PlannedReminder[] {
  const times = new Set<number>();
  for (const d of doses) {
    if (d.status !== "pending" || !d.scheduled_at) continue;
    const at = new Date(d.scheduled_at).getTime();
    if (at > now.getTime()) times.add(at);
  }
  return [...times]
    .sort((a, b) => a - b)
    .slice(0, MAX_REMINDERS)
    // Minutes since 1970 fit the 32-bit id Android needs, and the same moment always gets the same id.
    .map((ms) => ({ id: Math.floor(ms / 60_000), at: new Date(ms) }));
}

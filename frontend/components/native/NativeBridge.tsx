"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";
import { CHANGED_EVENT, IS_NATIVE, UPGRADE_EVENT } from "@/lib/platform";

export function useReminderText() {
  const { t } = useT();
  return { title: t("phone.push.title"), body: t("phone.push.body"), channel: t("phone.title") };
}

/** App only: Android back button, reminder taps and "this version is too old", on every page. */
export function NativeEvents() {
  const router = useRouter();
  const { status } = useAuth();
  const { t } = useT();
  const [tooOld, setTooOld] = useState(false);
  const go = useRef(router);
  go.current = router;

  useEffect(() => {
    if (!IS_NATIVE) return;
    let stop: (() => void) | undefined;
    let gone = false;
    void import("@/lib/native").then(async (n) => {
      void n.clearSharedFiles();
      if (gone) return;
      const offBars = n.matchSystemBars();
      stop = offBars;
      const off = await n.connect({
        onResume: () => window.dispatchEvent(new Event(CHANGED_EVENT)),
        onReminderTap: () => go.current.push("/medications"),
        onMessageTap: () => go.current.push("/notifications"),
      });
      if (gone) off();
      else stop = () => { offBars(); off(); };
    });
    return () => {
      gone = true;
      stop?.();
    };
  }, []);

  useEffect(() => {
    const show = () => setTooOld(true);
    window.addEventListener(UPGRADE_EVENT, show);
    return () => window.removeEventListener(UPGRADE_EVENT, show);
  }, []);

  // Signed out: this phone must not keep reminding about someone's medicines.
  useEffect(() => {
    if (IS_NATIVE && status === "anonymous") void import("@/lib/native").then((n) => n.turnRemindersOff()).catch(() => undefined);
  }, [status]);

  if (!tooOld) return null;
  return (
    <div role="alert" className="fixed inset-0 z-toast flex flex-col justify-center gap-4 bg-canvas p-6">
      <Logo />
      <h1 className="mt-4 text-h1 text-navy-900">{t("phone.update.title")}</h1>
      <p className="text-ink-soft">{t("phone.update.body")}</p>
      <a href="tel:112" className="inline-flex min-h-control items-center justify-center self-start rounded-control bg-danger-700 px-4 font-semibold text-white">{t("phone.update.emergency")}</a>
    </div>
  );
}

/** App only, signed in: keeps the phone's reminders equal to the schedule on the server. */
export function ReminderSync() {
  const text = useReminderText();
  const latest = useRef(text);
  latest.current = text;
  useEffect(() => {
    if (!IS_NATIVE) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const sync = () => {
      clearTimeout(timer);
      // A failed sync keeps the reminders already set; the next change or resume tries again.
      timer = setTimeout(() => void import("@/lib/native").then((n) => n.syncReminders(latest.current)).catch(() => undefined), 800);
    };
    sync();
    window.addEventListener(CHANGED_EVENT, sync);
    return () => {
      clearTimeout(timer);
      window.removeEventListener(CHANGED_EVENT, sync);
    };
  }, [text.title]);
  return null;
}

"use client";

import { useEffect, useState } from "react";
import { useReminderText } from "@/components/native/NativeBridge";
import { Alert, Button, Card } from "@/components/ui/primitives";
import { errorMessage } from "@/lib/api-client";
import { useT } from "@/lib/i18n";
import { HAS_PUSH, IS_NATIVE } from "@/lib/platform";

/** App only: medicine reminders set on this phone, so they arrive without a connection. */
export function PhoneRemindersCard() {
  const { t } = useT();
  const text = useReminderText();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "info" | "danger" | "warning"; text: string } | null>(null);
  useEffect(() => {
    if (IS_NATIVE) void import("@/lib/native").then((n) => setOn(n.remindersOn()));
  }, []);
  if (!IS_NATIVE) return null;

  async function toggle() {
    setBusy(true);
    setNote(null);
    try {
      const n = await import("@/lib/native");
      if (on) {
        await n.turnRemindersOff();
        setOn(false);
      } else {
        const r = await n.turnRemindersOn(text);
        setOn(r.allowed);
        setNote(r.allowed ? { tone: "info", text: t("phone.count", { n: r.count }) } : { tone: "warning", text: t("phone.denied") });
      }
    } catch (e) {
      setNote({ tone: "danger", text: errorMessage(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card aria-labelledby="set-phone" className="space-y-3">
      <h2 id="set-phone" className="text-h3 text-navy-900">{t("phone.title")}</h2>
      <p className="text-sm text-ink-soft">{t("phone.desc")}</p>
      {HAS_PUSH && <p className="text-sm text-ink-soft">{t("phone.push.more")}</p>}
      {note && <Alert tone={note.tone}>{note.text}</Alert>}
      <Button variant={on ? "secondary" : "primary"} loading={busy} onClick={() => void toggle()}>
        {t(on ? "phone.off" : "phone.on")}
      </Button>
    </Card>
  );
}

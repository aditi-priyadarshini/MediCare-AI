"use client";

import { Bell, BellRing, CheckCheck } from "lucide-react";
import { useState } from "react";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Alert, Button, Card, EmptyState, Skeleton } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import { dayKey, dayLabel, formatInstant } from "@/lib/medications";
import { useNotifications } from "@/lib/notifications";
import { useProfile } from "@/lib/profile-context";
import type { AppNotification } from "@/lib/types";

const PAGE = 20;

/** Every reminder this account has received, newest first, grouped by day in the person's time zone. */
export default function NotificationsPage() {
  const { t } = useT();
  const { profile } = useProfile();
  const tz = profile.timezone;
  const [offset, setOffset] = useState(0);
  const n = useNotifications({ limit: PAGE, offset });
  const now = new Date();

  const days: Array<{ key: string; items: AppNotification[] }> = [];
  for (const it of n.items) {
    const key = dayKey(it.due_at, tz);
    const last = days[days.length - 1];
    if (last?.key === key) last.items.push(it);
    else days.push({ key, items: [it] });
  }

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader
        title={t("notif.title")}
        actions={
          n.unread > 0 && (
            <Button variant="secondary" onClick={() => void n.markAllRead()}>
              <CheckCheck className="h-4 w-4" aria-hidden /> {t("notif.markAll")}
            </Button>
          )
        }
      />
      {n.actionError && <Alert tone="danger" className="mb-4">{t("notif.markFailed")}</Alert>}
      {n.loading ? (
        <div role="status" aria-label={t("notif.loading")} className="space-y-3">
          <Skeleton variant="card" /><Skeleton variant="card" />
        </div>
      ) : n.error ? (
        <ErrorState title={t("notif.error")} retryLabel={t("notif.retry")} onRetry={() => void n.reload()}>{n.error}</ErrorState>
      ) : n.items.length === 0 ? (
        <Card><EmptyState icon={Bell} title={t("notif.empty")} /></Card>
      ) : (
        <div className="space-y-6">
          {days.map((d) => (
            <section key={d.key} aria-labelledby={`day-${d.key}`}>
              <h2 id={`day-${d.key}`} className="eyebrow mb-2">{dayLabel(d.key, now, tz)}</h2>
              <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-1">
                {d.items.map((it) => {
                  const unread = it.read_at === null;
                  return (
                    <li key={it.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 p-4 sm:px-5">
                      <BellRing className={unread ? "mt-0.5 h-5 w-5 shrink-0 text-teal-700" : "mt-0.5 h-5 w-5 shrink-0 text-ink-soft"} aria-hidden />
                      <div className="min-w-0 flex-1 basis-48">
                        <p className={unread ? "font-semibold text-ink" : "text-ink-soft"}>{it.title}</p>
                        <p className="text-sm text-ink-soft">{it.body}</p>
                        <p className="mt-1 text-xs text-ink-soft tnum">{formatInstant(it.due_at, tz)}</p>
                      </div>
                      {unread && (
                        <Button variant="ghost" onClick={() => void n.markRead(it.id)} aria-label={t("notif.markReadNamed", { title: it.title })}>
                          {t("notif.markRead")}
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
          <Pagination total={n.total} limit={PAGE} offset={offset} onChange={setOffset} />
        </div>
      )}
    </div>
  );
}

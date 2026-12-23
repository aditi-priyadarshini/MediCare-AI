"use client";

import { ArrowRight, CheckCircle2 } from "lucide-react";
import Link from "next/link";
import { AdminPage } from "@/components/admin/ui";
import { CHECK } from "@/components/admin/SystemStatus";
import { ErrorState } from "@/components/ui/ErrorState";
import { Card, Skeleton } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api, errorMessage } from "@/lib/api-client";
import { actionLabel, type AdminOverview, type AuditRow, type SystemReport } from "@/lib/admin";
import { useAsync } from "@/lib/hooks";
import type { Page } from "@/lib/types";

function Figure({ label, value, href }: { label: string; value: number; href: string }) {
  return (
    <li>
      <Link href={href} className="block rounded-lg px-4 py-3 hover:bg-sunken">
        <span className="block text-2xl font-semibold tracking-tight text-navy-900 tnum">{value.toLocaleString("en-IN")}</span>
        <span className="text-sm text-ink-soft">{label}</span>
      </Link>
    </li>
  );
}

/** Work waiting for an administrator. Rows with nothing waiting are not shown. */
function Queue({ d }: { d: AdminOverview }) {
  const rows = [
    { n: d.rules_unreviewed, label: "Rules awaiting second-person review", href: "/admin/rules" },
    { n: d.feedback_new, label: "New feedback to read", href: "/admin/feedback" },
  ].filter((r) => r.n > 0);
  if (rows.length === 0)
    return <p className="flex items-center gap-2 text-sm text-ink"><CheckCircle2 className="h-5 w-5 text-success-700" aria-hidden /> Nothing is waiting for you.</p>;
  return (
    <ul className="divide-y divide-line">
      {rows.map((r) => (
        <li key={r.href}>
          <Link href={r.href} className="group flex min-h-[56px] items-center gap-4 py-2">
            <span className="flex h-9 min-w-9 items-center justify-center rounded-control bg-amber-100 px-2 text-base font-semibold text-amber-600 tnum">{r.n}</span>
            <span className="flex-1 font-medium text-ink group-hover:underline">{r.label}</span>
            <ArrowRight className="h-4 w-4 text-ink-soft" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}

export function AdminOverviewCard() {
  const o = useAsync(() => api<AdminOverview>("/admin/overview"), []);
  const sys = useAsync(() => api<SystemReport>("/admin/system"), []);
  const log = useAsync(() => api<Page<AuditRow>>("/admin/audit-logs?limit=8&action=admin."), []);
  const problems = sys.data?.checks?.filter((c) => c.state === "error" || c.state === "warning") ?? [];

  return (
    <AdminPage title="Overview" description="What needs attention, and the size of what you look after.">
      {o.data ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <Card aria-labelledby="queue-h" className="lg:col-span-7">
            <h2 id="queue-h" className="mb-3 text-h3 text-navy-900">Waiting for you</h2>
            <Queue d={o.data} />
          </Card>
          <Card aria-labelledby="sys-h" className="lg:col-span-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="sys-h" className="text-h3 text-navy-900">System</h2>
              <Link href="/admin/system" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-teal-700 underline">All checks</Link>
            </div>
            {sys.loading && !sys.data ? <Skeleton className="h-16 w-full" /> : !sys.data?.checks ? (
              <p className="text-sm text-danger-700">The system checks could not be read.</p>
            ) : problems.length === 0 ? (
              <p className="flex items-center gap-2 text-sm text-ink"><CheckCircle2 className="h-5 w-5 text-success-700" aria-hidden /> Every check passed.</p>
            ) : (
              <ul className="space-y-3">
                {problems.map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="font-medium text-ink">{c.label}</span>
                    <StatusBadge tone={CHECK[c.state].tone} icon={CHECK[c.state].icon}>{CHECK[c.state].label}</StatusBadge>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card aria-labelledby="size-h" className="!p-2 lg:col-span-12">
            <h2 id="size-h" className="sr-only">Totals</h2>
            <ul className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
              <Figure label="Accounts, without demo data" value={o.data.users} href="/admin/accounts" />
              <Figure label="Deactivated accounts" value={o.data.inactive_users} href="/admin/accounts" />
              <Figure label="Active safety rules" value={o.data.rules_active} href="/admin/rules" />
              <Figure label="Reference sources" value={o.data.sources} href="/admin/reference" />
              <Figure label="Catalogue medicines" value={o.data.medicines} href="/admin/reference" />
            </ul>
          </Card>
          <Card aria-labelledby="recent-h" className="lg:col-span-12">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h2 id="recent-h" className="text-h3 text-navy-900">Recent admin activity</h2>
              <Link href="/admin/audit" className="inline-flex min-h-[44px] items-center text-sm font-semibold text-teal-700 underline">Audit log</Link>
            </div>
            {log.loading && !log.data ? <Skeleton className="h-16 w-full" /> : !log.data?.items ? (
              <p className="text-sm text-danger-700">Recent activity could not be loaded.</p>
            ) : log.data.items.length === 0 ? (
              <p className="text-sm text-ink-soft">No admin activity yet.</p>
            ) : (
              <ul className="divide-y divide-line text-sm">
                {log.data.items.map((e) => (
                  <li key={e.id} className="flex flex-wrap justify-between gap-x-6 py-2.5">
                    <span className="font-medium text-ink">{actionLabel(e.action)}</span>
                    <time dateTime={e.created_at} className="text-ink-soft tnum">{new Date(e.created_at).toLocaleString("en-IN")}</time>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      ) : o.loading ? (
        <div role="status" className="space-y-3"><span className="sr-only">Loading the overview</span><Skeleton variant="card" /><Skeleton variant="card" /></div>
      ) : (
        <ErrorState title="Could not load the overview" onRetry={() => void o.reload()}>{errorMessage(o.error)}</ErrorState>
      )}
      <p className="text-sm text-ink-soft">
        Counts only. The bundled safety data is a synthetic demonstration set and has not been clinically reviewed.
      </p>
    </AdminPage>
  );
}

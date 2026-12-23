"use client";

import { AlertTriangle, CheckCircle2, CircleSlash, RefreshCw, XCircle, type LucideIcon } from "lucide-react";
import { AdminPage, DataTable, Loaded, Td } from "@/components/admin/ui";
import { Button } from "@/components/ui/primitives";
import { StatusBadge, type StatusTone } from "@/components/ui/StatusBadge";
import { api } from "@/lib/api-client";
import type { CheckState, SystemReport } from "@/lib/admin";
import { useAsync } from "@/lib/hooks";

export const CHECK: Record<CheckState, { tone: StatusTone; icon: LucideIcon; label: string }> = {
  ok: { tone: "success", icon: CheckCircle2, label: "Working" },
  warning: { tone: "caution", icon: AlertTriangle, label: "Check this" },
  error: { tone: "danger", icon: XCircle, label: "Problem" },
  off: { tone: "neutral", icon: CircleSlash, label: "Off" },
};
const ORDER: CheckState[] = ["error", "warning", "ok", "off"];

/** What the server reports about itself, worst first. Read-only: settings change on the server. */
export function SystemStatus() {
  const q = useAsync(() => api<SystemReport>("/admin/system"), []);
  return (
    <AdminPage
      title="System status"
      description="Checked live when this page opens. Settings are read-only here and are changed on the server."
      actions={
        <Button variant="secondary" loading={q.loading} onClick={() => void q.reload()}>
          {!q.loading && <RefreshCw className="h-4 w-4" aria-hidden />} Check again
        </Button>
      }
    >
      <Loaded state={q} label="Checking the system" errorTitle="Could not check the system">
        {(d) => (
          <div className="space-y-8">
            <p className="text-sm text-ink-soft" role="status">
              Environment: <span className="font-medium text-ink">{d.environment}</span>. Checked {new Date(d.checked_at).toLocaleString("en-IN")}.
            </p>
            <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-1">
              {[...d.checks].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)).map((c) => {
                const s = CHECK[c.state];
                return (
                  <li key={c.id} className="grid gap-x-6 gap-y-1.5 p-4 sm:grid-cols-[14rem_1fr_auto] sm:items-center sm:px-5">
                    <p className="font-semibold text-ink">{c.label}</p>
                    <p className="text-sm text-ink-soft">{c.detail}</p>
                    <div><StatusBadge tone={s.tone} icon={s.icon}>{s.label}</StatusBadge></div>
                  </li>
                );
              })}
            </ul>
            <section aria-labelledby="cfg-h" className="space-y-3">
              <h2 id="cfg-h" className="text-h2 text-navy-900">Configuration</h2>
              <DataTable caption="Server configuration" head={["Setting", "Value", "Note"]}>
                {d.settings.map((s) => (
                  <tr key={s.name}><Td className="font-medium">{s.name}</Td><Td className="tnum">{s.value}</Td><Td className="text-ink-soft">{s.note ?? ""}</Td></tr>
                ))}
              </DataTable>
            </section>
            <section aria-labelledby="feat-h" className="space-y-3">
              <h2 id="feat-h" className="text-h2 text-navy-900">Feature switches</h2>
              <ul className="flex flex-wrap gap-2">
                {Object.entries(d.features).map(([name, on]) => (
                  <li key={name}><StatusBadge tone={on ? "success" : "neutral"} icon={on ? CheckCircle2 : CircleSlash}>{name.replace(/_/g, " ")}: {on ? "on" : "off"}</StatusBadge></li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </Loaded>
    </AdminPage>
  );
}

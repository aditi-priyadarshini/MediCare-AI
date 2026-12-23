"use client";

import { useState } from "react";
import { AdminPage, DataTable, FilterBar, Loaded, Td } from "@/components/admin/ui";
import { Pagination } from "@/components/ui/Pagination";
import { EmptyState, SelectField, TextField } from "@/components/ui/primitives";
import { api } from "@/lib/api-client";
import { actionLabel, dayEndIso, dayStartIso, type AuditRow } from "@/lib/admin";
import { useAsync } from "@/lib/hooks";
import type { Page } from "@/lib/types";

const PAGE = 25;
const GROUPS = [
  { value: "", label: "All visible events" },
  { value: "admin.", label: "Administration" },
  { value: "auth.", label: "Sign-in and accounts" },
  { value: "security.", label: "Account security changes" },
  { value: "feedback.", label: "Feedback" },
];

export function AuditLogView() {
  const [group, setGroup] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [offset, setOffset] = useState(0);

  const log = useAsync(() => {
    const q = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
    if (group) q.set("action", group);
    const since = dayStartIso(from);
    const until = dayEndIso(to);
    if (since) q.set("since", since);
    if (until) q.set("until", until);
    return api<Page<AuditRow>>(`/admin/audit-logs?${q}`);
  }, [group, from, to, offset]);

  return (
    <AdminPage
      title="Audit log"
      description="Newest first. Events about patients’ own health data are not shown here. Entries cannot be edited or deleted, and opening this page is recorded too."
    >
      <FilterBar>
        <SelectField label="Type of event" value={group} options={GROUPS} onChange={(e) => { setGroup(e.target.value); setOffset(0); }} />
        <TextField label="From" type="date" value={from} onChange={(e) => { setFrom(e.target.value); setOffset(0); }} />
        <TextField label="To" type="date" value={to} onChange={(e) => { setTo(e.target.value); setOffset(0); }} />
      </FilterBar>
      <Loaded state={log} label="Loading audit log" errorTitle="Could not load the audit log">
        {(d) =>
          d.items.length === 0 ? (
            <EmptyState title="No events match">Try a wider date range or another type of event.</EmptyState>
          ) : (
            <>
              <p role="status" className="text-sm text-ink-soft tnum">Showing {offset + 1}–{Math.min(offset + PAGE, d.total)} of {d.total}</p>
              <DataTable caption="Audit events, newest first" head={["When", "Event", "By", "About", "Details"]}>
                {d.items.map((e) => (
                  <tr key={e.id}>
                    <Td className="whitespace-nowrap tnum"><time dateTime={e.created_at}>{new Date(e.created_at).toLocaleString("en-IN")}</time></Td>
                    <Td><span className="font-medium">{actionLabel(e.action)}</span><span className="block text-xs text-ink-soft">{e.action}</span></Td>
                    <Td className="font-mono text-xs">{e.actor_user_id?.slice(0, 8) ?? "system"}</Td>
                    <Td className="text-xs">{e.resource_type ? e.resource_type.replace(/_/g, " ") : "None"}{e.resource_id ? <span className="block font-mono text-ink-soft">{e.resource_id.slice(0, 8)}</span> : ""}</Td>
                    <Td className="text-xs">
                      {Object.entries(e.metadata).map(([k, v]) => (
                        <span key={k} className="block break-all"><span className="text-ink-soft">{k.replace(/_/g, " ")}:</span> {typeof v === "object" ? JSON.stringify(v) : String(v)}</span>
                      ))}
                    </Td>
                  </tr>
                ))}
              </DataTable>
              <Pagination total={d.total} limit={PAGE} offset={offset} onChange={setOffset} busy={log.loading} />
            </>
          )
        }
      </Loaded>
    </AdminPage>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { RecordDrawer } from "@/components/records/RecordDrawer";
import { Alert, Button, SelectField } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { formatDate, type Appointment } from "@/lib/care";
import { useAsync } from "@/lib/hooks";
import type { HealthRecord, Page } from "@/lib/types";

const CHOICES = 100;

/** Stored records that belong to one visit. They are linked, never copied. */
export function VisitDocuments({ appointment: a }: { appointment: Appointment }) {
  const url = `/appointments/${a.id}/documents`;
  const linked = useAsync(() => api<HealthRecord[]>(url), [url]);
  const all = useAsync(() => api<Page<HealthRecord>>(`/records?limit=${CHOICES}`), []);
  const [chosen, setChosen] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const docs = linked.data ?? [];
  const free = (all.data?.items ?? []).filter((r) => !docs.some((d) => d.id === r.id));

  async function change(id: string, method: "PUT" | "DELETE") {
    setBusy(id);
    setFailure(null);
    try {
      await api(`${url}/${id}`, { method });
      setChosen("");
      await linked.reload();
    } catch (e) {
      setFailure(errorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  const problem = linked.error ?? all.error;
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">Documents from your records that belong to this visit. The clinic does not see them.</p>
      {problem != null && <Alert tone="danger" title="Could not load your documents">{errorMessage(problem)}</Alert>}
      <ul className="space-y-2">
        {docs.map((d) => (
          <li key={d.id} className="space-y-1 rounded-lg bg-sunken p-3">
            <p className="break-words text-sm font-medium">{d.title}</p>
            {d.record_date && <p className="text-xs text-ink-soft">{formatDate(d.record_date)}</p>}
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" aria-label={`Open ${d.title}`} onClick={() => setOpenId(d.id)}>
                Open
              </Button>
              <Button variant="ghost" loading={busy === d.id} aria-label={`Take off: ${d.title}`} onClick={() => void change(d.id, "DELETE")}>
                Take off
              </Button>
            </div>
          </li>
        ))}
      </ul>
      {all.data && linked.data && free.length > 0 && (
        <form
          noValidate
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!chosen) return setFailure("Choose a document.");
            void change(chosen, "PUT");
          }}
        >
          <SelectField
            label="Add from your records"
            value={chosen}
            onChange={(e) => setChosen(e.target.value)}
            hint={all.data.total > CHOICES ? `Only the newest ${CHOICES} are listed.` : undefined}
            options={[
              { value: "", label: "Choose a document" },
              ...free.map((r) => ({ value: r.id, label: r.record_date ? `${r.title}, ${formatDate(r.record_date)}` : r.title })),
            ]}
          />
          <Button type="submit" loading={busy !== null && busy === chosen}>
            Add document
          </Button>
        </form>
      )}
      {failure && <Alert tone="danger" title="Not saved">{failure}</Alert>}
      <p className="text-sm">
        Not there yet?{" "}
        <Link href="/records" className="inline-flex min-h-[44px] items-center font-medium text-teal-700 underline">
          Add it to your records first
        </Link>
      </p>
      <RecordDrawer record={docs.find((d) => d.id === openId) ?? null} onClose={() => setOpenId(null)} onChanged={() => linked.reload()} />
    </div>
  );
}

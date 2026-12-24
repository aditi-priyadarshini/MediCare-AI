"use client";

import { FileText, FlaskConical, Paperclip, Pill, Plus, ScanLine, Search, SlidersHorizontal, type LucideIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { AddRecordForm } from "@/components/records/AddRecordForm";
import { LabImport } from "@/components/records/LabImport";
import { RecordDrawer } from "@/components/records/RecordDrawer";
import { Alert, Button, Card, EmptyState, SelectField, Skeleton, TextField, SourceCell, VerificationBadge } from "@/components/ui/primitives";
import { Drawer } from "@/components/ui/Drawer";
import { ErrorState } from "@/components/ui/ErrorState";
import { ItemCard } from "@/components/ui/ItemCard";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { useT } from "@/lib/i18n";
import { api, errorMessage } from "@/lib/api-client";
import { TABLE_QUERY, useAsync, useMediaQuery } from "@/lib/hooks";
import { useOpenParam } from "@/lib/open-param";
import { filterRecords, formatDate, RECORD_TYPES, recordTypeLabel } from "@/lib/records";
import type { ScanResult } from "@/lib/scan";
import type { HealthRecord, Page } from "@/lib/types";

const FILTERS = [{ value: "", label: "All types" }, ...RECORD_TYPES];
const LIMIT = 100;
const TYPE_ICON: Record<string, LucideIcon> = { lab_report: FlaskConical, prescription: Pill, imaging: ScanLine };

function Row({ r, onOpen }: { r: HealthRecord; onOpen: (r: HealthRecord) => void }) {
  return (
    <tr className="border-t border-line">
      <th scope="row" className="max-w-xs p-3 text-left font-medium text-ink">
        <span className="flex items-center gap-2">
          <FileText className="h-4 w-4 shrink-0 text-ink-soft" aria-hidden />
          <span className="break-words">{r.title}</span>
        </span>
      </th>
      <td className="p-3 text-sm text-ink">{recordTypeLabel(r.record_type)}</td>
      <td className="p-3 text-sm text-ink tnum">{formatDate(r.record_date)}</td>
      <td className="p-3 text-sm text-ink">{r.provider_name ?? <span className="text-ink-soft">Not set</span>}</td>
      <td className="p-3"><SourceCell status={r.verification_status} /></td>
      <td className="p-3 text-sm text-ink">
        {r.has_file ? (
          <span className="inline-flex items-center gap-1"><Paperclip className="h-3.5 w-3.5" aria-hidden /> File attached</span>
        ) : (
          <span className="text-ink-soft">No file</span>
        )}
      </td>
      <td className="p-3 text-right">
        <Button variant="secondary" aria-label={`Open details for ${r.title}`} onClick={() => onOpen(r)}>
          Details
        </Button>
      </td>
    </tr>
  );
}

function RecordCard({ r, onOpen }: { r: HealthRecord; onOpen: (r: HealthRecord) => void }) {
  return (
    <ItemCard icon={TYPE_ICON[r.record_type] ?? FileText} title={r.title} openLabel={`Open details for ${r.title}`} onOpen={() => onOpen(r)}>
      <p className="text-sm text-ink-soft">
        {recordTypeLabel(r.record_type)} · <span className="tnum">{formatDate(r.record_date)}</span>
      </p>
      {r.provider_name && <p className="text-sm text-ink-soft">{r.provider_name}</p>}
      {r.notes && <p className="mt-1 line-clamp-2 text-sm text-ink-soft">{r.notes}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-soft">
        <VerificationBadge status={r.verification_status} />
        {r.has_file && <span className="inline-flex items-center gap-1"><Paperclip className="h-3.5 w-3.5" aria-hidden /> File attached</span>}
      </div>
    </ItemCard>
  );
}

export function RecordsSection() {
  const { t } = useT();
  const { show } = useToast();
  const wide = useMediaQuery(TABLE_QUERY);
  const [type, setType] = useState("");
  const [query, setQuery] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // Set when a record was saved from a scan that also found lab results: the next step is to review them.
  const [labsFrom, setLabsFrom] = useState<{ record: HealthRecord; scan: ScanResult } | null>(null);
  const [notice, setNotice] = useState<{ tone: "warning" | "success"; text: string } | null>(null);
  const list = useAsync(() => api<Page<HealthRecord>>(`/records?limit=${LIMIT}${type ? `&record_type=${type}` : ""}`), [type]);

  const items = useMemo(() => list.data?.items ?? [], [list.data]);
  const shown = useMemo(() => filterRecords(items, { query, from, to }), [items, query, from, to]);
  useOpenParam(setOpenId);
  // A record reached from search may be older than the ones loaded, or hidden by the type filter.
  const loaded = openId ? (items.find((r) => r.id === openId) ?? null) : null;
  const single = useAsync(() => (openId && list.data && !loaded ? api<HealthRecord>(`/records/${openId}`) : Promise.resolve(null)), [openId, list.data, loaded === null]);
  const open = loaded ?? (openId && single.data?.id === openId ? single.data : null);
  const narrowed = Boolean(query.trim() || from || to);
  const dateError = from && to && from > to ? "The start date is after the end date." : undefined;

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0 lg:mb-0"
        title={t("nav.medicalRecords")}
        description="Your reports, prescriptions and scans in one place. Only you can see them."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus className="h-4 w-4" aria-hidden /> Add record
          </Button>
        }
      />

      <Drawer open={adding} onClose={() => setAdding(false)} title="Add a record" closeLabel="Close add record" className="sm:w-[30rem]">
        <AddRecordForm
          bare
          onSaved={(text, tone, saved) => {
            setAdding(false);
            if (tone === "success") show(text, "success");
            else setNotice({ tone, text });
            void list.reload();
            if (saved?.scan && saved.scan.labs.length > 0) setLabsFrom({ record: saved.record, scan: saved.scan });
          }}
        />
      </Drawer>

      <Drawer open={labsFrom !== null} onClose={() => setLabsFrom(null)} title="Add the results from this report" closeLabel="Close lab results" className="sm:w-[34rem]">
        {labsFrom && (
          <LabImport
            key={labsFrom.record.id}
            scan={labsFrom.scan}
            file={null}
            recordId={labsFrom.record.id}
            onCancel={() => setLabsFrom(null)}
            onDone={(saved) => {
              setLabsFrom(null);
              show(`${saved.length} lab result${saved.length === 1 ? "" : "s"} saved. See them under Lab results.`, "success");
            }}
          />
        )}
      </Drawer>

      {notice && (
        <Alert tone={notice.tone} title={notice.tone === "success" ? "Done" : undefined}>
          {notice.text}
        </Alert>
      )}

      <Card aria-labelledby="your-records">
        <h2 id="your-records" className="mb-4 text-h3 text-navy-900">
          Your records
        </h2>
        <div className="mb-3">
          <TextField label="Search loaded records" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Title, doctor or notes" />
        </div>
        <details className="group mb-4" open={wide || undefined}>
          <summary className="inline-flex min-h-control cursor-pointer items-center gap-2 text-sm font-semibold text-teal-700 [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="h-4 w-4" aria-hidden /> Filter by type or date
            {(type || from || to) && <span className="rounded-full bg-mint-200 px-2 py-0.5 text-xs text-brand-900">On</span>}
          </summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <SelectField label="Type" value={type} onChange={(e) => setType(e.target.value)} options={FILTERS} />
            <TextField label="From" type="date" value={from} onChange={(e) => setFrom(e.target.value)} error={dateError} />
            <TextField label="To" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </details>

        {list.error && !list.data ? (
          <ErrorState title="Couldn’t load your records" onRetry={() => void list.reload()}>
            {errorMessage(list.error)}
          </ErrorState>
        ) : list.loading && !list.data ? (
          <div className="space-y-2" role="status" aria-label="Loading records">
            <Skeleton variant="row" />
            <Skeleton variant="row" />
            <Skeleton variant="row" />
          </div>
        ) : items.length === 0 ? (
          <EmptyState title={type ? "No records of this type" : "No records yet"} icon={Search}>
            Add a report, prescription or scan with “Add record”. Only you can see them.
          </EmptyState>
        ) : shown.length === 0 ? (
          <EmptyState title="No records match" icon={Search}>
            Nothing among the {items.length} loaded matches{dateError ? "" : " these filters"}. Records with no date are left out when a date range is set.
          </EmptyState>
        ) : wide ? (
          <div className="relative overflow-x-auto rounded-lg border border-line">
            <table className="w-full min-w-[40rem] text-left">
              <caption className="sr-only">Your records</caption>
              <thead className="bg-canvas text-xs uppercase tracking-wide text-ink-soft">
                <tr>
                  <th scope="col" className="p-3">Title</th>
                  <th scope="col" className="p-3">Type</th>
                  <th scope="col" className="p-3">Date</th>
                  <th scope="col" className="p-3">Doctor or lab</th>
                  <th scope="col" className="p-3">Status</th>
                  <th scope="col" className="p-3">File</th>
                  <th scope="col" className="p-3"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody>{shown.map((r) => <Row key={r.id} r={r} onOpen={(x) => setOpenId(x.id)} />)}</tbody>
            </table>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {shown.map((r) => <RecordCard key={r.id} r={r} onOpen={(x) => setOpenId(x.id)} />)}
          </ul>
        )}

        {list.data && items.length > 0 && (
          <p role="status" className="mt-3 text-xs text-ink-soft tnum">
            {narrowed ? `${shown.length} of ${items.length} loaded records shown.` : `${items.length} ${items.length === 1 ? "record" : "records"} shown.`}
            {list.data.total > items.length && ` Only the newest ${items.length} of ${list.data.total} are loaded; use the type filter to narrow further.`}
          </p>
        )}
      </Card>

      <RecordDrawer record={open} onClose={() => setOpenId(null)} onChanged={() => list.reload()} />
    </div>
  );
}

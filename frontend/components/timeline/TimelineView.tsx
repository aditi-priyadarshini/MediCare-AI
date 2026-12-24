"use client";

import { Activity, CalendarDays, ChevronRight, FileText, FlaskConical, HeartPulse, History, Pill, Search, Share2, Siren, SlidersHorizontal, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { RecordDrawer } from "@/components/records/RecordDrawer";
import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Alert, Button, buttonClass, Card, CheckboxField, EmptyState, SelectField, Skeleton, TextField, VerificationBadge } from "@/components/ui/primitives";
import { api, errorMessage, hasCode } from "@/lib/api-client";
import { TABLE_QUERY, useAsync, useMediaQuery } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { formatDate } from "@/lib/records";
import { eventHref, eventTitle, formatTime, groupByDay, kindLabel, TIMELINE_CATEGORIES, type TimelineEvent, type TimelinePage } from "@/lib/timeline";
import type { HealthRecord } from "@/lib/types";

const LIMIT = 50;
const ICONS: Record<string, LucideIcon> = {
  conditions: Activity,
  medications: Pill,
  doses: Pill,
  labs: FlaskConical,
  readings: HeartPulse,
  documents: FileText,
  appointments: CalendarDays,
  emergency: Siren,
  sharing: Share2,
};

function Event({ event, timezone, onOpenRecord, opening }: { event: TimelineEvent; timezone: string; onOpenRecord: (id: string) => void; opening: boolean }) {
  const Icon = ICONS[event.category] ?? History;
  const title = eventTitle(event);
  const href = eventHref(event);
  const appointment = event.category === "appointments";
  return (
    <li className="flex gap-3 p-3">
      <span aria-hidden className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mint-100 text-teal-700">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1 space-y-1">
        <p className="text-xs text-ink-soft">
          {kindLabel(event.kind)}
          {event.occurred_at && <span className="tnum"> · {formatTime(event.occurred_at, timezone)}</span>}
        </p>
        <p className="break-words font-medium text-ink">{title}</p>
        {event.detail && <p className="break-words text-sm text-ink-soft">{appointment ? `For ${formatDate(event.detail)}` : event.detail}</p>}
        <div className="flex flex-wrap items-center gap-2 empty:hidden">
          {event.verification_status && <VerificationBadge status={event.verification_status} />}
          {event.date_basis === "recorded" && <span className="text-xs text-ink-soft">Date not known. Shown on the day it was added.</span>}
        </div>
      </div>
      {event.category === "documents" ? (
        <Button variant="secondary" size="sm" className="shrink-0 self-center" loading={opening} aria-label={`Open ${title}`} onClick={() => onOpenRecord(event.resource_id)}>
          <span className="max-sm:sr-only">Open</span>
          <ChevronRight className="h-4 w-4 sm:hidden" aria-hidden />
        </Button>
      ) : (
        href && (
          <Link href={href} aria-label={`View ${title}, ${kindLabel(event.kind).toLowerCase()}`} className={buttonClass({ variant: "secondary", size: "sm", className: "shrink-0 self-center" })}>
            <span className="max-sm:sr-only">View</span>
            <ChevronRight className="h-4 w-4 sm:hidden" aria-hidden />
          </Link>
        )
      )}
    </li>
  );
}

export function TimelineView() {
  const { t } = useT();
  const [category, setCategory] = useState("");
  const [doses, setDoses] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [offset, setOffset] = useState(0);
  const [record, setRecord] = useState<HealthRecord | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  // Search after a pause in typing, not on every key.
  useEffect(() => {
    const wait = setTimeout(() => {
      setQuery(text.trim());
      setOffset(0);
    }, 300);
    return () => clearTimeout(wait);
  }, [text]);

  const dateError = from && to && from > to ? "The start date is after the end date." : undefined;
  const search = useMemo(() => {
    const p = new URLSearchParams({ limit: String(LIMIT), offset: String(offset), include_doses: String(doses || category === "doses") });
    if (category) p.set("category", category);
    if (from && !dateError) p.set("from", from);
    if (to && !dateError) p.set("to", to);
    if (query) p.set("q", query);
    return p.toString();
  }, [category, doses, from, to, dateError, query, offset]);

  const list = useAsync(async () => ({ search, page: await api<TimelinePage>(`/timeline?${search}`) }), [search]);
  // A slow answer to an earlier filter must not be shown as the answer to this one.
  const page = list.data?.page ?? null;
  const stale = list.data !== null && list.data.search !== search;
  const latest = list.reload;
  useEffect(() => {
    if (stale && !list.loading) void latest();
  }, [stale, list.loading, latest]);

  const wide = useMediaQuery(TABLE_QUERY);
  const filtered = Boolean(category || from || to || query);
  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setOffset(0);
  };

  async function openRecord(id: string) {
    setOpening(id);
    setOpenError(null);
    try {
      setRecord(await api<HealthRecord>(`/records/${id}`));
    } catch (e) {
      setOpenError(errorMessage(e));
    } finally {
      setOpening(null);
    }
  }

  if (hasCode(list.error, "FEATURE_DISABLED")) {
    return (
      <div className="space-y-6">
        <PageHeader className="mb-0 lg:mb-0" title={t("nav.timeline")} />
        <EmptyState title="The timeline is not switched on" icon={History}>
          Your records, medicines and lab results are still on their own pages.
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader className="mb-0 lg:mb-0" title={t("nav.timeline")} description="Everything in your health record in order, newest first." />

      <Card aria-labelledby="timeline-list">
        <h2 id="timeline-list" className="mb-4 text-h3 text-navy-900">
          Your history
        </h2>
        <div className="mb-3">
          <TextField label="Search" type="search" maxLength={100} value={text} onChange={(e) => setText(e.target.value)} placeholder="Name or detail" />
        </div>
        <details className="mb-4" open={wide || undefined}>
          <summary className="inline-flex min-h-control cursor-pointer items-center gap-2 text-sm font-semibold text-teal-700 [&::-webkit-details-marker]:hidden">
            <SlidersHorizontal className="h-4 w-4" aria-hidden /> Filter by type or date
            {(category || from || to || doses) && <span className="rounded-full bg-mint-200 px-2 py-0.5 text-xs text-brand-900">On</span>}
          </summary>
          <div className="mt-2 grid gap-3 sm:grid-cols-3">
            <SelectField label="Show" value={category} onChange={(e) => change(setCategory)(e.target.value)} options={TIMELINE_CATEGORIES} />
            <TextField label="From" type="date" value={from} onChange={(e) => change(setFrom)(e.target.value)} error={dateError} />
            <TextField label="To" type="date" value={to} onChange={(e) => change(setTo)(e.target.value)} />
          </div>
          {category === "" && (
            <div className="mt-3">
              <CheckboxField label="Include every dose taken or skipped" checked={doses} onChange={(e) => change(setDoses)(e.target.checked)} />
            </div>
          )}
        </details>
        {openError && (
          <div className="mb-4">
            <Alert tone="danger">{openError}</Alert>
          </div>
        )}

        {list.error ? (
          <ErrorState title="Couldn’t load your timeline" onRetry={() => void list.reload()}>
            {errorMessage(list.error)}
          </ErrorState>
        ) : !page ? (
          <div className="space-y-2" role="status" aria-label="Loading timeline">
            <Skeleton variant="row" />
            <Skeleton variant="row" />
            <Skeleton variant="row" />
          </div>
        ) : page.items.length === 0 ? (
          <EmptyState title={filtered ? "Nothing matches" : "Nothing here yet"} icon={filtered ? Search : History}>
            {filtered ? "Try a wider date range or another category." : "Add a record, a medicine or a lab result and it will appear here."}
          </EmptyState>
        ) : (
          <div aria-busy={list.loading || stale} className="space-y-5">
            {groupByDay(page.items).map((g) => (
              <section key={g.day} aria-labelledby={`day-${g.day}`}>
                <h3 id={`day-${g.day}`} className="mb-2 text-sm font-semibold text-ink tnum">
                  {formatDate(g.day)}
                </h3>
                <ul className="divide-y divide-line rounded-lg border border-line">
                  {g.events.map((e) => (
                    <Event key={e.event_id} event={e} timezone={page.timezone} onOpenRecord={(id) => void openRecord(id)} opening={opening === e.resource_id} />
                  ))}
                </ul>
              </section>
            ))}
            <Pagination total={page.total} limit={LIMIT} offset={offset} onChange={setOffset} busy={list.loading} />
          </div>
        )}
      </Card>

      <RecordDrawer
        record={record}
        onClose={() => setRecord(null)}
        onChanged={async () => {
          const [fresh] = await Promise.all([record ? api<HealthRecord>(`/records/${record.id}`).catch(() => null) : null, list.reload()]);
          setRecord(fresh && fresh.status === "active" ? fresh : null);
        }}
      />
    </div>
  );
}

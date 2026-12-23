"use client";

import { ErrorState } from "@/components/ui/ErrorState";
import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/primitives";
import { errorMessage } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import type { AsyncState } from "@/lib/hooks";

/** One admin page: title, one plain sentence about it, optional actions, then the content. */
export function AdminPage({ title, description, actions, children }: { title: string; description?: string; actions?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <PageHeader className="mb-0 lg:mb-0" title={title} description={description} actions={actions} />
      {children}
    </div>
  );
}

/** Filters above a table. Submitting does nothing on its own: each control applies as it changes. */
export function FilterBar({ children }: { children: React.ReactNode }) {
  return (
    <form className="grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(e) => e.preventDefault()}>
      {children}
    </form>
  );
}

/** Loading and failure for one request. Children render only once there is data. */
export function Loaded<T>({ state, label, errorTitle, children }: { state: AsyncState<T>; label: string; errorTitle: string; children: (data: T) => React.ReactNode }) {
  if (state.data !== null) return <>{children(state.data)}</>;
  if (state.loading)
    return (
      <div role="status" className="space-y-2">
        <span className="sr-only">{label}</span>
        {Array.from({ length: 5 }, (_, i) => <Skeleton key={i} variant="row" />)}
      </div>
    );
  return <ErrorState title={errorTitle} onRetry={() => void state.reload()}>{errorMessage(state.error)}</ErrorState>;
}

/** Table frame. It scrolls sideways inside itself, and is focusable so a keyboard can scroll it too. */
export function DataTable({ caption, head, children }: { caption: string; head: string[]; children: React.ReactNode }) {
  return (
    <div role="region" aria-label={caption} tabIndex={0} className="relative overflow-x-auto rounded-card border border-line bg-surface shadow-1">
      <table className="w-full min-w-[640px] text-left text-sm">
        <caption className="sr-only">{caption}</caption>
        <thead className="bg-sunken">
          <tr>
            {head.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-4 py-2.5 text-xs font-semibold text-ink-soft">{h}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">{children}</tbody>
      </table>
    </div>
  );
}
export const Td = ({ className, ...rest }: React.TdHTMLAttributes<HTMLTableCellElement>) => <td className={cn("px-4 py-3 align-top text-ink", className)} {...rest} />;

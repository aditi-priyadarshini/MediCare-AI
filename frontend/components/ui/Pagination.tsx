"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "./primitives";

/** "21–40 of 132" with previous and next. Renders nothing when everything fits on one page. */
export function Pagination({ total, limit, offset, onChange, busy }: { total: number; limit: number; offset: number; onChange: (offset: number) => void; busy?: boolean }) {
  if (total <= limit && offset === 0) return null;
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-ink-soft tnum" aria-live="polite">
        {total === 0 ? 0 : offset + 1}–{Math.min(offset + limit, total)} of {total}
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" size="sm" disabled={busy || offset === 0} onClick={() => onChange(Math.max(0, offset - limit))}>
          <ChevronLeft className="h-4 w-4" aria-hidden /> Previous
        </Button>
        <Button variant="secondary" size="sm" disabled={busy || offset + limit >= total} onClick={() => onChange(offset + limit)}>
          Next <ChevronRight className="h-4 w-4" aria-hidden />
        </Button>
      </div>
    </nav>
  );
}

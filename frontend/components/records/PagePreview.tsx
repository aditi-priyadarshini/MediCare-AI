"use client";

import { ChevronLeft, ChevronRight, Eye, EyeOff, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { Button, Skeleton } from "@/components/ui/primitives";
import { apiBlob, errorMessage } from "@/lib/api-client";

const MAX_PAGES = 50; // the server draws no more than these

/**
 * The document next to the fields read from it. The server draws each page as a picture, so nothing
 * inside the original file can run here. Loaded only when opened, because looking is logged.
 */
export function PagePreview({ recordId, pages }: { recordId: string; pages: number }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [large, setLarge] = useState(false);
  const [shown, setShown] = useState<{ page: number; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const area = useId();
  const last = Math.min(Math.max(pages, 1), MAX_PAGES);
  const loading = shown?.page !== page && !error;

  useEffect(() => {
    if (!open) return;
    const stop = new AbortController();
    let url: string | null = null;
    setError(null);
    apiBlob(`/documents/${recordId}/preview?page=${page}`, stop.signal)
      .then((blob) => {
        if (stop.signal.aborted) return;
        url = URL.createObjectURL(blob);
        setShown({ page, url });
      })
      .catch((err) => {
        if (!stop.signal.aborted) setError(errorMessage(err));
      });
    return () => {
      stop.abort();
      if (url) URL.revokeObjectURL(url);
      setShown(null);
    };
  }, [open, page, recordId]);

  return (
    <section aria-label="The document" className="space-y-2">
      <Button variant="secondary" aria-expanded={open} aria-controls={area} onClick={() => setOpen((o) => !o)}>
        {open ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />} {open ? "Hide the document" : "Show the document"}
      </Button>
      <div id={area} hidden={!open} className="space-y-2">
        {error ? (
          <p role="alert" className="text-sm text-danger-700">{error}</p>
        ) : loading ? (
          <div role="status">
            <span className="sr-only">Loading page {page}</span>
            <Skeleton className="h-64 w-full" />
          </div>
        ) : (
          // A scrolling area needs focus of its own, so it can be moved with the arrow keys.
          <div tabIndex={0} role="group" aria-label={`Page ${page}, scrollable`} className="max-h-[55vh] overflow-auto rounded-lg border border-line bg-canvas">
            {/* eslint-disable-next-line @next/next/no-img-element -- a private, short-lived blob */}
            <img src={shown!.url} alt={`Page ${page} of your document`} className={large ? "w-[220%] max-w-none" : "w-full"} />
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" aria-pressed={large} onClick={() => setLarge((l) => !l)}>
            {large ? <ZoomOut className="h-4 w-4" aria-hidden /> : <ZoomIn className="h-4 w-4" aria-hidden />} Larger
          </Button>
          {last > 1 && (
            <>
              <Button variant="ghost" aria-label="Previous page" disabled={page === 1} onClick={() => setPage((n) => n - 1)}>
                <ChevronLeft className="h-4 w-4" aria-hidden />
              </Button>
              <span role="status" className="text-sm text-ink-soft tnum">Page {page} of {last}</span>
              <Button variant="ghost" aria-label="Next page" disabled={page === last} onClick={() => setPage((n) => n + 1)}>
                <ChevronRight className="h-4 w-4" aria-hidden />
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

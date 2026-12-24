"use client";

import { RotateCcw, TriangleAlert } from "lucide-react";
import { LinkButton } from "@/components/ui/LinkButton";
import { Button } from "@/components/ui/primitives";

/** Shown when a page breaks. The rest of the app, and the way to emergency help, keep working. */
export function CrashScreen({ onRetry, code }: { onRetry: () => void; code?: string }) {
  return (
    <div role="alert" className="mx-auto flex max-w-md flex-col items-center py-16 text-center">
      <span aria-hidden className="flex h-14 w-14 items-center justify-center rounded-full bg-amber-100 text-amber-600">
        <TriangleAlert className="h-7 w-7" />
      </span>
      <h1 className="mt-4 text-h1 text-navy-900">This page stopped working</h1>
      <p className="mt-2 text-base text-ink-soft">What you saved earlier is safe. If you were just entering something, check that it was saved.</p>
      <div className="mt-6 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
        <Button onClick={onRetry}><RotateCcw className="h-4 w-4" aria-hidden /> Try again</Button>
        <LinkButton href="/emergency" variant="secondary">Emergency help</LinkButton>
      </div>
      {code && <p className="mt-6 text-xs text-ink-soft">Code for support: {code}</p>}
    </div>
  );
}

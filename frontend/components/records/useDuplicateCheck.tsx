"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ConfirmationDialog } from "@/components/ui/Dialog";
import { api } from "@/lib/api-client";
import { formatDate, recordTypeLabel } from "@/lib/records";
import type { HealthRecord } from "@/lib/types";

/** SHA-256 of the file's content, or null where the browser cannot compute it (plain http). */
async function fingerprint(file: File): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Asks before the same file is stored twice. `mayAdd` resolves to true when the file is new or the
 * person wants both. It runs before anything is saved, and a check that fails never blocks saving.
 * Render `dialog` somewhere outside a form.
 */
export function useDuplicateCheck() {
  const [found, setFound] = useState<HealthRecord | null>(null);
  const answer = useRef<((add: boolean) => void) | null>(null);

  async function mayAdd(file: File, exceptId?: string): Promise<boolean> {
    let same: HealthRecord | undefined;
    try {
      const sha256 = await fingerprint(file);
      if (!sha256) return true;
      const records = await api<HealthRecord[]>("/records/duplicates", { method: "POST", body: { sha256 } });
      same = records.find((r) => r.id !== exceptId);
    } catch {
      return true;
    }
    if (!same) return true;
    setFound(same);
    return new Promise((resolve) => (answer.current = resolve));
  }

  const close = (add: boolean) => {
    setFound(null);
    answer.current?.(add);
    answer.current = null;
  };

  const dialog = (
    <ConfirmationDialog
      open={found !== null}
      title="You already have this file"
      confirmLabel="Add it anyway"
      cancelLabel="Don’t add it"
      onConfirm={() => close(true)}
      onCancel={() => close(false)}
    >
      {found && (
        <>
          <p>The same file is already in your records:</p>
          <p className="mt-2">
            <Link href={`/records?open=${found.id}`} target="_blank" className="font-medium text-teal-700 underline">
              {found.title}
              <span className="sr-only"> (opens in a new tab)</span>
            </Link>
            <span className="block text-ink-soft">
              {recordTypeLabel(found.record_type)}
              {found.record_date && `, ${formatDate(found.record_date)}`}
            </span>
          </p>
        </>
      )}
    </ConfirmationDialog>
  );
  return { mayAdd, dialog };
}

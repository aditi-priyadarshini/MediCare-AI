"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { ErrorState } from "@/components/ui/ErrorState";
import { Alert, Button, PasswordField, Skeleton } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { useAsync } from "@/lib/hooks";
import { apiUrl, IS_NATIVE } from "@/lib/platform";
import { formatBytes } from "@/lib/records";
import type { DataExportState } from "@/lib/security";

const POLL_MS = 3000;
const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Asks for a copy of everything, waits while it is made, then downloads it with a one-time link. */
export function DataExport() {
  const state = useAsync(() => api<DataExportState>("/security/data-export"), []);
  const [asking, setAsking] = useState(false);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const latest = state.data?.export ?? null;
  const making = latest?.status === "pending" || latest?.status === "running";
  const ready = latest?.status === "ready";
  const { reload } = state;

  useEffect(() => {
    if (!making) return;
    const timer = setInterval(() => void reload(), POLL_MS);
    return () => clearInterval(timer);
  }, [making, reload]);

  function close() {
    setAsking(false);
    setPassword("");
    setError(null);
  }

  async function request(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api("/security/data-export", { method: "POST", body: state.data?.password_needed ? { password } : {} });
      close();
      await reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!latest) return;
    setBusy(true);
    setError(null);
    try {
      const link = await api<{ path: string; file_name: string }>(`/security/data-export/${latest.id}/link`, { method: "POST" });
      if (IS_NATIVE) await (await import("@/lib/native")).openFile(link.path, link.file_name);
      else {
        const a = document.createElement("a");
        a.href = apiUrl(link.path);
        a.download = link.file_name;
        a.click();
      }
    } catch (err) {
      setError(errorMessage(err));
      await reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-ink">Download your data</h3>
      <p className="text-sm text-ink-soft">
        A ZIP file with a summary to print, your history as a spreadsheet, the files you uploaded, and everything else we hold about you.
      </p>
      {error && !asking && <Alert tone="danger" title="That didn’t work">{error}</Alert>}
      {state.loading && !state.data ? (
        <Skeleton className="h-12 w-full" />
      ) : !state.data ? (
        <ErrorState title="This could not be loaded" onRetry={() => void reload()}>{errorMessage(state.error)}</ErrorState>
      ) : (
        <>
          <p role="status" className="text-sm font-medium text-ink">
            {making && "Making your file. You can leave this page and come back."}
            {latest?.status === "failed" && "Your file could not be made. Please try again."}
            {ready && latest.expires_at && `Ready: ${formatBytes(latest.file_size ?? 0)}, made on ${day(latest.created_at)}. We delete it on ${day(latest.expires_at)}.`}
          </p>
          <div className="flex flex-wrap gap-3">
            {ready && (
              <Button loading={busy && !asking} onClick={() => void download()}>
                <Download className="h-4 w-4" aria-hidden /> {IS_NATIVE ? "Save or share" : "Download"}
              </Button>
            )}
            <Button variant="secondary" disabled={making} onClick={() => setAsking(true)}>{ready ? "Make a new file" : "Make my file"}</Button>
          </div>
        </>
      )}
      <Dialog open={asking} onClose={close} title="Make a copy of your data">
        <form onSubmit={request} className="space-y-4">
          <p className="text-sm text-ink-soft">
            The file is not locked with a password. Anyone who has it can read your health information, so keep it somewhere private.
            {ready && " It replaces the file you have now."}
          </p>
          {error && <Alert tone="danger" title="That didn’t work">{error}</Alert>}
          {state.data?.password_needed && (
            <PasswordField label="Your password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
          )}
          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={close}>Cancel</Button>
            <Button type="submit" loading={busy}>Make my file</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

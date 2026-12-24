"use client";

import { Trash2 } from "lucide-react";
import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { Alert, Button, CheckboxField, PasswordField } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";

/** Closes the account for good. Needs the password and a tick, so one wrong tap cannot do it. */
export function DeleteAccount() {
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setOpen(false);
    setPassword("");
    setSure(false);
    setError(null);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!sure || !password) return;
    setBusy(true);
    setError(null);
    try {
      await api("/security/delete-account", { method: "POST", body: { password } });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
      return;
    }
    // The session is gone with the account: this only clears what the app remembers.
    await logout().catch(() => undefined);
    window.location.assign("/");
  }

  return (
    <div id="delete-account" className="scroll-mt-24 space-y-2">
      <h3 className="font-semibold text-ink">Delete my account</h3>
      <p className="text-sm text-ink-soft">Deletes your account and everything in it: medicines, records, files, lab results and reminders. It cannot be undone.</p>
      <Button variant="secondary" className="!text-danger-700" onClick={() => setOpen(true)}>
        <Trash2 className="h-4 w-4" aria-hidden /> Delete my account
      </Button>
      <Dialog open={open} onClose={close} title="Delete your account?">
        <form onSubmit={submit} className="space-y-4">
          <p className="text-sm text-ink">This happens at once and for good. If you want to keep a copy of your data, download it first.</p>
          {error && <Alert tone="danger">{error}</Alert>}
          <PasswordField label="Your password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required />
          <CheckboxField label="I understand that my data cannot be brought back" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={close}>Keep my account</Button>
            <Button type="submit" variant="danger" disabled={!sure || !password} loading={busy}>Delete for good</Button>
          </div>
        </form>
      </Dialog>
    </div>
  );
}

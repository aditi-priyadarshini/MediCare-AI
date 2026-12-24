"use client";

import { KeyRound, Laptop, Smartphone } from "lucide-react";
import { useState } from "react";
import { DataExport } from "@/components/settings/DataExport";
import { DeleteAccount } from "@/components/settings/DeleteAccount";
import { ConfirmationDialog, Dialog } from "@/components/ui/Dialog";
import { ErrorState } from "@/components/ui/ErrorState";
import { Pagination } from "@/components/ui/Pagination";
import { Alert, Button, Card, PasswordField, Skeleton, TextField } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api, errorMessage, fieldErrors, hasCode } from "@/lib/api-client";
import { useFeatures } from "@/lib/features";
import { useAuth } from "@/lib/auth-context";
import { useAsync } from "@/lib/hooks";
import { activityLabel, type ActivityRow, type MfaStatus, type SessionRow } from "@/lib/security";
import type { Page } from "@/lib/types";
import { passwordProblem } from "@/lib/validation";

const when = (iso: string) => new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

/* ------------------------------------------------------------------ two-step sign-in */
type MfaDialog = "enable" | "disable" | "codes" | null;

function TwoStep() {
  const mfa = useAsync(() => api<MfaStatus>("/security/mfa"), []);
  const [dialog, setDialog] = useState<MfaDialog>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [codes, setCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function close() {
    setDialog(null);
    setPassword("");
    setCode("");
    setSetup(null);
    setCodes(null);
    setError(null);
    void mfa.reload();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (dialog === "enable" && !setup) {
        setSetup(await api("/security/mfa/setup", { method: "POST", body: { password } }));
        setPassword("");
      } else if (dialog === "enable") {
        setCodes((await api<{ recovery_codes: string[] }>("/security/mfa/verify", { method: "POST", body: { code: code.trim() } })).recovery_codes);
      } else if (dialog === "codes") {
        setCodes((await api<{ recovery_codes: string[] }>("/security/mfa/recovery-codes", { method: "POST", body: { password } })).recovery_codes);
      } else {
        await api("/security/mfa/disable", { method: "POST", body: { password, code: code.trim() } });
        close();
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (mfa.loading && !mfa.data) return <Skeleton className="h-20 w-full" />;
  if (!mfa.data) return <ErrorState title="Two-step sign-in could not be loaded" onRetry={() => void mfa.reload()}>{errorMessage(mfa.error)}</ErrorState>;
  const s = mfa.data;
  const needPassword = dialog === "disable" || dialog === "codes" || (dialog === "enable" && !setup);
  const needCode = dialog === "disable" || (dialog === "enable" && Boolean(setup));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-semibold text-ink">Two-step sign-in</h3>
        <StatusBadge tone={s.enabled ? "success" : "neutral"}>{s.enabled ? "On" : "Off"}</StatusBadge>
      </div>
      <p className="max-w-[65ch] text-sm text-ink-soft">
        {s.available
          ? "Ask for a code from an authenticator app as well as your password, so a stolen password is not enough."
          : "This account signs in with Google and has no password here. Turn on two-step verification in your Google account instead."}
      </p>
      {s.required && !s.enabled && <Alert tone="warning" title="Your role needs this">Admin pages stay closed until two-step sign-in is on.</Alert>}
      {s.enabled && (
        <p className="text-sm text-ink">
          {s.recovery_codes_left} recovery {s.recovery_codes_left === 1 ? "code" : "codes"} left.
          {s.recovery_codes_left <= 3 && " Create new ones before you run out."}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {s.available && !s.enabled && <Button onClick={() => setDialog("enable")}>Turn on</Button>}
        {s.enabled && <Button variant="secondary" onClick={() => setDialog("codes")}>New recovery codes</Button>}
        {s.enabled && <Button variant="ghost" onClick={() => setDialog("disable")}>Turn off</Button>}
      </div>

      <Dialog
        open={dialog !== null}
        onClose={close}
        title={codes ? "Save your recovery codes" : dialog === "enable" ? "Turn on two-step sign-in" : dialog === "codes" ? "Create new recovery codes" : "Turn off two-step sign-in"}
        className="max-h-[90vh] overflow-y-auto"
      >
        {codes ? (
          <div className="space-y-4">
            <p className="text-sm text-ink">Each code works once if you lose your phone. They are shown only now. Keep them somewhere safe, away from this device.</p>
            <ul className="grid grid-cols-2 gap-2 rounded-lg bg-sunken p-4 font-mono text-sm" aria-label="Recovery codes">
              {codes.map((c) => <li key={c}>{c}</li>)}
            </ul>
            <Button fullWidth onClick={close}>I have saved them</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4" noValidate>
            {error && <Alert tone="danger" title="That didn’t work">{error}</Alert>}
            {dialog === "codes" && <p className="text-sm text-ink">Your old recovery codes stop working as soon as new ones are created.</p>}
            {dialog === "disable" && <p className="text-sm text-ink">After this, your password alone is enough to sign in.</p>}
            {setup && (
              <div className="space-y-3 text-sm text-ink">
                <p>In your authenticator app, choose to add an account by typing a key, then enter this one:</p>
                <p className="select-all break-all rounded-lg bg-sunken p-3 font-mono text-base tracking-wide">{setup.secret.match(/.{1,4}/g)?.join(" ")}</p>
                <p>
                  On this phone, you can{" "}
                  <a href={setup.otpauth_uri} className="font-semibold text-teal-700 underline">open it in your authenticator app</a>.
                </p>
              </div>
            )}
            {needPassword && <PasswordField label="Your password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
            {needCode && (
              <TextField label={dialog === "disable" ? "Code from your app, or a recovery code" : "6-digit code from the app"} inputMode={dialog === "disable" ? "text" : "numeric"} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} />
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={close}>Cancel</Button>
              <Button type="submit" variant={dialog === "disable" ? "danger" : "primary"} loading={busy} disabled={(needPassword && !password) || (needCode && !code.trim())}>
                {dialog === "disable" ? "Turn off" : "Continue"}
              </Button>
            </div>
          </form>
        )}
      </Dialog>
    </div>
  );
}

/* ------------------------------------------------------------------ password */
function ChangePassword() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(next, user?.email ?? "");
    setFormError(null);
    setErrors({ ...(current ? {} : { current_password: "Enter your current password." }), ...(problem ? { new_password: problem } : {}) });
    if (!current || problem) return;
    setBusy(true);
    try {
      await api("/security/password", { method: "POST", body: { current_password: current, new_password: next } });
      setDone(true);
      setOpen(false);
      setCurrent("");
      setNext("");
    } catch (err) {
      if (hasCode(err, "REAUTH_FAILED")) setErrors({ current_password: err.message });
      else {
        setErrors(fieldErrors(err));
        setFormError(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-ink">Password</h3>
      {done && <Alert tone="success" title="Password changed">Your other devices have been signed out.</Alert>}
      {!open ? (
        <Button variant="secondary" onClick={() => { setOpen(true); setDone(false); }}>
          <KeyRound className="h-4 w-4" aria-hidden /> Change password
        </Button>
      ) : (
        <form onSubmit={submit} noValidate className="max-w-md space-y-4">
          {formError && <Alert tone="danger" title="Couldn’t change your password">{formError}</Alert>}
          <PasswordField label="Current password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} error={errors.current_password} />
          <PasswordField label="New password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} error={errors.new_password} hint="Changing it signs out your other devices." />
          <div className="flex gap-2">
            <Button type="submit" loading={busy}>Save password</Button>
            <Button variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
          </div>
        </form>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ devices */
function Devices() {
  const list = useAsync(() => api<SessionRow[]>("/security/sessions"), []);
  const [confirm, setConfirm] = useState<SessionRow | "others" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function revoke() {
    if (!confirm) return;
    setBusy(true);
    setError(null);
    try {
      await (confirm === "others"
        ? api("/security/sessions/revoke-others", { method: "POST" })
        : api(`/security/sessions/${confirm.id}`, { method: "DELETE" }));
      await list.reload();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
      setConfirm(null);
    }
  }

  return (
    <div className="space-y-3">
      <h3 className="font-semibold text-ink">Signed-in devices</h3>
      {error && <Alert tone="danger" title="Couldn’t sign that device out">{error}</Alert>}
      {list.loading && !list.data ? (
        <Skeleton className="h-20 w-full" />
      ) : !list.data ? (
        <ErrorState title="Devices could not be loaded" onRetry={() => void list.reload()}>{errorMessage(list.error)}</ErrorState>
      ) : (
        <>
          <ul className="divide-y divide-line">
            {list.data.map((s) => {
              const Icon = s.device_platform === "android" ? Smartphone : Laptop;
              const name = s.device_name ?? "Unknown device";
              return (
                <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <Icon className="h-5 w-5 shrink-0 text-ink-soft" aria-hidden />
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-medium text-ink">{name}</p>
                    <p className="text-sm text-ink-soft tnum">Signed in {when(s.created_at)}{s.last_seen_at && !s.current ? `, last used ${when(s.last_seen_at)}` : ""}</p>
                  </div>
                  {s.current ? <StatusBadge tone="success">This device</StatusBadge> : (
                    <Button variant="ghost" onClick={() => setConfirm(s)} aria-label={`Sign out ${name}`}>Sign out</Button>
                  )}
                </li>
              );
            })}
          </ul>
          {list.data.some((s) => !s.current) && <Button variant="secondary" onClick={() => setConfirm("others")}>Sign out all other devices</Button>}
        </>
      )}
      <ConfirmationDialog
        open={confirm !== null}
        title={confirm === "others" ? "Sign out all other devices?" : "Sign out this device?"}
        confirmLabel="Sign out"
        loading={busy}
        onConfirm={() => void revoke()}
        onCancel={() => setConfirm(null)}
      >
        Anyone using {confirm === "others" ? "them" : "it"} will need to sign in again. This device stays signed in.
      </ConfirmationDialog>
    </div>
  );
}

/* ------------------------------------------------------------------ activity */
function Activity() {
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState(false);
  const list = useAsync(() => (open ? api<Page<ActivityRow>>(`/security/activity?limit=10&offset=${offset}`) : Promise.resolve(null)), [open, offset]);
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="flex min-h-control cursor-pointer items-center font-semibold text-ink">Recent account activity</summary>
      {list.error ? (
        <ErrorState title="Activity could not be loaded" onRetry={() => void list.reload()}>{errorMessage(list.error)}</ErrorState>
      ) : !list.data ? (
        <Skeleton className="h-20 w-full" />
      ) : (
        <div className="space-y-3">
          <ul className="divide-y divide-line text-sm">
            {list.data.items.map((a) => (
              <li key={a.id} className="flex flex-wrap justify-between gap-x-6 gap-y-0.5 py-2.5">
                <span className="font-medium text-ink">{activityLabel(a.action)}</span>
                <span className="text-ink-soft tnum">{when(a.created_at)}{a.ip ? ` from ${a.ip}` : ""}</span>
              </li>
            ))}
          </ul>
          <Pagination total={list.data.total} limit={10} offset={offset} onChange={setOffset} busy={list.loading} />
        </div>
      )}
    </details>
  );
}

/** Everything about who can get into this account. English only, like the rest of the account text. */
export function SecuritySection() {
  const features = useFeatures();
  return (
    <Card id="security" aria-labelledby="security-h" className="scroll-mt-24">
      <h2 id="security-h" className="mb-4 text-h3 text-navy-900">Sign-in and security</h2>
      <div className="space-y-6 divide-y divide-line [&>*:not(:first-child)]:pt-6">
        <TwoStep />
        <ChangePassword />
        <Devices />
        {features.data_export && <DataExport />}
        <Activity />
        <DeleteAccount />
      </div>
    </Card>
  );
}

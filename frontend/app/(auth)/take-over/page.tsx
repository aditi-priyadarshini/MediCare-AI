"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AuthHeading } from "@/components/auth/AuthHeading";
import { PasswordRequirements } from "@/components/auth/PasswordRequirements";
import { Alert, Button, PasswordField, TextField } from "@/components/ui/primitives";
import { useAuth } from "@/lib/auth-context";
import { api, errorMessage, fieldErrors } from "@/lib/api-client";
import { isEmail, isSixDigitCode, passwordProblem } from "@/lib/validation";

/** Somebody who came of age takes over the profile a guardian kept for them. */
export default function TakeOverPage() {
  const router = useRouter();
  const { status, user, logout } = useAuth();
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const found: Record<string, string> = {};
    if (!isEmail(email)) found.email = "Enter a valid email address.";
    if (sent && !isSixDigitCode(code)) found.code = "Enter the 6-digit code.";
    const weak = sent ? passwordProblem(password, email) : null;
    if (weak) found.password = weak;
    setErrors(found);
    setFailure(null);
    if (Object.keys(found).length) return;
    setBusy(true);
    try {
      if (sent) {
        await api("/family/handover/claim", { method: "POST", body: { email: email.trim(), code: code.trim(), password } });
        router.replace("/login?reset=1");
        return;
      }
      await api("/family/handover/start", { method: "POST", body: { email: email.trim() } });
      setSent(true);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
    }
    setBusy(false);
  }

  if (status === "authenticated" && user) {
    return (
      <div className="space-y-5">
        <AuthHeading title="Take over your profile">Somebody is signed in here as {user.email}. Sign out first: the profile you take over gets a sign-in of its own.</AuthHeading>
        <Button fullWidth onClick={() => void logout()}>
          Sign out
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <AuthHeading title="Take over your profile">For people whose profile was kept by a parent or guardian, from the day they come of age.</AuthHeading>
      {failure && (
        <Alert tone="danger" title="That did not work">
          {failure}
        </Alert>
      )}
      {sent && (
        // The same message whether or not there is such a profile.
        <Alert tone="success" title="Check your email">
          If a profile is waiting for that address, a code is on its way. It is valid for 10 minutes.
        </Alert>
      )}
      <form onSubmit={(e) => void send(e)} noValidate className="space-y-4">
        <TextField label="Email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck={false} readOnly={sent} value={email} onChange={(e) => setEmail(e.target.value)} hint={sent ? undefined : "The address your guardian gave for you."} error={errors.email} />
        {sent && (
          <>
            <TextField label="6-digit code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]*" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} error={errors.code} />
            <PasswordField label="New password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} />
            <PasswordRequirements password={password} email={email} />
            <p className="text-sm text-ink-soft">Your guardian will still see your profile and emergency summary. You can end that under Family.</p>
          </>
        )}
        <Button type="submit" fullWidth loading={busy}>
          {sent ? "Take over my profile" : "Send me a code"}
        </Button>
        {sent && (
          <Button
            variant="ghost"
            fullWidth
            onClick={() => {
              setSent(false);
              setCode("");
              setFailure(null);
            }}
          >
            Use another address or get a new code
          </Button>
        )}
      </form>
      <p className="text-center text-sm">
        <Link href="/login" className="inline-flex min-h-[44px] items-center font-semibold text-teal-700 underline">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

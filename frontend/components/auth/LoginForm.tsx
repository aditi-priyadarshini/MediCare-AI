"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { AuthHeading } from "@/components/auth/AuthHeading";
import { GoogleButton } from "@/components/auth/GoogleButton";
import { Alert, Button, PasswordField, TextField } from "@/components/ui/primitives";
import { ApiError, errorMessage, fieldErrors } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { isEmail } from "@/lib/validation";

const OAUTH_ERRORS: Record<string, string> = {
  oauth_state: "Google sign-in couldn’t be verified. Please try again.",
  oauth_failed: "Google sign-in didn’t complete. Please try again.",
  oauth_mfa: "This account uses two-step sign-in. Sign in with your email and password, then enter your code.",
  oauth_unverified: "Your Google email address isn’t verified, so we can’t use it to sign in.",
};

export function LoginForm() {
  const { login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [codeStep, setCodeStep] = useState(false);
  const [code, setCode] = useState("");

  const oauthError = OAUTH_ERRORS[params.get("error") ?? ""];
  const justReset = params.get("reset") === "1";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!isEmail(email)) next.email = "Enter a valid email address.";
    if (!password) next.password = "Enter your password.";
    if (codeStep && !code.trim()) next.code = "Enter the code from your app.";
    setErrors(next);
    setFormError(null);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const user = await (codeStep ? login(email.trim(), password, code.trim()) : login(email.trim(), password));
      router.replace(user.email_verified ? "/dashboard" : "/verify-email");
    } catch (err) {
      setBusy(false);
      if (err instanceof ApiError && err.code === "MFA_REQUIRED") {
        setCodeStep(true);
        return;
      }
      if (err instanceof ApiError && err.code === "MFA_INVALID") {
        setCode("");
        setErrors({ code: err.message });
        return;
      }
      setErrors(fieldErrors(err));
      setFormError(errorMessage(err));
    }
  }

  if (codeStep) {
    return (
      <div className="space-y-5">
        <AuthHeading title="Enter your code">Open your authenticator app and type the 6-digit code for MediCare AI.</AuthHeading>
        {formError && <Alert tone="danger" title="Couldn’t sign in">{formError}</Alert>}
        <form onSubmit={onSubmit} noValidate className="space-y-4">
          <TextField
            label="Code"
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            error={errors.code}
            hint="Lost your phone? Type one of your recovery codes instead."
          />
          <Button type="submit" fullWidth loading={busy}>
            Sign in
          </Button>
          <Button
            variant="ghost"
            fullWidth
            onClick={() => {
              setCodeStep(false);
              setCode("");
              setPassword("");
              setErrors({});
              setFormError(null);
            }}
          >
            Use a different account
          </Button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <AuthHeading title="Welcome back">Sign in to your health record.</AuthHeading>

      {justReset && <Alert tone="success" title="Password updated">Sign in with your new password.</Alert>}
      {oauthError && <Alert tone="danger" title="Couldn’t sign in with Google">{oauthError}</Alert>}
      {formError && <Alert tone="danger" title="Couldn’t sign in">{formError}</Alert>}

      <form onSubmit={onSubmit} noValidate className="space-y-4">
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          inputMode="email"
          autoCapitalize="none"
          spellCheck={false}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          error={errors.email}
        />
        <PasswordField
          label="Password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          error={errors.password}
        />
        <div className="text-right text-sm">
          <Link href="/forgot-password" className="inline-flex min-h-[44px] items-center font-medium text-teal-700 underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" fullWidth loading={busy}>
          Sign in
        </Button>
      </form>

      <GoogleButton />

      <p className="flex flex-wrap items-center justify-center gap-x-1 text-center text-sm text-ink-soft">
        New here?{" "}
        <Link href="/register" className="inline-flex min-h-[44px] items-center font-semibold text-teal-700 underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}

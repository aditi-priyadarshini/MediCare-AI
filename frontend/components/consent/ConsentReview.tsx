"use client";

import { useEffect, useRef, useState } from "react";
import { Logo } from "@/components/brand";
import { ErrorState } from "@/components/ui/ErrorState";
import { Alert, Button, Card, CheckboxField, PageLoading } from "@/components/ui/primitives";
import { errorMessage, hasCode } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import { answerConsent, loadConsents } from "@/lib/consents";
import { useAsync } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { useProfile } from "@/lib/profile-context";

/**
 * Shown instead of the app when a required text changed. Only the open questions are asked; the
 * rest of the setup is done already. Nothing is ticked in advance.
 */
export function ConsentReview() {
  const { t, language } = useT();
  const { reload } = useProfile();
  const { logout } = useAuth();
  const consents = useAsync(() => loadConsents(language), [language]);
  const [ticked, setTicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const loaded = consents.data !== null;
  useEffect(() => {
    if (loaded) heading.current?.focus();
  }, [loaded]);

  const open = consents.data?.filter((c) => c.needs_review || (c.required && !c.granted)) ?? [];

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (open.some((c) => c.required && !ticked[c.consent_type])) {
      setError(t("consent.review.missing"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      for (const c of open) await answerConsent(c, Boolean(ticked[c.consent_type]));
      await reload(); // the gate then opens the app
    } catch (err) {
      setError(errorMessage(err));
      if (hasCode(err, "CONSENT_TEXT_CHANGED")) setTicked({});
      await consents.reload();
    } finally {
      setBusy(false);
    }
  }

  if (consents.loading && !consents.data) return <PageLoading />;
  return (
    <main className="mx-auto max-w-2xl space-y-4 px-4 py-8">
      <Logo />
      <Card>
        <h1 ref={heading} tabIndex={-1} className="text-h1 text-navy-900 outline-none">{t("consent.review.title")}</h1>
        {!consents.data ? (
          <ErrorState title={t("consent.review.loadError")} onRetry={() => void consents.reload()} retryLabel={t("notif.retry")}>{errorMessage(consents.error)}</ErrorState>
        ) : (
          <form onSubmit={save} className="mt-3 space-y-5" noValidate>
            <p className="text-sm text-ink-soft">{t("consent.review.why")}</p>
            {error && <Alert tone="danger">{error}</Alert>}
            {open.map((c) => (
              <div key={c.consent_type} lang={c.text.language}>
                <CheckboxField
                  aria-required={c.required}
                  label={c.text.label}
                  description={c.text.description}
                  checked={Boolean(ticked[c.consent_type])}
                  onChange={(e) => setTicked((x) => ({ ...x, [c.consent_type]: e.target.checked }))}
                />
                {!c.required && <p className="ml-8 mt-1 text-xs text-ink-soft">{t("consent.review.optional")}</p>}
              </div>
            ))}
            <div className="flex flex-wrap justify-between gap-3">
              <Button variant="ghost" onClick={() => void logout()}>{t("nav.signOut")}</Button>
              <Button type="submit" loading={busy}>{t("consent.review.save")}</Button>
            </div>
          </form>
        )}
      </Card>
    </main>
  );
}

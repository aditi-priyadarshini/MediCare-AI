"use client";

import { useState } from "react";
import { ErrorState } from "@/components/ui/ErrorState";
import { Alert, Button, Card, CheckboxField, Skeleton } from "@/components/ui/primitives";
import { errorMessage, hasCode } from "@/lib/api-client";
import { answerConsent, loadConsents } from "@/lib/consents";
import { useAsync } from "@/lib/hooks";
import { useT } from "@/lib/i18n";
import { useOptionalProfile } from "@/lib/profile-context";
import type { Consent } from "@/lib/types";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/** Privacy and consent switches. Lives in Settings; every answer is recorded by the server. */
export function ConsentCard() {
  const { t, language } = useT();
  const profile = useOptionalProfile();
  const consents = useAsync(() => loadConsents(language), [language]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function answer(c: Consent, granted: boolean) {
    setBusy(c.consent_type);
    setError(null);
    try {
      await answerConsent(c, granted);
      await consents.reload();
      await profile?.reload();
    } catch (err) {
      setError(errorMessage(err));
      if (hasCode(err, "CONSENT_TEXT_CHANGED")) await consents.reload();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card id="privacy" aria-labelledby="privacy-h" className="scroll-mt-24">
      <h2 id="privacy-h" className="mb-1 text-h3 text-navy-900">Privacy and consent</h2>
      <p className="mb-4 text-sm text-ink-soft">
        Every answer is recorded. Switching something off works at once for anything new; what was already sent or done cannot be taken back. Withdrawing a required consent will return you to the setup steps.
      </p>
      {error && <Alert tone="danger" className="mb-4">{error}</Alert>}
      {consents.loading && !consents.data ? (
        <Skeleton className="h-24 w-full" />
      ) : !consents.data ? (
        <ErrorState title="Your choices could not be loaded" onRetry={() => void consents.reload()}>{errorMessage(consents.error)}</ErrorState>
      ) : (
        <ul className="space-y-4">
          {consents.data.map((c) => (
            <li key={c.consent_type}>
              {c.needs_review ? (
                <Alert tone="warning" title={c.policy_version ? t("consent.changed") : t("consent.new")}>
                  <p className="font-medium text-ink" lang={c.text.language}>{c.text.label}</p>
                  <p lang={c.text.language}>{c.text.description}</p>
                  <p className="mt-1">{t("consent.offUntil")}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button loading={busy === c.consent_type} onClick={() => void answer(c, true)}>{t("consent.agree")}</Button>
                    <Button variant="secondary" disabled={busy !== null} onClick={() => void answer(c, false)}>{t("consent.decline")}</Button>
                  </div>
                </Alert>
              ) : (
                <div lang={c.text.language}>
                  <CheckboxField
                    label={c.text.label}
                    description={c.text.description}
                    checked={c.granted}
                    disabled={busy !== null}
                    onChange={(e) => void answer(c, e.target.checked)}
                  />
                  {c.granted && c.recorded_at && <p className="ml-8 mt-1 text-xs text-ink-soft tnum" lang="en">Agreed on {day(c.recorded_at)}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

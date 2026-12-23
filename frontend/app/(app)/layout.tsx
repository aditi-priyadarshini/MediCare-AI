"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { AdminShell } from "@/components/layout/AdminShell";
import { ReminderSync } from "@/components/native/NativeBridge";
import { ConsentReview } from "@/components/consent/ConsentReview";
import { AppShell } from "@/components/layout/AppShell";
import { Unreachable } from "@/components/layout/Connection";
import { Alert, Button, PageLoading } from "@/components/ui/primitives";
import { useAuth } from "@/lib/auth-context";
import { FeaturesProvider } from "@/lib/features";
import { I18nProvider } from "@/lib/i18n";
import { ProfileLoader, useProfile } from "@/lib/profile-context";

/**
 * Routes patients to onboarding until the required consents are on record. Somebody who only has to
 * read a changed text again gets that one question, not the whole setup.
 */
function OnboardingGate({ children }: { children: React.ReactNode }) {
  const { profile } = useProfile();
  const pathname = usePathname();
  const router = useRouter();
  const onboarding = pathname === "/onboarding";
  const review = !profile.onboarding_completed && (profile.consents_to_review?.length ?? 0) > 0;

  useEffect(() => {
    if (review) return;
    if (!profile.onboarding_completed && !onboarding) router.replace("/onboarding");
    if (profile.onboarding_completed && onboarding) router.replace("/dashboard");
  }, [profile.onboarding_completed, onboarding, review, router]);

  if (review) return <ConsentReview />;
  if (profile.onboarding_completed === onboarding) return <PageLoading label="Redirecting" />;
  return onboarding ? <>{children}</> : <AppShell>{children}</AppShell>;
}

/** Feeds the saved language preference into the translation context. */
function LocaleBridge({ children }: { children: React.ReactNode }) {
  const { profile } = useProfile();
  return <I18nProvider language={profile.preferred_language}>{children}</I18nProvider>;
}

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { status, user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (status === "anonymous") router.replace("/login");
    else if (status === "authenticated" && user && !user.email_verified) router.replace("/verify-email");
  }, [status, user, router]);

  if (status === "unreachable") return <Unreachable />;
  if (status !== "authenticated" || !user?.email_verified) return <PageLoading />;

  // The console has its own frame and needs no health profile, so it skips patient onboarding.
  // This only picks a layout: the server refuses every /admin call from a non-administrator.
  if (user.role === "admin" && (pathname === "/admin" || pathname.startsWith("/admin/"))) {
    return (
      <I18nProvider language="en">
        <AdminShell>{children}</AdminShell>
      </I18nProvider>
    );
  }

  return (
    <ProfileLoader
      fallback={<PageLoading />}
      errorView={(retry) => (
        <div className="mx-auto max-w-md space-y-3 p-8">
          <Alert tone="danger" title="Couldn’t load your profile">
            Check your connection and try again.
          </Alert>
          <Button onClick={retry}>Try again</Button>
        </div>
      )}
    >
      <LocaleBridge>
        <ReminderSync />
        <FeaturesProvider>
          <OnboardingGate>{children}</OnboardingGate>
        </FeaturesProvider>
      </LocaleBridge>
    </ProfileLoader>
  );
}

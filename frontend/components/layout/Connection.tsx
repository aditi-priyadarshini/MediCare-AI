"use client";

import { WifiOff } from "lucide-react";
import { useSyncExternalStore } from "react";
import { Logo } from "@/components/brand";
import { LinkButton } from "@/components/ui/LinkButton";
import { Button } from "@/components/ui/primitives";
import { useAuth } from "@/lib/auth-context";
import { useT } from "@/lib/i18n";

const subscribe = (cb: () => void) => {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
};

/** Says plainly that nothing can be loaded or saved right now. Health data is never kept offline. */
export function OfflineBanner() {
  const { t } = useT();
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  return (
    <div role="status">
      {!online && (
        <p className="flex items-center gap-2 border-b border-line bg-amber-100 px-4 py-2 text-sm font-medium text-ink sm:px-6">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-600" aria-hidden /> {t("net.offline")}
        </p>
      )}
    </div>
  );
}

/** Shown at start-up when the server did not answer, instead of pretending the person is signed out. */
export function Unreachable() {
  const { retry } = useAuth();
  const { t } = useT();
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-4 p-6">
      <Logo />
      <h1 className="mt-4 text-h1 text-navy-900">{t("net.unreachable.title")}</h1>
      <p className="text-ink-soft">{t("net.unreachable.body")}</p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void retry()}>{t("notif.retry")}</Button>
        <LinkButton href="/emergency" variant="secondary">{t("nav.emergency")}</LinkButton>
      </div>
    </main>
  );
}

"use client";

import { CrashScreen } from "@/components/ui/CrashScreen";

/** One broken page keeps the menu and the other pages usable. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <CrashScreen onRetry={reset} code={error.digest} />;
}

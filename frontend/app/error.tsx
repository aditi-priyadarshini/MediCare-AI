"use client";

import { CrashScreen } from "@/components/ui/CrashScreen";

/** For pages outside the signed-in app: sign-in, shared records, policies. */
export default function RootError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="px-4"><CrashScreen onRetry={reset} code={error.digest} /></main>;
}

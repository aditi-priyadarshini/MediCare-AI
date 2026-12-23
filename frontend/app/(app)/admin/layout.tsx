"use client";

import { Alert } from "@/components/ui/primitives";
import { useAuth } from "@/lib/auth-context";

/**
 * Hides the console from non-admins. This is a courtesy: every /admin API call is refused
 * by the server for anyone who is not an administrator, whatever the browser shows.
 */
export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (user?.role !== "admin") {
    return (
      <Alert tone="info" title="Not available">
        This area is for administrators.
      </Alert>
    );
  }
  return (
    <>
      {children}
      <p className="mt-10 border-t border-line pt-4 text-xs text-ink-soft">
        Administrators cannot open patients’ health records. What you do here is written to the audit log.
      </p>
    </>
  );
}

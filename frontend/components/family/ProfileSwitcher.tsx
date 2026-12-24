"use client";

import Link from "next/link";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { personHref, type GrantReceived, type Grants } from "@/lib/family";
import { useFeatures } from "@/lib/features";
import { useAsync } from "@/lib/hooks";

/** The people whose information this account may open now. Empty until the server has answered. */
export function usePeople(): Array<GrantReceived & { patient_id: string }> {
  const on = Boolean(useFeatures().family);
  const grants = useAsync(async () => (on ? api<Grants>("/family/grants") : null), [on]);
  return (grants.data?.received ?? []).filter((g): g is GrantReceived & { patient_id: string } => g.status === "active" && g.patient_id !== null);
}

/** Whose information is on screen, and the way to somebody else's. Links only: access is decided by the server each time. */
export function ProfileSwitcher({ people, current = null }: { people: ReturnType<typeof usePeople>; current?: string | null }) {
  if (people.length === 0) return null;
  const entries = [{ id: null as string | null, name: "You", href: "/dashboard" }, ...people.map((p) => ({ id: p.patient_id, name: p.patient_name, href: personHref(p.patient_id) }))];
  return (
    <nav aria-label="Whose information">
      <ul className="flex flex-wrap gap-2">
        {entries.map(({ id, name, href }) => (
          <li key={id ?? "you"} className="min-w-0 max-w-full">
            <Link
              href={href}
              aria-current={id === current ? "page" : undefined}
              className={cn(
                "flex min-h-control min-w-0 items-center rounded-full border px-4 text-sm font-medium",
                id === current ? "border-teal-700 bg-teal-700 text-white" : "border-line bg-surface text-ink hover:bg-mint-100",
              )}
            >
              <span className="truncate">{name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** For the start page: nothing at all for somebody who looks after nobody. */
export function HomeSwitcher() {
  return <ProfileSwitcher people={usePeople()} />;
}

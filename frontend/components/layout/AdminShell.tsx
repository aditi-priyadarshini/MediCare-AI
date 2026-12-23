"use client";

import { ArrowLeft, LogOut, Menu as MenuIcon } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandMark } from "@/components/brand";
import { Drawer } from "@/components/ui/Drawer";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/cn";
import { ADMIN_GROUPS, ADMIN_PAGES } from "@/lib/nav";

function AdminLinks({ dark = false }: { dark?: boolean }) {
  const pathname = usePathname();
  return (
    <div className="space-y-5">
      {ADMIN_GROUPS.map((group) => (
        <div key={group} role="group" aria-label={group}>
          <p className={cn("px-3 pb-1.5 text-xs font-semibold", dark ? "text-white/70" : "text-ink-soft")}>{group}</p>
          <ul className="space-y-0.5">
            {ADMIN_PAGES.filter((p) => p.group === group).map(({ href, label, icon: Icon }) => {
              const active = pathname === href;
              return (
                <li key={href}>
                  <Link
                    href={href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-[42px] items-center gap-3 rounded-control px-3 text-sm font-medium transition-colors duration-fast",
                      dark
                        ? active ? "bg-white/15 text-white" : "text-white/80 hover:bg-white/10 hover:text-white"
                        : active ? "bg-mint-100 text-brand-900" : "text-ink hover:bg-sunken",
                    )}
                  >
                    <Icon className="h-[18px] w-[18px] shrink-0" aria-hidden /> {label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/**
 * Frame for the administration console. It is deliberately different from the patient app (dark
 * navigation, denser pages) so an administrator always knows which one they are in. It contains no
 * patient health data and no route into any.
 */
export function AdminShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  const current = ADMIN_PAGES.find((p) => p.href === pathname)?.label ?? "Admin console";
  const signOut = () => void logout().then(() => router.replace("/login"));

  return (
    <div className="min-h-screen lg:flex">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-toast focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>

      <aside className="sticky top-0 hidden h-screen w-60 shrink-0 flex-col bg-brand-950 px-3 py-5 text-white lg:flex">
        <div className="flex items-center gap-2.5 px-2">
          <BrandMark light />
          <span className="leading-tight">
            <span className="block text-sm font-semibold">MediCare AI</span>
            <span className="block text-xs text-white/70">Admin console</span>
          </span>
        </div>
        <nav aria-label="Administration" className="mt-7 flex-1 overflow-y-auto">
          <AdminLinks dark />
        </nav>
        <div className="space-y-0.5 border-t border-white/15 pt-3">
          <p className="truncate px-3 pb-1 text-xs text-white/70" title={user?.email}>{user?.email}</p>
          <Link href="/dashboard" className="flex min-h-[42px] items-center gap-3 rounded-control px-3 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white">
            <ArrowLeft className="h-[18px] w-[18px]" aria-hidden /> Patient app
          </Link>
          <button type="button" onClick={signOut} className="flex min-h-[42px] w-full items-center gap-3 rounded-control px-3 text-sm font-medium text-white/80 hover:bg-white/10 hover:text-white">
            <LogOut className="h-[18px] w-[18px]" aria-hidden /> Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-nav flex min-h-14 items-center gap-2 bg-brand-950 pt-[var(--safe-area-inset-top,env(safe-area-inset-top))] px-2 text-white lg:hidden">
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label="Open admin menu"
            onClick={() => setOpen(true)}
            className="flex h-11 w-11 items-center justify-center rounded-control hover:bg-white/10"
          >
            <MenuIcon className="h-5 w-5" aria-hidden />
          </button>
          <p className="min-w-0 truncate text-sm font-semibold">
            <span className="font-normal text-white/70">Admin</span> {current}
          </p>
        </header>
        <main id="main" tabIndex={-1} className="mx-auto w-full min-w-0 max-w-[1320px] flex-1 p-4 sm:p-6 lg:p-8">
          <div key={pathname} className="route-enter">{children}</div>
        </main>
      </div>

      <Drawer open={open} onClose={() => setOpen(false)} title="Admin console" closeLabel="Close" side="left">
        <nav aria-label="Administration">
          <AdminLinks />
        </nav>
        <div className="mt-5 space-y-1 border-t border-line pt-4">
          <p className="truncate px-3 pb-1 text-xs text-ink-soft">{user?.email}</p>
          <Link href="/dashboard" className="flex min-h-control items-center gap-3 rounded-control px-3 text-sm font-medium hover:bg-sunken">
            <ArrowLeft className="h-[18px] w-[18px]" aria-hidden /> Patient app
          </Link>
          <button type="button" onClick={signOut} className="flex min-h-control w-full items-center gap-3 rounded-control px-3 text-sm font-medium hover:bg-sunken">
            <LogOut className="h-[18px] w-[18px]" aria-hidden /> Sign out
          </button>
        </div>
      </Drawer>
    </div>
  );
}

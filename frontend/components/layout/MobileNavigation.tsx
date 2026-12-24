"use client";

import { Accessibility, ChevronDown, LayoutGrid, LogOut } from "lucide-react";
import * as m from "motion/react-m";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ExperienceChoice, PreferenceSwitches, ThemeChoice } from "@/components/settings/PreferenceControls";
import { Drawer } from "@/components/ui/Drawer";
import { VoiceCommandBar } from "@/components/voice/VoiceCommandBar";
import { useAuth } from "@/lib/auth-context";
import { cn } from "@/lib/cn";
import { useFeatures } from "@/lib/features";
import { useT } from "@/lib/i18n";
import { groupedRoutes, isActive, labelText, MOBILE_PRIMARY } from "@/lib/nav";

/** Phone navigation: four primary pages plus "More", a sheet from the bottom with every page as a tile. */
export function MobileNavigation({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useT();
  const pathname = usePathname();
  const features = useFeatures();
  const router = useRouter();
  const { logout } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  const item = "flex min-h-[64px] flex-1 flex-col items-center justify-center gap-1 px-1 text-center text-[0.6875rem] font-medium leading-tight";

  return (
    <>
      <nav
        aria-label={t("nav.quick")}
        className="print:hidden fixed inset-x-0 bottom-0 z-nav flex rounded-t-xl border-t border-line bg-surface shadow-[0_-8px_24px_-12px_rgb(18_42_47/0.18)] pb-[var(--safe-area-inset-bottom,env(safe-area-inset-bottom))] lg:hidden"
      >
        {MOBILE_PRIMARY.map(({ href, icon: Icon, label, shortLabel }) => {
          const active = isActive(pathname, href);
          return (
            <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn(item, active ? "font-semibold text-brand-900" : "text-ink-soft")}>
              <span aria-hidden className={cn("relative flex h-8 w-14 items-center justify-center rounded-full transition-transform duration-fast active:scale-90", active && "text-brand-900")}>
                {/* One pill for all tabs: it slides to the tab that was tapped. */}
                {active && <m.span layoutId="tab-pill" className="absolute inset-0 rounded-full bg-mint-200" />}
                <Icon className="relative h-5 w-5" strokeWidth={active ? 2.4 : 2} />
              </span>
              <span>{labelText(shortLabel ?? label, t)}</span>
            </Link>
          );
        })}
        <button type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} className={cn(item, "text-ink-soft")}>
          <span aria-hidden className="flex h-8 w-14 items-center justify-center">
            <LayoutGrid className="h-5 w-5" />
          </span>
          <span>{t("nav.more")}</span>
        </button>
      </nav>

      <Drawer open={open} onClose={() => setOpen(false)} title={t("nav.moreTitle")} closeLabel={t("nav.close")}>
        <nav aria-label={t("nav.moreTitle")} className="space-y-5">
          {groupedRoutes(isAdmin, features).map((g) => (
            <div key={g.id} role="group" aria-label={labelText(g.label, t)}>
              <p className="eyebrow px-2 pb-1">{labelText(g.label, t)}</p>
              <ul className="grid grid-cols-3 gap-2.5">
                {g.routes.map(({ href, icon: Icon, label }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      aria-current={isActive(pathname, href) ? "page" : undefined}
                      className={cn("flex h-full min-h-[92px] flex-col items-center justify-center gap-2 rounded-card px-1.5 py-3 text-center text-xs font-semibold leading-tight transition duration-fast active:scale-95", isActive(pathname, href) ? "bg-brand-900 text-white" : "bg-sunken text-ink")}
                    >
                      <Icon className={cn("h-6 w-6 shrink-0", isActive(pathname, href) ? "text-teal-500" : "text-teal-700")} aria-hidden />
                      <span className="max-w-full break-words">{labelText(label, t)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <details className="group mt-5 rounded-card bg-sunken px-4">
          <summary className="flex min-h-[52px] cursor-pointer items-center gap-3 text-sm font-semibold text-ink [&::-webkit-details-marker]:hidden">
            <Accessibility className="h-5 w-5 text-teal-700" aria-hidden /> {t("exp.title")}
            <ChevronDown className="ml-auto h-4 w-4 text-ink-soft transition-transform duration-fast group-open:rotate-180" aria-hidden />
          </summary>
          <div className="space-y-4 pb-4 pt-1">
          <ThemeChoice />
          <ExperienceChoice />
          <PreferenceSwitches compact />
          <VoiceCommandBar />
          </div>
        </details>

        <button
          type="button"
          onClick={() => void logout().then(() => router.replace("/login"))}
          className="mt-5 inline-flex min-h-control w-full items-center justify-center gap-2 rounded-lg border border-line px-3 text-sm font-medium hover:bg-mint-100"
        >
          <LogOut className="h-4 w-4" aria-hidden /> {t("nav.signOut")}
        </button>
      </Drawer>
    </>
  );
}

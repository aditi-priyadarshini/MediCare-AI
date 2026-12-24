import { ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { cn } from "@/lib/cn";

/** A place to go to, as a tile big enough for a thumb. */
export function TileLink({ href, icon: Icon, title, text, className }: { href: string; icon: LucideIcon; title: string; text?: string; className?: string }) {
  return (
    <Link href={href} className={cn("group flex min-h-[72px] items-center gap-3.5 rounded-card border border-line bg-surface p-4 shadow-1 transition duration-fast hover:border-teal-700 active:scale-[0.98]", className)}>
      <span aria-hidden className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-mint-100 text-teal-700">
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">{title}</span>
        {text && <span className="mt-0.5 block text-sm text-ink-soft">{text}</span>}
      </span>
      <ChevronRight className="h-4 w-4 shrink-0 text-ink-soft transition-transform duration-fast group-hover:translate-x-0.5" aria-hidden />
    </Link>
  );
}

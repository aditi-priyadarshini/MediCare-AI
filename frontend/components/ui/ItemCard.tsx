import { ChevronRight, type LucideIcon } from "lucide-react";

/** One thing in a list on a phone: the whole card opens it, and its text stays readable to screen readers. */
export function ItemCard({ icon: Icon, title, openLabel, onOpen, children }: { icon: LucideIcon; title: string; openLabel: string; onOpen: () => void; children?: React.ReactNode }) {
  return (
    <li className="relative flex items-start gap-3.5 rounded-lg bg-sunken p-3.5 transition-transform duration-fast active:scale-[0.98]">
      <span aria-hidden className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-mint-200 text-brand-900">
        <Icon className="h-6 w-6" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="break-words font-semibold text-ink">{title}</p>
        {children}
      </div>
      <ChevronRight className="mt-3.5 h-5 w-5 shrink-0 text-ink-soft" aria-hidden />
      <button type="button" aria-label={openLabel} onClick={onOpen} className="absolute inset-0 rounded-lg" />
    </li>
  );
}

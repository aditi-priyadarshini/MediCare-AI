import { cn } from "@/lib/cn";

/** The mark: a rounded medical cross whose lower-left arm opens into a leaf. Decorative; the name is text. */
export function BrandMark({ className, light = false }: { className?: string; light?: boolean }) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden className={cn("h-9 w-9 shrink-0", className)}>
      <rect width="36" height="36" rx="10" className={light ? "fill-white/10" : "fill-brand-900"} />
      <path d="M15 8.5a3 3 0 0 1 6 0V15h6.5a3 3 0 0 1 0 6H21v6.5a3 3 0 0 1-6 0V21h-2.6C9.4 21 7 18.6 7 15.6V15h8V8.5Z" fill="white" />
      <circle cx="27" cy="9" r="2.6" className="fill-teal-500" />
    </svg>
  );
}

export function Logo({ light = false, compact = false }: { light?: boolean; compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <BrandMark light={light} />
      <span className={cn("text-lg font-semibold tracking-tight", light ? "text-white" : "text-navy-900", compact && "sr-only")}>
        MediCare AI
      </span>
    </span>
  );
}

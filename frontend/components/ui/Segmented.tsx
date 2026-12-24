"use client";

import * as m from "motion/react-m";
import { cn } from "@/lib/cn";

/** The look shared by every row of tabs: one white pill that slides to the chosen one. */
export const segmentedRow = "no-scrollbar flex gap-1 overflow-x-auto rounded-full bg-sunken p-1";
export const segmentedItem = (on: boolean) =>
  cn("relative min-h-control flex-1 whitespace-nowrap rounded-full px-1.5 text-[13px] font-semibold sm:px-4 sm:text-sm transition-colors duration-fast", on ? "text-brand-900" : "text-ink-soft hover:text-ink");

/** Put first inside the chosen button; `group` keeps two rows on one page apart. */
export function SegmentedPill({ group }: { group: string }) {
  return <m.span aria-hidden layoutId={`segment-${group}`} className="absolute inset-0 rounded-full border border-line bg-surface shadow-1" transition={{ type: "spring", stiffness: 420, damping: 34 }} />;
}

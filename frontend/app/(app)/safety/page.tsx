"use client";

import { ArrowRight, ArrowLeftRight, ClipboardList, Pill, ScanBarcode, Search, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { SafetyNotice } from "@/components/safety/SafetyNotice";
import { PageHeader } from "@/components/ui/PageHeader";
import { TileLink } from "@/components/ui/TileLink";
import { useAiConnected } from "@/lib/ai-status";

const TOOLS: Array<{ href: string; title: string; text: string; icon: LucideIcon }> = [
  { href: "/safety/lookup", title: "Look up a medicine", text: "See its side effects, and whether it clashes with your list, conditions or allergies.", icon: Search },
  { href: "/safety/alternatives", title: "Compare medicines", text: "Products with the same ingredients, strength and form, with prices where a source has them.", icon: ArrowLeftRight },
  { href: "/safety/report", title: "Note a side effect", text: "Keep a private record of anything you noticed.", icon: ClipboardList },
];

export default function SafetyPage() {
  const ai = useAiConnected();
  return (
    <div className="space-y-6">
      <PageHeader className="mb-0 lg:mb-0" title="Safety Checker" description="Check what you take, or a medicine you are thinking about." />

      <Link href="/safety/medicines" className="group flex flex-wrap items-center gap-5 rounded-card bg-brand-900 p-6 text-white shadow-1 hover:bg-brand-800 sm:p-8">
        <Pill className="h-8 w-8 shrink-0 text-teal-500" aria-hidden />
        <span className="min-w-0 flex-1 basis-64">
          <span className="block text-h2">Check everything I take</span>
          <span className="mt-1 block max-w-[60ch] text-base text-white/80">Your current medicines against each other, your allergies, your conditions and your age.</span>
        </span>
        <span className="inline-flex items-center gap-2 text-sm font-semibold">Open the check <ArrowRight className="h-4 w-4" aria-hidden /></span>
      </Link>

      <Link href="/safety/authenticity" className="group flex items-center gap-4 rounded-card bg-mint-200 p-5 text-brand-900 shadow-1 transition duration-fast active:scale-[0.98] sm:p-6">
        <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-brand-900 text-teal-500"><ScanBarcode className="h-7 w-7" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-h3">Is this pack genuine?</span>
          <span className="mt-0.5 block text-sm">Scan the code on the box: expiry date, batch, and what to compare.</span>
        </span>
        <ArrowRight className="h-5 w-5 shrink-0 transition-transform duration-fast group-hover:translate-x-1" aria-hidden />
      </Link>

      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {TOOLS.map((tool) => (
          <li key={tool.href}><TileLink {...tool} className="h-full" /></li>
        ))}
        {ai && (
          <li>
            <Link href="/safety/ai" className="group flex h-full min-h-[72px] items-center gap-3.5 rounded-card !bg-lavender-100 p-4 shadow-1 transition duration-fast active:scale-[0.98]">
              <Sparkles className="h-6 w-6 shrink-0 text-lavender-700" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">Ask the AI about medicines</span>
                <span className="mt-0.5 block text-sm text-ink">Two medicines together, food and drink, or a photo of a pack. Written by AI, so check before you act.</span>
              </span>
            </Link>
          </li>
        )}
      </ul>

      <SafetyNotice ai={ai} />
    </div>
  );
}

"use client";

import { ArrowRight, ArrowLeftRight, ClipboardList, PackageCheck, Pill, Search, Sparkles, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { SafetyNotice } from "@/components/safety/SafetyNotice";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAiConnected } from "@/lib/ai-status";

const TOOLS: Array<{ href: string; title: string; text: string; icon: LucideIcon }> = [
  { href: "/safety/lookup", title: "Look up a medicine", text: "See its side effects, and whether it clashes with your list, conditions or allergies.", icon: Search },
  { href: "/safety/alternatives", title: "Compare medicines", text: "Products with the same ingredients, strength and form, with prices where a source has them.", icon: ArrowLeftRight },
  { href: "/safety/report", title: "Note a side effect", text: "Keep a private record of anything you noticed.", icon: ClipboardList },
  { href: "/safety/authenticity", title: "Is this pack genuine?", text: "What a barcode or lot number can and cannot tell you.", icon: PackageCheck },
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

      <ul className="divide-y divide-line overflow-hidden rounded-card border border-line bg-surface shadow-1">
        {TOOLS.map(({ href, title, text, icon: Icon }) => (
          <li key={href}>
            <Link href={href} className="group flex items-center gap-4 p-4 hover:bg-sunken sm:px-6 sm:py-5">
              <Icon className="h-5 w-5 shrink-0 text-teal-700" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">{title}</span>
                <span className="mt-0.5 block text-sm text-ink-soft">{text}</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-ink-soft group-hover:text-teal-700" aria-hidden />
            </Link>
          </li>
        ))}
        {ai && (
          <li className="bg-lavender-100">
            <Link href="/safety/ai" className="group flex items-center gap-4 p-4 sm:px-6 sm:py-5">
              <Sparkles className="h-5 w-5 shrink-0 text-lavender-700" aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold text-ink">Ask the AI about medicines</span>
                <span className="mt-0.5 block text-sm text-ink">Two medicines together, food and drink, or a photo of a pack. Written by AI, so check before you act.</span>
              </span>
              <ArrowRight className="h-4 w-4 shrink-0 text-lavender-700" aria-hidden />
            </Link>
          </li>
        )}
      </ul>

      <SafetyNotice ai={ai} />
    </div>
  );
}

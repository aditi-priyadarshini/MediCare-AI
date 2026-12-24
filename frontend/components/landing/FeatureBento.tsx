"use client";

import { BookOpenCheck, Clock, Link2, Siren } from "lucide-react";
import * as m from "motion/react-m";
import { Reveal } from "@/components/motion/Reveal";
import { cn } from "@/lib/cn";

/** Pictures for the cards. Decorative: no values, names or claims that the text does not make. */
function Languages() {
  return (
    <div className="flex w-full flex-wrap items-baseline justify-center gap-x-6 gap-y-1 font-semibold text-white">
      {[["नमस्ते", "hi", "text-6xl sm:text-7xl"], ["ନମସ୍କାର", "or", "text-5xl text-teal-500 sm:text-6xl"], ["Hello", "en", "text-4xl text-white/80 sm:text-5xl"]].map(([word, lang, cls], i) => (
        <m.span key={lang} lang={lang} className={cn("leading-snug", cls)} initial={{ y: 40 + 20 * i }} whileInView={{ y: 0 }} viewport={{ once: true }} transition={{ type: "spring", stiffness: 90, damping: 13, delay: 0.1 * i }}>{word}</m.span>
      ))}
    </div>
  );
}

const PLACES = [[52, 40, 0], [118, 74, 1], [186, 34, 0], [206, 104, 1], [78, 112, 0]] as const;
function Nearby() {
  return (
    <svg viewBox="0 0 240 140" className="h-full w-full" fill="none">
      <path d="M-10 60 C 60 20, 90 110, 250 70 M70 -10 C 60 60, 110 90, 96 150 M176 -10 C 150 50, 190 90, 168 150" className="stroke-line-strong/40" strokeWidth="7" strokeLinecap="round" />
      {PLACES.map(([x, y, hospital], i) => (
        <m.g key={x} initial={{ y: -22 }} whileInView={{ y: 0 }} viewport={{ once: true }} transition={{ type: "spring", stiffness: 260, damping: 12, delay: 0.09 * i }}>
          <circle cx={x} cy={y} r="13" className={hospital ? "fill-danger-700" : "fill-teal-700"} />
          <path d={`M${x} ${y - 6}v12M${x - 6} ${y}h12`} className="stroke-surface" strokeWidth="3" strokeLinecap="round" />
        </m.g>
      ))}
    </svg>
  );
}

function Comfort() {
  return (
    <div className="flex h-36 w-full max-w-sm overflow-hidden rounded-card shadow-2">
      <span className="day flex flex-1 items-center justify-center bg-surface text-3xl font-semibold text-ink">Aa</span>
      <span className="night flex flex-1 items-center justify-center bg-canvas text-6xl font-semibold text-ink">Aa</span>
    </div>
  );
}

function Sources() {
  return (
    <div className="flex w-full items-center justify-center gap-3">
      <span className="h-14 w-7 rotate-45 rounded-full bg-gradient-to-b from-teal-700 from-50% to-surface to-50% shadow-2" />
      <span className="h-0.5 w-10 bg-line-strong/50" />
      <span className="flex h-14 w-14 items-center justify-center rounded-control bg-surface text-teal-700 shadow-2"><BookOpenCheck className="h-6 w-6" /></span>
    </div>
  );
}

function PrivateLink() {
  return (
    <div className="flex w-full max-w-sm items-center gap-3 rounded-lg border border-line bg-surface p-3.5 text-sm text-ink shadow-2">
      <Link2 className="h-5 w-5 shrink-0 text-teal-700" />
      <span className="h-2.5 flex-1 rounded-full bg-line" />
      <span className="flex items-center gap-1.5 rounded-full bg-amber-100 px-2.5 py-1 text-xs font-medium text-amber-600"><Clock className="h-3.5 w-3.5" /> Expires</span>
    </div>
  );
}

const FEATURES = [
  { art: <Languages />, wide: true, dark: true, title: "In your language", body: "Use it in Hindi, Odia or English. The translations are made by machine, and some pages are still in English." },
  { art: <Sources />, wide: false, dark: false, title: "Medicine notes with sources", body: "Passages from official labels about the medicines on your list, each with its source and date. When nothing is known, the page says so." },
  { art: <Nearby />, wide: false, dark: false, title: "Help near you", body: "Find pharmacies and hospitals around you, from OpenStreetMap. Your location is used for that search and not stored." },
  { art: <PrivateLink />, wide: true, dark: false, title: "A link for your doctor", body: "Share only the sections you pick. The link expires, and you can turn it off at any time." },
  { art: <Comfort />, wide: true, dark: false, title: "Easy on the eyes", body: "Dark mode, larger text, high contrast and an easy-read layout with bigger buttons." },
  { art: <Siren className="h-24 w-24 text-white" strokeWidth={1.4} />, wide: false, dark: false, alert: true, title: "Emergency help first", body: "First steps and the number 112, without signing in. You make the call." },
];

/** Uneven grid of features. Layout idea: bento grids on 21st.dev (@my/bento-grid, @kokonutd/bento-grid). */
export function FeatureBento() {
  return (
    <ul className="mt-12 grid gap-4 md:grid-cols-5">
      {FEATURES.map((f, i) => (
        <li key={f.title} className={f.wide ? "md:col-span-3" : "md:col-span-2"}>
          <Reveal delay={(i % 2) * 0.08} className="h-full">
            <div className={cn("flex h-full flex-col overflow-hidden rounded-xl p-6 sm:p-7", f.alert ? "bg-danger-700 text-white" : f.dark ? "bg-brand-900 text-white" : "bg-sunken")}>
              <div aria-hidden className="flex h-44 items-center justify-center">{f.art}</div>
              <h3 className={cn("mt-6 text-h2", !f.dark && !f.alert && "text-navy-900")}>{f.title}</h3>
              <p className={cn("mt-2 max-w-[52ch] text-base", f.alert ? "text-white" : f.dark ? "text-white/85" : "text-ink-soft")}>{f.body}</p>
            </div>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}

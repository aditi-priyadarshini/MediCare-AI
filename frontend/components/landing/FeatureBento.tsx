"use client";

import { BellRing, BookOpenCheck, Clock, Link2 } from "lucide-react";
import * as m from "motion/react-m";
import { Reveal } from "@/components/motion/Reveal";
import { cn } from "@/lib/cn";

/** Pictures for the cards. Decorative: no values, names or claims that the text does not make. */
function Reminders() {
  return (
    <div className="flex w-full flex-col gap-2.5">
      {["8:00 am", "2:00 pm", "9:00 pm"].map((time, i) => (
        <m.div key={time} initial={{ x: 36 * (i + 1) }} whileInView={{ x: 14 * i }} viewport={{ once: true }} transition={{ type: "spring", stiffness: 110, damping: 16, delay: 0.12 * i }} className="flex w-[85%] items-center gap-3 rounded-lg bg-white/10 px-4 py-3 text-sm text-white">
          <BellRing className="h-4 w-4 text-teal-500" /> Medicine time <span className="ml-auto text-white/75 tnum">{time}</span>
        </m.div>
      ))}
    </div>
  );
}

function Trend() {
  return (
    <svg viewBox="0 0 240 96" className="h-full w-full" fill="none">
      <rect x="0" y="30" width="240" height="40" rx="6" className="fill-mint-200/60" />
      <m.path d="M8 84 C 40 80, 52 40, 88 46 S 140 66, 168 48 S 214 40, 232 44" className="stroke-teal-700" strokeWidth="3.5" strokeLinecap="round" initial={{ pathLength: 0.35 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 1.1, ease: "easeOut" }} />
      {[[88, 46], [168, 48], [232, 44]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="5" className="fill-surface stroke-teal-700" strokeWidth="3" />)}
    </svg>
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
  { art: <Reminders />, wide: true, dark: true, title: "A day you can follow", body: "Doses appear in the order you take them, with reminders and refill warnings. A dose is marked taken only when you say so." },
  { art: <Trend />, wide: false, dark: false, title: "Reports that stay readable", body: "Upload a report or type the values. Results are compared with the range printed on your own report, and trends appear once there are two or more." },
  { art: <Sources />, wide: false, dark: false, title: "Medicine checks with sources", body: "Checks run against your medicines, allergies and conditions. Each finding names its source, and when nothing is known the page says so." },
  { art: <PrivateLink />, wide: true, dark: false, title: "Sharing you control", body: "Send a doctor or relative a private link to the sections you pick. It expires, and you can turn it off at any time." },
];

/** Uneven grid of features. Layout idea: bento grids on 21st.dev (@my/bento-grid, @kokonutd/bento-grid). */
export function FeatureBento() {
  return (
    <ul className="mt-12 grid gap-4 md:grid-cols-5">
      {FEATURES.map((f, i) => (
        <li key={f.title} className={f.wide ? "md:col-span-3" : "md:col-span-2"}>
          <Reveal delay={(i % 2) * 0.08} className="h-full">
            <div className={cn("flex h-full flex-col overflow-hidden rounded-xl p-6 sm:p-7", f.dark ? "bg-brand-900 text-white" : "bg-sunken")}>
              <div aria-hidden className="flex h-44 items-center justify-center">{f.art}</div>
              <h3 className={cn("mt-6 text-h2", !f.dark && "text-navy-900")}>{f.title}</h3>
              <p className={cn("mt-2 max-w-[52ch] text-base", f.dark ? "text-white/85" : "text-ink-soft")}>{f.body}</p>
            </div>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}

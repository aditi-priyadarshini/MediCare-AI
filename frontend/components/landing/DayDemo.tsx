"use client";

import { Check, FileText } from "lucide-react";
import { useEffect, useState } from "react";
import { Odometer } from "@/components/motion/Odometer";
import { cn } from "@/lib/cn";

/** Sample rows for the illustration only. The figure is captioned as an example with made-up data. */
const SAMPLE_DAY = [
  { time: "8:00 am", name: "Morning tablet", waiting: "Due now", done: "Taken at 8:05 am" },
  { time: "2:00 pm", name: "After-lunch tablet", waiting: "Due now", done: "Taken at 2:03 pm" },
  { time: "9:00 pm", name: "Night tablet", waiting: "Later today", done: "" },
] as const;

/** The day moves on once: the second dose is ticked and the count rolls from 1 to 2. Then it rests. */
export function DayDemo() {
  const [taken, setTaken] = useState(1);
  useEffect(() => {
    const timer = setTimeout(() => setTaken(2), 1800);
    return () => clearTimeout(timer);
  }, []);
  return (
    <figure className="relative isolate mx-auto w-full max-w-md">
      <div aria-hidden className="absolute -inset-x-6 -bottom-8 top-10 -z-10 rounded-xl bg-mint-200/70" />
      <div aria-hidden className="overflow-hidden rounded-xl border border-line bg-surface shadow-3">
        <div className="flex items-center justify-between bg-brand-900 px-6 py-5 text-white sm:px-7">
          <div>
            <p className="text-h2">Today</p>
            <p className="mt-0.5 text-sm text-white/80">Example</p>
          </div>
          <p className="flex items-baseline text-4xl font-semibold tracking-tight">
            <Odometer value={taken} />
            <span className="text-xl font-medium text-white/75">/3</span>
          </p>
        </div>
        <div className="p-6 sm:p-7">
          <ul>
            {SAMPLE_DAY.map((d, i) => {
              const done = i < taken;
              return (
                <li key={d.time} className="relative pb-6 pl-8 last:pb-0">
                  {i < SAMPLE_DAY.length - 1 && (
                    <span className="absolute bottom-0 left-[7px] top-5 w-0.5 bg-line">
                      <span className={cn("block h-full origin-top bg-teal-700 transition-transform duration-500 ease-out", i < taken - 1 ? "scale-y-100" : "scale-y-0")} />
                    </span>
                  )}
                  <span className={cn("absolute left-0 top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 text-white transition-colors duration-slow", done ? "border-teal-700 bg-teal-700" : i === taken ? "border-teal-700 bg-surface" : "border-line-strong bg-surface")}>
                    {done && <Check className="tick-in h-3 w-3" strokeWidth={3} />}
                  </span>
                  <p className="text-sm font-medium text-ink-soft tnum">{d.time}</p>
                  <p className="font-semibold text-ink">{d.name}</p>
                  <p className="text-sm text-ink-soft">{done ? d.done : d.waiting}</p>
                </li>
              );
            })}
          </ul>
          <div className="mt-6 flex items-center gap-3 rounded-lg bg-sunken p-4">
            <FileText className="h-5 w-5 text-teal-700" />
            <p className="text-sm text-ink">Blood test report added to your records</p>
          </div>
        </div>
      </div>
      <figcaption className="mt-12 text-center text-xs text-ink-soft">Example of the Today view with made-up data.</figcaption>
    </figure>
  );
}

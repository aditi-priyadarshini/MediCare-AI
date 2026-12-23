import { AlarmClock, Check, FileText, FlaskConical, HeartHandshake, MapPin, ShieldAlert, Siren, Smartphone, Sparkles } from "lucide-react";
import Link from "next/link";
import { BrandMark, Logo } from "@/components/brand";
import { LandingActions } from "@/components/landing/LandingActions";

/** Sample rows for the illustration only. The figure is captioned as an example with made-up data. */
const SAMPLE_DAY = [
  { time: "8:00 am", name: "Morning tablet", note: "Taken at 8:05 am", state: "done" },
  { time: "2:00 pm", name: "After-lunch tablet", note: "Due now", state: "now" },
  { time: "9:00 pm", name: "Night tablet", note: "Later today", state: "later" },
] as const;

function DayIllustration() {
  return (
    <figure className="relative mx-auto w-full max-w-md">
      <div aria-hidden className="absolute -inset-x-6 -bottom-8 top-10 -z-10 rounded-xl bg-mint-200/70" />
      <div aria-hidden className="rounded-xl border border-line bg-surface p-6 shadow-3 sm:p-7">
        <div className="flex items-center justify-between">
          <p className="text-h2 text-navy-900">Today</p>
          <span className="rounded-full bg-sunken px-3 py-1 text-xs font-medium text-ink-soft">Example</span>
        </div>
        <ul className="mt-5">
          {SAMPLE_DAY.map((d, i) => (
            <li key={d.time} className="relative pb-6 pl-8 last:pb-0">
              {i < SAMPLE_DAY.length - 1 && <span className="absolute bottom-0 left-[7px] top-5 w-0.5 bg-line" />}
              <span className={`absolute left-0 top-1 flex h-4 w-4 items-center justify-center rounded-full border-2 text-white ${d.state === "done" ? "border-teal-700 bg-teal-700" : d.state === "now" ? "border-teal-700 bg-surface" : "border-line-strong bg-surface"}`}>
                {d.state === "done" && <Check className="h-3 w-3" strokeWidth={3} />}
              </span>
              <p className="text-sm font-medium text-ink-soft tnum">{d.time}</p>
              <p className="font-semibold text-ink">{d.name}</p>
              <p className="text-sm text-ink-soft">{d.note}</p>
            </li>
          ))}
        </ul>
        <div className="mt-6 flex items-center gap-3 rounded-lg bg-sunken p-4">
          <FileText className="h-5 w-5 text-teal-700" />
          <p className="text-sm text-ink">Blood test report added to your records</p>
        </div>
      </div>
      <figcaption className="mt-12 text-center text-xs text-ink-soft">Example of the Today view with made-up data.</figcaption>
    </figure>
  );
}

const FEATURES = [
  { icon: AlarmClock, title: "A day you can follow", body: "Doses appear in the order you take them, with reminders and refill warnings. A dose is marked taken only when you say so." },
  { icon: FlaskConical, title: "Reports that stay readable", body: "Upload a report or type the values. Results are compared with the range printed on your own report, and trends appear once there are two or more." },
  { icon: ShieldAlert, title: "Medicine checks with sources", body: "Checks run against your medicines, allergies and conditions. Each finding names its source, and when nothing is known the page says so." },
  { icon: HeartHandshake, title: "Sharing you control", body: "Send a doctor or relative a private link to the sections you pick. It expires, and you can turn it off at any time." },
] as const;

const ALSO = [
  { icon: MapPin, text: "Look up doctors and pharmacies and send an appointment request" },
  { icon: Siren, text: "Emergency numbers and first steps, without signing in" },
  { icon: Smartphone, text: "Easy-read mode, larger text, high contrast and voice input" },
] as const;

const LIMITS = [
  ["Is this medical advice?", "No. MediCare AI helps you keep and understand your own information. It does not diagnose, prescribe or replace a doctor or pharmacist."],
  ["What does the assistant use?", "Only the kinds of record you switch on for a chat, and a library of sourced material. When it has no evidence it tells you, and it can be wrong, so check with a professional."],
  ["Will it call an ambulance?", "No. The emergency page shows numbers and steps, and you make the call. In India, dial 112."],
  ["Who can see my records?", "Only you, unless you create a share link. Administrators of this site cannot open health records in the admin console."],
] as const;

export function Landing() {
  return (
    <div className="min-h-screen bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-toast focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <header className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-4 sm:px-8">
        <Link href="/" className="rounded-control"><Logo /></Link>
        <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
          <LandingActions place="nav" />
        </nav>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="mx-auto grid max-w-[1200px] items-center gap-14 px-4 pb-20 pt-10 sm:px-8 lg:grid-cols-[1.1fr_1fr] lg:gap-16 lg:pb-28 lg:pt-16">
          <div>
            <h1 className="max-w-[14ch] text-hero text-navy-900">Your medicines and reports, finally in one place</h1>
            <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-ink-soft">
              See what to take today, keep every report together, and walk into an appointment with your history ready. Available in English, हिन्दी and ଓଡ଼ିଆ.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LandingActions place="hero" />
            </div>
            <p className="mt-6 max-w-[52ch] rounded-lg bg-amber-100 px-4 py-3 text-sm text-ink">
              This is a demonstration build. Please use made-up details, not real medical records.
            </p>
          </div>
          <DayIllustration />
        </section>

        <section aria-labelledby="does" className="border-y border-line bg-surface">
          <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-8 lg:py-24">
            <h2 id="does" className="max-w-[20ch] text-display text-navy-900">Built around an ordinary day of looking after yourself</h2>
            <dl className="mt-12 grid gap-x-16 gap-y-10 md:grid-cols-2">
              {FEATURES.map(({ icon: Icon, title, body }) => (
                <div key={title} className="grid grid-cols-[auto_1fr] content-start gap-x-4">
                  <Icon className="mt-0.5 h-6 w-6 text-teal-700" aria-hidden />
                  <dt className="text-h3 text-navy-900">{title}</dt>
                  <dd className="col-start-2 mt-1.5 max-w-[48ch] text-base text-ink-soft">{body}</dd>
                </div>
              ))}
            </dl>
            <ul className="mt-14 grid gap-4 border-t border-line pt-8 md:grid-cols-3">
              {ALSO.map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-3 text-sm text-ink">
                  <Icon className="h-5 w-5 shrink-0 text-ink-soft" aria-hidden /> {text}
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section aria-labelledby="ai" className="mx-auto grid max-w-[1200px] gap-10 px-4 py-16 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:py-24">
          <div className="rounded-xl bg-lavender-100 p-7 sm:p-10 lg:self-start">
            <Sparkles className="h-7 w-7 text-lavender-700" aria-hidden />
            <h2 id="ai" className="mt-4 text-display text-navy-900">An assistant that shows where answers come from</h2>
            <p className="mt-4 text-base text-ink">
              Ask in your own words about your medicines or a report. Anything written by AI is on a lavender background like this one, so you always know what you are reading.
            </p>
          </div>
          <div>
            <h2 className="text-h2 text-navy-900">Good to know before you start</h2>
            <div className="mt-4 divide-y divide-line border-y border-line">
              {LIMITS.map(([q, a]) => (
                <details key={q} className="group">
                  <summary className="flex min-h-[56px] cursor-pointer items-center justify-between gap-4 py-3 text-base font-semibold text-ink [&::-webkit-details-marker]:hidden">
                    {q}
                    <span aria-hidden className="text-xl font-normal text-ink-soft transition-transform duration-fast group-open:rotate-45">+</span>
                  </summary>
                  <p className="max-w-[60ch] pb-5 text-base text-ink-soft">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>
      </main>

      <footer className="bg-brand-950 text-white">
        <div className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-10 sm:px-8 md:flex-row md:items-center md:justify-between">
          <div className="flex max-w-xl items-start gap-3">
            <BrandMark light />
            <p className="text-sm text-white/80">
              MediCare AI is an academic demonstration. It is not approved as a medical device, and its clinical content has not been reviewed for real-world use.
            </p>
          </div>
          <Link href="/emergency" className="inline-flex min-h-control items-center gap-2 text-sm font-semibold underline">
            <Siren className="h-4 w-4" aria-hidden /> Emergency help
          </Link>
        </div>
      </footer>
    </div>
  );
}

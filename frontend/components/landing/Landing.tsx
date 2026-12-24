import { MapPin, Siren, Smartphone, Sparkles } from "lucide-react";
import Link from "next/link";
import { BrandMark, Logo } from "@/components/brand";
import { DayDemo } from "@/components/landing/DayDemo";
import { FeatureBento } from "@/components/landing/FeatureBento";
import { LandingActions } from "@/components/landing/LandingActions";
import { MotionRoot } from "@/components/motion/MotionRoot";
import { Reveal } from "@/components/motion/Reveal";
import { SmoothScroll } from "@/components/motion/SmoothScroll";

const HEADLINE = "Your medicines and reports, finally in one place";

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
    <MotionRoot>
    <SmoothScroll />
    <div className="min-h-screen overflow-x-clip bg-canvas">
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
            <h1 className="max-w-[14ch] text-hero text-navy-900">
              {HEADLINE.split(" ").map((word, i) => (
                <span key={i}><span className="word-in" style={{ animationDelay: `${i * 45}ms` }}>{word}</span> </span>
              ))}
            </h1>
            <p className="mt-6 max-w-[52ch] text-lg leading-relaxed text-ink-soft">
              See what to take today, keep every report together, and walk into an appointment with your history ready. Available in English, हिन्दी and ଓଡ଼ିଆ.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <LandingActions place="hero" />
            </div>
            <p className="mt-6 max-w-[52ch] rounded-lg bg-amber-100 px-4 py-3 text-sm text-ink">
              Your records stay private to you, and you decide who else can see them.
            </p>
          </div>
          <DayDemo />
        </section>

        <section aria-labelledby="does" className="border-y border-line bg-surface">
          <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-8 lg:py-24">
            <h2 id="does" className="max-w-[20ch] text-display text-navy-900">Built around an ordinary day of looking after yourself</h2>
            <FeatureBento />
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
          <Reveal className="rounded-xl bg-lavender-100 p-7 sm:p-10 lg:self-start">
            <Sparkles className="h-7 w-7 text-lavender-700" aria-hidden />
            <h2 id="ai" className="mt-4 text-display text-navy-900">An assistant that shows where answers come from</h2>
            <p className="mt-4 text-base text-ink">
              Ask in your own words about your medicines or a report. Anything written by AI is on a lavender background like this one, so you always know what you are reading.
            </p>
          </Reveal>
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
              MediCare AI is not a medical device and does not replace a doctor or pharmacist. In an emergency, call 112.
            </p>
          </div>
          <nav aria-label="More" className="flex flex-wrap items-center gap-x-5 text-sm font-semibold">
            <Link href="/privacy" className="inline-flex min-h-control items-center underline">Privacy</Link>
            <Link href="/terms" className="inline-flex min-h-control items-center underline">Terms</Link>
            <Link href="/emergency" className="inline-flex min-h-control items-center gap-2 underline">
              <Siren className="h-4 w-4" aria-hidden /> Emergency help
            </Link>
          </nav>
        </div>
      </footer>
    </div>
    </MotionRoot>
  );
}

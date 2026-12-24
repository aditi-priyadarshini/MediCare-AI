import { Siren, Sparkles } from "lucide-react";
import Link from "next/link";
import { BrandMark, Logo } from "@/components/brand";
import { DayStory } from "@/components/landing/DayStory";
import { FeatureBento } from "@/components/landing/FeatureBento";
import { LandingActions } from "@/components/landing/LandingActions";
import { MotionRoot } from "@/components/motion/MotionRoot";
import { Reveal } from "@/components/motion/Reveal";
import { SmoothScroll } from "@/components/motion/SmoothScroll";

const HEADLINE = "Your medicines, hour by hour";

const LIMITS = [
  ["Is this medical advice?", "No. MediCare AI helps you keep and understand your own information. It does not diagnose, prescribe or replace a doctor or pharmacist."],
  ["What does the assistant use?", "Only the kinds of record you switch on for a chat, and a library of sourced material. When it has no evidence it tells you, and it can be wrong, so check with a professional."],
  ["Will it call an ambulance?", "No. The emergency page shows numbers and steps, and you make the call. In India, dial 112."],
  ["Who can see my records?", "Only you, and the people you choose to share with. Administrators of this site cannot open health records in the admin console."],
] as const;

export function Landing() {
  return (
    <MotionRoot>
    <SmoothScroll />
    <div className="min-h-screen overflow-x-clip bg-canvas">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-toast focus:rounded focus:bg-surface focus:px-3 focus:py-2">
        Skip to content
      </a>
      <main id="main" tabIndex={-1}>
        <DayStory
          header={
            <header className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-4 py-4 sm:px-8">
              <Link href="/" className="rounded-control"><Logo light /></Link>
              <nav aria-label="Account" className="flex items-center gap-1 sm:gap-2">
                <LandingActions place="nav" />
              </nav>
            </header>
          }
          intro={
            <>
              <h1 className="max-w-[9ch] text-[clamp(3rem,1.6rem+6vw,6.25rem)] font-[680] leading-[0.98] tracking-[-0.045em] text-navy-900">
                {HEADLINE.split(" ").map((word, i) => (
                  <span key={i}><span className="word-in" style={{ animationDelay: `${i * 70}ms` }}>{word}</span> </span>
                ))}
              </h1>
              <p className="mt-7 max-w-[44ch] text-lg leading-relaxed text-ink">
                MediCare AI reminds you of every dose, keeps your reports together and lets family help. In English, हिन्दी and ଓଡ଼ିଆ.
              </p>
              <div className="mt-9 flex flex-wrap gap-3">
                <LandingActions place="hero" />
              </div>
              <p className="mt-6 text-sm text-ink-soft">Private to you. No advertising.</p>
            </>
          }
        />

        <section aria-labelledby="does" className="border-y border-line bg-surface">
          <div className="mx-auto max-w-[1200px] px-4 py-16 sm:px-8 lg:py-24">
            <h2 id="does" className="max-w-[34ch] text-display text-navy-900">And the details that make it yours</h2>
            <FeatureBento />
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

        <section aria-labelledby="start" className="night bg-brand-900">
          <div className="mx-auto flex max-w-[1200px] flex-col items-start gap-8 px-4 py-20 sm:px-8 lg:flex-row lg:items-end lg:justify-between lg:py-28">
            <h2 id="start" className="max-w-[12ch] text-[clamp(2.5rem,1.5rem+4vw,4.75rem)] font-[680] leading-none tracking-[-0.04em] text-navy-900">Start with your next dose</h2>
            <div className="flex flex-wrap gap-3"><LandingActions place="hero" /></div>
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

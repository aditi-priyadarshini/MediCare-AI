import Link from "next/link";
import { AskDemo } from "@/components/landing/AskDemo";
import { DayStory } from "@/components/landing/DayStory";
import { FeedbackSection } from "@/components/landing/feedback/FeedbackSection";
import { LandingActions } from "@/components/landing/LandingActions";
import { LandingRoot } from "@/components/landing/LandingRoot";
import { LandingVideo } from "@/components/landing/LandingVideo";
import { NavLinks } from "@/components/landing/NavLinks";
import { Waitlist } from "@/components/landing/Waitlist";
import { Words } from "@/components/landing/Words";
import { SmoothScroll } from "@/components/motion/SmoothScroll";
import "./landing.css";

const DETAILS = [
  ["Let someone close keep an eye", "Choose a family member and exactly what they may see. You can look up when they looked, and stop it at any time."],
  ["Check the pack in your hand", "Point the camera at the code on the box for its expiry date and batch. That cannot prove a medicine is genuine, and the app tells you so."],
  ["Help near you", "Pharmacies and hospitals from OpenStreetMap. Your location is used for that search and not stored."],
  ["Ready for the doctor", "One sheet for the visit, with your medicines, results and questions."],
  ["Readings from home", "Weight, blood pressure and pulse over time."],
] as const;

const LIMITS = [
  ["Is this medical advice?", "No. MediCare AI helps you keep and understand your own information. It does not diagnose, prescribe or replace a doctor or pharmacist."],
  ["What does the assistant use?", "Only the kinds of record you switch on for a chat, and a library of sourced material. When it has no evidence it tells you, and it can be wrong, so check with a professional."],
  ["Will it call an ambulance?", "No. The emergency page shows numbers and steps, and you make the call. In India, dial 112."],
  ["Who can see my records?", "Only you, and the people you choose to share with. Administrators of this site cannot open health records in the admin console."],
] as const;

/** The public front page. Everything is in the text; the motion (landing-motion.ts) is added on top of it. */
export function Landing() {
  return (
    <LandingRoot>
      <SmoothScroll />
      <a href="#main" className="skip">Skip to content</a>
      <header className="nav">
        <Link className="logo" href="/">
          <svg viewBox="0 0 36 36" aria-hidden="true"><rect width="36" height="36" rx="10" fill="#157873" /><path d="M15 8.5a3 3 0 0 1 6 0V15h6.5a3 3 0 0 1 0 6H21v6.5a3 3 0 0 1-6 0V21h-2.6C9.4 21 7 18.6 7 15.6V15h8V8.5Z" fill="#fff" /><circle cx="27" cy="9" r="2.6" fill="#38bfa7" /></svg>
          MediCare AI
        </Link>
        <NavLinks />
        <nav aria-label="Account" className="account"><LandingActions place="nav" /></nav>
      </header>

      <main id="main" tabIndex={-1}>
        <section className="hero" aria-labelledby="title">
          <canvas data-pills aria-hidden="true" />
          <div className="hero-in">
            <h1 id="title"><Words text="Your medicines, hour by hour" /></h1>
            <p className="sub">
              MediCare AI reminds you of every dose, keeps your reports together and lets family help. In English, <span lang="hi">हिन्दी</span> and <span lang="or">ଓଡ଼ିଆ</span>.
            </p>
            <div className="cta"><LandingActions place="hero" /></div>
            <p className="fine">Private to you. No advertising.</p>
            <p className="fine"><a href="#video">Watch the two-minute video</a></p>
            <p className="fine">Already tried it? <a href="#feedback">Tell us how it went</a></p>
          </div>
        </section>

        <DayStory />

        <section id="video" className="film" aria-labelledby="film">
          <h2 id="film" data-words><Words text="One day with it, in two minutes" /></h2>
          <LandingVideo />
        </section>

        <section className="ask" aria-labelledby="ai">
          <div className="in two">
            <div>
              <h2 id="ai" data-words><Words text="An assistant that shows where answers come from" /></h2>
              <p className="lead">Tap a number in the answer to see the record behind it. The assistant reads only what you switch on, and says so when it finds nothing.</p>
            </div>
            <AskDemo />
          </div>
        </section>

        <section className="more" id="features" aria-labelledby="does">
          <div className="in">
            <h2 id="does" data-words><Words text="And the details that make it yours" /></h2>
            <div className="tiles">
              <article className="t-scan" data-rise data-play>
                <div className="art" aria-hidden="true">
                  <div className="paper"><i /><i /><i /><i /><i /><span /></div>
                  <div className="fill"><span className="eg">Example</span><p>Haemoglobin<b>13.2</b></p><p>TSH<b>2.1</b></p><p>LDL<b>96</b></p></div>
                </div>
                <h3>Snap a report. The form fills itself.</h3>
                <p>Photograph a lab report and check what was read. Nothing is saved until you press Save.</p>
              </article>
              <article className="t-lang" data-rise data-play>
                <div className="art" aria-hidden="true"><b>Hello</b><b lang="hi">नमस्ते</b><b lang="or">ନମସ୍କାର</b></div>
                <h3>In your language</h3>
                <p>English, Hindi and Odia. The translations are made by machine, and some pages are still in English.</p>
              </article>
              <article className="t-sos" data-rise data-play>
                <div className="art" aria-hidden="true"><i /><i /><i /><b>112</b></div>
                <h3>Emergency help first</h3>
                <p>First steps and the number 112, without signing in. You make the call.</p>
              </article>
              <article className="t-ease" data-rise data-play>
                <div className="art" aria-hidden="true"><b>Aa</b><b>Aa</b></div>
                <h3>Easy on the eyes</h3>
                <p>Dark mode, larger text, high contrast and an easy-read layout with bigger buttons.</p>
              </article>
            </div>
          </div>
        </section>

        <section className="say" aria-label="What it will not do">
          <p className="in" data-say>
            <Words text="If your records hold no answer, it tells you so. It will not start, stop or change a medicine. It never calls a result safe. And nothing counts as taken until you tap." />
          </p>
        </section>

        <section className="also" aria-labelledby="also">
          <div className="in">
            <h2 id="also" data-words><Words text="Help for the people around you, too" /></h2>
            <ul>{DETAILS.map(([title, text]) => <li key={title} data-rise><h3>{title}</h3><p>{text}</p></li>)}</ul>
          </div>
        </section>

        <section className="faq" aria-labelledby="faq">
          <div className="in two">
            <h2 id="faq" data-words><Words text="Good to know before you start" /></h2>
            <div>{LIMITS.map(([q, a]) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}</div>
          </div>
        </section>

        <section className="fb" id="feedback" aria-labelledby="tried">
          <div className="in two">
            <div>
              <h2 id="tried" data-words><Words text="Tried it? Tell us how it went." /></h2>
              <p className="lead">20 quick taps, and every answer pops a pill out of the pack. Swipe left for next, right to go back.</p>
            </div>
            <FeedbackSection />
          </div>
        </section>

        <section className="launch" id="launch" aria-labelledby="wait">
          <div className="in two">
            <div>
              <h2 id="wait" data-words><Words text="Be there for the full launch" /></h2>
              <p className="lead">Leave your details and we’ll reach out that day. It’s the only thing we’ll contact you about.</p>
            </div>
            <Waitlist />
          </div>
        </section>

        <section className="start" aria-labelledby="start">
          <div className="in">
            <h2 id="start" data-words><Words text="Start with your next dose" /></h2>
            <div className="cta"><LandingActions place="hero" /></div>
          </div>
        </section>
      </main>

      <footer>
        <p>MediCare AI is not a medical device and does not replace a doctor or pharmacist. In an emergency, call 112.</p>
        <nav aria-label="More">
          <Link href="/privacy">Privacy</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/emergency">Emergency help</Link>
        </nav>
      </footer>
    </LandingRoot>
  );
}

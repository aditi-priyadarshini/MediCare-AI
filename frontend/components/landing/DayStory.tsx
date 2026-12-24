"use client";

import { useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "motion/react";
import * as m from "motion/react-m";
import { useEffect, useRef, useState } from "react";
import { Phone } from "@/components/landing/PhoneScreens";
import { cn } from "@/lib/cn";

const STEPS = [
  { time: "8:00 am", title: "A nudge when it is time", body: "Tap Taken or Skip. Nothing is marked as taken until you say so. In the Android app, reminders also work without internet." },
  { time: "11:30 am", title: "Check the pack in your hand", body: "Point the camera at the code on the box to read its expiry date and batch. That cannot prove a medicine is genuine, and the app tells you so." },
  { time: "4:00 pm", title: "See where your results are heading", body: "Add a lab report and its values line up with the earlier ones, next to the range printed on your own report." },
  { time: "9:00 pm", title: "Let someone close keep an eye", body: "Choose a family member and what they may see. You can look up when they looked, and stop it at any time." },
] as const;

/** Dawn, morning, noon, late afternoon, night. The light stays on the phone's side; the text side is kept dark by the shade above it. */
const SKY = [
  "linear-gradient(180deg, #16324a 0%, #6d4a78 45%, #e2776d 78%, #ffc48a 100%)",
  "linear-gradient(180deg, #1b6480 0%, #4aa6a4 48%, #f3cd94 88%, #ffdca4 100%)",
  "linear-gradient(180deg, #0b7f94 0%, #26b3a6 55%, #a6ead2 100%)",
  "linear-gradient(180deg, #3b2b66 0%, #a34873 42%, #f07f56 76%, #ffc168 100%)",
  "linear-gradient(180deg, #060b22 0%, #141d4b 55%, #35397c 100%)",
];

/** Fixed places, so the server and the browser draw the same sky. */
const STARS = Array.from({ length: 46 }, (_, i) => ({ left: `${(i * 61.8) % 100}%`, top: `${(i * 37.3) % 78}%`, size: 1 + (i % 3) }));

/**
 * The first screen and one day in the app. The sky and the phone follow the part of the text in the
 * middle of the window; on phones every part has its own picture. All text is there without scripts.
 * Ideas: sticky phone (21st.dev/@ruixen.ui/phone-scroll-hero, @uilayout.contact/sticky-scroll).
 */
export function DayStory({ header, intro }: { header: React.ReactNode; intro: React.ReactNode }) {
  const root = useRef<HTMLElement>(null);
  const [step, setStep] = useState(0);
  const calm = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: root, offset: ["start start", "end end"] });
  const sunX = useTransform(scrollYProgress, [0, 0.25, 0.5, 0.75, 1], ["53vw", "54vw", "60vw", "84vw", "90vw"]);
  const sunY = useTransform(scrollYProgress, [0, 0.25, 0.5, 0.75, 0.95], ["74vh", "30vh", "2vh", "58vh", "115vh"]);
  const px = useMotionValue(0), py = useMotionValue(0);
  const tiltY = useSpring(useTransform(px, [-0.5, 0.5], [-9, 9]), { stiffness: 90, damping: 18 });
  const tiltX = useSpring(useTransform(py, [-0.5, 0.5], [7, -7]), { stiffness: 90, damping: 18 });

  useEffect(() => {
    if (!root.current || typeof IntersectionObserver === "undefined") return;
    const seen = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setStep(Number((e.target as HTMLElement).dataset.step))),
      { rootMargin: "-50% 0px -50% 0px" },
    );
    root.current.querySelectorAll("[data-step]").forEach((el) => seen.observe(el));
    return () => seen.disconnect();
  }, []);

  return (
    <section
      ref={root}
      aria-label="A day with MediCare AI"
      className="night relative isolate bg-brand-950"
      onPointerMove={(e) => {
        if (calm || e.pointerType !== "mouse") return;
        px.set(e.clientX / window.innerWidth - 0.5);
        py.set(e.clientY / window.innerHeight - 0.5);
      }}
    >
      <div aria-hidden className="absolute inset-0 -z-10">
        <div className="sticky top-0 h-svh overflow-hidden">
          {SKY.map((background, i) => <div key={i} style={{ background }} className={cn("absolute inset-0 transition-opacity duration-1000", i === step ? "opacity-100" : "opacity-0")} />)}
          <div className={cn("absolute inset-0 transition-opacity duration-1000", step === 4 ? "opacity-100" : "opacity-0")}>
            {STARS.map((s, i) => <span key={i} style={{ left: s.left, top: s.top, width: s.size, height: s.size, animationDelay: `${(i % 7) * 0.5}s` }} className="star absolute rounded-full bg-white" />)}
          </div>
          <div className="absolute inset-0 bg-[linear-gradient(90deg,#0c292f_0%,#0c292f_36%,rgb(12_41_47/0.72)_50%,transparent_72%)] max-lg:bg-none max-lg:bg-brand-950/75" />
          {/* Hidden by style, not by script: the first paint must be the same for everyone. */}
          <m.div style={{ x: sunX, y: sunY }} className="absolute left-0 top-0 max-lg:hidden motion-reduce:hidden">
            <div className="h-40 w-40 rounded-full bg-[radial-gradient(circle_at_40%_35%,#fffaf0,#ffe0a6_60%,#ffc879)] shadow-[0_0_80px_30px_rgb(255_214_150/0.55),0_0_220px_110px_rgb(255_200_130/0.3)]" />
          </m.div>
          <div className={cn("absolute left-[55vw] top-[9vh] h-28 w-28 rounded-full bg-[#eef1ff] shadow-[0_0_100px_30px_rgb(150_165_255/0.4),inset_-20px_-10px_0_rgb(160_170_220/0.6)] transition-[opacity,transform] duration-1000 max-lg:hidden", step === 4 ? "opacity-100" : "translate-y-24 opacity-0")} />
        </div>
      </div>

      {header}

      <div className="mx-auto max-w-[1200px] px-4 sm:px-8 lg:grid lg:grid-cols-[1fr_360px] lg:gap-16">
        <div>
          <div data-step={0} className="flex flex-col justify-center pb-20 pt-10 lg:min-h-[calc(100svh-76px)] lg:pb-32 lg:pt-0">
            {intro}
            <Phone step={0} only className="mx-auto mt-14 lg:hidden" />
          </div>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.time} data-step={i + 1} className="flex flex-col justify-center py-16 lg:min-h-[92svh] lg:py-0">
                <p className="text-lg font-semibold text-teal-700 tnum">{s.time}</p>
                <h2 className="mt-3 max-w-[15ch] text-hero text-navy-900">{s.title}</h2>
                <p className="mt-5 max-w-[46ch] text-lg leading-relaxed text-ink">{s.body}</p>
                <Phone step={i + 1} only className="mx-auto mt-12 lg:hidden" />
              </li>
            ))}
          </ol>
        </div>
        <div className="hidden lg:block">
          <div className="sticky top-0 flex h-svh items-center justify-center [perspective:1200px]">
            <m.div style={{ rotateX: tiltX, rotateY: tiltY }} className="[@media(max-height:680px)]:scale-90">
              <Phone step={step} />
            </m.div>
          </div>
        </div>
      </div>
    </section>
  );
}

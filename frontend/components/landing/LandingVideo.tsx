"use client";

import { useEffect, useRef, useState } from "react";
import { isCalm } from "@/components/landing/calm";

/** Plays silently while it is on screen. The button starts it again from the beginning, with sound. */
export function LandingVideo() {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<"silent" | "sound" | "ended">("silent");

  useEffect(() => {
    const v = video.current!;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (state !== "silent" || isCalm() || saveData) return;
    v.muted = true;
    const seen = new IntersectionObserver(([e]) => { if (e?.isIntersecting) v.play().catch(() => {}); else v.pause(); }, { threshold: 0.4 });
    seen.observe(v);
    return () => seen.disconnect();
  }, [state]);

  const play = () => {
    const v = video.current!;
    setState("sound");
    v.muted = false;
    v.currentTime = 0;
    v.play().catch(() => setState("ended"));
    v.focus();
  };

  return (
    <div className="tilt">
      <div className="vid" data-tilt>
        <video ref={video} src="/landing/video.mp4" poster="/landing/poster.jpg" width={854} height={480} playsInline preload="none"
          loop={state === "silent"} controls={state === "sound"} onEnded={() => setState("ended")} aria-label="MediCare AI video, two minutes" />
        {state !== "sound" && (
          <button type="button" className="ghost solid" onClick={play}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z" fill="currentColor" /></svg>
            {state === "ended" ? "Watch again" : "Play with sound"}
          </button>
        )}
      </div>
    </div>
  );
}

"use client";

import { useEffect } from "react";
import { isCalm } from "@/components/landing/calm";

/** Softer wheel scrolling on the public page only (Lenis). Touch, keyboard and reduced motion scroll as usual. */
export function SmoothScroll() {
  useEffect(() => {
    if (isCalm()) return;
    let stop = () => {};
    let gone = false;
    void import("lenis").then(({ default: Lenis }) => {
      if (gone) return;
      const lenis = new Lenis({ autoRaf: true, anchors: true, duration: 0.9 });
      stop = () => lenis.destroy();
    });
    return () => {
      gone = true;
      stop();
    };
  }, []);
  return null;
}

"use client";

import * as m from "motion/react-m";

/** Slides into place once, when scrolled to. It only moves: the content is readable all the time. */
export function Reveal({ children, delay = 0, className }: { children: React.ReactNode; delay?: number; className?: string }) {
  return (
    <m.div className={className} initial={{ y: 28 }} whileInView={{ y: 0 }} viewport={{ once: true, margin: "0px 0px -8% 0px" }} transition={{ type: "spring", stiffness: 120, damping: 20, delay }}>
      {children}
    </m.div>
  );
}

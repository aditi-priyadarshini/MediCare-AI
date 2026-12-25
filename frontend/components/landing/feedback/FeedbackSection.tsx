"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const FeedbackDeck = dynamic(() => import("./FeedbackDeck"), { ssr: false });

/** Loads the form when the visitor gets near it, so that the top of the page stays light. */
export function FeedbackSection() {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return setNear(true);
    const seen = new IntersectionObserver(([e]) => { if (e?.isIntersecting) { setNear(true); seen.disconnect(); } }, { rootMargin: "1200px" });
    seen.observe(box.current!);
    return () => seen.disconnect();
  }, []);
  return <div ref={box} className="deck-box">{near && <FeedbackDeck />}</div>;
}

"use client";

import { useEffect, useRef } from "react";
import { startMotion } from "@/components/landing/landing-motion";

export function LandingRoot({ children }: { children: React.ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => startMotion(root.current!), []);
  return <div ref={root} className="lp">{children}</div>;
}

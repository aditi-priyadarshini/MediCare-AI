"use client";

import { LazyMotion, MotionConfig } from "motion/react";
import { useOptionalProfile } from "@/lib/profile-context";

const features = () => import("./features").then((m) => m.default);

/**
 * Turns on movement for the `m.*` elements inside. Rules for using them:
 * content is visible before this has loaded (move things, never start them invisible), and nothing
 * depends on an animation finishing. Off for people who asked for less motion, here or on their device.
 */
export function MotionRoot({ children }: { children: React.ReactNode }) {
  const calm = useOptionalProfile()?.profile.accessibility_preferences?.reduce_motion;
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion={calm ? "always" : "user"} transition={{ type: "spring", stiffness: 420, damping: 34 }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}

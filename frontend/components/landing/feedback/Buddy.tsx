import { useEffect, useRef } from "react";
import { motion, type MotionValue, useAnimationControls, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";

/** Capsule mascot. It reacts the same way to every answer, so it never nudges a rating. */
export default function Buddy({ hop, step, dragX }: { hop: number; step: number | "sent"; dragX: MotionValue<number> }) {
  const ref = useRef<HTMLDivElement>(null), controls = useAnimationControls(), calm = useReducedMotion();
  const lean = useTransform(dragX, [-240, 0, 240], [-24, 0, 24]), slide = useTransform(dragX, (v: number) => v * 0.3);
  const tx = useMotionValue(0), ty = useMotionValue(0);
  const x = useSpring(tx, { stiffness: 260, damping: 18 }), y = useSpring(ty, { stiffness: 260, damping: 18 });

  useEffect(() => {
    if (calm) return;
    const look = (e: PointerEvent) => {
      const r = ref.current!.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 3);
      const d = Math.hypot(dx, dy) || 1, k = Math.min(7, d / 25);
      tx.set((dx / d) * k); ty.set((dy / d) * k);
    };
    addEventListener("pointermove", look, { passive: true });
    addEventListener("pointerdown", look, { passive: true });
    return () => { removeEventListener("pointermove", look); removeEventListener("pointerdown", look); };
  }, [calm, tx, ty]);

  useEffect(() => { if (hop) void controls.start({ y: [0, -26, 0], rotate: [0, 7, 0], transition: { duration: 0.45 } }); }, [hop, controls]);
  useEffect(() => { void controls.start({ y: [70, 0], rotate: 0, transition: { type: "spring", stiffness: 300, damping: 15, delay: 0.12 } }); }, [step, controls]);

  return (
    <motion.div className="buddy" ref={ref} aria-hidden="true" style={calm ? undefined : { rotate: lean, x: slide }}>
      <motion.svg viewBox="30 4 140 190" animate={controls}>
        <path className="arm" d="M58 100q-26 4-26-26" fill="none" stroke="#f28b82" strokeWidth="10" strokeLinecap="round" />
        <path d="M142 100q24 4 24-22" fill="none" stroke="#d9736b" strokeWidth="10" strokeLinecap="round" />
        <path d="M54 92V58a46 46 0 0 1 92 0v34Z" fill="#fff" />
        <path d="M124 19a46 46 0 0 1 22 39v34h-18V58c0-16-1-28-4-39Z" fill="#cfe7e1" />
        <path d="M54 92h92v56a46 46 0 0 1-92 0Z" fill="#f28b82" />
        <path d="M128 92h18v56a46 46 0 0 1-24 40c5-10 6-24 6-40Z" fill="#d9736b" />
        <path d="M66 54q1-18 15-25" fill="none" stroke="#e9f5f2" strokeWidth="6" strokeLinecap="round" />
        <motion.g style={{ x, y }}><g className="eyes" fill="#172c3d"><circle cx="84" cy="56" r="6.5" /><circle cx="116" cy="56" r="6.5" /></g></motion.g>
        <path d="M88 71q12 11 24 0" fill="none" stroke="#172c3d" strokeWidth="4.5" strokeLinecap="round" />
      </motion.svg>
    </motion.div>
  );
}

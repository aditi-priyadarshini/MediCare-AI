import { useEffect, useRef, useState } from "react";
import { motion, type MotionValue, type Variants, useIsPresent, useMotionValue, useMotionValueEvent, useReducedMotion, useTransform } from "motion/react";

const variants: Variants = {
  enter: (dir: number) => dir > 0 ? { x: 0, y: 26, scale: 0.92, opacity: 0.6, rotate: 0 } : { x: "-115%", y: 0, scale: 1, opacity: 1, rotate: -12 },
  show: { x: 0, y: 0, scale: 1, opacity: 1, rotate: 0, transition: { type: "spring", stiffness: 320, damping: 30 } },
  leave: (dir: number) => dir > 0
    ? { x: "-125%", rotate: -14, zIndex: 3, transition: { duration: 0.34, ease: [0.4, 0, 0.8, 0.6] } }
    : { y: 26, scale: 0.92, opacity: 0, zIndex: 0, transition: { duration: 0.22 } },
};

type CardProps = { dir: number; dragX: MotionValue<number>; focus: boolean; onNext?: () => void; onBack?: () => void; children: React.ReactNode };

/** One card of the deck. Swipe left for next, right for back. */
export default function Card({ dir, dragX, focus, onNext, onBack, children }: CardProps) {
  const present = useIsPresent(), box = useRef<HTMLElement>(null), dragged = useRef(false);
  const calm = useReducedMotion();
  const x = useMotionValue(0);
  useMotionValueEvent(x, "change", (v) => { if (present) dragX.set(v); });
  const rotate = useTransform(x, [-240, 0, 240], [-7, 0, 7]);
  useEffect(() => {
    if (focus) box.current!.querySelector("h3")?.focus({ preventScroll: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- only when the card arrives

  return (
    <motion.article ref={box} className="card" inert={!present} custom={dir} variants={variants} initial="enter" animate="show" exit="leave">
      <motion.div className="card-face" style={{ x, rotate: calm ? 0 : rotate }}
        drag={onNext || onBack ? "x" : false} dragDirectionLock dragSnapToOrigin dragElastic={0.7}
        dragConstraints={{ left: 0, right: 0 }}
        onDragStart={() => { dragged.current = true; }}
        onDragEnd={(_, i) => {
          setTimeout(() => { dragged.current = false; }, 60);
          const go = i.offset.x + i.velocity.x * 0.15;
          if (go < -90) onNext?.(); else if (go > 90) onBack?.();
        }}
        onClickCapture={(e) => { if (dragged.current) { e.preventDefault(); e.stopPropagation(); } }}>
        {children}
      </motion.div>
    </motion.article>
  );
}

/** Heading whose words spring in one after another. */
export function Title({ text }: { text: string }) {
  return (
    <h3 tabIndex={-1} aria-label={text}>
      {text.split(" ").map((w, i) => (
        <span key={i} aria-hidden="true">
          <motion.span className="w" initial={{ opacity: 0, y: 18, rotate: 4 }} animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ type: "spring", stiffness: 420, damping: 26, delay: 0.06 + i * 0.03 }}>{w}</motion.span>{" "}
        </span>
      ))}
    </h3>
  );
}

type OptionProps = { name: string; id: string; text: string; index: number; checked: boolean; onChoose: (text: string) => void; onTap: () => void };

export function Option({ name, id, text, index, checked, onChoose, onTap }: OptionProps) {
  const pointer = useRef(0);
  const [at, setAt] = useState({ x: 34, y: 32 });
  return (
    <motion.label className="option" data-on={checked || undefined}
      initial={{ opacity: 0, y: 34, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} whileTap={{ scale: 0.96 }}
      transition={{ type: "spring", stiffness: 420, damping: 26, opacity: { delay: 0.12 + index * 0.05 }, y: { type: "spring", stiffness: 380, damping: 24, delay: 0.12 + index * 0.05 } }}
      onPointerDown={(e) => {
        pointer.current = Date.now();
        const r = e.currentTarget.getBoundingClientRect();
        setAt({ x: e.clientX - r.left, y: e.clientY - r.top });
      }}>
      <motion.span className="ink" style={{ left: at.x, top: at.y }} initial={false} animate={{ scale: checked ? 50 : 0 }} transition={{ duration: checked ? 0.5 : 0.15, ease: "easeOut" }} />
      {/* A tap moves on by itself; arrow keys only move the selection. */}
      <input type="radio" name={name} id={id} value={text} checked={checked} onChange={() => onChoose(text)}
        onClick={() => { if (Date.now() - pointer.current < 1000) onTap(); }} />
      <motion.svg className="tick" viewBox="0 0 24 24" aria-hidden="true" animate={{ rotate: checked ? [0, -14, 0] : 0, scale: checked ? [1, 1.35, 1.1] : 1 }} transition={{ duration: 0.35 }}>
        <motion.path d="M6 12.5l4 4 8-9" initial={false} animate={{ pathLength: checked ? 1 : 0, opacity: checked ? 1 : 0 }} transition={{ duration: 0.22 }} />
      </motion.svg>
      <span>{text}</span>
    </motion.label>
  );
}

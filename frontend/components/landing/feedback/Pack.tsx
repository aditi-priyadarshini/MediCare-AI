import { useEffect, useRef } from "react";
import { AnimatePresence, motion } from "motion/react";
import { QUESTIONS, SECTIONS } from "./questions";

export function Blister({ index, answered, current, onClick }: { index: number; answered: boolean; current: boolean; onClick: () => void }) {
  return (
    <motion.button type="button" className={`blister s${QUESTIONS[index]!.s}`} data-done={answered || undefined}
      aria-label={`Question ${index + 1}, ${answered ? "answered" : "not answered"}`}
      aria-current={current ? "step" : undefined} onClick={onClick} whileTap={{ scale: 0.88 }}>
      <span className="well">
        {answered && (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <motion.path d="M6 12.5l4 4 8-9" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ delay: 0.2, duration: 0.25 }} />
          </svg>
        )}
      </span>
      <AnimatePresence initial={false}>
        {!answered && (
          <motion.span key="pill" className="pill" exit={{
            y: [0, -22, 190], rotate: [0, -20, 140], scale: [1, 1.35, 1], opacity: [1, 1, 0],
            transition: { duration: 0.75, times: [0, 0.3, 1], ease: ["easeOut", "easeIn"] },
          }} />
        )}
      </AnimatePresence>
    </motion.button>
  );
}

/** Bottom sheet with the whole pack. Drag it down, tap outside or press Escape to close. */
export function PackSheet({ answers, step, onPick, onClose }: { answers: (string | null)[]; step: number; onPick: (to: number) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current!.showModal(); }, []);
  return (
    <motion.dialog ref={dialog} className="sheet-root" aria-label="All questions" exit={{ opacity: 1, transition: { duration: 0.3 } }}
      onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <motion.div className="shade" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div className="sheet" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%", transition: { duration: 0.25 } }}
        transition={{ type: "spring", stiffness: 380, damping: 36 }}
        drag="y" dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0.04, bottom: 0.7 }}
        onDragEnd={(_, i) => { if (i.offset.y > 90 || i.velocity.y > 500) onClose(); }}>
        <span className="grip" />
        {SECTIONS.map(({ section }, s) => (
          <section key={section}>
            <h4>{section}</h4>
            <div className="pack">
              {QUESTIONS.map((q, i) => q.s === s && (
                <Blister key={i} index={i} answered={!!answers[i]} current={step === i + 1} onClick={() => onPick(i + 1)} />
              ))}
            </div>
          </section>
        ))}
        <button type="button" className="btn wide" onClick={onClose}>Close</button>
      </motion.div>
    </motion.dialog>
  );
}

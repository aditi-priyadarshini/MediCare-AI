"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, MotionConfig, motion, type MotionValue, useMotionValue, useReducedMotion, useSpring, useTransform } from "motion/react";
import { QUESTIONS } from "./questions";
import { LAST, MAX_SUGGESTION, type Draft, blank, clearDraft, loadDraft, saveDraft, send, today } from "./draft";
import Card, { Option, Title } from "./Card";
import Buddy from "./Buddy";
import { Blister, PackSheet } from "./Pack";
import { STYLES } from "./styles";
import { isCalm } from "@/components/landing/calm";

const FIELDS = ["#123b43", "#157873", "#2563a6", "#4b3bb0"]; // background for each section
type Tap = { x: number; y: number; t: number };

/** A few small pills that jump out of the spot that was tapped. */
function Spark({ x, y, onDone }: { x: number; y: number; onDone: () => void }) {
  return (
    <div className="burst" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2 + 0.3, r = 58 + (i % 3) * 24;
        return <motion.i key={i} className={`mini s${i % 4}`} style={{ left: x - 9, top: y - 4 }} initial={{ x: 0, y: 0, scale: 0.2, opacity: 1 }}
          animate={{ x: Math.cos(a) * r, y: Math.sin(a) * r, rotate: 200, scale: [0.2, 1.1, 0.6], opacity: [1, 1, 0] }}
          transition={{ duration: 0.6, ease: "easeOut" }} onAnimationComplete={i === 8 ? onDone : undefined} />;
      })}
    </div>
  );
}
const buzz = (ms: number | number[]) => { try { navigator.vibrate?.(ms); } catch { /* unsupported */ } };
type Spec = [left: number, top: number, size: number, angle: number, depth: number];
const FLOATERS: Spec[] = [[-12, 12, 210, -28, 0.25], [70, 4, 150, 34, 0.5], [78, 52, 240, -18, 0.35], [-16, 70, 180, 22, 0.6]];

function Floater({ spec: [left, top, size, angle, depth], dragX }: { spec: Spec; dragX: MotionValue<number> }) {
  const x = useTransform(dragX, (v: number) => v * depth);
  return <motion.i className="floater" style={{ left: `${left}%`, top: `${top}%`, width: size, height: size * 0.44, rotate: angle, x }} />;
}

type Msg = { text: string; n: number };

function Message({ msg }: { msg: Msg | null }) {
  return (
    <div className="msg" role="alert">
      {msg && <motion.p key={msg.n} animate={{ x: [0, -9, 8, -5, 0] }} transition={{ duration: 0.35 }}>{msg.text}</motion.p>}
    </div>
  );
}

function Burst() {
  const [bits] = useState(() => Array.from({ length: 56 }, (_, i) => {
    const a = Math.random() * Math.PI * 2, r = 110 + Math.random() * 240;
    return { s: i % 4, size: 0.7 + Math.random() * 0.9, x: Math.cos(a) * r, y: Math.sin(a) * r - 130, turn: Math.random() * 800 - 400, time: 1.8 + Math.random() };
  }));
  return (
    <div className="burst" aria-hidden="true">
      {bits.map((b, i) => (
        <motion.i key={i} className={`s${b.s}`} initial={{ x: 0, y: 0, scale: 0.2 }}
          animate={{ x: [0, b.x, b.x * 1.2], y: [0, b.y, b.y + 1100], rotate: [0, b.turn / 2, b.turn], scale: [0.2, b.size, b.size] }}
          transition={{ duration: b.time, times: [0, 0.35, 1], ease: ["easeOut", "easeIn"] }} />
      ))}
    </div>
  );
}

function Deck() {
  const [data, setData] = useState(loadDraft);
  const [dir, setDir] = useState(1);
  const [msg, setMsg] = useState<Msg | null>(null);
  const [status, setStatus] = useState<"idle" | "sending" | "failed" | "sent">("idle");
  const [sheet, setSheet] = useState(false);
  const [hop, setHop] = useState(0);
  const [spark, setSpark] = useState<Tap | null>(null);
  const tap = useRef<Tap | null>(null);
  const nextTimer = useRef(0), moved = useRef(false), trap = useRef<HTMLInputElement>(null), root = useRef<HTMLDivElement>(null);
  const calm = useReducedMotion();
  const rawX = useMotionValue(0), dragX = useSpring(rawX, { stiffness: 200, damping: 26 });

  const { step, answers } = data;
  const sent = status === "sent", sending = status === "sending";
  const q = QUESTIONS[step - 1];
  const done = answers.filter(Boolean).length;
  const field = FIELDS[q ? q.s : step === LAST ? 3 : 0];

  useEffect(() => { if (!sent) saveDraft(data); }, [data, sent]);
  useEffect(() => () => clearTimeout(nextTimer.current), []);

  const say = (text: string) => { setMsg((m) => ({ text, n: (m?.n || 0) + 1 })); buzz([20, 40, 20]); };
  const patch = (p: Partial<Draft>) => setData((d) => ({ ...d, ...p }));
  const go = useCallback((to: number) => {
    clearTimeout(nextTimer.current);
    moved.current = true; rawX.set(0);
    const target = Math.max(0, Math.min(LAST, to));
    setDir(target < step ? -1 : 1);
    setMsg(null); setSheet(false);
    setData((d) => ({ ...d, step: target }));
    const { top, bottom } = root.current!.getBoundingClientRect();
    if (top < 0 || (top > 80 && bottom > innerHeight)) root.current!.scrollIntoView({ block: "start" });
  }, [step, rawX]);

  const choose = (text: string) => {
    setData((d) => ({ ...d, answers: d.answers.map((a, i) => i === step - 1 ? text : a) }));
    setMsg(null); setHop((h) => h + 1); buzz(12);
    if (!calm && tap.current && Date.now() - tap.current.t < 1000) setSpark({ ...tap.current });
  };
  const advance = () => {
    clearTimeout(nextTimer.current);
    nextTimer.current = window.setTimeout(() => go(step + 1), 560);
  };
  const next = () => answers[step - 1] ? go(step + 1) : say("Pick one answer to continue.");
  const start = () => {
    const missing = answers.findIndex((a) => !a);
    go(missing < 0 ? LAST : missing + 1);
  };
  const submit = async () => {
    if (sending) return;
    const missing = answers.findIndex((a) => !a);
    if (missing >= 0) {
      const left = answers.length - done;
      go(missing + 1);
      return say(left === 1 ? "This question still needs an answer." : `${left} questions still need an answer. Here is the first.`);
    }
    setMsg(null); setStatus("sending");
    try {
      await send(data, trap.current!.value);
      clearDraft(); moved.current = true; setDir(1); setStatus("sent"); buzz([15, 50, 30]);
    } catch (err) {
      console.error("Feedback not sent:", err);
      setStatus("failed");
      say("That didn’t send. Your answers are still here, so check your connection and try again.");
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || sending || sent || sheet) return;
      const tag = (e.target as Element).tagName;
      if (e.key === "Enter" && tag !== "BUTTON" && tag !== "TEXTAREA" && step < LAST) {
        e.preventDefault();
        if (step === 0) start(); else next();
      }
      if (q && /^[1-4]$/.test(e.key)) { choose(q.options[Number(e.key) - 1]!); advance(); }
    };
    const area = root.current!; // only keys pressed inside the form
    area.addEventListener("keydown", onKey);
    return () => area.removeEventListener("keydown", onKey);
  });

  let body: React.ReactNode = null;
  if (sent) body = <>
    <Title text="Thank you, your feedback is in." />
    <p className="lead">Every answer was saved. You can close this page now.</p>
    <div className="foot"><button type="button" className="btn quiet wide" onClick={() => { setData(blank()); setStatus("idle"); }}>Send another response</button></div>
  </>;
  else if (step === 0) body = <>
    <Title text={"How is MediCare\u00a0AI working for you?"} />
    <p className="lead">Thank you for trying it. There are 20 quick questions, and each answer pops a pill.</p>
    <label className="field"><input id="name" placeholder=" " maxLength={80} autoComplete="name" value={data.name} onChange={(e) => patch({ name: e.target.value })} /><span>Name (optional)</span></label>
    <label className="field"><input id="date" type="date" max={today()} value={data.date || today()} onChange={(e) => patch({ date: e.target.value })} /><span>Date</span></label>
    <div className="foot">
      <motion.button type="button" className="btn wide" whileTap={{ scale: 0.95 }} onClick={start}>{done ? "Continue" : "Start"}</motion.button>
      <p className="note">Please don’t include medical details. Your answers are saved in a Google Sheet for the MediCare AI team.</p>
    </div>
  </>;
  else if (step === LAST) body = <>
    <Title text="Any other suggestion?" />
    <label className="field"><textarea id="suggestion" placeholder=" " maxLength={MAX_SUGGESTION} disabled={sending} value={data.suggestion} onChange={(e) => patch({ suggestion: e.target.value })} /><span>Your suggestion (optional)</span></label>
    <p className="chars">{data.suggestion.length} / {MAX_SUGGESTION}</p>
    <div className="foot">
      <Message msg={msg} />
      <motion.button type="button" id="send" className="btn wide" whileTap={{ scale: 0.95 }} disabled={sending} onClick={submit}>
        {sending ? <>Sending <i className="spin" /></> : status === "failed" ? "Try again" : "Send feedback"}
      </motion.button>
      <button type="button" className="btn quiet wide" disabled={sending} onClick={() => go(step - 1)}>Back</button>
    </div>
  </>;
  else if (q) body = <>
    <fieldset>
      <legend><Title text={q.text} /></legend>
      <div className="options">
        {q.options.map((text, i) => (
          <Option key={text} name={`q${step}`} id={`q${step}-${i + 1}`} text={text} index={i} checked={answers[step - 1] === text} onChoose={choose} onTap={advance} />
        ))}
      </div>
    </fieldset>
    <Message msg={msg} />
    <div className="row">
      <button type="button" className="btn quiet" onClick={() => go(step - 1)}>Back</button>
      <motion.button type="button" className="btn" whileTap={{ scale: 0.95 }} onClick={next}>Next</motion.button>
    </div>
  </>;

  return (
    <motion.div ref={root} className="app" initial={false} animate={{ backgroundColor: field }} transition={{ duration: 0.6 }}
      onPointerDownCapture={(e) => { tap.current = { x: e.clientX, y: e.clientY, t: Date.now() }; }}>
      <div className="sky" aria-hidden="true">{FLOATERS.map((f, i) => <Floater key={i} spec={f} dragX={dragX} />)}</div>
      <div className="top">
        <div className="bar">
          <strong>Your feedback</strong>
          {!sent && <button type="button" className="count" aria-label={`${done} of ${QUESTIONS.length} answered. Show all questions`} onClick={() => setSheet(true)} disabled={sending}>
            <span className="roll"><AnimatePresence initial={false}>
              <motion.b key={done} initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "-100%" }} transition={{ type: "spring", stiffness: 400, damping: 30 }}>{done}</motion.b>
            </AnimatePresence></span> of {QUESTIONS.length}
          </button>}
        </div>
        {q && !sent && <motion.div key={q.s} className="strip" initial={{ opacity: 0, x: 40 * dir }} animate={{ opacity: 1, x: 0 }} transition={{ type: "spring", stiffness: 300, damping: 28 }}>
          <p>{q.section}</p>
          <nav aria-label={`${q.section} questions`}>
            {QUESTIONS.map((item, i) => item.s === q.s && <Blister key={i} index={i} answered={!!answers[i]} current={step === i + 1} onClick={() => go(i + 1)} />)}
          </nav>
        </motion.div>}
      </div>
      <div className="deck" data-big={!q || sent || undefined}>
        <Buddy hop={hop} step={sent ? "sent" : step} dragX={dragX} />
        <div className="cards">
          {!sent && step < LAST && <><i className="under two" /><i className="under one" /></>}
          <AnimatePresence initial={false} custom={dir}>
            <Card key={sent ? "sent" : step} dir={dir} dragX={rawX} focus={moved.current}
              onNext={sent || sending || step === LAST ? undefined : step === 0 ? start : next}
              onBack={sent || sending || step === 0 ? undefined : () => go(step - 1)}>{body}</Card>
          </AnimatePresence>
        </div>
      </div>
      <label className="trap" aria-hidden="true">Website<input ref={trap} name="website" tabIndex={-1} autoComplete="off" /></label>
      <AnimatePresence>{sheet && <PackSheet key="sheet" answers={answers} step={step} onPick={go} onClose={() => setSheet(false)} />}</AnimatePresence>
      {spark && <Spark key={spark.t} x={spark.x} y={spark.y} onDone={() => setSpark(null)} />}
      {sent && !calm && <Burst />}
    </motion.div>
  );
}

/** The 20-question feedback form. A shadow root keeps its styles and the app's apart. */
export default function FeedbackDeck() {
  const host = useRef<HTMLDivElement>(null);
  const [shadow, setShadow] = useState<ShadowRoot | null>(null);
  useEffect(() => { setShadow(host.current!.shadowRoot ?? host.current!.attachShadow({ mode: "open" })); }, []);
  return (
    <div ref={host}>
      {shadow && createPortal(<MotionConfig reducedMotion={isCalm() ? "always" : "user"}><style>{STYLES}</style><Deck /></MotionConfig>, shadow as unknown as Element)}
    </div>
  );
}

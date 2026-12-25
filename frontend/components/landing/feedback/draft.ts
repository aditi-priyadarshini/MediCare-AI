import { QUESTIONS } from "./questions";

const KEY = "medicare-feedback-draft";
export const LAST = QUESTIONS.length + 1; // 0 welcome, 1..n questions, LAST suggestion

export type Draft = { id: string; step: number; name: string; date: string; suggestion: string; answers: (string | null)[] };

export const MAX_SUGGESTION = 1000;

export function today() {
  const d = new Date();
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

const newId = () => crypto.randomUUID ? crypto.randomUUID()
  : Date.now().toString(36) + Math.random().toString(36).slice(2);

export const blank = (): Draft => ({
  id: newId(), step: 0, name: "", date: "", suggestion: "", answers: Array(QUESTIONS.length).fill(null),
});

export function loadDraft(): Draft {
  try {
    const old = JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    if (old?.answers?.length === QUESTIONS.length) return { ...blank(), ...old };
  } catch { /* no usable draft */ }
  return blank();
}
export function saveDraft(data: Draft) {
  try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage blocked */ }
}
export function clearDraft() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

/** Our own server passes the answers on to the Google Sheet (app/forms/feedback). */
export async function send(data: Draft, website: string) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 30000);
  try {
    const res = await fetch("/forms/feedback", {
      method: "POST",
      signal: stop.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: data.id, name: data.name.trim(), date: data.date || today(),
        answers: data.answers, suggestion: data.suggestion.trim(), website,
      }),
    });
    const out = await res.json();
    if (!out.ok) throw new Error(out.error || "rejected");
  } finally { clearTimeout(timer); }
}

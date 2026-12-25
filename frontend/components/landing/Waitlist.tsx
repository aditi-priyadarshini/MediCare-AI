"use client";

import { useEffect, useRef, useState } from "react";

/** Name and email for launch day. Our own server passes them on to the Google Sheet (app/forms/waitlist). */
export function Waitlist() {
  const [state, setState] = useState<"idle" | "saving" | "saved">("idle");
  const [error, setError] = useState("");
  const done = useRef<HTMLDivElement>(null);
  useEffect(() => { if (state === "saved") done.current?.focus(); }, [state]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state === "saving") return;
    const form = new FormData(e.currentTarget);
    const get = (k: string) => String(form.get(k) ?? "").trim();
    const entry = { name: get("name"), email: get("email"), phone: get("phone"), website: get("website") };
    if (!entry.name) return setError("Enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(entry.email)) return setError("Enter a valid email address.");
    if (entry.phone && !/^[+\d][\d\s().-]{6,18}$/.test(entry.phone)) return setError("Enter a valid phone number, or leave it empty.");
    setError("");
    setState("saving");
    try {
      const res = await fetch("/forms/waitlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(entry) });
      if (!res.ok) throw new Error(String(res.status));
      setState("saved");
    } catch {
      setState("idle");
      setError("Couldn’t save that. Check your connection and try again.");
    }
  }

  if (state === "saved") {
    return <div ref={done} className="wl-done" role="status" tabIndex={-1}><strong>You’re on the list.</strong> We’ll reach out as soon as MediCare AI launches.</div>;
  }
  return (
    <form className="wl" noValidate onSubmit={submit}>
      <label>Name<input name="name" autoComplete="name" required maxLength={80} /></label>
      <label>Email<input name="email" type="email" autoComplete="email" required maxLength={120} /></label>
      <label>Phone (optional)<input name="phone" type="tel" autoComplete="tel" maxLength={20} /></label>
      <input className="wl-trap" name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
      <p className="wl-error" role="alert">{error}</p>
      <button type="submit" className="cap" disabled={state === "saving"}>
        <span>{state === "saving" ? "Saving" : "Notify me"}</span>
        <i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg></i>
      </button>
      <p className="wl-note">Saved in a Google Sheet for the MediCare AI team, and used only to tell you about the launch.</p>
    </form>
  );
}

"use client";

import Link from "next/link";
import { useAuth } from "@/lib/auth-context";

/** The main button: its coloured half slides across on hover. */
function Capsule({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="cap" data-magnet>
      <span>{children}</span>
      <i aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6" /></svg></i>
    </Link>
  );
}

/** Signed-in visitors get one way back to their record; everyone else can register or sign in. */
export function LandingActions({ place }: { place: "nav" | "hero" }) {
  const { status } = useAuth();
  if (status === "authenticated") {
    return place === "nav" ? <Link href="/dashboard" className="open">Open my dashboard</Link> : <Capsule href="/dashboard">Open my dashboard</Capsule>;
  }
  return place === "nav" ? (
    <>
      <Link href="/login" className="signin">Sign in</Link>
      <Link href="/register" className="open">Create account</Link>
    </>
  ) : (
    <>
      <Capsule href="/register">Create your account</Capsule>
      <Link href="/login" className="ghost">Sign in</Link>
    </>
  );
}

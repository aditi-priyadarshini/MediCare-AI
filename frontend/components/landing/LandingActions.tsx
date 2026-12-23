"use client";

import { LinkButton } from "@/components/ui/LinkButton";
import { useAuth } from "@/lib/auth-context";

/** Signed-in visitors get one way back to their record; everyone else can register or sign in. */
export function LandingActions({ place }: { place: "nav" | "hero" }) {
  const { status } = useAuth();
  if (status === "authenticated") {
    return <LinkButton href="/dashboard" size={place === "hero" ? "lg" : "md"}>Open my dashboard</LinkButton>;
  }
  return place === "nav" ? (
    <>
      <LinkButton href="/login" variant="ghost">Sign in</LinkButton>
      <span className="hidden sm:block"><LinkButton href="/register">Create account</LinkButton></span>
    </>
  ) : (
    <>
      <LinkButton href="/register" size="lg">Create your account</LinkButton>
      <LinkButton href="/login" size="lg" variant="secondary">Sign in</LinkButton>
    </>
  );
}

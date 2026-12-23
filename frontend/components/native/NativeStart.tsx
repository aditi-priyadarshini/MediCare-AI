"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Unreachable } from "@/components/layout/Connection";
import { PageLoading } from "@/components/ui/primitives";
import { useAuth } from "@/lib/auth-context";

/** The app opens on the person's own day, not on the website's introduction. */
export function NativeStart() {
  const { status } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (status === "authenticated") router.replace("/dashboard");
    else if (status === "anonymous") router.replace("/login");
  }, [status, router]);
  return status === "unreachable" ? <Unreachable /> : <PageLoading />;
}

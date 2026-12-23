"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";

/**
 * Opens one item when the page is reached with `?open=<id>`, for example from a search result.
 * The address is cleaned afterwards, so going back or reloading does not open it again.
 * Needs a Suspense boundary above it.
 */
export function useOpenParam(onOpen: (id: string) => void) {
  const id = useSearchParams()?.get("open") ?? null;
  const latest = useRef(onOpen);
  latest.current = onOpen;
  useEffect(() => {
    if (!id) return;
    latest.current(id);
    window.history.replaceState(null, "", window.location.pathname);
  }, [id]);
}

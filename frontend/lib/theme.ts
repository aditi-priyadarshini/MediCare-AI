"use client";

import { useCallback, useEffect, useState } from "react";
import { CHANGED, KEY } from "./theme-script";

export type Theme = "system" | "light" | "dark";
type Host = Window & { medicareTheme?: Theme };

export function readTheme(): Theme {
  let saved: string | null | undefined = (window as Host).medicareTheme;
  if (!saved) {
    try {
      saved = window.localStorage.getItem(KEY);
    } catch {
      /* blocked: follow the phone */
    }
  }
  return saved === "light" || saved === "dark" ? saved : "system";
}

/** The person's choice. Kept on this device only, like the reading mode. */
export function useTheme() {
  const [theme, set] = useState<Theme>("system");
  useEffect(() => {
    const read = () => set(readTheme());
    read();
    window.addEventListener(CHANGED, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(CHANGED, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  const setTheme = useCallback((next: Theme) => {
    try {
      window.localStorage.setItem(KEY, next);
      delete (window as Host).medicareTheme;
    } catch {
      (window as Host).medicareTheme = next;
    }
    window.dispatchEvent(new Event(CHANGED));
  }, []);
  return { theme, setTheme };
}

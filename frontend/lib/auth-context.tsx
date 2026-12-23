"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { ApiError, api, setCsrfToken } from "./api-client";
import type { AuthState, User } from "./types";

/** `unreachable`: the server never answered, so whether this person is signed in is not known. */
type Status = "loading" | "anonymous" | "authenticated" | "unreachable";

interface AuthValue {
  status: Status;
  user: User | null;
  /** `code` is the second step: an authenticator or recovery code, asked for after MFA_REQUIRED. */
  login: (email: string, password: string, code?: string) => Promise<User>;
  register: (email: string, password: string, displayName: string) => Promise<User>;
  verifyEmail: (code: string) => Promise<User>;
  logout: () => Promise<void>;
  /** Asks the server again who is signed in. */
  retry: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<User | null>(null);

  const adopt = useCallback((state: AuthState) => {
    setCsrfToken(state.csrf_token);
    setUser(state.user);
    setStatus("authenticated");
    return state.user;
  }, []);

  const clear = useCallback(() => {
    setCsrfToken(null);
    setUser(null);
    setStatus("anonymous");
  }, []);

  const retry = useCallback(async () => {
    try {
      adopt(await api<AuthState>("/auth/me"));
    } catch (e) {
      if (e instanceof ApiError && e.status < 500) clear();
      else setStatus("unreachable");
    }
  }, [adopt, clear]);

  useEffect(() => {
    void retry();
  }, [retry]);

  useEffect(() => {
    if (status !== "unreachable") return;
    const again = () => void retry();
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [status, retry]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      user,
      login: async (email, password, code) =>
        adopt(await api<AuthState>("/auth/login", { method: "POST", body: { email, password, ...(code ? { mfa_code: code } : {}) } })),
      register: async (email, password, display_name) =>
        adopt(
          await api<AuthState>("/auth/register", {
            method: "POST",
            body: { email, password, display_name },
          }),
        ),
      verifyEmail: async (code) =>
        adopt(await api<AuthState>("/auth/email/verify", { method: "POST", body: { code } })),
      logout: async () => {
        try {
          await api("/auth/logout", { method: "POST" });
        } finally {
          clear();
        }
      },
      retry,
    }),
    [status, user, adopt, clear, retry],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

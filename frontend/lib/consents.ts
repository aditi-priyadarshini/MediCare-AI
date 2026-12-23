import { api } from "@/lib/api-client";
import type { Consent, Language } from "@/lib/types";

/** The texts come from the server, which records exactly which one a person agreed to. */
export const loadConsents = (language: Language) => api<Consent[]>(`/consents?language=${language}`);

/** Saves an answer together with the text that was on screen. */
export const answerConsent = (c: Consent, granted: boolean) =>
  api<Consent[]>(`/consents/${c.consent_type}`, { method: "PUT", body: { granted, text_hash: c.text.hash } });


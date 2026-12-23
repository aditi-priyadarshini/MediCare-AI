import type { MessageKey } from "@/lib/i18n";

export interface SearchHit {
  type: string;
  id: string;
  title: string;
  detail: string | null;
  /** The piece of a note or message that matched. */
  snippet: string | null;
  day: string | null;
  status: string | null;
}
export interface SearchResult {
  items: SearchHit[];
  totals: Record<string, number>;
}

export const MIN_SEARCH = 2;

/** Only ids go into addresses, never what was typed or found. */
const TARGETS: Record<string, { label: MessageKey; href: (id: string) => string }> = {
  medication: { label: "search.type.medication", href: (id) => `/medications?open=${id}` },
  condition: { label: "search.type.condition", href: () => "/profile" },
  allergy: { label: "search.type.allergy", href: () => "/profile" },
  lab: { label: "search.type.lab", href: (id) => `/labs?open=${id}` },
  record: { label: "search.type.record", href: (id) => `/records?open=${id}` },
  prescription: { label: "search.type.prescription", href: () => "/medications" },
  appointment: { label: "search.type.appointment", href: () => "/care?tab=appointments" },
  reaction_report: { label: "search.type.reactionReport", href: () => "/safety" },
  contact: { label: "search.type.contact", href: () => "/profile" },
  chat: { label: "search.type.chat", href: (id) => `/assistant?open=${id}` },
};

/** Types a newer server knows and this build does not are left out: there is nowhere to go. */
export const hitTarget = (hit: SearchHit) => TARGETS[hit.type];

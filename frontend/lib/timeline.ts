import type { Page, VerificationStatus } from "@/lib/types";

export interface TimelineEvent {
  event_id: string;
  resource_id: string;
  category: string;
  kind: string;
  title: string;
  detail: string | null;
  day: string;
  occurred_at: string | null;
  /** "recorded": the real date is unknown, so `day` is when it was written down. */
  date_basis: string;
  verification_status: VerificationStatus | null;
  has_file: boolean;
}
export type TimelinePage = Page<TimelineEvent> & { timezone: string };

export const TIMELINE_CATEGORIES = [
  { value: "", label: "Everything" },
  { value: "conditions", label: "Conditions and allergies" },
  { value: "medications", label: "Medicines and prescriptions" },
  { value: "doses", label: "Doses" },
  { value: "labs", label: "Lab results" },
  { value: "readings", label: "Weight and blood pressure" },
  { value: "documents", label: "Documents" },
  { value: "appointments", label: "Appointments" },
  { value: "emergency", label: "Emergency practice" },
  { value: "sharing", label: "Sharing" },
];

const KINDS: Record<string, string> = {
  condition_added: "Condition",
  condition_resolved: "Condition resolved",
  allergy_recorded: "Allergy",
  prescription_added: "Prescription",
  medication_started: "Medicine started",
  medication_stopped: "Medicine stopped",
  dose_taken: "Dose taken",
  dose_skipped: "Dose skipped",
  lab_result: "Lab result",
  weight_measured: "Weight",
  blood_pressure_measured: "Blood pressure",
  pulse_measured: "Pulse",
  document_added: "Document",
  appointment_requested: "Appointment requested",
  appointment_confirmed: "Appointment confirmed by the clinic",
  appointment_declined: "Appointment declined by the clinic",
  appointment_cancelled: "Appointment request cancelled",
  visit_recorded: "Visit to the doctor",
  visit_missed: "Missed visit",
  emergency_practice: "Emergency practice run",
  access_given: "Access given",
  access_withdrawn: "Access withdrawn",
};
/** A newer server may send kinds this build does not know: say something true and plain. */
export const kindLabel = (kind: string) => KINDS[kind] ?? "Health event";

const FALLBACK_TITLE: Record<string, string> = {
  prescription_added: "Prescriber not recorded",
  emergency_practice: "Nobody was contacted",
};
export const eventTitle = (e: TimelineEvent) => e.title || FALLBACK_TITLE[e.kind] || "No name recorded";

const PAGES: Record<string, string> = {
  conditions: "/profile",
  medications: "/medications",
  doses: "/medications",
  labs: "/labs",
  readings: "/vitals",
  appointments: "/care",
  emergency: "/emergency",
  sharing: "/share",
};
export const eventHref = (e: TimelineEvent) => PAGES[e.category];

/** Neighbouring events of one day become one group. The server already sorts by day. */
export function groupByDay(events: TimelineEvent[]): Array<{ day: string; events: TimelineEvent[] }> {
  const groups: Array<{ day: string; events: TimelineEvent[] }> = [];
  for (const e of events) {
    const last = groups[groups.length - 1];
    if (last?.day === e.day) last.events.push(e);
    else groups.push({ day: e.day, events: [e] });
  }
  return groups;
}

export const formatTime = (iso: string, timeZone: string) =>
  new Date(iso).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone });

import type { SharedSummary } from "@/lib/sharing";
import type { Schedule } from "@/lib/types";

export type Permission = "view_profile" | "view_medications" | "manage_medications" | "manage_reminders" | "view_records" | "view_appointments" | "emergency_access";
export type GrantStatus = "waiting" | "active" | "expired" | "ended";

export interface GrantGiven {
  id: string;
  caregiver_name: string;
  caregiver_email: string;
  permissions: Permission[];
  status: GrantStatus;
  expires_at: string | null;
  accepted_at: string | null;
  created_at: string;
}
export interface GrantReceived {
  id: string;
  patient_id: string | null;
  patient_name: string;
  permissions: Permission[];
  status: GrantStatus;
  expires_at: string | null;
  /** A child this person looks after, with full access until `adult_on`. */
  dependent?: boolean;
  adult_on?: string | null;
  /** Where the child gets the code for taking over the profile. */
  handover_email?: string | null;
  /** Who asks this person to look after the child. */
  invited_by?: string | null;
}
type ConsentText = { language: string; label: string; description: string; hash: string };
export interface Grants {
  given: GrantGiven[];
  received: GrantReceived[];
  consent: ConsentText;
  /** Only while children can be added. */
  guardian_consent?: ConsentText | null;
}
/** Somebody who looks after a child, or was asked to. */
export interface Guardian {
  id: string;
  name: string;
  email: string;
  status: GrantStatus;
  you: boolean;
  can_end: boolean;
}
export interface CaregiverView {
  patient_name: string;
  dependent?: boolean;
  timezone: string;
  permissions: Permission[];
  summary: SharedSummary;
  appointments: Array<{ doctor_name: string; preferred_date: string; preferred_window: string; status: string }> | null;
}
export interface FamilyAccess {
  id: string;
  caregiver_name: string;
  resource_type: string;
  action: "viewed" | "blocked" | "changed";
  medicine: string | null;
  created_at: string;
}

export interface FamilyMedicine {
  id: string;
  display_name: string;
  strength_text: string | null;
  dose_text: string | null;
  instructions: string | null;
  status: "active" | "paused" | "stopped";
}

export interface FamilyReminders {
  timezone: string;
  medicines: Array<{
    medication_id: string;
    display_name: string;
    strength_text: string | null;
    status: "active" | "paused";
    as_needed: boolean;
    schedules: Schedule[];
  }>;
}

export const PERMISSIONS: Array<{ id: Permission; label: string; hint: string }> = [
  { id: "view_profile", label: "Health profile", hint: "Name, birth date, blood group, conditions and allergies." },
  { id: "view_medications", label: "Medicines", hint: "Names, strengths and directions. Not whether a dose was taken." },
  { id: "manage_medications", label: "Change my medicines", hint: "Add, change, pause and stop them. Pausing or stopping one also ends its reminders. We tell you each time." },
  { id: "manage_reminders", label: "Reminder times", hint: "See, add, change and turn off the times I am reminded of my medicines. We tell you each time." },
  { id: "view_records", label: "Lab results and records", hint: "Results and the list of records. Files and notes stay with you." },
  { id: "view_appointments", label: "Appointments", hint: "Doctor, day and status. Not the reason for the visit." },
  { id: "emergency_access", label: "Emergency summary", hint: "What I chose on the Emergency page, such as allergies and contacts. I can see when they open it." },
];

export const RELATIONSHIPS = [
  { value: "parent", label: "Parent" },
  { value: "grandparent", label: "Grandparent" },
  { value: "sibling", label: "Brother or sister" },
  { value: "legal_guardian", label: "Legal guardian" },
  { value: "other", label: "Someone else who looks after them" },
];

export const permissionLabel = (id: string) => PERMISSIONS.find((p) => p.id === id)?.label ?? "Health information";
export const permissionList = (ids: Permission[]) => ids.map(permissionLabel).join(", ");

export const DURATIONS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "3 months" },
  { value: "365", label: "1 year" },
  { value: "", label: "Until I end it" },
];

/** The two "change" permissions only make sense together with seeing the medicines. */
export const NEEDS_MEDICINES: Permission[] = ["manage_medications", "manage_reminders"];

/** Times of the patient as they are on this device's clock today, or null when both clocks agree. */
export function timesHere(times: string[], timeZone: string, now = new Date(), here?: string): string[] | null {
  const minutes = (zone?: string) => {
    const [h, m] = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: zone }).format(now).split(":").map(Number);
    return h! * 60 + m!;
  };
  const shift = minutes(here) - minutes(timeZone);
  if (shift === 0) return null;
  return times.map((t) => {
    const [h, m] = t.split(":").map(Number);
    const at = (((h! * 60 + m! + shift) % 1440) + 1440) % 1440;
    return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
  });
}

/** The page of one person. */
export const personHref = (patientId: string) => `/family/person?id=${encodeURIComponent(patientId)}`;

export const until = (expires: string | null) => (expires ? `Until ${new Date(expires).toLocaleDateString()}` : "Until it is ended");

export const APPOINTMENT_STATUS: Record<string, string> = {
  request_only: "Noted here, not sent to the clinic",
  sent: "Sent, waiting for the clinic",
  confirmed: "Confirmed",
  declined: "Declined by the clinic",
  completed: "Visit recorded",
  no_show: "Missed",
};

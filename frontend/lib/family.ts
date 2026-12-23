import type { SharedSummary } from "@/lib/sharing";

export type Permission = "view_profile" | "view_medications" | "manage_medications" | "view_records" | "view_appointments";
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
}
export interface Grants {
  given: GrantGiven[];
  received: GrantReceived[];
  consent: { language: string; label: string; description: string; hash: string };
}
export interface CaregiverView {
  patient_name: string;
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

export const PERMISSIONS: Array<{ id: Permission; label: string; hint: string }> = [
  { id: "view_profile", label: "Health profile", hint: "Name, birth date, blood group, conditions and allergies." },
  { id: "view_medications", label: "Medicines", hint: "Names, strengths and directions. Not whether a dose was taken." },
  { id: "manage_medications", label: "Change my medicines", hint: "Add, change, pause and stop them. This also changes your reminders. We tell you each time." },
  { id: "view_records", label: "Lab results and records", hint: "Results and the list of records. Files and notes stay with you." },
  { id: "view_appointments", label: "Appointments", hint: "Doctor, day and status. Not the reason for the visit." },
];

export const permissionLabel = (id: string) => PERMISSIONS.find((p) => p.id === id)?.label ?? "Health information";
export const permissionList = (ids: Permission[]) => ids.map(permissionLabel).join(", ");

export const DURATIONS = [
  { value: "30", label: "30 days" },
  { value: "90", label: "3 months" },
  { value: "365", label: "1 year" },
  { value: "", label: "Until I end it" },
];

export const until = (expires: string | null) => (expires ? `Until ${new Date(expires).toLocaleDateString()}` : "Until it is ended");

export const APPOINTMENT_STATUS: Record<string, string> = {
  request_only: "Noted here, not sent to the clinic",
  sent: "Sent, waiting for the clinic",
  confirmed: "Confirmed",
  declined: "Declined by the clinic",
  completed: "Visit recorded",
  no_show: "Missed",
};

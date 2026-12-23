/** Shapes returned by /security, and the plain-words label for each audited account event. */
export interface SessionRow {
  id: string;
  device_name: string | null;
  device_platform: string | null;
  created_at: string;
  last_seen_at: string | null;
  expires_at: string;
  current: boolean;
}
export interface MfaStatus {
  enabled: boolean;
  enabled_at: string | null;
  recovery_codes_left: number;
  available: boolean;
  required: boolean;
}
export interface ActivityRow {
  id: string;
  action: string;
  ip: string | null;
  created_at: string;
}

/** Known events have words of their own; anything newer falls back to a tidied action name. */
const LABELS: Record<string, string> = {
  "auth.login": "Signed in",
  "auth.login_google": "Signed in with Google",
  "auth.login_failed": "Failed sign-in attempt",
  "auth.logout": "Signed out",
  "auth.register": "Account created",
  "auth.email_verified": "Email address confirmed",
  "auth.email_verify_failed": "Wrong email confirmation code",
  "auth.mfa_failed": "Wrong two-step code",
  "auth.mfa_recovery_used": "Recovery code used to sign in",
  "auth.password_reset": "Password reset by email",
  "auth.password_reset_requested": "Password reset requested",
  "security.mfa_enabled": "Two-step sign-in turned on",
  "security.mfa_disabled": "Two-step sign-in turned off",
  "security.mfa_recovery_regenerated": "New recovery codes created",
  "security.other_sessions_revoked": "Other devices signed out",
  "security.password_changed": "Password changed",
  "security.session_revoked": "A device was signed out",
};

export function activityLabel(action: string): string {
  if (LABELS[action]) return LABELS[action];
  const text = action.split(".").slice(1).join(" ").replace(/_/g, " ") || action;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

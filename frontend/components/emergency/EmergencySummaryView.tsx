import { VerificationBadge } from "@/components/ui/primitives";
import { telFor, type EmergencySummary } from "@/lib/emergency";

/** Only what the patient chose to include. Shown to the patient, and to a caregiver they allowed. */
export function EmergencySummaryView({ summary }: { summary: EmergencySummary }) {
  return (
    <div className="space-y-3 rounded-lg border-2 border-ink p-4" aria-live="polite">
      <p className="text-xl font-bold text-ink">{summary.display_name}</p>
      {summary.blood_group && (
        <p className="flex flex-wrap items-center gap-2 text-base text-ink">
          Blood group <strong>{summary.blood_group}</strong>
          {summary.blood_group_verification_status && <VerificationBadge status={summary.blood_group_verification_status} />}
        </p>
      )}
      {summary.allergies && (
        <div>
          <p className="text-sm font-semibold uppercase text-ink-soft">Allergies</p>
          {summary.allergies.length === 0 ? (
            <p className="text-sm text-ink-soft">None recorded.</p>
          ) : (
            <ul className="space-y-0.5 text-base">
              {summary.allergies.map((a, i) => (
                <li key={i}>
                  <strong>{a.substance}</strong>
                  {a.reaction ? `: ${a.reaction}` : ""}
                  {a.severity ? ` (${a.severity})` : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {summary.conditions && (
        <div>
          <p className="text-sm font-semibold uppercase text-ink-soft">Conditions</p>
          <p className="text-base">{summary.conditions.length ? summary.conditions.map((c) => c.display_name).join(", ") : "None recorded."}</p>
        </div>
      )}
      {summary.medications && (
        <div>
          <p className="text-sm font-semibold uppercase text-ink-soft">Medicines listed</p>
          <p className="text-base">
            {summary.medications.length
              ? summary.medications.map((m) => [m.display_name, m.strength_text, m.dose_text].filter(Boolean).join(" ")).join("; ")
              : "None recorded."}
          </p>
        </div>
      )}
      {summary.contacts && (
        <div>
          <p className="text-sm font-semibold uppercase text-ink-soft">Contacts</p>
          {summary.contacts.length === 0 ? (
            <p className="text-sm text-ink-soft">None recorded.</p>
          ) : (
            <ul className="text-base">
              {summary.contacts.map((c, i) => (
                <li key={i}>
                  {c.name}
                  {c.relationship ? ` (${c.relationship})` : ""}:{" "}
                  {telFor(c.phone_e164) ? (
                    <a href={telFor(c.phone_e164)!} className="inline-flex min-h-control items-center font-medium text-teal-700 underline">{c.phone_e164}</a>
                  ) : (
                    c.phone_e164
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ul className="list-disc space-y-0.5 pl-4 text-xs text-ink-soft">
        {summary.limitations.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </div>
  );
}

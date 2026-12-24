"use client";

import { useState } from "react";
import { FamilyEmergency } from "@/components/family/FamilyEmergency";
import { FamilyMedicines } from "@/components/family/FamilyMedicines";
import { FamilyRemindersCard } from "@/components/family/FamilyReminders";
import { SharedSummaryView } from "@/components/sharing/SharedSummaryView";
import { Alert, PageLoading } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { APPOINTMENT_STATUS, type CaregiverView } from "@/lib/family";
import { useAsync } from "@/lib/hooks";

/** Another person's information, read-only. Their name stays on top so nobody mixes up two people. */
export function PatientView({ patientId }: { patientId: string }) {
  const view = useAsync(() => api<CaregiverView>(`/family/patients/${patientId}/summary`), [patientId]);
  const [version, setVersion] = useState(0); // the reminder list follows a changed medicine
  if (view.error) {
    return (
      <Alert tone="danger" title="Not shown">
        {errorMessage(view.error)}
      </Alert>
    );
  }
  if (!view.data) return <PageLoading label="Loading their information" />;
  const { patient_name, dependent, appointments, summary, timezone, permissions } = view.data;
  const canChange = permissions.includes("manage_medications");
  const canRemind = permissions.includes("manage_reminders");
  const changes = [canChange && "medicines", canRemind && "reminder times"].filter(Boolean).join(" and ");
  return (
    <div className="space-y-5">
      <p className="rounded-lg bg-info-100 p-3 text-sm text-info-700">
        This is <strong>{patient_name}</strong>’s information, not yours. {dependent ? "What you do here is recorded." : <>{changes ? `You can change only their ${changes}, and they are told each time.` : "You can look but not change it."} They can see that you looked.</>}
      </p>
      {permissions.includes("emergency_access") && <FamilyEmergency patientId={patientId} patientName={patient_name} tells={!dependent} />}
      {summary.categories.length > 0 && <SharedSummaryView summary={summary} />}
      {canChange && (
        <FamilyMedicines
          patientId={patientId}
          patientName={patient_name}
          tells={!dependent}
          onChanged={() => {
            setVersion((v) => v + 1);
            void view.reload();
          }}
        />
      )}
      {canRemind && <FamilyRemindersCard key={version} patientId={patientId} patientName={patient_name} />}
      {appointments && (
        <section aria-label="Appointments" className="space-y-2">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">Appointments</h3>
          {appointments.length === 0 ? (
            <p className="text-sm text-ink-soft">No appointments recorded.</p>
          ) : (
            <ul className="space-y-1 text-sm text-ink">
              {appointments.map((a, i) => (
                <li key={i}>
                  {a.preferred_date}
                  {a.preferred_window === "any" ? "" : `, ${a.preferred_window}`}: {a.doctor_name}. {APPOINTMENT_STATUS[a.status] ?? a.status}
                </li>
              ))}
            </ul>
          )}
          <p className="text-xs text-ink-soft">Days are in their time zone ({timezone}).</p>
        </section>
      )}
    </div>
  );
}

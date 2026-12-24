"use client";

import { useState } from "react";
import { FamilyDoses } from "@/components/family/FamilyDoses";
import { FamilyEmergency } from "@/components/family/FamilyEmergency";
import { FamilyMedicines } from "@/components/family/FamilyMedicines";
import { FamilyRemindersCard } from "@/components/family/FamilyReminders";
import { AllergiesSection, ConditionsSection, ContactsSection } from "@/components/health/sections";
import { SharedSummaryView } from "@/components/sharing/SharedSummaryView";
import { Alert, PageLoading } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { APPOINTMENT_STATUS, type CaregiverView } from "@/lib/family";
import { useAsync } from "@/lib/hooks";

const CHILD_SECTIONS = [
  { title: "Change allergies", Section: AllergiesSection },
  { title: "Change conditions", Section: ConditionsSection },
  { title: "Change emergency contacts", Section: ContactsSection },
];

/** Another person's information, read-only. Their name stays on top so nobody mixes up two people. */
export function PatientView({ patientId }: { patientId: string }) {
  const view = useAsync(() => api<CaregiverView>(`/family/patients/${patientId}/summary`), [patientId]);
  const [version, setVersion] = useState(0); // what is built from the entries is read again after a change
  const [doses, setDoses] = useState(0);
  if (view.error) {
    return (
      <Alert tone="danger" title="Not shown">
        {errorMessage(view.error)}
      </Alert>
    );
  }
  if (!view.data) return <PageLoading label="Loading their information" />;
  const { patient_name, dependent, appointments, summary, timezone, permissions } = view.data;
  const changed = () => {
    setVersion((v) => v + 1);
    void view.reload();
  };
  const canChange = permissions.includes("manage_medications");
  const canRemind = permissions.includes("manage_reminders");
  const changes = [canChange && "medicines", canRemind && "reminder times"].filter(Boolean).join(" and ");
  return (
    <div className="space-y-5">
      <p className="rounded-lg bg-info-100 p-3 text-sm text-info-700">
        This is <strong>{patient_name}</strong>’s information, not yours. {dependent ? "What you do here is recorded." : <>{changes ? `You can change only their ${changes}, and they are told each time.` : "You can look but not change it."} They can see that you looked.</>}
      </p>
      {permissions.includes("emergency_access") && <FamilyEmergency key={`emergency-${version}`} patientId={patientId} patientName={patient_name} tells={!dependent} />}
      {summary.categories.length > 0 && <SharedSummaryView summary={summary} />}
      {canChange && (
        <FamilyMedicines
          patientId={patientId}
          patientName={patient_name}
          tells={!dependent}
          onChanged={changed}
        />
      )}
      {dependent &&
        canChange &&
        CHILD_SECTIONS.map(({ title, Section }) => (
          <section key={title} aria-label={title} className="space-y-2">
            <h3 className="text-sm font-semibold uppercase tracking-wide text-ink-soft">{title}</h3>
            <Section child={{ id: patientId, name: patient_name }} onChange={changed} />
          </section>
        ))}
      {canRemind && <FamilyRemindersCard key={`reminders-${version}`} patientId={patientId} patientName={patient_name} own={dependent} onChanged={() => setDoses((v) => v + 1)} />}
      {dependent && canRemind && <FamilyDoses key={`doses-${version}-${doses}`} patientId={patientId} patientName={patient_name} timezone={timezone} />}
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

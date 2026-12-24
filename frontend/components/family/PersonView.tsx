"use client";

import { useSearchParams } from "next/navigation";
import { PatientView } from "@/components/family/PatientView";
import { ProfileSwitcher, usePeople } from "@/components/family/ProfileSwitcher";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Alert } from "@/components/ui/primitives";

/** One other person on a page of their own. */
export function PersonView() {
  const id = useSearchParams()?.get("id") ?? "";
  const people = usePeople();
  const name = people.find((p) => p.patient_id === id)?.patient_name;
  return (
    <div className="space-y-6">
      <ProfileSwitcher people={people} current={id} />
      <PageHeader className="mb-0 lg:mb-0" title={name ?? "Family"} />
      <h2 className="sr-only">Their information</h2>
      {/* The key matters: without it one person's data would stay on screen while the next loads. */}
      {id ? <PatientView key={id} patientId={id} /> : <Alert tone="info" title="Choose a person on the Family page." />}
      <LinkButton href="/family" variant="secondary">
        Manage family access
      </LinkButton>
    </div>
  );
}

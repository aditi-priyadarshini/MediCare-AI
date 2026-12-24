"use client";

import { CalendarClock, Hospital, Pill, Stethoscope, type LucideIcon } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { AppointmentsPanel } from "@/components/care/AppointmentsPanel";
import { DoctorFinder } from "@/components/care/DoctorFinder";
import { PharmacyFinder } from "@/components/care/PharmacyFinder";
import { PageHeader } from "@/components/ui/PageHeader";
import { Alert, PageLoading } from "@/components/ui/primitives";
import { SegmentedPill, segmentedItem, segmentedRow } from "@/components/ui/Segmented";

const TABS: Array<{ id: "hospitals" | "pharmacies" | "doctors" | "appointments"; label: string; icon: LucideIcon }> = [
  { id: "pharmacies", label: "Pharmacies", icon: Pill },
  { id: "hospitals", label: "Hospitals", icon: Hospital },
  { id: "doctors", label: "Doctors", icon: Stethoscope },
  { id: "appointments", label: "Appointments", icon: CalendarClock },
];
type Tab = (typeof TABS)[number]["id"];

function CareTabs() {
  const wanted = useSearchParams()?.get("tab");
  const [tab, setTab] = useState<Tab>(TABS.some((t) => t.id === wanted) ? (wanted as Tab) : "pharmacies");

  return (
    <>
      <div role="tablist" aria-label="Care" className={segmentedRow}>
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`panel-${id}`}
            onClick={() => setTab(id)}
            className={segmentedItem(tab === id)}
          >
            {tab === id && <SegmentedPill group="care" />}
            <span className="relative inline-flex items-center justify-center gap-1.5">
              <Icon className="hidden h-4 w-4 sm:block" aria-hidden /> {label}
            </span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "pharmacies" && <PharmacyFinder key="pharmacy" />}
        {tab === "hospitals" && <PharmacyFinder key="hospital" kind="hospital" />}
        {tab === "doctors" && <DoctorFinder />}
        {tab === "appointments" && <AppointmentsPanel version={0} />}
      </div>
    </>
  );
}

export default function CarePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title="Find care"
        description="Look up pharmacies, hospitals and doctors, and keep track of appointment requests."
      />
      {/* CareTabs reads ?tab= so a finished booking can land on Appointments; Next needs a Suspense boundary for that. */}
      <Suspense fallback={<PageLoading label="Loading" />}>
        <CareTabs />
      </Suspense>
      <Alert tone="info" title="Check before you travel">
        Listings can be out of date. Every entry shows where it came from and how old it is. This is not an emergency service: in an
        emergency, call 112.
      </Alert>
    </div>
  );
}

"use client";

import { AiSafetyPanel } from "@/components/safety/AiSafetyPanel";
import { LookupCard } from "@/components/safety/LookupCard";
import { SafetyNotice } from "@/components/safety/SafetyNotice";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAiConnected } from "@/lib/ai-status";

export default function Page() {
  const ai = useAiConnected();
  return (
    <div className="space-y-6">
      <PageHeader title="Look up a medicine" description="Search by name to see side effects, and whether it clashes with your medicines, conditions or allergies. Looking it up does not add it to your list." />
      <SafetyNotice ai={ai} />
      <LookupCard />
      {ai && <AiSafetyPanel mode="medicine" />}
    </div>
  );
}

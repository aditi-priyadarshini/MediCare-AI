"use client";

import { AiGenericsCard } from "@/components/safety/AiGenericsCard";
import { AlternativesCard } from "@/components/safety/AlternativesCard";
import { SafetyNotice } from "@/components/safety/SafetyNotice";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAiConnected } from "@/lib/ai-status";

export default function Page() {
  const ai = useAiConnected();
  return (
    <div className="space-y-6">
      <PageHeader title="Compare medicines" description="Find other products with the same ingredients, strength and form, with rough prices. These are candidates to discuss with a pharmacist, not substitutes." />
      <SafetyNotice ai={ai} />
      <AlternativesCard />
      {ai && <AiGenericsCard />}
    </div>
  );
}

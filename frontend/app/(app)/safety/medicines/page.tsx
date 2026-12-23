"use client";

import { AiSafetyPanel } from "@/components/safety/AiSafetyPanel";
import { AiReviewCard } from "@/components/safety/AiReviewCard";
import { CheckCard } from "@/components/safety/CheckCard";
import { SafetyNotice } from "@/components/safety/SafetyNotice";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAiConnected } from "@/lib/ai-status";

export default function Page() {
  const ai = useAiConnected();
  return (
    <div className="space-y-6">
      <PageHeader title="My medicines" description="Reviews what you take now against each other, your health conditions, your allergies and your age. It cannot tell you that something is safe." />
      <SafetyNotice ai={ai} />
      <CheckCard />
      {ai && <AiSafetyPanel mode="my_medicines" />}
      {ai && <AiReviewCard />}
    </div>
  );
}

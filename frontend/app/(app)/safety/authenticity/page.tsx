"use client";

import { AuthenticityCard } from "@/components/safety/AuthenticityCard";
import { SafetyNotice } from "@/components/safety/SafetyNotice";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAiConnected } from "@/lib/ai-status";

export default function Page() {
  const ai = useAiConnected();
  return (
    <div className="space-y-6">
      <PageHeader title="Is this pack genuine?" description="We can only confirm a pack when an authoritative source is connected." />
      <SafetyNotice ai={ai} />
      <AuthenticityCard />
    </div>
  );
}

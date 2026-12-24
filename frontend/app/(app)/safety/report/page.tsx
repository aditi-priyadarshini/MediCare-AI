"use client";

import { ReportCard } from "@/components/safety/ReportCard";
import { SafetyNotice } from "@/components/safety/SafetyNotice";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAiConnected } from "@/lib/ai-status";

export default function Page() {
  const ai = useAiConnected();
  return (
    <div className="space-y-6">
      <PageHeader title="Note a side effect" description="A private note of what you noticed. It is not sent to a doctor. If you feel very unwell, get medical help now." />
      <SafetyNotice ai={ai} />
      <ReportCard />
    </div>
  );
}

"use client";

import { AuthenticityCard } from "@/components/safety/AuthenticityCard";
import { PageHeader } from "@/components/ui/PageHeader";

export default function Page() {
  return (
    <div className="space-y-6">
      <PageHeader title="Is this pack genuine?" description="Scan the code on the box to see its expiry date and batch, then compare them with the print." />
      <AuthenticityCard />
    </div>
  );
}

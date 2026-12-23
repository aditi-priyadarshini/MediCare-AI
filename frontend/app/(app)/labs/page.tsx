import { Suspense } from "react";
import { LabsSection } from "@/components/records/LabsSection";

// Reads ?open=, which needs a Suspense boundary.
export default function LabsPage() {
  return (
    <Suspense>
      <LabsSection />
    </Suspense>
  );
}

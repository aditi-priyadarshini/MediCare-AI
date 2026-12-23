import { Suspense } from "react";
import { RecordsSection } from "@/components/records/RecordsSection";

// Reads ?open=, which needs a Suspense boundary.
export default function RecordsPage() {
  return (
    <Suspense>
      <RecordsSection />
    </Suspense>
  );
}

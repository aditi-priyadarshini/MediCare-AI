import { Suspense } from "react";
import { PersonView } from "@/components/family/PersonView";
import { PageLoading } from "@/components/ui/primitives";

/** /family/person?id=<patient>. A query parameter, so the page can also be packed into the app. */
export default function PersonPage() {
  return (
    <Suspense fallback={<PageLoading />}>
      <PersonView />
    </Suspense>
  );
}

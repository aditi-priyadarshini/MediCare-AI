import { Alert } from "@/components/ui/primitives";

/**
 * Shown on every safety page. It says where answers on this server really come from, so it never
 * credits (or blames) an AI that is not connected.
 */
export function SafetyNotice({ ai }: { ai: boolean | null }) {
  return ai ? (
    <Alert tone="info" title="Some answers here are written by AI">
      The AI can be wrong or incomplete, and “no interaction found” does not mean something is safe. Ask a pharmacist or your
      prescriber before you start, stop or change a medicine.
    </Alert>
  ) : (
    <Alert tone="info" title="“No match” does not mean safe">
      Checks compare your medicines with a limited set of sourced rules, so something real can be missing. Ask a pharmacist or
      your prescriber before you start, stop or change a medicine.
    </Alert>
  );
}

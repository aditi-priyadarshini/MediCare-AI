/** One quiet line on the safety pages. It mentions AI only when a model is connected. */
export function SafetyNotice({ ai }: { ai: boolean | null }) {
  return (
    <p className="text-sm text-ink-soft">
      {ai && "Some answers are written by AI. "}
      “Nothing found” does not mean safe: ask a pharmacist or your doctor before you start, stop or change a medicine.
    </p>
  );
}

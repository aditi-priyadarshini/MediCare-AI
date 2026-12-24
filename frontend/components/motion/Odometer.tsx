const DIGITS = "0123456789".split("");

/**
 * A number whose digits roll to their new value. Idea: "Animate Digits" (21st.dev/@unlumen).
 * The rolling is a CSS transition, so reduced motion turns it off. Decorative: the element around it
 * has to say the number in words.
 */
export function Odometer({ value }: { value: number }) {
  const digits = String(Math.max(0, Math.trunc(value))).split("");
  return (
    <span aria-hidden className="inline-flex leading-none tnum">
      {digits.map((d, i) => (
        // Counted from the right: the ones stay the ones when a digit is added.
        <span key={digits.length - i} className="odometer-digit">
          <span className="odometer-reel" style={{ transform: `translateY(-${Number(d) * 10}%)` }}>
            {DIGITS.map((n) => <span key={n}>{n}</span>)}
          </span>
        </span>
      ))}
    </span>
  );
}

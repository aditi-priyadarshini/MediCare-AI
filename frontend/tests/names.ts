const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, " ").trim();

/**
 * Buttons and links whose accessible name does not contain the words on them (WCAG 2.5.3).
 * Somebody using voice control says what they see. axe has a rule for this, but it finds nothing in jsdom.
 */
export function misnamed(root: ParentNode): string[] {
  return [...root.querySelectorAll("button[aria-label], a[aria-label]")].flatMap((el) => {
    const copy = el.cloneNode(true) as Element;
    copy.querySelectorAll("[aria-hidden=true], .sr-only, svg").forEach((x) => x.remove());
    const [seen, name] = [copy.textContent ?? "", el.getAttribute("aria-label")!];
    return plain(name).includes(plain(seen)) ? [] : [`“${seen.trim()}” is announced as “${name}”`];
  });
}

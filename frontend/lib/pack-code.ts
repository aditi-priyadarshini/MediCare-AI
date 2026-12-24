/**
 * Reads what the code on a medicine pack says. Pure text work: nothing here can tell whether a pack is
 * genuine, because a copied pack carries a copied code. It can show that a code is damaged, that the
 * pack has expired, and what batch the code names, to compare with the print.
 */
export interface PackCode {
  raw: string;
  /** Product number (GTIN / EAN), digits only. */
  gtin: string | null;
  /** The last digit is calculated from the others. False: misread or badly made. */
  gtinValid: boolean | null;
  batch: string | null;
  serial: string | null;
  /** YYYY-MM-DD */
  expiry: string | null;
  made: string | null;
  /** Host name when the code is a web address. It is shown, never opened by itself. */
  site: string | null;
}

const FIXED: Record<string, number> = { "00": 18, "01": 14, "02": 14, "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2 };
const VARIABLE = /^(10|21|22|30|37|240|241|250|71[0-6])/;
const GS = "\u001d";

export function gtinIsValid(digits: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(digits)) return false;
  let sum = 0;
  for (let i = digits.length - 2, weight = 3; i >= 0; i--, weight = 4 - weight) sum += Number(digits[i]) * weight;
  return (10 - (sum % 10)) % 10 === Number(digits.at(-1));
}

/** YYMMDD. Day 00 means the last day of the month. */
function gs1Date(v: string): string | null {
  const [y, m, d] = [2000 + Number(v.slice(0, 2)), Number(v.slice(2, 4)), Number(v.slice(4, 6))];
  if (!/^\d{6}$/.test(v) || m < 1 || m > 12) return null;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > last) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d || last).padStart(2, "0")}`;
}

/** GS1 fields by their number, or null when the text is not made of them from start to end. */
function gs1Fields(text: string): Record<string, string> | null {
  const out: Record<string, string> = {};
  if (/^\(\d{2,4}\)/.test(text)) {
    for (const m of text.matchAll(/\((\d{2,4})\)([^(]*)/g)) out[m[1]!] = m[2]!.trim();
    return out;
  }
  let rest = text.replace(/^\][A-Za-z]\d/, "").replaceAll("<GS>", GS);
  if (rest.startsWith(GS)) rest = rest.slice(1);
  while (rest) {
    const two = rest.slice(0, 2);
    const fixed = FIXED[two];
    if (fixed) {
      const value = rest.slice(2, 2 + fixed);
      if (value.length !== fixed || !/^\d+$/.test(value)) return null;
      out[two] = value;
      rest = rest.slice(2 + fixed);
    } else {
      const ai = VARIABLE.exec(rest)?.[1];
      if (!ai) return null;
      const end = rest.indexOf(GS);
      out[ai] = rest.slice(ai.length, end < 0 ? undefined : end);
      if (!out[ai] || out[ai].length > 30) return null;
      rest = end < 0 ? "" : rest.slice(end);
    }
    if (rest.startsWith(GS)) rest = rest.slice(1);
  }
  return Object.keys(out).length ? out : null;
}

export function readPackCode(input: string): PackCode {
  const raw = input.trim();
  const out: PackCode = { raw, gtin: null, gtinValid: null, batch: null, serial: null, expiry: null, made: null, site: null };
  if (/^\d{8}$|^\d{12,14}$/.test(raw)) {
    out.gtin = raw;
  } else if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw);
      out.site = url.hostname;
      // GS1 Digital Link: /01/<product>/10/<batch>?17=<expiry>
      const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      const at = (ai: string) => { const i = parts.indexOf(ai); return i >= 0 ? (parts[i + 1] ?? null) : url.searchParams.get(ai); };
      if (/^\d{8,14}$/.test(at("01") ?? "")) {
        out.gtin = at("01");
        out.batch = at("10");
        out.serial = at("21");
        out.expiry = gs1Date(at("17") ?? "");
      }
    } catch {
      /* not an address after all: only the text is shown */
    }
  } else {
    const f = gs1Fields(raw);
    // One stray field can be found in any number. A pack's code always names the product.
    if (f?.["01"]) {
      out.gtin = f["01"];
      out.batch = f["10"] ?? null;
      out.serial = f["21"] ?? null;
      out.expiry = gs1Date(f["17"] ?? "");
      out.made = gs1Date(f["11"] ?? "");
    }
  }
  if (out.gtin) out.gtinValid = gtinIsValid(out.gtin);
  return out;
}

export type PackFinding = "expired" | "bad_number" | "expires_soon" | "readable" | "unknown";

/** The most serious thing the code itself shows. `today` is YYYY-MM-DD in the person's own calendar. */
export function packFinding(code: PackCode, today: string): PackFinding {
  if (code.expiry && code.expiry < today) return "expired";
  if (code.gtinValid === false) return "bad_number";
  if (code.expiry && Date.parse(code.expiry) - Date.parse(today) <= 60 * 86_400_000) return "expires_soon";
  return code.gtin ? "readable" : "unknown";
}

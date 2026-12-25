// Server only. The public forms are kept in Google Sheets. The browser posts to this site and the server
// passes the entry on, so the Content-Security-Policy stays "requests only to this origin".
const MAX_BODY = 8_000;
const WINDOW = 10 * 60_000;
const LIMIT = 20; // entries per address in ten minutes: a family or a classroom behind one address still fits
const recent = new Map<string, number[]>();

const reply = (status: number, error?: string) => Response.json(error ? { ok: false, error } : { ok: true }, { status });

function tooMany(address: string) {
  const now = Date.now();
  if (recent.size > 5_000) recent.clear();
  const times = (recent.get(address) ?? []).filter((t) => now - t < WINDOW);
  recent.set(address, [...times, now]);
  return times.length >= LIMIT;
}

/** Reads a JSON entry, turns it into the request the sheet's script expects, and reports whether it was saved. */
export async function forwardToSheet(request: Request, url: string, build: (entry: Record<string, unknown>) => RequestInit | null) {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return reply(403, "forbidden");
  const raw = await request.text();
  if (raw.length > MAX_BODY) return reply(413, "too large");
  let entry: unknown;
  try { entry = JSON.parse(raw); } catch { return reply(400, "bad request"); }
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return reply(400, "bad request");
  if ((entry as Record<string, unknown>).website) return reply(200); // hidden field that only bots fill in
  const init = build(entry as Record<string, unknown>);
  if (!init) return reply(400, "bad request");
  if (tooMany(request.headers.get("x-forwarded-for")?.split(",").pop()?.trim() ?? "unknown")) return reply(429, "too many");
  try {
    const res = await fetch(url, { ...init, method: "POST", signal: AbortSignal.timeout(25_000) });
    const text = await res.text();
    // Google answers 200 with a web page when the script itself fails.
    const failed = !res.ok || /^\s*</.test(text) || /"(ok|success)"\s*:\s*false|"(result|status)"\s*:\s*"error"/i.test(text);
    if (failed) throw new Error(`sheet answered ${res.status}`);
    return reply(200);
  } catch (err) {
    console.error("Form entry not saved:", err instanceof Error ? err.message : "unknown error"); // never the entry itself
    return reply(502, "not saved");
  }
}

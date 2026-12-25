import { forwardToSheet } from "@/lib/sheet-forms";

// ".web.ts": only the website has this route. The Android bundle is static files (see next.config.mjs).
const SHEET = process.env.FEEDBACK_SHEET_URL || "https://script.google.com/macros/s/AKfycbzFWoMrYg83430_nI8z6VH_s3WvUvhuXs0vTgU0nmizcbd73FBhoco36z6pTAEZuVmAgg/exec";

export function POST(request: Request) {
  return forwardToSheet(request, SHEET, (entry) => Array.isArray(entry.answers) ? { headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(entry) } : null);
}

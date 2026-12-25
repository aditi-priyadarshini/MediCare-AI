import { forwardToSheet } from "@/lib/sheet-forms";

const SHEET = process.env.WAITLIST_SHEET_URL || "https://script.google.com/macros/s/AKfycbxdLvnCZVNLNZyjabHxQhxEnVpdfmZMudJEFYk3YGUWiSohxQpNcPK0bPvJ-u6pdu2a/exec";

export function POST(request: Request) {
  return forwardToSheet(request, SHEET, (entry) => {
    const text = (key: string, max: number) => (typeof entry[key] === "string" ? entry[key].trim().slice(0, max) : "");
    const name = text("name", 80), email = text("email", 120), phone = text("phone", 20);
    const formula = [name, email].some((v) => /^[=+\-@]/.test(v)); // would run in the sheet
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || formula || (phone && !/^[+\d][\d\s().-]{6,18}$/.test(phone))) return null;
    return { body: new URLSearchParams({ name, email, phone, source: "medicare-ai app" }) };
  });
}

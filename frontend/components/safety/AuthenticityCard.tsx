"use client";

import { ExternalLink, ScanBarcode } from "lucide-react";
import { useState } from "react";
import { PackScanner } from "@/components/safety/PackScanner";
import { Alert, Button, Card, TextField } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { packFinding, readPackCode, type PackCode, type PackFinding } from "@/lib/pack-code";
import { formatDate, todayISO } from "@/lib/records";
import { AUTH_TEXT } from "@/lib/safety";
import type { Authenticity } from "@/lib/types";

const FINDING: Record<PackFinding, { tone: "danger" | "warning" | "info"; title: string; text: string }> = {
  expired: { tone: "danger", title: "This pack has expired", text: "Do not take it. Ask a pharmacist for a new pack and how to dispose of this one." },
  bad_number: { tone: "warning", title: "The product number is not valid", text: "Scan it once more. If it stays like this, the code was badly made: show the pack to a pharmacist before using it." },
  expires_soon: { tone: "warning", title: "This pack expires soon", text: "Check that it lasts for your whole course." },
  readable: { tone: "info", title: "The code can be read", text: "Now compare it with the pack. This does not prove that the pack is genuine: a copied pack carries a copied code." },
  unknown: { tone: "info", title: "This code does not name a product", text: "What it says is shown below. Look for a square code near the batch number, or type the numbers." },
};

const COMPARE = [
  "Batch number and expiry date are the same on the box, on the strip and below.",
  "The maker’s name and address are printed clearly, without spelling mistakes.",
  "The seal was closed, and the tablets look as they always did.",
];

function Finding({ code }: { code: PackCode }) {
  const f = FINDING[packFinding(code, todayISO())];
  const rows: Array<[string, string | null]> = [
    ["Expiry date", code.expiry && formatDate(code.expiry)],
    ["Batch", code.batch],
    ["Made on", code.made && formatDate(code.made)],
    ["Serial number", code.serial],
    ["Product number", code.gtin],
    ["Leads to", code.site],
  ];
  const known = rows.filter((r): r is [string, string] => Boolean(r[1]));
  return (
    <div className="space-y-4">
      <Alert tone={f.tone} title={f.title}>{f.text}</Alert>
      {known.length > 0 ? (
        <dl className="grid gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-2">
          {known.map(([k, v]) => (
            <div key={k} className="bg-surface p-3.5">
              <dt className="text-sm text-ink-soft">{k}</dt>
              <dd className="mt-0.5 break-all text-base font-semibold text-ink tnum">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="break-all rounded-lg bg-sunken p-3.5 text-sm text-ink">{code.raw.slice(0, 300)}</p>
      )}
      {code.site && (
        <p className="text-sm text-ink-soft">
          Open it only if you know this address: a false code can lead to a false page.{" "}
          <a href={code.raw} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex min-h-[44px] items-center gap-1 font-semibold text-teal-700 underline">
            Open {code.site} <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </a>
        </p>
      )}
      <div>
        <h3 className="text-h3 text-navy-900">Compare it with the pack</h3>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-ink">{COMPARE.map((c) => <li key={c}>{c}</li>)}</ul>
        <p className="mt-3 text-sm text-ink">
          If anything does not fit, do not take it. Keep the pack and the bill, and show them to a pharmacist or your state’s drugs control office.
        </p>
      </div>
    </div>
  );
}

export function AuthenticityCard() {
  const [scanning, setScanning] = useState(false);
  const [barcode, setBarcode] = useState("");
  const [lot, setLot] = useState("");
  const [code, setCode] = useState<PackCode | null>(null);
  const [result, setResult] = useState<Authenticity | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check(text: string, typedLot: string) {
    const read = text ? readPackCode(text) : null;
    setCode(read);
    setResult(null);
    setFailure(null);
    setBusy(true);
    try {
      // Only the product and batch numbers, as far as they fit; never the picture.
      const body = { barcode: (read?.gtin ?? text).slice(0, 64) || undefined, lot_number: (typedLot || read?.batch || "").slice(0, 64) || undefined };
      setResult(await api<Authenticity>("/safety/authenticity/check", { method: "POST", body }));
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!barcode.trim() && !lot.trim()) return setFailure("Enter a barcode or a lot number.");
    void check(barcode.trim(), lot.trim());
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Card className="space-y-5">
        {scanning ? (
          <PackScanner
            onClose={() => setScanning(false)}
            onCode={(text) => {
              setScanning(false);
              setBarcode(text.replace(/[\u0000-\u001f]/g, " "));
              void check(text, "");
            }}
          />
        ) : (
          <button type="button" onClick={() => setScanning(true)} className="group flex w-full items-center gap-4 rounded-xl bg-brand-900 p-5 text-left text-white transition duration-fast hover:bg-brand-800 active:scale-[0.98]">
            <span aria-hidden className="flex h-14 w-14 shrink-0 items-center justify-center rounded-card bg-white/10 text-teal-500"><ScanBarcode className="h-7 w-7" /></span>
            <span>
              <span className="block text-h3">Scan the pack</span>
              <span className="mt-0.5 block text-sm text-white/85">Reads the expiry date and batch from the code on the box</span>
            </span>
          </button>
        )}
        <form onSubmit={submit} noValidate className="space-y-3 border-t border-line pt-5">
          <h2 className="text-h3 text-navy-900">Or type the numbers</h2>
          <TextField label="Barcode" value={barcode} onChange={(e) => setBarcode(e.target.value)} maxLength={300} optional />
          <TextField label="Lot number" value={lot} onChange={(e) => setLot(e.target.value)} maxLength={64} optional />
          <Button type="submit" loading={busy}>Check</Button>
        </form>
      </Card>
      {/* On a phone the answer comes first: below the form nobody would see it arrive. */}
      <div aria-live="polite" className="order-first empty:hidden lg:order-none">
        {(code || result || failure) && (
          <Card className="space-y-4">
            {code && <Finding code={code} />}
            {failure && <Alert tone="danger" title="Could not check">{failure}</Alert>}
            {result && (
              <div className="space-y-2">
                <Alert tone={result.status === "verified" ? "success" : "info"} title={AUTH_TEXT[result.status]}>
                  {result.detail}
                  {result.source ? ` Source: ${result.source}.` : ""}
                </Alert>
                <p className="text-sm text-ink-soft">{result.note}</p>
              </div>
            )}
          </Card>
        )}
      </div>
    </div>
  );
}

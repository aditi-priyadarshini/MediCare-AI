"use client";

import { useState } from "react";
import { ConfirmationDialog } from "@/components/ui/Dialog";
import { ErrorState } from "@/components/ui/ErrorState";
import { LinkButton } from "@/components/ui/LinkButton";
import { PageHeader } from "@/components/ui/PageHeader";
import { Pagination } from "@/components/ui/Pagination";
import { Alert, Button, Card, EmptyState, PageLoading } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { useAsync } from "@/lib/hooks";
import { formatDate } from "@/lib/records";
import type { Purchase, Purchases } from "@/lib/types";

const PAGE = 20;
const rupees = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR" }).format(n);
const title = (p: Purchase) => [p.medication_name, p.strength_text].filter(Boolean).join(" ");

export function PurchasesView() {
  const [offset, setOffset] = useState(0);
  const list = useAsync(() => api<Purchases>(`/medications/purchases?limit=${PAGE}&offset=${offset}`), [offset]);
  const [wrong, setWrong] = useState<Purchase | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const d = list.data;

  async function remove() {
    if (!wrong) return;
    setBusy(true);
    setFailure(null);
    try {
      await api(`/supplies/${wrong.id}`, { method: "PATCH", body: { status: "entered_in_error" } });
      if (d && d.items.length === 1 && offset > 0) setOffset(offset - PAGE);
      else await list.reload();
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setWrong(null);
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0"
        title="What you bought"
        description="Every pack you added to a medicine."
        actions={
          <LinkButton href="/medications" variant="secondary">
            Back to medicines
          </LinkButton>
        }
      />
      {failure && (
        <Alert tone="danger" title="Not removed">
          {failure}
        </Alert>
      )}
      {list.error ? (
        <ErrorState title="Could not load your purchases" onRetry={() => void list.reload()} />
      ) : !d ? (
        <PageLoading label="Loading your purchases" />
      ) : d.total === 0 ? (
        <EmptyState title="No packs yet">Open a medicine and choose “Add a pack”. You can note the date, the shop and the price.</EmptyState>
      ) : (
        <Card aria-labelledby="pur-h" className="space-y-4">
          <div>
            <h2 id="pur-h" className="text-lg font-semibold text-ink">
              {rupees(d.sum_paid_inr)} paid in total
            </h2>
            <p className="text-sm text-ink-soft">
              For {d.total} {d.total === 1 ? "pack" : "packs"}.{d.without_price > 0 && ` ${d.without_price} ${d.without_price === 1 ? "has" : "have"} no price and ${d.without_price === 1 ? "is" : "are"} not in this sum.`}
            </p>
          </div>
          <ul className="divide-y divide-line">
            {d.items.map((p) => (
              <li key={p.id} className="flex flex-wrap items-start justify-between gap-2 py-3 text-sm">
                <div className="min-w-0 break-words">
                  <p className="font-medium text-ink">{title(p)}</p>
                  <p className="text-ink-soft">
                    {formatDate(p.bought_on)} · {p.quantity}
                    {p.unit ? ` ${p.unit}` : ""}
                    {p.seller ? ` · ${p.seller}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="tnum text-ink">{p.price_paid_inr === null ? "No price" : rupees(p.price_paid_inr)}</span>
                  <Button variant="ghost" onClick={() => setWrong(p)}>
                    Remove<span className="sr-only"> {title(p)}</span>
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Pagination total={d.total} limit={PAGE} offset={offset} onChange={setOffset} busy={list.loading} />
        </Card>
      )}
      <ConfirmationDialog open={wrong !== null} destructive title="Was this added by mistake?" confirmLabel="Yes, remove it" cancelLabel="Keep it" loading={busy} onCancel={() => setWrong(null)} onConfirm={() => void remove()}>
        It disappears from this list and no longer counts as stock. For a pack you finished or threw away, keep it here.
      </ConfirmationDialog>
    </div>
  );
}

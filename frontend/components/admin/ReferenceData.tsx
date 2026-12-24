"use client";

import { useEffect, useState } from "react";
import { AdminPage, DataTable, Loaded, Td } from "@/components/admin/ui";
import { ConfirmationDialog, Dialog } from "@/components/ui/Dialog";
import { Pagination } from "@/components/ui/Pagination";
import { Alert, Button, EmptyState, SelectField, TextField } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Tabs } from "@/components/ui/Tabs";
import { api, errorMessage, fieldErrors } from "@/lib/api-client";
import type { AdminEffect, AdminIngredient, AdminMedicine, AdminSource } from "@/lib/admin";
import { useAsync } from "@/lib/hooks";
import type { Page } from "@/lib/types";

const PAGE = 25;
const today = () => new Date().toISOString().slice(0, 10);
const commas = (s?: string) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

type Field = { k: string; label: string; type?: string; optional?: boolean; hint?: string; max?: string; maxLength?: number; options?: Array<{ value: string; label: string }> };

/** One small form in a dialog. The server validates; its field messages appear beside the fields. */
function EntryDialog({ title, note, fields, initial = {}, onSubmit, onClose }: { title: string; note?: string; fields: Field[]; initial?: Record<string, string>; onSubmit: (v: Record<string, string>) => Promise<unknown>; onClose: (saved: boolean) => void }) {
  const [v, setV] = useState<Record<string, string>>(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const missing = Object.fromEntries(fields.filter((f) => !f.optional && !v[f.k]?.trim()).map((f) => [f.k, "This is needed."]));
    setErrors(missing);
    setFailure(null);
    if (Object.keys(missing).length) return;
    setBusy(true);
    try {
      await onSubmit(v);
      onClose(true);
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
      setBusy(false);
    }
  }
  return (
    <Dialog open onClose={() => onClose(false)} title={title} className="max-h-[92vh] max-w-xl overflow-y-auto">
      <form onSubmit={submit} noValidate className="space-y-4">
        {note && <p className="text-sm text-ink-soft">{note}</p>}
        {failure && <Alert tone="danger" title="Not saved">{failure}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((f) => {
            const common = { label: f.label, hint: f.hint, optional: f.optional, error: errors[f.k], value: v[f.k] ?? "" };
            return f.options ? (
              <SelectField key={f.k} {...common} options={f.options} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />
            ) : (
              <TextField key={f.k} {...common} type={f.type ?? "text"} max={f.max} maxLength={f.maxLength} onChange={(e) => setV({ ...v, [f.k]: e.target.value })} />
            );
          })}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => onClose(false)}>Cancel</Button>
          <Button type="submit" loading={busy}>Save</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Section({ note, action, children }: { note: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-[70ch] text-sm text-ink-soft">{note}</p>
        {action}
      </div>
      {children}
    </div>
  );
}

type Refs = { sources: AdminSource[]; ingredients: AdminIngredient[] };

/* ------------------------------------------------------------------ sources */
function Sources({ onChange }: { onChange: () => void }) {
  const q = useAsync(() => api<Page<AdminSource>>("/admin/sources?limit=100"), []);
  const [open, setOpen] = useState(false);
  return (
    <Section note="Every safety rule, ingredient and price must name where it came from. A source and version is added once and cannot be edited." action={<Button onClick={() => setOpen(true)}>Add a source</Button>}>
      <Loaded state={q} label="Loading sources" errorTitle="Could not load sources">
        {(d) => d.items.length === 0 ? <EmptyState title="No sources yet" /> : (
          <DataTable caption="Reference sources" head={["Name", "Version", "Country", "Reviewed", "Licence"]}>
            {d.items.map((s) => (
              <tr key={s.id}>
                <Td><span className="font-medium">{s.name}</span>{s.publisher && <span className="block text-xs text-ink-soft">{s.publisher}</span>}</Td>
                <Td>{s.version}</Td><Td>{s.jurisdiction}</Td><Td className="whitespace-nowrap tnum">{s.reviewed_at}</Td>
                <Td className="text-xs text-ink-soft">{s.licence ?? "Not recorded"}</Td>
              </tr>
            ))}
          </DataTable>
        )}
      </Loaded>
      {open && (
        <EntryDialog
          title="Add a source"
          initial={{ jurisdiction: "IN", reviewed_at: today() }}
          fields={[
            { k: "name", label: "Name", maxLength: 200 }, { k: "version", label: "Version", maxLength: 32 },
            { k: "publisher", label: "Publisher", optional: true }, { k: "url", label: "Web address", type: "url", optional: true },
            { k: "licence", label: "Licence", optional: true }, { k: "jurisdiction", label: "Country code", maxLength: 16 },
            { k: "reviewed_at", label: "Date reviewed", type: "date", max: today() },
          ]}
          onSubmit={(v) => api("/admin/sources", { method: "POST", body: { name: v.name, version: v.version, publisher: v.publisher || null, url: v.url || null, licence: v.licence || null, jurisdiction: v.jurisdiction, reviewed_at: v.reviewed_at } })}
          onClose={(saved) => { setOpen(false); if (saved) { void q.reload(); onChange(); } }}
        />
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ medicines */
function Medicines({ refs }: { refs: Refs | null }) {
  const [text, setText] = useState("");
  const [term, setTerm] = useState("");
  const [offset, setOffset] = useState(0);
  const meds = useAsync(() => api<Page<AdminMedicine>>(`/admin/medicines?limit=${PAGE}&offset=${offset}&q=${encodeURIComponent(term)}`), [term, offset]);
  const [dialog, setDialog] = useState<{ kind: "add" } | { kind: "composition" | "price"; med: AdminMedicine } | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    if (text.trim() === term) return;
    const id = setTimeout(() => { setTerm(text.trim()); setOffset(0); }, 350);
    return () => clearTimeout(id);
  }, [text, term]);
  const close = (message: string) => (ok: boolean) => { setDialog(null); if (ok) { setSaved(message); void meds.reload(); } };

  return (
    <Section note="Names, forms and strengths only. No dosing or advice is stored here." action={<Button onClick={() => setDialog({ kind: "add" })}>Add a medicine</Button>}>
      {saved && <Alert tone="success" title="Saved">{saved}</Alert>}
      <div className="max-w-md"><TextField label="Search the catalogue" type="search" value={text} onChange={(e) => setText(e.target.value)} /></div>
      <Loaded state={meds} label="Loading catalogue" errorTitle="Could not load the catalogue">
        {(d) => d.items.length === 0 ? <EmptyState title="No medicines match" /> : (
          <>
            <DataTable caption="Medicine catalogue" head={["Name", "Form", "Strength", "Origin", "Action"]}>
              {d.items.map((m) => (
                <tr key={m.id}>
                  <Td className="font-medium">{m.name}</Td><Td>{m.form ?? ""}</Td><Td>{m.strength_text ?? ""}</Td>
                  <Td className="text-ink-soft">{m.source === "seed" ? "Built in" : "Added by an administrator"}</Td>
                  <Td className="py-1.5">
                    <span className="flex gap-1">
                      <Button size="sm" variant="ghost" disabled={!refs?.ingredients.length} onClick={() => setDialog({ kind: "composition", med: m })}>Set ingredient<span className="sr-only"> of {m.name}</span></Button>
                      <Button size="sm" variant="ghost" onClick={() => setDialog({ kind: "price", med: m })}>Add price<span className="sr-only"> for {m.name}</span></Button>
                    </span>
                  </Td>
                </tr>
              ))}
            </DataTable>
            <Pagination total={d.total} limit={PAGE} offset={offset} onChange={setOffset} busy={meds.loading} />
          </>
        )}
      </Loaded>
      {dialog?.kind === "add" && (
        <EntryDialog
          title="Add a medicine to the catalogue"
          fields={[{ k: "name", label: "Name", maxLength: 120 }, { k: "form", label: "Form", hint: "For example, tablet", optional: true, maxLength: 32 }, { k: "strength", label: "Strength", hint: "For example, 500 mg", optional: true, maxLength: 64 }]}
          onSubmit={(v) => api("/admin/medicines", { method: "POST", body: { name: v.name!.trim(), form: v.form?.trim() || null, strength_text: v.strength?.trim() || null } })}
          onClose={close("The medicine is in the catalogue.")}
        />
      )}
      {dialog?.kind === "composition" && refs && (
        <EntryDialog
          title={`Ingredients of ${dialog.med.name}`}
          note="This replaces the ingredients recorded for this medicine. Safety checks use them, so copy them from the label. Leave the second one empty for a single-ingredient medicine."
          fields={[1, 2].flatMap((n): Field[] => [
            { k: `i${n}`, label: n === 1 ? "Ingredient" : "Second ingredient", optional: n === 2, options: [{ value: "", label: "Choose…" }, ...refs.ingredients.map((i) => ({ value: i.id, label: i.name }))] },
            { k: `s${n}`, label: "Strength", type: "number", optional: true },
            { k: `u${n}`, label: "Unit", hint: "For example, mg", optional: true, maxLength: 16 },
          ]).concat([{ k: "route", label: "Route", hint: "For example, oral", optional: true, maxLength: 24 }, { k: "release", label: "Release type", optional: true, maxLength: 24 }])}
          onSubmit={(v) => api(`/admin/medicines/${dialog.med.id}/composition`, {
            method: "PUT",
            body: { route: v.route || null, release_type: v.release || null, ingredients: [1, 2].filter((n) => v[`i${n}`]).map((n) => ({ ingredient_id: v[`i${n}`], strength_value: v[`s${n}`] ? Number(v[`s${n}`]) : null, strength_unit: v[`u${n}`] || null })) },
          })}
          onClose={close(`Ingredients of ${dialog.med.name} were replaced.`)}
        />
      )}
      {dialog?.kind === "price" && (
        <EntryDialog
          title={`Add a price for ${dialog.med.name}`}
          note="A price is shown to patients with its source and date. It is never presented as a live price."
          initial={{ currency: "INR", jurisdiction: "IN", observed: today(), unit: "tablet" }}
          fields={[
            { k: "source_name", label: "Where the price was seen", maxLength: 120 }, { k: "price", label: "Price", type: "number" }, { k: "currency", label: "Currency", maxLength: 3 },
            { k: "qty", label: "Pack size", type: "number" }, { k: "unit", label: "Pack unit", maxLength: 16 }, { k: "jurisdiction", label: "Country code", maxLength: 16 }, { k: "observed", label: "Seen on", type: "date", max: today() },
          ]}
          onSubmit={(v) => api(`/admin/medicines/${dialog.med.id}/prices`, { method: "POST", body: { source_name: v.source_name, price: v.price, currency: v.currency, pack_quantity: v.qty, pack_unit: v.unit, jurisdiction: v.jurisdiction, observed_at: new Date(`${v.observed}T00:00:00`).toISOString() } })}
          onClose={close(`The price for ${dialog.med.name} was added.`)}
        />
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ ingredients */
function Ingredients({ refs, reload, sourceOptions }: { refs: Refs; reload: () => void; sourceOptions: Array<{ value: string; label: string }> }) {
  const [open, setOpen] = useState(false);
  return (
    <Section note="Allergy words are matched against what patients type, so include common names." action={<Button disabled={!sourceOptions.length} onClick={() => setOpen(true)}>Add an ingredient</Button>}>
      {refs.ingredients.length === 0 ? <EmptyState title="No ingredients yet">Add a source first, then its ingredients.</EmptyState> : (
        <DataTable caption="Active ingredients" head={["Name", "Drug class", "Allergy words"]}>
          {refs.ingredients.map((i) => (
            <tr key={i.id}><Td className="font-medium">{i.name}</Td><Td>{i.drug_class ?? ""}</Td><Td className="text-ink-soft">{i.allergy_terms.join(", ")}</Td></tr>
          ))}
        </DataTable>
      )}
      {open && (
        <EntryDialog
          title="Add an ingredient"
          initial={{ source_id: sourceOptions[0]?.value ?? "" }}
          fields={[{ k: "name", label: "Name", maxLength: 120 }, { k: "drug_class", label: "Drug class", optional: true, maxLength: 80 }, { k: "terms", label: "Allergy words", hint: "Separate with commas", optional: true }, { k: "source_id", label: "Source", options: sourceOptions }]}
          onSubmit={(v) => api("/admin/ingredients", { method: "POST", body: { name: v.name, drug_class: v.drug_class || null, allergy_terms: commas(v.terms), source_id: v.source_id } })}
          onClose={(saved) => { setOpen(false); if (saved) reload(); }}
        />
      )}
    </Section>
  );
}

/* ------------------------------------------------------------------ side effects */
const FREQ = { very_common: "Very common", common: "Common", uncommon: "Uncommon", rare: "Rare", unknown: "Not known" } as const;
const SERIOUS = { mild: "Mild", moderate: "Moderate", serious: "Serious" } as const;
const opts = (o: Record<string, string>) => Object.entries(o).map(([value, label]) => ({ value, label }));

function Effects({ refs, sourceOptions }: { refs: Refs; sourceOptions: Array<{ value: string; label: string }> }) {
  const [ingredient, setIngredient] = useState("");
  const [offset, setOffset] = useState(0);
  const q = useAsync(() => api<Page<AdminEffect>>(`/admin/adverse-effects?limit=${PAGE}&offset=${offset}${ingredient ? `&ingredient_id=${ingredient}` : ""}`), [ingredient, offset]);
  const [open, setOpen] = useState(false);
  const [retire, setRetire] = useState<AdminEffect | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const name = (id: string) => refs.ingredients.find((i) => i.id === id)?.name ?? id.slice(0, 8);
  const ingredientOptions = refs.ingredients.map((i) => ({ value: i.id, label: i.name }));

  async function doRetire() {
    if (!retire) return;
    setBusy(true);
    setFailure(null);
    try {
      await api(`/admin/adverse-effects/${retire.id}/retire`, { method: "POST" });
      await q.reload();
    } catch (e) {
      setFailure(errorMessage(e));
    } finally {
      setBusy(false);
      setRetire(null);
    }
  }

  return (
    <Section note="Known side effects by ingredient, each with its source. Entries are retired, never edited." action={<Button disabled={!sourceOptions.length || !ingredientOptions.length} onClick={() => setOpen(true)}>Add a side effect</Button>}>
      {failure && <Alert tone="danger" title="Not changed">{failure}</Alert>}
      <div className="max-w-md"><SelectField label="Ingredient" value={ingredient} onChange={(e) => { setIngredient(e.target.value); setOffset(0); }} options={[{ value: "", label: "All ingredients" }, ...ingredientOptions]} /></div>
      <Loaded state={q} label="Loading side effects" errorTitle="Could not load side effects">
        {(d) => d.items.length === 0 ? <EmptyState title="No side effects recorded" /> : (
          <>
            <DataTable caption="Known side effects" head={["Ingredient", "Effect", "How often", "Seriousness", "Action"]}>
              {d.items.map((e) => (
                <tr key={e.id}>
                  <Td className="font-medium">{name(e.ingredient_id)}</Td>
                  <Td>{e.effect}{e.when_to_get_help && <span className="block text-xs text-ink-soft">{e.when_to_get_help}</span>}</Td>
                  <Td>{FREQ[e.frequency]}</Td>
                  <Td><StatusBadge tone={e.seriousness === "serious" ? "danger" : e.seriousness === "moderate" ? "caution" : "neutral"}>{SERIOUS[e.seriousness]}</StatusBadge></Td>
                  <Td className="py-1.5"><Button size="sm" variant="ghost" onClick={() => setRetire(e)}>Retire<span className="sr-only"> {e.effect}</span></Button></Td>
                </tr>
              ))}
            </DataTable>
            <Pagination total={d.total} limit={PAGE} offset={offset} onChange={setOffset} busy={q.loading} />
          </>
        )}
      </Loaded>
      {open && (
        <EntryDialog
          title="Add a side effect"
          initial={{ ingredient_id: ingredient || ingredientOptions[0]?.value || "", source_id: sourceOptions[0]?.value ?? "", frequency: "unknown", seriousness: "mild", reviewed_at: today(), jurisdiction: "IN" }}
          fields={[
            { k: "ingredient_id", label: "Ingredient", options: ingredientOptions }, { k: "effect", label: "Effect", maxLength: 200 },
            { k: "frequency", label: "How often", options: opts(FREQ) }, { k: "seriousness", label: "Seriousness", options: opts(SERIOUS) },
            { k: "help", label: "When to get help", optional: true, maxLength: 500 }, { k: "source_id", label: "Source", options: sourceOptions },
            { k: "reviewed_at", label: "Date reviewed", type: "date", max: today() }, { k: "jurisdiction", label: "Country code", maxLength: 16 },
          ]}
          onSubmit={(v) => api("/admin/adverse-effects", { method: "POST", body: { ingredient_id: v.ingredient_id, effect: v.effect, frequency: v.frequency, seriousness: v.seriousness, when_to_get_help: v.help || null, source_id: v.source_id, source_version: refs.sources.find((s) => s.id === v.source_id)?.version ?? "", reviewed_at: v.reviewed_at, jurisdiction: v.jurisdiction } })}
          onClose={(saved) => { setOpen(false); if (saved) void q.reload(); }}
        />
      )}
      <ConfirmationDialog open={retire !== null} destructive title="Retire this side effect?" confirmLabel="Yes, retire it" loading={busy} onCancel={() => setRetire(null)} onConfirm={() => void doRetire()}>
        Patients will stop seeing “{retire?.effect}”. The entry stays on record.
      </ConfirmationDialog>
    </Section>
  );
}

export function ReferenceData() {
  const refs = useAsync(async (): Promise<Refs> => {
    const [s, i] = await Promise.all([api<Page<AdminSource>>("/admin/sources?limit=100"), api<Page<AdminIngredient>>("/admin/ingredients?limit=100")]);
    return { sources: s.items, ingredients: i.items };
  }, []);
  const sourceOptions = (refs.data?.sources ?? []).map((s) => ({ value: s.id, label: `${s.name} (${s.version})` }));
  const withRefs = (render: (r: Refs) => React.ReactNode) => <Loaded state={refs} label="Loading" errorTitle="Could not load reference data">{render}</Loaded>;
  return (
    <AdminPage title="Sources & catalogue" description="The reference data behind safety checks. Entries named “US FDA label” are quoted from official US labels. They have not been reviewed by a clinician here.">
      <Tabs
        label="Reference data"
        items={[
          { id: "medicines", label: "Medicines", content: <Medicines refs={refs.data} /> },
          { id: "ingredients", label: "Ingredients", content: withRefs((r) => <Ingredients refs={r} reload={() => void refs.reload()} sourceOptions={sourceOptions} />) },
          { id: "effects", label: "Side effects", content: withRefs((r) => <Effects refs={r} sourceOptions={sourceOptions} />) },
          { id: "sources", label: "Sources", content: <Sources onChange={() => void refs.reload()} /> },
        ]}
      />
    </AdminPage>
  );
}

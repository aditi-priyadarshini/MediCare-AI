"use client";

import { useState } from "react";
import { AdminPage, DataTable, Loaded, Td } from "@/components/admin/ui";
import { ConfirmationDialog, Dialog } from "@/components/ui/Dialog";
import { Pagination } from "@/components/ui/Pagination";
import { Alert, Button, EmptyState, SelectField, TextField } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Tabs } from "@/components/ui/Tabs";
import { api, errorMessage, fieldErrors } from "@/lib/api-client";
import type { ProviderSource } from "@/lib/admin";
import type { CarePage, Doctor, Pharmacy } from "@/lib/care";
import { useAsync } from "@/lib/hooks";
import type { Page } from "@/lib/types";

const PAGE = 20;
const list = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
type Kind = "doctor" | "pharmacy" | "source" | "credential";

const FIELDS: Record<Kind, Array<{ k: string; label: string; hint?: string; optional?: boolean; type?: string }>> = {
  doctor: [
    { k: "display_name", label: "Name" },
    { k: "clinic_name", label: "Clinic", optional: true },
    { k: "specialties", label: "Specialties", hint: "Separate with commas", optional: true },
    { k: "languages", label: "Languages", hint: "Separate with commas", optional: true },
    { k: "address_line", label: "Address", optional: true },
    { k: "city", label: "City" },
    { k: "state", label: "State", optional: true },
    { k: "phone", label: "Phone", type: "tel", optional: true },
  ],
  pharmacy: [
    { k: "name", label: "Name" },
    { k: "address_line", label: "Address" },
    { k: "city", label: "City" },
    { k: "state", label: "State", optional: true },
    { k: "phone", label: "Phone", type: "tel", optional: true },
    { k: "hours_text", label: "Opening hours, as published", optional: true },
  ],
  source: [
    { k: "name", label: "Name" },
    { k: "publisher", label: "Publisher", optional: true },
    { k: "url", label: "Web address", type: "url", optional: true },
    { k: "licence", label: "Licence", optional: true },
    { k: "jurisdiction", label: "Country code" },
    { k: "stale_after_hours", label: "Out of date after (hours)", type: "number" },
  ],
  credential: [
    { k: "qualification", label: "Qualification" },
    { k: "registration_number", label: "Registration number", optional: true },
    { k: "issuing_authority", label: "Issuing council", optional: true },
  ],
};
const TITLE: Record<Kind, string> = { doctor: "Add a doctor", pharmacy: "Add a pharmacy", source: "Add a directory source", credential: "Add a credential" };

function EntryDialog({ kind, doctor, sources, onClose, onSaved }: { kind: Kind; doctor?: Doctor; sources: ProviderSource[]; onClose: () => void; onSaved: () => void }) {
  const usable = sources.filter((s) => s.kind === (kind === "credential" ? "credential" : "directory"));
  const today = new Date().toISOString().slice(0, 10);
  const [v, setV] = useState<Record<string, string>>({ jurisdiction: "IN", stale_after_hours: "720", kind: "directory", status: "unverified", source_id: usable[0]?.id ?? "", on: today });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: string) => (e: { target: { value: string } }) => setV((p) => ({ ...p, [k]: e.target.value }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const missing = Object.fromEntries(FIELDS[kind].filter((f) => !f.optional && !v[f.k]?.trim()).map((f) => [f.k, `Enter the ${f.label.toLowerCase()}.`]));
    setErrors(missing);
    setFailure(null);
    if (Object.keys(missing).length) return;
    const text = Object.fromEntries(FIELDS[kind].map((f) => [f.k, v[f.k]?.trim() || null])) as Record<string, unknown>;
    const on = new Date(`${v.on}T00:00:00`).toISOString();
    let path = "/admin/provider-sources";
    let body = text;
    if (kind === "source") body = { ...text, kind: v.kind, retrieved_on: v.on, stale_after_hours: Number(v.stale_after_hours) };
    else if (kind === "credential") {
      path = `/admin/doctors/${doctor!.id}/credentials`;
      body = { ...text, status: v.status, ...(v.status === "verified" ? { verification_source_id: v.source_id, verified_at: on } : {}) };
    } else {
      path = kind === "doctor" ? "/admin/doctors" : "/admin/pharmacies";
      body = { ...text, source_id: v.source_id, source_observed_at: on, ...(kind === "doctor" ? { specialties: list(v.specialties ?? ""), languages: list(v.languages ?? "") } : {}) };
    }
    setBusy(true);
    try {
      await api(path, { method: "POST", body });
      onSaved();
    } catch (err) {
      setErrors(fieldErrors(err));
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const needsSource = kind === "doctor" || kind === "pharmacy" || (kind === "credential" && v.status === "verified");
  const showDate = kind !== "credential" || v.status === "verified";
  return (
    <Dialog open onClose={onClose} title={doctor ? `${TITLE[kind]} for ${doctor.display_name}` : TITLE[kind]} className="max-h-[92vh] max-w-xl overflow-y-auto">
      <form onSubmit={submit} noValidate className="space-y-4">
        {failure && <Alert tone="danger" title="Not saved">{failure}</Alert>}
        {needsSource && usable.length === 0 && (
          <Alert tone="warning" title="Add a source first">Every entry must name where it came from. There is no {kind === "credential" ? "credential" : "directory"} source yet.</Alert>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS[kind].map((f) => (
            <TextField key={f.k} label={f.label} hint={f.hint} optional={f.optional} type={f.type ?? "text"} value={v[f.k] ?? ""} onChange={set(f.k)} error={errors[f.k]} />
          ))}
          {kind === "source" && (
            <SelectField label="Used for" value={v.kind} onChange={set("kind")} options={[{ value: "directory", label: "Doctors and pharmacies" }, { value: "inventory", label: "Pharmacy stock" }, { value: "credential", label: "Checking credentials" }]} />
          )}
          {kind === "credential" && (
            <SelectField label="Status" value={v.status} onChange={set("status")} options={[{ value: "unverified", label: "Not verified" }, { value: "source_listed", label: "Listed by the source" }, { value: "verified", label: "Verified against a register" }]} />
          )}
          {needsSource && usable.length > 0 && (
            <SelectField label="Source" value={v.source_id} onChange={set("source_id")} options={usable.map((s) => ({ value: s.id, label: s.name }))} />
          )}
          {showDate && <TextField label={kind === "credential" ? "Checked on" : "Seen in the source on"} type="date" max={today} value={v.on} onChange={set("on")} />}
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={busy} disabled={needsSource && usable.length === 0}>Save</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Doctors, pharmacies and the sources they were copied from. Entries are retired, never edited. */
export function CareDirectory() {
  const [docOffset, setDocOffset] = useState(0);
  const [phOffset, setPhOffset] = useState(0);
  const doctors = useAsync(() => api<CarePage<Doctor>>(`/doctors/search?limit=${PAGE}&offset=${docOffset}`), [docOffset]);
  const pharmacies = useAsync(() => api<CarePage<Pharmacy>>(`/pharmacies/search?limit=${PAGE}&offset=${phOffset}`), [phOffset]);
  const sources = useAsync(() => api<Page<ProviderSource>>("/admin/provider-sources?limit=100"), []);
  const [form, setForm] = useState<{ kind: Kind; doctor?: Doctor } | null>(null);
  const [retire, setRetire] = useState<{ path: string; name: string } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const reloadAll = () => void Promise.all([doctors.reload(), pharmacies.reload(), sources.reload()]);

  async function doRetire() {
    if (!retire) return;
    setBusy(true);
    setFailure(null);
    try {
      await api(retire.path, { method: "POST" });
      reloadAll();
    } catch (e) {
      setFailure(errorMessage(e));
    } finally {
      setBusy(false);
      setRetire(null);
    }
  }

  return (
    <AdminPage title="Care directory" description="What patients see when they look for a doctor or pharmacy. Every entry names its source, and nothing here claims live availability.">
      {failure && <Alert tone="danger" title="Not changed">{failure}</Alert>}
      <Tabs
        label="Care directory"
        items={[
          {
            id: "doctors",
            label: "Doctors",
            content: (
              <div className="space-y-4">
                <Button onClick={() => setForm({ kind: "doctor" })}>Add a doctor</Button>
                <Loaded state={doctors} label="Loading doctors" errorTitle="Could not load doctors">
                  {(d) => d.items.length === 0 ? <EmptyState title="No doctors yet">Add a directory source, then the doctors it lists.</EmptyState> : (
                    <>
                      <DataTable caption="Doctors" head={["Name", "Where", "Credentials", "Source", "Action"]}>
                        {d.items.map((x) => (
                          <tr key={x.id}>
                            <Td><span className="font-medium">{x.display_name}</span><span className="block text-xs text-ink-soft">{x.specialties.join(", ") || "No specialty listed"}</span></Td>
                            <Td>{[x.clinic_name, x.city].filter(Boolean).join(", ")}</Td>
                            <Td><StatusBadge tone={x.credential_status === "verified" ? "success" : "neutral"}>{x.credential_label}</StatusBadge></Td>
                            <Td className="text-xs text-ink-soft">{x.source.name}</Td>
                            <Td className="py-1.5">
                              <span className="flex gap-1">
                                <Button size="sm" variant="ghost" onClick={() => setForm({ kind: "credential", doctor: x })}>Add credential<span className="sr-only"> for {x.display_name}</span></Button>
                                <Button size="sm" variant="ghost" onClick={() => setRetire({ path: `/admin/doctors/${x.id}/retire`, name: x.display_name })}>Remove<span className="sr-only"> {x.display_name}</span></Button>
                              </span>
                            </Td>
                          </tr>
                        ))}
                      </DataTable>
                      <Pagination total={d.total} limit={PAGE} offset={docOffset} onChange={setDocOffset} busy={doctors.loading} />
                    </>
                  )}
                </Loaded>
              </div>
            ),
          },
          {
            id: "pharmacies",
            label: "Pharmacies",
            content: (
              <div className="space-y-4">
                <Button onClick={() => setForm({ kind: "pharmacy" })}>Add a pharmacy</Button>
                <Loaded state={pharmacies} label="Loading pharmacies" errorTitle="Could not load pharmacies">
                  {(d) => d.items.length === 0 ? <EmptyState title="No pharmacies yet">Add a directory source, then the pharmacies it lists.</EmptyState> : (
                    <>
                      <DataTable caption="Pharmacies" head={["Name", "Address", "Phone", "Source", "Action"]}>
                        {d.items.map((x) => (
                          <tr key={x.id}>
                            <Td className="font-medium">{x.name}</Td>
                            <Td>{[x.address_line, x.city].filter(Boolean).join(", ")}</Td>
                            <Td className="whitespace-nowrap tnum">{x.phone ?? "Not listed"}</Td>
                            <Td className="text-xs text-ink-soft">{x.source.name}</Td>
                            <Td className="py-1.5"><Button size="sm" variant="ghost" onClick={() => setRetire({ path: `/admin/pharmacies/${x.id}/retire`, name: x.name })}>Remove<span className="sr-only"> {x.name}</span></Button></Td>
                          </tr>
                        ))}
                      </DataTable>
                      <Pagination total={d.total} limit={PAGE} offset={phOffset} onChange={setPhOffset} busy={pharmacies.loading} />
                    </>
                  )}
                </Loaded>
              </div>
            ),
          },
          {
            id: "sources",
            label: "Sources",
            content: (
              <div className="space-y-4">
                <Button onClick={() => setForm({ kind: "source" })}>Add a source</Button>
                <Loaded state={sources} label="Loading sources" errorTitle="Could not load sources">
                  {(d) => d.items.length === 0 ? <EmptyState title="No sources yet" /> : (
                    <DataTable caption="Directory sources" head={["Name", "Used for", "Collected", "Out of date after", "Licence"]}>
                      {d.items.map((s) => (
                        <tr key={s.id}>
                          <Td><span className="font-medium">{s.name}</span><span className="block text-xs text-ink-soft">{s.publisher}</span></Td>
                          <Td>{{ directory: "Doctors and pharmacies", inventory: "Pharmacy stock", credential: "Credentials" }[s.kind]}</Td>
                          <Td className="whitespace-nowrap tnum">{s.retrieved_on}</Td>
                          <Td className="tnum">{s.stale_after_hours} hours</Td>
                          <Td className="text-xs text-ink-soft">{s.licence ?? "Not recorded"}</Td>
                        </tr>
                      ))}
                    </DataTable>
                  )}
                </Loaded>
              </div>
            ),
          },
        ]}
      />
      {form && <EntryDialog {...form} sources={sources.data?.items ?? []} onClose={() => setForm(null)} onSaved={() => { setForm(null); reloadAll(); }} />}
      <ConfirmationDialog open={retire !== null} destructive title="Remove from the directory?" confirmLabel="Remove" loading={busy} onCancel={() => setRetire(null)} onConfirm={() => void doRetire()}>
        Patients will no longer find <strong>{retire?.name}</strong>. Existing appointment requests stay on record. This cannot be undone here; you would add the entry again.
      </ConfirmationDialog>
    </AdminPage>
  );
}

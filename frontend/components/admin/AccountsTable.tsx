"use client";

import { useEffect, useState } from "react";
import { AdminPage, DataTable, FilterBar, Loaded, Td } from "@/components/admin/ui";
import { ConfirmationDialog } from "@/components/ui/Dialog";
import { Pagination } from "@/components/ui/Pagination";
import { Alert, Button, EmptyState, SelectField, TextField } from "@/components/ui/primitives";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { api, errorMessage } from "@/lib/api-client";
import { useAuth } from "@/lib/auth-context";
import type { AdminUserRow } from "@/lib/admin";
import { useAsync } from "@/lib/hooks";
import type { Page } from "@/lib/types";

const PAGE = 25;

export function AccountsTable() {
  const { user: me } = useAuth();
  const [text, setText] = useState("");
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [offset, setOffset] = useState(0);
  const users = useAsync(() => {
    const p = new URLSearchParams({ limit: String(PAGE), offset: String(offset) });
    if (q) p.set("q", q);
    if (role) p.set("role", role);
    if (status) p.set("status", status);
    return api<Page<AdminUserRow>>(`/admin/users?${p}`);
  }, [offset, q, role, status]);
  const [confirm, setConfirm] = useState<AdminUserRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // Wait for a pause in typing before searching.
  useEffect(() => {
    if (text.trim() === q) return;
    const id = setTimeout(() => { setQ(text.trim()); setOffset(0); }, 350);
    return () => clearTimeout(id);
  }, [text, q]);

  async function change(u: AdminUserRow, action: "deactivate" | "reactivate") {
    setBusy(u.id);
    setFailure(null);
    try {
      await api(`/admin/users/${u.id}/${action}`, { method: "POST" });
      await users.reload();
    } catch (e) {
      setFailure(errorMessage(e));
    } finally {
      setBusy(null);
      setConfirm(null);
    }
  }

  return (
    <AdminPage title="Accounts" description="Sign-in details only, never health information. New administrators are created on the server, not here.">
      <FilterBar>
        <TextField label="Search by email" type="search" value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" className="lg:col-span-2" />
        <SelectField label="Role" value={role} onChange={(e) => { setRole(e.target.value); setOffset(0); }}
          options={[{ value: "", label: "Any role" }, { value: "patient", label: "Patient" }, { value: "admin", label: "Administrator" }]} />
        <SelectField label="Status" value={status} onChange={(e) => { setStatus(e.target.value); setOffset(0); }}
          options={[{ value: "", label: "Any status" }, { value: "active", label: "Active" }, { value: "deactivated", label: "Deactivated" }]} />
      </FilterBar>
      {failure && <Alert tone="danger" title="Not changed">{failure}</Alert>}
      <Loaded state={users} label="Loading accounts" errorTitle="Could not load accounts">
        {(d) =>
          d.items.length === 0 ? (
            <EmptyState title="No accounts match">Try a different email, role or status.</EmptyState>
          ) : (
            <>
              <p role="status" className="text-sm text-ink-soft tnum">{d.total} {d.total === 1 ? "account" : "accounts"}</p>
              <DataTable caption="Accounts" head={["Email", "Role", "Status", "Joined", "Action"]}>
                {d.items.map((u) => (
                  <tr key={u.id}>
                    <Td className="break-all font-medium">
                      {u.email}
                      {u.is_synthetic && <span className="ml-2 inline-block rounded-full bg-sunken px-2 py-0.5 text-xs font-medium text-ink-soft">Demo data</span>}
                    </Td>
                    <Td>{u.role === "admin" ? "Administrator" : "Patient"}</Td>
                    <Td>
                      <StatusBadge tone={u.is_active ? "success" : "caution"}>{u.is_active ? "Active" : "Deactivated"}</StatusBadge>
                      {!u.email_verified && <span className="mt-1 block text-xs text-ink-soft">Email not verified</span>}
                    </Td>
                    <Td className="whitespace-nowrap tnum">{new Date(u.created_at).toLocaleDateString("en-IN")}</Td>
                    <Td className="py-1.5">
                      {u.id === me?.id ? (
                        <span className="inline-flex min-h-[44px] items-center text-ink-soft">This is you</span>
                      ) : u.is_active ? (
                        <Button variant="secondary" size="sm" onClick={() => setConfirm(u)}>Deactivate<span className="sr-only"> {u.email}</span></Button>
                      ) : (
                        <Button variant="secondary" size="sm" loading={busy === u.id} onClick={() => void change(u, "reactivate")}>Reactivate<span className="sr-only"> {u.email}</span></Button>
                      )}
                    </Td>
                  </tr>
                ))}
              </DataTable>
              <Pagination total={d.total} limit={PAGE} offset={offset} onChange={setOffset} busy={users.loading} />
            </>
          )
        }
      </Loaded>
      <ConfirmationDialog
        open={confirm !== null}
        destructive
        title="Deactivate this account?"
        confirmLabel="Yes, deactivate"
        loading={busy !== null}
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && void change(confirm, "deactivate")}
      >
        <p className="break-all"><strong>{confirm?.email}</strong> will be signed out everywhere and cannot sign in. Nothing is deleted, and you can reactivate the account later.</p>
      </ConfirmationDialog>
    </AdminPage>
  );
}

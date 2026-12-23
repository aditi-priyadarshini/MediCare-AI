"use client";

import { useState } from "react";
import { Alert, Button, FieldShell, SelectField, TextField } from "@/components/ui/primitives";
import { api, errorMessage } from "@/lib/api-client";
import { CAN_CANCEL, WINDOWS, bookingRange, formatDate, type Appointment, type VisitNote, type Window } from "@/lib/care";
import { useAsync } from "@/lib/hooks";
import { todayISO } from "@/lib/records";
import { VisitDocuments } from "./VisitDocuments";

type Part = "move" | "visit" | "notes" | "documents";

/** What can be done with one appointment after the request. One part is open at a time. */
export function VisitActions({ appointment: a, onChange }: { appointment: Appointment; onChange: () => void }) {
  const [chosen, setOpen] = useState<Part | null>(null);
  const active = CAN_CANCEL.includes(a.status);
  const parts: Array<[Part, string]> = [
    ...(active ? ([["move", "Another day"]] as Array<[Part, string]>) : []),
    ...(active && a.mode === "request_only" ? ([["visit", "Record the visit"]] as Array<[Part, string]>) : []),
    ["notes", "My notes"],
    ["documents", "Documents"],
  ];
  // A form for something that is no longer possible closes, also after it was saved.
  const open = parts.some(([part]) => part === chosen) ? chosen : null;
  const panel = `visit-${a.id}`;
  return (
    <div className="space-y-3 border-t border-line pt-3">
      <div className="flex flex-wrap gap-2">
        {parts.map(([part, label]) => (
          <Button
            key={part}
            variant="secondary"
            aria-expanded={open === part}
            aria-controls={open === part ? panel : undefined}
            aria-label={`${label}, ${a.doctor.display_name}`}
            onClick={() => setOpen(open === part ? null : part)}
          >
            {label}
          </Button>
        ))}
      </div>
      {open && (
        <div id={panel}>
          {open === "move" && <MoveForm appointment={a} onDone={onChange} />}
          {open === "visit" && <VisitForm appointment={a} onDone={onChange} />}
          {open === "notes" && <Notes appointment={a} />}
          {open === "documents" && <VisitDocuments appointment={a} />}
        </div>
      )}
    </div>
  );
}

function useSend(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  async function send(path: string, method: "POST" | "DELETE", body?: unknown) {
    setBusy(true);
    setFailure(null);
    try {
      await api(path, { method, body });
      onDone();
    } catch (e) {
      setFailure(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  return { busy, failure, setFailure, send };
}

const Failure = ({ text }: { text: string | null }) => (text ? <Alert tone="danger" title="Not saved">{text}</Alert> : null);

function MoveForm({ appointment: a, onDone }: { appointment: Appointment; onDone: () => void }) {
  const range = bookingRange();
  const [day, setDay] = useState("");
  const [time, setTime] = useState<Window>(a.preferred_window);
  const { busy, failure, setFailure, send } = useSend(onDone);
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!day) return setFailure("Choose a day.");
        void send(`/appointments/${a.id}/reschedule`, "POST", { preferred_date: day, preferred_window: time });
      }}
    >
      <p className="text-sm text-ink-soft">
        {a.mode === "provider"
          ? "This sends a new request, and the clinic has to confirm it again. Call the clinic to make sure they know the old day is no longer needed."
          : "This changes the request in this app only. Call the clinic to change the day with them."}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <TextField label="New day" type="date" min={range.min} max={range.max} value={day} onChange={(e) => setDay(e.target.value)} />
        <SelectField label="New time" value={time} onChange={(e) => setTime(e.target.value as Window)} options={WINDOWS} />
      </div>
      <Failure text={failure} />
      <Button type="submit" loading={busy}>
        Save new day
      </Button>
    </form>
  );
}

function VisitForm({ appointment: a, onDone }: { appointment: Appointment; onDone: () => void }) {
  const [day, setDay] = useState(a.preferred_date <= todayISO() ? a.preferred_date : "");
  const [outcome, setOutcome] = useState("completed");
  const { busy, failure, setFailure, send } = useSend(onDone);
  return (
    <form
      noValidate
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!day) return setFailure("Choose the day of the visit.");
        void send(`/appointments/${a.id}/complete`, "POST", { outcome, visit_date: day });
      }}
    >
      <p className="text-sm text-ink-soft">This is your own record. The clinic is not told. It cannot be changed later.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <SelectField
          label="What happened"
          value={outcome}
          onChange={(e) => setOutcome(e.target.value)}
          options={[
            { value: "completed", label: "I went" },
            { value: "no_show", label: "I did not go" },
          ]}
        />
        <TextField label="Day" type="date" max={todayISO()} value={day} onChange={(e) => setDay(e.target.value)} />
      </div>
      <Failure text={failure} />
      <Button type="submit" loading={busy}>
        Save visit
      </Button>
    </form>
  );
}

function Notes({ appointment: a }: { appointment: Appointment }) {
  const url = `/appointments/${a.id}/notes`;
  const [version, setVersion] = useState(0);
  const [text, setText] = useState("");
  const [remindOn, setRemindOn] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const list = useAsync(() => api<VisitNote[]>(url), [url, version]);
  const { busy, failure, setFailure, send } = useSend(() => {
    setText("");
    setRemindOn("");
    setRemoving(null);
    setVersion((n) => n + 1);
  });
  return (
    <div className="space-y-3">
      <p className="text-sm text-ink-soft">Only you can see these notes. They are not part of the clinic&apos;s record.</p>
      {list.error != null && <Alert tone="danger" title="Could not load your notes">{errorMessage(list.error)}</Alert>}
      <ul className="space-y-2">
        {(list.data ?? []).map((n) => (
          <li key={n.id} className="rounded-lg bg-sunken p-3">
            <p className="whitespace-pre-wrap break-words text-sm">{n.note}</p>
            {n.remind_on && <p className="mt-1 text-sm text-ink-soft">Reminder on {formatDate(n.remind_on)}</p>}
            <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-ink-soft">{new Date(n.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</span>
              {removing === n.id ? (
                <span className="flex flex-wrap gap-2">
                  <Button variant="danger" loading={busy} onClick={() => void send(`${url}/${n.id}`, "DELETE")}>
                    Delete for good
                  </Button>
                  <Button variant="ghost" onClick={() => setRemoving(null)}>
                    Keep
                  </Button>
                </span>
              ) : (
                <Button variant="ghost" onClick={() => setRemoving(n.id)}>
                  Delete note
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
      <form
        noValidate
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return setFailure("Write something first.");
          void send(url, "POST", { note: text, remind_on: remindOn || undefined });
        }}
      >
        <FieldShell label="New note" hint="For example what the doctor said, or when to come back.">
          {({ id, describedBy }) => (
            <textarea
              id={id}
              aria-describedby={describedBy}
              rows={3}
              maxLength={4000}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-base text-ink"
            />
          )}
        </FieldShell>
        <TextField
          label="Remind me on"
          type="date"
          min={todayISO()}
          value={remindOn}
          onChange={(e) => setRemindOn(e.target.value)}
          hint="For example to book the next visit. The reminder does not show your note."
          optional
        />
        <Failure text={failure} />
        <Button type="submit" loading={busy && !removing}>
          Save note
        </Button>
      </form>
    </div>
  );
}

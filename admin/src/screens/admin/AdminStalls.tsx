'use client';

import { useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { usePolling } from "@/lib/usePolling";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { Notice, Panel, Pill } from "@/components/admin/kit";
import { dateTime } from "@/components/admin/applicationMeta";
import Button from "@/components/ui/Button";
import StatTile from "@/components/ui/StatTile";
import { CardSkeleton } from "@/components/ui/Skeleton";

const DONE: Record<string, { label: string; tone: "success" | "danger" }> = {
  confirmed: { label: "Confirmed", tone: "success" },
  rejected: { label: "Turned down", tone: "danger" },
};

/** One stall waiting: its photo, whose account it pays, where it was registered from, and the decision. */
function Waiting({ s, onDone }: { s: any; onDone: () => void }) {
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const waited = s.created_at ? Math.round((Date.now() - new Date(s.created_at).getTime()) / 60000) : null;

  async function decide(confirm: boolean) {
    setBusy(true); setError("");
    try {
      await (confirm ? api.confirmStall(s.id) : api.rejectStall(s.id, note.trim()));
      onDone();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-4 border-t border-line p-5 first:border-t-0 sm:flex-row">
      {s.photo_ref ? (
        <a href={s.photo_ref} target="_blank" rel="noreferrer" className="shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded photo on our own storage */}
          <img src={s.photo_ref} alt={`Photo of ${s.name}`} className="h-40 w-full rounded-lg object-cover sm:w-56" />
        </a>
      ) : <div className="flex h-40 w-full items-center justify-center rounded-lg bg-surface-2 text-sm text-muted sm:w-56">No photo</div>}
      <div className="min-w-0 flex-1 space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-semibold text-ink">{s.name}</h3>
          <span className="text-sm text-muted">· {s.market_name}</span>
          {s.location_check === "unchecked" && <Pill tone="warning">Location not checked</Pill>}
          {s.location_check === "outside" && <Pill tone="danger">Registered {Math.round(s.location_outside_m || 0)} m outside the edges</Pill>}
          {s.location_check === "vague" && <Pill tone="danger">GPS too rough to tell</Pill>}
          {waited != null && waited >= 10 && <Pill tone="danger">Waiting {waited} min</Pill>}
        </div>
        {s.stall_description && <p className="text-sm text-muted">{s.stall_description}</p>}
        <p className="text-sm text-ink">
          Paid to <b>{s.account_name || "an account"}</b>{s.account_last4 ? ` (ending ${s.account_last4})` : ""}
        </p>
        <p className="text-xs text-muted">
          Registered by {s.registered_by || "an agent"}{s.created_at ? ` · ${dateTime(s.created_at)}` : ""}
          {s.latitude != null && (
            <> · <a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${s.latitude},${s.longitude}`}>where it was registered</a></>
          )}
        </p>
        {s.pinned_at && (
          <p className="text-xs text-brand-green">
            📍 The hub ({s.pinned_by || "shopkeeper"}) pinned it standing at the stall, ±{Math.round(s.pinned_accuracy_m || 0)} m ·{" "}
            <a className="underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${s.pinned_latitude},${s.pinned_longitude}`}>see the pin</a>
          </p>
        )}
        {error && <Notice>{error}</Notice>}
        {rejecting ? (
          <div className="flex flex-wrap gap-2">
            <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why? The agent will see this"
              className="min-h-[40px] flex-1 rounded-lg border border-line bg-surface px-3 text-sm" />
            <Button disabled={busy || !note.trim()} onClick={() => decide(false)}>Turn down</Button>
            <Button variant="neutral" onClick={() => setRejecting(false)}>Back</Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button disabled={busy} onClick={() => decide(true)}>Confirm</Button>
            <Button variant="neutral" disabled={busy} onClick={() => setRejecting(true)}>Turn down</Button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * New stalls agents have registered. The market's Hub shopkeeper normally confirms them; admins step in when the
 * market has no hub, or the hub hasn't answered in 10 minutes (you're notified either way). A stall can't be paid
 * until it's confirmed.
 */
export default function AdminStalls() {
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      setRows(await api.getAdminStalls());
      setError("");
    } catch (e) {
      setError("Could not load stalls. (" + errMsg(e) + ")");
    }
  }
  usePolling(refresh, 20000);

  const waiting = rows?.filter((r) => r.status === "pending") ?? [];
  const decided = rows?.filter((r) => r.status !== "pending") ?? [];
  const minutes = (s: any) => (s.created_at ? (Date.now() - new Date(s.created_at).getTime()) / 60000 : 0);
  const overdue = waiting.filter((s) => minutes(s) >= 10).length;
  const flagged = waiting.filter((s) => ["outside", "vague", "unchecked"].includes(s.location_check)).length;

  return (
    <div className="space-y-4">
      <AdminPageHeader
        section="Operations"
        title="New stalls"
        description="Stalls agents registered. The market's hub confirms them; step in when there's no hub or it hasn't answered. A stall can't be paid until it's confirmed."
      >
        <div className="grid grid-cols-3 gap-3 sm:max-w-md">
          <StatTile label="Waiting" value={rows ? waiting.length : "…"} />
          <StatTile label="Over 10 min" value={rows ? overdue : "…"} />
          <StatTile label="Flagged" value={rows ? flagged : "…"} />
        </div>
      </AdminPageHeader>
      {error && <Notice>{error}</Notice>}
      <Panel title={`Waiting (${waiting.length})`} description="Oldest first: an agent may be standing at the stall." flush>
        {rows === null ? (
          <div className="space-y-2 p-5">{[0, 1].map((i) => <CardSkeleton key={i} />)}</div>
        ) : waiting.length === 0 ? (
          <p className="px-5 py-12 text-center text-sm text-muted">No stalls waiting.</p>
        ) : waiting.map((s) => <Waiting key={s.id} s={s} onDone={refresh} />)}
      </Panel>
      {decided.length > 0 && (
        <Panel title="Recently decided" flush>
          <ul>
            {decided.map((s) => (
              <li key={s.id} className="flex items-start gap-3 border-t border-line px-5 py-3 text-sm first:border-t-0">
                <div className="min-w-0 flex-1">
                  <p><b className="text-ink">{s.name}</b> <span className="text-muted">· {s.market_name}</span></p>
                  <p className="text-xs text-muted">By {s.decided_by || "someone"}{s.decided_at ? `, ${dateTime(s.decided_at)}` : ""}</p>
                  {s.decision_note && <p className="mt-0.5 text-xs text-ink/80">“{s.decision_note}”</p>}
                </div>
                <Pill tone={DONE[s.status]?.tone ?? "neutral"}>{DONE[s.status]?.label ?? s.status}</Pill>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

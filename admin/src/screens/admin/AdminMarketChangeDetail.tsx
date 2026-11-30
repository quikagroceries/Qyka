'use client';

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { Field, Fields, Notice, Panel, Pill } from "@/components/admin/kit";
import { dateTime } from "@/components/admin/applicationMeta";
import { CHANGE_STATUS } from "@/screens/admin/AdminMarketChanges";
import Button from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";

const coverage = (c?: { agents: number; available: number }) => (c ? `${c.agents} agent${c.agents === 1 ? "" : "s"} · ${c.available} available now` : "—");

/** One market change request: who is asking and why, their record, how both markets are covered, and the decision. */
export default function AdminMarketChangeDetail({ id }: { id: string }) {
  const [req, setReq] = useState<any>(null);
  const [action, setAction] = useState<null | "approve" | "decline">(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    try {
      const all: any[] = await api.getMarketChanges();
      const found = all.find((r) => r.id === id);
      if (!found) throw new Error("That request wasn't found");
      setReq(found);
      setError("");
    } catch (e) {
      setError(errMsg(e));
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function decide() {
    setBusy(true); setError(""); setDone("");
    try {
      if (action === "approve") await api.approveMarketChange(id, note.trim() || undefined);
      else await api.declineMarketChange(id, note.trim());
      setDone(action === "approve" ? "Approved. The agent has been moved and told." : "Declined. The agent has been told why.");
      setAction(null); setNote("");
      await load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (!req) {
    return (
      <div>
        <AdminPageHeader section="Operations" title="Market change" back={{ href: "/admin/market-changes", label: "Market changes" }} />
        {error ? <Notice>{error}</Notice> : <CardSkeleton />}
      </div>
    );
  }
  const st = CHANGE_STATUS[req.status];
  const pending = req.status === "pending";

  return (
    <div>
      <AdminPageHeader
        section="Operations"
        back={{ href: "/admin/market-changes", label: "Market changes" }}
        title={req.agent_name || req.agent_phone || "Agent"}
        description={`${req.from_market?.name || "No market"} → ${req.to_market?.name || "—"}`}
        actions={st && <Pill tone={st.tone}>{st.label}</Pill>}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Panel title="Request">
            <Fields>
              <Field label="Agent" value={req.agent_name} />
              <Field label="Phone" value={req.agent_phone} phone />
              <Field label="Current market" value={req.from_market?.name} />
              <Field label="Wants to move to" value={req.to_market?.name} />
              <Field label="Requested" value={dateTime(req.created_at)} />
              {req.decided_at && <Field label="Decided" value={dateTime(req.decided_at)} />}
              <Field label="Their reason" value={req.reason} wide />
              {req.decision_note && <Field label="Decision note" value={req.decision_note} wide />}
            </Fields>
          </Panel>
          <Panel title="Agent record" description="What this agent has done so far.">
            <Fields>
              <Field label="Completed orders" value={String(req.agent_completed_orders)} />
              <Field label="Order in progress" value={req.agent_has_active_order ? "Yes: they can't be moved until it's done" : "No"} />
            </Fields>
            <Link href={`/admin/agents/${req.user_id}`} className="mt-4 inline-block text-sm font-semibold text-brand-orange-dark hover:underline">Open the agent&apos;s page →</Link>
          </Panel>
          <Panel title="Coverage" description="How many agents each market has now. Moving this agent changes both.">
            <Fields>
              <Field label={req.from_market?.name || "Current market"} value={coverage(req.from_coverage)} />
              <Field label={req.to_market?.name || "Target market"} value={coverage(req.to_coverage)} />
            </Fields>
          </Panel>
        </div>

        <aside className="lg:sticky lg:top-[72px]">
          <Panel title="Decision">
            <div className="space-y-4">
              {done && <Notice tone="success">{done}</Notice>}
              {error && <Notice>{error}</Notice>}
              {!pending && <p className="text-sm text-muted">This request has been {req.status === "cancelled" ? "withdrawn by the agent" : req.status}.</p>}
              {pending && !action && (
                <div className="space-y-2">
                  {req.agent_has_active_order && <Notice tone="info">They have an order in progress. Approving will be refused until it is done.</Notice>}
                  <Button fullWidth onClick={() => setAction("approve")}>Approve and move</Button>
                  <Button fullWidth variant="neutral" onClick={() => setAction("decline")}>Decline</Button>
                </div>
              )}
              {pending && action && (
                <div className="space-y-3">
                  <label htmlFor="mc-note" className="block text-sm font-semibold text-ink">
                    {action === "approve" ? "Note for the agent (optional)" : "Why are you declining? The agent will see this."}
                  </label>
                  <textarea
                    id="mc-note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={4} autoFocus
                    placeholder={action === "approve" ? "e.g. Welcome to the new market." : "e.g. That market already has enough agents right now."}
                    className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-faint focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/30"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Button busy={busy} disabled={action === "decline" && note.trim().length < 3} onClick={decide}>{action === "approve" ? "Confirm move" : "Decline"}</Button>
                    <Button variant="neutral" onClick={() => { setAction(null); setNote(""); }}>Cancel</Button>
                  </div>
                </div>
              )}
            </div>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

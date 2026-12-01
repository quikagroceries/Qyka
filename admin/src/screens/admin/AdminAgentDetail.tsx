'use client';

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import UserAdminActions from "@/components/admin/UserAdminActions";
import { Field, Fields, Notice, Panel, Pill } from "@/components/admin/kit";
import { shortDate } from "@/components/admin/applicationMeta";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import StatusBadge from "@/components/ui/StatusBadge";
import { CardSkeleton } from "@/components/ui/Skeleton";
import ActivityTimeline from "@/components/admin/activity/ActivityTimeline";
import RouteTrail from "@/components/admin/activity/RouteTrail";
import { useAuth } from "@/components/auth/AuthProvider";
import { isOwnerOrAbove } from "@/lib/adminLevel";

/** One agent on their own page: standing, ID verification, role and account control, and recent work. */
export default function AdminAgentDetail({ id }: { id: string }) {
  const { user: me } = useAuth();
  const [agent, setAgent] = useState<any>(null);
  const [account, setAccount] = useState<any>(null); // the generic user record UserAdminActions edits
  const [note, setNote] = useState("");
  const [pauseNote, setPauseNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const load = useCallback(async () => {
    try {
      const [a, u] = await Promise.all([api.getAgentDetail(id), api.getUserDetail(id)]);
      setAgent(a);
      setAccount(u);
      setError("");
    } catch (e) {
      setError(errMsg(e));
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<any>, message: string, clearNote = true) {
    setError(""); setDone(""); setBusy(true);
    try {
      await fn();
      setDone(message);
      if (clearNote) setNote("");
      await load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (!agent) {
    return (
      <div>
        <AdminPageHeader section="People" title="Agent" back={{ href: "/admin/agents", label: "Agents" }} />
        {error ? <Notice>{error}</Notice> : <CardSkeleton />}
      </div>
    );
  }

  const suspended = agent.account_status === "suspended";
  const grant = account?.roles?.find((g: any) => g.role === "agent");
  const paused = grant?.status === "suspended";
  const availability = !agent.on_duty ? "Off duty" : agent.is_available ? "Available" : "Busy";

  return (
    <div>
      <AdminPageHeader
        section="People"
        back={{ href: "/admin/agents", label: "Agents" }}
        title={agent.full_name || agent.phone || "Agent"}
        description={[agent.phone, agent.email, agent.market_name && `Covers ${agent.market_name}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <Pill tone={agent.verified ? "success" : "warning"}>{agent.verified ? "ID verified" : "Not verified"}</Pill>
            <Pill tone={agent.on_duty && agent.is_available ? "success" : "neutral"}>{availability}</Pill>
            {suspended && <Pill tone="danger">Suspended</Pill>}
            {paused && <Pill tone="danger">Role paused</Pill>}
          </>
        }
      />

      <div className="mb-5 space-y-3">
        {done && <Notice tone="success">{done}</Notice>}
        {error && <Notice>{error}</Notice>}
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[
          ["Completed orders", agent.completed_orders],
          ["In progress", agent.orders_in_progress],
          ["Total earned", `₦${agent.earnings_total}`],
          ["Rating", agent.rating_average ? `${agent.rating_average} ★ (${agent.rating_count})` : "—"],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border border-line bg-surface px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums text-ink">{value}</p>
          </div>
        ))}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Panel title="Details">
            <Fields>
              <Field label="Name" value={agent.full_name} />
              <Field label="Phone" value={agent.phone} phone />
              <Field label="Email" value={agent.email} />
              <Field label="Market" value={agent.market_name} />
            </Fields>
          </Panel>

          <Panel title="Recent orders" flush>
            {agent.recent_orders.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted">No orders yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {agent.recent_orders.map((o: any) => (
                  <li key={o.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                    <span className="font-mono text-muted">#{o.id.slice(0, 8).toUpperCase()}</span>
                    <span className="text-xs text-faint">{shortDate(o.created_at)}</span>
                    <StatusBadge status={o.status} />
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          {account && <UserAdminActions detail={account} onChanged={() => void load()} />}

          <ActivityTimeline person={id} title="What they've done" description="Duty, orders, chats and calls, newest first." />
          {isOwnerOrAbove(me) && <RouteTrail userId={id} title="Where they went on jobs" />}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-[72px]">
          <Panel title="ID verification">
            {agent.verified ? (
              <p className="text-sm text-muted">
                Verified {shortDate(agent.verified_at)}{agent.verified_by ? ` by ${agent.verified_by}` : ""}.
                {agent.verification_note ? ` "${agent.verification_note}"` : ""}
              </p>
            ) : (
              <p className="text-sm text-muted">
                Call them, check their ID, then record it here.{agent.verification_note ? ` Last note: "${agent.verification_note}"` : ""}
              </p>
            )}
            <Input
              className="mt-3"
              placeholder={agent.verified ? "Reason for withdrawing (required)" : "What you checked (optional)"}
              value={note}
              onChange={(e: any) => setNote(e.target.value)}
              maxLength={300}
            />
            <div className="mt-3">
              {agent.verified ? (
                <Button fullWidth variant="neutral" busy={busy} disabled={note.trim().length < 3} onClick={() => run(() => api.unverifyAgent(id, note.trim()), "Verification withdrawn.")}>
                  Withdraw verification
                </Button>
              ) : (
                <Button fullWidth busy={busy} onClick={() => run(() => api.verifyAgent(id, note.trim() || undefined), "Agent verified. They have been told.")}>
                  Verify this agent
                </Button>
              )}
            </div>
          </Panel>

          {grant && (
            <Panel title="Agent role">
              <p className="text-sm text-muted">
                {paused
                  ? "Paused: they cannot be given or work orders. The rest of their account still works."
                  : "Pausing stops every agent action straight away, even on a phone that is already signed in, and removes them from order matching. It is reversible."}
              </p>
              {!paused && <Input className="mt-3" placeholder="Why? (required)" value={pauseNote} onChange={(e: any) => setPauseNote(e.target.value)} maxLength={300} />}
              <div className="mt-3">
                {paused ? (
                  <Button fullWidth variant="neutral" busy={busy} onClick={() => run(() => api.reactivateRole(id, "agent"), "Agent role restored.", false)}>Restore agent role</Button>
                ) : (
                  <Button fullWidth variant="neutral" busy={busy} disabled={pauseNote.trim().length < 3} onClick={() => run(async () => { await api.suspendRole(id, "agent", pauseNote.trim()); setPauseNote(""); }, "Agent role paused.", false)}>
                    Pause agent role
                  </Button>
                )}
              </div>
            </Panel>
          )}

          <Panel title="Control">
            <div className="grid gap-2">
              <Button variant="neutral" busy={busy} onClick={() => run(() => api.setAgentDutyAdmin(id, !agent.on_duty), agent.on_duty ? "Taken off duty." : "Put on duty.", false)}>
                {agent.on_duty ? "Take off duty" : "Put on duty"}
              </Button>
              <Button variant="neutral" busy={busy} className={suspended ? "" : "!text-red-600"} onClick={() => run(() => (suspended ? api.reactivateUser(id) : api.suspendUser(id)), suspended ? "Account reactivated." : "Account suspended.", false)}>
                {suspended ? "Reactivate account" : "Suspend account"}
              </Button>
            </div>
          </Panel>
        </aside>
      </div>
    </div>
  );
}

'use client';

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import UserAdminActions from "@/components/admin/UserAdminActions";
import DeleteAccountPanel from "@/components/admin/DeleteAccountPanel";
import { useAuth } from "@/components/auth/AuthProvider";
import { isOwnerOrAbove, isSuper } from "@/lib/adminLevel";
import { Field, Fields, Notice, Panel, Pill } from "@/components/admin/kit";
import { shortDate } from "@/components/admin/applicationMeta";
import Button from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";
import ActivityTimeline from "@/components/admin/activity/ActivityTimeline";
import RouteTrail from "@/components/admin/activity/RouteTrail";

const inputCls = "w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/30";

/** One user on their own page: profile, wallet (with manual adjustments), recent activity, roles and account control. */
export default function AdminUserDetail({ id }: { id: string }) {
  const [detail, setDetail] = useState<any>(null);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [busy, setBusy] = useState(false);
  const [adjusting, setAdjusting] = useState<"credit" | "debit" | null>(null);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [confirmSuspend, setConfirmSuspend] = useState(false);
  const { user: me } = useAuth();

  const load = useCallback(async () => {
    try {
      setDetail(await api.getUserDetail(id));
      setError("");
    } catch (e) {
      setError("Could not load this user. (" + errMsg(e) + ")");
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<any>, message: string) {
    setBusy(true); setError(""); setDone("");
    try {
      await fn();
      await load();
      setDone(message);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (!detail) {
    return (
      <div>
        <AdminPageHeader section="People" title="User" back={{ href: "/admin/users", label: "Users" }} />
        {error ? <Notice>{error}</Notice> : <CardSkeleton />}
      </div>
    );
  }

  const name = detail.full_name || detail.email || detail.phone;
  const suspended = detail.status === "suspended";
  const statusTone = detail.status === "active" ? "success" : suspended ? "danger" : "warning";
  const isAdmin = detail.role === "admin";

  return (
    <div>
      <AdminPageHeader
        section="People"
        back={{ href: "/admin/users", label: "Users" }}
        title={name}
        description={[detail.email, detail.phone].filter(Boolean).join(" · ")}
        actions={<><Pill tone={statusTone}><span className="capitalize">{detail.status}</span></Pill><Pill><span className="capitalize">{detail.role}</span></Pill></>}
      />

      <div className="mb-5 space-y-3">
        {done && <Notice tone="success">{done}</Notice>}
        {error && <Notice>{error}</Notice>}
        {detail.non_payment_count > 0 && (
          <Notice tone="info">{detail.non_payment_count} non-payment(s) on record{detail.must_prepay ? " · this customer must pay in full before an order starts" : ""}.</Notice>
        )}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          <Panel title="Profile">
            <Fields>
              <Field label="Name" value={detail.full_name} />
              <Field label="Phone" value={detail.phone} phone />
              <Field label="Email" value={detail.email} />
              <Field label="Joined" value={shortDate(detail.created_at)} />
            </Fields>
          </Panel>

          <Panel title="Recent orders" flush>
            {detail.orders.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted">No orders yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {detail.orders.slice(0, 12).map((o: any) => (
                  <li key={o.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                    <span className="text-ink">{shortDate(o.created_at)} <span className="text-muted">· as {o.as_agent ? "agent" : "customer"}</span></span>
                    <span className="font-semibold capitalize text-ink">{o.status.replace(/_/g, " ")}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Wallet activity" flush>
            {detail.wallet_ledger.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-muted">No wallet activity yet.</p>
            ) : (
              <ul className="divide-y divide-line">
                {detail.wallet_ledger.slice(0, 12).map((l: any) => (
                  <li key={l.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                    <span className="min-w-0 truncate text-ink">{l.note || "—"}</span>
                    <span className={"shrink-0 font-semibold tabular-nums " + (l.direction === "credit" ? "text-brand-green-dark" : "text-red-600")}>
                      {l.direction === "credit" ? "+" : "−"}₦{l.amount}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <ActivityTimeline person={id} title="What they've done" description="Everything this person did, and everything on their orders, newest first." />
          {isOwnerOrAbove(me) && <RouteTrail userId={id} title="Where they went on jobs" />}
        </div>

        <aside className="space-y-4 lg:sticky lg:top-[72px]">
          <Panel title="Wallet">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Balance</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-ink">₦{detail.wallet_balance}</p>
            {adjusting ? (
              <div className="mt-4 space-y-2.5 border-t border-line pt-4">
                <p className="text-sm font-semibold text-ink">{adjusting === "credit" ? "Credit" : "Debit"} this wallet</p>
                <input type="number" min="0.01" step="0.01" placeholder="Amount (₦)" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls} />
                <input type="text" placeholder="Reason (required)" value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} />
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="neutral" onClick={() => setAdjusting(null)} disabled={busy}>Cancel</Button>
                  <Button
                    busy={busy}
                    disabled={!amount || !note.trim()}
                    onClick={() => run(async () => { await api.adjustWallet(id, { direction: adjusting, amount, note: note.trim() }); setAdjusting(null); setAmount(""); setNote(""); }, "Wallet adjusted.")}
                  >
                    Confirm
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <Button variant="neutral" onClick={() => setAdjusting("credit")}>Credit</Button>
                <Button variant="neutral" onClick={() => setAdjusting("debit")}>Debit</Button>
              </div>
            )}
          </Panel>

          {!isAdmin && (
            <>
              <UserAdminActions key={detail.id + detail.role + (detail.phone || "")} detail={detail} onChanged={() => void load()} />
              <Panel title="Account">
                {confirmSuspend ? (
                  <div className="space-y-3">
                    <p className="text-sm text-muted">{suspended ? "Reactivate this account?" : "Suspend this account? They will be signed out straight away."}</p>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="neutral" onClick={() => setConfirmSuspend(false)} disabled={busy}>Cancel</Button>
                      <Button
                        busy={busy}
                        onClick={() => run(async () => { await (suspended ? api.reactivateUser(id) : api.suspendUser(id)); setConfirmSuspend(false); }, suspended ? "Account reactivated." : "Account suspended.")}
                      >
                        Confirm
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button fullWidth variant={suspended ? "primary" : "neutral"} className={suspended ? "" : "!text-red-600"} onClick={() => setConfirmSuspend(true)}>
                    {suspended ? "Reactivate account" : "Suspend account"}
                  </Button>
                )}
                {isSuper(me) && (
                  <div className="mt-3 border-t border-line pt-3">
                    <DeleteAccountPanel key={detail.id} detail={detail} />
                  </div>
                )}
              </Panel>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

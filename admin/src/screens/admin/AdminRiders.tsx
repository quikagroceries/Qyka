'use client';

import StatTile from "@/components/ui/StatTile";
import { usePageSearch } from "@/components/layout/PageSearchContext";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import ApplicationsBanner from "@/components/admin/ApplicationsBanner";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { usePolling } from "@/lib/usePolling";

// The roster changes slowly; paused while the tab is hidden (usePolling).
const POLL_MS = 20000;

function StatusPill({ status }) {
  return (
    <span className={
      "rounded-full px-2 py-0.5 text-xs font-bold " +
      (status === "active" ? "bg-brand-green/10 text-brand-green" : "bg-amber-50 text-amber-700")
    }>
      {status === "active" ? "Active" : "Suspended"}
    </span>
  );
}

function joined(iso?: string) {
  return iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";
}

function AdminRiders() {
  const [riders, setRiders] = useState<any>(null);
  const [markets, setMarkets] = useState<any[]>([]);
  const [busyId, setBusyId] = useState<any>(null);
  const [error, setError] = useState("");
  const search = usePageSearch("Search riders…");

  async function refresh() {
    try {
      const [riderList, marketList] = await Promise.all([
        api.listRiders(),
        api.getAllMarkets(),
      ]);
      setRiders(riderList);
      setMarkets(marketList);
      setError("");
    } catch (e) {
      setError("Could not load riders. (" + e.message + ")");
    }
  }

  usePolling(refresh, POLL_MS);

  async function giveLogin(rider) {
    setError(""); setBusyId(rider.id);
    try {
      await api.linkRiderAccount(rider.id);
      await refresh();
    } catch (e) {
      setError("Could not give this rider a login: " + e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function toggleStatus(rider) {
    setError(""); setBusyId(rider.id);
    try {
      await api.setRiderStatus(rider.id, rider.status === "active" ? "suspended" : "active");
      await refresh();
    } catch (e) {
      setError("Could not update this rider: " + e.message);
    } finally {
      setBusyId(null);
    }
  }

  async function changeMarket(rider, marketId: string) {
    setError(""); setBusyId(rider.id);
    try {
      await api.setRiderMarket(rider.id, marketId || null);
      await refresh();
    } catch (e) {
      setError("Could not change this rider's market: " + e.message);
    } finally {
      setBusyId(null);
    }
  }

  const marketName = (id) => (id ? markets.find((m) => m.id === id)?.name : null);
  // A rider is only told about, and can only claim, ready orders in this market. "Every market" = no limit.
  const coverage = (r) => (
    <div className="flex flex-col gap-1">
      <select
        value={r.market_id || ""}
        onChange={(e) => changeMarket(r, e.target.value)}
        disabled={busyId === r.id}
        aria-label={`Market ${r.full_name} covers`}
        className="min-h-[40px] w-full max-w-[220px] rounded-xl border border-line-strong bg-surface px-3 text-sm text-ink disabled:opacity-60"
      >
        <option value="">Every market</option>
        {markets.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
      </select>
      {r.area ? <span className="text-xs text-faint">{r.area}</span> : null}
    </div>
  );
  const visible = (riders || []).filter((r) =>
    !search || [r.full_name, r.phone, r.area, r.vehicle, marketName(r.market_id)].some((v) => String(v || "").toLowerCase().includes(search))
  );

  const statusButton = (r) => (
    <div className="flex flex-wrap justify-end gap-2">
      {!r.has_login && (
        <Button onClick={() => giveLogin(r)} busy={busyId === r.id} className="text-sm">
          Give login
        </Button>
      )}
      <Button variant="neutral" onClick={() => toggleStatus(r)} busy={busyId === r.id} className="text-sm">
        {r.status === "active" ? "Suspend" : "Reactivate"}
      </Button>
    </div>
  );
  const signIn = (r) =>
    r.has_login ? (
      <span className="text-ink/80">Can sign in</span>
    ) : (
      <span className="font-semibold text-amber-700">No login yet</span>
    );

  return (
    <div>
      <AdminPageHeader section="People" title="Riders" description="Everyone approved to deliver, their coverage and status.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <StatTile label="Riders" value={riders?.length ?? "—"} />
          <StatTile label="Active" value={riders ? riders.filter((r) => r.status === "active").length : "—"} tone="green" />
          <StatTile label="Suspended" value={riders ? riders.filter((r) => r.status === "suspended").length : "—"} />
        </div>
      </AdminPageHeader>

      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}

      <ApplicationsBanner kind="rider" />

      <h2 className="mb-3 text-sm font-semibold text-ink">All riders</h2>
      {riders === null ? (
        <div className="space-y-2">{[0, 1].map((i) => <CardSkeleton key={i} />)}</div>
      ) : riders.length === 0 ? (
        <EmptyState icon="bike" title="No riders yet" subtitle="Approved applicants will show up here." />
      ) : visible.length === 0 ? (
        <EmptyState icon="search" title="No matches" subtitle="No rider matches that search." />
      ) : (
        <>
          {/* Phones: one card per rider - no sideways-scrolling table. */}
          <div className="space-y-2 md:hidden">
            {visible.map((r) => (
              <Card key={r.id} className="flex flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold text-ink">{r.full_name}</div>
                    <a href={`tel:${r.phone}`} className="text-sm font-semibold text-brand-orange-dark hover:underline">{r.phone}</a>
                  </div>
                  <StatusPill status={r.status} />
                </div>
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  <div className="col-span-2"><dt className="text-xs text-faint">Covers</dt><dd className="text-ink/80">{coverage(r)}</dd></div>
                  <div><dt className="text-xs text-faint">Vehicle</dt><dd className="text-ink/80">{r.vehicle || "—"}</dd></div>
                  <div><dt className="text-xs text-faint">Joined</dt><dd className="text-ink/80">{joined(r.created_at)}</dd></div>
                  <div className="col-span-2"><dt className="text-xs text-faint">Rider app</dt><dd>{signIn(r)}</dd></div>
                </dl>
                {statusButton(r)}
              </Card>
            ))}
          </div>

          <div className="hidden overflow-hidden rounded-3xl border border-line bg-surface shadow-sm md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs uppercase tracking-wide text-faint">
                  <th className="px-4 py-3 font-semibold">Rider</th>
                  <th className="px-4 py-3 font-semibold">Covers</th>
                  <th className="px-4 py-3 font-semibold">Vehicle</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Rider app</th>
                  <th className="px-4 py-3 font-semibold">Joined</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => (
                  <tr key={r.id} className="border-b border-line last:border-0">
                    <td className="px-4 py-3">
                      <div className="font-semibold text-ink">{r.full_name}</div>
                      <a href={`tel:${r.phone}`} className="text-xs font-semibold text-brand-orange-dark hover:underline">{r.phone}</a>
                    </td>
                    <td className="px-4 py-3 text-ink/80">{coverage(r)}</td>
                    <td className="px-4 py-3 text-ink/80">{r.vehicle || "—"}</td>
                    <td className="px-4 py-3"><StatusPill status={r.status} /></td>
                    <td className="px-4 py-3">{signIn(r)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-ink/80">{joined(r.created_at)}</td>
                    <td className="px-4 py-3 text-right">{statusButton(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

export default AdminRiders;

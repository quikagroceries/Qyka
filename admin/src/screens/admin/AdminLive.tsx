'use client';

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { usePolling } from "@/lib/usePolling";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { Notice, Pill } from "@/components/admin/kit";
import StatTile from "@/components/ui/StatTile";
import Button from "@/components/ui/Button";
import LiveMap, { TONE, toneOf, type LiveDelivery, type LiveMarket } from "@/components/admin/LiveMap";

// Every order out for delivery, live: where each rider is, where they're going, and who needs chasing (a phone gone
// quiet, or past its arrival time). Positions come from the riders' phones every few seconds; the road route and
// arrival time are the last ones the customer's own tracking map fetched (the admin's map never pays Google).

const ago = (iso?: string | null) => {
  if (!iso) return null;
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  return s < 60 ? `${s}s ago` : s < 3600 ? `${Math.round(s / 60)} min ago` : `${Math.round(s / 3600)} h ago`;
};
const clock = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : null);
const km = (m?: number | null) => (m == null ? null : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);

function Row({ d, focused, onPick }: { d: LiveDelivery; focused: boolean; onPick: () => void }) {
  const eta = d.route?.eta_at;
  return (
    <li>
      <button
        type="button"
        onClick={onPick}
        className={"flex w-full gap-3 border-t border-line p-4 text-left first:border-t-0 hover:bg-surface-2 " + (focused ? "bg-surface-2" : "")}
      >
        <span className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: toneOf(d) }} />
        <span className="min-w-0 flex-1 space-y-1 text-sm">
          <span className="flex flex-wrap items-center gap-2">
            <b className="text-ink">{d.rider_name || "Rider"}</b>
            {d.late && <Pill tone="danger">Late</Pill>}
            {!d.late && d.stale && <Pill tone="warning">{d.rider ? "Gone quiet" : "No position yet"}</Pill>}
          </span>
          <span className="block truncate text-muted">
            To {d.customer_name || "the customer"}{d.address ? ` · ${d.address}` : ""}
          </span>
          <span className="block text-xs text-muted">
            {d.market_name ? `From ${d.market_name}` : ""}
            {d.rider?.seen_at ? ` · seen ${ago(d.rider.seen_at)}` : ""}
            {eta ? ` · due ${clock(eta)}` : ""}
            {d.route?.distance_m != null ? ` · ${km(d.route.distance_m)} to go` : ""}
          </span>
          {!d.door && <span className="block text-xs text-red-700">No pin for the delivery address</span>}
        </span>
      </button>
      {focused && (
        <div className="flex flex-wrap gap-2 border-t border-line bg-surface-2 px-4 pb-4 pt-2 text-sm">
          {d.rider_phone && <a className="font-semibold text-brand-orange-dark hover:underline" href={`tel:${d.rider_phone}`}>Call rider</a>}
          <Link className="font-semibold text-brand-orange-dark hover:underline" href={`/admin/orders/${d.order_id}`}>Open the order</Link>
          {d.route?.computed_at && <span className="text-xs text-muted">Route checked {ago(d.route.computed_at)}</span>}
        </div>
      )}
    </li>
  );
}

export default function AdminLive() {
  const [deliveries, setDeliveries] = useState<LiveDelivery[] | null>(null);
  const [markets, setMarkets] = useState<LiveMarket[]>([]);
  const [allMarkets, setAllMarkets] = useState<any[]>([]);
  const [marketId, setMarketId] = useState("");
  const [focusId, setFocusId] = useState<string | null>(null);
  const [fitKey, setFitKey] = useState(0);
  const [refreshMs, setRefreshMs] = useState(4000);
  const [error, setError] = useState("");

  // Opened from an order (/admin/live?order=…): start on that delivery.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("order");
    if (id) setFocusId(id);
    api.getMarkets().then((m: any) => setAllMarkets(Array.isArray(m) ? m : m?.items ?? [])).catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await api.getLiveDeliveries(marketId || undefined);
      setDeliveries(r.deliveries);
      setMarkets(r.markets);
      if (r.refresh_in_s) setRefreshMs(r.refresh_in_s * 1000);
      setError("");
    } catch (e) {
      setError(errMsg(e));
    }
  }, [marketId]);
  usePolling(load, refreshMs, [load]);

  const list = deliveries ?? [];
  const late = list.filter((d) => d.late).length;
  const quiet = list.filter((d) => !d.late && d.stale).length;
  const focused = focusId && deliveries && !list.some((d) => d.order_id === focusId) ? "gone" : null;

  return (
    <div>
      <AdminPageHeader
        section="Operations"
        title="Live map"
        description="Every order out for delivery, as it moves. Updates every few seconds."
        actions={
          <div className="flex items-center gap-2">
            <select
              value={marketId}
              onChange={(e) => { setMarketId(e.target.value); setFocusId(null); setFitKey((k) => k + 1); }}
              className="min-h-[40px] rounded-lg border border-line bg-surface px-3 text-sm"
              aria-label="Market"
            >
              <option value="">All markets</option>
              {allMarkets.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
            <Button variant="neutral" onClick={() => { setFocusId(null); setFitKey((k) => k + 1); }}>Show all</Button>
          </div>
        }
      >
        <div className="grid grid-cols-3 gap-3 sm:max-w-md">
          <StatTile label="Out now" value={deliveries ? list.length : "…"} />
          <StatTile label="Gone quiet" value={deliveries ? quiet : "…"} />
          <StatTile label="Late" value={deliveries ? late : "…"} />
        </div>
      </AdminPageHeader>

      {error && <div className="mb-4"><Notice>{error}</Notice></div>}
      {focused === "gone" && (
        <div className="mb-4"><Notice tone="info">That order isn&apos;t out for delivery any more (delivered, or not yet handed to a rider).</Notice></div>
      )}

      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <div className="space-y-2">
          <LiveMap
            deliveries={list}
            markets={markets}
            focusId={focusId}
            onFocus={setFocusId}
            fitKey={fitKey}
            className="h-[60vh] min-h-[420px]"
          />
          <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: TONE.live }} />Moving</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: TONE.quiet }} />Phone quiet over a minute</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-full" style={{ background: TONE.late }} />Past its arrival time</span>
            <span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm border-2" style={{ borderColor: TONE.door }} />Customer&apos;s door</span>
            <span>Dashed line: no road route yet (the customer hasn&apos;t opened tracking)</span>
          </p>
        </div>

        <div className="overflow-hidden rounded-2xl border border-line bg-surface lg:max-h-[60vh] lg:overflow-y-auto">
          {!deliveries ? (
            <p className="p-4 text-sm text-muted">Loading…</p>
          ) : list.length === 0 ? (
            <p className="p-4 text-sm text-muted">No orders are out for delivery right now.</p>
          ) : (
            <ul>
              {[...list]
                .sort((a, b) => Number(b.late) - Number(a.late) || Number(b.stale) - Number(a.stale))
                .map((d) => (
                  <Row key={d.order_id} d={d} focused={d.order_id === focusId} onPick={() => setFocusId(d.order_id === focusId ? null : d.order_id)} />
                ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

'use client';

import { useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { Panel } from "@/components/admin/kit";
import Button from "@/components/ui/Button";

/** Google Maps directions through the recorded points (it takes up to about 20 stops, so long trails are thinned evenly). */
function mapsLink(points: any[]): string {
  const step = Math.max(1, Math.ceil(points.length / 20));
  const pts = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  const ll = (p: any) => `${p.latitude},${p.longitude}`;
  if (pts.length === 1) return `https://www.google.com/maps?q=${ll(pts[0])}`;
  const mid = pts.slice(1, -1).map(ll).join("|");
  return `https://www.google.com/maps/dir/?api=1&origin=${ll(pts[0])}&destination=${ll(pts[pts.length - 1])}${mid ? `&waypoints=${encodeURIComponent(mid)}` : ""}&travelmode=driving`;
}

/**
 * Where an agent or rider went while working: recorded about once a minute during a live job only, never off duty.
 * Owners and super admins; opening it is recorded in the audit log.
 */
export default function RouteTrail({ userId, orderId, title = "Route" }: { userId?: string; orderId?: string; title?: string }) {
  const [points, setPoints] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function open() {
    setBusy(true); setError("");
    try {
      setPoints((await api.getLocations({ user_id: userId, order_id: orderId })).points);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const time = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

  return (
    <Panel title={title} description="Location about once a minute during a live job; never off duty. Opening it is recorded in the audit log.">
      {points === null ? (
        <div className="space-y-2">
          <Button variant="neutral" className="text-sm" busy={busy} onClick={open}>Show where they went</Button>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
      ) : points.length === 0 ? (
        <p className="text-sm text-muted">No locations recorded{orderId ? " for this order" : ""}.</p>
      ) : (
        <div className="space-y-3 text-sm">
          <p className="text-ink">
            {points.length} point{points.length === 1 ? "" : "s"}, {time(points[0].at)} to {time(points[points.length - 1].at)}.
          </p>
          <a href={mapsLink(points)} target="_blank" rel="noopener noreferrer" className="inline-block font-semibold text-brand-orange-dark hover:underline">
            Open the route in Google Maps
          </a>
          <ol className="max-h-56 space-y-1 overflow-y-auto text-xs text-muted">
            {[...points].reverse().map((p, i) => (
              <li key={p.at + i}>
                {time(p.at)} ·{" "}
                <a className="hover:underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps?q=${p.latitude},${p.longitude}`}>
                  {p.latitude.toFixed(5)}, {p.longitude.toFixed(5)}
                </a>
                {p.accuracy_m ? ` (±${Math.round(p.accuracy_m)} m)` : ""}
              </li>
            ))}
          </ol>
        </div>
      )}
    </Panel>
  );
}

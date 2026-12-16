'use client';

import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";

// The admin's live delivery map: every rider out on a delivery, the customer's door they're heading to, the market
// they left from, and the road route the customer's own map last fetched. Drawn with Leaflet on OpenStreetMap tiles:
// no key and nothing billed, fine for a handful of admins (OSM's tile policy asks for light use and the credit line).
//
// Leaflet touches `window`, so it's loaded in the browser only, after the page has rendered.

export type LivePoint = { latitude: number; longitude: number };
export type LiveDelivery = {
  order_id: string;
  market_id: string;
  market_name?: string | null;
  rider_name?: string | null;
  rider_phone?: string | null;
  customer_name?: string | null;
  address?: string | null;
  rider: (LivePoint & { heading?: number | null; seen_at?: string | null }) | null;
  door: LivePoint | null;
  route: { polyline: string; distance_m?: number | null; eta_at?: string | null; computed_at?: string | null } | null;
  stale: boolean;
  late: boolean;
};
export type LiveMarket = LivePoint & { id: string; name: string };

export const TONE = { live: "#5B7F3A", quiet: "#9A9A9A", late: "#C0392B", route: "#EE9A5A", door: "#1F2937", market: "#EE9A5A" };
export const toneOf = (d: LiveDelivery) => (d.late ? TONE.late : d.stale ? TONE.quiet : TONE.live);

/** Google's encoded polyline (what the Routes API returns) back into points. */
export function decodePolyline(encoded: string): [number, number][] {
  const out: [number, number][] = [];
  let i = 0, lat = 0, lng = 0;
  while (i < encoded.length) {
    for (const which of [0, 1]) {
      let shift = 0, result = 0, b;
      do {
        b = encoded.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && i < encoded.length);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (which === 0) lat += d; else lng += d;
    }
    out.push([lat / 1e5, lng / 1e5]);
  }
  return out;
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** The rider's dot: a coloured circle with an arrow for the way they're facing, when the phone reports it. */
function riderIcon(L: typeof Leaflet, d: LiveDelivery, focused: boolean) {
  const colour = toneOf(d);
  const size = focused ? 30 : 24;
  const heading = d.rider?.heading;
  const arrow = heading != null && !d.stale
    ? `<div style="position:absolute;left:50%;top:-7px;margin-left:-5px;width:0;height:0;border-left:5px solid transparent;border-right:5px solid transparent;border-bottom:8px solid ${colour};transform-origin:5px ${size / 2 + 7}px;transform:rotate(${heading}deg)"></div>`
    : "";
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="position:relative;width:${size}px;height:${size}px">${arrow}<div style="width:${size}px;height:${size}px;border-radius:50%;background:${colour};border:3px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#fff;font:700 11px/1 system-ui">🛵</div></div>`,
  });
}

const doorIcon = (L: typeof Leaflet) =>
  L.divIcon({
    className: "",
    iconSize: [18, 18],
    iconAnchor: [9, 9],
    html: `<div style="width:18px;height:18px;border-radius:4px;background:#fff;border:3px solid ${TONE.door};box-shadow:0 1px 3px rgba(0,0,0,.3)"></div>`,
  });

const marketIcon = (L: typeof Leaflet, name: string) =>
  L.divIcon({
    className: "",
    iconSize: [0, 0],
    html: `<div style="transform:translate(-50%,-50%);white-space:nowrap;background:${TONE.market};color:#fff;font:700 11px/1 system-ui;padding:5px 8px;border-radius:999px;box-shadow:0 1px 3px rgba(0,0,0,.3)">${esc(name)}</div>`,
  });

function popup(d: LiveDelivery) {
  const who = d.rider_name || "Rider";
  const phone = d.rider_phone ? ` · <a href="tel:${esc(d.rider_phone)}">${esc(d.rider_phone)}</a>` : "";
  const to = d.customer_name || d.address ? `<br/>To ${esc(d.customer_name || "the customer")}${d.address ? `, ${esc(d.address)}` : ""}` : "";
  const state = d.late ? "<br/><b style='color:#C0392B'>Past its arrival time</b>" : d.stale ? "<br/><b style='color:#666'>Rider's phone has gone quiet</b>" : "";
  return `<b>${esc(who)}</b>${phone}${to}${state}<br/><a href="/admin/orders/${esc(d.order_id)}">Open the order</a>`;
}

/**
 * Draws `deliveries` and `markets`, redrawing in place as new positions come in (the view stays where the admin left
 * it). Frames everything on first load and whenever `fitKey` changes; centres on `focusId` when it changes.
 */
export default function LiveMap({
  deliveries,
  markets,
  focusId,
  onFocus,
  fitKey,
  className = "",
}: {
  deliveries: LiveDelivery[];
  markets: LiveMarket[];
  focusId: string | null;
  onFocus: (orderId: string | null) => void;
  fitKey: number;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const lib = useRef<typeof Leaflet | null>(null);
  const map = useRef<Leaflet.Map | null>(null);
  const layer = useRef<Leaflet.LayerGroup | null>(null);
  const riders = useRef<Map<string, Leaflet.Marker>>(new Map());
  const framed = useRef<number | null>(null);
  const onFocusRef = useRef(onFocus);
  onFocusRef.current = onFocus;
  const ready = useRef<Promise<void> | null>(null);

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    const placed = riders.current;
    ready.current = import("leaflet").then((mod) => {
      if (cancelled || !box.current || map.current) return;
      const L = (mod as any).default ?? mod;
      lib.current = L;
      const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([6.5244, 3.3792], 11); // Lagos until there's data
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      }).addTo(m);
      m.on("click", () => onFocusRef.current(null));
      map.current = m;
      layer.current = L.layerGroup().addTo(m);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
      layer.current = null;
      placed.clear();
    };
  }, []);

  // Redraw whenever the data changes.
  useEffect(() => {
    let cancelled = false;
    void ready.current?.then(() => {
      const L = lib.current, m = map.current, g = layer.current;
      if (cancelled || !L || !m || !g) return;
      g.clearLayers();
      riders.current.clear();
      const bounds: [number, number][] = [];

      for (const mk of markets) {
        L.marker([mk.latitude, mk.longitude], { icon: marketIcon(L, mk.name), interactive: false, zIndexOffset: -100 }).addTo(g);
        bounds.push([mk.latitude, mk.longitude]);
      }
      for (const d of deliveries) {
        const focused = d.order_id === focusId;
        const dim = focusId != null && !focused;
        if (d.route?.polyline) {
          L.polyline(decodePolyline(d.route.polyline), { color: TONE.route, weight: focused ? 6 : 4, opacity: dim ? 0.3 : 0.85 }).addTo(g);
        } else if (d.rider && d.door) {
          // No route fetched yet: a dashed straight line, so it's clear which door the rider is heading to.
          L.polyline([[d.rider.latitude, d.rider.longitude], [d.door.latitude, d.door.longitude]],
            { color: TONE.route, weight: 2, dashArray: "6 6", opacity: dim ? 0.3 : 0.8 }).addTo(g);
        }
        if (d.door) {
          L.marker([d.door.latitude, d.door.longitude], { icon: doorIcon(L), opacity: dim ? 0.4 : 1, title: d.address || "Delivery address" })
            .on("click", () => onFocusRef.current(d.order_id))
            .addTo(g);
          bounds.push([d.door.latitude, d.door.longitude]);
        }
        if (d.rider) {
          const mk = L.marker([d.rider.latitude, d.rider.longitude], { icon: riderIcon(L, d, focused), zIndexOffset: focused ? 1000 : 500, opacity: dim ? 0.5 : 1 })
            .bindPopup(popup(d), { autoPan: false })
            .on("click", () => onFocusRef.current(d.order_id))
            .addTo(g);
          riders.current.set(d.order_id, mk);
          if (focused) mk.openPopup(); // redrawn every few seconds: keep the picked rider's card open
          bounds.push([d.rider.latitude, d.rider.longitude]);
        }
      }

      if (framed.current !== fitKey && bounds.length) {
        framed.current = fitKey;
        if (bounds.length === 1) m.setView(bounds[0], 15);
        else m.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 });
      }
    });
    return () => { cancelled = true; };
  }, [deliveries, markets, focusId, fitKey]);

  // Centre on the delivery picked from the list (or on the map).
  useEffect(() => {
    if (!focusId) return;
    void ready.current?.then(() => {
      const m = map.current;
      const d = deliveries.find((x) => x.order_id === focusId);
      if (!m || !d) return;
      const pts: [number, number][] = [];
      if (d.rider) pts.push([d.rider.latitude, d.rider.longitude]);
      if (d.door) pts.push([d.door.latitude, d.door.longitude]);
      // Room above and to the sides for the rider's card, which opens above their dot.
      if (pts.length) m.fitBounds(pts, { paddingTopLeft: [160, 170], paddingBottomRight: [160, 50], maxZoom: 17 });
    });
    // Only when the focus changes: new positions mustn't keep yanking the view back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId]);

  return <div ref={box} className={"z-0 overflow-hidden rounded-2xl border border-line bg-surface-2 " + className} />;
}

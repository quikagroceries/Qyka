'use client';

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { Notice, Panel } from "@/components/admin/kit";
import { dateTime } from "@/components/admin/applicationMeta";
import Button from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";

type Reading = { latitude: number; longitude: number; accuracy_m: number; at: number };
type LatLng = { latitude: number; longitude: number };

// Only readings at least this sure are kept (the server drops rougher ones too: markets/perimeter.py).
const GOOD_ENOUGH_M = 30;
// While walking, a point is dropped about this often...
const STEP_M = 8;
// ...unless the GPS jumped further than anyone walks (metres a second).
const MAX_SPEED = 4;

/** Metres between two nearby points (flat-earth: fine across a market). */
function metres(a: LatLng, b: LatLng) {
  const lat = ((a.latitude + b.latitude) / 2) * (Math.PI / 180);
  const dx = (b.longitude - a.longitude) * (Math.PI / 180) * Math.cos(lat) * 6_371_000;
  const dy = (b.latitude - a.latitude) * (Math.PI / 180) * 6_371_000;
  return Math.hypot(dx, dy);
}

// The walk is kept on the phone as it goes, so a reload, a call or a flat battery doesn't lose it; a finished walk
// that couldn't be sent (no signal in the market) waits here too, and is sent when the phone is back online.
const walkKey = (id: string) => `qyka-walk-${id}`;
const unsentKey = (id: string) => `qyka-walk-unsent-${id}`;
const loadJson = <T,>(key: string, fallback: T): T => {
  try { return JSON.parse(localStorage.getItem(key) || "null") ?? fallback; } catch { return fallback; }
};
// A dropped connection throws before any answer; the server's own refusals come back as "422: ...".
const isOffline = (e: unknown) => !navigator.onLine || !/^\d{3}:/.test(String((e as Error)?.message ?? ""));

/** The pieces already saved, the walk so far, and where you are: so a gap or a mis-step stands out. */
function Sketch({ pieces, walk, here, stalls = [] }: { pieces: LatLng[][]; walk: LatLng[]; here: LatLng | null; stalls?: LatLng[] }) {
  const all = [...pieces.flat(), ...walk, ...stalls, ...(here ? [here] : [])];
  if (all.length === 0) return null;
  const lat0 = all.reduce((s, p) => s + p.latitude, 0) / all.length;
  const lng0 = all.reduce((s, p) => s + p.longitude, 0) / all.length;
  const xy = (p: LatLng) => ({
    x: (p.longitude - lng0) * (Math.PI / 180) * Math.cos(lat0 * (Math.PI / 180)) * 6_371_000,
    y: (p.latitude - lat0) * (Math.PI / 180) * 6_371_000,
  });
  const far = Math.max(40, ...all.map((p) => Math.max(Math.abs(xy(p).x), Math.abs(xy(p).y))));
  const at = (p: LatLng) => ({ x: 100 + (xy(p).x / far) * 88, y: 100 - (xy(p).y / far) * 88 });
  const line = (pts: LatLng[]) => pts.map((p) => `${at(p).x},${at(p).y}`).join(" ");
  return (
    <svg viewBox="0 0 200 200" className="mx-auto aspect-square w-full max-w-xs rounded-xl border border-line bg-surface-2">
      {pieces.map((p, i) => <polygon key={i} points={line(p)} className="fill-brand-orange/15 stroke-brand-orange" strokeWidth={1.5} />)}
      {walk.length > 1 && <polyline points={line(walk)} fill="none" className="stroke-ink" strokeWidth={1.5} strokeDasharray="4 3" />}
      {walk[0] && <circle cx={at(walk[0]).x} cy={at(walk[0]).y} r={4} className="fill-brand-green" />}
      {stalls.map((p, i) => <rect key={i} x={at(p).x - 3} y={at(p).y - 3} width={6} height={6} className="fill-red-500" />)}
      {here && <circle cx={at(here).x} cy={at(here).y} r={4} className="fill-brand-orange-dark" />}
      <text x={100} y={195} textAnchor="middle" className="fill-muted text-[9px]">N ↑ · green: walk start · red: stalls outside</text>
    </svg>
  );
}

/**
 * Walk a market's edges on site, from a phone's browser. Tap Start, walk all the way round the edge, and tap Finish
 * back where you started: a point is dropped every few metres (and wherever you tap "Mark this spot", at corners and
 * gates). Each walk becomes a piece of the market's shape: walk another loop to add a part that was missed, delete a
 * piece that's wrong. New stalls are only accepted from inside the pieces.
 */
export default function AdminMarketMeasure({ id }: { id: string }) {
  const [market, setMarket] = useState<any>(null);
  const [pieces, setPieces] = useState<any[] | null>(null);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [margin, setMargin] = useState("");
  const [here, setHere] = useState<Reading | null>(null);
  const [gpsError, setGpsError] = useState("");
  const [walking, setWalking] = useState(false);
  const [walk, setWalk] = useState<Reading[]>([]);
  const [unsent, setUnsent] = useState<Reading[][]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const walkingRef = useRef(false);
  const wakeLock = useRef<any>(null);

  const loadPieces = useCallback(async () => {
    const [all, outlines, outside] = await Promise.all([api.getAllMarkets(), api.getMarketOutlines(id), api.getEdgeSuggestions(id)]);
    const m = all.find((x: any) => x.id === id);
    if (!m) throw new Error("That market wasn't found");
    setMarket(m);
    setMargin(String(m.edge_margin_m ?? 15));
    setPieces(outlines);
    setSuggestions(outside);
  }, [id]);

  useEffect(() => {
    loadPieces().catch((e) => setError(errMsg(e)));
    // Pick up a walk that was interrupted, and any finished walks still waiting to be sent.
    const saved = loadJson<Reading[]>(walkKey(id), []);
    if (saved.length) setWalk(saved);
    setUnsent(loadJson<Reading[][]>(unsentKey(id), []));
  }, [id, loadPieces]);

  useEffect(() => { localStorage.setItem(walkKey(id), JSON.stringify(walk)); }, [id, walk]);
  useEffect(() => { localStorage.setItem(unsentKey(id), JSON.stringify(unsent)); }, [id, unsent]);

  // Keep the screen on while walking: a locked phone stops a web page reading GPS.
  useEffect(() => {
    walkingRef.current = walking;
    const nav = navigator as any;
    const grab = async () => {
      if (walkingRef.current && nav.wakeLock && document.visibilityState === "visible") {
        try { wakeLock.current = await nav.wakeLock.request("screen"); } catch { /* not allowed: the walk still works */ }
      }
    };
    if (walking) void grab();
    else { wakeLock.current?.release?.(); wakeLock.current = null; }
    document.addEventListener("visibilitychange", grab);
    return () => document.removeEventListener("visibilitychange", grab);
  }, [walking]);

  // Follow the GPS the whole time; while walking, drop a point every few metres (good readings only, no jumps).
  useEffect(() => {
    if (!("geolocation" in navigator)) {
      setGpsError("This browser can't read your location. Open this page on your phone.");
      return;
    }
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        setGpsError("");
        const r: Reading = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy_m: Math.round(pos.coords.accuracy), at: Date.now() };
        setHere(r);
        if (!walkingRef.current || r.accuracy_m > GOOD_ENOUGH_M) return;
        setWalk((cur) => {
          const last = cur[cur.length - 1];
          if (!last) return [r];
          const d = metres(last, r);
          if (d < STEP_M || d / Math.max(1, (r.at - last.at) / 1000) > MAX_SPEED) return cur;
          return [...cur, r];
        });
      },
      (e) => setGpsError(e.code === e.PERMISSION_DENIED
        ? "Location is blocked for this page. Allow it in your browser's settings, then reload."
        : "Waiting for GPS… Make sure location is on; GPS is better on the open road at the market's edge."),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, []);

  // Send finished walks that are waiting, as soon as there's signal (and every 30 s, in case "online" never fires).
  const sendUnsent = useCallback(async () => {
    const queue = loadJson<Reading[][]>(unsentKey(id), []);
    if (!queue.length || !navigator.onLine) return;
    const left: Reading[][] = [];
    for (const points of queue) {
      try {
        await api.addMarketOutline(id, { points });
      } catch (e) {
        if (isOffline(e)) left.push(points);
        else setError(`A walk saved earlier couldn't be used: ${errMsg(e)}`);
      }
    }
    setUnsent(left);
    if (left.length < queue.length) {
      setDone("Walk sent.");
      await loadPieces().catch(() => undefined);
    }
  }, [id, loadPieces]);
  useEffect(() => {
    void sendUnsent();
    window.addEventListener("online", sendUnsent);
    const t = setInterval(sendUnsent, 30_000);
    return () => { window.removeEventListener("online", sendUnsent); clearInterval(t); };
  }, [sendUnsent]);

  const goodFix = here != null && here.accuracy_m <= GOOD_ENOUGH_M;
  const fromStart = walk[0] && here ? Math.round(metres(walk[0], here)) : null;

  function markSpot() {
    if (here && goodFix) setWalk((cur) => (cur.length && metres(cur[cur.length - 1], here) < 1 ? cur : [...cur, here]));
  }

  async function finish() {
    setWalking(false);
    setError(""); setDone("");
    if (walk.length < 3) return setError("Too few points yet. Keep walking round the edge, then finish where you started.");
    setBusy(true);
    try {
      const piece = await api.addMarketOutline(id, { points: walk });
      setWalk([]);
      setDone(`Saved: a piece of about ${Math.round(piece.area_m2).toLocaleString()} m². Walk another loop to add a part that was missed.`);
      await loadPieces();
    } catch (e) {
      if (isOffline(e)) {
        // No signal: keep it and send it later, so the walk is never lost.
        setUnsent((cur) => [...cur, walk]);
        setWalk([]);
        setDone("No internet here. The walk is saved on this phone and will be sent when you're back online.");
      } else {
        setError(`${errMsg(e)} The walk is still here: carry on walking, or discard it.`);
      }
    } finally {
      setBusy(false);
    }
  }

  async function review(stall: any, include: boolean) {
    if (include && !window.confirm(`Add the area round ${stall.name} to the market? Stalls there will then count as inside.`)) return;
    setError(""); setDone("");
    try {
      await api.reviewEdgeSuggestion(id, stall.id, include);
      await loadPieces();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  async function saveMargin() {
    const n = Number(margin);
    if (!Number.isInteger(n) || n < 0 || n > 200) return setError("The edge allowance is a whole number of metres, 0 to 200.");
    setError(""); setDone("");
    try {
      setMarket(await api.updateMarket(id, { edge_margin_m: n }));
      setDone(`Edge allowance saved: ${n} m.`);
    } catch (e) {
      setError(errMsg(e));
    }
  }

  async function removePiece(pieceId: string) {
    if (!window.confirm("Delete this piece of the market? Stalls will only be checked against the pieces left.")) return;
    setError(""); setDone("");
    try {
      await api.removeMarketOutline(id, pieceId);
      await loadPieces();
    } catch (e) {
      setError(errMsg(e));
    }
  }

  if (!market || !pieces) {
    return error ? <Notice>{error}</Notice> : <CardSkeleton />;
  }

  return (
    <div className={"mx-auto max-w-xl space-y-4 " + (walking ? "pb-32" : "")}>
      <AdminPageHeader
        section="Operations"
        title={`Walk ${market.name}`}
        description="On your phone, at the market: walk all the way round the edge. Go in pairs, in daylight, with the phone on a strap."
        back={{ href: "/admin/markets", label: "Markets" }}
      />

      <Panel
        title={walking ? "Walking: keep to the edge" : walk.length ? "Walk paused" : "Walk the edge"}
        description={walking
          ? "A point drops every few metres. Tap “Mark this spot” at corners and gates. Finish back where you started."
          : "Stand at the market's edge, tap Start, and walk all the way round. To add a missed part, walk a loop round just that part."}
      >
        <div className="space-y-3">
          {/* GPS first: nothing is recorded until it's good enough. */}
          <div className={"flex items-start gap-2 rounded-xl px-3 py-2.5 text-sm font-semibold " + (gpsError ? "bg-sunken text-ink" : !here ? "bg-sunken text-muted" : goodFix ? "bg-brand-green/10 text-brand-green" : "bg-brand-orange/10 text-brand-orange-dark")}>
            <span className={"mt-1.5 h-2 w-2 shrink-0 rounded-full " + (gpsError || !here ? "bg-muted" : goodFix ? "bg-brand-green" : "bg-brand-orange-dark")} />
            <span>
              {gpsError
                ? gpsError
                : !here
                  ? "Finding you…"
                  : goodFix
                    ? `GPS good: sure to about ${here.accuracy_m} m.`
                    : `GPS rough: about ${here.accuracy_m} m. Points only drop at ${GOOD_ENOUGH_M} m or better, so move somewhere more open.`}
            </span>
          </div>
          {walking ? (
            // On a phone the controls stay at the bottom of the screen while walking, under the thumb.
            <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-4 pb-[max(env(safe-area-inset-bottom),12px)] pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.06)] backdrop-blur lg:left-[248px]">
              <div className="mx-auto max-w-xl space-y-2">
                <p className="text-center text-xs font-semibold text-muted">
                  {walk.length} point{walk.length === 1 ? "" : "s"}{fromStart != null && walk.length > 3 ? ` · ${fromStart} m from where you started` : ""}
                </p>
                <div className="flex gap-2">
                  <Button className="min-h-[52px] flex-1" disabled={!goodFix} onClick={markSpot}>Mark this spot</Button>
                  <Button variant="secondary" className="min-h-[52px] flex-1" disabled={busy} onClick={finish}>Finish</Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex gap-2">
              <Button className="flex-1" onClick={() => { setDone(""); setError(""); setWalking(true); }}>
                {walk.length ? "Carry on walking" : "Start walking"}
              </Button>
              {walk.length > 0 && <Button variant="secondary" className="flex-1" disabled={busy} onClick={finish}>Finish</Button>}
              {walk.length > 0 && <Button variant="neutral" onClick={() => { if (window.confirm("Throw this walk away?")) setWalk([]); }}>Discard</Button>}
            </div>
          )}
          <Sketch pieces={pieces.map((p) => p.points)} walk={walk} here={here} stalls={suggestions} />
        </div>
      </Panel>

      {error && <Notice>{error}</Notice>}
      {done && <Notice tone="success">{done}</Notice>}
      {unsent.length > 0 && (
        <Notice tone="info">{unsent.length} finished walk{unsent.length === 1 ? "" : "s"} waiting for internet. {unsent.length === 1 ? "It's" : "They're"} sent automatically.</Notice>
      )}

      <Panel title={`Pieces of the market (${pieces.length})`} description="Stalls are accepted from inside any of them." flush>
        {pieces.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-muted">Not walked yet. Stalls added here are saved but marked “location not checked”.</p>
        ) : (
          <ul>
            {pieces.map((p, i) => (
              <li key={p.id} className="flex items-center gap-3 border-t border-line px-5 py-3 text-sm first:border-t-0">
                <div className="min-w-0 flex-1">
                  <p>
                    <b className="text-ink">{p.from_stall ? `Round ${p.from_stall}` : `Piece ${i + 1}`}</b>
                    <span className="text-muted"> · about {Math.round(p.area_m2).toLocaleString()} m²</span>
                  </p>
                  <p className="text-xs text-muted">{p.created_by || "Someone"}{p.created_at ? `, ${dateTime(p.created_at)}` : ""}</p>
                </div>
                <button type="button" className="shrink-0 rounded-lg px-3 py-2 text-sm font-semibold text-red-600 hover:bg-red-50" onClick={() => removePiece(p.id)}>Delete</button>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel
        title="Edge allowance"
        description="How far past the walked edges still counts as the market, on top of the phone's own accuracy. Raise it for a market that spills onto the road on busy days."
      >
        <div className="flex items-center gap-2">
          <input
            type="number" min={0} max={200} value={margin} onChange={(e) => setMargin(e.target.value)}
            className="min-h-[40px] w-24 rounded-lg border border-line bg-surface px-3 text-sm" aria-label="Edge allowance in metres"
          />
          <span className="text-sm text-muted">metres</span>
          <Button variant="neutral" className="text-sm" disabled={margin === String(market.edge_margin_m ?? 15)} onClick={saveMargin}>Save</Button>
        </div>
      </Panel>

      {suggestions.length > 0 && (
        <Panel
          title={`Stalls outside the edges (${suggestions.length})`}
          description="Confirmed stalls registered outside what's been walked (red on the sketch). If the market really reaches them, include them; walking that part is even better."
          flush
        >
          <ul>
            {suggestions.map((s) => (
              <li key={s.id} className="flex flex-col gap-3 border-t border-line px-5 py-3 text-sm first:border-t-0 sm:flex-row sm:items-center">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-ink">{s.name}</p>
                  <p className="text-xs text-muted">
                    {s.outside_by_m} m outside ·{" "}
                    <a className="font-semibold text-brand-orange-dark hover:underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${s.latitude},${s.longitude}`}>See on a map</a>
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button variant="secondary" className="flex-1 text-sm sm:flex-none" onClick={() => review(s, true)}>Include</Button>
                  <Button variant="neutral" className="flex-1 text-sm sm:flex-none" onClick={() => review(s, false)}>Ignore</Button>
                </div>
              </li>
            ))}
          </ul>
        </Panel>
      )}
    </div>
  );
}

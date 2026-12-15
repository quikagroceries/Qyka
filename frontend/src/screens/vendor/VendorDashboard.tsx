'use client';

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";

// A market vendor's own page: the prices at their stall, kept by them (signed in with the phone number on the
// stall). Agents search these to find who sells what, so a vendor with fresh prices gets found. "Last bought by
// Qyka" is what agents actually paid there: it can't be edited, and it keeps the price list honest.

const naira = (v: string | number) => `₦${Number(v).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;
const ago = (iso?: string | null) => {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};
const errText = (e: unknown) => {
  const m = String((e as Error)?.message ?? e);
  try { const d = JSON.parse(m.replace(/^\d{3}:\s*/, "")).detail; return typeof d === "string" ? d : "Something went wrong. Try again."; } catch { return m; }
};

function PriceRow({ stallId, line, onChanged }: { stallId: string; line: any; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [item, setItem] = useState(line.item);
  const [unit, setUnit] = useState(line.unit || "");
  const [price, setPrice] = useState(String(line.price));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true); setError("");
    try {
      await api.updateStallPrice(stallId, line.id, { item: item.trim(), unit: unit.trim() || null, price });
      setEditing(false);
      onChanged();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  }
  async function remove() {
    if (!window.confirm(`Take "${line.item}" off your price list?`)) return;
    try { await api.removeStallPrice(stallId, line.id); onChanged(); } catch (e) { setError(errText(e)); }
  }

  if (editing) {
    return (
      <li className="space-y-2 border-t border-line py-3 first:border-t-0">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1fr_1fr]">
          <Input value={item} onChange={(e: any) => setItem(e.target.value)} placeholder="What you sell" />
          <Input value={unit} onChange={(e: any) => setUnit(e.target.value)} placeholder="Per… (basket, kg)" />
          <Input value={price} onChange={(e: any) => setPrice(e.target.value)} placeholder="₦ price" inputMode="decimal" />
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <Button onClick={save} disabled={busy || !item.trim() || !(Number(price) > 0)}>Save</Button>
          <Button variant="neutral" onClick={() => setEditing(false)}>Cancel</Button>
        </div>
      </li>
    );
  }
  return (
    <li className="flex items-center gap-3 border-t border-line py-3 first:border-t-0">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{line.item}{line.unit ? <span className="font-normal text-muted"> · {line.unit}</span> : null}</p>
        <p className="text-xs text-muted">Updated {ago(line.updated_at)}{line.source !== "vendor" ? ` by ${line.source === "agent" ? "an agent" : "the hub"}` : ""}</p>
      </div>
      <p className="font-bold text-ink">{naira(line.price)}</p>
      <Button variant="neutral" onClick={() => setEditing(true)}>Change</Button>
      <Button variant="neutral" onClick={remove} aria-label={`Remove ${line.item}`}>✕</Button>
    </li>
  );
}

function AddPrice({ stallId, onAdded }: { stallId: string; onAdded: () => void }) {
  const [item, setItem] = useState("");
  const [unit, setUnit] = useState("");
  const [price, setPrice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function add() {
    setBusy(true); setError("");
    try {
      await api.addStallPrice(stallId, { item: item.trim(), unit: unit.trim() || null, price });
      setItem(""); setUnit(""); setPrice("");
      onAdded();
    } catch (e) { setError(errText(e)); } finally { setBusy(false); }
  }
  return (
    <div className="space-y-2 rounded-xl bg-surface-2 p-3">
      <p className="text-sm font-semibold text-ink">Add something you sell</p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[2fr_1fr_1fr]">
        <Input value={item} onChange={(e: any) => setItem(e.target.value)} placeholder="e.g. Tomatoes, big basket" />
        <Input value={unit} onChange={(e: any) => setUnit(e.target.value)} placeholder="Per… (optional)" />
        <Input value={price} onChange={(e: any) => setPrice(e.target.value)} placeholder="₦ price" inputMode="decimal" />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <Button onClick={add} disabled={busy || !item.trim() || !(Number(price) > 0)}>Add to my prices</Button>
    </div>
  );
}

/** The signed-in vendor's stalls (by the phone number on each), and the prices at each. */
export default function VendorDashboard() {
  const [stalls, setStalls] = useState<any[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try { setStalls(await api.getMyStalls()); setError(""); } catch (e) { setError(errText(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  if (error) return <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>;
  if (!stalls) return <p className="text-muted">Loading…</p>;
  if (stalls.length === 0) {
    return (
      <div className="space-y-2 text-center">
        <h1 className="font-display text-2xl font-extrabold text-ink">No stall on this number</h1>
        <p className="text-muted">
          Your price list shows here once a Qyka agent registers your stall with this phone number.
          Ask the agent who buys from you, or the Qyka hub in your market.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="font-display text-3xl font-extrabold text-ink">Your prices</h1>
        <p className="text-muted">Qyka agents search these to find who sells what. Keep them fresh and you get found first.</p>
      </div>
      {stalls.map((s) => (
        <section key={s.id} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
          <div>
            <h2 className="text-xl font-bold text-ink">{s.name}</h2>
            <p className="text-sm text-muted">{s.market_name}{s.stall_description ? ` · ${s.stall_description}` : ""}</p>
            {s.status === "pending" && <p className="mt-2 rounded-lg bg-brand-orange/10 px-3 py-2 text-sm text-ink">Your stall is waiting to be confirmed by Qyka. You can add prices now.</p>}
            {s.status === "rejected" && <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">This stall wasn&apos;t confirmed{s.decision_note ? `: ${s.decision_note}` : ""}. Talk to the Qyka hub in your market.</p>}
          </div>
          {s.prices.length > 0 ? (
            <ul>{s.prices.map((p: any) => <PriceRow key={p.id} stallId={s.id} line={p} onChanged={load} />)}</ul>
          ) : (
            <p className="text-sm text-muted">No prices yet. Add what you sell below.</p>
          )}
          <AddPrice stallId={s.id} onAdded={load} />
          {s.last_paid.length > 0 && (
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">Last bought by Qyka agents</p>
              <ul className="text-sm text-muted">
                {s.last_paid.map((b: any, i: number) => (
                  <li key={i}>{b.description}: {naira(b.price)} · {ago(b.paid_at)}</li>
                ))}
              </ul>
            </div>
          )}
        </section>
      ))}
    </div>
  );
}

'use client';

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { Notice, Panel, Pill } from "@/components/admin/kit";
import Button from "@/components/ui/Button";
import StatTile from "@/components/ui/StatTile";
import { CardSkeleton } from "@/components/ui/Skeleton";

const CATEGORIES: [string, string][] = [
  ["produce", "Vegetables & fruit"],
  ["grains", "Grains & beans"],
  ["provisions", "Provisions"],
  ["protein", "Meat & eggs"],
  ["fish", "Fish"],
  ["spices", "Spices & seasoning"],
  ["household", "Household"],
];
const labelOf = (id: string) => CATEGORIES.find(([k]) => k === id)?.[1] ?? id;
const naira = (v: string | number) => "₦" + Math.round(Number(v)).toLocaleString("en-NG");
const ago = (iso?: string | null) => {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  return days <= 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
};
const EMPTY = { item: "", unit: "", category: "produce", price_low: "", price_high: "" };
type Draft = typeof EMPTY;
const toDraft = (p: any): Draft => ({
  item: p.item, unit: p.unit ?? "", category: p.category,
  price_low: String(Math.round(Number(p.price_low))), price_high: p.price_high ? String(Math.round(Number(p.price_high))) : "",
});
const toBody = (d: Draft) => ({
  item: d.item.trim(), unit: d.unit.trim() || null, category: d.category,
  price_low: d.price_low.replace(/[^\d.]/g, ""), price_high: d.price_high.replace(/[^\d.]/g, "") || null,
});
const field = "min-h-[38px] rounded-lg border border-line bg-surface px-3 text-sm";

/** The item, unit, category and range, as inputs. Used to add a line and to change one. */
function PriceForm({ draft, setDraft, onSave, onCancel, busy, saveLabel }: {
  draft: Draft; setDraft: (d: Draft) => void; onSave: () => void; onCancel?: () => void; busy: boolean; saveLabel: string;
}) {
  const set = (k: keyof Draft) => (e: any) => setDraft({ ...draft, [k]: e.target.value });
  return (
    <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); onSave(); }}>
      <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-xs font-semibold text-muted">Item
        <input className={field} value={draft.item} onChange={set("item")} placeholder="Tomatoes" maxLength={80} />
      </label>
      <label className="flex w-40 flex-col gap-1 text-xs font-semibold text-muted">Unit
        <input className={field} value={draft.unit} onChange={set("unit")} placeholder="small basket" maxLength={60} />
      </label>
      <label className="flex w-44 flex-col gap-1 text-xs font-semibold text-muted">Category
        <select className={field} value={draft.category} onChange={set("category")}>
          {CATEGORIES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </label>
      <label className="flex w-28 flex-col gap-1 text-xs font-semibold text-muted">From ₦
        <input className={field} value={draft.price_low} onChange={set("price_low")} inputMode="numeric" placeholder="3000" />
      </label>
      <label className="flex w-28 flex-col gap-1 text-xs font-semibold text-muted">To ₦ (optional)
        <input className={field} value={draft.price_high} onChange={set("price_high")} inputMode="numeric" placeholder="4000" />
      </label>
      <Button type="submit" disabled={busy || !draft.item.trim() || !draft.price_low}>{saveLabel}</Button>
      {onCancel && <Button type="button" variant="neutral" onClick={onCancel}>Cancel</Button>}
    </form>
  );
}

function Row({ p, onChanged }: { p: any; onChanged: () => void }) {
  const [editing, setEditing] = useState<Draft | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(fn: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await fn(); setEditing(null); onChanged(); } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }
  if (editing) {
    return (
      <li className="space-y-2 border-t border-line px-5 py-3 first:border-t-0">
        <PriceForm draft={editing} setDraft={setEditing} busy={busy} saveLabel="Save"
          onSave={() => run(() => api.changePrice(p.id, toBody(editing)))} onCancel={() => setEditing(null)} />
        {error && <Notice>{error}</Notice>}
      </li>
    );
  }
  const stale = p.updated_at && Date.now() - new Date(p.updated_at).getTime() > 14 * 86400000;
  return (
    <li className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-3 text-sm first:border-t-0">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-ink">{p.item}{p.unit && <span className="font-normal text-muted"> · {p.unit}</span>}</p>
        <p className="text-xs text-muted">
          Checked {ago(p.updated_at)} by {p.updated_by_role === "hub" ? "the hub" : "Qyka staff"}
          {p.recent_paid && <> · last bought on Qyka for {naira(p.recent_paid.price)} (“{p.recent_paid.description}”)</>}
        </p>
        {error && <p className="text-xs text-red-600">{error}</p>}
      </div>
      {stale && <Pill tone="warning">Over 2 weeks old</Pill>}
      <span className="font-bold text-ink">{naira(p.price_low)}{p.price_high && ` – ${naira(p.price_high)}`}</span>
      <Button variant="neutral" className="text-sm" disabled={busy} onClick={() => setEditing(toDraft(p))}>Change</Button>
      <Button variant="neutral" className="text-sm" disabled={busy} onClick={() => {
        if (window.confirm(`Take ${p.item} off the price guide?`)) void run(() => api.removePrice(p.id));
      }}>Remove</Button>
    </li>
  );
}

/**
 * The market price guide: what everyday items usually cost at each market. Customers see it in the app and on the
 * website before they order, to plan their list and budget. Qyka staff keep it here; each market's hub can keep its own
 * from the Qyka Hub app. What agents actually paid shows beside each line, to check the guide against.
 */
export default function AdminPrices() {
  const [markets, setMarkets] = useState<any[]>([]);
  const [marketId, setMarketId] = useState("");
  const [guide, setGuide] = useState<any | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  useEffect(() => {
    api.getMarkets().then((m: any[]) => {
      setMarkets(m);
      setMarketId((cur) => cur || m[0]?.id || "");
    }).catch((e) => setError(errMsg(e)));
  }, []);

  async function refresh(id = marketId) {
    if (!id) return;
    try { setGuide(await api.getPriceGuide(id)); setError(""); } catch (e) { setError(errMsg(e)); }
  }
  useEffect(() => { setGuide(null); void refresh(marketId); }, [marketId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function add() {
    setBusy(true); setError(""); setSaved("");
    try {
      await api.addPrice(marketId, toBody(draft));
      setSaved(`${draft.item.trim()} added.`);
      setDraft({ ...EMPTY, category: draft.category });
      await refresh();
    } catch (e) { setError(errMsg(e)); } finally { setBusy(false); }
  }

  const items: any[] = guide?.items ?? [];
  const stale = items.filter((p) => p.updated_at && Date.now() - new Date(p.updated_at).getTime() > 14 * 86400000).length;
  const groups = CATEGORIES.map(([k]) => ({ k, lines: items.filter((p) => p.category === k) })).filter((g) => g.lines.length);

  return (
    <div className="space-y-4">
      <AdminPageHeader
        section="Operations"
        title="Market prices"
        description="What everyday items usually cost at each market. Customers see this before they order, to plan their list and budget. Each market's hub can keep its own from the Qyka Hub app."
      >
        <div className="grid grid-cols-2 gap-3 sm:max-w-xs">
          <StatTile label="Items" value={guide ? items.length : "…"} />
          <StatTile label="Over 2 weeks old" value={guide ? stale : "…"} />
        </div>
      </AdminPageHeader>
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-sm font-semibold text-ink" htmlFor="market">Market</label>
        <select id="market" className={field} value={marketId} onChange={(e) => setMarketId(e.target.value)}>
          {markets.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>
      {error && <Notice>{error}</Notice>}
      {saved && <Notice tone="success">{saved}</Notice>}
      <Panel title="Add an item" description="A range is best (“₦3,000 – ₦4,000”); leave “To” empty for one usual price.">
        <PriceForm draft={draft} setDraft={setDraft} onSave={add} busy={busy || !marketId} saveLabel="Add" />
      </Panel>
      {guide === null ? (
        <div className="space-y-2">{[0, 1].map((i) => <CardSkeleton key={i} />)}</div>
      ) : groups.length === 0 ? (
        <Panel title="No prices yet"><p className="text-sm text-muted">Add the everyday items people buy here first: tomatoes, pepper, onions, rice, garri, beans, oil.</p></Panel>
      ) : groups.map((g) => (
        <Panel key={g.k} title={`${labelOf(g.k)} (${g.lines.length})`} flush>
          <ul>{g.lines.map((p) => <Row key={p.id} p={p} onChanged={() => void refresh()} />)}</ul>
        </Panel>
      ))}
    </div>
  );
}

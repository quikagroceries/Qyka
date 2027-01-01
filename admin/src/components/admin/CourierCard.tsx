'use client';

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Input from "@/components/ui/Input";

const naira = (v: any) => `₦${Number(v).toLocaleString()}`;

// The outside courier taking an order from the hub to the customer. Book them first (by phone or WhatsApp), then
// record them here: that sends the order out and tells the hub and the customer who is coming.
export default function CourierCard({ order, onDone }: { order: any; onDone: () => void }) {
  const ready = order.status === "ready_for_pickup" && !order.rider_id;
  const out = order.status === "out_for_delivery" && !!order.courier_name;
  const [saved, setSaved] = useState<any>(null); // with the cost, which the order itself doesn't carry
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [cost, setCost] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const wanted = ready || !!order.courier_name;
  useEffect(() => {
    if (!wanted) return;
    api.getOrderCourier(order.id).then(setSaved).catch((e) => setError(errMsg(e)));
  }, [order.id, order.status, wanted]);

  if (!wanted) return null;

  function edit() {
    setName(saved?.courier_name || ""); setPhone(saved?.courier_phone || "");
    setCost(saved?.courier_cost ? String(Number(saved.courier_cost)) : "");
    setError(""); setEditing(true);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      setSaved(await api.sendWithCourier(order.id, { name: name.trim(), phone: phone.trim(), cost: cost.replace(/[₦,\s]/g, "") }));
      setEditing(false);
      onDone();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  }

  const price = Number(cost.replace(/[₦,\s]/g, ""));
  const priceOk = cost.trim() !== "" && Number.isFinite(price) && price >= 0;
  const over = saved && priceOk ? price - Number(saved.delivery_fee) : 0;
  const form = ready || editing;

  return (
    <Card className={ready ? "border-2 border-amber-400" : ""}>
      <p className="mb-2 font-bold text-ink">{ready ? "Send with a courier" : "Courier"}</p>

      {form ? (
        <form onSubmit={submit} className="space-y-3">
          <p className="text-sm text-muted">
            {ready
              ? "Book the courier first. When you send it, the hub and the customer get their name and number, and the order shows as on its way."
              : "If the name or number changes, the hub and the customer are told again."}
          </p>
          {ready && saved?.job && <Job job={saved.job} orderId={order.id} />}
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink/70">Courier&apos;s name</span>
            <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} placeholder="Person or company" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink/70">Phone number</span>
            <Input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={30} placeholder="0803 123 4567" />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-semibold text-ink/70">What they charge (₦)</span>
            <Input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
            {saved && (
              <span className={`mt-1 block text-xs ${over > 0 ? "font-semibold text-amber-700" : "text-muted"}`}>
                The customer paid {naira(saved.delivery_fee)} for delivery.{over > 0 ? ` Qyka covers the other ${naira(over)}.` : ""}
              </span>
            )}
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2">
            {editing && !ready && <Button type="button" variant="neutral" className="flex-1 text-sm" onClick={() => setEditing(false)} disabled={busy}>Back</Button>}
            <Button type="submit" className="flex-1 text-sm" busy={busy} disabled={name.trim().length < 2 || phone.trim().length < 7 || !priceOk}>
              {ready ? "Send with this courier" : "Save"}
            </Button>
          </div>
        </form>
      ) : (
        <div className="space-y-1 text-sm text-ink/80">
          <div className="flex justify-between gap-3"><span>Name</span><span className="text-right font-semibold">{order.courier_name}</span></div>
          <div className="flex justify-between gap-3">
            <span>Phone</span>
            <a href={`tel:${order.courier_phone}`} className="font-semibold text-brand-orange-dark hover:underline">{order.courier_phone}</a>
          </div>
          {saved?.courier_cost && <div className="flex justify-between gap-3"><span>Charges</span><span className="font-semibold">{naira(saved.courier_cost)}</span></div>}
          {order.dispatched_at && <div className="flex justify-between gap-3"><span>Sent</span><span className="font-semibold">{new Date(order.dispatched_at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span></div>}
          {error && <p className="text-red-600">{error}</p>}
          {out && <Button variant="neutral" onClick={edit} fullWidth className="mt-3 text-sm" disabled={!saved}>Change courier details</Button>}
        </div>
      )}
    </Card>
  );
}

// Everything the courier needs, and the same thing as one message to paste into WhatsApp.
function Job({ job, orderId }: { job: any; orderId: string }) {
  const [copied, setCopied] = useState("");
  const rows = [
    ["Collect from", job.pickup],
    ["Deliver to", [job.address, job.landmark].filter(Boolean).join(". ")],
    ["Hand to", [job.receiver_name, job.receiver_phone].filter(Boolean).join(", ")],
    ["Map", job.latitude != null && job.longitude != null ? `https://maps.google.com/?q=${job.latitude},${job.longitude}` : ""],
  ].filter(([, v]) => v);

  async function copy() {
    const text = [`Qyka order #${orderId.slice(0, 8)}`, ...rows.map(([k, v]) => `${k}: ${v}`)].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied("Copied");
    } catch {
      setCopied("Couldn't copy");
    }
    setTimeout(() => setCopied(""), 2000);
  }

  return (
    <div className="rounded-xl bg-sunken p-3 text-sm">
      {rows.map(([k, v]) => (
        <p key={k} className="mb-1 break-words text-ink">
          <span className="block text-xs text-muted">{k}</span>
          {k === "Map" ? <a href={v} target="_blank" rel="noreferrer" className="font-semibold text-brand-orange-dark hover:underline">Open the pin</a> : v}
        </p>
      ))}
      <Button type="button" variant="neutral" fullWidth className="mt-2 !bg-surface text-sm" onClick={copy}>{copied || "Copy for the courier"}</Button>
    </div>
  );
}

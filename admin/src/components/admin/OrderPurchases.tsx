'use client';

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { Notice, Panel, Pill } from "@/components/admin/kit";
import { dateTime } from "@/components/admin/applicationMeta";
import { naira } from "@/lib/orderMath";

// Where each receipt photo was taken, as the server checked it (backend jit/photos.py).
const CHECK: Record<string, { label: string; tone: "success" | "danger" | "warning" | "neutral"; why?: string }> = {
  inside: { label: "Taken in the market", tone: "success" },
  outside: { label: "Taken outside the market", tone: "danger", why: "The photo was taken away from the market." },
  faked: { label: "Faked location", tone: "danger", why: "A location-changing app was on when the photo was taken." },
  no_location: { label: "No location", tone: "warning", why: "The phone gave no location (switched off, or an older app)." },
  vague: { label: "Location too rough", tone: "neutral" },
};

const PAY: Record<string, string> = { pending: "Payment pending", failed: "Payment failed" };

/**
 * Every payment to a stall on this order, with its receipt photo and where that photo was taken. Flagged ones
 * (outside the market, faked, no location) were also sent to admins when they happened; none held up the payment.
 */
export default function OrderPurchases({ orderId }: { orderId: string }) {
  const [rows, setRows] = useState<any[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.getAdminPurchases(orderId).then(setRows).catch((e) => setError(errMsg(e)));
  }, [orderId]);

  if (error) return <Notice>{error}</Notice>;
  if (!rows || rows.length === 0) return null;
  const flagged = rows.filter((r) => r.flagged).length;

  return (
    <Panel
      title={`Purchases (${rows.length})`}
      description={flagged ? `${flagged} receipt photo${flagged === 1 ? "" : "s"} flagged: check ${flagged === 1 ? "it" : "them"} below.` : "Each payment to a stall, with its receipt photo and where it was taken."}
      flush
    >
      <ul>
        {rows.map((r) => {
          const c = r.photo_check ? CHECK[r.photo_check] : null;
          return (
            <li key={r.id} className={"flex items-start gap-4 border-t border-line px-5 py-4 first:border-t-0 " + (r.flagged ? "bg-red-50/50" : "")}>
              {r.photo_ref ? (
                <a href={r.photo_ref} target="_blank" rel="noreferrer" className="shrink-0" title="Open the receipt photo">
                  {/* eslint-disable-next-line @next/next/no-img-element -- an uploaded receipt on our own storage */}
                  <img src={r.photo_ref} alt={`Receipt for ${r.stall || "a stall"}`} className="h-16 w-16 rounded-lg object-cover ring-1 ring-line" />
                </a>
              ) : (
                <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-center text-[11px] leading-tight text-muted">No photo yet</div>
              )}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 truncate font-semibold text-ink">{r.stall || "A stall"}</p>
                  <p className="shrink-0 font-bold tabular-nums text-ink">{naira(r.amount)}</p>
                </div>
                <p className="text-xs text-muted">
                  {r.account_name || "Account"}{r.account_last4 ? ` ····${r.account_last4}` : ""}{r.created_at ? ` · ${dateTime(r.created_at)}` : ""}
                </p>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  {r.status !== "success" && <Pill tone={r.status === "failed" ? "danger" : "warning"}>{PAY[r.status] ?? r.status}</Pill>}
                  {c && <Pill tone={c.tone}>{c.label}</Pill>}
                  {r.photo_latitude != null && (
                    <a className="text-xs font-semibold text-brand-orange-dark hover:underline" target="_blank" rel="noreferrer"
                      href={`https://www.google.com/maps?q=${r.photo_latitude},${r.photo_longitude}`}>
                      See where{r.photo_accuracy_m != null ? ` (±${Math.round(r.photo_accuracy_m)} m)` : ""}
                    </a>
                  )}
                </div>
                {c?.why && <p className="text-xs text-muted">{c.why}</p>}
              </div>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

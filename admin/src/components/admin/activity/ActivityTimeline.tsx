'use client';

import Link from "next/link";
import { useCallback, useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { usePolling } from "@/lib/usePolling";
import { Panel } from "@/components/admin/kit";

const ROLE: Record<string, string> = { customer: "Customer", agent: "Agent", rider: "Rider", shopkeeper: "Hub", admin: "Admin" };

// One small mark per kind of thing, so a long timeline can be scanned by eye.
const DOT: Record<string, string> = {
  order: "bg-brand-orange", job: "bg-sky-500", chat: "bg-violet-500", call: "bg-violet-400", auth: "bg-slate-400",
  agent: "bg-amber-500", hub: "bg-emerald-600", payout: "bg-brand-green", rider: "bg-sky-700", application: "bg-pink-500", user: "bg-red-500",
};

const when = (iso: string) => {
  const d = new Date(iso);
  const today = new Date().toDateString() === d.toDateString();
  return today
    ? d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};

/**
 * The activity log as a timeline: everything, or one person's / order's / hub's story. Refreshes itself every 20 seconds,
 * newest at the top. Chat entries say a message or photo was sent; the words are in the chat panel (owners only).
 */
export default function ActivityTimeline({
  person, orderId, hubId, kind, title = "Activity", description, showOrderLinks = true, limit = 30,
}: {
  person?: string; orderId?: string; hubId?: string; kind?: string; title?: string; description?: string; showOrderLinks?: boolean; limit?: number;
}) {
  const [events, setEvents] = useState<any[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await api.getActivity({ person, order_id: orderId, hub_id: hubId, kind, limit });
      setEvents(r.events);
      setNext(r.next_before);
      setError("");
    } catch (e) {
      setError(errMsg(e));
    }
  }, [person, orderId, hubId, kind, limit]);
  usePolling(load, 20000, [load]);

  async function more() {
    if (!next) return;
    setLoadingMore(true);
    try {
      const r = await api.getActivity({ person, order_id: orderId, hub_id: hubId, kind, limit, before: next });
      setEvents((cur) => [...(cur || []), ...r.events]);
      setNext(r.next_before);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoadingMore(false);
    }
  }

  return (
    <Panel title={title} description={description ?? "Everything that happened, newest first. Updates by itself."} flush>
      {error && <p className="px-5 py-3 text-sm text-red-600">{error}</p>}
      {events === null ? (
        <p className="px-5 py-4 text-sm text-muted">Loading…</p>
      ) : events.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">Nothing recorded yet.</p>
      ) : (
        <ol className="divide-y divide-line">
          {events.map((e) => (
            <li key={e.id} className="flex gap-3 px-5 py-3">
              <span className={"mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full " + (DOT[e.kind.split(".")[0]] || "bg-faint")} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-sm text-ink">
                  <span className="font-semibold">{e.summary}</span>
                  {showOrderLinks && e.order_id && !orderId ? (
                    <> · <Link href={`/admin/orders/${e.order_id}`} className="font-mono text-xs text-brand-orange-dark hover:underline">#{e.order_id.slice(0, 8).toUpperCase()}</Link></>
                  ) : null}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {e.actor_id ? (
                    <Link href={`/admin/users/${e.actor_id}`} className="hover:underline">{e.actor_name}</Link>
                  ) : (
                    "Qyka"
                  )}
                  {e.actor_role ? ` · ${ROLE[e.actor_role] || e.actor_role}` : ""}
                  {e.latitude != null && e.longitude != null ? (
                    <> · <a href={`https://www.google.com/maps?q=${e.latitude},${e.longitude}`} target="_blank" rel="noopener noreferrer" className="hover:underline">where</a></>
                  ) : null}
                </p>
              </div>
              <time className="shrink-0 text-xs tabular-nums text-faint" dateTime={e.at}>{when(e.at)}</time>
            </li>
          ))}
        </ol>
      )}
      {next && (
        <div className="border-t border-line px-5 py-3">
          <button type="button" onClick={more} disabled={loadingMore} className="text-sm font-semibold text-brand-orange-dark hover:underline disabled:opacity-60">
            {loadingMore ? "Loading…" : "Show older"}
          </button>
        </div>
      )}
    </Panel>
  );
}

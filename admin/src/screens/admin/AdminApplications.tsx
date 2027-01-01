'use client';

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { usePolling } from "@/lib/usePolling";
import { usePageSearch } from "@/components/layout/PageSearchContext";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { Notice, Panel, Pill, Table, Tabs } from "@/components/admin/kit";
import { APPLICATION_KIND, APPLICATION_STATUS, shortDate } from "@/components/admin/applicationMeta";
import { CardSkeleton } from "@/components/ui/Skeleton";

type Status = "pending" | "changes_requested" | "approved" | "rejected";
type Kind = "all" | "agent" | "rider" | "shopkeeper";

const STATUSES: { key: Status; label: string }[] = [
  { key: "pending", label: "Awaiting review" },
  { key: "changes_requested", label: "Sent back" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

/**
 * Every application to become an agent or a rider, or to run a hub, in one queue. Pick a row to open the applicant's own page: their
 * details, documents and a decision panel. Nothing here opens in a pop-up.
 */
export default function AdminApplications() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("pending");
  const [kind, setKind] = useState<Kind>("all");
  const [rows, setRows] = useState<Record<Status, any[]> | null>(null);
  const [markets, setMarkets] = useState<any[]>([]);
  const [error, setError] = useState("");
  const search = usePageSearch("Search applicants…");

  async function refresh() {
    try {
      const [lists, marketList] = await Promise.all([
        Promise.all(STATUSES.map((s) => api.getAgentApplications(s.key))),
        api.getAllMarkets(),
      ]);
      setRows({ pending: lists[0], changes_requested: lists[1], approved: lists[2], rejected: lists[3] });
      setMarkets(marketList);
      setError("");
    } catch (e) {
      setError("Could not load applications. (" + errMsg(e) + ")");
    }
  }
  usePolling(refresh, 30000);

  const marketName = (id?: string | null) => markets.find((m) => m.id === id)?.name || "";
  const ofKind = (list: any[]) => list.filter((a) => kind === "all" || a.kind === kind);

  const shown = useMemo(() => {
    if (!rows) return null;
    return ofKind(rows[status]).filter(
      (a) => !search || [a.full_name, a.phone, a.area, marketName(a.market_id)].some((v) => String(v || "").toLowerCase().includes(search)),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps -- marketName reads `markets`
  }, [rows, status, kind, search, markets]);

  const count = (s: Status) => (rows ? ofKind(rows[s]).length : null);

  return (
    <div>
      <AdminPageHeader
        section="Operations"
        title="Applications"
        description="People applying to work as agents, or to run a hub from their stall. Open an application to see everything they sent, then decide."
      />

      {error && <div className="mb-4"><Notice>{error}</Notice></div>}

      <Panel flush>
        <div className="flex flex-wrap items-center justify-between gap-3 px-2 pr-5">
          <Tabs<Status> options={STATUSES.map((s) => ({ ...s, count: count(s.key) }))} value={status} onChange={setStatus} />
          <div className="flex items-center gap-1 py-2" role="group" aria-label="Application type">
            {(["all", "agent", /* RIDERS OFF: "rider", */ "shopkeeper"] as Kind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setKind(k)}
                aria-pressed={kind === k}
                className={
                  "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors " +
                  (kind === k ? "bg-sunken text-ink ring-1 ring-inset ring-line-strong" : "text-muted hover:bg-sunken-2 hover:text-ink")
                }
              >
                {k === "all" ? "All" : k === "agent" ? "Agents" : k === "rider" ? "Riders" : "Hubs"}
              </button>
            ))}
          </div>
        </div>

        {shown === null ? (
          <div className="space-y-2 p-5">{[0, 1, 2].map((i) => <CardSkeleton key={i} />)}</div>
        ) : shown.length === 0 ? (
          <div className="px-5 py-16 text-center">
            <p className="text-sm font-semibold text-ink">{search ? "No applicants match that search" : status === "pending" ? "Nothing waiting for review" : "Nothing here"}</p>
            <p className="mt-1 text-sm text-muted">
              {search ? "Try a different name or number." : status === "pending" ? "New applications appear here as soon as they are sent in." : "Applications with this status will be listed here."}
            </p>
          </div>
        ) : (
          <Table head={["Applicant", "Type", "Coverage", "Submitted", "Status", ""]}>
            {shown.map((a) => {
              const st = APPLICATION_STATUS[a.status];
              const place = [a.area, marketName(a.market_id)].filter(Boolean).join(" · ");
              return (
                <tr key={a.id} onClick={() => router.push(`/admin/applications/${a.id}`)} className="cursor-pointer transition-colors hover:bg-surface-2">
                  <td className="px-5 py-3.5">
                    <Link href={`/admin/applications/${a.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-ink hover:underline">
                      {a.full_name || a.phone || "Applicant"}
                    </Link>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted">
                      {a.phone && <span>{a.phone}</span>}
                      {!a.user_id && <Pill>From website</Pill>}
                      {a.has_form && <Pill tone="neutral">Full registration</Pill>}
                    </div>
                  </td>
                  <td className="px-5 py-3.5 text-ink">
                    {APPLICATION_KIND[a.kind] || a.kind}
                    {a.vehicle && <span className="block text-xs capitalize text-muted">{a.vehicle}</span>}
                  </td>
                  <td className="px-5 py-3.5 text-muted">{place || "—"}</td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-muted">{shortDate(a.submitted_at || a.created_at)}</td>
                  <td className="px-5 py-3.5">{st && <Pill tone={st.tone}>{st.label}</Pill>}</td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-right text-sm font-semibold text-brand-orange-dark">
                    {a.status === "pending" ? "Review" : "View"} <span aria-hidden>→</span>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>
    </div>
  );
}

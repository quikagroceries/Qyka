'use client';

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { usePolling } from "@/lib/usePolling";
import { usePageSearch } from "@/components/layout/PageSearchContext";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { Notice, Panel, Pill, Table, Tabs } from "@/components/admin/kit";
import { shortDate } from "@/components/admin/applicationMeta";
import { CardSkeleton } from "@/components/ui/Skeleton";

type Status = "pending" | "approved" | "declined";
const TABS: { key: Status; label: string }[] = [
  { key: "pending", label: "Awaiting decision" },
  { key: "approved", label: "Approved" },
  { key: "declined", label: "Declined" },
];
export const CHANGE_STATUS: Record<string, { label: string; tone: "warning" | "success" | "danger" | "neutral" }> = {
  pending: { label: "Awaiting decision", tone: "warning" },
  approved: { label: "Approved", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  cancelled: { label: "Withdrawn", tone: "neutral" },
};

/** Agents asking to move to another market. Open one to see their record and how both markets are covered, then decide. */
export default function AdminMarketChanges() {
  const router = useRouter();
  const [status, setStatus] = useState<Status>("pending");
  const [rows, setRows] = useState<Record<Status, any[]> | null>(null);
  const [error, setError] = useState("");
  const search = usePageSearch("Search agents…");

  async function refresh() {
    try {
      const [p, a, d] = await Promise.all(TABS.map((t) => api.getMarketChanges(t.key)));
      setRows({ pending: p, approved: a, declined: d });
      setError("");
    } catch (e) {
      setError("Could not load requests. (" + errMsg(e) + ")");
    }
  }
  usePolling(refresh, 30000);

  const shown = rows?.[status].filter((r) => !search || [r.agent_name, r.agent_phone, r.from_market?.name, r.to_market?.name].some((v) => String(v || "").toLowerCase().includes(search))) ?? null;

  return (
    <div>
      <AdminPageHeader section="Operations" title="Market changes" description="Agents asking to be moved to a different market. Approving makes the move; declining needs a reason the agent will see." />
      {error && <div className="mb-4"><Notice>{error}</Notice></div>}
      <Panel flush>
        <Tabs<Status> options={TABS.map((t) => ({ ...t, count: rows ? rows[t.key].length : null }))} value={status} onChange={setStatus} />
        {shown === null ? (
          <div className="space-y-2 p-5">{[0, 1].map((i) => <CardSkeleton key={i} />)}</div>
        ) : shown.length === 0 ? (
          <p className="px-5 py-16 text-center text-sm text-muted">{search ? "No request matches that search." : status === "pending" ? "No requests waiting." : "Nothing here yet."}</p>
        ) : (
          <Table head={["Agent", "Move", "Reason", "Requested", "Status", ""]}>
            {shown.map((r) => {
              const st = CHANGE_STATUS[r.status];
              return (
                <tr key={r.id} onClick={() => router.push(`/admin/market-changes/${r.id}`)} className="cursor-pointer transition-colors hover:bg-surface-2">
                  <td className="px-5 py-3.5">
                    <Link href={`/admin/market-changes/${r.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-ink hover:underline">{r.agent_name || r.agent_phone}</Link>
                    {r.agent_name && <span className="block text-xs text-muted">{r.agent_phone}</span>}
                  </td>
                  <td className="px-5 py-3.5 text-ink">{r.from_market?.name || "—"} <span className="text-faint">→</span> {r.to_market?.name || "—"}</td>
                  <td className="max-w-[260px] truncate px-5 py-3.5 text-muted">{r.reason}</td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-muted">{shortDate(r.created_at)}</td>
                  <td className="px-5 py-3.5">{st && <Pill tone={st.tone}>{st.label}</Pill>}</td>
                  <td className="whitespace-nowrap px-5 py-3.5 text-right text-sm font-semibold text-brand-orange-dark">{r.status === "pending" ? "Review" : "View"} <span aria-hidden>→</span></td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>
    </div>
  );
}

'use client';

import { useState } from "react";
import { useRouter } from "next/navigation";
import StatTile from "@/components/ui/StatTile";
import { usePageSearch } from "@/components/layout/PageSearchContext";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import ApplicationsBanner from "@/components/admin/ApplicationsBanner";
import { Notice, Panel, Pill, Table } from "@/components/admin/kit";
import { api } from "@/lib/api";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { usePolling } from "@/lib/usePolling";

// The roster changes slowly; paused while the tab is hidden (usePolling).
const POLL_MS = 20000;

function AdminAgents() {
  const router = useRouter();
  const [agents, setAgents] = useState<any>(null);
  const [markets, setMarkets] = useState<any[]>([]);
  const [error, setError] = useState("");
  const search = usePageSearch("Search agents…");

  async function refresh() {
    try {
      const [agentList, marketList] = await Promise.all([api.listAgents(), api.getAllMarkets()]);
      setAgents(agentList);
      setMarkets(marketList);
      setError("");
    } catch (e) {
      setError("Could not load agents. (" + (e as Error).message + ")");
    }
  }
  usePolling(refresh, POLL_MS);

  const marketName = (id: string) => markets.find((m) => m.id === id)?.name || (id ? id.slice(0, 8) + "…" : "—");
  const visible = (agents || []).filter(
    (a: any) => !search || [a.full_name, a.phone, marketName(a.assigned_market_id)].some((v) => String(v || "").toLowerCase().includes(search)),
  );

  return (
    <div>
      <AdminPageHeader section="People" title="Agents" description="Everyone approved to shop for customers, and who is covering each market.">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile label="Agents" value={agents?.length ?? "—"} />
          <StatTile label="Not verified" value={agents ? agents.filter((a: any) => !a.verified).length : "—"} />
          <StatTile label="Available now" value={agents ? agents.filter((a: any) => a.on_duty && a.is_available).length : "—"} tone="green" />
          <StatTile label="Completed runs" value={agents ? agents.reduce((n: number, a: any) => n + (a.completed_orders || 0), 0) : "—"} />
        </div>
      </AdminPageHeader>

      <ApplicationsBanner kind="agent" />
      {error && <div className="mb-4"><Notice>{error}</Notice></div>}

      <Panel title="All agents" description="Open an agent to verify their ID, change their duty, pause or suspend them." flush>
        {agents === null ? (
          <div className="space-y-2 p-5">{[0, 1].map((i) => <CardSkeleton key={i} />)}</div>
        ) : visible.length === 0 ? (
          <p className="px-5 py-14 text-center text-sm text-muted">{agents.length === 0 ? "No agents yet. Approved applicants appear here." : "No agent matches that search."}</p>
        ) : (
          <Table head={["Agent", "Market", "ID check", "Availability", "Completed", "Earned"]}>
            {visible.map((a: any) => (
              <tr key={a.id} onClick={() => router.push(`/admin/agents/${a.user_id}`)} className="cursor-pointer transition-colors hover:bg-surface-2">
                <td className="px-5 py-3.5">
                  <span className="font-semibold text-ink">{a.full_name || a.phone}</span>
                  {a.account_status === "suspended" && <span className="ml-2"><Pill tone="danger">Suspended</Pill></span>}
                  {a.full_name && a.phone && <span className="block text-xs text-muted">{a.phone}</span>}
                </td>
                <td className="px-5 py-3.5 text-muted">{marketName(a.assigned_market_id)}</td>
                <td className="px-5 py-3.5"><Pill tone={a.verified ? "success" : "warning"}>{a.verified ? "Verified" : "Not verified"}</Pill></td>
                <td className="px-5 py-3.5">
                  <Pill tone={a.on_duty && a.is_available ? "success" : a.on_duty ? "warning" : "neutral"}>
                    {!a.on_duty ? "Off duty" : a.is_available ? "Available" : "Busy"}
                  </Pill>
                </td>
                <td className="px-5 py-3.5 tabular-nums text-ink">{a.completed_orders}</td>
                <td className="px-5 py-3.5 font-semibold tabular-nums text-ink">₦{a.earnings_total}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}

export default AdminAgents;

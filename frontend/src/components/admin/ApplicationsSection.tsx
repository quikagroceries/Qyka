'use client';

import { useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { usePolling } from "@/lib/usePolling";
import ApplicationCard from "@/components/admin/ApplicationCard";
import ApplicationReview from "@/components/admin/ApplicationReview";
import EmptyState from "@/components/ui/EmptyState";
import FilterPills from "@/components/ui/FilterPills";
import SectionHeader from "@/components/ui/SectionHeader";
import { CardSkeleton } from "@/components/ui/Skeleton";

const FILTERS = [
  { key: "pending", label: "Waiting for review" },
  { key: "changes_requested", label: "Sent back" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
];

const EMPTY: Record<string, [string, string]> = {
  pending: ["Nothing waiting", "New applications will show up here."],
  changes_requested: ["Nothing sent back", "Applications you ask to be changed wait here until the applicant fixes and resends them."],
  approved: ["No approvals yet", "Approved applications will be listed here."],
  rejected: ["No rejections", "Rejected applications will be listed here."],
};

// Agent or rider applications: the list (filterable by where each one stands), and the review panel to look at everything
// an applicant sent before deciding. Shared by the Agents and Riders screens so both behave the same.
export default function ApplicationsSection({
  kind,
  markets,
  title,
  subtitle,
  icon,
  canVerify = false,
  onPendingCount,
  onChanged,
}: {
  kind: "agent" | "rider";
  markets: any[];
  title: string;
  subtitle: string;
  icon: string;
  canVerify?: boolean;
  onPendingCount?: (n: number) => void;
  onChanged: () => void;
}) {
  const [filter, setFilter] = useState("pending");
  const [apps, setApps] = useState<any>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function refresh() {
    try {
      // The pending count always feeds the page's tile, whichever list is showing.
      const [pending, shown] = await Promise.all([
        api.getAgentApplications("pending", kind),
        filter === "pending" ? null : api.getAgentApplications(filter, kind),
      ]);
      onPendingCount?.(pending.length);
      setApps(shown ?? pending);
      setError("");
    } catch (e) {
      setError("Could not load applications. (" + errMsg(e) + ")");
    }
  }
  usePolling(refresh, 20000, [filter]);

  // Quick decisions are only for the older one-step applications (no documents to look at); a full registration is reviewed first.
  async function handleDecide(applicationId: string, decision: string) {
    setError(""); setBusyId(applicationId);
    try {
      if (decision === "approve") await api.approveAgentApplication(applicationId);
      else if (decision === "approve_verify") {
        const approved: any = await api.approveAgentApplication(applicationId);
        await api.verifyAgent(approved.user_id, "Verified when approved");
      } else await api.rejectAgentApplication(applicationId);
      await refresh();
      onChanged();
    } catch (e) {
      setError("Could not " + decision.replace("_", " & ") + ": " + errMsg(e));
    } finally {
      setBusyId(null);
    }
  }

  const marketName = (id?: string | null) => markets.find((m) => m.id === id)?.name || (id ? id.slice(0, 8) + "…" : "");

  return (
    <div className="mb-8">
      <SectionHeader icon={icon} title={title} subtitle={subtitle} className="mb-3" />
      <FilterPills options={FILTERS} value={filter} onChange={(k: string) => { setApps(null); setFilter(k); }} className="mb-3" />
      {error && <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
      {apps === null ? (
        <div className="space-y-2">{[0, 1].map((i) => <CardSkeleton key={i} />)}</div>
      ) : apps.length === 0 ? (
        <EmptyState icon={icon} title={EMPTY[filter][0]} subtitle={EMPTY[filter][1]} />
      ) : (
        <div className="space-y-2">
          {apps.map((a: any) => (
            <ApplicationCard
              key={a.id}
              app={a}
              place={[a.area, marketName(a.market_id)].filter(Boolean).join(" · ")}
              busy={busyId === a.id}
              onDecide={handleDecide}
              onReview={() => setOpenId(a.id)}
              canVerify={canVerify}
            />
          ))}
        </div>
      )}
      {openId && <ApplicationReview applicationId={openId} markets={markets} onClose={() => setOpenId(null)} onChanged={() => { void refresh(); onChanged(); }} />}
    </div>
  );
}

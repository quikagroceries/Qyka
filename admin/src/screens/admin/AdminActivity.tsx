'use client';

import { useRouter, useSearchParams } from "next/navigation";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import ActivityTimeline from "@/components/admin/activity/ActivityTimeline";

const KINDS: [string, string][] = [
  ["", "Everything"],
  ["order.", "Orders"],
  // RIDERS OFF: ["job.", "Rider jobs"],
  ["chat.", "Chats"],
  ["call.", "Calls"],
  ["agent.", "Agent duty"],
  ["hub.", "Hubs"],
  ["auth.", "Sign-ins"],
  ["payout.", "Withdrawals"],
  ["application.", "Registrations"],
];

/**
 * Everything happening across Qyka as it happens: orders moving, riders claiming and giving back jobs, agents going on
 * and off duty, chats and calls, hubs, sign-ins and withdrawals. ?hub= or ?person= narrows it to one hub or one person.
 */
export default function AdminActivity() {
  const router = useRouter();
  const params = useSearchParams();
  const kind = params.get("kind") || "";
  const hub = params.get("hub") || undefined;
  const person = params.get("person") || undefined;

  const go = (next: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    Object.entries({ kind, hub, person, ...next }).forEach(([k, v]) => v && q.set(k, v));
    router.replace(`/admin/activity${q.toString() ? `?${q}` : ""}`);
  };

  return (
    <div>
      <AdminPageHeader
        section="Operations"
        title="Activity"
        description="Everything agents, hubs and customers do, as it happens. Kept for 12 months. Chats and routes are on each order's page (owners only)."
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => go({ kind: k || undefined })}
            className={"rounded-full px-3.5 py-1.5 text-sm font-semibold " + (kind === k ? "bg-sunken text-ink ring-1 ring-inset ring-line-strong" : "text-muted hover:bg-sunken-2 hover:text-ink")}
          >
            {label}
          </button>
        ))}
        {(hub || person) && (
          <button type="button" onClick={() => go({ hub: undefined, person: undefined })} className="ml-auto rounded-full bg-brand-orange/15 px-3.5 py-1.5 text-sm font-semibold text-brand-orange-dark hover:bg-brand-orange/25">
            {hub ? "One hub" : "One person"} · show everyone
          </button>
        )}
      </div>
      <ActivityTimeline key={`${kind}|${hub}|${person}`} kind={kind || undefined} hubId={hub} person={person} limit={50} title="Live feed" />
    </div>
  );
}

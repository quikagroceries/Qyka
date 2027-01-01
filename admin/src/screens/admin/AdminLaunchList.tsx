'use client';

import { useEffect, useState } from "react";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import StatTile from "@/components/ui/StatTile";
import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import EmptyState from "@/components/ui/EmptyState";
import { CardSkeleton } from "@/components/ui/Skeleton";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";

const APP_NAME: Record<string, string> = { qyka: "Qyka", hub: "Qyka Hub" };
const PLATFORM: Record<string, string> = { android: "Android", ios: "iPhone" };
const ROLE: Record<string, string> = { customer: "Shopper", agent: "Agent", rider: "Rider" };

/** The waitlist: everyone who joined on the website (name, contact, city, role), to search, filter and message on launch day. */
export default function AdminLaunchList() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [app, setApp] = useState<"all" | "qyka" | "hub">("all");
  const [copied, setCopied] = useState("");
  const [role, setRole] = useState<"all" | "customer" | "agent" | "rider">("all");
  const [q, setQ] = useState("");

  useEffect(() => {
    api.getLaunchList().then(setData).catch((e) => setError(errMsg(e)));
  }, []);

  const all: any[] = data?.entries || [];
  const needle = q.trim().toLowerCase();
  const rows: any[] = all.filter((e: any) =>
    (app === "all" || e.app === app) &&
    (role === "all" || e.role === role) &&
    (!needle || [e.name, e.contact, e.city].some((v) => (v || "").toLowerCase().includes(needle))),
  );
  const byRole = (r: string) => all.filter((e: any) => e.role === r).length;
  const copy = async (kind: "phone" | "email") => {
    const list = Array.from(new Set(rows.filter((r) => r.kind === kind).map((r) => r.contact))).join("\n");
    await navigator.clipboard?.writeText(list).catch(() => undefined);
    setCopied(kind);
  };

  return (
    <div>
      <AdminPageHeader
        icon="send"
        section="Administration"
        title="Waitlist"
        description="Everyone who joined the waitlist on the website, with their name, city and what they want to do. Owners also get a daily email of new sign-ups. Message them on launch day."
      >
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile label="Qyka" value={data ? data.counts.qyka : "—"} />
          <StatTile label="Qyka Hub" value={data ? data.counts.hub : "—"} />
          <StatTile label="Shoppers" value={data ? byRole("customer") : "—"} />
          <StatTile label="Agents" value={data ? byRole("agent") : "—"} />
          {/* RIDERS OFF: <StatTile label="Riders" value={data ? byRole("rider") : "—"} /> */}
        </div>
      </AdminPageHeader>

      {error && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">Could not load the list. {error}</p>}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {(["all", "qyka", "hub"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={app === k}
            onClick={() => { setApp(k); setCopied(""); }}
            className={"rounded-full px-4 py-1.5 text-sm font-semibold " + (app === k ? "bg-sunken text-ink ring-1 ring-inset ring-line-strong" : "text-muted hover:bg-sunken-2 hover:text-ink")}
          >
            {k === "all" ? "Both apps" : APP_NAME[k]}
          </button>
        ))}
        <span className="mx-1 h-5 w-px bg-line" aria-hidden />
        {(["all", "customer", "agent" /* RIDERS OFF: , "rider" */] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={role === k}
            onClick={() => { setRole(k); setCopied(""); }}
            className={"rounded-full px-4 py-1.5 text-sm font-semibold " + (role === k ? "bg-sunken text-ink ring-1 ring-inset ring-line-strong" : "text-muted hover:bg-sunken-2 hover:text-ink")}
          >
            {k === "all" ? "Everyone" : ROLE[k] + "s"}
          </button>
        ))}
        <input
          type="search"
          value={q}
          onChange={(e) => { setQ(e.target.value); setCopied(""); }}
          placeholder="Search name, contact or city"
          aria-label="Search the waitlist"
          className="h-9 w-full rounded-full border border-line-strong bg-surface px-4 text-sm text-ink placeholder:text-faint focus:border-brand-orange focus:outline-none sm:w-64"
        />
        <span className="flex-1" />
        <Button variant="neutral" className="text-sm" onClick={() => copy("phone")} disabled={!rows.some((r) => r.kind === "phone")}>
          {copied === "phone" ? "Phone numbers copied" : "Copy phone numbers"}
        </Button>
        <Button variant="neutral" className="text-sm" onClick={() => copy("email")} disabled={!rows.some((r) => r.kind === "email")}>
          {copied === "email" ? "Emails copied" : "Copy emails"}
        </Button>
      </div>

      {data === null && !error ? (
        <div className="space-y-2">{[0, 1].map((i) => <CardSkeleton key={i} />)}</div>
      ) : rows.length === 0 ? (
        <EmptyState icon="send" title={all.length ? "No matches" : "Nobody yet"} subtitle={all.length ? "Try another filter or search." : "Sign-ups from the website's waitlist appear here."} />
      ) : (
        <Card className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-faint">
              <tr>
                <th className="px-4 py-3 font-semibold">Name</th>
                <th className="px-4 py-3 font-semibold">Contact</th>
                <th className="px-4 py-3 font-semibold">City</th>
                <th className="px-4 py-3 font-semibold">Wants to</th>
                <th className="px-4 py-3 font-semibold">App</th>
                <th className="px-4 py-3 font-semibold">Phone</th>
                <th className="px-4 py-3 font-semibold">Joined</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.contact + r.app} className="border-t border-line">
                  <td className="px-4 py-3 font-medium text-ink">{r.name || "—"}</td>
                  <td className="px-4 py-3 text-ink">{r.contact}</td>
                  <td className="px-4 py-3 text-muted">{r.city || "—"}</td>
                  <td className="px-4 py-3 text-muted">{ROLE[r.role] || "—"}</td>
                  <td className="px-4 py-3 text-muted">{APP_NAME[r.app] || r.app}</td>
                  <td className="px-4 py-3 text-muted">{PLATFORM[r.platform] || "Didn't say"}</td>
                  <td className="px-4 py-3 text-muted">{r.created_at ? new Date(r.created_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
}

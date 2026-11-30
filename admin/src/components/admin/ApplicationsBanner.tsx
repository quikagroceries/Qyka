'use client';

import { useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { usePolling } from "@/lib/usePolling";

/** A one-line pointer from the People screens to the Applications queue, with how many of this kind are waiting. */
export default function ApplicationsBanner({ kind }: { kind: "agent" | "rider" }) {
  const [waiting, setWaiting] = useState<number | null>(null);
  usePolling(async () => {
    try {
      setWaiting((await api.getAgentApplications("pending", kind)).length);
    } catch {
      /* the queue page reports real errors */
    }
  }, 30000, [kind]);
  const noun = kind === "agent" ? "agent" : "rider";
  return (
    <Link
      href="/admin/applications"
      className="mb-6 flex items-center justify-between gap-4 rounded-xl border border-line bg-surface px-5 py-3.5 transition-colors hover:bg-surface-2"
    >
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">
          {waiting === null ? "Applications" : waiting === 0 ? `No ${noun} applications waiting` : `${waiting} ${noun} application${waiting === 1 ? "" : "s"} waiting for review`}
        </p>
        <p className="text-xs text-muted">Review and decide on the Applications page.</p>
      </div>
      <span className="shrink-0 text-sm font-semibold text-brand-orange-dark">Open applications <span aria-hidden>→</span></span>
    </Link>
  );
}

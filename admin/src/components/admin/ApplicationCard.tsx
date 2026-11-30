'use client';

import Button from "@/components/ui/Button";
import Card from "@/components/ui/Card";
import Icon from "@/components/ui/Icon";

function appliedOn(iso?: string) {
  if (!iso) return null;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

// One agent or rider application - shared by the Agents and Riders admin screens so both read (and respond on a phone)
// exactly the same way. `place` is the market name (agents) or area/market (riders), already resolved by the caller.
//
// An application with a full registration is opened with "Review" (you look at the documents, then decide there). Only the
// older one-step ones - nothing to look at but a name and number - keep the quick buttons.
// `canVerify` (agents only) adds "Approve & verify": for when the ID has already been checked on the call.
const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "Waiting", tone: "bg-amber-50 text-amber-700" },
  changes_requested: { label: "Sent back", tone: "bg-brand-orange/15 text-brand-orange-dark" },
  approved: { label: "Approved", tone: "bg-brand-green/10 text-brand-green" },
  rejected: { label: "Rejected", tone: "bg-red-50 text-red-700" },
};

export default function ApplicationCard({ app, place, busy, onDecide, onReview, canVerify = false }: any) {
  const details = [place, app.vehicle].filter(Boolean).join(" · ");
  const quick = app.status === "pending" && !app.has_form;
  const status = STATUS[app.status];
  return (
    <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-ink">{app.full_name || app.phone || "Applicant"}</span>
          {status && <span className={"rounded-full px-2 py-0.5 text-xs font-bold " + status.tone}>{status.label}</span>}
          {!app.user_id && (
            <span className="rounded-full bg-sunken px-2 py-0.5 text-xs font-bold text-muted">From website</span>
          )}
          {app.has_form && <span className="rounded-full bg-brand-green/10 px-2 py-0.5 text-xs font-bold text-brand-green">Full registration</span>}
        </div>
        {app.phone && (
          <a href={`tel:${app.phone}`} className="mt-0.5 inline-flex items-center gap-1 text-sm font-semibold text-brand-orange-dark hover:underline">
            <Icon name="phone" className="h-3.5 w-3.5" /> {app.phone}
          </a>
        )}
        {details && <div className="text-sm text-muted">{details}</div>}
        {app.note && <div className="mt-1 break-words text-sm text-muted">&quot;{app.note}&quot;</div>}
        {app.review_note && app.status !== "pending" && <div className="mt-1 break-words text-sm text-muted">Note: {app.review_note}</div>}
        {(app.submitted_at || app.created_at) && <div className="mt-1 text-xs text-faint">Applied {appliedOn(app.submitted_at || app.created_at)}</div>}
      </div>
      <div className={"grid shrink-0 gap-2 sm:flex " + (quick ? (canVerify ? "grid-cols-4" : "grid-cols-3") : "grid-cols-1")}>
        {onReview && (
          <Button variant={quick ? "neutral" : "primary"} onClick={onReview} className="text-sm">
            {app.status === "pending" && app.has_form ? "Review" : "View"}
          </Button>
        )}
        {quick && (
          <>
            <Button variant="neutral" onClick={() => onDecide(app.id, "reject")} busy={busy} className="text-sm">
              Reject
            </Button>
            {canVerify && (
              <Button variant="neutral" onClick={() => onDecide(app.id, "approve_verify")} busy={busy} className="text-sm">
                Approve &amp; verify
              </Button>
            )}
            <Button onClick={() => onDecide(app.id, "approve")} busy={busy} className="text-sm">
              Approve
            </Button>
          </>
        )}
      </div>
    </Card>
  );
}

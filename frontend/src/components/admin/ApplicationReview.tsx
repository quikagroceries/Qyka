'use client';

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";

const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "";

const STATUS: Record<string, { label: string; tone: string }> = {
  pending: { label: "Waiting for review", tone: "bg-amber-50 text-amber-700" },
  changes_requested: { label: "Sent back for changes", tone: "bg-brand-orange/15 text-brand-orange-dark" },
  approved: { label: "Approved", tone: "bg-brand-green/10 text-brand-green" },
  rejected: { label: "Rejected", tone: "bg-red-50 text-red-700" },
  withdrawn: { label: "Withdrawn", tone: "bg-sunken text-muted" },
};

const VEHICLE: Record<string, string> = { bicycle: "Bicycle", motorbike: "Motorbike", keke: "Tricycle (keke)", car: "Car" };

const ANGLE: Record<string, string> = {
  front: "Front", back: "Back", left: "Left side", right: "Right side", frontLeft: "Front-left corner", backRight: "Back-right corner",
  plate: "Plate", tyre: "Tyre", dash: "Dashboard", "front-seats": "Front seats", "back-seat": "Back seat", boot: "Boot",
  box: "Delivery box", cabin: "Passenger area", driver: "Driver seat", carrier: "Carrier or bag",
};

function docTitle(label: string): string {
  if (label.startsWith("vehicle_photo:")) return "Vehicle · " + (ANGLE[label.split(":")[1]] || label.split(":")[1]);
  const guarantor = label.match(/^guarantor_(\d)_address_proof$/);
  if (guarantor) return `Guarantor ${guarantor[1]} · proof of address`;
  return (
    { address_proof: "Proof of address", id_document: "ID document", selfie: "Selfie", licence_photo: "Driver's licence", papers_photo: "Vehicle papers" }[label] ||
    label
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-line p-4">
      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-faint">{title}</p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function Row({ label, value, phone }: { label: string; value?: ReactNode; phone?: boolean }) {
  const empty = value === undefined || value === null || value === "";
  return (
    <div className="flex flex-col gap-0.5 text-sm sm:flex-row sm:gap-3">
      <span className="shrink-0 text-muted sm:w-40">{label}</span>
      {empty ? (
        <span className="text-faint">Not given</span>
      ) : phone ? (
        <a href={`tel:${String(value).replace(/\s/g, "")}`} className="font-semibold text-brand-orange-dark hover:underline">{value}</a>
      ) : (
        <span className="break-words font-semibold text-ink">{value}</span>
      )}
    </div>
  );
}

function Doc({ doc }: { doc: any }) {
  return (
    <a href={doc.url} target="_blank" rel="noreferrer" className="group block overflow-hidden rounded-2xl border border-line bg-sunken">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={doc.url} alt={docTitle(doc.label)} className="aspect-[4/3] w-full object-cover transition-opacity group-hover:opacity-90" />
      <span className="block px-2 py-1.5 text-xs font-semibold text-ink">{docTitle(doc.label)}</span>
    </a>
  );
}

const Tick = ({ on }: { on?: boolean }) => (
  <span className={on ? "font-bold text-brand-green" : "font-bold text-red-600"}>{on ? "✓ Agreed" : "Not agreed"}</span>
);

/**
 * Everything one applicant sent, in one place, so the decision is made with the documents in front of you: who they are,
 * their ID and photos, guarantors, (for riders) vehicle and pay details, and what they agreed to. Opening it is recorded in
 * the audit log. Photo links work for ten minutes (they're private), so reopen to refresh them.
 */
export default function ApplicationReview({ applicationId, markets, onClose, onChanged }: { applicationId: string; markets: any[]; onClose: () => void; onChanged: () => void }) {
  const [detail, setDetail] = useState<any>(null);
  const [action, setAction] = useState<null | "changes" | "reject">(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setDetail(await api.getApplication(applicationId));
      setError("");
    } catch (e) {
      setError(errMsg(e));
    }
  }, [applicationId]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<any>) {
    setError(""); setBusy(true);
    try {
      await fn();
      onChanged();
      onClose();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  const app = detail?.application;
  const f = detail?.form;
  const isAgent = app?.kind === "agent";
  const marketName = (id?: string | null) => markets.find((m) => m.id === id)?.name || "";
  const docs: any[] = detail?.documents || [];
  const docOf = (label: string) => docs.find((d) => d.label === label);
  const vehiclePhotos = docs.filter((d) => d.label.startsWith("vehicle_photo:"));
  const mainDocs = docs.filter((d) => !d.label.startsWith("vehicle_photo:"));
  const status = STATUS[app?.status] || { label: app?.status || "", tone: "bg-sunken text-muted" };
  const pending = app?.status === "pending";
  const needsReason = action === "changes" || !!f; // a reason is required to reject a full form
  const noteOk = note.trim().length >= 3;

  return (
    <Modal open onClose={onClose} title={app?.full_name || app?.phone || "Application"} className="!max-w-2xl max-h-[90vh] overflow-y-auto">
      {!app ? (
        <p className="py-8 text-center text-muted">{error || "Loading…"}</p>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded-full bg-sunken px-2.5 py-0.5 text-xs font-bold capitalize text-ink">{app.kind}</span>
            <span className={"rounded-full px-2.5 py-0.5 text-xs font-bold " + status.tone}>{status.label}</span>
            {app.submitted_at && <span className="text-muted">Sent in {when(app.submitted_at)}</span>}
            {app.reviewed_at && !pending && <span className="text-muted">· decided {when(app.reviewed_at)}</span>}
          </div>

          {app.review_note && !pending && (
            <p className="rounded-2xl bg-sunken-2/70 px-4 py-3 text-sm text-ink"><span className="font-bold">Note: </span>{app.review_note}</p>
          )}

          {!f && (
            <Section title="Summary">
              <p className="text-sm text-muted">This was sent before full registrations existed (or from the website), so there is no form or documents to look at: just these details.</p>
              <Row label="Name" value={app.full_name} />
              <Row label="Phone" value={app.phone} phone />
              <Row label={isAgent ? "Market" : "Hub market"} value={marketName(app.market_id)} />
              {!isAgent && <Row label="Area" value={app.area} />}
              {!isAgent && <Row label="Vehicle" value={app.vehicle} />}
              <Row label="Their note" value={app.note} />
            </Section>
          )}

          {f && (
            <>
              <Section title="Who they are">
                <Row label="Full name" value={f.full_name} />
                <Row label="Phone" value={f.phone} phone />
                <Row label="Email" value={f.email} />
                <Row label="Home address" value={f.address} />
                <Row label="NIN" value={f.nin} />
                <Row label={isAgent ? "Market they'll shop" : "Hub they'll collect from"} value={marketName(f.market_id)} />
              </Section>

              {mainDocs.length > 0 && (
                <div>
                  <p className="mb-2 text-xs font-bold uppercase tracking-wide text-faint">Documents</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{mainDocs.map((d) => <Doc key={d.id} doc={d} />)}</div>
                  <p className="mt-1.5 text-xs text-faint">Private photos. These links stop working after ten minutes; reopen this page for fresh ones.</p>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                {(f.guarantors || []).map((g: any, i: number) => (
                  <Section key={i} title={`Guarantor ${i + 1}`}>
                    <Row label="Name" value={g.name} />
                    <Row label="Phone" value={g.phone} phone />
                    <Row label="Relationship" value={g.relationship} />
                    <Row label="Address" value={g.address} />
                    <Row label="Proof of address" value={docOf(`guarantor_${i + 1}_address_proof`) ? "Photo above" : "Missing"} />
                  </Section>
                ))}
              </div>

              {!isAgent && (
                <>
                  <Section title="Emergency contact">
                    <Row label="Name" value={f.emergency_contact?.name} />
                    <Row label="Phone" value={f.emergency_contact?.phone} phone />
                    <Row label="Relationship" value={f.emergency_contact?.relationship} />
                  </Section>
                  <Section title="Vehicle">
                    <Row label="Rides" value={VEHICLE[f.vehicle?.type] || f.vehicle?.type} />
                    <Row label="Plate" value={f.vehicle?.plate} />
                    <Row label="Licence number" value={f.vehicle?.licence_number} />
                  </Section>
                  {vehiclePhotos.length > 0 && (
                    <div>
                      <p className="mb-2 text-xs font-bold uppercase tracking-wide text-faint">Vehicle photos ({vehiclePhotos.length})</p>
                      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{vehiclePhotos.map((d) => <Doc key={d.id} doc={d} />)}</div>
                    </div>
                  )}
                  <Section title="Where they ride and get paid">
                    <Row label="Areas" value={f.areas} />
                    <Row label="Bank" value={f.bank?.bank_name || f.bank?.bank_code} />
                    <Row label="Account number" value={f.bank?.account_number} />
                    <Row label="Account name" value={f.bank?.account_name} />
                  </Section>
                </>
              )}

              <Section title="Agreements and signature">
                <Row label="Nature of engagement" value={<Tick on={f.agreements?.engagement} />} />
                <Row label={isAgent ? "Orders and payment" : "How a delivery works"} value={<Tick on={isAgent ? f.agreements?.payment : f.agreements?.job} />} />
                <Row label="What they must not do" value={<Tick on={f.agreements?.conduct} />} />
                <Row label="Signed by" value={f.signature?.name} />
                <Row label="Date" value={f.signature?.date} />
              </Section>
            </>
          )}

          {pending && (
            <div className="space-y-3 border-t border-line pt-4">
              {action && (
                <div className="space-y-2">
                  <p className="text-sm font-semibold text-ink">
                    {action === "changes" ? "What does the applicant need to fix? They'll see this." : needsReason ? "Why are you rejecting this? They'll see it." : "Reason (optional for older applications)"}
                  </p>
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={1000}
                    rows={3}
                    autoFocus
                    placeholder={action === "changes" ? "e.g. Your selfie is blurry; please retake it in good light." : "e.g. The NIN doesn't match the photo on the ID."}
                    className="w-full rounded-2xl border border-line-strong bg-surface px-4 py-3 text-base text-ink placeholder:text-faint focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/40"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      busy={busy}
                      disabled={needsReason && !noteOk}
                      onClick={() =>
                        run(() => (action === "changes" ? api.requestApplicationChanges(app.id, note.trim()) : api.rejectAgentApplication(app.id, note.trim() || undefined)))
                      }
                    >
                      {action === "changes" ? "Send back" : "Reject application"}
                    </Button>
                    <Button variant="neutral" onClick={() => { setAction(null); setNote(""); }}>Cancel</Button>
                  </div>
                </div>
              )}

              {!action && (
                <div className="flex flex-wrap gap-2">
                  <Button busy={busy} onClick={() => run(() => api.approveAgentApplication(app.id))}>Approve</Button>
                  {isAgent && (
                    <Button
                      variant="neutral"
                      busy={busy}
                      onClick={() =>
                        run(async () => {
                          // Approve first (it creates the agent), then record that their ID was checked.
                          const approved: any = await api.approveAgentApplication(app.id);
                          await api.verifyAgent(approved.user_id, "Verified when approved");
                        })
                      }
                    >
                      Approve &amp; verify ID
                    </Button>
                  )}
                  {app.user_id && <Button variant="neutral" onClick={() => setAction("changes")}>Ask for changes</Button>}
                  <Button variant="neutral" onClick={() => setAction("reject")}>Reject</Button>
                </div>
              )}
              {!app.user_id && !action && <p className="text-xs text-faint">This applicant has no app account yet, so there&apos;s no one to send changes back to: approve or reject.</p>}
            </div>
          )}

          {error && <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-600">{error}</p>}
        </div>
      )}
    </Modal>
  );
}

'use client';

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import AdminPageHeader from "@/components/admin/AdminPageHeader";
import { APPLICATIONS_CHANGED } from "@/components/admin/shell/AdminShell";
import { Field, Fields, Notice, Panel, Pill } from "@/components/admin/kit";
import { APPLICATION_KIND, APPLICATION_STATUS, VEHICLE, dateTime, documentTitle, shortDate, STALL_YEARS } from "@/components/admin/applicationMeta";
import GuarantorPanel from "@/components/admin/GuarantorPanel";
import Button from "@/components/ui/Button";
import { CardSkeleton } from "@/components/ui/Skeleton";

function Doc({ doc }: { doc: any }) {
  return (
    <a href={doc.url} target="_blank" rel="noreferrer" className="group block overflow-hidden rounded-lg border border-line bg-sunken">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={doc.url} alt={documentTitle(doc.label)} className="aspect-[4/3] w-full object-cover transition-opacity group-hover:opacity-90" />
      <span className="flex items-center justify-between border-t border-line bg-surface px-3 py-2 text-xs font-semibold text-ink">
        {documentTitle(doc.label)}
        <span className="font-medium text-faint">Open ↗</span>
      </span>
    </a>
  );
}

const Agreed = ({ on }: { on?: boolean }) => <Pill tone={on ? "success" : "danger"}>{on ? "Agreed" : "Not agreed"}</Pill>;

/** One line of the completeness check: a plain yes/no that tells the reviewer what is missing before they open anything. */
function Check({ ok, label }: { ok: boolean; label: string }) {
  return (
    <li className="flex items-center gap-2.5 text-sm">
      <span className={"flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold " + (ok ? "bg-brand-green/20 text-brand-green-dark" : "bg-red-100 text-red-700")} aria-hidden>
        {ok ? "✓" : "!"}
      </span>
      <span className={ok ? "text-muted" : "font-medium text-ink"}>{label}</span>
    </li>
  );
}

/**
 * One applicant, on their own page: what they sent (left), and what to do about it (right, always in view). Opening
 * a full application is recorded in the audit log; photo links last ten minutes, so reload for fresh ones.
 */
export default function AdminApplicationDetail({ id }: { id: string }) {
  const [detail, setDetail] = useState<any>(null);
  const [markets, setMarkets] = useState<any[]>([]);
  const [action, setAction] = useState<null | "changes" | "reject">(null);
  const [note, setNote] = useState("");
  // Sending back: the parts ticked as "fix this", each with the reason the applicant will read.
  const [flags, setFlags] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [overriding, setOverriding] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");

  const load = useCallback(async () => {
    try {
      const [d, m] = await Promise.all([api.getApplication(id), api.getAllMarkets()]);
      setDetail(d);
      setMarkets(m);
      setError("");
    } catch (e) {
      setError(errMsg(e));
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<any>, message: string) {
    setError(""); setDone(""); setBusy(true);
    try {
      await fn();
      setAction(null);
      setNote("");
      setFlags({});
      await load();
      setDone(message);
      window.dispatchEvent(new Event(APPLICATIONS_CHANGED));
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  if (!detail) {
    return (
      <div>
        <AdminPageHeader section="Operations" title="Application" back={{ href: "/admin/applications", label: "Applications" }} />
        {error ? <Notice>{error}</Notice> : <CardSkeleton />}
      </div>
    );
  }

  const app = detail.application;
  const f = detail.form;
  const isAgent = app.kind === "agent";
  const isRider = app.kind === "rider";
  const isHub = app.kind === "shopkeeper";
  const marketName = (mid?: string | null) => markets.find((m) => m.id === mid)?.name || "";
  const docs: any[] = detail.documents || [];
  const docOf = (label: string) => docs.find((d) => d.label === label);
  const vehiclePhotos = docs.filter((d) => d.label.startsWith("vehicle_photo:"));
  const stallPhotos = docs.filter((d) => d.label.startsWith("stall_photo:"));
  const mainDocs = docs.filter((d) => !d.label.startsWith("vehicle_photo:") && !d.label.startsWith("stall_photo:"));
  // The middle agreement differs by job: how an order is bought, delivered, or kept at a hub.
  const middleTerm = isAgent ? { label: "Orders and payment", on: f?.agreements?.payment } : isHub ? { label: "Looking after orders", on: f?.agreements?.custody } : { label: "How a delivery works", on: f?.agreements?.job };
  const st = APPLICATION_STATUS[app.status] || { label: app.status, tone: "neutral" as const };
  const pending = app.status === "pending";
  const reasonRequired = action === "changes" || !!f;
  const noteOk = note.trim().length >= 3;
  const flaggable: { key: string; label: string }[] = detail.flaggable || [];
  const flagKeys = Object.keys(flags);
  const flagsOk = flagKeys.every((k) => flags[k].trim().length >= 3);
  // Sending back needs at least one ticked part (each with a reason) or a note.
  const canSendBack = flagsOk && (flagKeys.length > 0 || noteOk);
  const sentBackFlags: Record<string, string> | null = app.flags || null;
  const labelOf = (k: string) => flaggable.find((x) => x.key === k)?.label || k;
  const title = app.full_name || app.phone || "Application";
  const gChecks = detail.guarantor_checks;
  const needsGuarantors = !!f && !!gChecks && !gChecks.all_confirmed;
  const confirmedCount = gChecks ? gChecks.guarantors.filter((g: any) => g.status === "confirmed").length : 0;
  const reason = needsGuarantors && overriding ? overrideReason.trim() : undefined;
  // Approving is off until both are confirmed, unless the admin has written why they are going ahead without.
  const blocked = needsGuarantors && !(overriding && overrideReason.trim().length >= 8);

  // The completeness check: derived from the data, so the reviewer sees gaps without hunting.
  const guarantors: any[] = f?.guarantors || [];
  const checks = f
    ? [
        { ok: !!docOf("id_document"), label: "ID document uploaded" },
        { ok: !!docOf("selfie"), label: "Selfie uploaded" },
        { ok: !!docOf("address_proof"), label: "Proof of address uploaded" },
        { ok: guarantors.length >= 2 && guarantors.every((g) => g.name && g.phone), label: "Two guarantors with names and numbers" },
        { ok: guarantors.length >= 2 && guarantors.every((_, i) => !!docOf(`guarantor_${i + 1}_address_proof`)), label: "Both guarantors' proof of address" },
        { ok: !!detail.guarantor_checks?.all_confirmed, label: "Both guarantors confirmed by phone" },
        { ok: !!(f.agreements?.engagement && f.agreements?.conduct && middleTerm.on), label: "All agreements accepted" },
        { ok: !!f.signature?.name, label: "Signed" },
        ...(isRider ? [{ ok: vehiclePhotos.length > 0, label: "Vehicle photographed" }] : []),
        ...(isHub ? [{ ok: stallPhotos.length >= 2, label: "Stall photographed (front and inside)" }] : []),
      ]
    : [];

  return (
    <div>
      <AdminPageHeader
        section="Operations"
        back={{ href: "/admin/applications", label: "Applications" }}
        title={title}
        description={app.phone ? `${APPLICATION_KIND[app.kind] || app.kind} application · ${app.phone}` : `${APPLICATION_KIND[app.kind] || app.kind} application`}
        actions={<Pill tone={st.tone}>{st.label}</Pill>}
      />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* ── What they sent ─────────────────────────────────────────────────────────────────────────────── */}
        <div className="space-y-6">
          {!f && (
            <Panel title="Summary" description="Sent before full registrations existed, or from the website: there is no form or documents, only these details.">
              <Fields>
                <Field label="Name" value={app.full_name} />
                <Field label="Phone" value={app.phone} phone />
                <Field label={isAgent ? "Market" : isHub ? "Stall market" : "Hub market"} value={marketName(app.market_id)} />
                {isRider && <Field label="Area" value={app.area} />}
                {isRider && <Field label="Vehicle" value={app.vehicle} />}
                <Field label="Their note" value={app.note} wide />
              </Fields>
            </Panel>
          )}

          {f && (
            <>
              <Panel title="Applicant">
                <Fields>
                  <Field label="Full name" value={f.full_name} />
                  <Field label="Phone" value={f.phone} phone />
                  <Field label="Email" value={f.email} />
                  <Field label="NIN" value={f.nin} mono />
                  <Field label="Home address" value={f.address} wide />
                  <Field label={isAgent ? "Market they will shop" : isHub ? "Market their stall is in" : "Hub they will collect from"} value={marketName(f.market_id)} />
                </Fields>
              </Panel>

              {mainDocs.length > 0 && (
                <Panel title="Documents" description="Private photos. The links stop working after ten minutes; reload this page for fresh ones.">
                  <div className="grid grid-cols-2 gap-3 md:grid-cols-3">{mainDocs.map((d) => <Doc key={d.id} doc={d} />)}</div>
                </Panel>
              )}

              <div className="grid gap-6 xl:grid-cols-2">
                {[0, 1].map((i) => (
                  <GuarantorPanel
                    key={i}
                    slot={i + 1}
                    guarantor={guarantors[i]}
                    check={detail.guarantor_checks?.guarantors?.[i]}
                    applicant={f.full_name}
                    kind={app.kind}
                    applicationId={app.id}
                    canCall={pending}
                    onChanged={() => void load()}
                    onReplace={(slot, why) => { setFlags({ [`g${slot}_name`]: `${why} Please give a different guarantor.` }); setNote(""); setAction("changes"); }}
                  />
                ))}
              </div>

              {isHub && (
                <>
                  <Panel title="Stall" description="Approving makes this stall a hub under this name. It takes no drop-offs until the shopkeeper finishes setup in Qyka Hub.">
                    <Fields>
                      <Field label="Stall name" value={f.stall?.name} />
                      <Field label="Sells" value={f.stall?.goods} />
                      <Field label="Where in the market" value={f.stall?.location} wide />
                      <Field label="Trading there" value={STALL_YEARS[f.stall?.years] || f.stall?.years} />
                      <Field label="Where orders would wait" value={f.stall?.storage} wide />
                    </Fields>
                  </Panel>
                  {stallPhotos.length > 0 && (
                    <Panel title={`Stall photos (${stallPhotos.length})`} description="Taken live at the stall with the camera.">
                      <div className="grid grid-cols-2 gap-3">{stallPhotos.map((d) => <Doc key={d.id} doc={d} />)}</div>
                    </Panel>
                  )}
                </>
              )}

              {isRider && (
                <>
                  <div className="grid gap-6 xl:grid-cols-2">
                    <Panel title="Vehicle">
                      <Fields cols={1}>
                        <Field label="Rides" value={VEHICLE[f.vehicle?.type] || f.vehicle?.type} />
                        <Field label="Plate" value={f.vehicle?.plate} mono />
                        <Field label="Licence number" value={f.vehicle?.licence_number} mono />
                      </Fields>
                    </Panel>
                    <Panel title="Emergency contact">
                      <Fields cols={1}>
                        <Field label="Name" value={f.emergency_contact?.name} />
                        <Field label="Phone" value={f.emergency_contact?.phone} phone />
                        <Field label="Relationship" value={f.emergency_contact?.relationship} />
                      </Fields>
                    </Panel>
                  </div>
                  {vehiclePhotos.length > 0 && (
                    <Panel title={`Vehicle photos (${vehiclePhotos.length})`}>
                      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{vehiclePhotos.map((d) => <Doc key={d.id} doc={d} />)}</div>
                    </Panel>
                  )}
                  <Panel title="Coverage and payment">
                    <Fields>
                      <Field label="Areas" value={f.areas} wide />
                      <Field label="Bank" value={f.bank?.bank_name || f.bank?.bank_code} />
                      <Field label="Account number" value={f.bank?.account_number} mono />
                      <Field label="Account name" value={f.bank?.account_name} />
                    </Fields>
                  </Panel>
                </>
              )}

              <Panel title="Agreements and signature">
                <Fields>
                  <Field label="Nature of engagement" value={<Agreed on={f.agreements?.engagement} />} />
                  <Field label={middleTerm.label} value={<Agreed on={middleTerm.on} />} />
                  <Field label="What they must not do" value={<Agreed on={f.agreements?.conduct} />} />
                  <Field label="Signed by" value={f.signature?.name} />
                  <Field label="Date signed" value={f.signature?.date} />
                </Fields>
              </Panel>
            </>
          )}
        </div>

        {/* ── Decision (stays in view while the left side scrolls) ───────────────────────────────────── */}
        <aside className="space-y-4 lg:sticky lg:top-[72px]">
          <Panel title="Decision">
            <div className="space-y-4">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-faint">Status</dt><dd className="mt-1"><Pill tone={st.tone}>{st.label}</Pill></dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-faint">Type</dt><dd className="mt-1 font-medium text-ink">{APPLICATION_KIND[app.kind] || app.kind}</dd></div>
                <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-faint">Submitted</dt><dd className="mt-1 text-ink">{shortDate(app.submitted_at || app.created_at) || "—"}</dd></div>
                {app.reviewed_at && !pending && (
                  <div><dt className="text-[11px] font-semibold uppercase tracking-wide text-faint">Decided</dt><dd className="mt-1 text-ink">{dateTime(app.reviewed_at)}</dd></div>
                )}
              </dl>

              {(app.review_note || sentBackFlags) && !pending && (
                <div className="rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">Note to applicant</p>
                  {sentBackFlags && (
                    <ul className="mt-1 space-y-1">
                      {Object.entries(sentBackFlags).map(([k, why]) => (
                        <li key={k} className="text-ink"><span className="font-semibold">{labelOf(k)}:</span> {why}</li>
                      ))}
                    </ul>
                  )}
                  {app.review_note && <p className="mt-1 text-ink">{app.review_note}</p>}
                </div>
              )}

              {done && <Notice tone="success">{done}</Notice>}
              {error && <Notice>{error}</Notice>}

              {pending && !action && (
                <div className="space-y-2 border-t border-line pt-4">
                  {needsGuarantors && (
                    <Notice tone="info">
                      Both guarantors must be confirmed by phone before you can approve ({confirmedCount} of 2 so far). Ring them from the guarantor panels.
                    </Notice>
                  )}
                  <Button fullWidth busy={busy} disabled={blocked} onClick={() => run(() => api.approveAgentApplication(app.id, reason), "Approved. They have been told and can start work.")}>
                    Approve
                  </Button>
                  {isAgent && (
                    <Button
                      fullWidth
                      variant="neutral"
                      busy={busy}
                      disabled={blocked}
                      onClick={() =>
                        run(async () => {
                          // Approve first (it creates the agent), then record that their ID was checked.
                          const approved: any = await api.approveAgentApplication(app.id, reason);
                          await api.verifyAgent(approved.user_id, "Verified when approved");
                        }, "Approved and ID marked as verified.")
                      }
                    >
                      Approve and verify ID
                    </Button>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {app.user_id ? <Button variant="neutral" onClick={() => setAction("changes")}>Ask for changes</Button> : <span />}
                    <Button variant="neutral" onClick={() => setAction("reject")} className={app.user_id ? "" : "col-span-2"}>Reject</Button>
                  </div>
                  {needsGuarantors && (
                    <div className="pt-1">
                      {!overriding ? (
                        <button type="button" onClick={() => setOverriding(true)} className="text-sm font-semibold text-brand-orange-dark hover:underline">
                          Approve without both confirmed…
                        </button>
                      ) : (
                        <div className="space-y-2 rounded-lg border border-line bg-surface-2 p-3">
                          <label htmlFor="override-reason" className="block text-sm font-semibold text-ink">Why are you approving without both guarantors confirmed?</label>
                          <textarea id="override-reason" value={overrideReason} onChange={(e) => setOverrideReason(e.target.value)} rows={3} maxLength={500}
                            placeholder="This is kept on the application and in the audit log."
                            className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2 text-sm text-ink placeholder:text-faint focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/30" />
                          <p className="text-xs text-faint">Then use Approve above (at least 8 characters).</p>
                          <button type="button" onClick={() => { setOverriding(false); setOverrideReason(""); }} className="text-sm font-semibold text-muted hover:underline">Cancel</button>
                        </div>
                      )}
                    </div>
                  )}
                  {!app.user_id && <p className="text-xs text-faint">This applicant has no app account yet, so there is no one to send changes back to: approve or reject.</p>}
                </div>
              )}

              {pending && action && (
                <div className="space-y-3 border-t border-line pt-4">
                  {action === "changes" && flaggable.length > 0 && (
                    <fieldset className="space-y-2">
                      <legend className="text-sm font-semibold text-ink">Tick what needs fixing</legend>
                      <p className="text-xs text-faint">
                        The app takes them straight to each one with your reason, and they can&apos;t send it again until every ticked part has changed.
                      </p>
                      <div className="max-h-80 space-y-1 overflow-y-auto rounded-lg border border-line p-2">
                        {flaggable.map(({ key, label }) => {
                          const on = key in flags;
                          return (
                            <div key={key} className={"rounded-md px-2 py-1.5 " + (on ? "bg-brand-orange/10" : "")}>
                              <label className="flex cursor-pointer items-center gap-2 text-sm text-ink">
                                <input
                                  type="checkbox"
                                  checked={on}
                                  onChange={() =>
                                    setFlags((cur) => {
                                      const next = { ...cur };
                                      if (on) delete next[key];
                                      else next[key] = "";
                                      return next;
                                    })
                                  }
                                  className="h-4 w-4 accent-brand-orange"
                                />
                                {label}
                              </label>
                              {on && (
                                <input
                                  value={flags[key]}
                                  onChange={(e) => setFlags((cur) => ({ ...cur, [key]: e.target.value }))}
                                  maxLength={300}
                                  autoFocus
                                  aria-label={`What's wrong with ${label}`}
                                  placeholder="What's wrong? e.g. too blurry to read"
                                  className="mt-1.5 w-full rounded-md border border-line-strong bg-surface px-2.5 py-1.5 text-sm text-ink placeholder:text-faint focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/30"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </fieldset>
                  )}
                  <label className="block text-sm font-semibold text-ink" htmlFor="decision-note">
                    {action === "changes"
                      ? flagKeys.length > 0 ? "Anything else to tell them? (optional)" : "What does the applicant need to fix? They will see this."
                      : reasonRequired ? "Why are you rejecting this? They will see it." : "Reason (optional for older applications)"}
                  </label>
                  <textarea
                    id="decision-note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={1000}
                    autoFocus={action !== "changes" || flaggable.length === 0}
                    rows={action === "changes" && flagKeys.length > 0 ? 2 : 4}
                    placeholder={action === "changes" ? "e.g. Your selfie is blurry; please retake it in good light." : "e.g. The NIN does not match the name on the ID."}
                    className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-faint focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/30"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      busy={busy}
                      disabled={action === "changes" ? !canSendBack : reasonRequired && !noteOk}
                      onClick={() =>
                        run(
                          () => (action === "changes" ? api.requestApplicationChanges(app.id, note.trim(), flags) : api.rejectAgentApplication(app.id, note.trim() || undefined)),
                          action === "changes" ? (flagKeys.length ? `Sent back: ${flagKeys.length} thing${flagKeys.length === 1 ? "" : "s"} to fix.` : "Sent back to the applicant.") : "Application rejected.",
                        )
                      }
                    >
                      {action === "changes" ? (flagKeys.length ? `Send back (${flagKeys.length})` : "Send back") : "Reject"}
                    </Button>
                    <Button variant="neutral" onClick={() => { setAction(null); setNote(""); setFlags({}); }}>Cancel</Button>
                  </div>
                </div>
              )}
            </div>
          </Panel>

          {checks.length > 0 && (
            <Panel title="Completeness" description="Worked out from what was sent. It does not replace looking at the documents.">
              <ul className="space-y-2.5">{checks.map((c) => <Check key={c.label} {...c} />)}</ul>
            </Panel>
          )}
        </aside>
      </div>
    </div>
  );
}

'use client';

import { useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { Field, Fields, Notice, Panel, Pill } from "@/components/admin/kit";
import { dateTime } from "@/components/admin/applicationMeta";
import Button from "@/components/ui/Button";

export const GUARANTOR_STATUS: Record<string, { label: string; tone: "neutral" | "success" | "danger" | "warning" }> = {
  to_call: { label: "To call", tone: "neutral" },
  confirmed: { label: "Confirmed", tone: "success" },
  declined: { label: "Declined", tone: "danger" },
  unreachable: { label: "Couldn't reach", tone: "warning" },
};
const OUTCOME_LABEL: Record<string, string> = { confirmed: "Confirmed", declined: "Declined", no_answer: "No answer" };

/**
 * One guarantor: who to ring, what to ask, and a place to record how the call went. A guarantor never fills in
 * anything: our team phones them, and approval waits until both have been confirmed.
 */
export default function GuarantorPanel({
  slot, guarantor, check, applicant, kind, applicationId, canCall, onChanged, onReplace,
}: {
  slot: number;
  guarantor: any;
  check: any;
  applicant: string;
  kind: string;
  applicationId: string;
  canCall: boolean;
  onChanged: () => void;
  onReplace: (slot: number, why: string) => void;
}) {
  const [outcome, setOutcome] = useState<null | "confirmed" | "declined" | "no_answer">(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [showScript, setShowScript] = useState(false);
  const st = GUARANTOR_STATUS[check?.status || "to_call"];
  const who = applicant || "the applicant";
  const noteNeeded = outcome === "declined";

  async function save() {
    if (!outcome) return;
    setBusy(true); setError("");
    try {
      await api.recordGuarantorCall(applicationId, slot, outcome, note.trim() || undefined);
      setOutcome(null); setNote("");
      onChanged();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title={`Guarantor ${slot}`} actions={<Pill tone={st.tone}>{st.label}{check?.attempts > 1 ? ` · ${check.attempts} calls` : ""}</Pill>}>
      <Fields cols={1}>
        <Field label="Name" value={guarantor?.name} />
        <Field label="Phone to call" value={guarantor?.phone} phone />
        <Field label="Relationship" value={guarantor?.relationship} />
        <Field label="Address" value={guarantor?.address} />
      </Fields>

      <div className="mt-4 border-t border-line pt-4">
        <button type="button" onClick={() => setShowScript((v) => !v)} className="text-sm font-semibold text-brand-orange-dark hover:underline" aria-expanded={showScript}>
          {showScript ? "Hide the call script" : "Show the call script"}
        </button>
        {showScript && (
          <ol className="mt-3 list-decimal space-y-1.5 pl-5 text-sm text-muted">
            <li>&ldquo;Hello, I&apos;m calling from Qyka. Am I speaking with {guarantor?.name || "the guarantor"}?&rdquo;</li>
            <li>&ldquo;Do you know {who}? How do you know them, and for how long?&rdquo;</li>
            <li>&ldquo;{who} has named you as a guarantor for {kind === "shopkeeper" ? "running a Qyka hub from their stall, where customers' orders are kept" : `working with us as ${kind === "rider" ? "a rider" : "an agent"}`}. Are you happy to stand for them?&rdquo;</li>
            <li>&ldquo;Can you confirm your own address for us?&rdquo; (compare with the form)</li>
            <li>Do not read out their ID number, documents or other details. Thank them and end the call.</li>
          </ol>
        )}
      </div>

      {check?.calls?.length > 0 && (
        <ul className="mt-4 space-y-2 border-t border-line pt-4 text-sm">
          {[...check.calls].reverse().map((c: any, i: number) => (
            <li key={i} className="flex flex-col gap-0.5">
              <span className="font-semibold text-ink">{OUTCOME_LABEL[c.outcome] || c.outcome} <span className="font-normal text-faint">· {dateTime(c.at)}{c.by ? ` · ${c.by}` : ""}</span></span>
              {c.note && <span className="text-muted">{c.note}</span>}
            </li>
          ))}
        </ul>
      )}

      {canCall && (
        <div className="mt-4 border-t border-line pt-4">
          {!outcome ? (
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-faint">Record the call</p>
              <div className="grid grid-cols-3 gap-2">
                <Button variant="neutral" onClick={() => setOutcome("confirmed")}>Confirmed</Button>
                <Button variant="neutral" onClick={() => setOutcome("declined")}>Declined</Button>
                <Button variant="neutral" onClick={() => setOutcome("no_answer")}>No answer</Button>
              </div>
              {(check?.status === "declined" || check?.status === "unreachable") && (
                <button type="button" className="text-sm font-semibold text-brand-orange-dark hover:underline"
                  onClick={() => onReplace(slot, check.status === "declined" ? `Guarantor ${slot} (${guarantor?.name || "name not given"}) could not vouch for you.` : `We could not reach guarantor ${slot} (${guarantor?.name || "name not given"}) on ${guarantor?.phone || "that number"}.`)}>
                  Send the application back to replace this guarantor →
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              <label htmlFor={`g${slot}-note`} className="block text-sm font-semibold text-ink">
                {outcome === "confirmed" ? "Anything worth noting? (optional)" : outcome === "declined" ? "What did they say? (required)" : "Note (optional), e.g. rang three times, voicemail"}
              </label>
              <textarea id={`g${slot}-note`} value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} autoFocus
                className="w-full rounded-lg border border-line-strong bg-surface px-3 py-2.5 text-sm text-ink placeholder:text-faint focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange/30" />
              <div className="grid grid-cols-2 gap-2">
                <Button busy={busy} disabled={noteNeeded && note.trim().length < 3} onClick={save}>Save: {OUTCOME_LABEL[outcome]}</Button>
                <Button variant="neutral" onClick={() => { setOutcome(null); setNote(""); }}>Cancel</Button>
              </div>
            </div>
          )}
          {error && <div className="mt-3"><Notice>{error}</Notice></div>}
        </div>
      )}
    </Panel>
  );
}

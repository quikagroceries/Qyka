'use client';

import { useState } from "react";
import { api } from "@/lib/api";
import { errMsg } from "@/lib/hubUtils";
import { Panel } from "@/components/admin/kit";
import Button from "@/components/ui/Button";

const ROLE: Record<string, string> = { customer: "Customer", agent: "Agent", rider: "Rider", other: "Other" };
const BUBBLE: Record<string, string> = { customer: "bg-surface border border-line", agent: "bg-[#FBE7D5]", rider: "bg-sky-50", other: "bg-sunken" };

/**
 * An order's whole chat, for owners and super admins. It opens on a deliberate click because every look is written to
 * the audit log (people expect their chats to be private unless there's a reason to read them).
 */
export default function OrderChat({ orderId }: { orderId: string }) {
  const [messages, setMessages] = useState<any[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function open() {
    setBusy(true); setError("");
    try {
      setMessages((await api.getOrderChat(orderId)).messages);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel title="Chat" description="The conversation on this order. Opening it is recorded in the audit log.">
      {messages === null ? (
        <div className="space-y-2">
          <Button variant="neutral" className="text-sm" busy={busy} onClick={open}>Read the chat</Button>
          {error && <p className="text-sm text-red-600">{error}</p>}
        </div>
      ) : messages.length === 0 ? (
        <p className="text-sm text-muted">No messages on this order.</p>
      ) : (
        <ol className="max-h-[520px] space-y-2 overflow-y-auto pr-1">
          {messages.map((m) => (
            <li key={m.id} className={"rounded-xl px-3 py-2 text-sm " + (BUBBLE[m.sender_role] || BUBBLE.other)}>
              <p className="text-xs text-muted">
                <span className="font-semibold text-ink">{m.sender_name}</span> · {ROLE[m.sender_role] || m.sender_role} ·{" "}
                {new Date(m.at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
              </p>
              {m.text && <p className="mt-1 whitespace-pre-wrap text-ink">{m.text}</p>}
              {m.image_url && (
                <a href={m.image_url} target="_blank" rel="noopener noreferrer" className="mt-1 block">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={m.image_url} alt="Photo sent in the chat" className="max-h-48 rounded-lg" />
                </a>
              )}
              {m.image_url && (m.photo_taken_at || m.latitude != null) && (
                <p className="mt-1 text-xs text-muted">
                  {m.photo_taken_at ? `Taken ${new Date(m.photo_taken_at).toLocaleString(undefined, { hour: "2-digit", minute: "2-digit", day: "numeric", month: "short" })}` : ""}
                  {m.latitude != null ? (
                    <> · <a className="hover:underline" target="_blank" rel="noopener noreferrer" href={`https://www.google.com/maps?q=${m.latitude},${m.longitude}`}>where</a></>
                  ) : null}
                </p>
              )}
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

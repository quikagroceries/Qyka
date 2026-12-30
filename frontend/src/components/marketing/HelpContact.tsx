"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";

import { CONTACT_EMAIL, mailtoWithBody, whatsapp } from "@/lib/contact";
import { GREEN_MAP } from "@/components/marketing/craft";
import { HandInput, ListSlip, SLIP_ROW, SLIP_TITLE } from "@/components/marketing/paper";

/*
 * "Still stuck?", at the foot of the help page, on the green street map: talk to a real person. On the left the ways
 * to reach us (the email address with a copy button, WhatsApp once there's a real number, and where to find your
 * order number in the app). On the right a note on the list paper: what it's about, the order number if there is
 * one, the message in your own words; Send opens your email with it all filled in (and the topic in the subject,
 * so it lands sorted).
 */

const TOPICS = ["My order", "Paying or a refund", "Becoming an agent", /* RIDERS OFF: "Becoming a rider", */ "A safety concern", "Something else"];
const NEEDS_ORDER = new Set(["My order", "Paying or a refund", "A safety concern"]);

/** The "About:" choice on the note: the topic in handwriting with a little arrow, opening a paper list of the topics
 * in the same hand (a tick by the chosen one). Keyboard: arrows to move, Enter to pick, Escape to close. */
function TopicPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(TOPICS.indexOf(value));
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    setHi(TOPICS.indexOf(value));
    const away = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false);
    document.addEventListener("mousedown", away);
    return () => document.removeEventListener("mousedown", away);
  }, [open, value]);
  const pick = (t: string) => {
    onChange(t);
    setOpen(false);
  };
  return (
    <div ref={box} className="relative min-w-0 flex-1">
      <button
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`About: ${value}`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            if (!open) return setOpen(true);
            setHi((h) => (h + (e.key === "ArrowDown" ? 1 : TOPICS.length - 1)) % TOPICS.length);
          } else if (e.key === "Enter" && open) {
            e.preventDefault();
            pick(TOPICS[hi]);
          } else if (e.key === "Escape") setOpen(false);
        }}
        className="flex h-[30px] w-full items-center justify-between gap-2 border-b border-ink/45 text-left font-hand text-[1.35rem] font-bold leading-[30px] text-ink focus:border-brand-orange-dark focus:outline-none"
      >
        <span className="truncate">{value}</span>
        <svg viewBox="0 0 24 24" className={"h-4 w-4 shrink-0 text-ink/60 transition-transform " + (open ? "rotate-180" : "")} fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden>
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <AnimatePresence>
        {open ? (
          <motion.ul
            role="listbox"
            aria-label="What it's about"
            initial={{ opacity: 0, y: -6, rotate: -0.6 }}
            animate={{ opacity: 1, y: 0, rotate: -0.6 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.15 }}
            className="absolute left-0 right-0 top-[calc(100%+6px)] z-30 rounded-2xl bg-white p-1.5 shadow-[0_22px_40px_-18px_rgba(60,40,20,0.55)] ring-1 ring-[#EBD7C3]"
          >
            {TOPICS.map((t, i) => {
              const chosen = t === value;
              return (
                <li key={t} role="option" aria-selected={chosen}>
                  <button
                    type="button"
                    onMouseEnter={() => setHi(i)}
                    onClick={() => pick(t)}
                    className={"flex w-full items-center justify-between gap-3 rounded-xl px-3 py-1.5 text-left font-hand text-[1.3rem] font-bold leading-8 transition-colors " + (i === hi ? "bg-[#FBE7D5] text-ink" : "text-ink/80")}
                  >
                    {t}
                    {chosen ? (
                      <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-brand-orange-dark" aria-hidden>
                        <path d="M4 13c2.2 1.6 3.9 3.4 5.3 5.6C12 12 15.8 7 21 3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </motion.ul>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export default function HelpContact() {
  const [topic, setTopic] = useState(TOPICS[0]);
  const [order, setOrder] = useState("");
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const wa = whatsapp("Hi Qyka, I need help with ");

  const body = `${message.trim()}\n\nAbout: ${topic}${NEEDS_ORDER.has(topic) && order.trim() ? `\nOrder number: ${order.trim()}` : ""}\n`;
  const send = mailtoWithBody(`Qyka help: ${topic}`, body);
  const ready = message.trim().length >= 3;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* the address is on screen to copy by hand */
    }
  };

  return (
    <section id="contact" data-nav-tone="green" className="relative scroll-mt-24 text-[#FFF6EA]" style={GREEN_MAP}>
      <div className="mx-auto grid max-w-6xl items-start gap-12 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[1fr_1fr] lg:gap-16">
        <div>
          <p className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-[#F7C59F]">Still stuck?</p>
          <h2 className="mt-2 font-display text-[clamp(2.3rem,5vw,3.8rem)] font-extrabold leading-[1.02] tracking-tight">
            Talk to a <span className="text-brand-orange">real person.</span>
          </h2>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-[#FFF6EA]/75">Tell us what&apos;s going on and a real person will reply.</p>

          <ul className="mt-8 space-y-3">
            <li className="flex items-center gap-4 rounded-2xl bg-white/10 p-4 ring-1 ring-white/15">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-orange text-[#1A1A1A]">
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden><path d="M4 6h16v12H4z" strokeLinejoin="round" /><path d="m4 7 8 6 8-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-[#FFF6EA]/65">Email</span>
                <a href={`mailto:${CONTACT_EMAIL}`} className="block truncate font-display text-lg font-bold hover:underline">{CONTACT_EMAIL}</a>
              </span>
              <button type="button" onClick={copy} className="shrink-0 rounded-full bg-white/15 px-3.5 py-1.5 text-sm font-bold transition hover:bg-white/25">
                {copied ? "Copied ✓" : "Copy"}
              </button>
            </li>
            {wa ? (
              <li>
                <a href={wa} target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 transition hover:bg-white/15">
                  <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#25D366] text-white">
                    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor" aria-hidden><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm5.5 14.1c-.2.7-1.4 1.3-2 1.4-.5.1-1.2.1-1.9-.1a17.4 17.4 0 0 1-6.7-5.9 7.6 7.6 0 0 1-1.6-4c0-1.9 1-2.9 1.4-3.3.3-.3.7-.4 1-.4h.7c.2 0 .5 0 .8.6l1.1 2.6c.1.2.1.4 0 .6l-.4.6-.5.6c-.2.2-.3.4-.1.7.2.4 1 1.6 2.1 2.6 1.4 1.3 2.6 1.7 3 1.9.3.1.5.1.7-.1l1-1.2c.2-.3.5-.3.8-.2l2.4 1.1c.3.2.5.2.6.4.1.1.1.8-.2 1.5Z" /></svg>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-[#FFF6EA]/65">WhatsApp</span>
                    <span className="block font-display text-lg font-bold">Chat with us</span>
                  </span>
                  <span aria-hidden className="text-brand-orange">→</span>
                </a>
              </li>
            ) : null}
          </ul>

          <div className="mt-6 rounded-2xl border-2 border-dashed border-white/20 p-4">
            <p className="font-display font-bold">Writing about an order?</p>
            <p className="mt-1 text-[0.95rem] leading-relaxed text-[#FFF6EA]/70">
              Add its number so we can find it fast. In the app: <span className="font-semibold text-[#FFF6EA]">Track</span>, tap the order, then tap the number at the top to copy it.
            </p>
          </div>
        </div>

        {/* the note */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (ready) window.location.href = send;
          }}
          className="mx-auto w-full max-w-md rotate-[0.6deg] text-ink lg:mt-4"
        >
          <ListSlip>
            <p className={SLIP_TITLE}>Write to us</p>
            <div className={SLIP_ROW + " gap-2"}>
              <span className="shrink-0 text-ink/60">About:</span>
              <TopicPicker value={topic} onChange={setTopic} />
            </div>
            {NEEDS_ORDER.has(topic) ? (
              <HandInput value={order} onChange={setOrder} placeholder="Order number (if you have it)" aria-label="Order number" />
            ) : null}
            <textarea
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={4}
              placeholder="What's going on?"
              aria-label="Your message"
              className="block h-[144px] w-full resize-none border-0 bg-transparent p-0 font-hand text-[1.35rem] font-bold leading-9 text-ink placeholder:font-medium placeholder:text-ink/35 focus:outline-none focus:ring-0"
            />
            <div className="flex h-[72px] items-center gap-3">
              <button
                type="submit"
                disabled={!ready}
                className="inline-flex min-h-[48px] items-center gap-2 rounded-full bg-brand-orange px-6 font-display font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark disabled:cursor-not-allowed disabled:opacity-50"
              >
                Send
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              <span className="text-xs leading-snug text-muted">Opens your email,<br />all filled in.</span>
            </div>
          </ListSlip>
        </form>
      </div>
    </section>
  );
}

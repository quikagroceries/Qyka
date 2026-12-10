"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";

import { api } from "@/lib/api";
import { useT } from "@/lib/locale";
import { CONTACT_EMAIL, mailto } from "@/lib/contact";
import type { Platform } from "@/lib/appLinks";
import { refreshWaitlistStats, useWaitlistStats } from "@/lib/useWaitlistStats";
import { guessPlatform } from "@/components/marketing/LaunchSlip";
import { Reveal } from "@/components/marketing/motion";
import Eyebrow from "@/components/marketing/Eyebrow";

export const WAITLIST_ID = "waitlist";
/** The form card itself: on phones it sits below the explanation, so buttons jump straight here. */
export const WAITLIST_FORM_ID = "waitlist-form";

/** Below this many sign-ups the public counter stays hidden: "4 people are waiting" works against us. */
export const SHOW_COUNT_FROM = 50;

type Role = "customer" | "agent" | "rider";
type Draft = { name: string; contact: string; city: string; role: Role | ""; platform: Platform | "" };

const EMPTY: Draft = { name: "", contact: "", city: "", role: "", platform: "" };
// What they've typed so far, kept on this device so they can stop and finish later.
const DRAFT_KEY = "qyka_waitlist_draft";
// Who already joined from this device, so coming back shows their confirmation, not an empty form.
const JOINED_KEY = "qyka_waitlist_joined";

const NEXT_HREF: Record<Role, string> = {
  customer: "/#hero-list",
  agent: "/for-agents#apply",
  rider: "/for-riders#apply",
};

const inputClass =
  "min-h-[48px] w-full rounded-2xl border border-line-strong bg-canvas px-4 text-base text-ink placeholder:text-faint focus:border-brand-orange focus:outline-none focus:ring-2 focus:ring-brand-orange";
const labelClass = "mb-1 block text-sm font-semibold text-ink";

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode / blocked storage: the form still works, it just won't remember */
  }
}

function contactLooksRight(v: string) {
  return v.includes("@") ? /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) : v.replace(/\D/g, "").length >= 10;
}

/**
 * The pre-launch waitlist: what joining means, how to join, where people are waiting and who to ask,
 * beside a form for name, contact, city and role. Typing is saved on the device as they go.
 */
export default function WaitlistSection() {
  const t = useT();
  const w = t.waitlist;
  const stats = useWaitlistStats();

  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof Draft | "send", string>>>({});
  const [busy, setBusy] = useState(false);
  const [joined, setJoined] = useState<{ name: string; role: Role } | null>(null);

  // Restore after hydration (the server has no localStorage).
  useEffect(() => {
    const saved = readJson<Draft>(DRAFT_KEY);
    const guess = guessPlatform();
    setDraft({ ...EMPTY, platform: guess ?? "", ...(saved || {}) });
    setJoined(readJson(JOINED_KEY));
  }, []);

  const typedSomething = !!(draft.name || draft.contact || draft.city || draft.role);

  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((d) => {
      const next = { ...d, [key]: value };
      writeJson(DRAFT_KEY, next);
      return next;
    });
    setErrors((e) => ({ ...e, [key]: undefined, send: undefined }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const name = draft.name.trim();
    const contact = draft.contact.trim();
    const city = draft.city.trim();
    const found: typeof errors = {};
    if (!name) found.name = w.errName;
    if (!contactLooksRight(contact)) found.contact = w.errContact;
    if (!city) found.city = w.errCity;
    if (!draft.role) found.role = w.errRole;
    setErrors(found);
    if (Object.keys(found).length) {
      document.getElementById(`wl-${Object.keys(found)[0]}`)?.focus();
      return;
    }

    setBusy(true);
    try {
      await api.joinAppWaitlist({
        contact,
        app: "qyka",
        name,
        city,
        role: draft.role as Role,
        ...(draft.platform ? { platform: draft.platform } : {}),
      });
      const done = { name: name.split(" ")[0], role: draft.role as Role };
      writeJson(JOINED_KEY, done);
      writeJson(DRAFT_KEY, null);
      setJoined(done);
      refreshWaitlistStats();
    } catch (err) {
      // A 422 means the server didn't accept the phone/email; anything else is the connection.
      setErrors(String(err).includes("422") ? { contact: w.errContact } : { send: w.errSend });
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    writeJson(JOINED_KEY, null);
    setJoined(null);
    setDraft({ ...EMPTY, platform: draft.platform });
  }

  const showCount = stats && stats.total >= SHOW_COUNT_FROM;

  return (
    <section id={WAITLIST_ID} className="relative mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-24">
      <div className="grid items-start gap-10 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
        {/* What it is, how to join, where people are waiting, who to ask */}
        <Reveal y={24}>
          <Eyebrow>{w.eyebrow}</Eyebrow>
          <h2 className="mt-2 font-display text-[clamp(2.1rem,4.6vw,3.4rem)] font-extrabold leading-[1.05] tracking-[-0.03em] text-balance text-ink">
            {w.title}
          </h2>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted">{w.sub}</p>

          {showCount ? (
            <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#FBE7D5] px-4 py-2 font-display text-sm font-bold text-brand-orange-dark">
              <span className="relative flex h-2.5 w-2.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-orange opacity-60 motion-reduce:hidden" />
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-orange-dark" />
              </span>
              {w.waiting(stats.total)}
            </p>
          ) : null}

          <h3 className="mt-10 font-display text-xl font-extrabold text-ink">{w.stepsTitle}</h3>
          <ol className="mt-4 grid gap-4">
            {w.steps.map((s, i) => (
              <li key={i} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-orange font-display text-lg font-extrabold text-[#1A1A1A]">
                  {i + 1}
                </span>
                <div>
                  <p className="font-display font-bold text-ink">{s.title}</p>
                  <p className="text-sm leading-relaxed text-muted">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>

          {stats && stats.cities.length > 0 ? (
            <div className="mt-10">
              <h3 className="font-display text-xl font-extrabold text-ink">{w.citiesTitle}</h3>
              <ul className="mt-3 flex flex-wrap gap-2">
                {stats.cities.map((c) => (
                  <li key={c.city} className="rounded-full border border-line bg-surface px-4 py-1.5 text-sm font-semibold text-ink shadow-sm">
                    {c.city} <span className="tabular-nums text-muted">· {c.count.toLocaleString("en-NG")}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="mt-10 rounded-3xl border border-line bg-surface p-5 shadow-sm">
            <h3 className="font-display text-lg font-extrabold text-ink">{w.contactTitle}</h3>
            <p className="mt-1 text-sm text-muted">{w.contactBody}</p>
            <a href={mailto("Waitlist question")} className="mt-2 inline-block break-all font-semibold text-brand-orange-dark underline-offset-4 hover:underline">
              {CONTACT_EMAIL}
            </a>
          </div>
        </Reveal>

        {/* The form (or, once joined on this device, the confirmation) */}
        <Reveal y={24} delay={0.1}>
          <div id={WAITLIST_FORM_ID} className="scroll-mt-24 rounded-[2rem] bg-[#FBE7D5] p-2 sm:p-3">
            <div className="rounded-[1.6rem] bg-surface p-5 shadow-sm sm:p-8">
              {joined ? (
                <div role="status">
                  <motion.p
                    initial={{ scale: 0.6, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ type: "spring", stiffness: 260, damping: 16 }}
                    className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-orange text-2xl"
                    aria-hidden
                  >
                    ✓
                  </motion.p>
                  <h3 className="mt-5 font-display text-2xl font-extrabold leading-tight text-ink">{w.doneTitle(joined.name)}</h3>
                  <p className="mt-2 text-muted">{w.doneBody}</p>
                  {showCount ? <p className="mt-4 font-display text-sm font-bold text-brand-orange-dark">{w.waiting(stats.total)}</p> : null}
                  <div className="mt-6 rounded-2xl bg-canvas p-4">
                    <p className="text-sm text-ink">{w.next[joined.role].body}</p>
                    <Link
                      href={NEXT_HREF[joined.role]}
                      className="mt-3 inline-flex min-h-[48px] items-center rounded-full bg-brand-orange px-6 font-display font-bold text-[#1A1A1A] shadow-sm transition hover:bg-brand-orange-dark active:scale-[0.98]"
                    >
                      {w.next[joined.role].cta} →
                    </Link>
                  </div>
                  <button type="button" onClick={startOver} className="mt-5 text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
                    {w.again}
                  </button>
                </div>
              ) : (
                <form onSubmit={submit} noValidate className="grid gap-4">
                  <h3 className="font-display text-2xl font-extrabold text-ink">{w.formTitle}</h3>

                  <div>
                    <label htmlFor="wl-name" className={labelClass}>{w.name}</label>
                    <input
                      id="wl-name"
                      autoComplete="name"
                      maxLength={80}
                      value={draft.name}
                      onChange={(e) => update("name", e.target.value)}
                      placeholder={w.namePlaceholder}
                      aria-invalid={!!errors.name}
                      className={inputClass}
                    />
                    {errors.name ? <p className="mt-1 text-sm font-semibold text-red-700">{errors.name}</p> : null}
                  </div>

                  <div>
                    <label htmlFor="wl-contact" className={labelClass}>{w.contact}</label>
                    <input
                      id="wl-contact"
                      autoComplete="on"
                      maxLength={254}
                      value={draft.contact}
                      onChange={(e) => update("contact", e.target.value)}
                      placeholder={w.contactPlaceholder}
                      aria-invalid={!!errors.contact}
                      className={inputClass}
                    />
                    {errors.contact ? <p className="mt-1 text-sm font-semibold text-red-700">{errors.contact}</p> : null}
                  </div>

                  <div>
                    <label htmlFor="wl-city" className={labelClass}>{w.city}</label>
                    <input
                      id="wl-city"
                      autoComplete="address-level2"
                      maxLength={60}
                      value={draft.city}
                      onChange={(e) => update("city", e.target.value)}
                      placeholder={w.cityPlaceholder}
                      aria-invalid={!!errors.city}
                      className={inputClass}
                    />
                    {errors.city ? <p className="mt-1 text-sm font-semibold text-red-700">{errors.city}</p> : null}
                  </div>

                  <fieldset>
                    <legend className={labelClass}>{w.role}</legend>
                    <div id="wl-role" tabIndex={-1} className="grid gap-2 sm:grid-cols-3">
                      {(["customer", "agent", "rider"] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          aria-pressed={draft.role === r}
                          onClick={() => update("role", r)}
                          className={
                            "min-h-[48px] rounded-2xl border px-3 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark " +
                            (draft.role === r ? "border-ink bg-ink text-white" : "border-line-strong bg-canvas text-ink hover:bg-[#FBE7D5]")
                          }
                        >
                          {w.roles[r]}
                        </button>
                      ))}
                    </div>
                    {errors.role ? <p className="mt-1 text-sm font-semibold text-red-700">{errors.role}</p> : null}
                  </fieldset>

                  <fieldset className="flex flex-wrap items-center gap-2">
                    <legend className="sr-only">{w.phone}</legend>
                    <span aria-hidden className="mr-1 text-sm font-semibold text-muted">{w.phone}</span>
                    {(["android", "ios"] as const).map((p) => (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={draft.platform === p}
                        onClick={() => update("platform", p)}
                        className={
                          "rounded-full px-4 py-1.5 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark " +
                          (draft.platform === p ? "bg-ink text-white" : "bg-canvas text-ink hover:bg-[#FBE7D5]")
                        }
                      >
                        {p === "android" ? w.android : w.iphone}
                      </button>
                    ))}
                  </fieldset>

                  {errors.send ? <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-600">{errors.send}</p> : null}

                  <button
                    type="submit"
                    disabled={busy}
                    className="mt-1 inline-flex min-h-[52px] w-full items-center justify-center rounded-2xl bg-brand-orange px-6 font-display text-lg font-bold text-[#1A1A1A] shadow-sm transition hover:bg-brand-orange-dark active:scale-[0.98] disabled:opacity-60"
                  >
                    {busy ? w.busy : `${w.button} →`}
                  </button>
                  <p aria-live="polite" className="min-h-[1.25rem] text-center text-xs text-muted">
                    {typedSomething ? w.saved : ""}
                  </p>
                </form>
              )}
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

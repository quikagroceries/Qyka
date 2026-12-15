"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

import { api } from "@/lib/api";
import { useT } from "@/lib/locale";
import { CONTACT_EMAIL, mailto } from "@/lib/contact";
import type { Platform } from "@/lib/appLinks";
import { refreshWaitlistStats, useWaitlistStats } from "@/lib/useWaitlistStats";
import { guessPlatform } from "@/components/marketing/LaunchSlip";
import { Reveal } from "@/components/marketing/motion";
import Eyebrow from "@/components/marketing/Eyebrow";
import { HandInput, PAPER, Written } from "@/components/marketing/paper";
import { Tilt } from "@/components/marketing/craft";

export const WAITLIST_ID = "waitlist";
/** The form card itself: on phones it sits below the explanation, so buttons jump straight here. */
export const WAITLIST_FORM_ID = "waitlist-form";

/** Every "Join the waitlist" button on the site lands here: the form scrolls into view with the cursor in the first
 *  box, and when the button was a "coming soon" store button, that phone is already picked. */
export const WAITLIST_EVENT = "qyka:waitlist";
export function goToWaitlist(platform?: Platform) {
  window.dispatchEvent(new CustomEvent(WAITLIST_EVENT, { detail: { platform } }));
  document.getElementById(WAITLIST_FORM_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
  // After the smooth scroll has started, so focusing doesn't jump the page.
  window.setTimeout(() => document.getElementById("wl-name")?.focus({ preventScroll: true }), 600);
}

/** Below this many sign-ups the public counter stays hidden: "4 people are waiting" works against us. */
export const SHOW_COUNT_FROM = 50;

type Role = "customer" | "agent" | "rider";
type Draft = { name: string; contact: string; city: string; role: Role | ""; platform: Platform | "" };

const EMPTY: Draft = { name: "", contact: "", city: "", role: "", platform: "" };
// What they've typed so far, kept on this device so they can stop and finish later.
const DRAFT_KEY = "qyka_waitlist_draft";
// Who already joined from this device, so coming back shows their confirmation, not an empty form.
const JOINED_KEY = "qyka_waitlist_joined";

// After joining, everyone is shown what the app will do for them: Qyka is used in the app, not on the website.
const NEXT_HREF = "/#get-app";

// Small printed labels above each handwritten line (one 36px row of the slip each).
const labelClass = "block text-[0.8rem] font-semibold leading-[36px] text-muted";
const errClass = "-mt-1 mb-1 text-sm font-semibold text-red-700";

/** One of the three roles: a card on the slip, ticked by hand when chosen. */
function RoleCard({ on, label, art, onPress }: { on: boolean; label: string; art: string; onPress: () => void }) {
  const still = useReducedMotion();
  return (
    <motion.button
      type="button"
      aria-pressed={on}
      onClick={onPress}
      whileTap={still ? undefined : { scale: 0.97 }}
      className={
        "relative flex min-h-[76px] flex-1 flex-col items-start justify-between gap-1 rounded-2xl border-2 px-3 pb-2 pt-2.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark " +
        (on
          ? "border-brand-orange bg-[#FBE7D5] shadow-[0_3px_0_#D9702F]"
          : "border-ink/15 bg-white shadow-[0_3px_0_rgba(33,26,20,0.12)] hover:-translate-y-0.5 hover:border-ink/30")
      }
    >
      <span aria-hidden className="text-xl leading-none">{art}</span>
      <span className="font-hand text-[1.1rem] font-bold leading-none text-ink sm:text-[1.3rem]">{label}</span>
      <span className="absolute right-2.5 top-2.5 h-[18px] w-[18px] rotate-[-2deg] rounded-[3px] border-[1.5px] border-ink/60 bg-white">
        {on ? (
          <svg viewBox="0 0 24 24" className="absolute -left-1 -top-2 h-7 w-7" aria-hidden>
            <motion.path
              d="M3 13.5c2.5 1.8 4.4 3.9 6 6.5C12 12.5 16.5 6.6 22 2.5"
              fill="none"
              stroke="#D9702F"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              initial={still ? false : { pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
            />
          </svg>
        ) : null}
      </span>
    </motion.button>
  );
}

const ROLE_ART: Record<Role, string> = { customer: "🧺", agent: "🛒", rider: "🛵" };

/**
 * The founding member's pass: a market ticket with notched sides and a tear line, filled in with the name and
 * city they're typing into the form, and their place in line once the public count shows.
 */
function FoundingPass({ name, city, place }: { name: string; city: string; place: number | null }) {
  const p = useT().waitlist.pass;
  const notch = "radial-gradient(circle at 0 50%, transparent 13px, #000 13.5px) left / 51% 100% no-repeat, radial-gradient(circle at 100% 50%, transparent 13px, #000 13.5px) right / 51% 100% no-repeat";
  return (
    <Tilt className="mt-8 max-w-md" max={7}>
      <div
        className="relative overflow-hidden rounded-2xl bg-[#2C4C32] text-[#FFF6EA] shadow-[0_22px_40px_-22px_rgba(44,76,50,0.8)]"
        style={{ mask: notch, WebkitMask: notch }}
      >
        <div aria-hidden className="absolute inset-0" style={{ backgroundImage: "url(/images/market-map-grid.jpg)", backgroundSize: "cover", backgroundPosition: "center" }} />
        <div className="relative flex">
          <div className="min-w-0 flex-1 px-6 py-5">
            <p className="font-display text-xs font-bold text-brand-orange">{p.title}</p>
            <p className="mt-1 truncate font-hand text-[2rem] font-bold leading-tight">{name.trim() || p.yourName}</p>
            <p className="mt-0.5 truncate text-sm text-[#FFF6EA]/75">{city.trim() || p.yourCity}</p>
          </div>
          {/* the tear line, and the stub */}
          <div className="relative flex w-28 shrink-0 flex-col items-center justify-center border-l-2 border-dashed border-[#FFF6EA]/35 px-3 text-center">
            <span aria-hidden className="grid h-11 w-11 place-items-center rounded-full bg-brand-orange font-display text-lg font-extrabold text-[#1A1A1A]">Q</span>
            {place ? <span className="mt-2 font-display text-xs font-extrabold tabular-nums">{p.place(place)}</span> : null}
          </div>
        </div>
      </div>
    </Tilt>
  );
}

// The slip, with a ticket's notches cut into both sides as well as the torn top.
const NOTCH = "radial-gradient(circle at 0 58%, transparent 12px, #000 12.5px) left / 51% 100% no-repeat, radial-gradient(circle at 100% 58%, transparent 12px, #000 12.5px) right / 51% 100% no-repeat";
const SLIP: React.CSSProperties = {
  ...PAPER,
  maskImage: undefined,
  WebkitMaskImage: undefined,
  maskSize: undefined,
  WebkitMaskSize: undefined,
  mask: `radial-gradient(circle at 8px 0, transparent 7px, #000 7.5px) 0 0 / 16px 100% repeat-x, ${NOTCH}`,
  maskComposite: "intersect, add, add",
  WebkitMask: `radial-gradient(circle at 8px 0, transparent 7px, #000 7.5px) 0 0 / 16px 100% repeat-x, ${NOTCH}`,
  WebkitMaskComposite: "source-in, source-over, source-over",
};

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
  const paper = useRef<HTMLDivElement>(null);
  const seen = useInView(paper, { once: true, amount: 0.3 });

  // Restore after hydration (the server has no localStorage).
  useEffect(() => {
    const saved = readJson<Draft>(DRAFT_KEY);
    const guess = guessPlatform();
    // Coming from For agents / For riders (?role=agent): start with that role picked.
    const asked = new URLSearchParams(window.location.search).get("role");
    const role = asked === "agent" || asked === "rider" ? (asked as Role) : null;
    setDraft({ ...EMPTY, platform: guess ?? "", ...(saved || {}), ...(role ? { role } : {}) });
    setJoined(readJson(JOINED_KEY));
  }, []);

  // A store button elsewhere on the page said which phone they have.
  useEffect(() => {
    const onGo = (e: Event) => {
      const p = (e as CustomEvent<{ platform?: Platform }>).detail?.platform;
      if (p) setDraft((d) => { const next = { ...d, platform: p }; writeJson(DRAFT_KEY, next); return next; });
    };
    window.addEventListener(WAITLIST_EVENT, onGo);
    return () => window.removeEventListener(WAITLIST_EVENT, onGo);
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
    <section id={WAITLIST_ID} className="relative scroll-mt-24 bg-[#EFECE4]">
      {/* the market pattern, faint enough that the form stays crisp; faded into the page at top and bottom */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.22] mix-blend-multiply"
        style={{
          backgroundImage: "url(/images/market-pattern-tile.jpg)",
          backgroundSize: "672px auto",
          maskImage: "linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 12%, #000 88%, transparent)",
        }}
      />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-canvas to-transparent" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-canvas to-transparent" />
      <div className="relative mx-auto grid max-w-6xl items-start gap-10 px-4 py-16 sm:px-6 sm:py-28 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
        {/* What it is, how to join, where people are waiting, who to ask */}
        <Reveal y={24}>
          <Eyebrow>{w.eyebrow}</Eyebrow>
          <h2 className="mt-2 font-display text-[clamp(2.1rem,4.6vw,3.4rem)] font-extrabold leading-[1.05] tracking-[-0.03em] text-balance text-ink">
            {w.title}
          </h2>
          <p className="mt-4 max-w-xl text-lg leading-relaxed text-muted">{w.sub}</p>

          <FoundingPass name={draft.name} city={draft.city} place={showCount ? stats.total + 1 : null} />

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
          <div id={WAITLIST_FORM_ID} className="scroll-mt-24 lg:rotate-[0.7deg]">
            {/* The waitlist, written on a market list slip like "Tell me when it's out". */}
            {showCount ? (
              <p className="relative z-10 mx-auto -mb-4 flex w-fit items-center gap-2 rounded-full bg-white px-4 py-2 font-display text-sm font-bold text-ink shadow-md ring-1 ring-line">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-green opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-green" />
                </span>
                {w.waiting(stats.total)}
              </p>
            ) : null}
            <div className="drop-shadow-[0_22px_30px_rgba(120,70,30,0.22)]">
            <div ref={paper} className="relative bg-white pb-8 pl-14 pr-6 pt-10 sm:pr-10" style={SLIP}>
              {/* terracotta band along the torn top edge */}
              <span aria-hidden className="absolute inset-x-0 top-0 h-[10px] bg-brand-orange" />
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
                      href={NEXT_HREF}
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
                <form onSubmit={submit} noValidate>
                  <h3 className="font-hand text-[2.1rem] font-bold leading-[36px] text-ink">
                    <Written text={w.formTitle} go={seen} perChar={0.045} />
                  </h3>

                  <label htmlFor="wl-name" className={labelClass}>{w.name}</label>
                  <HandInput
                    id="wl-name"
                    autoComplete="name"
                    maxLength={80}
                    value={draft.name}
                    onChange={(v) => update("name", v)}
                    placeholder={w.namePlaceholder}
                    aria-invalid={!!errors.name}
                  />
                  {errors.name ? <p className={errClass}>{errors.name}</p> : null}

                  <label htmlFor="wl-contact" className={labelClass}>{w.contact}</label>
                  <HandInput
                    id="wl-contact"
                    autoComplete="on"
                    maxLength={254}
                    value={draft.contact}
                    onChange={(v) => update("contact", v)}
                    placeholder={w.contactPlaceholder}
                    aria-invalid={!!errors.contact}
                  />
                  {errors.contact ? <p className={errClass}>{errors.contact}</p> : null}

                  <label htmlFor="wl-city" className={labelClass}>{w.city}</label>
                  <HandInput
                    id="wl-city"
                    autoComplete="address-level2"
                    maxLength={60}
                    value={draft.city}
                    onChange={(v) => update("city", v)}
                    placeholder={w.cityPlaceholder}
                    aria-invalid={!!errors.city}
                  />
                  {errors.city ? <p className={errClass}>{errors.city}</p> : null}

                  <fieldset>
                    <legend className={labelClass}>{w.role}</legend>
                    <div id="wl-role" tabIndex={-1} className="mb-2 grid grid-cols-3 gap-2">
                      {(["customer", "agent", "rider"] as const).map((r) => (
                        <RoleCard key={r} on={draft.role === r} label={w.roles[r]} art={ROLE_ART[r]} onPress={() => update("role", r)} />
                      ))}
                    </div>
                    {errors.role ? <p className={errClass}>{errors.role}</p> : null}
                  </fieldset>

                  <fieldset className="flex min-h-[72px] flex-wrap items-center gap-2">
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

                  {errors.send ? <p role="alert" className="mb-3 rounded-2xl bg-red-50 px-4 py-3 text-sm text-red-600">{errors.send}</p> : null}

                  <motion.button
                    type="submit"
                    disabled={busy}
                    whileTap={{ scale: 0.97 }}
                    className="inline-flex min-h-[52px] items-center rounded-full bg-brand-orange px-8 font-display text-base font-bold text-[#1A1A1A] shadow-sm transition hover:bg-brand-orange-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark active:scale-[0.98] disabled:opacity-60"
                  >
                    {busy ? w.busy : draft.role ? w.buttonFor[draft.role] : w.button}
                  </motion.button>
                  <p aria-live="polite" className="mt-3 min-h-[1.25rem] text-xs text-muted">
                    {typedSomething ? w.saved : ""}
                  </p>
                </form>
              )}
            </div>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

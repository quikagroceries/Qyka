"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { WordReveal } from "@/components/marketing/anim";
import conversation from "@/assets/illustrations/agent-customer-conversation.webp";

/*
 * The top of the help page, on warm peach with a sun and a dotted route ("we find the way"): how can we help, a big search that answers as
 * you type (pick a question and the page takes you to it, already open), a few popular questions, a way to a real
 * person, and the two people talking over a list.
 */

export type HelpQuestion = { id: string; q: string; a: string; group: string };

export const questionId = (q: string) =>
  "q-" + q.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60);

// the dotted route across the hero, in its 1200 x 600 drawing
const ROUTE = "M120 520 C 320 600, 460 470, 600 500 S 800 600, 860 470 S 900 300, 980 250";

const norm = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function HelpHero({
  questions,
  query,
  setQuery,
  onPick,
}: {
  questions: HelpQuestion[];
  query: string;
  setQuery: (v: string) => void;
  onPick: (id: string) => void;
}) {
  const still = !!useReducedMotion();
  const [focused, setFocused] = useState(false);
  const box = useRef<HTMLInputElement>(null);
  const words = norm(query).split(/\s+/).filter((w) => w.length >= 2);
  const matches = useMemo(
    () => (words.length ? questions.filter((x) => words.every((w) => norm(`${x.q} ${x.a} ${x.group}`).includes(w))).slice(0, 5) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [query, questions],
  );
  // the first question of each topic, as quick links
  const popular = useMemo(() => {
    const seen = new Set<string>();
    return questions.filter((x) => (seen.has(x.group) ? false : (seen.add(x.group), true))).slice(0, 4);
  }, [questions]);
  const open = focused && query.trim().length > 0;

  const pick = (id: string) => {
    setFocused(false);
    box.current?.blur();
    onPick(id);
  };

  return (
    // it runs up under the (see-through) header, like the other pages' heroes
    <section className="relative -mt-16 overflow-hidden pt-16 sm:-mt-[72px] sm:pt-[72px]" data-nav-tone="cream">
      {/* warm peach, a soft sun rising behind the two people, the street map showing through only on that side, and a
          dotted route that wanders from the search over to them: we find the way for you */}
      <div aria-hidden className="absolute inset-0 bg-[linear-gradient(160deg,#FFF6EA_0%,#FDE6CF_55%,#F9D7B6_100%)]" />
      <div
        aria-hidden
        className="absolute inset-0 opacity-[0.55] mix-blend-multiply"
        style={{
          backgroundImage: "url(/images/map-light.jpg)",
          backgroundSize: "cover",
          backgroundPosition: "center",
          maskImage: "radial-gradient(ellipse 60% 75% at 78% 50%, #000 25%, transparent 75%)",
          WebkitMaskImage: "radial-gradient(ellipse 60% 75% at 78% 50%, #000 25%, transparent 75%)",
        }}
      />
      <div aria-hidden className="absolute right-[-12%] top-1/2 hidden h-[52rem] w-[52rem] -translate-y-1/2 rounded-full bg-[radial-gradient(circle,rgba(244,140,60,0.32)_0%,rgba(244,140,60,0.12)_40%,transparent_68%)] lg:block" />
      <svg aria-hidden viewBox="0 0 1200 600" preserveAspectRatio="none" className="absolute inset-0 hidden h-full w-full lg:block">
        {/* the dots stay dotted; a solid line drawn in the mask reveals them from the search to the people */}
        <defs>
          <mask id="help-route-reveal" maskUnits="userSpaceOnUse">
            <motion.path
              d={ROUTE}
              fill="none"
              stroke="#fff"
              strokeWidth="24"
              initial={{ pathLength: still ? 1 : 0 }}
              animate={{ pathLength: 1 }}
              transition={{ duration: 1.8, delay: 0.5, ease: "easeInOut" }}
            />
          </mask>
        </defs>
        <path d={ROUTE} mask="url(#help-route-reveal)" fill="none" stroke="#E07A2E" strokeOpacity="0.6" strokeWidth="4" strokeDasharray="0.5 14" strokeLinecap="round" />
        <circle cx="980" cy="250" r="7" fill="#E07A2E" fillOpacity="0.7" />
      </svg>
      {/* a gentle wave into the next band (the deeper cream of Browse topics), so there is no hard seam */}
      <svg aria-hidden viewBox="0 0 1440 80" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-10 w-full sm:h-16">
        <path d="M0 48 C 240 10, 480 80, 720 46 S 1200 12, 1440 40 V80 H0 Z" fill="rgb(var(--canvas-deep))" />
      </svg>

      <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-16 pt-12 sm:px-6 sm:pb-24 sm:pt-16 lg:grid-cols-[1.15fr_0.85fr] lg:gap-6">
        <div>
          <p className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-brand-orange-dark">Help centre</p>
          <h1 className="mt-3 font-display text-[clamp(2.8rem,6.2vw,5rem)] font-extrabold leading-[0.98] tracking-[-0.035em] text-ink">
            <WordReveal text="How can we" />{" "}
            <span className="relative inline-block text-brand-orange-dark">
              <WordReveal text="help?" delay={0.2} />
              <svg aria-hidden viewBox="0 0 300 20" preserveAspectRatio="none" className="absolute -bottom-1.5 left-0 h-3 w-full text-brand-orange">
                <motion.path
                  d="M4 14 C 80 4, 180 4, 296 10"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="6"
                  strokeLinecap="round"
                  initial={{ pathLength: still ? 1 : 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.8, delay: 0.7, ease: "easeOut" }}
                />
              </svg>
            </span>
          </h1>
          <p className="mt-5 max-w-lg text-lg leading-relaxed text-ink/70">Orders, payments, agents and riders, answered. And when you&apos;d rather ask, a real person replies.</p>

          {/* search, answering as you type */}
          <div className="relative mt-8 max-w-xl">
            <label className="flex items-center gap-3 rounded-full bg-white py-2 pl-5 pr-2 shadow-[0_20px_40px_-22px_rgba(90,60,30,0.6)] ring-1 ring-[#EBD7C3] transition focus-within:ring-2 focus-within:ring-brand-orange">
              <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-brand-orange-dark" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
                <circle cx="11" cy="11" r="6.5" />
                <path d="m16 16 4 4" strokeLinecap="round" />
              </svg>
              <input
                ref={box}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => setFocused(true)}
                onBlur={() => setTimeout(() => setFocused(false), 150)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && matches[0]) pick(matches[0].id);
                  if (e.key === "Escape") box.current?.blur();
                }}
                placeholder="Search: deposit, delivery, riders…"
                aria-label="Search help"
                className="min-w-0 flex-1 bg-transparent py-2.5 text-[1.02rem] text-ink placeholder:text-faint focus:outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {query ? (
                <button type="button" onClick={() => setQuery("")} aria-label="Clear" className="grid h-10 w-10 place-items-center rounded-full text-faint hover:bg-sunken hover:text-ink">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" /></svg>
                </button>
              ) : null}
            </label>
            <AnimatePresence>
              {open ? (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.15 }}
                  className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-3xl bg-white p-2 shadow-[0_24px_48px_-20px_rgba(60,40,20,0.5)] ring-1 ring-line"
                >
                  {matches.length ? (
                    <ul>
                      {matches.map((m) => (
                        <li key={m.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => pick(m.id)}
                            className="flex w-full items-start gap-3 rounded-2xl px-3 py-2.5 text-left transition hover:bg-[#FBE7D5]"
                          >
                            <span className="mt-0.5 rounded-full bg-sunken px-2 py-0.5 text-[0.68rem] font-bold uppercase tracking-wide text-muted">{m.group}</span>
                            <span className="font-display font-bold text-ink">{m.q}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <div className="px-3 py-3 text-sm text-muted">
                      No answer for that yet.{" "}
                      <a href="#contact" onMouseDown={(e) => e.preventDefault()} className="font-bold text-brand-orange-dark hover:underline">
                        Ask a real person →
                      </a>
                    </div>
                  )}
                </motion.div>
              ) : null}
            </AnimatePresence>
          </div>

          {/* popular questions, and a person */}
          <p className="mt-5 max-w-xl text-sm leading-7 text-ink/60">
            <span className="font-bold text-ink/70">Popular: </span>
            {popular.map((p, i) => (
              <span key={p.id}>
                <button type="button" onClick={() => pick(p.id)} className="font-semibold text-ink underline decoration-ink/25 underline-offset-4 transition hover:text-brand-orange-dark hover:decoration-brand-orange">
                  {p.q}
                </button>
                {i < popular.length - 1 ? <span className="mx-2 text-ink/30">·</span> : null}
              </span>
            ))}
          </p>
          <a href="#contact" className="mt-4 inline-flex items-center gap-2 font-display font-bold text-brand-orange-dark hover:underline">
            Prefer a person? Talk to us
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M12 5v14M6 13l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </a>
        </div>

        {/* two people sorting out a list together */}
        <motion.div
          initial={still ? false : { opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6, delay: 0.2 }}
          className="relative mx-auto hidden w-full max-w-[26rem] lg:block"
        >
          <div className="relative aspect-square overflow-hidden rounded-full bg-[#FFF8EE] shadow-[0_30px_60px_-30px_rgba(90,60,30,0.55)] ring-8 ring-white/80">
            <Image src={conversation} alt="A Qyka agent and a customer going through a list together" fill priority sizes="416px" className="object-contain p-10" />
          </div>
        </motion.div>
      </div>
    </section>
  );
}

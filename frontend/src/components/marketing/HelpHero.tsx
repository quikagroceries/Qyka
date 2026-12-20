"use client";

import { useMemo, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { WordReveal } from "@/components/marketing/anim";
import { Reveal } from "@/components/marketing/motion";
import stalls from "@/assets/illustrations/landing/hero/stalls.webp";
import front from "@/assets/illustrations/landing/hero/front.webp";
import back from "@/assets/illustrations/landing/hero/back.webp";
import cloud1 from "@/assets/illustrations/landing/hero/cloud-1.webp";
import cloud3 from "@/assets/illustrations/landing/hero/cloud-3.webp";
import agentWave from "@/assets/illustrations/landing/hero/agent-wave.webp";
import shopper from "@/assets/illustrations/landing/hero/shopper-qyka.webp";
import chat from "@/assets/illustrations/landing/icon-chat.webp";

/*
 * The top of the help page, in the same family as the home and Earn pages: the morning sky with its sun and drifting
 * clouds, a centred "How can we help?", a big search that answers as you type (pick a question and the page takes you
 * to it, already open), the popular questions as buttons, a way to a real person, and the market street along the
 * bottom, where the agent waves to a shopper in the road. The street uses the same layers as the other heroes, so it
 * changes with them.
 */

export type HelpQuestion = { id: string; q: string; a: string; group: string };

export const questionId = (q: string) =>
  "q-" + q.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 60);

// the dotted route across the hero, in its 1200 x 600 drawing
const ROUTE = "M120 520 C 320 600, 460 470, 600 520 S 760 560, 820 540";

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
    <section
      data-nav-tone="light"
      className="relative -mt-16 overflow-hidden pt-16 sm:-mt-[72px] sm:pt-[72px]"
      style={{ background: "linear-gradient(to bottom, #FFF6EA 0%, #FDEEDC 50%, #F8DCC0 100%)" }}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute right-[6%] top-[6%] h-16 w-16 rounded-full bg-[#F7C59F] shadow-[0_0_0_18px_rgba(247,197,159,0.35),0_0_0_40px_rgba(247,197,159,0.15)] sm:right-[12%] sm:top-[14%] sm:h-28 sm:w-28" />
        {[{ src: cloud1, top: "10%", w: "clamp(80px,12vw,200px)", d: 100, delay: -30 }, { src: cloud3, top: "4%", w: "clamp(60px,7vw,130px)", d: 120, delay: -80 }].map((c, i) => (
          <div key={i} className="qyka-motion absolute left-0" style={{ top: c.top, width: c.w, animation: `qyka-drift ${c.d}s linear ${c.delay}s infinite` }}>
            <Image src={c.src} alt="" sizes="200px" className="h-auto w-full" />
          </div>
        ))}
      </div>

      <div className="relative z-10 mx-auto max-w-4xl px-4 pt-10 text-center sm:px-6 sm:pt-14">
        <Reveal y={10}>
          {/* the page's tag, like the Earn pages' ID tags: the chat bubbles, and what this page is */}
          <span className="inline-flex items-center gap-2.5 rounded-full bg-brand-orange p-1 pr-4 text-[#1A1A1A] shadow-[0_10px_24px_-14px_rgba(60,40,20,0.55)]">
            <span className="grid h-8 w-8 place-items-center rounded-full bg-white">
              <Image src={chat} alt="" sizes="24px" className="h-auto w-5" />
            </span>
            <span className="font-display text-xs font-extrabold uppercase tracking-[0.16em]">Help centre</span>
            <span aria-hidden className="h-3.5 w-px bg-[#1A1A1A]/25" />
            <span className="font-display text-sm font-bold">Real people reply</span>
          </span>
        </Reveal>
        <h1 className="mt-5 font-display text-[clamp(2.5rem,6.4vw,5.2rem)] font-extrabold leading-[0.98] tracking-[-0.035em] text-ink">
          <WordReveal text="How can we" />{" "}
          <span className="relative inline-block text-brand-orange-dark">
            <WordReveal text="help?" delay={0.2} />
            <svg aria-hidden viewBox="0 0 300 20" preserveAspectRatio="none" className="absolute -bottom-1.5 left-0 h-3 w-full text-brand-orange">
              <motion.path
                d="M4 14 C 80 4, 180 4, 296 10"
                fill="none"
                stroke="currentColor"
                strokeWidth="5"
                strokeLinecap="round"
                initial={{ pathLength: still ? 1 : 0 }}
                animate={{ pathLength: 1 }}
                transition={{ duration: 0.8, delay: 0.7, ease: "easeOut" }}
              />
            </svg>
          </span>
        </h1>
        <Reveal y={16} delay={0.3}>
          <p className="mx-auto mt-6 max-w-2xl text-balance text-lg leading-relaxed text-ink/70 sm:text-xl">
            Orders, payments, agents and riders, answered. And when you&apos;d rather ask, a real person replies.
          </p>
        </Reveal>

          {/* search, answering as you type */}
          <div className="relative mx-auto mt-8 max-w-2xl text-left">
            <label className="flex items-center gap-3 rounded-full bg-white py-2.5 pl-6 pr-2.5 shadow-[0_20px_40px_-22px_rgba(90,60,30,0.6)] ring-1 ring-[#EBD7C3] transition focus-within:ring-2 focus-within:ring-brand-orange">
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
                placeholder="Search: payment, delivery, riders…"
                aria-label="Search help"
                className="min-w-0 flex-1 bg-transparent py-2.5 text-lg text-ink placeholder:text-faint focus:outline-none [&::-webkit-search-cancel-button]:hidden"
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
                  className="absolute inset-x-0 top-full z-30 mt-2 overflow-hidden rounded-3xl bg-white p-2 shadow-[0_24px_48px_-20px_rgba(60,40,20,0.5)] ring-1 ring-line"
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

          {/* the popular questions, then a person */}
          <div className="mx-auto mt-5 flex flex-wrap justify-center gap-2">
            {popular.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => pick(p.id)}
                className="inline-flex min-h-[40px] items-center rounded-full bg-white/70 px-4 text-sm font-semibold text-ink ring-1 ring-[#EBD7C3] transition hover:bg-white hover:ring-brand-orange"
              >
                {p.q}
              </button>
            ))}
          </div>
          <a href="#contact" className="mt-5 inline-flex items-center gap-2 font-display font-bold text-brand-orange-dark hover:underline">
            Prefer a person? Talk to us
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M12 5v14M6 13l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
          </a>
      </div>

      {/* the market street, the same layers as the other heroes, with the agent waving to a shopper in the road */}
      <div aria-hidden className="pointer-events-none relative mt-2 flex justify-center sm:-mt-[3vw]">
        <div className="relative aspect-[3/1] w-[250vw] shrink-0 sm:w-[max(100vw,1400px)]">
          <div className="absolute inset-x-0 top-[-14%] h-full"><Image src={back} alt="" sizes="100vw" className="h-full w-full object-cover opacity-90" /></div>
          <div className="absolute inset-0"><Image src={stalls} alt="" priority sizes="100vw" className="h-full w-full object-cover" /></div>
          <div className="absolute bottom-[9%] left-[43.5%] w-[7.6%]"><Image src={agentWave} alt="" sizes="140px" className="h-auto w-full" /></div>
          <div className="absolute bottom-[9%] left-[50.5%] w-[6.8%]"><Image src={shopper} alt="" sizes="120px" className="h-auto w-full" /></div>
          <div className="absolute inset-0"><Image src={front} alt="" sizes="100vw" className="h-full w-full object-cover" /></div>
        </div>
      </div>
    </section>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { useT } from "@/lib/locale";
import { SectionHeadInline } from "@/components/marketing/SectionHead";

import conversation from "@/assets/illustrations/agent-customer-conversation.webp";


/*
 * Questions, answered, as a market notice board: every question a paper note pinned up, slightly askew, with its
 * topic and number. Open one and it straightens, lifts off the board and unfolds its answer. On the left: a search
 * that narrows the board as you type, the topics with how many notes each has, and a way to ask a real person.
 */

// Pushpin colours, taken in turn, so the board looks pinned by hand.
const PINS = ["#E8644A", "#5B7F3A", "#EE9A5A", "#2F5236"];
// A little tilt for each note, taken in turn.
const TILTS = [-0.8, 0.6, -0.4, 0.9, -0.6, 0.3];

const norm = (v: string) => v.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function Pin({ colour, on }: { colour: string; on: boolean }) {
  return (
    <span aria-hidden className="absolute -top-2.5 left-1/2 -translate-x-1/2">
      <span
        className="block h-5 w-5 rounded-full shadow-[0_3px_4px_rgba(0,0,0,0.3),inset_-2px_-3px_0_rgba(0,0,0,0.18),inset_2px_2px_0_rgba(255,255,255,0.35)] transition-colors duration-300"
        style={{ background: on ? "#D9702F" : colour }}
      />
    </span>
  );
}

function SearchIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-faint" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 4 4" strokeLinecap="round" />
    </svg>
  );
}

// (`caption` was the line for the rider who used to ride through here.)
export default function FaqSection(_props: { caption: string }) {
  const t = useT();
  const faq = t.faq;
  const still = !!useReducedMotion();
  const all = faq.categories[0];
  const [category, setCategory] = useState(all);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState<string | null>(faq.items[0]?.q ?? null);

  // Number every question once, so a note keeps its number whatever is filtered.
  const numbered = faq.items.map((it, i) => ({ ...it, n: i + 1 }));
  const words = norm(query).split(/\s+/).filter((w) => w.length >= 2);
  const items = numbered.filter(
    (it) =>
      (category === all || it.category === category) &&
      words.every((w) => norm(`${it.q} ${it.a} ${it.category}`).includes(w)),
  );
  const count = (c: string) => (c === all ? faq.items.length : faq.items.filter((it) => it.category === c).length);

  return (
    <section id="faq" className="relative scroll-mt-24">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 pb-20 pt-16 sm:px-6 sm:pb-24 sm:pt-24 lg:grid-cols-[0.8fr_1.2fr] lg:gap-14">
        {/* the heading, the search, the topics, and a person to ask */}
        <div>
          <SectionHeadInline eyebrow={faq.eyebrow} title={faq.title} />
          <p className="mt-3 text-lg text-muted">{faq.lede}</p>

          <label className="mt-7 flex items-center gap-2.5 rounded-full border-2 border-line bg-surface px-4 py-3 transition focus-within:border-brand-orange">
            <SearchIcon />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={faq.search}
              aria-label={faq.search}
              className="min-w-0 flex-1 bg-transparent text-[0.95rem] text-ink placeholder:text-faint focus:outline-none"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear" className="grid h-6 w-6 place-items-center rounded-full text-faint hover:bg-sunken hover:text-ink">
                <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" /></svg>
              </button>
            ) : null}
          </label>

          <p className="mt-7 font-display text-xs font-extrabold uppercase tracking-[0.18em] text-faint">{faq.topics}</p>
          <ul className="mt-2 flex flex-wrap gap-2 lg:flex-col lg:gap-1">
            {faq.categories.map((c) => {
              const on = category === c;
              return (
                <li key={c}>
                  <button
                    type="button"
                    onClick={() => setCategory(c)}
                    aria-pressed={on}
                    className={
                      "flex items-center gap-3 rounded-full px-4 py-2 text-left font-display text-sm font-bold transition lg:w-full lg:rounded-xl lg:py-2.5 " +
                      (on ? "bg-ink text-[#FFF6EA]" : "bg-surface/70 text-ink hover:bg-surface lg:bg-transparent lg:hover:bg-surface/70")
                    }
                  >
                    <span className="flex-1">{c}</span>
                    <span className={"rounded-full px-2 py-0.5 text-xs tabular-nums " + (on ? "bg-brand-orange text-[#1A1A1A]" : "bg-sunken text-muted")}>{count(c)}</span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-8 hidden rounded-[1.6rem] border-2 border-dashed border-ink/15 p-5 lg:block">
            <p className="font-display text-lg font-extrabold text-ink">{faq.stuckTitle}</p>
            <p className="mt-1 text-sm text-muted">{faq.stuckBody}</p>
            <Link href="/help" className="mt-3 inline-flex items-center rounded-full bg-brand-orange px-5 py-2 font-display text-sm font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark">
              {faq.link}
            </Link>
          </div>
        </div>

        {/* the board */}
        <div>
          <ul className="space-y-5">
            <AnimatePresence initial={false} mode="popLayout">
              {items.map((item, i) => {
                const isOpen = open === item.q;
                return (
                  <motion.li
                    key={item.q}
                    layout={!still}
                    initial={still ? false : { opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0, rotate: still || isOpen ? 0 : TILTS[i % TILTS.length], scale: isOpen && !still ? 1.01 : 1 }}
                    exit={still ? undefined : { opacity: 0, scale: 0.96 }}
                    transition={{ type: "spring", stiffness: 260, damping: 26 }}
                    className={
                      "relative rounded-[1.1rem] bg-surface transition-shadow duration-300 " +
                      (isOpen ? "shadow-[0_26px_40px_-24px_rgba(90,60,30,0.6)] ring-2 ring-brand-orange/60" : "shadow-[0_8px_18px_-14px_rgba(90,60,30,0.55)] ring-1 ring-black/5 hover:shadow-[0_16px_26px_-16px_rgba(90,60,30,0.6)]")
                    }
                  >
                    <Pin colour={PINS[item.n % PINS.length]} on={isOpen} />
                    <button
                      type="button"
                      onClick={() => setOpen(isOpen ? null : item.q)}
                      aria-expanded={isOpen}
                      className="group flex w-full items-start gap-4 px-5 pb-4 pt-5 text-left sm:px-6"
                    >
                      <span className="font-display text-sm font-extrabold tabular-nums text-faint">Q{item.n}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-hand text-lg leading-none text-brand-orange-dark">{item.category}</span>
                        <span className="mt-1 block font-display text-lg font-bold leading-snug text-ink transition-colors group-hover:text-brand-orange-dark">{item.q}</span>
                      </span>
                      <span
                        className={
                          "mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full transition duration-300 " +
                          (isOpen ? "rotate-45 bg-brand-orange text-[#1A1A1A]" : "bg-sunken text-ink group-hover:bg-[#FBE7D5]")
                        }
                      >
                        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg>
                      </span>
                    </button>
                    <AnimatePresence initial={false}>
                      {isOpen && (
                        <motion.div
                          key="a"
                          initial={still ? false : { height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={still ? undefined : { height: 0, opacity: 0 }}
                          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                          className="overflow-hidden"
                        >
                          {/* the answer, on the ruled part of the note */}
                          <p
                            className="mx-5 mb-5 border-t-2 border-dashed border-line pt-4 leading-[1.9rem] text-ink/80 sm:mx-6"
                            style={{ backgroundImage: "repeating-linear-gradient(transparent 0 calc(1.9rem - 1px), rgba(26,26,26,0.06) calc(1.9rem - 1px) 1.9rem)", backgroundPositionY: "1rem" }}
                          >
                            {item.a}
                          </p>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>

          {items.length === 0 ? (
            <div className="relative rounded-[1.1rem] border-2 border-dashed border-ink/20 p-6 text-center">
              <p className="text-muted">{faq.none}</p>
              <Link href="/help" className="mt-3 inline-flex items-center rounded-full bg-brand-orange px-5 py-2 font-display text-sm font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark">
                {faq.link}
              </Link>
            </div>
          ) : null}

          {/* phones: the person to ask, under the board */}
          <div className="mt-8 rounded-[1.6rem] border-2 border-dashed border-ink/15 p-5 lg:hidden">
            <p className="font-display text-lg font-extrabold text-ink">{faq.stuckTitle}</p>
            <p className="mt-1 text-sm text-muted">{faq.stuckBody}</p>
            <Link href="/help" className="mt-3 inline-flex items-center rounded-full bg-brand-orange px-5 py-2 font-display text-sm font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark">
              {faq.link}
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

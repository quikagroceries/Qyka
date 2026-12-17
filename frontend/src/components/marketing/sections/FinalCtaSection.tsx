"use client";

import { useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { motion, useInView, useReducedMotion } from "framer-motion";

import type { MarketHoursStatus } from "@/lib/marketHours";
import { useT } from "@/lib/locale";
import { isLive } from "@/lib/appLinks";
import { Reveal } from "@/components/marketing/motion";
import { WAITLIST_ID, goToWaitlist } from "@/components/marketing/sections/WaitlistSection";
import { ListSlip, SLIP_ROW, SLIP_TITLE } from "@/components/marketing/paper";

import doorHandoff from "@/assets/illustrations/landing/final-door-handoff.webp";

/*
 * The last call, told in one picture: your list on the left, being crossed off item by item as it comes into view
 * (someone is shopping it), a dashed route across, and the bag arriving at your door on the right. "Your list." under
 * one, "Their legwork." under the other; the button to join underneath.
 */

/** The handwritten list, each line crossed off and ticked in turn once it's on screen. */
function ShoppingList() {
  const c = useT().cta;
  const still = !!useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const done = still || seen;
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[21rem] -rotate-2">
      <ListSlip>
        <p className={SLIP_TITLE}>{c.listTitle}</p>
        <ul>
          {c.listItems.map((item, i) => (
            <li key={item} className={SLIP_ROW + " gap-2"}>
              <span className="relative">
                {item}
                {/* the line through it, drawn left to right */}
                <motion.span
                  aria-hidden
                  className="absolute left-[-2%] top-1/2 h-[2.5px] w-[104%] origin-left -rotate-1 rounded-full bg-brand-orange-dark"
                  initial={{ scaleX: still ? 1 : 0 }}
                  animate={{ scaleX: done ? 1 : 0 }}
                  transition={{ duration: 0.45, delay: still ? 0 : 0.5 + i * 0.6, ease: [0.65, 0, 0.35, 1] }}
                />
              </span>
              <motion.svg
                viewBox="0 0 24 24"
                className="h-6 w-6 text-brand-green"
                aria-hidden
                initial={{ opacity: still ? 1 : 0, scale: still ? 1 : 0.4 }}
                animate={{ opacity: done ? 1 : 0, scale: done ? 1 : 0.4 }}
                transition={{ type: "spring", stiffness: 380, damping: 18, delay: still ? 0 : 0.85 + i * 0.6 }}
              >
                <path d="M4 13c2.2 1.6 3.9 3.4 5.3 5.6C12 12 15.8 7 21 3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </motion.svg>
            </li>
          ))}
        </ul>
      </ListSlip>
      <p className="mt-5 text-center font-display text-2xl font-extrabold text-ink">{c.yours}</p>
    </div>
  );
}

/** The dashed route from the list to the door, with an arrowhead. */
function Route() {
  return (
    <svg aria-hidden viewBox="0 0 160 60" className="hidden h-16 w-40 shrink-0 text-brand-orange lg:block">
      <path d="M4 40 C 40 4, 100 4, 146 30" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="7 7" strokeLinecap="round" />
      <path d="M136 22 L150 32 L134 38" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function FinalCtaSection({ hours }: { caption?: string; hours: MarketHoursStatus }) {
  const t = useT();
  const still = useReducedMotion();
  const live = isLive("qyka");
  return (
    <section className="relative mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 sm:pb-24 sm:pt-24">
      <Reveal className="mx-auto max-w-2xl text-center">
        {live ? (
          <span className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1 text-xs font-bold text-ink ring-1 ring-line">
            <span className={"h-1.5 w-1.5 rounded-full bg-brand-green " + (hours.open ? "animate-pulse" : "opacity-40")} />
            {hours.open
              ? `${t.cta.liveOpen} · ${t.markets.closesAt(hours.closesAtClock)}`
              : `${t.cta.liveClosed} · ${t.markets.opensAt(hours.opensAtClock)}`}
          </span>
        ) : null}
        <h2 className="font-display text-[clamp(2.4rem,5.6vw,4.2rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-ink">
          {t.cta.title}
        </h2>
        <p className="mx-auto mt-3 max-w-md text-lg text-muted">{live ? t.cta.body : t.cta.bodySoon}</p>
      </Reveal>

      {/* your list → their legwork */}
      <div className="mt-12 flex flex-col items-center gap-10 lg:flex-row lg:items-start lg:justify-center lg:gap-6">
        <ShoppingList />
        <div className="lg:mt-28">
          <Route />
        </div>
        <Reveal x={24} y={0} className="w-full max-w-md">
          <Image src={doorHandoff} alt={t.cta.art} sizes="(min-width: 1024px) 448px, 90vw" className="h-auto w-full" />
          <p className="mt-2 text-center font-display text-2xl font-extrabold text-ink">{t.cta.theirs}</p>
        </Reveal>
      </div>

      <Reveal y={16} className="mt-12 flex flex-col items-center gap-4">
        <motion.div whileTap={still ? undefined : { scale: 0.97 }}>
          <Link
            href={live ? "/#get-app" : `/#${WAITLIST_ID}`}
            onClick={(e) => {
              if (live) return;
              e.preventDefault();
              goToWaitlist();
            }}
            className="group/cta2 inline-flex min-h-[60px] items-center gap-2 rounded-full bg-ink px-9 font-display text-lg font-bold text-[#FFF6EA] shadow-[0_14px_28px_-14px_rgba(28,25,23,0.7)] transition hover:bg-ink/85 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-orange"
          >
            {live ? t.cta.button : t.waitlist.heroButton}
            <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover/cta2:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </Link>
        </motion.div>
        <p className="inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-xs font-bold text-ink ring-1 ring-line">
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-brand-orange-dark" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden><path d="M20.6 12.3 12.7 20a2 2 0 0 1-2.8 0l-6-6a2 2 0 0 1 0-2.8l7.7-7.7A2 2 0 0 1 13 3h5a2 2 0 0 1 2 2v5a2 2 0 0 1-.4 1.3Z" strokeLinecap="round" strokeLinejoin="round" /><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor" stroke="none" /></svg>
          {t.cta.noMarkup}
        </p>
      </Reveal>
    </section>
  );
}

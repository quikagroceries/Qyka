"use client";

import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";

import type { MarketHoursStatus } from "@/lib/marketHours";
import { useT } from "@/lib/locale";
import { isLive } from "@/lib/appLinks";
import { Reveal } from "@/components/marketing/motion";
import { SectionRider, type RiderArt } from "@/components/marketing/SectionRider";
import { WAITLIST_ID, goToWaitlist } from "@/components/marketing/sections/WaitlistSection";

import momoHandoff from "@/assets/illustrations/momo-handoff.webp";

const RIDER_ART: RiderArt = { src: momoHandoff, size: "w-28 sm:w-40 lg:w-48" };

// The last word, in charcoal over a dispatch map, closing the page above the footer's stalls. It repeats the page's one
// action: the waitlist until the app is in the stores, then the app. The "agents shopping now" badge only shows once
// the app is out, when it can be true.
export default function FinalCtaSection({ caption, hours }: { caption: string; hours: MarketHoursStatus }) {
  const t = useT();
  const still = useReducedMotion();
  const live = isLive("qyka");
  return (
    <section className="relative mx-auto max-w-6xl px-4 pb-10 pt-16 sm:px-6 sm:pt-24">
      <SectionRider caption={caption} art={RIDER_ART} mode="still" at={6} />
      <div className="relative grid items-end gap-4 rounded-[2rem] bg-[#1C1917] p-7 text-[#F5F2EB] shadow-[0_40px_70px_-40px_rgba(28,25,23,0.9)] sm:p-12 ">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2rem]">
          <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "url(/images/charcoal-map-grid.jpg)", backgroundSize: "cover", backgroundPosition: "center" }} />
          <div className="absolute -left-20 -top-24 h-72 w-72 rounded-full bg-brand-orange/20 blur-3xl" />
        </div>
        <Reveal className="relative mx-auto max-w-2xl text-center">
          {live ? (
            <span className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-bold text-[#FFF6EA] ring-1 ring-white/15">
              <span className={"h-1.5 w-1.5 rounded-full bg-[#9BD18B] " + (hours.open ? "animate-pulse" : "opacity-40")} />
              {hours.open
                ? `${t.cta.liveOpen} · ${t.markets.closesAt(hours.closesAtClock)}`
                : `${t.cta.liveClosed} · ${t.markets.opensAt(hours.opensAtClock)}`}
            </span>
          ) : null}
          <h2 className="font-display text-[clamp(2.2rem,5vw,3.7rem)] font-extrabold leading-[1.02] tracking-tight text-[#FFF6EA]">
            {t.cta.title}
          </h2>
          <p className="mx-auto mt-3 max-w-md text-lg text-[#FFF6EA]/75">{live ? t.cta.body : t.cta.bodySoon}</p>
          <motion.div whileTap={still ? undefined : { scale: 0.97 }} className="mx-auto mt-7 w-fit">
            <Link
              href={live ? "/#get-app" : `/#${WAITLIST_ID}`}
              onClick={(e) => {
                if (live) return;
                e.preventDefault();
                goToWaitlist();
              }}
              className="group/cta2 inline-flex min-h-[56px] items-center gap-2 rounded-full bg-brand-orange px-8 font-display text-lg font-bold text-[#1A1A1A] shadow-[0_10px_24px_-10px_rgba(238,154,90,0.8)] transition hover:bg-brand-orange-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#FFF6EA]"
            >
              {live ? t.cta.button : t.waitlist.heroButton}
              <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover/cta2:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </Link>
          </motion.div>
          <p className="mt-6 inline-flex items-center gap-1.5 rounded-full bg-[#FFF6EA] px-3 py-1.5 text-xs font-bold text-ink">
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 text-brand-orange-dark" fill="none" stroke="currentColor" strokeWidth="2.3" aria-hidden><path d="M20.6 12.3 12.7 20a2 2 0 0 1-2.8 0l-6-6a2 2 0 0 1 0-2.8l7.7-7.7A2 2 0 0 1 13 3h5a2 2 0 0 1 2 2v5a2 2 0 0 1-.4 1.3Z" strokeLinecap="round" strokeLinejoin="round" /><circle cx="15.5" cy="8.5" r="1.1" fill="currentColor" stroke="none" /></svg>
            {t.cta.noMarkup}
          </p>
        </Reveal>

      </div>
      {/* room for the hand-off scene to stand between the card and the footer's stalls */}
      <div className="h-36 sm:h-48" />
    </section>
  );
}

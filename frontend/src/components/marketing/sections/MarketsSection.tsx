"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { coverImageForMarket, getMarketCardStatus, type Market } from "@/lib/markets";
import MarketCardSkeleton from "@/components/marketing/MarketCardSkeleton";
import type { MarketHoursStatus } from "@/lib/marketHours";
import { useT } from "@/lib/locale";
import { SectionRider, type RiderArt } from "@/components/marketing/SectionRider";
import { AwningEdge } from "@/components/marketing/Scenery";
import SectionHead from "@/components/marketing/SectionHead";
import MarketCard from "@/components/marketing/MarketCard";

import riderBicycle from "@/assets/illustrations/rider-bicycle.webp";

const RIDER_ART: RiderArt = { src: riderBicycle, size: "w-20 sm:w-28 lg:w-32", bump: true };

/** The name people use for a state's markets: the FCT is "Abuja". */
const regionOf = (m: Market) => (m.state === "FCT" || /abuja/i.test(m.state || "") ? "Abuja" : m.state || m.city);

export default function MarketsSection({
  caption,
  launchedCount,
  liveMarkets,
  hours,
}: {
  caption: string;
  launchedCount: number;
  liveMarkets: Market[] | null;
  hours: MarketHoursStatus;
}) {
  const t = useT();
  const still = useReducedMotion();
  const [region, setRegion] = useState<string>("all");

  const regions = useMemo(() => Array.from(new Set((liveMarkets || []).map(regionOf))).sort(), [liveMarkets]);
  const shown = (liveMarkets || []).filter((m) => region === "all" || regionOf(m) === region).slice(0, 6);

  // A photo that another card above already used is swapped for a drawn district tag, so no picture shows twice.
  const usedPhotos = new Set<string>();
  const plain = new Set<string>();
  for (const m of shown) {
    const photo = coverImageForMarket(m);
    if (usedPhotos.has(photo)) plain.add(m.slug);
    usedPhotos.add(photo);
  }

  return (
    // The one deep band on the page: you walk in under a stall's awning, into the markets.
    <section id="markets" className="relative scroll-mt-24 bg-[#2F5236]">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 opacity-[0.15]"
        style={{ backgroundImage: "url(/images/market-map-grid.jpg)", backgroundSize: "1008px auto", backgroundRepeat: "repeat", backgroundPosition: "top center" }}
      />
      {/* a soft pool of plain green behind the heading, so it reads cleanly over the map */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-10 mx-auto h-[26rem] max-w-4xl" style={{ background: "radial-gradient(closest-side, #2C4C32 30%, rgba(44,76,50,0) 100%)" }} />
      <AwningEdge className="relative z-[1]" />
      <SectionRider caption={caption} art={RIDER_ART} />
      <div className="relative mx-auto max-w-6xl px-4 pb-16 pt-10 sm:px-6 sm:pb-24 sm:pt-14">
        <SectionHead
          tone="dark"
          eyebrow={t.markets.eyebrow}
          title={t.markets.title}
          sub={hours.open ? t.markets.sub(launchedCount) : t.markets.subClosed(launchedCount, hours.opensAtClock)}
        >
          <Link href="/markets" className="mt-4 inline-flex items-center rounded-full border border-white/25 bg-white/10 px-5 py-2 font-display text-sm font-bold text-[#FFF6EA] transition hover:bg-white/20">
            {t.markets.all}
          </Link>
        </SectionHead>

        {regions.length > 1 ? (
          <div role="tablist" aria-label="Filter markets by area" className="mx-auto mt-10 flex w-fit flex-wrap justify-center gap-1 rounded-full bg-black/20 p-1 ring-1 ring-white/10">
            {["all", ...regions].map((r) => {
              const on = region === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setRegion(r)}
                  className="relative min-h-[40px] rounded-full px-5 font-display text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#FFF6EA]"
                >
                  {on ? <motion.span layoutId="market-region" className="absolute inset-0 rounded-full bg-[#FFF6EA]" transition={{ type: "spring", stiffness: 420, damping: 34 }} /> : null}
                  <span className={"relative " + (on ? "text-[#2C4C32]" : "text-[#FFF6EA]/80 hover:text-[#FFF6EA]")}>{r === "all" ? t.markets.allCities : r}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        <motion.div layout={!still} className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {liveMarkets === null && [0, 1, 2].map((i) => <MarketCardSkeleton key={i} />)}
          <AnimatePresence mode="popLayout" initial={false}>
            {shown.map((m) => {
              const status = getMarketCardStatus(m, hours.open);
              return (
                <motion.div
                  key={m.slug}
                  layout={!still}
                  initial={still ? false : { opacity: 0, y: 24 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={still ? undefined : { opacity: 0, scale: 0.96 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <MarketCard
                    market={m}
                    plainHeader={plain.has(m.slug)}
                    status={status}
                    statusLabel={status === "open" ? t.markets.open : status === "closed" ? t.markets.closed : t.markets.soon}
                    venueLabel={m.venue_type === "supermarket" ? t.markets.supermarket : t.markets.local}
                    timeLabel={
                      status === "open" ? t.markets.closesAt(hours.closesAtClock)
                      : status === "closed" ? t.markets.opensAt(hours.opensAtClock)
                      : undefined
                    }
                    actionLabel={status === "open" ? t.markets.startHere : status === "closed" ? t.markets.comeBack : t.markets.notify}
                  />
                </motion.div>
              );
            })}
          </AnimatePresence>
        </motion.div>
      </div>
    </section>
  );
}

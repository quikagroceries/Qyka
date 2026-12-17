"use client";

import Link from "next/link";
import Image, { type StaticImageData } from "next/image";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";

import { coverImageForMarket, getMarketCardStatus, type FoodCategory, type Market, type MarketCardStatus } from "@/lib/markets";
import type { MarketHoursStatus } from "@/lib/marketHours";
import { useT } from "@/lib/locale";
import { AwningEdge } from "@/components/marketing/Scenery";
import SectionHead from "@/components/marketing/SectionHead";
import { GREEN_MAP } from "@/components/marketing/craft";
import { goToWaitlist } from "@/components/marketing/sections/WaitlistSection";

import tomatoes from "@/assets/illustrations/tomatoes.webp";
import pastaBag from "@/assets/illustrations/pasta-bag.webp";
import eggs from "@/assets/illustrations/eggs.webp";
import pepper from "@/assets/illustrations/pepper.webp";
import fish from "@/assets/illustrations/whole-fish.webp";
import garri from "@/assets/illustrations/garri.webp";
import netBag from "@/assets/illustrations/net-bag.webp";


/** The name people use for a state's markets: the FCT is "Abuja". */
const regionOf = (m: Market) => (m.state === "FCT" || /abuja/i.test(m.state || "") ? "Abuja" : m.state || m.city);

// What a market is known for, each with its little drawing.
const CATEGORY_ART: Record<FoodCategory, StaticImageData> = {
  produce: tomatoes,
  provisions: pastaBag,
  protein: eggs,
  spices: pepper,
  fish,
  grains: garri,
  household: netBag,
};

// Each stall's awning takes the next colour, so the list reads as a row of different stalls.
const AWNINGS = ["#EE9A5A", "#5B7F3A", "#E8644A"];

/** A stall's striped awning with a scalloped edge, across the top of a card. It dips a little on hover. */
function Awning({ colour }: { colour: string }) {
  const stripes = 18;
  return (
    <svg aria-hidden viewBox={`0 0 ${stripes * 20} 24`} preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-[22px] w-full origin-top transition-transform duration-300 group-hover:scale-y-[1.2]">
      {/* stripes in the colour and a light shade of it, each ending in a scallop */}
      {Array.from({ length: stripes }, (_, i) => (
        <path key={i} d={`M${i * 20} 0h20v14a10 10 0 0 1-20 0Z`} fill={colour} fillOpacity={i % 2 ? 0.28 : 1} />
      ))}
    </svg>
  );
}

const PinIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden>
    <path d="M12 21s7-6.3 7-11.5a7 7 0 0 0-14 0C5 14.7 12 21 12 21Z" />
    <circle cx="12" cy="9.5" r="2.4" />
  </svg>
);
const BasketIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M4 10h16l-1.6 9a1.6 1.6 0 0 1-1.6 1.3H7.2A1.6 1.6 0 0 1 5.6 19L4 10Z" />
    <path d="M8.5 10 11 4M15.5 10 13 4" />
  </svg>
);
const CartIcon = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M3 4h2.2l2.3 11h10.3L20 7.5H6.4" />
    <circle cx="9.5" cy="19" r="1.4" />
    <circle cx="17" cy="19" r="1.4" />
  </svg>
);

const STATUS_DOT: Record<MarketCardStatus, string> = { open: "bg-brand-green", closed: "bg-faint", soon: "bg-brand-orange" };

/**
 * One market, drawn as a stall: an awning across the top, the photo with a live open/closed tag on it, the stall's
 * number and kind, where it is, a line about it, what it's known for, and a round arrow that turns on hover.
 */
function MarketRow({ m, hours, plainPhoto, index }: { m: Market; hours: MarketHoursStatus; plainPhoto: boolean; index: number }) {
  const t = useT();
  const status = getMarketCardStatus(m, hours.open);
  const statusLabel = status === "open" ? t.markets.open : status === "closed" ? t.markets.closed : t.markets.soon;
  const time = status === "open" ? t.markets.closesAt(hours.closesAtClock) : status === "closed" ? t.markets.opensAt(hours.opensAtClock) : null;
  const action = (status === "open" ? t.markets.startHere : status === "closed" ? t.markets.comeBack : t.markets.notify).replace(/\s*→\s*$/, "");
  const supermarket = m.venue_type === "supermarket";
  const known = (m.categories || []).filter((c) => CATEGORY_ART[c]).slice(0, 3);

  return (
    <Link
      href={`/markets/${m.slug}`}
      aria-label={`${m.name}, ${statusLabel}. ${action}`}
      className="group relative block overflow-hidden rounded-[1.75rem] bg-[#FFF8EE] shadow-[0_14px_30px_-20px_rgba(0,0,0,0.6)] ring-1 ring-black/5 transition duration-300 hover:-translate-y-1 hover:shadow-[0_26px_44px_-22px_rgba(0,0,0,0.7)]"
    >
      <Awning colour={AWNINGS[index % AWNINGS.length]} />
      <div className="flex gap-4 p-3 pt-8 sm:gap-5 sm:p-4 sm:pt-9">
        {/* the photo, with whether it's open right now */}
        <span className="relative h-32 w-28 shrink-0 overflow-hidden rounded-2xl bg-[#F3E6D6] sm:h-40 sm:w-40">
          {plainPhoto ? (
            // a photo another market above already uses: the place's name, drawn, instead of the same picture twice
            <span className="absolute inset-0 flex flex-col justify-end p-3">
              <span className="block font-display text-[0.6rem] font-extrabold tracking-[0.16em] text-[#D9702F]">{(m.state || "").toUpperCase()}</span>
              <span className="block font-display text-xl font-extrabold leading-none text-ink">{m.city}</span>
            </span>
          ) : (
            <Image src={coverImageForMarket(m)} alt="" aria-hidden fill sizes="160px" className="object-cover transition duration-500 group-hover:scale-110" />
          )}
          <span className="absolute inset-x-2 bottom-2 flex items-center gap-1.5 rounded-full bg-white/90 px-2.5 py-1 text-[0.66rem] font-bold text-ink shadow-sm backdrop-blur">
            <span className="relative flex h-2 w-2 shrink-0">
              {status === "open" && <span className="absolute inset-0 animate-ping rounded-full bg-brand-green opacity-60 motion-reduce:hidden" />}
              <span className={"relative h-2 w-2 rounded-full " + STATUS_DOT[status]} />
            </span>
            <span className="truncate">
              {statusLabel}
              {time ? <span className="hidden sm:inline"> · {time}</span> : null}
            </span>
          </span>
        </span>

        <span className="flex min-w-0 flex-1 flex-col">
          <span className="flex items-center gap-2">
            <span className="font-display text-xs font-extrabold tabular-nums tracking-[0.18em] text-faint">{String(index + 1).padStart(2, "0")}</span>
            <span className="inline-flex items-center gap-1 rounded-full bg-ink/[0.06] px-2 py-0.5 text-[0.68rem] font-bold text-ink/70">
              {supermarket ? <CartIcon /> : <BasketIcon />}
              {supermarket ? t.markets.supermarket : t.markets.local}
            </span>
          </span>
          <span className="mt-1 font-display text-xl font-extrabold leading-tight tracking-tight text-ink sm:text-[1.6rem]">{m.name}</span>
          <span className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-muted sm:text-sm">
            <PinIcon />
            <span className="truncate">{m.city}{m.state && m.state !== m.city ? `, ${m.state}` : ""}</span>
          </span>
          <span className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-muted">{m.description}</span>

          <span className="mt-auto flex items-end justify-between gap-3 pt-3">
            <span className="flex min-w-0 flex-wrap gap-1.5">
              {known.map((c, ci) => (
                <span key={c} className={(ci >= 2 ? "hidden sm:inline-flex " : "inline-flex ") + "items-center gap-1 rounded-full bg-[#F3E6D6] py-0.5 pl-0.5 pr-2.5 text-[0.7rem] font-bold capitalize text-ink"}>
                  <Image src={CATEGORY_ART[c]} alt="" aria-hidden className="h-5 w-5 object-contain" sizes="20px" />
                  {c}
                </span>
              ))}
            </span>
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-brand-orange text-[#1A1A1A] shadow-[0_8px_16px_-8px_rgba(217,112,47,0.9)] transition duration-300 group-hover:-rotate-45 group-hover:bg-brand-orange-dark">
              <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden>
                <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          </span>
        </span>
      </div>
    </Link>
  );
}

/** The last row: an invitation to name your market, so a short list never looks unfinished. */
function NextRow() {
  const n = useT().markets.next;
  return (
    <button
      type="button"
      onClick={() => goToWaitlist()}
      className="group flex w-full items-center gap-4 rounded-[1.6rem] border-2 border-dashed border-[#FFF6EA]/30 p-4 text-left text-[#FFF6EA] transition hover:bg-white/5 sm:gap-5"
    >
      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#FFF6EA]/10">
        <svg viewBox="0 0 32 32" className="h-8 w-8 text-brand-orange" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M16 29s9-8.6 9-15.5a9 9 0 0 0-18 0C7 20.4 16 29 16 29Z" />
          <path d="M16 9.5v8M12 13.5h8" />
        </svg>
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-extrabold">{n.title}</span>
        <span className="mt-0.5 block text-sm leading-snug text-[#FFF6EA]/70">{n.body}</span>
      </span>
      <span className="hidden shrink-0 items-center gap-1 rounded-full bg-brand-orange px-4 py-2 font-display text-sm font-bold text-[#1A1A1A] transition group-hover:bg-brand-orange-dark sm:inline-flex">
        {n.cta}
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </button>
  );
}

/**
 * Pick your market: the heading, what's open and the area filter on the left (staying put on wide screens), and the
 * markets themselves as a list on the right that scrolls on its own. One market or fifty, it looks the same.
 */
export default function MarketsSection({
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
  const shown = (liveMarkets || []).filter((m) => region === "all" || regionOf(m) === region);
  const scrolls = shown.length > 3;

  // Wide screens: the heading drifts gently down beside the list as you scroll through the section (eased, so it
  // glides instead of jumping the way a pinned block does). Phones: it stays put above the list.
  const band = useRef<HTMLElement>(null);
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const sync = () => setWide(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const { scrollYProgress } = useScroll({ target: band, offset: ["start end", "end start"] });
  const drift = useSpring(useTransform(scrollYProgress, [0.25, 0.75], [0, scrolls ? 150 : 40], { clamp: true }), { stiffness: 70, damping: 24, mass: 0.6 });

  // A photo that a market above already used is swapped for the place's name, so no picture shows twice.
  const used = new Set<string>();
  const plain = new Set<string>();
  for (const m of shown) {
    const photo = coverImageForMarket(m);
    if (used.has(photo)) plain.add(m.slug);
    used.add(photo);
  }

  return (
    // The deep band on the page: you walk in under a stall's awning, into the markets.
    // (the same full street map over the green as "Apply in the Qyka app": GREEN_MAP)
    <section ref={band} id="markets" data-nav-tone="green" className="relative scroll-mt-24" style={GREEN_MAP}>
      <AwningEdge className="relative z-[1]" />

      <div className="relative mx-auto grid max-w-6xl items-start gap-10 px-4 pb-20 pt-10 sm:px-6 sm:pb-24 sm:pt-16 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14">
        {/* the heading, what's open, and the area filter */}
        <motion.div style={{ y: wide && !still ? drift : 0 }}>
          <SectionHead
            tone="dark"
            align="left"
            eyebrow={t.markets.eyebrow}
            title={t.markets.title}
            sub={hours.open ? t.markets.sub(launchedCount) : t.markets.subClosed(launchedCount, hours.opensAtClock)}
          >
          </SectionHead>

          {regions.length > 1 ? (
            <div role="tablist" aria-label="Filter markets by area" className="mt-8 flex w-fit flex-wrap gap-1 rounded-full bg-black/20 p-1 ring-1 ring-white/10">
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
        </motion.div>

        {/* the markets: a list that scrolls on its own on wide screens; soft fades show there's more */}
        <div className="relative">
          <div
            className={"space-y-4 " + (scrolls ? "lg:max-h-[36rem] lg:overflow-y-auto lg:overscroll-contain lg:[-webkit-mask-image:linear-gradient(to_bottom,transparent,#000_1.5rem,#000_calc(100%-3rem),transparent)] lg:[mask-image:linear-gradient(to_bottom,transparent,#000_1.5rem,#000_calc(100%-3rem),transparent)] lg:pb-10 lg:pt-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" : "")}
          >
            {liveMarkets === null
              ? [0, 1, 2].map((i) => <div key={i} className="h-36 animate-pulse rounded-[1.6rem] bg-white/10" />)
              : null}
            <AnimatePresence mode="popLayout" initial={false}>
              {shown.map((m, i) => (
                <motion.div
                  key={m.slug}
                  layout={!still}
                  initial={still ? false : { opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={still ? undefined : { opacity: 0, scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 300, damping: 30 }}
                >
                  <MarketRow m={m} hours={hours} plainPhoto={plain.has(m.slug)} index={i} />
                </motion.div>
              ))}
            </AnimatePresence>
            {liveMarkets !== null ? <NextRow /> : null}
          </div>
        </div>
      </div>
    </section>
  );
}

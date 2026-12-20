"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  motion,
  AnimatePresence,
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
  type MotionValue,
} from "framer-motion";

import { useT } from "@/lib/locale";
import { useWaitlistStats } from "@/lib/useWaitlistStats";
import { isLive } from "@/lib/appLinks";
import { SHOW_COUNT_FROM, goToWaitlist } from "@/components/marketing/sections/WaitlistSection";
import { Reveal } from "@/components/marketing/motion";
import { WordReveal } from "@/components/marketing/anim";
import { SKIES, SKY_GRADIENT, STARS, SUN, lagosClock, timeLeft, useSky, type Sky } from "@/components/marketing/heroSky";
import { CLOSE_HOUR, OPEN_HOUR, clock } from "@/lib/marketHours";

import back from "@/assets/illustrations/landing/hero/back.webp";
import stalls from "@/assets/illustrations/landing/hero/stalls.webp";
import front from "@/assets/illustrations/landing/hero/front.webp";
import road from "@/assets/illustrations/landing/hero/road.webp";
import gate from "@/assets/illustrations/landing/hero/gate.webp";
import keke from "@/assets/illustrations/landing/hero/keke.webp";
import porter from "@/assets/illustrations/landing/hero/porter.webp";
import riderFront from "@/assets/illustrations/landing/hero/rider-front.webp";
import agent from "@/assets/illustrations/landing/hero/agent.webp";
import agentWave from "@/assets/illustrations/landing/hero/agent-wave.webp";
import shopper from "@/assets/illustrations/landing/hero/shopper.webp";
import shopperQyka from "@/assets/illustrations/landing/hero/shopper-qyka.webp";
import awningLeft from "@/assets/illustrations/landing/hero/awning-left.webp";
import awningRight from "@/assets/illustrations/landing/hero/awning-right.webp";
import cloud1 from "@/assets/illustrations/landing/hero/cloud-1.webp";
import cloud2 from "@/assets/illustrations/landing/hero/cloud-2.webp";
import cloud3 from "@/assets/illustrations/landing/hero/cloud-3.webp";
import traderSetup from "@/assets/illustrations/landing/hero/trader-setup.webp";
import moon from "@/assets/illustrations/landing/hero/moon.webp";
import lanterns1 from "@/assets/illustrations/landing/hero/lanterns-1.webp";
import lanterns2 from "@/assets/illustrations/landing/hero/lanterns-2.webp";

/*
 * The hero: you, standing at the mouth of the market. A warm sky, one big headline and one thing to do (write your
 * list), with the market street filling the screen below in layers: the town far off, a dusty road running up to the
 * market gate (the market's name on its board), the stalls either side, baskets and crates up front. The street is
 * alive: a keke passes right to left beyond the gate and goes in under it, while the people stand where they are, each growing into the scene in turn as the page
 * opens: shoppers at the stall counters, a porter bringing yams to a stall, our agent by the road checking her phone.
 *
 * Scroll, and you walk in: the headline lifts away, you pass under the gate, the stalls part to either side and the
 * street comes towards you, and the stall awnings (plantain and baskets hanging off them) swing in overhead, until
 * you're standing in the road. Your agent looks up and waves, already at the market,
 * and a rider comes down the road towards you. Then the page carries on.
 * It keeps market time (Lagos; see heroSky): before 8am the sky is pink and a trader is setting up his table; through
 * the day it's bright and busy; from 5pm the light goes gold, lanterns come on under the umbrellas and the line above
 * the headline counts down to closing; after 8pm it's night, with a moon and stars, the stalls empty under their
 * lanterns and the market asleep until morning.
 * Reduced motion: one still screen.
 */

// Clouds keep to the sky either side of the headline (never across the words), each easing back and forth.
// Hidden on phones, where the headline takes the whole width.
const CLOUDS = [
  { src: cloud1, left: "3%", top: "15%", width: "clamp(110px,11vw,190px)", sway: "60px", duration: 14 },
  { src: cloud3, left: "8%", top: "40%", width: "clamp(70px,6vw,110px)", sway: "-40px", duration: 11 },
  { src: cloud2, left: "80%", top: "38%", width: "clamp(90px,8vw,150px)", sway: "-50px", duration: 13 },
];

/** A little clock face whose hands show the time in Lagos (checked every half minute), in the colour of the market's
 * moment: green while it's open, orange near closing, peach while it sets up, navy at night. */
function MarketClock({ sky }: { sky: Sky }) {
  const [h, setH] = useState<number | null>(null);
  useEffect(() => {
    const read = () => setH(lagosClock());
    read();
    const id = setInterval(read, 30_000);
    return () => clearInterval(id);
  }, []);
  const face = sky === "night" ? "#5562A0" : sky === "early" ? "#F2A65A" : sky === "golden" ? "#D9702F" : "#4E7A3F";
  const hour = h ?? 10;
  const minAngle = (hour % 1) * 360;
  const hourAngle = ((hour % 12) / 12) * 360;
  return (
    <span aria-hidden className="relative grid h-8 w-8 place-items-center rounded-full transition-colors duration-1000" style={{ background: face }}>
      <svg viewBox="0 0 32 32" className="h-8 w-8">
        {[0, 90, 180, 270].map((a) => (
          <line key={a} x1="16" y1="5.5" x2="16" y2="7.5" stroke="#FFF6EA" strokeOpacity="0.7" strokeWidth="1.6" strokeLinecap="round" transform={`rotate(${a} 16 16)`} />
        ))}
        <line x1="16" y1="16" x2="16" y2="10.5" stroke="#FFF6EA" strokeWidth="2.2" strokeLinecap="round" transform={`rotate(${hourAngle} 16 16)`} style={{ transition: "transform 1s" }} />
        <line x1="16" y1="16" x2="16" y2="7.8" stroke="#FFF6EA" strokeWidth="1.6" strokeLinecap="round" transform={`rotate(${minAngle} 16 16)`} style={{ transition: "transform 1s" }} />
        <circle cx="16" cy="16" r="1.6" fill="#FFF6EA" />
      </svg>
      {sky === "morning" || sky === "afternoon" ? <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-brand-green ring-2 ring-white" /> : null}
    </span>
  );
}

/** Someone in the street: grows up from their feet and fades in, once, `delay` seconds after the page opens. */
function Pop({ still, delay, className, children }: { still: boolean; delay: number; className: string; children: React.ReactNode }) {
  return (
    <motion.div
      className={className}
      style={{ transformOrigin: "50% 100%" }}
      initial={still ? false : { opacity: 0, scale: 0.82, y: 6 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ delay, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  );
}

/*
 * We launch in Abuja, so the gate only ever names Abuja markets: the live ones from the server first, then well-known
 * Abuja markets, so the board keeps changing even while only one market is live.
 */
const ABUJA_MARKETS = ["Wuse Market", "Garki Market", "Utako Market", "Kado Fish Market", "Kubwa Village Market", "Nyanya Market"];
const isAbuja = (m: { city?: string | null; state?: string | null }) => /abuja|fct/i.test(`${m.city ?? ""} ${m.state ?? ""}`);

/** The names for the gate: live Abuja markets, then the well-known ones, each once. */
export function gateMarkets(live: { name: string; city?: string | null; state?: string | null }[]): string[] {
  return [...new Set([...live.filter(isAbuja).map((m) => m.name), ...ABUJA_MARKETS])];
}

/** The name on the gate's board, taking turns through the Abuja markets. */
function GateName({ markets, dark }: { markets: string[]; dark: boolean }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (markets.length < 2) return;
    const id = setInterval(() => setI((v) => (v + 1) % markets.length), 3200);
    return () => clearInterval(id);
  }, [markets.length]);
  const name = markets[i % Math.max(1, markets.length)] ?? "Qyka";
  return (
    <span className="absolute left-[12%] right-[12%] top-[3.5%] flex h-[21%] items-center justify-center overflow-hidden">
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={name}
          initial={{ y: "70%", opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: "-70%", opacity: 0 }}
          transition={{ duration: 0.35 }}
          className={"whitespace-nowrap font-display font-extrabold uppercase leading-none tracking-[0.04em] transition-colors duration-1000 " + (dark ? "text-[#F7DFA8]" : "text-[#3B2A1A]")}
          style={{ fontSize: `${Math.min(6.2, Math.max(3.4, 92 / name.length))}cqw` }}
        >
          {name}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

export default function Hero({ markets = [] }: { markets?: string[] }) {
  const t = useT();
  const stats = useWaitlistStats();
  const live = isLive("qyka");
  const still = !!useReducedMotion();
  const [list, setList] = useState("");
  const { sky, minsLeft } = useSky();
  const dark = sky === "night";
  const opens = clock(OPEN_HOUR);
  const closes = clock(CLOSE_HOUR);
  const status =
    sky === "early" ? { label: t.hero.sky.early.label, detail: t.hero.sky.early.detail(opens) }
    : sky === "golden" ? { label: t.hero.sky.closing.label(timeLeft(minsLeft)), detail: t.hero.sky.closing.detail(closes) }
    : sky === "night" ? { label: t.hero.sky.night.label, detail: t.hero.sky.night.detail(opens) }
    : { label: t.hero.sky.open.label, detail: t.hero.sky.open.detail(closes) };
  const sun = SUN[sky];

  // How far through the walk-in we are: 0 at the top of the page, 1 when we're standing in the road.
  const section = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: section, offset: ["start start", "end end"] });
  const p = useSpring(scrollYProgress, { stiffness: 140, damping: 30, mass: 0.4 });
  // The walk-in takes the first WALK of the run; the rest is a hold, standing in the road with "Already at the
  // market." on screen (the line drifting up, the rider still coming down the road) before the page carries on.
  const WALK = 0.65;
  const w = useTransform(p, [0, WALK], [0, 1]);
  const holdY = useTransform(p, [WALK, 1], [0, -64]);

  // the headline and the list box lift away first
  const textO = useTransform(w, [0, 0.28], [1, 0]);
  const textY = useTransform(w, [0, 0.3], [0, -90]);
  const skyY = useTransform(w, [0, 1], [0, -60]);
  // the market opens: near things part faster and grow more than far things
  const stallsL = useTransform(w, [0.04, 0.85], ["0%", "-34%"]);
  const stallsR = useTransform(w, [0.04, 0.85], ["0%", "34%"]);
  const stallsS = useTransform(w, [0, 0.85], [1, 1.3]);
  const frontL = useTransform(w, [0, 0.7], ["0%", "-62%"]);
  const frontR = useTransform(w, [0, 0.7], ["0%", "62%"]);
  const frontS = useTransform(w, [0, 0.7], [1, 1.7]);
  const roadS = useTransform(w, [0, 0.9], [1, 1.55]);
  const backS = useTransform(w, [0, 1], [1, 1.35]);
  // you walk under the gate: it grows, drops towards you and passes overhead
  // (it barely moves while the headline is still lifting away, then rushes past)
  const gateS = useTransform(w, [0, 0.22, 0.55], [1, 1.5, 10]);
  const gateY = useTransform(w, [0, 0.22, 0.55], ["0%", "15%", "260%"]);
  const gateO = useTransform(w, [0.34, 0.5], [1, 0]);
  // the keke on the far street leaves as soon as you start walking in
  const kekeO = useTransform(w, [0.04, 0.14], [1, 0]);
  // then you're in: your agent looks up and waves, and a rider comes down the road towards you
  const inO = useTransform(w, [0.5, 0.75], [0, 1]);
  const inY = useTransform(w, [0.5, 0.75], [36, 0]);
  // she looks up and waves once you're nearly in: a quick, clean switch (not scrubbed with the scroll, which showed
  // both poses at once)
  const [waving, setWaving] = useState(false);
  useMotionValueEvent(w, "change", (v) => setWaving((on) => (on ? v > 0.5 : v > 0.62)));
  // the people grow as you walk up to them, but less than the road (so the agent doesn't balloon at the end)
  const peopleS = useTransform(w, [0, 0.9], [1, 1.28]);
  const comeO = useTransform(w, [0.5, 0.58], [0, 1]);
  // It keeps coming through the hold too (it's driven by the whole run, not just the walk-in): if it parked when the
  // walk-in ended, the street sat frozen for the rest of the scroll and looked stuck, on phones most of all.
  const ride = useTransform(p, [WALK * 0.5, 1], [0, 1]);
  const comeS = useTransform(ride, [0, 1], [0.14, 1.12]);
  const comeX = useTransform(ride, [0, 1], ["0%", "105%"]);
  const comeB = useTransform(ride, [0, 1], ["33%", "0%"]);
  // the awnings overhead, swinging down into the top corners as you walk under them
  const awnY = useTransform(w, [0.3, 0.62], ["-110%", "0%"]);
  const awnTiltL = useTransform(w, [0.3, 0.62], [-9, 0]);
  const awnTiltR = useTransform(w, [0.3, 0.62], [9, 0]);

  const go = () => {
    if (live) window.location.hash = "get-app";
    else goToWaitlist();
  };

  const m = <T,>(v: MotionValue<T>, rest: T) => (still ? rest : v);
  const sizes = "(min-width: 640px) max(100vw, 1440px), 360vw";

  return (
    <section
      ref={section}
      data-nav-tone={dark ? "night" : "light"}
      className={"relative -mt-16 sm:-mt-[72px] " + (still ? "" : "h-[230svh]")}
      style={{ background: SKY_GRADIENT[sky] }}
    >
      <div data-sky={sky} className="sticky top-0 flex h-[100svh] min-h-[620px] flex-col overflow-hidden pt-16 sm:pt-[72px]">
        {/* the sky for each time of day, the current one faded in over the others */}
        {SKIES.map((k) => (
          <div
            key={k}
            aria-hidden
            className="pointer-events-none absolute inset-0 transition-opacity duration-[1500ms]"
            style={{ background: SKY_GRADIENT[k], opacity: k === sky ? 1 : 0 }}
          />
        ))}
        {/* the sky: a warm sun and clouds drifting across */}
        <motion.div aria-hidden className="pointer-events-none absolute inset-0" style={{ y: m(skyY, 0) }}>
          {/* stars (night only) */}
          <div className="absolute inset-0 transition-opacity duration-[1500ms]" style={{ opacity: dark ? 1 : 0 }}>
            {STARS.map((st, i) => (
              <span
                key={i}
                className="qyka-motion absolute rounded-full bg-[#FFF3D6]"
                style={{ left: st.left, top: st.top, width: st.size, height: st.size, animation: `qyka-twinkle ${st.dur} ease-in-out ${st.delay} infinite` }}
              />
            ))}
          </div>
          {/* the sun, moving across the day */}
          <div
            className="absolute hidden rounded-full sm:block"
            style={{
              left: sun.left,
              top: sun.top,
              width: sun.size,
              height: sun.size,
              opacity: sun.opacity,
              background: sun.color,
              boxShadow: `0 0 0 22px rgba(${sun.halo},0.35), 0 0 0 48px rgba(${sun.halo},0.15)`,
              transition: "left 1.5s ease, top 1.5s ease, width 1.5s ease, height 1.5s ease, opacity 1.5s ease, background 1.5s ease, box-shadow 1.5s ease",
            }}
          />
          {/* and the moon at night */}
          <div
            className="absolute left-[80%] top-[13%] hidden w-[clamp(70px,7vw,112px)] transition-all duration-[1500ms] sm:block"
            style={{ opacity: dark ? 1 : 0, transform: dark ? "translateY(0)" : "translateY(24px)" }}
          >
            <Image src={moon} alt="" sizes="112px" className="h-auto w-full" />
          </div>
          {CLOUDS.map((c, i) => (
            <div
              key={i}
              className="qyka-motion absolute hidden sm:block"
              style={{ left: c.left, top: c.top, width: c.width, ["--sway" as string]: c.sway, animation: `qyka-sway ${c.duration}s ease-in-out infinite alternate` }}
            >
              <Image src={c.src} alt="" sizes="200px" className="h-auto w-full transition-opacity duration-[1500ms]" style={{ opacity: dark ? 0.3 : 0.9 }} />
            </div>
          ))}
        </motion.div>

        {/* what Qyka is, and the one thing to do */}
        <motion.div
          className="relative z-20 mx-auto w-full max-w-4xl px-4 pt-8 text-center sm:px-6 sm:pt-[min(5svh,3.5rem)]"
          style={{ opacity: m(textO, 1), y: m(textY, 0) }}
        >
          {/* what the market is doing right now: a little clock showing the time in Lagos, then the status */}
          <p
            className={
              "mb-4 inline-flex items-center gap-2.5 rounded-full p-1 pr-4 text-sm ring-1 transition-colors duration-1000 sm:mb-5 " +
              (dark ? "bg-white/10 text-[#FFF6EA] ring-white/15" : "bg-white/80 text-ink ring-[#EBD7C3] shadow-[0_8px_20px_-14px_rgba(60,40,20,0.5)]")
            }
          >
            <MarketClock sky={sky} />
            <span className="font-display font-extrabold">{status.label}</span>
            <span aria-hidden className={"h-3.5 w-px " + (dark ? "bg-white/25" : "bg-ink/15")} />
            <span className={"font-semibold " + (dark ? "text-[#FFF6EA]/70" : "text-ink/60")}>{status.detail}</span>
          </p>
          <h1 className={"font-display text-[clamp(2.9rem,min(7.4vw,10.5svh),6rem)] font-extrabold leading-[0.95] tracking-[-0.04em] transition-colors duration-1000 " + (dark ? "text-[#FFF6EA]" : "text-ink")}>
            <span className="block"><WordReveal key={t.hero.titleA} text={t.hero.titleA} /></span>
            {(() => {
              const w = t.hero.titleB.split(" ");
              return (
                <span className="block">
                  <span className={dark ? "text-brand-orange" : "text-brand-orange-dark"}><WordReveal key={w[0]} text={w[0]} delay={0.25} /></span>
                  {w.length > 1 && <>{" "}<WordReveal key={w.slice(1).join(" ")} text={w.slice(1).join(" ")} delay={0.35} /></>}
                </span>
              );
            })()}
          </h1>
          <Reveal y={16} delay={0.35}>
            <p className={"mx-auto mt-4 max-w-xl text-balance text-lg leading-relaxed transition-colors duration-1000 sm:text-xl " + (dark ? "text-[#FFF6EA]/75" : "text-ink/70")}>{t.hero.short}</p>
          </Reveal>

          {/* write your list, then let someone shop it */}
          <Reveal y={16} delay={0.45}>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                go();
              }}
              className="mx-auto mt-6 flex w-full max-w-xl flex-col items-stretch gap-2 rounded-[1.75rem] bg-white p-1.5 shadow-[0_20px_40px_-20px_rgba(90,60,30,0.55)] ring-1 ring-[#EBD7C3] focus-within:ring-2 focus-within:ring-brand-orange sm:flex-row sm:items-center sm:rounded-full sm:pl-5"
            >
              <span className="flex min-w-0 flex-1 items-center gap-2 pl-3 sm:pl-0">
                <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0 text-brand-orange-dark" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1Z" />
                  <path d="M8 6H6a1 1 0 0 0-1 1v12a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-2" />
                  <path d="M9 12l2 2 4-4M9 17h6" />
                </svg>
                <input
                  value={list}
                  onChange={(e) => setList(e.target.value)}
                  placeholder={t.hero.listBox}
                  aria-label={t.hero.listBox}
                  className="min-w-0 flex-1 bg-transparent py-2.5 text-[0.98rem] text-ink placeholder:text-faint focus:outline-none"
                />
              </span>
              <button
                type="submit"
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-1.5 rounded-full bg-ink px-5 font-display text-[0.95rem] font-bold text-white transition hover:bg-ink/85 active:scale-[0.97] sm:px-6"
              >
                {t.hero.shopIt}
                <svg viewBox="0 0 24 24" className="hidden h-4 w-4 sm:block" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </form>
            <p className={"mt-3 text-sm font-semibold " + (dark ? "text-[#FFF6EA]/65" : "text-ink/60")}>{live ? null : t.hero.comingSoon}</p>
            {stats && stats.total >= SHOW_COUNT_FROM ? <p className={"mt-1 text-sm font-semibold " + (dark ? "text-[#FFF6EA]/70" : "text-ink/70")}>{t.waitlist.waiting(stats.total)}</p> : null}
          </Reveal>
        </motion.div>

        {/* once you've walked in: who's waiting for you there */}
        {still ? null : (
          <motion.div
            className="pointer-events-none absolute inset-x-0 top-[27%] z-20 mx-auto max-w-2xl px-6 text-center sm:top-[20%]"
            style={{ opacity: inO, y: inY }}
          >
            <motion.div style={{ y: holdY }}>
            <p className={"font-display text-[clamp(2.4rem,min(6vw,9svh),4.8rem)] font-extrabold leading-[0.98] tracking-[-0.035em] " + (dark ? "text-[#FFF6EA]" : "text-ink")}>
              {dark ? t.hero.nightTitle : t.hero.inTitle}
            </p>
            <p className={"mx-auto mt-4 max-w-lg text-balance text-lg leading-relaxed sm:text-xl " + (dark ? "text-[#FFF6EA]/75" : "text-ink/70")}>{dark ? t.hero.nightBody : t.hero.inBody}</p>
            </motion.div>
          </motion.div>
        )}

        {/* the market street: one wide scene, centred, cropped evenly at the sides on narrower screens */}
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[-3%] flex justify-center">
          <div className="hero-art relative aspect-[3/1] w-[360vw] shrink-0 sm:w-[max(100vw,1440px)]">
            {/* the town in the distance */}
            <div className="absolute inset-x-0 top-[-14%] h-full">
              <motion.div className="h-full w-full" style={{ scale: m(backS, 1), transformOrigin: "50% 80%" }}>
                <Image src={back} alt="" priority sizes={sizes} className="h-full w-full object-cover opacity-90" />
              </motion.div>
            </div>

            {/* the dusty road, running up to the town */}
            <div className="absolute inset-0">
              <motion.div className="absolute inset-0" style={{ scale: m(roadS, 1), transformOrigin: "50% 66%" }}>
                <div className="absolute inset-x-0 top-[24%] h-full" style={{ transform: "scale(1.3)", transformOrigin: "50% 42%" }}>
                  <Image src={road} alt="" sizes={sizes} className="h-full w-full object-cover" />
                </div>
                {/* a keke crossing the street beyond the gate, right to left. It's only ever seen through the
                    gate: out from behind the right post, across the opening, gone behind the left post. Once you
                    start walking in, it's gone too. */}
                {dark ? null : (
                <motion.div className="absolute bottom-[33.2%] left-[44.8%] h-[14%] w-[10.4%] overflow-hidden" style={{ opacity: m(kekeO, 1) }}>
                  <motion.div
                    className="absolute bottom-0 left-full w-[34.6%]"
                    initial={still ? { x: "-190%" } : { x: "0%" }}
                    animate={still ? undefined : { x: ["0%", "-389%"] }}
                    transition={{ duration: 5, ease: "linear", repeat: Infinity, repeatDelay: 4, delay: 2 }}
                  >
                    <Image src={keke} alt="" sizes="80px" className="h-auto w-full" />
                  </motion.div>
                </motion.div>
                )}
              </motion.div>
            </div>

            {/* the market gate at the end of the road, with the market's name on it */}
            <div className="absolute inset-0">
              <motion.div
                className="absolute bottom-[30.5%] left-[44%] w-[12%] [container-type:inline-size]"
                style={{ scale: m(gateS, 1), y: m(gateY, "0%"), opacity: m(gateO, 1), transformOrigin: "50% 100%" }}
              >
                <Image src={gate} alt="" sizes="(min-width: 640px) 260px, 45vw" className="h-auto w-full" />
                <GateName markets={markets} dark={dark} />
              </motion.div>
            </div>

            {/* our agent, in the road */}
            <div className="absolute inset-0">
              <motion.div className="absolute inset-0" style={{ scale: m(peopleS, 1), transformOrigin: "50% 100%" }}>
                {/* our agent, at the edge of the road by the stalls, growing in when the page opens */}
                <Pop still={still} delay={0.55} className="absolute bottom-[9%] left-[41%] w-[7%]">
                  <motion.div animate={{ opacity: waving ? 0 : 1 }} transition={{ duration: 0, delay: waving ? 0.2 : 0 }}>
                    <Image src={agent} alt="" sizes="140px" className="h-auto w-full" />
                  </motion.div>
                  {/* the waving drawing, sized and placed so her height, head and feet land exactly where they were */}
                  {still ? null : (
                    <motion.div
                      className="absolute bottom-0 left-0 w-[104.5%]"
                      initial={{ opacity: 0 }}
                      animate={{ opacity: waving ? 1 : 0 }}
                      transition={{ duration: 0.2 }}
                    >
                      <Image src={agentWave} alt="" sizes="150px" className="h-auto w-full" />
                    </motion.div>
                  )}
                </Pop>
              </motion.div>
            </div>

            {/* the stalls, each side of the road, parting as you walk in */}
            <div className="absolute inset-0">
              {(["l", "r"] as const).map((side) => (
                <motion.div
                  key={side}
                  className="absolute inset-0"
                  style={{
                    clipPath: side === "l" ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)",
                    x: m(side === "l" ? stallsL : stallsR, "0%"),
                    scale: m(stallsS, 1),
                    transformOrigin: "50% 100%",
                  }}
                >
                  <Image src={stalls} alt="" priority sizes={sizes} className="h-full w-full object-cover" />
                  {/* the people at this side's stalls, at the counters as if buying (they stand still and grow in,
                      one after another, when the page opens) */}
                  {/* (by time of day: early, a trader setting up his table and the porter bringing yams; through
                      the day, shoppers too; at night, nobody) */}
                  {side === "l" ? (
                    dark || sky === "early" ? null : (
                      <Pop key="shopper" still={still} delay={0.85} className="absolute bottom-[17%] left-[33.5%] w-[5.4%]">
                        <Image src={shopper} alt="" sizes="110px" className="h-auto w-full" />
                      </Pop>
                    )
                  ) : dark ? null : (
                    <>
                      <Pop still={still} delay={1.15} className="absolute bottom-[26%] left-[62%] w-[11%]">
                        <Image src={porter} alt="" sizes="180px" className="h-auto w-full" />
                      </Pop>
                      {sky === "early" ? (
                        <Pop key="setup" still={still} delay={0.85} className="absolute bottom-[12%] left-[55.5%] w-[8.5%]">
                          <Image src={traderSetup} alt="" sizes="160px" className="h-auto w-full" />
                        </Pop>
                      ) : (
                        <Pop key="shopper-qyka" still={still} delay={1.0} className="absolute bottom-[13.5%] left-[57%] w-[5.8%]">
                          <Image src={shopperQyka} alt="" sizes="120px" className="h-auto w-full" />
                        </Pop>
                      )}
                    </>
                  )}
                  {/* lanterns under the umbrellas, on from golden hour */}
                  <div
                    className={"absolute top-[31%] w-[25%] transition-opacity duration-[1500ms] " + (side === "l" ? "left-[3%]" : "left-[71%]")}
                    style={{ opacity: dark ? 1 : sky === "golden" ? 0.8 : 0 }}
                  >
                    <Image src={side === "l" ? lanterns1 : lanterns2} alt="" sizes="(min-width: 640px) 360px, 90vw" className="hero-lit h-auto w-full" />
                  </div>
                </motion.div>
              ))}
            </div>

            {/* the rider coming down the road towards you, once you're in (not at night) */}
            {still || dark ? null : (
              <motion.div
                className="absolute left-[45%] w-[13%]"
                style={{ bottom: comeB, x: comeX, scale: comeS, opacity: comeO, transformOrigin: "50% 100%" }}
              >
                <div className="qyka-motion" style={{ animation: "qyka-bob 0.5s ease-in-out infinite" }}>
                  <Image src={riderFront} alt="" sizes="(min-width: 640px) 200px, 40vw" className="h-auto w-full" />
                </div>
              </motion.div>
            )}

            {/* baskets and crates up front, passing either side of you */}
            <div className="absolute inset-0">
              {(["l", "r"] as const).map((side) => (
                <motion.div
                  key={side}
                  className="absolute inset-0"
                  style={{
                    clipPath: side === "l" ? "inset(0 50% 0 0)" : "inset(0 0 0 50%)",
                    x: m(side === "l" ? frontL : frontR, "0%"),
                    scale: m(frontS, 1),
                    transformOrigin: "50% 100%",
                  }}
                >
                  <Image src={front} alt="" sizes={sizes} className="h-full w-full object-cover" />
                </motion.div>
              ))}
            </div>
          </div>
        </div>

        {/* overhead, once you're under the market: the stall awnings in the top corners */}
        {still ? null : (
          <>
            <motion.div
              aria-hidden
              className="hero-art pointer-events-none absolute left-0 top-16 z-10 w-[52vw] sm:top-[72px] sm:w-[min(34vw,520px)]"
              style={{ y: awnY, rotate: awnTiltL, transformOrigin: "0% 0%" }}
            >
              <Image src={awningLeft} alt="" sizes="(min-width: 640px) 520px, 52vw" className="h-auto w-full" />
            </motion.div>
            <motion.div
              aria-hidden
              className="hero-art pointer-events-none absolute right-0 top-16 z-10 w-[38vw] sm:top-[72px] sm:w-[min(25vw,380px)]"
              style={{ y: awnY, rotate: awnTiltR, transformOrigin: "100% 0%" }}
            >
              <Image src={awningRight} alt="" sizes="(min-width: 640px) 380px, 38vw" className="h-auto w-full" />
            </motion.div>
          </>
        )}
      </div>
    </section>
  );
}

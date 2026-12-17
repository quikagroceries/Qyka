"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";

import { useT } from "@/lib/locale";
import { Reveal } from "@/components/marketing/motion";
import StoreButtons from "@/components/marketing/StoreButtons";
import { goToWaitlist } from "@/components/marketing/sections/WaitlistSection";

import chatArt from "@/assets/illustrations/landing/icon-chat.webp";
import routeArt from "@/assets/illustrations/landing/icon-map-route.webp";
import bellArt from "@/assets/illustrations/landing/icon-bell.webp";
import appScreen from "@/assets/guides/track-order-s2-progress.jpg";

/*
 * Qyka works best on your phone: the real app screen in the middle, and each thing it does pointed out on it. Pick a
 * feature (they take turns until you do) and the phone shows where it lives: the "Chat with agent" button, the
 * order tracker, or a notification sliding down from the top. Everything stays inside the phone; nothing floats.
 */

const PERK_ART = [chatArt, routeArt, bellArt];
const TURN_MS = 4200;

// Where each feature sits on the screenshot (assets/guides/track-order-s2-progress.jpg), in % of the screen.
// The third ("hear it first") is a notification that slides in, so it has no ring of its own. Its message names the
// agent on this screenshot (Tunde Bakare), so the phone tells one consistent story.
// `pill`: the ring follows a round-ended button's shape (and its number sits in from the rounded corner).
const SPOTS: ({ left: number; top: number; width: number; height: number; pill?: boolean } | null)[] = [
  { left: 3, top: 60.2, width: 94, height: 7.4, pill: true }, // "Chat with agent"
  { left: 2, top: 49.6, width: 96, height: 5.6 }, // Placed · Shopping · On the way · Delivered
  null,
];

/** A numbered marker, the same on the phone and on its feature card. */
function Num({ n, on }: { n: number; on: boolean }) {
  return (
    <span
      className={
        "grid h-7 w-7 shrink-0 place-items-center rounded-full font-display text-sm font-extrabold transition-colors duration-300 " +
        (on ? "bg-brand-orange text-[#1A1A1A]" : "bg-sunken text-muted")
      }
    >
      {n}
    </span>
  );
}

function Phone({ active, still }: { active: number; still: boolean }) {
  const t = useT();
  const spot = SPOTS[active];
  return (
    <div className="relative mx-auto w-[270px] sm:w-[300px] lg:w-[320px]">
      <div className="rounded-[2.6rem] border-[9px] border-ink bg-ink shadow-[0_40px_70px_-30px_rgba(33,26,20,0.55)]">
        <div className="relative aspect-[1206/2622] overflow-hidden rounded-[2rem] bg-canvas">
          <Image src={appScreen} alt="The Qyka app showing an order being shopped at Mile 12 Market" fill sizes="320px" className="object-cover object-top" />

          {/* the ring round the feature that's picked, with its number */}
          <AnimatePresence>
            {spot && (
              <motion.div
                key={active}
                aria-hidden
                className={"absolute ring-[2.5px] ring-brand-orange " + (spot.pill ? "rounded-full" : "rounded-[5px]")}
                style={{ left: `${spot.left}%`, top: `${spot.top}%`, width: `${spot.width}%`, height: `${spot.height}%` }}
                initial={still ? false : { opacity: 0, scale: 1.08 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              >
                <span className={"absolute -top-3 " + (spot.pill ? "left-3" : "-left-2")}>
                  <Num n={active + 1} on />
                </span>
              </motion.div>
            )}
          </AnimatePresence>

          {/* "Hear it first": a notification drops down from the top of the screen */}
          <AnimatePresence>
            {active === 2 && (
              <motion.div
                key="note"
                className="absolute inset-x-2 top-11 flex items-start gap-2.5 rounded-2xl bg-white/95 p-3 shadow-[0_12px_30px_-12px_rgba(33,26,20,0.5)] ring-[1.5px] ring-brand-orange backdrop-blur"
                initial={still ? false : { y: -80, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={still ? { opacity: 0 } : { y: -80, opacity: 0 }}
                transition={{ type: "spring", stiffness: 260, damping: 24 }}
              >
                <span className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-lg bg-white ring-1 ring-line">
                  <Image src="/favicon.png" alt="" aria-hidden width={26} height={26} className="h-[22px] w-[22px] object-contain" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[0.62rem] font-bold uppercase tracking-wide text-faint">{t.app.notifyFrom}</span>
                  <span className="block text-[0.78rem] font-semibold leading-snug text-ink">{t.app.notify}</span>
                </span>
                <span className="absolute -left-2 -top-3"><Num n={3} on /></span>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}

// (`caption` was the line for the rider who used to ride through here.)
export default function GetAppSection(_props: { caption: string }) {
  const t = useT();
  const still = !!useReducedMotion();
  const [active, setActive] = useState(0);
  const [auto, setAuto] = useState(!still);
  const box = useRef<HTMLDivElement>(null);
  const inView = useInView(box, { amount: 0.4 });

  // The features take turns while the section is on screen, until the visitor picks one.
  useEffect(() => {
    if (!auto || !inView) return;
    const timer = setTimeout(() => setActive((a) => (a + 1) % 3), TURN_MS);
    return () => clearTimeout(timer);
  }, [auto, inView, active]);

  const pick = (i: number) => {
    setAuto(false);
    setActive(i);
  };

  return (
    <section id="get-app" className="relative mx-auto max-w-6xl scroll-mt-24 px-4 pb-20 pt-20 sm:px-6 sm:pb-28 sm:pt-28">

      <div ref={box} className="grid items-center gap-10 lg:grid-cols-[1fr_auto_1fr] lg:gap-12">
        {/* what it is, and where to get it */}
        <Reveal x={-24} y={0} className="text-center lg:text-left">
          <h2 className="font-display text-[clamp(2rem,4.4vw,3.2rem)] font-extrabold leading-[1.05] tracking-tight text-ink">{t.app.title}</h2>
          <p className="mx-auto mt-4 max-w-md text-lg leading-relaxed text-ink/70 lg:mx-0">{t.app.body}</p>
          <StoreButtons app="qyka" onComingSoon={goToWaitlist} className="mt-8 justify-center lg:justify-start" />
        </Reveal>

        {/* the app itself */}
        <Phone active={active} still={still} />

        {/* what it does: pick one to see it on the phone */}
        <div>
          <p className="mb-3 text-center text-sm font-semibold text-muted lg:text-left">{t.app.pickHint}</p>
          <ul className="space-y-3">
            {t.app.perks.map((perk, i) => {
              const on = i === active;
              return (
                <li key={perk.title}>
                  <button
                    type="button"
                    onClick={() => pick(i)}
                    aria-pressed={on}
                    className={
                      "relative flex w-full items-start gap-3 overflow-hidden rounded-2xl border-2 p-4 text-left transition duration-300 " +
                      (on ? "border-brand-orange bg-surface shadow-[0_18px_34px_-22px_rgba(217,112,47,0.7)]" : "border-line bg-surface hover:border-brand-orange/50")
                    }
                  >
                    <Num n={i + 1} on={on} />
                    <span className="min-w-0 flex-1">
                      <span className="block font-display text-lg font-bold leading-tight text-ink">{perk.title}</span>
                      <span className={"mt-1 block text-[0.92rem] leading-relaxed transition-colors " + (on ? "text-ink/75" : "text-muted")}>{perk.body}</span>
                    </span>
                    <Image src={PERK_ART[i]} alt="" aria-hidden sizes="44px" className={"h-11 w-11 shrink-0 object-contain transition-opacity " + (on ? "opacity-100" : "opacity-50")} />
                    {/* while they take turns, a thin bar shows how long until the next */}
                    {on && auto && inView && !still && (
                      <motion.span
                        key={`bar-${active}`}
                        aria-hidden
                        className="absolute bottom-0 left-0 h-[3px] bg-brand-orange/70"
                        initial={{ width: "0%" }}
                        animate={{ width: "100%" }}
                        transition={{ duration: TURN_MS / 1000, ease: "linear" }}
                      />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </section>
  );
}

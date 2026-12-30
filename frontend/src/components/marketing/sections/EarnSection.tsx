"use client";

import Link from "next/link";
import Image, { type StaticImageData } from "next/image";
import { motion, useReducedMotion } from "framer-motion";

import { useT } from "@/lib/locale";
import { Reveal } from "@/components/marketing/motion";
import SectionHead from "@/components/marketing/SectionHead";
import { GREEN_MAP } from "@/components/marketing/craft";

import shopperAgent from "@/assets/illustrations/landing/shopper-agent.webp";
// RIDERS OFF: import dispatchRider from "@/assets/illustrations/landing/dispatch-rider.webp";


/*
 * Earn with Qyka: the two jobs as Qyka work badges, each hanging from a lanyard and clip, the way you'd wear one in
 * the market. Orange for shopper agents, market green for riders. Hover one and it swings on its clip, like picking
 * the badge up to look at it.
 */

type Tone = { card: string; ink: string; sub: string; strap: string; tick: string; button: string; slot: string; bars: string };
const TONES: Record<"agent" | "rider", Tone> = {
  agent: {
    card: "bg-brand-orange",
    ink: "text-[#1A1A1A]",
    sub: "text-[#1A1A1A]/75",
    strap: "#2F5236",
    tick: "bg-[#1A1A1A] text-brand-orange",
    button: "bg-[#1A1A1A] text-[#FFF6EA] hover:bg-[#1A1A1A]/85",
    slot: "bg-[#C9762F]",
    bars: "#1A1A1A",
  },
  rider: {
    card: "bg-[#2F5236]",
    ink: "text-[#FFF6EA]",
    sub: "text-[#FFF6EA]/75",
    strap: "#EE9A5A",
    tick: "bg-brand-orange text-[#1A1A1A]",
    button: "bg-brand-orange text-[#1A1A1A] hover:bg-brand-orange-dark",
    slot: "bg-[#21402A]",
    bars: "#FFF6EA",
  },
};

/** The strap and the metal clip the badge hangs from. */
function Lanyard({ colour }: { colour: string }) {
  return (
    <div aria-hidden className="relative mx-auto h-20 w-24">
      {/* the strap: two bands meeting at the clip */}
      <svg viewBox="0 0 96 80" className="absolute inset-0 h-full w-full">
        <path d="M18 0 L42 58 H54 L78 0 H66 L48 44 L30 0 Z" fill={colour} />
        <path d="M24 0 L45 50 M72 0 L51 50" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.5" strokeDasharray="3 3" fill="none" />
      </svg>
      {/* the clip */}
      <span className="absolute bottom-0 left-1/2 h-7 w-5 -translate-x-1/2 rounded-b-md rounded-t-sm border-2 border-[#8A8A8A] bg-gradient-to-b from-[#E8E8E8] to-[#B9B9B9]" />
    </div>
  );
}

/** Decorative barcode for the foot of a badge. */
function Barcode({ colour }: { colour: string }) {
  const bars = [2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1, 3, 1, 2, 2, 1, 3, 1];
  let x = 0;
  return (
    <svg viewBox="0 0 80 22" className="h-6 w-24" aria-hidden>
      {bars.map((w, i) => {
        const r = <rect key={i} x={x} y="0" width={w} height="22" fill={i % 2 ? "transparent" : colour} />;
        x += w + 1.3;
        return r;
      })}
    </svg>
  );
}

function Badge({ kind, n, art, href, delay }: { kind: "agent" | "rider"; n: string; art: StaticImageData; href: string; delay: number }) {
  const t = useT();
  const e = t.earn[kind];
  const tone = TONES[kind];
  const still = !!useReducedMotion();
  return (
    <Reveal y={30} delay={delay} className="h-full">
      <motion.div
        className="flex h-full origin-top flex-col"
        whileHover={still ? undefined : { rotate: [0, kind === "agent" ? -2.2 : 2.2, kind === "agent" ? 1.2 : -1.2, 0] }}
        transition={{ duration: 1.1, ease: "easeInOut" }}
      >
        <Lanyard colour={tone.strap} />
        <div
          className={"relative -mt-1 flex flex-1 flex-col rounded-[2rem] p-6 shadow-[0_30px_50px_-28px_rgba(0,0,0,0.55)] sm:p-8 " + tone.card}
          style={kind === "rider" ? GREEN_MAP : undefined}
        >
          {/* the punched slot the clip goes through */}
          <span aria-hidden className={"absolute left-1/2 top-3 h-2.5 w-14 -translate-x-1/2 rounded-full " + tone.slot} />

          <div className="mt-3 flex items-center justify-between gap-3">
            <span className={"font-display text-xs font-extrabold uppercase tracking-[0.2em] " + tone.ink}>
              Qyka · {e.tag}
            </span>
            <span className={"font-display text-xs font-extrabold tabular-nums tracking-[0.2em] " + tone.sub}>{n}</span>
          </div>

          {/* the "ID photo": the illustration, framed */}
          <div className="mt-4 flex items-end gap-4">
            <div className="relative h-36 w-36 shrink-0 overflow-hidden rounded-2xl bg-white shadow-inner sm:h-40 sm:w-40">
              <Image src={art} alt="" aria-hidden fill sizes="160px" className="object-contain p-2" />
            </div>
            <div className="min-w-0 pb-1">
              <p className={"text-[0.65rem] font-bold uppercase tracking-[0.18em] " + tone.sub}>{t.earn.name}</p>
              <p className={"font-hand text-4xl leading-none " + tone.ink}>{t.earn.you}</p>
            </div>
          </div>

          <h3 className={"mt-6 font-display text-2xl font-extrabold leading-tight sm:text-3xl " + tone.ink}>{e.title}</h3>
          <ul className="mt-4 space-y-2">
            {e.facts.map((f) => (
              <li key={f} className={"flex items-center gap-2.5 text-[0.95rem] font-semibold " + tone.ink}>
                <span className={"grid h-5 w-5 shrink-0 place-items-center rounded-full " + tone.tick}>
                  <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="3.4" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </span>
                {f}
              </li>
            ))}
          </ul>

          <div className="mt-auto flex items-end justify-between gap-4 pt-7">
            <Link href={href} className={"inline-flex min-h-[48px] items-center gap-2 rounded-full px-6 font-display font-bold transition active:scale-[0.97] " + tone.button}>
              {e.cta}
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
            </Link>
            <Barcode colour={tone.bars} />
          </div>
        </div>
      </motion.div>
    </Reveal>
  );
}

// (`caption` was the line for the rider who used to ride through here.)
export default function EarnSection(_props: { caption: string }) {
  const t = useT();
  return (
    <section className="relative mx-auto max-w-6xl px-4 pb-20 pt-16 sm:px-6 sm:pb-24 sm:pt-24">
      <SectionHead eyebrow={t.earn.eyebrow} title={t.earn.title} sub={t.earn.sub} />
      {/* RIDERS OFF: with two badges this was "mt-6 grid gap-8 md:grid-cols-2 md:gap-10" */}
      <div className="mx-auto mt-6 max-w-xl">
        <Badge kind="agent" n="01" art={shopperAgent} href="/for-agents" delay={0} />
        {/* RIDERS OFF: <Badge kind="rider" n="02" art={dispatchRider} href="/for-riders" delay={0.12} /> */}
      </div>
    </section>
  );
}

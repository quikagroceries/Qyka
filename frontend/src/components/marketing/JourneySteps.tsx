"use client";

import { useRef, useState, type ReactNode } from "react";
import Image, { type StaticImageData } from "next/image";
import { motion, useInView, useMotionValueEvent, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";

import { useT } from "@/lib/locale";

import stepWriteList from "@/assets/illustrations/landing/step-write-list.webp";
import stepProduceCheck from "@/assets/illustrations/landing/step-produce-check.webp";
import stepDoorstep from "@/assets/illustrations/landing/step-doorstep-handoff.webp";
// Side-on, so it reads as riding along the road. The drawing faces left, so it is mirrored to ride left to right.
import rider from "@/assets/illustrations/landing/hero/rider-side.webp";
import tomatoes from "@/assets/illustrations/tomatoes.webp";
import pepper from "@/assets/illustrations/pepper.webp";

/*
 * How it works, told as the order's journey: your phone, the market, your door. On wide screens the section pins
 * while you scroll and a rider rides the dashed road over the steps; each step lights up when the rider reaches its pin, so the line
 * isn't decoration, it's the delivery. Phones and tablets get the same steps as a plain list. Under each picture sits a small piece of the real app
 * (the list, the agent's "approve?", the PIN at the gate) to tie the drawing to what you'll actually see.
 */

const ART: StaticImageData[] = [stepWriteList, stepProduceCheck, stepDoorstep];

const Tick = ({ className = "h-3.5 w-3.5" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* ── The piece of the app under each picture ─────────────────────────── */

function ListSnippet() {
  const j = useT().how.journey;
  const rows: [StaticImageData, string, string][] = [[tomatoes, j.listA, j.listAQty], [pepper, j.listB, j.listBQty]];
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-full bg-sunken px-3 py-2 text-sm text-ink">
        <span className="min-w-0 truncate">{j.typing}</span>
        <span aria-hidden className="h-4 w-0.5 animate-pulse rounded bg-brand-orange-dark" />
      </div>
      {rows.map(([src, name, qty]) => (
        <div key={name} className="flex items-center gap-2.5 text-sm">
          <Image src={src} alt="" aria-hidden className="h-6 w-6 object-contain" />
          <span className="font-semibold text-ink">{name}</span>
          <span className="text-muted">{qty}</span>
          <span className="ml-auto grid h-5 w-5 place-items-center rounded-full bg-brand-orange text-[#1A1A1A]"><Tick className="h-3 w-3" /></span>
        </div>
      ))}
    </div>
  );
}

function ChatSnippet() {
  const j = useT().how.journey;
  return (
    <div className="space-y-2">
      <p className="text-xs font-bold text-brand-orange-dark">{j.agent}</p>
      <p className="w-fit max-w-[95%] rounded-2xl rounded-tl-md bg-sunken px-3 py-2 text-sm text-ink">{j.agentSays}</p>
      <p className="ml-auto flex w-fit items-center gap-1.5 rounded-full bg-brand-green px-3 py-1.5 text-xs font-bold text-white">
        <Tick className="h-3 w-3" />
        {j.approved}
      </p>
    </div>
  );
}

function DoorSnippet() {
  const j = useT().how.journey;
  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-semibold text-ink">{j.atGate}</span>
        <span className="text-xs text-muted">{j.pinLabel}</span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="flex gap-1">
          {"4829".split("").map((d, i) => (
            <span key={i} className="grid h-8 w-7 place-items-center rounded-lg bg-[#FBE7D5] font-display text-base font-extrabold text-ink">{d}</span>
          ))}
        </span>
        <span className="flex items-center gap-1.5 rounded-full bg-brand-green px-3 py-1.5 text-xs font-bold text-white">
          <Tick className="h-3 w-3" />
          {j.delivered}
        </span>
      </div>
    </div>
  );
}

const SNIPPETS = [ListSnippet, ChatSnippet, DoorSnippet];

/* ── One step ─────────────────────────────────────────────────────────── */

function StepCard({ i, reached, title, body, still }: { i: number; reached: boolean; title: string; body: string; still: boolean }) {
  const art = ART[i];
  const Snippet = SNIPPETS[i];
  return (
    <article
      className={
        "relative flex h-full flex-col rounded-[2rem] border-2 bg-canvas p-4 transition-[border-color,box-shadow] duration-500 sm:p-5 " +
        (reached ? "border-brand-orange/70 shadow-[0_24px_44px_-30px_rgba(217,112,47,0.7)]" : "border-transparent")
      }
    >
      <div className={"relative aspect-[5/4] w-full transition-[filter,opacity] duration-700 " + (reached ? "" : "opacity-80 grayscale-[0.45]")}>
        <Image src={art} alt={title} fill sizes="(min-width: 1024px) 340px, 90vw" className="object-contain" />
      </div>

      {/* a piece of the app, sitting in the card (it slides up once, when the rider gets here) */}
      <motion.div
        className="mt-3 rounded-2xl bg-surface p-3.5 shadow-sm ring-1 ring-line"
        initial={false}
        animate={still || reached ? { opacity: 1, y: 0 } : { opacity: 0.35, y: 6 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      >
        <Snippet />
      </motion.div>

      <div className="mt-5 flex items-start gap-3 px-1">
        <span
          className={
            "grid h-9 w-9 shrink-0 place-items-center rounded-full font-display text-base font-extrabold transition-colors duration-500 " +
            (reached ? "bg-brand-orange text-[#1A1A1A]" : "bg-sunken text-muted")
          }
        >
          {i + 1}
        </span>
        <div>
          <h3 className="font-display text-xl font-extrabold tracking-tight text-ink sm:text-2xl">{title}</h3>
          <p className="mt-1 text-[0.95rem] leading-relaxed text-muted">{body}</p>
        </div>
      </div>
    </article>
  );
}

/** A pin on the road: the step's number, filled once the rider has passed it. */
function Pin({ n, reached }: { n: number; reached: boolean }) {
  return (
    <span
      className={
        "grid h-9 w-9 place-items-center rounded-full border-2 font-display text-sm font-extrabold transition-colors duration-500 " +
        (reached ? "border-brand-orange bg-brand-orange text-[#1A1A1A]" : "border-line-strong bg-surface text-muted")
      }
    >
      {n}
    </span>
  );
}

/* ── The whole journey ────────────────────────────────────────────────── */

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * Where the rider is on the road (0 at pin 1, 0.5 at pin 2, 1 at pin 3) for how far you've scrolled through the
 * pinned stretch. It slows down at each pin, so every step gets its turn, but never stops: a rider standing still
 * while you keep scrolling (the page is pinned, so nothing else moves) looked like the page had frozen.
 */
function riderAt(p: number) {
  const x = clamp01(p);
  // Slow stretches at each pin (a fifth of the scroll each), quicker riding between them...
  const paced = x < 0.12 ? 0 : x < 0.4 ? ((x - 0.12) / 0.28) * 0.5 : x < 0.6 ? 0.5 : x < 0.88 ? 0.5 + ((x - 0.6) / 0.28) * 0.5 : 1;
  // ...mixed with a steady ride, so it always creeps forward at a quarter of full speed at least.
  return 0.25 * x + 0.75 * paced;
}

/** A step in the phone list: it lights up, with the road leading into it, once it's properly on screen. */
function PhoneStep({ i, title, body, still }: { i: number; title: string; body: string; still: boolean }) {
  const ref = useRef<HTMLLIElement>(null);
  const seen = useInView(ref, { once: true, margin: "0px 0px -35% 0px" });
  const reached = still || seen;
  return (
    <li ref={ref}>
      {i > 0 && (
        <div
          aria-hidden
          className={"mx-auto my-2 h-10 w-0 border-l-[3px] border-dashed transition-colors duration-500 " + (reached ? "border-brand-orange" : "border-line-strong")}
        />
      )}
      <StepCard i={i} reached={reached} title={title} body={body} still={still} />
    </li>
  );
}

/**
 * Wide screens: the section stays on screen while you scroll (it's pinned under the header), and the scrolling drives the rider
 * down the road instead: pin 1, pin 2, pin 3, each step lighting up as the rider reaches it. Then the page carries
 * on. Phones and tablets: no pinning, the three cards one under another, so every swipe moves the page (only one card
 * fits on screen, and pinning it left long stretches where nothing seemed to happen). Reduced motion: no pinning, all lit.
 */
export default function JourneySteps() {
  const t = useT();
  const still = !!useReducedMotion();
  const track = useRef<HTMLDivElement>(null);
  // 0 when the stage pins, 1 as it lets go.
  const { scrollYProgress } = useScroll({ target: track, offset: ["start start", "end end"] });
  const smooth = useSpring(scrollYProgress, { stiffness: 60, damping: 22, mass: 0.6 });
  const pos = useTransform(smooth, riderAt);
  const [reached, setReached] = useState(still ? 2 : 0);
  useMotionValueEvent(pos, "change", (r) => {
    if (still) return;
    const n = r >= 0.97 ? 2 : r >= 0.47 ? 1 : 0;
    if (n !== reached) setReached(n);
  });

  // The rider and the orange "travelled" road, across the three pins.
  const left = useTransform(pos, (r) => `${(1 / 6 + r * (2 / 3)) * 100}%`);
  const travelled = useTransform(pos, (r) => `${r * (2 / 3) * 100}%`);

  const steps = t.how.steps;
  const road = (
    <div role="img" aria-label={t.how.journey.road} className="relative h-24">
      <div className="absolute left-[16.667%] right-[16.667%] top-[70%] border-t-[3px] border-dashed border-line-strong" />
      <motion.div className="absolute left-[16.667%] top-[70%] border-t-[3px] border-dashed border-brand-orange" style={{ width: still ? "66.667%" : travelled }} />
      {[0, 1, 2].map((i) => (
        <span key={i} className="absolute top-[70%] -translate-x-1/2 -translate-y-1/2" style={{ left: `${(1 / 6 + i / 3) * 100}%` }}>
          <Pin n={i + 1} reached={reached >= i} />
        </span>
      ))}
      <motion.div
        className="absolute bottom-[calc(30%+16px)] z-10 w-28 -translate-x-1/2"
        style={{ left: still ? "83.333%" : left }}
      >
        <motion.div animate={still ? undefined : { y: [0, -2, 0] }} transition={{ duration: 0.6, repeat: Infinity, ease: "easeInOut" }}>
          <Image src={rider} alt="" aria-hidden sizes="112px" className="h-auto w-full -scale-x-100" />
        </motion.div>
      </motion.div>
    </div>
  );

  return (
    // The scroll track (wide screens): taller than the screen, so there's room to scroll while the stage stays pinned.
    <div ref={track} className={"relative mt-8 sm:mt-12 " + (still ? "" : "lg:h-[450vh]")}>
      <div className={still ? "" : "lg:sticky lg:top-[72px] lg:flex lg:h-[calc(100svh-72px)] lg:flex-col lg:justify-center"}>
        {/* wide screens: the road over all three cards */}
        <div className="hidden lg:block">
          <div className="mb-4">{road}</div>
          <ol className="grid grid-cols-3 gap-6">
            {steps.map((s, i) => (
              <li key={i}>
                <StepCard i={i} reached={reached >= i} title={s.title} body={s.body} still={still} />
              </li>
            ))}
          </ol>
        </div>

        {/* phones and tablets: the steps one under another */}
        <ol className="mx-auto max-w-md lg:hidden">
          {steps.map((s, i) => (
            <PhoneStep key={i} i={i} title={s.title} body={s.body} still={still} />
          ))}
        </ol>
      </div>
    </div>
  );
}

/** Opens and closes a block smoothly; what's inside stays mounted once it's been opened, so closing animates too. */
export function Revealer({ open, children }: { open: boolean; children: ReactNode }) {
  const still = useReducedMotion();
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return (
    <motion.div
      initial={false}
      animate={open ? { height: "auto", opacity: 1 } : { height: 0, opacity: 0 }}
      transition={{ duration: still ? 0 : 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="overflow-hidden"
      aria-hidden={!open}
    >
      {/* room round the edges, so the demo card's shadow and dot grid aren't clipped while it opens */}
      <div className="-mx-4 px-4 pb-10">{opened ? children : null}</div>
    </motion.div>
  );
}

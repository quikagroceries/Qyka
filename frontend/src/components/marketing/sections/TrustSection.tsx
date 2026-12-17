"use client";

import Image from "next/image";
import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

import { useT } from "@/lib/locale";
import { Reveal } from "@/components/marketing/motion";
import { SectionHeadInline } from "@/components/marketing/SectionHead";

import agentApprove from "@/assets/illustrations/landing/agent-tomato-approve.webp";

/**
 * Why Qyka: the agent at the stall asking "Approve?" (the picture says it all), and beside it what Qyka promises,
 * printed as a market receipt. It prints line by line as it comes into view and ends on the line people remember:
 * hidden charges, ₦0. No floating badges: the illustration and the receipt carry it.
 */

const Tick = () => (
  <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="3.2" aria-hidden>
    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** A row of barcode bars: decoration for the foot of the receipt. */
function Barcode() {
  const bars = [3, 1, 2, 1, 3, 2, 1, 1, 3, 1, 2, 3, 1, 2, 1, 3, 1, 1, 2, 3, 1, 2, 1, 3, 2, 1];
  let x = 0;
  return (
    <svg viewBox="0 0 120 26" className="mx-auto h-7 w-32" aria-hidden>
      {bars.map((w, i) => {
        const r = <rect key={i} x={x} y="0" width={w} height="26" fill={i % 2 ? "transparent" : "#1A1A1A"} />;
        x += w + 1.4;
        return r;
      })}
    </svg>
  );
}

function Receipt() {
  const t = useT();
  const r = t.trust.receipt;
  const still = !!useReducedMotion();
  // The whole receipt is watched (a clipped line can't tell it's on screen); once it's in view, it prints line by line.
  const paper = useRef<HTMLDivElement>(null);
  const seen = useInView(paper, { once: true, amount: 0.35 });
  const line = (i: number) =>
    still
      ? {}
      : {
          initial: { opacity: 0, y: -6, clipPath: "inset(0 0 100% 0)" },
          animate: seen ? { opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" } : undefined,
          transition: { duration: 0.4, delay: 0.2 + i * 0.28, ease: [0.22, 1, 0.36, 1] as const },
        };

  return (
    <div ref={paper} className="relative mx-auto w-full max-w-md lg:mx-0 lg:-rotate-1">
      {/* the paper: a soft shadow, and a torn zigzag along the bottom */}
      <div
        className="relative bg-surface px-6 pb-10 pt-6 shadow-[0_30px_50px_-30px_rgba(90,60,30,0.55)] ring-1 ring-line sm:px-8"
        style={{
          maskImage: "conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg)",
          WebkitMaskImage: "conic-gradient(from -45deg at bottom, #0000, #000 1deg 89deg, #0000 90deg)",
          maskSize: "18px 100%",
          WebkitMaskSize: "18px 100%",
          maskPosition: "50% 0",
          WebkitMaskPosition: "50% 0",
        }}
      >
        <div className="text-center">
          <p className="font-logo text-2xl leading-none text-ink">Qyka</p>
          <p className="mt-2 font-mono text-[0.7rem] font-bold uppercase tracking-[0.2em] text-ink">{r.title}</p>
          <p className="mt-0.5 font-mono text-[0.65rem] uppercase tracking-[0.15em] text-faint">{r.meta}</p>
        </div>
        <div className="my-4 border-t-2 border-dashed border-line-strong" />

        <ul className="space-y-3.5">
          {t.trust.points.map((p, i) => (
            <motion.li key={p.title} {...line(i)}>
              <div className="flex items-baseline gap-2">
                <span className="grid h-5 w-5 shrink-0 translate-y-0.5 place-items-center self-start rounded-full bg-brand-green text-white"><Tick /></span>
                <span className="font-display text-[0.98rem] font-extrabold leading-snug text-ink">{p.title}</span>
                <span aria-hidden className="mb-1 min-w-4 flex-1 border-b-2 border-dotted border-line-strong" />
                <span className="shrink-0 font-mono text-xs font-bold uppercase tracking-wide text-brand-orange-dark">{r.values[i]}</span>
              </div>
              <p className="ml-7 mt-0.5 text-sm leading-relaxed text-muted">{p.body}</p>
            </motion.li>
          ))}
        </ul>

        <div className="my-4 border-t-2 border-dashed border-line-strong" />
        <motion.div {...line(t.trust.points.length)} className="flex items-baseline justify-between gap-3">
          <span className="font-mono text-sm font-bold uppercase tracking-[0.15em] text-ink">{r.hidden}</span>
          <span className="font-display text-3xl font-extrabold text-ink">₦0</span>
        </motion.div>
        <motion.div {...line(t.trust.points.length + 1)} className="mt-5 text-center">
          <Barcode />
          <p className="mt-2 font-hand text-xl leading-tight text-ink/80">{r.thanks}</p>
        </motion.div>
      </div>
    </div>
  );
}

export default function TrustSection() {
  const t = useT();
  return (
    <section className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      {/* phones: headline, picture, receipt. Wide screens: the picture on the left, headline and receipt beside it. */}
      <div className="grid items-center gap-x-14 gap-y-8 lg:grid-cols-[1.05fr_0.95fr] lg:grid-rows-[auto_auto]">
        <Reveal y={20} className="lg:col-start-2 lg:row-start-1 lg:self-end">
          <SectionHeadInline eyebrow={t.trust.eyebrow} title={t.trust.title} />
        </Reveal>

        <Reveal x={-30} y={0} className="relative lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Image
            src={agentApprove}
            alt={t.trust.receipt.art}
            sizes="(min-width: 1024px) 560px, 92vw"
            className="relative mx-auto h-auto w-full max-w-[560px]"
          />
        </Reveal>

        <div className="lg:col-start-2 lg:row-start-2 lg:self-start">
          <Receipt />
        </div>
      </div>
    </section>
  );
}

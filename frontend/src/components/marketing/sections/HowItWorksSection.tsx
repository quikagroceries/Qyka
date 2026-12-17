"use client";

import { useState } from "react";

import { useT } from "@/lib/locale";
import SectionHead from "@/components/marketing/SectionHead";
import OrderSimulator from "@/components/marketing/OrderSimulator";
import JourneySteps, { Revealer } from "@/components/marketing/JourneySteps";

/**
 * How it works, as the order's journey: three illustrated steps joined by a road a rider rides as you scroll
 * (JourneySteps). "Play an order" (OrderSimulator: you run one order yourself, with a guide saying what's happening)
 * is one tap away for anyone who wants to try it, instead of competing with the pictures.
 */
// `caption` was the narrator's line; the narrator no longer rides through this section.
export default function HowItWorksSection(_props: { caption: string }) {
  const t = useT();
  const j = t.how.journey;
  const [demo, setDemo] = useState(false);
  return (
    <section id="how-it-works" className="relative mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-24">
      <SectionHead eyebrow={t.how.eyebrow} title={t.how.title} />
      <JourneySteps />

      <div className="mt-12 flex flex-col items-center gap-2 text-center">
        <button
          type="button"
          onClick={() => setDemo((d) => !d)}
          aria-expanded={demo}
          aria-controls="how-demo"
          className="group/try inline-flex min-h-[52px] items-center gap-2 rounded-full border-2 border-ink bg-surface px-7 font-display font-bold text-ink transition hover:bg-ink hover:text-white active:scale-[0.97]"
        >
          {demo ? j.hideDemo : j.tryIt}
          <svg viewBox="0 0 24 24" className={"h-5 w-5 transition-transform " + (demo ? "rotate-180" : "group-hover/try:translate-y-0.5")} fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {!demo && <p className="text-sm text-muted">{j.tryHint}</p>}
      </div>
      <div id="how-demo">
        <Revealer open={demo}>
          <div className="pt-6 text-center">
            <h3 className="font-display text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">{t.how.sim.title}</h3>
            <p className="mx-auto mt-2 max-w-xl text-muted">{t.how.sim.sub}</p>
          </div>
          <OrderSimulator />
        </Revealer>
      </div>
    </section>
  );
}

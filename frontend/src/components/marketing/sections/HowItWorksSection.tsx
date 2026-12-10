"use client";

import { useRef } from "react";
import { motion, useInView, useReducedMotion } from "framer-motion";

import { useT } from "@/lib/locale";
import SectionHead from "@/components/marketing/SectionHead";
import HowItWorks from "@/components/marketing/HowItWorks";

/**
 * The route an order travels, drawn in pen behind the section: from the top-left, down past the steps, to the
 * bottom-right. It draws itself on once, as the section comes into view.
 */
const ROUTE = "M-40 40 C 120 40, 150 150, 90 260 S 60 470, 250 520 S 520 470, 600 640 S 820 820, 1040 760";

function RouteLine() {
  const ref = useRef<SVGSVGElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.25 });
  const still = useReducedMotion();
  return (
    <svg
      ref={ref}
      aria-hidden
      viewBox="0 0 1000 800"
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-x-0 top-6 -z-0 hidden h-[calc(100%-3rem)] w-full lg:block"
    >
      <defs>
        <mask id="route-reveal" maskUnits="userSpaceOnUse" x="-100" y="-100" width="1200" height="1000">
          <motion.path
            d={ROUTE}
            fill="none"
            stroke="#fff"
            strokeWidth="10"
            vectorEffect="non-scaling-stroke"
            initial={still ? false : { pathLength: 0 }}
            animate={seen ? { pathLength: 1 } : undefined}
            transition={{ duration: 2.4, ease: [0.45, 0, 0.2, 1] }}
          />
        </mask>
      </defs>
      <path
        d={ROUTE}
        mask="url(#route-reveal)"
        fill="none"
        stroke="#D9702F"
        strokeOpacity="0.55"
        strokeWidth="2"
        strokeDasharray="6 6"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

// `caption` was the narrator's line; the narrator no longer rides through this section.
export default function HowItWorksSection(_props: { caption: string }) {
  const t = useT();
  return (
    <section id="how-it-works" className="relative scroll-mt-24 mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
      <RouteLine />
      <div className="relative">
        <SectionHead eyebrow={t.how.eyebrow} title={t.how.title} />
        <HowItWorks />
      </div>
    </section>
  );
}

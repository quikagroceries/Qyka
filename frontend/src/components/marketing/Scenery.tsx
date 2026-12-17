"use client";

import { useRef, type ReactNode } from "react";
import Image, { type StaticImageData } from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "framer-motion";

/**
 * The market carried through the middle of the page. The hero is a drawn market street and the footer a row of
 * stalls; between them each section gets a little of the same world: line drawings standing in the empty margins
 * beside the content (wide screens only, where those margins exist), drifting slightly as you scroll, and a soft
 * produce-coloured light behind it so the page warms and cools as you move through it.
 */

export type MarginArt = {
  src: StaticImageData;
  side: "left" | "right";
  /** From the top of the section, in % of its height. */
  top: number;
  /** Width in px. */
  width: number;
  rotate?: number;
  /** How far it drifts against the scroll, in px (positive drifts up). */
  drift?: number;
  /** Stand in front of the section's card instead of behind it (for a drawing whose speech bubble must show). */
  front?: boolean;
};

const GLOWS = {
  tomato: "#E8644A",
  palm: "#F2C14E",
  leaf: "#7FB069",
  pepper: "#EE9A5A",
} as const;
export type Glow = keyof typeof GLOWS;

function Art({ art, progress }: { art: MarginArt; progress: ReturnType<typeof useScroll>["scrollYProgress"] }) {
  const still = useReducedMotion();
  const y = useTransform(progress, [0, 1], [art.drift ?? 40, -(art.drift ?? 40)]);
  return (
    <motion.div
      aria-hidden
      className={"pointer-events-none absolute hidden xl:block " + (art.front ? "z-20" : "")}
      style={{
        top: `${art.top}%`,
        width: art.width,
        // Half in the margin, tucked just past the content's edge (the content is 72rem wide, centred).
        [art.side]: `max(8px, calc((100vw - 72rem) / 2 - ${art.width * 0.72}px))`,
        rotate: art.rotate ?? 0,
        y: still ? 0 : y,
      }}
    >
      <motion.div
        animate={still ? undefined : { y: [-4, 4, -4] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut", delay: (art.top % 7) / 3 }}
      >
        <Image src={art.src} alt="" className="h-auto w-full drop-shadow-[0_10px_18px_rgba(120,70,30,0.12)]" sizes={`${art.width}px`} />
      </motion.div>
    </motion.div>
  );
}

/** Wraps one section: its margin drawings and its light. */
export function Scene({ children, art = [], glow, glowAt = "left" }: { children: ReactNode; art?: MarginArt[]; glow?: Glow; glowAt?: "left" | "right" }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  return (
    <div ref={ref} className="relative isolate">
      {glow ? (
        <div
          aria-hidden
          className="pointer-events-none absolute top-[12%] -z-10 h-[min(70%,520px)] w-[min(60vw,620px)] rounded-full opacity-[0.22] blur-[90px]"
          style={{ background: GLOWS[glow], [glowAt]: "-6%" }}
        />
      ) : null}
      {art.map((a, i) => (
        <Art key={i} art={a} progress={scrollYProgress} />
      ))}
      {children}
    </div>
  );
}

/**
 * A market stall's striped awning, scalloped along the bottom: the edge you walk under into the markets.
 * Drawn to fill the width; `fill` is the colour of what's below, so the scallops cut into it.
 */
export function AwningEdge({ className = "" }: { className?: string }) {
  const stripes = 24;
  return (
    <svg aria-hidden viewBox="0 0 960 60" preserveAspectRatio="none" className={"block h-[46px] w-full sm:h-[60px] " + className}>
      <defs>
        <clipPath id="awning-shape">
          {/* straight top, a scallop under every stripe */}
          <path
            d={
              "M0 0H960V36" +
              Array.from({ length: stripes }, (_, i) => {
                const w = 960 / stripes;
                const x = 960 - i * w;
                return `Q${x - w / 2} 62 ${x - w} 36`;
              }).join("") +
              "Z"
            }
          />
        </clipPath>
      </defs>
      <g clipPath="url(#awning-shape)">
        {Array.from({ length: stripes }, (_, i) => (
          <rect key={i} x={(960 / stripes) * i} y="0" width={960 / stripes} height="60" fill={i % 2 ? "#FFF6EA" : "#F2B8A2"} />
        ))}
      </g>
      <path
        d={
          "M0 36" +
          Array.from({ length: stripes }, (_, i) => {
            const w = 960 / stripes;
            const x = i * w;
            return `Q${x + w / 2} 62 ${x + w} 36`;
          }).join("")
        }
        fill="none"
        stroke="#1A1A1A"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
      />
      <path d="M0 1H960" stroke="#1A1A1A" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

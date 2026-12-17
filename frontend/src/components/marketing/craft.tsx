"use client";

import { useRef, type CSSProperties, type ReactNode } from "react";
import { motion, useMotionValue, useReducedMotion, useScroll, useSpring, useTransform } from "framer-motion";

/*
 * Small pieces the landing page shares: a dot grid to stand things on,
 * a picture that drifts against the scroll, and a card that tilts toward the pointer.
 */

/** A soft grid of dots, for a stage to stand on. */
export function DotGrid({ className = "", color = "rgba(33,26,20,0.55)" }: { className?: string; color?: string }) {
  return (
    <div
      aria-hidden
      className={"pointer-events-none absolute " + className}
      style={{
        backgroundImage: `radial-gradient(${color} 1.2px, transparent 1.6px)`,
        backgroundSize: "18px 18px",
        maskImage: "radial-gradient(ellipse at center, #000 45%, transparent 78%)",
        WebkitMaskImage: "radial-gradient(ellipse at center, #000 45%, transparent 78%)",
      }}
    />
  );
}

/** Anything that drifts `distance` px against the scroll while its section passes. */
export function Parallax({ children, className = "", distance = 40, style }: { children: ReactNode; className?: string; distance?: number; style?: CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const still = useReducedMotion();
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start end", "end start"] });
  const y = useTransform(scrollYProgress, [0, 1], [distance, -distance]);
  return (
    <motion.div ref={ref} className={className} style={{ ...style, y: still ? 0 : y }}>
      {children}
    </motion.div>
  );
}

/** A card that leans toward the pointer, a few degrees at most, and settles back when it leaves. */
export function Tilt({ children, className = "", max = 8 }: { children: ReactNode; className?: string; max?: number }) {
  const still = useReducedMotion();
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const rotateY = useSpring(useTransform(px, [-0.5, 0.5], [-max, max]), { stiffness: 180, damping: 18 });
  const rotateX = useSpring(useTransform(py, [-0.5, 0.5], [max, -max]), { stiffness: 180, damping: 18 });
  if (still) return <div className={className}>{children}</div>;
  return (
    <div style={{ perspective: 900 }} className={className}>
      <motion.div
        style={{ rotateX, rotateY, transformStyle: "preserve-3d" }}
        onPointerMove={(e) => {
          if (e.pointerType !== "mouse") return;
          const r = e.currentTarget.getBoundingClientRect();
          px.set((e.clientX - r.left) / r.width - 0.5);
          py.set((e.clientY - r.top) / r.height - 0.5);
        }}
        onPointerLeave={() => {
          px.set(0);
          py.set(0);
        }}
      >
        {children}
      </motion.div>
    </div>
  );
}

/**
 * A full-width band of one of the line-drawing textures behind a stretch of the page, faded out at the top and bottom
 * so it melts into the cream on either side. `src` is a file in /public/images.
 */
export function TextureBand({ src, opacity = 0.3, size = "672px auto", children }: { src: string; opacity?: number; size?: string; children: ReactNode }) {
  return (
    <div className="relative">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10"
        style={{
          backgroundImage: `url(${src})`,
          backgroundSize: size,
          opacity,
          maskImage: "linear-gradient(to bottom, transparent, #000 10%, #000 90%, transparent)",
          WebkitMaskImage: "linear-gradient(to bottom, transparent, #000 10%, #000 90%, transparent)",
        }}
      />
      {children}
    </div>
  );
}

/**
 * The landing page's section backgrounds. Each section sits on one full-width band, and no two bands in a row share
 * a colour: the page reads as distinct chapters instead of one long cream sheet. Pick the next section's tone so it
 * differs from the one above it (MarketingPage lists the order).
 */
export const BAND_TONES = {
  cream: "rgb(var(--canvas))",
  paper: "#FFFFFF",
  blush: "#FBEFE3",
} as const;
export type BandTone = keyof typeof BAND_TONES;

/**
 * Every green surface on the marketing site (sections, cards, badges): the market green with the street-map drawing
 * over it, the same as the markets section and "Apply in the Qyka app", so no green is ever just a flat fill.
 */
export const GREEN_MAP: CSSProperties = {
  backgroundColor: "#2F5236",
  backgroundImage: "url(/images/market-map-grid.jpg)",
  // one map stretched over the whole surface (never tiled, so no joins show)
  backgroundSize: "cover",
  backgroundRepeat: "no-repeat",
  backgroundPosition: "center",
};

export function Band({ tone, children, className = "" }: { tone: BandTone; children: ReactNode; className?: string }) {
  return (
    <div className={"relative " + className} style={{ background: BAND_TONES[tone] }} data-band={tone} data-nav-tone={tone === "paper" ? "light" : "cream"}>
      {children}
    </div>
  );
}

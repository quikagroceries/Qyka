"use client";

import { useEffect, useState } from "react";

import { CLOSE_HOUR, OPEN_HOUR } from "@/lib/marketHours";

/*
 * The hero's time of day, on market time (Lagos), so the street looks the way the market really is right now:
 * setting up before it opens, bright through the day, golden as it nears closing, and asleep under lanterns at night.
 * `?time=early|morning|afternoon|golden|night` on the address previews any of them, and so does the dev switch
 * (SkyDevSwitch) while running locally.
 */

export type Sky = "early" | "morning" | "afternoon" | "golden" | "night";
export const SKIES: Sky[] = ["early", "morning", "afternoon", "golden", "night"];

const EARLY_FROM = 6; // traders start setting up
const AFTERNOON_FROM = 12;
const GOLDEN_FROM = 17; // the light goes gold; closing comes into view

// A previewed time of day, if any (from ?time= or the dev switch), shared by everything that shows the sky.
let preview: Sky | null = null;
let previewRead = false;
const listeners = new Set<() => void>();
function readPreview(): Sky | null {
  if (!previewRead && typeof window !== "undefined") {
    previewRead = true;
    const asked = (new URLSearchParams(window.location.search).get("time") ?? window.sessionStorage.getItem("qyka-sky")) as Sky | null;
    preview = asked && SKIES.includes(asked) ? asked : null;
  }
  return preview;
}
/** Preview a time of day (null: back to the real Lagos time). Kept for this tab's session. */
export function setSkyPreview(sky: Sky | null) {
  preview = sky;
  previewRead = true;
  if (sky) window.sessionStorage.setItem("qyka-sky", sky);
  else window.sessionStorage.removeItem("qyka-sky");
  listeners.forEach((f) => f());
}
export function useSkyPreview(): Sky | null {
  const [v, setV] = useState<Sky | null>(null);
  useEffect(() => {
    const f = () => setV(readPreview());
    f();
    listeners.add(f);
    return () => {
      listeners.delete(f);
    };
  }, []);
  return v;
}

/** Hours since midnight in Lagos, with minutes as a fraction. */
export function lagosClock(): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Lagos", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(new Date());
  const h = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const m = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  return h + m / 60;
}

export function skyAt(h: number): Sky {
  if (h >= EARLY_FROM && h < OPEN_HOUR) return "early";
  if (h >= OPEN_HOUR && h < AFTERNOON_FROM) return "morning";
  if (h >= AFTERNOON_FROM && h < GOLDEN_FROM) return "afternoon";
  if (h >= GOLDEN_FROM && h < CLOSE_HOUR) return "golden";
  return "night";
}

/**
 * The sky right now and, near closing, the minutes left. Starts as "morning" for the server render (the real time
 * is only known in the browser) and checks again every half minute, so an open tab drifts from gold to night.
 * Marks <html data-hero-sky> so the header can stay readable over a night sky.
 */
export function useSky(): { sky: Sky; minsLeft: number } {
  const [state, setState] = useState<{ sky: Sky; minsLeft: number }>({ sky: "morning", minsLeft: 0 });
  useEffect(() => {
    const tick = () => {
      const forced = readPreview();
      const h = lagosClock();
      const sky = forced ?? skyAt(h);
      // previewing golden hour outside it: show a believable countdown
      const minsLeft = sky === "golden" && skyAt(h) !== "golden" ? 134 : Math.max(0, Math.round((CLOSE_HOUR - h) * 60));
      setState((s) => (s.sky === sky && s.minsLeft === minsLeft ? s : { sky, minsLeft }));
    };
    tick();
    const id = setInterval(tick, 30_000);
    listeners.add(tick);
    return () => {
      clearInterval(id);
      listeners.delete(tick);
    };
  }, []);
  useEffect(() => {
    document.documentElement.dataset.heroSky = state.sky;
    // the header's colour follows the hero's sky; let it know right away
    requestAnimationFrame(() => window.dispatchEvent(new Event("qyka-navtone")));
    return () => {
      delete document.documentElement.dataset.heroSky;
    };
  }, [state.sky]);
  return state;
}

/** "2h 14m" / "45m" */
export const timeLeft = (mins: number) => (mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`);

/** Each sky, top to bottom. */
export const SKY_GRADIENT: Record<Sky, string> = {
  early: "linear-gradient(to bottom, #F9DCD6 0%, #FBE3D2 45%, #F7D3B8 100%)",
  morning: "linear-gradient(to bottom, #FFF6EA 0%, #FDEEDC 45%, #F8DCC0 100%)",
  afternoon: "linear-gradient(to bottom, #FFF3DD 0%, #FDE5C4 45%, #F6CFA2 100%)",
  golden: "linear-gradient(to bottom, #E9B9B9 0%, #F4BE95 40%, #EFA977 100%)",
  night: "linear-gradient(to bottom, #161C36 0%, #232B4E 50%, #353D66 100%)",
};

/** Where the sun sits and how it looks (no sun at night: the moon takes over). */
export const SUN: Record<Sky, { left: string; top: string; size: string; color: string; halo: string; opacity: number }> = {
  early: { left: "8%", top: "34%", size: "7rem", color: "#F6B2A0", halo: "246,178,160", opacity: 1 },
  morning: { left: "80%", top: "17%", size: "8rem", color: "#F7C59F", halo: "247,197,159", opacity: 1 },
  afternoon: { left: "66%", top: "6%", size: "7rem", color: "#F9D27A", halo: "249,210,122", opacity: 1 },
  golden: { left: "84%", top: "33%", size: "9rem", color: "#F08A4B", halo: "240,138,75", opacity: 1 },
  night: { left: "84%", top: "40%", size: "6rem", color: "#F08A4B", halo: "240,138,75", opacity: 0 },
};

/** A fixed scatter of stars for the night sky (same every visit). */
export const STARS = Array.from({ length: 34 }, (_, i) => {
  const r = (n: number) => {
    const x = Math.sin(i * 12.9898 + n * 78.233) * 43758.5453;
    return x - Math.floor(x);
  };
  return { left: `${(r(1) * 98 + 1).toFixed(1)}%`, top: `${(r(2) * 52 + 2).toFixed(1)}%`, size: r(3) > 0.8 ? 3 : 2, delay: `${(r(4) * 4).toFixed(2)}s`, dur: `${(2.5 + r(5) * 2.5).toFixed(2)}s` };
});

"use client";

import { useEffect, useRef, useState } from "react";
import Image, { type StaticImageData } from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import listShot from "@/assets/guides/send-list-s1-list.jpg";
import marketShot from "@/assets/guides/send-list-s2-market.jpg";
import addressShot from "@/assets/guides/send-list-s3-address.jpg";
import estimateShot from "@/assets/guides/send-list-s4-estimate.jpg";
import ordersShot from "@/assets/guides/track-order-s1-orders.jpg";
import progressShot from "@/assets/guides/track-order-s2-progress.jpg";
import agentShot from "@/assets/guides/track-order-s3-agent.jpg";
import liveShot from "@/assets/guides/track-order-s4-live.jpg";

/**
 * A short how-to, recorded from the real app: a looping, silent clip in a phone frame beside the steps it shows.
 * Tapping a step jumps the clip to that part; the step the clip is on stays highlighted. With reduced motion the
 * clip doesn't play by itself, and the still for the chosen step shows instead.
 */

type Step = { title: string; body: string; at: number; shot: StaticImageData };

export type Guide = {
  id: string;
  title: string;
  sub: string;
  video: string;
  poster: string;
  /** How long the clip runs, in seconds (shown in the list of guides). */
  secs: number;
  steps: Step[];
};

export const SEND_LIST_GUIDE: Guide = {
  id: "guide-send-list",
  title: "Write your list and send it",
  sub: "Half a minute, start to finish. This is the real app.",
  video: "/guides/send-list.mp4",
  poster: "/guides/send-list-poster.jpg",
  secs: 29,
  steps: [
    {
      title: "Write your list",
      body: "Type it like a text to a friend, one item per line. Add the price you have in mind and Qyka reads it for you.",
      at: 0,
      shot: listShot,
    },
    {
      title: "Pick a market",
      body: "Choose where your agent should shop. You can change it later.",
      at: 11.3,
      shot: marketShot,
    },
    {
      title: "Add your address",
      body: "Search your street, then add a landmark, like the gate colour, so your rider finds you.",
      at: 14.0,
      shot: addressShot,
    },
    {
      title: "Check the estimate and place it",
      body: "You see the total before anything is charged. You pay the estimate to start, and whatever isn't spent comes back to your wallet.",
      at: 21.7,
      shot: estimateShot,
    },
  ],
};

export const TRACK_ORDER_GUIDE: Guide = {
  id: "guide-track-order",
  title: "Track your order",
  sub: "See where your order is, from the market to your door.",
  video: "/guides/track-order.mp4",
  poster: "/guides/track-order-poster.jpg",
  secs: 17,
  steps: [
    {
      title: "Open Track",
      body: "Every order in progress is here, with a bar showing how far along it is.",
      at: 0,
      shot: ordersShot,
    },
    {
      title: "See what's happening now",
      body: "Tap the order. It says what your agent is doing right now and which step comes next.",
      at: 3.5,
      shot: progressShot,
    },
    {
      title: "Meet your agent",
      body: "Your agent's name is on the order. Tap Chat with agent to ask about an item or a stall.",
      at: 7.4,
      shot: agentShot,
    },
    {
      title: "Watch items get bought",
      body: "Live from the market ticks each item off as your agent buys it.",
      at: 12.0,
      shot: liveShot,
    },
  ],
};

export const GUIDES: Guide[] = [SEND_LIST_GUIDE, TRACK_ORDER_GUIDE];

export default function HowToGuide({ guide = SEND_LIST_GUIDE }: { guide?: Guide }) {
  const still = useReducedMotion();
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(0);

  // Follow the clip: whichever step its time falls in is the one lit up.
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const onTime = () => {
      let i = 0;
      guide.steps.forEach((s, k) => {
        if (v.currentTime >= s.at) i = k;
      });
      setActive(i);
    };
    v.addEventListener("timeupdate", onTime);
    return () => v.removeEventListener("timeupdate", onTime);
  }, [guide]);

  const jump = (i: number) => {
    setActive(i);
    const v = video.current;
    if (!v) return;
    v.currentTime = guide.steps[i].at + 0.05;
    if (!still) void v.play().catch(() => {});
  };

  return (
    <div id={guide.id} className="scroll-mt-24 grid items-center gap-10 lg:grid-cols-[minmax(0,300px)_1fr] lg:gap-16">
      {/* The phone */}
      <div className="mx-auto w-full max-w-[280px] lg:mx-0">
        <div className="rounded-[2.4rem] border-[9px] border-ink bg-ink shadow-[0_28px_60px_-20px_rgba(33,26,20,0.5)]">
          <div className="relative aspect-[1206/2622] overflow-hidden rounded-[1.8rem] bg-canvas">
            {still ? (
              <Image src={guide.steps[active].shot} alt={guide.steps[active].title} fill sizes="280px" className="object-cover" />
            ) : (
              <video
                ref={video}
                className="absolute inset-0 h-full w-full object-cover"
                src={guide.video}
                poster={guide.poster}
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                aria-label={`${guide.title}, shown in the Qyka app`}
              />
            )}
          </div>
        </div>
      </div>

      {/* The steps */}
      <div>
        <h3 className="font-display text-[clamp(1.6rem,3vw,2.2rem)] font-extrabold leading-tight tracking-[-0.02em] text-ink">{guide.title}</h3>
        <p className="mt-2 text-muted">{guide.sub}</p>

        <ol className="mt-8 space-y-3">
          {guide.steps.map((s, i) => {
            const on = i === active;
            return (
              <li key={s.title}>
                <button
                  type="button"
                  onClick={() => jump(i)}
                  aria-current={on ? "step" : undefined}
                  className={
                    "flex w-full items-center gap-4 rounded-2xl border p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark " +
                    (on ? "border-brand-orange/60 bg-white shadow-sm" : "border-transparent hover:bg-white/60")
                  }
                >
                  <span className="relative h-[92px] w-[52px] shrink-0 overflow-hidden rounded-lg border border-line bg-canvas">
                    <Image src={s.shot} alt="" fill sizes="52px" className="object-cover object-top" />
                  </span>
                  <span className="min-w-0">
                    <span className="flex items-baseline gap-2">
                      <span className={"font-display text-sm font-bold " + (on ? "text-brand-orange-dark" : "text-muted")}>{i + 1}</span>
                      <span className="font-display text-lg font-bold text-ink">{s.title}</span>
                    </span>
                    <span className="mt-1 block text-sm leading-relaxed text-muted">{s.body}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
    </div>
  );
}

/** Guides still to be recorded, listed in the library as coming soon. */
export const UPCOMING: { title: string }[] = [
  { title: "Approve a swap from your agent" },
  { title: "See your final bill and change" },
  { title: "Give the rider your PIN" },
  { title: "Report a problem with an order" },
];

/**
 * The help page's guide library: the guides down the left (the ones still to record marked coming soon), the chosen
 * one playing in a phone in the middle with a progress bar split into its steps and a play/pause button, and its
 * steps on the right (the one playing lit up and filling as it goes; tap one to jump there). With reduced motion the
 * clip doesn't play: the still for the chosen step shows instead.
 */
export function GuideLibrary({ guides = GUIDES }: { guides?: Guide[] }) {
  const still = !!useReducedMotion();
  const [g, setG] = useState(0);
  const guide = guides[g];
  const video = useRef<HTMLVideoElement>(null);
  const [active, setActive] = useState(0);
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(0);
  const [playing, setPlaying] = useState(!still);

  useEffect(() => {
    setActive(0);
    setTime(0);
    setLength(0);
    setPlaying(!still);
  }, [g, still]);

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    const onTime = () => {
      setTime(v.currentTime);
      let i = 0;
      guide.steps.forEach((st, k) => {
        if (v.currentTime >= st.at) i = k;
      });
      setActive(i);
    };
    const onMeta = () => setLength(v.duration || 0);
    v.addEventListener("timeupdate", onTime);
    v.addEventListener("loadedmetadata", onMeta);
    if (v.readyState >= 1) onMeta();
    return () => {
      v.removeEventListener("timeupdate", onTime);
      v.removeEventListener("loadedmetadata", onMeta);
    };
  }, [guide]);

  const jump = (i: number) => {
    setActive(i);
    const v = video.current;
    if (!v) return;
    v.currentTime = guide.steps[i].at + 0.05;
    if (!still) {
      void v.play().catch(() => {});
      setPlaying(true);
    }
  };
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) {
      void v.play().catch(() => {});
      setPlaying(true);
    } else {
      v.pause();
      setPlaying(false);
    }
  };
  // how far through each step the clip is (0 to 1)
  const fill = (i: number) => {
    const start = guide.steps[i].at;
    const end = guide.steps[i + 1]?.at ?? (length || start + 1);
    return Math.min(1, Math.max(0, (time - start) / Math.max(0.1, end - start)));
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,290px)_1fr] lg:items-start lg:gap-10">
      {/* the library */}
      <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:overflow-visible lg:px-0 [&::-webkit-scrollbar]:hidden">
        <p className="mb-3 hidden font-display text-xs font-extrabold uppercase tracking-[0.18em] text-faint lg:block">Guides</p>
        <ul className="flex gap-3 lg:flex-col lg:gap-2">
          {guides.map((gd, i) => {
            const on = i === g;
            return (
              <li key={gd.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => setG(i)}
                  aria-pressed={on}
                  className={
                    "flex w-[15rem] items-center gap-3 rounded-2xl p-2 pr-3 text-left transition lg:w-full " +
                    (on ? "bg-white shadow-[0_14px_30px_-20px_rgba(90,60,30,0.6)] ring-2 ring-brand-orange/60" : "bg-white/70 ring-1 ring-line hover:bg-white")
                  }
                >
                  <span className="relative h-16 w-10 shrink-0 overflow-hidden rounded-lg border border-line bg-canvas">
                    <Image src={gd.steps[0].shot} alt="" fill sizes="40px" className="object-cover object-top" />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-display text-[0.95rem] font-bold leading-snug text-ink">{gd.title}</span>
                    <span className="mt-0.5 block text-xs font-semibold text-muted">{gd.steps.length} steps · {gd.secs}s</span>
                  </span>
                </button>
              </li>
            );
          })}
          {UPCOMING.map((u) => (
            <li key={u.title} className="shrink-0">
              <div className="flex w-[15rem] items-center gap-3 rounded-2xl border border-dashed border-ink/15 p-2 pr-3 lg:w-full">
                <span className="grid h-16 w-10 shrink-0 place-items-center rounded-lg bg-ink/5 text-faint">
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M8 5.5v13l10-6.5z" /></svg>
                </span>
                <span className="min-w-0">
                  <span className="block font-display text-[0.95rem] font-bold leading-snug text-ink/50">{u.title}</span>
                  <span className="mt-0.5 block text-xs font-semibold text-faint">Coming soon</span>
                </span>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {/* the phone, its step-by-step progress, and play/pause */}
      <div className="mx-auto w-full max-w-[270px] lg:mx-0 lg:max-w-none">
        <div className="rounded-[2.4rem] border-[9px] border-ink bg-ink shadow-[0_32px_64px_-24px_rgba(33,26,20,0.55)]">
          <div className="relative aspect-[1206/2622] overflow-hidden rounded-[1.8rem] bg-canvas">
            {still ? (
              <Image src={guide.steps[active].shot} alt={guide.steps[active].title} fill sizes="290px" className="object-cover" />
            ) : (
              <video
                key={guide.id}
                ref={video}
                className="absolute inset-0 h-full w-full object-cover"
                src={guide.video}
                poster={guide.poster}
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                aria-label={`${guide.title}, shown in the Qyka app`}
              />
            )}
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          {!still ? (
            <button
              type="button"
              onClick={toggle}
              aria-label={playing ? "Pause" : "Play"}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-white transition hover:bg-ink/85 active:scale-95"
            >
              {playing ? (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" /></svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden><path d="M8 5.5v13l10-6.5z" /></svg>
              )}
            </button>
          ) : null}
          <div className="flex flex-1 gap-1" aria-hidden>
            {guide.steps.map((st, i) => (
              <span key={st.title} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/15">
                <span className="block h-full rounded-full bg-brand-orange" style={{ width: `${(still ? (i <= active ? 1 : 0) : fill(i)) * 100}%` }} />
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* the steps */}
      <div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div key={guide.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
            <h3 className="font-display text-[clamp(1.6rem,3vw,2.2rem)] font-extrabold leading-tight tracking-[-0.02em] text-ink">{guide.title}</h3>
            <p className="mt-2 text-muted">{guide.sub}</p>
            <ol className="mt-6 space-y-2.5">
              {guide.steps.map((st, i) => {
                const on = i === active;
                return (
                  <li key={st.title}>
                    <button
                      type="button"
                      onClick={() => jump(i)}
                      aria-current={on ? "step" : undefined}
                      className={
                        "relative flex w-full items-center gap-4 overflow-hidden rounded-2xl p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark " +
                        (on ? "bg-white shadow-[0_14px_30px_-22px_rgba(90,60,30,0.6)] ring-1 ring-brand-orange/50" : "bg-white/50 ring-1 ring-transparent hover:bg-white/80")
                      }
                    >
                      <span className="relative h-[92px] w-[52px] shrink-0 overflow-hidden rounded-lg border border-line bg-canvas">
                        <Image src={st.shot} alt="" fill sizes="52px" className="object-cover object-top" />
                      </span>
                      <span className="min-w-0">
                        <span className="flex items-baseline gap-2">
                          <span className={"font-display text-sm font-extrabold " + (on ? "text-brand-orange-dark" : "text-faint")}>{i + 1}</span>
                          <span className="font-display text-lg font-bold text-ink">{st.title}</span>
                        </span>
                        <span className="mt-1 block text-sm leading-relaxed text-muted">{st.body}</span>
                      </span>
                      {/* the step filling as the clip plays through it */}
                      {on && !still ? <span aria-hidden className="absolute bottom-0 left-0 h-[3px] bg-brand-orange" style={{ width: `${fill(i) * 100}%` }} /> : null}
                    </button>
                  </li>
                );
              })}
            </ol>
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

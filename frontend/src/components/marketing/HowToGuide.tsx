"use client";

import { useEffect, useRef, useState } from "react";
import Image, { type StaticImageData } from "next/image";
import { useReducedMotion } from "framer-motion";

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
  steps: Step[];
};

export const SEND_LIST_GUIDE: Guide = {
  id: "guide-send-list",
  title: "Write your list and send it",
  sub: "About a minute, start to finish. This is the real app.",
  video: "/guides/send-list.mp4",
  poster: "/guides/send-list-poster.jpg",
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
      at: 9.2,
      shot: marketShot,
    },
    {
      title: "Add your address",
      body: "Search your street, then add a landmark, like the gate colour, so your rider finds you.",
      at: 11.0,
      shot: addressShot,
    },
    {
      title: "Check the estimate and place it",
      body: "You see the total before anything is charged. A 30% deposit starts the shopping.",
      at: 20.1,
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
      at: 4.0,
      shot: progressShot,
    },
    {
      title: "Meet your agent",
      body: "Your agent's name is on the order. Tap Chat with agent to ask about an item or a stall.",
      at: 8.0,
      shot: agentShot,
    },
    {
      title: "Watch items get bought",
      body: "Live from the market ticks each item off as your agent buys it.",
      at: 11.7,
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

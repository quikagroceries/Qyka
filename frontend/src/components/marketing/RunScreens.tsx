"use client";

import { useEffect, useRef, useState } from "react";
import Image, { type StaticImageData } from "next/image";
import { AnimatePresence, motion, useInView, useReducedMotion } from "framer-motion";

import { usePricing } from "@/lib/usePricing";
import { DOOR, MAP_H, MAP_W, ROUTE, StreetMap } from "@/components/marketing/OrderSimulator";

import tomatoes from "@/assets/illustrations/tomatoes.webp";
import garri from "@/assets/illustrations/garri.webp";
import riderArt from "@/assets/illustrations/landing/dispatch-rider.webp";

/*
 * The app screens behind "A run / A delivery, start to finish", one per step, each playing its little moment when it
 * becomes the step on show (`active`), and from the start again whenever it comes back. They follow what the app
 * really does: an agent accepts a run, checks photos and prices with the customer (anything over the estimate needs
 * their OK), pays the stall's confirmed account from the run's float and attaches the purchase photo, and the hub
 * shopkeeper ticks the order off against its list. A rider claims one delivery at a time, shows a 4-digit code to
 * collect it at the hub, rides it over and enters the customer's code at the door. Pay comes from Qyka's live rates;
 * items, stalls and names are examples.
 */

export type Role = "agent" | "rider";

const naira = (n: number) => `₦${Math.round(n).toLocaleString()}`;

/** Counts 0, 1, 2… every `ms` while active (one step of the little story per beat); straight to the end when still. */
function useBeats(active: boolean, beats: number, ms = 900) {
  const still = !!useReducedMotion();
  const [b, setB] = useState(0);
  useEffect(() => {
    if (!active) return setB(0);
    if (still) return setB(beats);
    setB(0);
    const timers = Array.from({ length: beats }, (_, i) => setTimeout(() => setB(i + 1), 600 + i * ms));
    return () => timers.forEach(clearTimeout);
  }, [active, beats, ms, still]);
  return b;
}

function Tick({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3.4" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

const Pop = ({ show, children, className = "" }: { show: boolean; children: React.ReactNode; className?: string }) => (
  <AnimatePresence initial={false}>
    {show ? (
      <motion.div initial={{ opacity: 0, y: 10, scale: 0.97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0 }} transition={{ type: "spring", stiffness: 380, damping: 28 }} className={className}>
        {children}
      </motion.div>
    ) : null}
  </AnimatePresence>
);

function Bar({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="border-b border-line bg-surface px-4 pb-3 pt-2">
      <p className="font-display text-base font-extrabold text-ink">{title}</p>
      {sub ? <p className="text-[0.7rem] font-semibold text-muted">{sub}</p> : null}
    </div>
  );
}

const Btn = ({ on, children, tone = "ink" }: { on?: boolean; children: React.ReactNode; tone?: "ink" | "green" }) => (
  <span
    className={
      "flex h-10 items-center justify-center gap-1.5 rounded-full font-display text-sm font-bold transition-all duration-300 " +
      (tone === "green" ? "bg-brand-green text-white" : on ? "scale-[0.97] bg-ink/80 text-white" : "bg-ink text-white")
    }
  >
    {children}
  </span>
);

/* ---------------------------------------------------------------- agent ---------------------------------------------------------------- */

function AgentAccept({ active }: { active: boolean }) {
  const pay = usePricing().agentBasePay;
  const b = useBeats(active, 2, 1100);
  const items = ["Tomatoes · 2 pints", "Garri · 2 cups", "Eggs · 1 crate", "Pepper · 1 bag", "Onions · 5", "Plantain · 1 bunch"];
  return (
    <>
      <Bar title="New run" sub="Your market · just now" />
      <div className="flex-1 space-y-2 p-3">
        <div className="rounded-2xl bg-white p-3 ring-1 ring-line">
          <div className="flex items-baseline justify-between">
            <p className="text-sm font-bold text-ink">6 items</p>
            <p className="font-display text-lg font-extrabold text-brand-green">{naira(pay)}</p>
          </div>
          <ul className="mt-2 space-y-1">
            {items.map((it) => (
              <li key={it} className="flex items-center gap-2 text-[0.78rem] text-ink/80">
                <span className="h-1.5 w-1.5 rounded-full bg-brand-orange" />
                {it}
              </li>
            ))}
          </ul>
        </div>
        <p className="px-1 text-[0.7rem] text-muted">Shopped with this run&apos;s float. Nothing from your pocket.</p>
      </div>
      <div className="p-3">
        {b >= 2 ? (
          <Pop show className="rounded-2xl bg-brand-green px-3 py-3 text-center font-display text-sm font-bold text-white">
            Run accepted · start shopping
          </Pop>
        ) : (
          <div className="grid grid-cols-[1fr_1.6fr] gap-2">
            <span className="flex h-10 items-center justify-center rounded-full bg-sunken font-display text-sm font-bold text-muted">Pass</span>
            <Btn on={b >= 1}>Accept run</Btn>
          </div>
        )}
      </div>
    </>
  );
}

function AgentChat({ active }: { active: boolean }) {
  const b = useBeats(active, 5, 950);
  return (
    <>
      <Bar title="Chat with Tola" sub="Customer · run in progress" />
      <div className="flex flex-1 flex-col gap-2 overflow-hidden bg-canvas p-3 text-[0.78rem]">
        <Pop show={b >= 1} className="max-w-[82%] self-end rounded-2xl rounded-br-md bg-brand-orange/90 p-2 text-[#1A1A1A]">
          <span className="relative mb-1 block h-20 overflow-hidden rounded-xl bg-white/60">
            <Image src={tomatoes} alt="" fill sizes="160px" className="object-contain p-1" />
          </span>
          Tomatoes look fresh. 2 pints for ₦3,200.
        </Pop>
        <Pop show={b >= 2} className="max-w-[70%] self-start rounded-2xl rounded-bl-md bg-white px-3 py-2 text-ink ring-1 ring-line">
          Perfect, go ahead 👍
        </Pop>
        <Pop show={b >= 3} className="max-w-[82%] self-end rounded-2xl rounded-br-md bg-brand-orange/90 p-2 text-[#1A1A1A]">
          <span className="relative mb-1 block h-16 overflow-hidden rounded-xl bg-white/60">
            <Image src={garri} alt="" fill sizes="160px" className="object-contain p-1" />
          </span>
          Garri is ₦200 over the estimate today.
        </Pop>
        <Pop show={b >= 4} className="self-start rounded-2xl rounded-bl-md bg-white p-2 ring-1 ring-line">
          <p className="px-1 text-ink">Approve +₦200 for garri?</p>
          <span className={"mt-1.5 flex h-8 items-center justify-center gap-1 rounded-full text-xs font-bold " + (b >= 5 ? "bg-brand-green text-white" : "bg-ink text-white")}>
            {b >= 5 ? <><Tick /> Approved by Tola</> : "Approve"}
          </span>
        </Pop>
      </div>
      <div className="border-t border-line bg-surface px-3 py-2 text-[0.7rem] text-muted">Anything over the estimate waits for the customer&apos;s OK.</div>
    </>
  );
}

function AgentPay({ active }: { active: boolean }) {
  const b = useBeats(active, 4, 950);
  const FLOAT = 8400;
  const left = b >= 2 ? FLOAT - 3200 : FLOAT;
  return (
    <>
      <Bar title="Pay a stall" sub="From this run's float" />
      <div className="flex-1 space-y-2 p-3">
        <div className="rounded-2xl bg-white p-3 ring-1 ring-line">
          <p className="text-sm font-bold text-ink">Mama Kemi · tomatoes</p>
          <p className="mt-0.5 inline-flex items-center gap-1 text-[0.7rem] font-semibold text-brand-green"><Tick className="h-2.5 w-2.5" /> Confirmed stall · GTBank ••4821</p>
          <p className="mt-3 font-display text-3xl font-extrabold tabular-nums text-ink">₦3,200</p>
        </div>
        <div className="rounded-2xl bg-canvas p-3">
          <div className="flex justify-between text-[0.75rem] font-semibold text-ink"><span>Float left</span><span className="tabular-nums">{naira(left)}</span></div>
          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white">
            <motion.div className="h-full rounded-full bg-brand-orange" animate={{ width: `${(left / FLOAT) * 100}%` }} transition={{ duration: 0.5 }} />
          </div>
        </div>
        <Pop show={b >= 3} className="flex items-center gap-3 rounded-2xl bg-white p-2 ring-1 ring-line">
          <span className="relative h-12 w-12 overflow-hidden rounded-xl bg-canvas"><Image src={tomatoes} alt="" fill sizes="48px" className="object-contain p-1" /></span>
          <span className="flex-1 text-[0.75rem] font-semibold text-ink">Purchase photo</span>
          <span className={"inline-flex items-center gap-1 rounded-full px-2 py-1 text-[0.68rem] font-bold " + (b >= 4 ? "bg-brand-green/15 text-brand-green" : "bg-sunken text-muted")}>
            {b >= 4 ? <><Tick className="h-2.5 w-2.5" /> Attached</> : "Uploading…"}
          </span>
        </Pop>
      </div>
      <div className="p-3">
        {b >= 2 ? <Btn tone="green"><Tick className="h-3.5 w-3.5" /> Sent to Mama Kemi</Btn> : <Btn on={b >= 1}>Pay ₦3,200</Btn>}
      </div>
    </>
  );
}

function AgentHub({ active }: { active: boolean }) {
  const pay = usePricing().agentBasePay;
  const items = ["Tomatoes", "Garri", "Eggs", "Pepper", "Onions", "Plantain"];
  const b = useBeats(active, items.length + 2, 450);
  const done = b > items.length;
  return (
    <>
      <Bar title="Drop at the hub" sub="The shopkeeper checks it against the list" />
      <div className="flex-1 p-3">
        <div className="rounded-2xl bg-white p-3 ring-1 ring-line">
          <div className="flex justify-between text-sm font-bold text-ink"><span>Checked in</span><span className="tabular-nums text-muted">{Math.min(b, items.length)}/{items.length}</span></div>
          <ul className="mt-2 space-y-1.5">
            {items.map((it, i) => (
              <li key={it} className="flex items-center justify-between text-[0.8rem]">
                <span className={i < b ? "text-ink" : "text-faint"}>{it}</span>
                <motion.span initial={false} animate={{ scale: i < b ? 1 : 0 }} className="grid h-4 w-4 place-items-center rounded-full bg-brand-green text-white"><Tick className="h-2.5 w-2.5" /></motion.span>
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="p-3">
        <Pop show={done} className="rounded-2xl bg-brand-green p-3 text-center text-white">
          <p className="font-display text-sm font-bold">Received by the hub · run done</p>
          <p className="mt-0.5 font-display text-2xl font-extrabold">+{naira(pay)}</p>
          {b > items.length + 1 ? <p className="text-[0.7rem] text-white/80">Paid once the customer confirms it arrived</p> : null}
        </Pop>
      </div>
    </>
  );
}

/* ---------------------------------------------------------------- rider ---------------------------------------------------------------- */

function RiderClaim({ active }: { active: boolean }) {
  const pay = usePricing().riderPay;
  const b = useBeats(active, 2, 1100);
  const jobs = [
    { what: "6 items · 2.1 km", sub: "Ready at your market's hub" },
    { what: "4 items · 3.4 km", sub: "Ready at your market's hub" },
  ];
  return (
    <>
      <Bar title="Ready to deliver" sub="First to claim gets it" />
      <div className="flex-1 space-y-2 p-3">
        {jobs.map((j, i) => (
          <div key={j.what} className={"rounded-2xl bg-white p-3 ring-1 ring-line transition-opacity duration-500 " + (b >= 2 && i === 1 ? "opacity-45" : "")}>
            <div className="flex items-baseline justify-between">
              <p className="text-sm font-bold text-ink">{j.what}</p>
              <p className="font-display text-lg font-extrabold text-brand-green">{naira(pay)}</p>
            </div>
            <p className="text-[0.72rem] text-muted">{j.sub}</p>
            <div className="mt-2">
              {i === 0 ? (
                b >= 2 ? <Btn tone="green"><Tick className="h-3.5 w-3.5" /> Yours · go to the hub</Btn> : <Btn on={b >= 1}>Claim</Btn>
              ) : (
                <span className="flex h-10 items-center justify-center rounded-full bg-sunken font-display text-xs font-bold text-muted">{b >= 2 ? "One at a time" : "Claim"}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function RiderCollect({ active }: { active: boolean }) {
  const b = useBeats(active, 2, 1400);
  return (
    <>
      <Bar title="Collect at the hub" sub="Show the shopkeeper your code" />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4">
        <p className="text-[0.75rem] font-semibold text-muted">Your pickup code</p>
        <div className="flex gap-2">
          {"7315".split("").map((d, i) => (
            <motion.span
              key={i}
              initial={false}
              animate={{ y: b >= 1 ? 0 : 6, opacity: b >= 1 ? 1 : 0.4 }}
              transition={{ delay: i * 0.08 }}
              className="grid h-14 w-12 place-items-center rounded-2xl bg-[#FBE7D5] font-display text-3xl font-extrabold text-ink"
            >
              {d}
            </motion.span>
          ))}
        </div>
        <Pop show={b >= 2} className="w-full rounded-2xl bg-brand-green p-3 text-center text-white">
          <p className="inline-flex items-center gap-1.5 font-display text-sm font-bold"><Tick className="h-3.5 w-3.5" /> Code checked · order handed over</p>
          <p className="text-[0.7rem] text-white/80">6 items, checked and sealed at the hub</p>
        </Pop>
      </div>
    </>
  );
}

function RiderRide({ active }: { active: boolean }) {
  const still = !!useReducedMotion();
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (active) setRun((r) => r + 1);
  }, [active]);
  return (
    <>
      <div className="relative flex-1 overflow-hidden bg-[#F2EFE8]">
        <svg key={run} viewBox={`0 0 ${MAP_W} ${MAP_H}`} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full font-sans" aria-hidden>
          <StreetMap />
          <path d={ROUTE} fill="none" stroke="#D9702F" strokeOpacity="0.2" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          <path d={ROUTE} fill="none" stroke="#EE9A5A" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          <g transform={`translate(${DOOR.x} ${DOOR.y})`}>
            <circle r="13" fill="#EE9A5A" stroke="#fff" strokeWidth="2.5" />
            <path d="M-6 0l6 -5l6 5v6h-12z" fill="#fff" />
          </g>
          <g transform={still || !active ? `translate(${DOOR.x} ${DOOR.y - 26})` : undefined}>
            <circle r="17" fill="#fff" stroke="#EAD9C4" strokeWidth="1.5" />
            <image href={riderArt.src} x="-14" y="-12" width="28" height="24" />
            {!still && active ? <animateMotion dur="5s" fill="freeze" path={ROUTE} /> : null}
          </g>
        </svg>
      </div>
      <div className="flex items-center gap-3 border-t border-line bg-surface p-3">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-[#FBE7D5] font-display font-extrabold text-brand-orange-dark">T</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-ink">Tola A.</span>
          <span className="block truncate text-[0.72rem] text-muted">14 Church St · gate with the blue door</span>
        </span>
        <span className="rounded-full bg-ink px-3 py-1.5 text-xs font-bold text-white">Call</span>
      </div>
    </>
  );
}

function RiderCode({ active }: { active: boolean }) {
  const pay = usePricing().riderPay;
  const code = "4829";
  const b = useBeats(active, code.length + 1, 550);
  return (
    <>
      <Bar title="At the door" sub="Ask the customer for their code" />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-4">
        <div className="flex gap-2">
          {code.split("").map((d, i) => (
            <span key={i} className={"grid h-14 w-12 place-items-center rounded-2xl font-display text-3xl font-extrabold transition-colors duration-300 " + (i < b ? "bg-[#FBE7D5] text-ink" : "bg-sunken text-transparent")}>
              {i < b ? d : "•"}
            </span>
          ))}
        </div>
        <Pop show={b > code.length} className="w-full rounded-2xl bg-brand-green p-3 text-center text-white">
          <p className="inline-flex items-center gap-1.5 font-display text-sm font-bold"><Tick className="h-3.5 w-3.5" /> Delivered</p>
          <p className="font-display text-2xl font-extrabold">+{naira(pay)}</p>
          <p className="text-[0.7rem] text-white/80">Lands when Tola confirms she got it</p>
        </Pop>
      </div>
    </>
  );
}

const SCREENS: Record<Role, ((p: { active: boolean }) => React.ReactElement)[]> = {
  agent: [AgentAccept, AgentChat, AgentPay, AgentHub],
  rider: [RiderClaim, RiderCollect, RiderRide, RiderCode],
};

/*
 * Real screen recordings from the app, one per step, where we have them (public/videos, made on the simulator with
 * demo accounts and a local test order). A role listed here plays its clips in the phone instead of the drawn screens.
 */
const CLIPS: Partial<Record<Role, string[]>> = {
  agent: ["/videos/agent-run-1", "/videos/agent-run-2", "/videos/agent-run-3", "/videos/agent-run-4"],
};

const PHONE = "rounded-[2.4rem] border-[9px] border-ink bg-ink shadow-[0_32px_64px_-24px_rgba(33,26,20,0.55)]";

/** The phone with step `step`'s drawn screen, for a role that has no recordings yet. */
function DrawnPhone({ role, step, active }: { role: Role; step: number; active: boolean }) {
  const Screen = SCREENS[role][Math.min(step, SCREENS[role].length - 1)];
  return (
    <div className={PHONE}>
      <div className="relative flex aspect-[9/18.5] flex-col overflow-hidden rounded-[1.9rem] bg-canvas">
        <div className="flex items-center justify-between bg-surface px-5 pb-1 pt-2.5 text-[0.65rem] font-bold text-ink">
          <span>09:41</span>
          <span className="h-4 w-16 rounded-full bg-ink" />
          <span className="flex items-center gap-1">
            <span className="h-2 w-3 rounded-sm bg-ink/70" />
            <span className="h-2 w-4 rounded-sm border border-ink/60" />
          </span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={`${role}-${step}`}
            initial={{ opacity: 0, x: 16 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -16 }}
            transition={{ duration: 0.25 }}
            className="flex flex-1 flex-col overflow-hidden"
          >
            <Screen active={active} />
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** How long a drawn screen stays up before the next step (a recording stays for as long as it runs). */
const DRAWN_MS = 7000;

export type RunStep = { title: string; body: string; art: StaticImageData };

/**
 * A run (or a delivery), start to finish, in the same player as the help page's guides (HowToGuide's GuideLibrary):
 * the phone with a play/pause button and a bar split into the steps under it, and the steps beside it, the one playing
 * lit up and filling as it goes; tap one to jump there. Each step has its own recording, and the next one follows on
 * when it ends. It only runs while it's on the screen, and with reduced motion it stays on the chosen step's still.
 */
export function RunPlayer({ role, steps }: { role: Role; steps: RunStep[] }) {
  const still = !!useReducedMotion();
  const clips = CLIPS[role];
  const root = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const seen = useInView(root, { amount: 0.25 });
  const [active, setActive] = useState(0);
  const [part, setPart] = useState(0); // how far through this step, 0 to 1
  const [paused, setPaused] = useState(false);
  const running = seen && !paused && !still;
  const src = clips?.[Math.min(active, clips.length - 1)];

  const jump = (i: number) => {
    setPart(0);
    setActive(i);
    setPaused(false);
    if (i === active && video.current) video.current.currentTime = 0;
  };
  const next = () => {
    setPart(0);
    setActive((i) => (i + 1) % steps.length);
  };

  // recordings: play or hold the clip for the step on show
  useEffect(() => {
    const v = video.current;
    if (!v) return;
    if (running) void v.play().catch(() => {});
    else v.pause();
  }, [running, src]);

  // drawn screens: a clock moves the bar along, then on to the next step
  useEffect(() => {
    if (clips || !running) return;
    const t = setInterval(() => setPart((p) => Math.min(1, p + 100 / DRAWN_MS)), 100);
    return () => clearInterval(t);
  }, [clips, running, active]);
  useEffect(() => {
    if (clips || part < 1) return;
    setPart(0);
    setActive((i) => (i + 1) % steps.length);
  }, [clips, part, steps.length]);

  const fill = (i: number) => (i < active ? 1 : i > active ? 0 : still ? 1 : part);

  return (
    <div ref={root} className="grid gap-10 lg:grid-cols-[minmax(0,290px)_1fr] lg:items-center lg:gap-16">
      {/* the phone, its step-by-step progress, and play/pause */}
      <div className="mx-auto w-full max-w-[270px] lg:mx-0 lg:max-w-none">
        {src ? (
          <div className={PHONE}>
            <div className="relative aspect-[1206/2622] overflow-hidden rounded-[1.8rem] bg-canvas">
              {still ? (
                <Image src={`${src}.webp`} alt={steps[active].title} fill sizes="290px" className="object-cover" />
              ) : (
                <video
                  key={src}
                  ref={video}
                  className="absolute inset-0 h-full w-full object-cover"
                  poster={`${src}.webp`}
                  muted
                  playsInline
                  preload="metadata"
                  onTimeUpdate={(e) => setPart(e.currentTarget.duration ? e.currentTarget.currentTime / e.currentTarget.duration : 0)}
                  onEnded={next}
                  aria-label={`${steps[active].title}, shown in the Qyka app`}
                >
                  <source src={`${src}.webm`} type="video/webm" />
                  <source src={`${src}.mp4`} type="video/mp4" />
                </video>
              )}
            </div>
          </div>
        ) : (
          <DrawnPhone role={role} step={active} active={seen} />
        )}
        <div className="mt-4 flex items-center gap-3">
          {!still ? (
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              aria-label={paused ? "Play" : "Pause"}
              className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-white transition hover:bg-ink/85 active:scale-95"
            >
              <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden>
                <path d={paused ? "M8 5.5v13l10-6.5z" : "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"} />
              </svg>
            </button>
          ) : null}
          <div className="flex flex-1 gap-1" aria-hidden>
            {steps.map((s, i) => (
              <span key={s.title} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/15">
                <span className="block h-full rounded-full bg-brand-orange" style={{ width: `${fill(i) * 100}%` }} />
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* the steps */}
      <ol className="space-y-2.5">
        {steps.map((s, i) => {
          const on = i === active;
          return (
            <li key={s.title}>
              <button
                type="button"
                onClick={() => jump(i)}
                aria-current={on ? "step" : undefined}
                className={
                  "relative flex w-full items-center gap-4 overflow-hidden rounded-2xl p-3 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark " +
                  (on ? "bg-white shadow-[0_14px_30px_-22px_rgba(90,60,30,0.6)] ring-1 ring-brand-orange/50" : "bg-white/50 ring-1 ring-transparent hover:bg-white/80")
                }
              >
                {clips ? (
                  <span className="relative h-[92px] w-[52px] shrink-0 overflow-hidden rounded-lg border border-line bg-canvas">
                    <Image src={`${clips[Math.min(i, clips.length - 1)]}.webp`} alt="" fill sizes="52px" className="object-cover object-top" />
                  </span>
                ) : (
                  <span className="relative h-[92px] w-[72px] shrink-0 overflow-hidden rounded-lg border border-line bg-canvas">
                    <Image src={s.art} alt="" fill sizes="72px" className="object-contain p-1" />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="flex items-baseline gap-2">
                    <span className={"font-display text-sm font-extrabold " + (on ? "text-brand-orange-dark" : "text-faint")}>{i + 1}</span>
                    <span className="font-display text-lg font-bold text-ink">{s.title}</span>
                  </span>
                  <span className="mt-1 block text-sm leading-relaxed text-muted">{s.body}</span>
                </span>
                {on && !still ? <span aria-hidden className="absolute bottom-0 left-0 h-[3px] bg-brand-orange" style={{ width: `${part * 100}%` }} /> : null}
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

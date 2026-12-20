"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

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
  const items = ["Tomatoes · 2 paint", "Garri · 2 cups", "Eggs · 1 crate", "Pepper · 1 bag", "Onions · 5", "Plantain · 1 bunch"];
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
          Tomatoes look fresh. 2 paint for ₦3,200.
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

/** The phone, showing step `step`'s screen for `role`. */
/*
 * Real screen recordings from the app, one per step, where we have them (public/videos, made on the simulator with
 * demo accounts and a local test order). A role listed here plays its clips in the phone instead of the drawn screens.
 */
const CLIPS: Partial<Record<Role, string[]>> = {
  agent: ["/videos/agent-run-1", "/videos/agent-run-2", "/videos/agent-run-3", "/videos/agent-run-4"],
};

/** One step's recording: plays from the start whenever its step comes on, loops, and rests on its poster when still. */
function Clip({ src, active }: { src: string; active: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  const still = !!useReducedMotion();
  useEffect(() => {
    const v = ref.current;
    if (!v || still) return;
    if (active) {
      v.currentTime = 0;
      void v.play().catch(() => {});
    } else v.pause();
  }, [active, still, src]);
  return (
    <video ref={ref} className="h-full w-full object-cover" poster={`${src}.webp`} muted playsInline loop preload="metadata" aria-hidden>
      <source src={`${src}.webm`} type="video/webm" />
      <source src={`${src}.mp4`} type="video/mp4" />
    </video>
  );
}

export function RunPhone({ role, step, active, className = "" }: { role: Role; step: number; active: boolean; className?: string }) {
  const clips = CLIPS[role];
  if (clips) {
    const src = clips[Math.min(step, clips.length - 1)];
    return (
      <div className={"rounded-[2.4rem] border-[8px] border-ink bg-ink shadow-[0_40px_70px_-30px_rgba(33,26,20,0.6)] " + className}>
        <div className="relative aspect-[1206/2622] overflow-hidden rounded-[1.9rem] bg-canvas">
          <Clip key={src} src={src} active={active} />
        </div>
      </div>
    );
  }
  const Screen = SCREENS[role][Math.min(step, SCREENS[role].length - 1)];
  return (
    <div className={"rounded-[2.4rem] border-[8px] border-ink bg-ink shadow-[0_40px_70px_-30px_rgba(33,26,20,0.6)] " + className}>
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

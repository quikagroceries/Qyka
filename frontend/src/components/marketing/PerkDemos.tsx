"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, animate, motion, useInView, useReducedMotion } from "framer-motion";

import { usePricing } from "@/lib/usePricing";

/*
 * The perks on the agent and rider pages, each shown working rather than just claimed, in a small panel above its
 * title:
 *   hours   - an "available" switch: on, and runs (or deliveries) for you come in to accept; off, and nothing does.
 *   paid    - completed jobs arriving one by one, each adding the live per-job pay to "this week".
 *   float   - a run's authorised float being spent stall by stall with photo proof, and ₦0 from your pocket.
 *   checked - the hub shopkeeper ticking an order off against its list and sealing it, ready to ride.
 * The amounts come from Qyka's live rates; the items and stalls are examples.
 */

export type PerkDemo = "hours" | "paid" | "float" | "checked";
export type Role = "agent" | "rider";

const naira = (n: number) => `₦${Math.round(n).toLocaleString()}`;

function Tick({ className = "h-3 w-3" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3.4" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Plays once, the first time the panel is mostly on screen (or straight away for reduced motion). */
function usePlay() {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.6 });
  const still = !!useReducedMotion();
  return { ref, go: seen || still, still };
}

function Hours({ role }: { role: Role }) {
  const live = usePricing();
  const pay = role === "agent" ? live.agentBasePay : live.riderPay;
  const [on, setOn] = useState(true);
  const [taken, setTaken] = useState<number | null>(null);
  const jobs =
    role === "agent"
      ? [
          { what: "6 items · your market", pay },
          { what: "11 items · your market", pay },
        ]
      : [
          { what: "Hub → 2.1 km away", pay },
          { what: "Hub → 3.4 km away", pay },
        ];
  return (
    <div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => {
          setOn((v) => !v);
          setTaken(null);
        }}
        className="flex w-full items-center justify-between rounded-xl bg-canvas px-3 py-2.5 text-left"
      >
        <span className="text-sm font-bold text-ink">{role === "agent" ? "Available for runs" : "Online for deliveries"}</span>
        <span className={"relative h-6 w-11 rounded-full transition-colors duration-300 " + (on ? "bg-brand-green" : "bg-line-strong")}>
          <motion.span
            className="absolute top-0.5 h-5 w-5 rounded-full bg-white shadow"
            animate={{ left: on ? 22 : 2 }}
            transition={{ type: "spring", stiffness: 500, damping: 32 }}
          />
        </span>
      </button>
      <div className="mt-2 min-h-[6.5rem]">
        <AnimatePresence mode="popLayout" initial={false}>
          {on ? (
            jobs.map((j, i) => (
              <motion.div
                key={j.what}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ delay: i * 0.08 }}
                className="mt-1.5 flex items-center justify-between gap-2 rounded-xl border border-line bg-white px-3 py-2"
              >
                <span className="min-w-0">
                  <span className="block truncate text-[0.8rem] font-semibold text-ink">{j.what}</span>
                  <span className="block text-xs font-bold text-[#3F6B45]">{naira(j.pay)}</span>
                </span>
                {taken === i ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-green/15 px-2.5 py-1 text-xs font-bold text-brand-green">
                    <Tick /> {role === "agent" ? "Yours" : "Claimed"}
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => setTaken(i)}
                    className="rounded-full bg-ink px-3 py-1 text-xs font-bold text-white transition hover:bg-ink/85 active:scale-95"
                  >
                    {role === "agent" ? "Accept" : "Claim"}
                  </button>
                )}
              </motion.div>
            ))
          ) : (
            <motion.p
              key="off"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="grid min-h-[6.5rem] place-items-center rounded-xl border border-dashed border-line-strong px-4 text-center text-[0.8rem] text-muted"
            >
              {role === "agent" ? "You're off. No runs come to you until you switch back on." : "You're offline. Nothing comes to you until you switch back on."}
            </motion.p>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function Paid({ role, dark = false }: { role: Role; dark?: boolean }) {
  const live = usePricing();
  const pay = role === "agent" ? live.agentBasePay : live.riderPay;
  const { ref, go, still } = usePlay();
  const [shown, setShown] = useState(0);
  const [total, setTotal] = useState(0);
  const runs = 4;
  useEffect(() => {
    if (!go) return;
    if (still) {
      setShown(runs);
      setTotal(runs * pay);
      return;
    }
    const timers = Array.from({ length: runs }, (_, i) => setTimeout(() => setShown(i + 1), 500 + i * 900));
    return () => timers.forEach(clearTimeout);
  }, [go, still, pay]);
  useEffect(() => {
    if (still) return;
    const c = animate(total, shown * pay, { duration: 0.6, onUpdate: (v) => setTotal(v) });
    return () => c.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, pay, still]);
  return (
    <div ref={ref}>
      <div className={"rounded-2xl px-4 py-4 " + (dark ? "bg-white/10" : "bg-canvas")}>
        <span className={"text-sm font-bold " + (dark ? "text-[#FFF6EA]/70" : "text-ink")}>This week</span>
        <span className={"block font-display text-5xl font-extrabold tabular-nums tracking-tight " + (dark ? "text-[#FFF6EA]" : "text-[#3F6B45]")}>{naira(total)}</span>
      </div>
      <ul className="mt-2 min-h-[11rem] space-y-1.5">
        {Array.from({ length: shown }, (_, i) => (
          <motion.li
            key={i}
            initial={still ? false : { opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            className={"flex items-center justify-between rounded-xl border px-3 py-2.5 text-[0.85rem] " + (dark ? "border-white/10 bg-white/5" : "border-line bg-white")}
          >
            <span className={"inline-flex items-center gap-2 font-semibold " + (dark ? "text-[#FFF6EA]" : "text-ink")}>
              <span className="grid h-5 w-5 place-items-center rounded-full bg-brand-green text-white"><Tick /></span>
              {role === "agent" ? "Customer confirmed" : "Delivered"}
            </span>
            <span className={"font-bold tabular-nums " + (dark ? "text-brand-orange" : "text-[#3F6B45]")}>+{naira(pay)}</span>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

function Float() {
  const { ref, go, still } = usePlay();
  const FLOAT = 8400;
  const spends = [
    { stall: "Tomato & pepper stall", amt: 3200 },
    { stall: "Garri seller", amt: 2600 },
    { stall: "Egg stall", amt: 2400 },
  ];
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!go) return;
    if (still) return setShown(spends.length);
    const timers = spends.map((_, i) => setTimeout(() => setShown(i + 1), 500 + i * 800));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, still]);
  const used = spends.slice(0, shown).reduce((t, s) => t + s.amt, 0);
  return (
    <div ref={ref}>
      <div className="rounded-xl bg-canvas px-3 py-2.5">
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-bold text-ink">Float for this run</span>
          <span className="font-bold tabular-nums text-ink">{naira(FLOAT)}</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white">
          <motion.div className="h-full rounded-full bg-brand-orange" animate={{ width: `${(used / FLOAT) * 100}%` }} transition={{ duration: 0.5 }} />
        </div>
      </div>
      <ul className="mt-2 space-y-1">
        {spends.slice(0, shown).map((s) => (
          <motion.li key={s.stall} initial={still ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-between gap-2 px-1 text-[0.78rem]">
            <span className="min-w-0 truncate text-ink">{s.stall}</span>
            <span className="inline-flex shrink-0 items-center gap-1.5">
              <span className="tabular-nums text-muted">{naira(s.amt)}</span>
              <span className="inline-flex items-center gap-0.5 rounded-full bg-brand-green/15 px-1.5 py-0.5 text-[0.65rem] font-bold text-brand-green"><Tick className="h-2.5 w-2.5" /> photo</span>
            </span>
          </motion.li>
        ))}
      </ul>
      <div className="mt-2 flex items-baseline justify-between rounded-xl border border-dashed border-brand-green/40 px-3 py-2">
        <span className="text-sm font-bold text-ink">From your pocket</span>
        <span className="font-display text-2xl font-extrabold text-[#3F6B45]">₦0</span>
      </div>
    </div>
  );
}

function Checked() {
  const { ref, go, still } = usePlay();
  const items = ["Tomatoes · 2 paint", "Garri · 2 cups", "Eggs · 1 crate", "Pepper · 1 bag"];
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (!go) return;
    if (still) return setShown(items.length + 1);
    const timers = Array.from({ length: items.length + 1 }, (_, i) => setTimeout(() => setShown(i + 1), 500 + i * 550));
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go, still]);
  const sealed = shown > items.length;
  return (
    <div ref={ref}>
      <div className="flex items-baseline justify-between rounded-xl bg-canvas px-3 py-2.5 text-sm">
        <span className="font-bold text-ink">Checked at the hub</span>
        <span className="font-bold tabular-nums text-muted">{Math.min(shown, items.length)}/{items.length}</span>
      </div>
      <ul className="mt-2 space-y-1 px-1">
        {items.map((it, i) => (
          <li key={it} className="flex items-center justify-between text-[0.8rem]">
            <span className={i < shown ? "text-ink" : "text-faint"}>{it}</span>
            <motion.span
              className="grid h-4 w-4 place-items-center rounded-full bg-brand-green text-white"
              initial={false}
              animate={{ scale: i < shown ? 1 : 0, opacity: i < shown ? 1 : 0 }}
              transition={{ type: "spring", stiffness: 500, damping: 24 }}
            >
              <Tick className="h-2.5 w-2.5" />
            </motion.span>
          </li>
        ))}
      </ul>
      <motion.div
        initial={false}
        animate={{ opacity: sealed ? 1 : 0.35 }}
        className={"mt-2 flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-bold " + (sealed ? "bg-brand-green text-white" : "bg-canvas text-muted")}
      >
        {sealed ? <Tick className="h-3.5 w-3.5" /> : null}
        {sealed ? "Sealed · ready to ride" : "Being checked…"}
      </motion.div>
    </div>
  );
}

export function PerkDemoView({ demo, role, dark = false }: { demo: PerkDemo; role: Role; dark?: boolean }) {
  if (demo === "hours") return <Hours role={role} />;
  if (demo === "paid") return <Paid role={role} dark={dark} />;
  if (demo === "float") return <Float />;
  return <Checked />;
}

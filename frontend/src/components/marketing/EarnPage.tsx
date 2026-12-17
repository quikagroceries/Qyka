"use client";

import { usePricing } from "@/lib/usePricing";
import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useInView, useMotionValueEvent, useScroll, useSpring, useTransform } from "framer-motion";
import Link from "next/link";
import Image, { type StaticImageData } from "next/image";
import MarketingHeader from "@/components/marketing/MarketingHeader";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import HelpWidget from "@/components/marketing/HelpWidget";
import { Reveal, Stagger, StaggerItem } from "@/components/marketing/motion";
import { WordReveal } from "@/components/marketing/anim";
import { useReducedMotion } from "framer-motion";
import { ListSlip, SLIP_ROW, SLIP_TITLE } from "@/components/marketing/paper";
import stalls from "@/assets/illustrations/landing/hero/stalls.webp";
import front from "@/assets/illustrations/landing/hero/front.webp";
import back from "@/assets/illustrations/landing/hero/back.webp";
import cloud1 from "@/assets/illustrations/landing/hero/cloud-1.webp";
import cloud3 from "@/assets/illustrations/landing/hero/cloud-3.webp";
import LaunchSlip from "@/components/marketing/LaunchSlip";
import { GREEN_MAP } from "@/components/marketing/craft";
import { PerkDemoView, type PerkDemo } from "@/components/marketing/PerkDemos";
import { RunPhone } from "@/components/marketing/RunScreens";
import { WAITLIST_FORM_ID } from "@/components/marketing/sections/WaitlistSection";
import StoreButtons from "@/components/marketing/StoreButtons";
import { isLive, type Platform } from "@/lib/appLinks";
import { useT } from "@/lib/locale";

export type EarnConfig = {
  eyebrow: string;
  title: string;
  titleAccent: string; // the underlined part of the headline
  lede: string;
  cta: string;
  // The market street from the home page, with this job's person in it: standing in the road, or riding across it.
  hero: { character: StaticImageData; motion: "stand" | "ride" };
  /** What's good about the job, each shown working in a little demo (see PerkDemos). */
  perks: { title: string; body: string; demo: PerkDemo }[];
  /** The heading over the perks ("The deal"). */
  perksTitle: string;
  dayTitle: string;
  day: { title: string; body: string; art: StaticImageData }[];
  /** "Is this you?": each one asked in turn; `ifNot` is the honest answer for a "Not really", with somewhere to go. */
  fit: { title: string; body: string; ifNot: string; elsewhere?: { label: string; href: string } }[];
  requirements: string[];
  faq: { q: string; a: string }[];
  // Submitted straight to the backend (POST /agent-applications/public) and
  // shown to admins under Agents / Riders - no account or email needed.
  // `type: "market"` renders the live market list; "tel" a phone keyboard.
  form: {
    kind: "agent" | "rider";
    heading: string;
    fields: { key: "full_name" | "phone" | "market_id" | "area" | "vehicle"; label: string; required?: boolean; type?: "text" | "tel" | "market" }[];
    art: StaticImageData;
  };
  // Earnings estimate: `pay` picks which live figure (set by Qyka, see Admin > Platform and Delivery pay) it multiplies.
  estimator?: { pay: "agent" | "rider"; unit: string; min: number; max: number; start: number; footnote: string };
  // Applying happens in the Qyka app (the full registration, saved as you go); the website only takes waitlist sign-ups.
  // `steps`: what the sign-up in the app asks for, ticked off on the apply slip; `done`: the line under the stamp.
  app: { body: string; steps: string[]; done: string; webTitle: string; webBody: string };
  other: { label: string; href: string; art: StaticImageData; blurb: string };
};

function Eyebrow({ children }: { children: string }) {
  return <p className="font-display text-sm font-bold uppercase tracking-[0.12em] text-brand-orange-dark">{children}</p>;
}
function H2({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="mt-2 font-display text-[clamp(2rem,4.5vw,3.25rem)] font-extrabold leading-tight tracking-tight text-ink">
      {children}
    </h2>
  );
}

/** Your week, as a payslip: slide how much you'd do, and see roughly what it pays (from Qyka's live rates). */
function Estimator({ cfg }: { cfg: NonNullable<EarnConfig["estimator"]> }) {
  const [n, setN] = useState(cfg.start);
  const live = usePricing();
  const perUnit = cfg.pay === "agent" ? live.agentBasePay : live.riderPay;
  const one = cfg.unit.toLowerCase().replace(/s$/, "");
  return (
    <div className="w-full -rotate-1">
      <div className="bg-canvas px-6 pb-9 pt-6 shadow-[0_30px_50px_-30px_rgba(90,60,30,0.55)] ring-1 ring-line sm:px-8 [mask-image:conic-gradient(from_-45deg_at_bottom,#0000,#000_1deg_89deg,#0000_90deg)] [mask-position:50%_0] [mask-size:18px_100%]">
        <div className="text-center">
          <p className="font-logo text-2xl leading-none text-ink">Qyka</p>
          <p className="mt-2 font-mono text-[0.7rem] font-bold uppercase tracking-[0.2em] text-ink">Your week · estimate</p>
        </div>
        <div className="my-4 border-t-2 border-dashed border-line-strong" />

        <label htmlFor="est" className="flex items-baseline justify-between font-mono text-xs font-bold uppercase tracking-[0.12em] text-ink">
          <span>{cfg.unit} this week</span>
          <span className="font-display text-2xl tabular-nums tracking-normal">{n}</span>
        </label>
        <input id="est" type="range" min={cfg.min} max={cfg.max} value={n} onChange={(e) => setN(Number(e.target.value))} className="mt-3 w-full accent-brand-orange" />
        <p className="mt-1 flex justify-between font-mono text-[0.65rem] text-faint"><span>{cfg.min}</span><span>{cfg.max}</span></p>

        <div className="my-4 border-t-2 border-dashed border-line-strong" />
        <p className="flex items-baseline justify-between font-mono text-xs uppercase tracking-[0.12em] text-muted">
          <span>{n} × ₦{perUnit.toLocaleString()}</span>
          <span>per {one}</span>
        </p>
        <div className="mt-3 flex items-baseline justify-between">
          <span className="font-mono text-sm font-bold uppercase tracking-[0.15em] text-ink">You earn</span>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.span
              key={n}
              initial={{ opacity: 0, y: 8, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={{ type: "spring", stiffness: 400, damping: 24 }}
              className="font-display text-4xl font-extrabold tabular-nums text-brand-orange-dark sm:text-5xl"
            >
              ₦{(n * perUnit).toLocaleString()}
            </motion.span>
          </AnimatePresence>
        </div>
        <p className="mt-4 text-xs leading-relaxed text-faint">{cfg.footnote}</p>
      </div>
    </div>
  );
}

/**
 * "Is this you?" as three quick questions, one card at a time: That's me, or Not really. Answer and the card flicks
 * away and the next comes up off the stack. At the end: all three, and it sounds like you (apply, and see what a week
 * pays on the payslip beside it); anything else, an honest word on each "not really", and somewhere better to go if
 * there is one. Start again any time.
 */
function FitQuiz({ fit }: { fit: EarnConfig["fit"] }) {
  const still = !!useReducedMotion();
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [dir, setDir] = useState<1 | -1>(1);
  const at = answers.length;
  const done = at >= fit.length;
  const nos = fit.filter((_, i) => answers[i] === false);
  const answer = (yes: boolean) => {
    setDir(yes ? 1 : -1);
    setAnswers((a) => [...a, yes]);
  };
  const tick = (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3.2" aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  return (
    <div className="mt-8">
      {/* where you are */}
      <div className="mb-4 flex items-center gap-3">
        <div className="flex flex-1 gap-1.5" aria-hidden>
          {fit.map((_, i) => (
            <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink/10">
              <motion.span
                className={"block h-full rounded-full " + (answers[i] === false ? "bg-ink/35" : "bg-brand-orange")}
                initial={false}
                animate={{ width: i < at ? "100%" : "0%" }}
                transition={{ duration: still ? 0 : 0.35 }}
              />
            </span>
          ))}
        </div>
        <span className="text-xs font-bold tabular-nums text-faint">{done ? "Done" : `Question ${at + 1} of ${fit.length}`}</span>
      </div>

      <div className="relative min-h-[17rem]">
        {/* the rest of the stack, peeking out behind */}
        {!done &&
          [2, 1].map((k) =>
            at + k < fit.length ? (
              <span
                key={k}
                aria-hidden
                className="absolute inset-x-0 top-0 h-full rounded-[1.75rem] border border-line bg-canvas"
                style={{ transform: `translateY(${k * 10}px) scale(${1 - k * 0.04})`, opacity: 1 - k * 0.3 }}
              />
            ) : null,
          )}
        <AnimatePresence mode="popLayout" initial={false} custom={dir}>
          {!done ? (
            <motion.div
              key={at}
              custom={dir}
              variants={{
                in: { opacity: 0, y: 14, scale: 0.97 },
                show: { opacity: 1, y: 0, x: 0, rotate: 0, scale: 1 },
                out: (d: number) => ({ opacity: 0, x: d * 140, rotate: d * 6 }),
              }}
              initial={still ? false : "in"}
              animate="show"
              exit={still ? undefined : "out"}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className="relative rounded-[1.75rem] border border-line bg-white p-6 shadow-[0_24px_40px_-28px_rgba(90,60,30,0.55)] sm:p-7"
            >
              <p className="font-hand text-xl leading-none text-brand-orange-dark">Sound like you?</p>
              <h3 className="mt-3 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{fit[at].title}</h3>
              <p className="mt-2 text-lg leading-relaxed text-muted">{fit[at].body}</p>
              <div className="mt-6 grid grid-cols-[1.4fr_1fr] gap-2.5">
                <button
                  type="button"
                  onClick={() => answer(true)}
                  className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-full bg-ink font-display font-bold text-white transition hover:bg-ink/85 active:scale-[0.97]"
                >
                  {tick} That&apos;s me
                </button>
                <button
                  type="button"
                  onClick={() => answer(false)}
                  className="inline-flex min-h-[52px] items-center justify-center rounded-full border-2 border-ink/15 font-display font-bold text-ink transition hover:border-ink/35 active:scale-[0.97]"
                >
                  Not really
                </button>
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="result"
              initial={still ? false : { opacity: 0, y: 14, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              className={"relative rounded-[1.75rem] p-6 sm:p-7 " + (nos.length ? "border border-line bg-white" : "text-[#FFF6EA]")}
              style={nos.length ? undefined : GREEN_MAP}
            >
              {nos.length === 0 ? (
                <>
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-brand-green text-white">
                    <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
                  </span>
                  <h3 className="mt-4 font-display text-3xl font-extrabold tracking-tight">Sounds like you.</h3>
                  <p className="mt-2 text-lg leading-relaxed text-[#FFF6EA]/75">All three. Registration is done in the app, and it saves as you go.</p>
                  <div className="mt-6 flex flex-wrap items-center gap-3">
                    <a href="#apply" className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-brand-orange px-6 font-display font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark">
                      Apply in the app →
                    </a>
                    <span className="hidden text-sm font-semibold text-[#FFF6EA]/70 lg:inline">See what a week pays on the payslip →</span>
                  </div>
                </>
              ) : (
                <>
                  <p className="font-hand text-xl leading-none text-brand-orange-dark">{fit.length - nos.length} of {fit.length}</p>
                  <h3 className="mt-2 font-display text-3xl font-extrabold tracking-tight text-ink">{nos.length === fit.length ? "Maybe not this one." : "Nearly there."}</h3>
                  <ul className="mt-4 space-y-3">
                    {nos.map((f) => (
                      <li key={f.title} className="rounded-2xl bg-canvas p-4">
                        <p className="font-display font-bold text-ink">{f.title}</p>
                        <p className="mt-1 text-[0.95rem] leading-relaxed text-muted">{f.ifNot}</p>
                        {f.elsewhere ? (
                          <a href={f.elsewhere.href} className="mt-2 inline-block font-display text-sm font-bold text-brand-orange-dark hover:underline">
                            {f.elsewhere.label} →
                          </a>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                  <a href="#apply" className="mt-5 inline-flex min-h-[48px] items-center rounded-full bg-ink px-6 font-display font-bold text-white transition hover:bg-ink/85">
                    Apply anyway →
                  </a>
                </>
              )}
              <button
                type="button"
                onClick={() => setAnswers([])}
                className={"mt-4 block text-sm font-bold underline-offset-4 hover:underline " + (nos.length ? "text-muted" : "text-[#FFF6EA]/70")}
              >
                ↺ Start again
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

const PINS = ["#E8644A", "#5B7F3A", "#EE9A5A", "#2F5236"];
const TILTS = [-0.7, 0.5, -0.4, 0.8, -0.5, 0.3];

/** The questions, as notes pinned to a market board (the same as the home page's FAQ). */
function Faq({ items }: { items: { q: string; a: string }[] }) {
  const [open, setOpen] = useState<number | null>(0);
  const still = useReducedMotion();
  return (
    <ul className="space-y-5">
      {items.map((it, i) => {
        const isOpen = open === i;
        return (
          <motion.li
            key={it.q}
            animate={{ rotate: still || isOpen ? 0 : TILTS[i % TILTS.length] }}
            transition={{ type: "spring", stiffness: 260, damping: 26 }}
            className={
              "relative rounded-[1.1rem] bg-surface transition-shadow duration-300 " +
              (isOpen ? "shadow-[0_26px_40px_-24px_rgba(90,60,30,0.6)] ring-2 ring-brand-orange/60" : "shadow-[0_8px_18px_-14px_rgba(90,60,30,0.55)] ring-1 ring-black/5")
            }
          >
            <span aria-hidden className="absolute -top-2.5 left-1/2 block h-5 w-5 -translate-x-1/2 rounded-full shadow-[0_3px_4px_rgba(0,0,0,0.3),inset_-2px_-3px_0_rgba(0,0,0,0.18),inset_2px_2px_0_rgba(255,255,255,0.35)]" style={{ background: isOpen ? "#D9702F" : PINS[i % PINS.length] }} />
            <button
              type="button"
              onClick={() => setOpen(isOpen ? null : i)}
              aria-expanded={isOpen}
              className="group flex w-full items-start gap-4 px-5 pb-4 pt-5 text-left sm:px-6"
            >
              <span className="font-display text-sm font-extrabold tabular-nums text-faint">Q{i + 1}</span>
              <span className="min-w-0 flex-1 font-display text-lg font-bold leading-snug text-ink transition-colors group-hover:text-brand-orange-dark">{it.q}</span>
              <span className={"grid h-8 w-8 shrink-0 place-items-center rounded-full transition duration-300 " + (isOpen ? "rotate-45 bg-brand-orange text-[#1A1A1A]" : "bg-sunken text-ink group-hover:bg-[#FBE7D5]")}>
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg>
              </span>
            </button>
            <AnimatePresence initial={false}>
              {isOpen && (
                <motion.div
                  key="a"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden"
                >
                  <p className="mx-5 mb-5 border-t-2 border-dashed border-line pt-4 leading-relaxed text-ink/80 sm:mx-6">{it.a}</p>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.li>
        );
      })}
    </ul>
  );
}

/** The top of the page: the home page's sky and market street, with this job's person in the road. */
function EarnHero({ cfg }: { cfg: EarnConfig }) {
  const words = cfg.titleAccent.split(" ");
  return (
    <section
      data-nav-tone="light"
      className="relative -mt-16 overflow-hidden pt-16 sm:-mt-[72px] sm:pt-[72px]"
      style={{ background: "linear-gradient(to bottom, #FFF6EA 0%, #FDEEDC 50%, #F8DCC0 100%)" }}
    >
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute right-[6%] top-[6%] h-16 w-16 rounded-full bg-[#F7C59F] shadow-[0_0_0_18px_rgba(247,197,159,0.35),0_0_0_40px_rgba(247,197,159,0.15)] sm:right-[12%] sm:top-[14%] sm:h-28 sm:w-28" />
        {[{ src: cloud1, top: "10%", w: "clamp(80px,12vw,200px)", d: 100, delay: -30 }, { src: cloud3, top: "4%", w: "clamp(60px,7vw,130px)", d: 120, delay: -80 }].map((c, i) => (
          <div key={i} className="qyka-motion absolute left-0" style={{ top: c.top, width: c.w, animation: `qyka-drift ${c.d}s linear ${c.delay}s infinite` }}>
            <Image src={c.src} alt="" sizes="200px" className="h-auto w-full" />
          </div>
        ))}
      </div>

      <div className="relative z-10 mx-auto max-w-4xl px-4 pt-10 text-center sm:px-6 sm:pt-14">
        <Reveal y={10}>
          {/* who this page is for, as a little Qyka ID tag: their picture, the page, and the job's name (orange for
              agents, market green for riders, the same colours as their badges on the home page) */}
          <span
            className={
              "inline-flex items-center gap-2.5 rounded-full p-1 pr-4 shadow-[0_10px_24px_-14px_rgba(60,40,20,0.55)] " +
              (cfg.form.kind === "rider" ? "text-[#FFF6EA]" : "bg-brand-orange text-[#1A1A1A]")
            }
            style={cfg.form.kind === "rider" ? GREEN_MAP : undefined}
          >
            <span className="relative h-8 w-8 overflow-hidden rounded-full bg-white">
              <Image src={cfg.hero.character} alt="" fill sizes="32px" className="object-contain object-top p-0.5" />
            </span>
            <span className="font-display text-xs font-extrabold uppercase tracking-[0.16em]">{cfg.eyebrow}</span>
            <span aria-hidden className={"h-3.5 w-px " + (cfg.form.kind === "rider" ? "bg-[#FFF6EA]/30" : "bg-[#1A1A1A]/25")} />
            <span className="font-display text-sm font-bold">{cfg.form.kind === "rider" ? "Dispatch rider" : "Shopper agent"}</span>
          </span>
        </Reveal>
        <h1 className="mt-5 font-display text-[clamp(2.5rem,6.4vw,5.2rem)] font-extrabold leading-[0.98] tracking-[-0.035em] text-ink">
          <span className="block"><WordReveal key={cfg.title} text={cfg.title} /></span>
          <span className="relative inline-block text-brand-orange-dark">
            <WordReveal key={cfg.titleAccent} text={words.join(" ")} delay={0.25} />
            <svg aria-hidden viewBox="0 0 300 20" preserveAspectRatio="none" className="absolute -bottom-1.5 left-0 h-3 w-full text-brand-orange">
              <motion.path d="M4 14 C 80 4, 180 4, 296 10" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.8, delay: 1, ease: "easeOut" }} />
            </svg>
          </span>
        </h1>
        <Reveal y={16} delay={0.35}>
          <p className="mx-auto mt-6 max-w-2xl text-balance text-lg leading-relaxed text-ink/70 sm:text-xl">{cfg.lede}</p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a href="#apply" className="inline-flex min-h-[56px] items-center rounded-full bg-ink px-8 font-display text-lg font-bold text-white shadow-md transition hover:bg-ink/85 active:scale-[0.98]">
              {cfg.cta}
            </a>
            <a href="#day" className="inline-flex min-h-[56px] items-center rounded-full bg-white px-7 font-display text-lg font-bold text-ink ring-1 ring-[#EBD7C3] transition hover:bg-[#FBE7D5] active:scale-[0.98]">
              See how it works
            </a>
          </div>
        </Reveal>
      </div>

      {/* the market street, with this job's person in the road */}
      <div aria-hidden className="pointer-events-none relative mt-4 flex justify-center sm:-mt-[2vw]">
        <div className="relative aspect-[3/1] w-[250vw] shrink-0 sm:w-[max(100vw,1400px)]">
          <div className="absolute inset-x-0 top-[-14%] h-full"><Image src={back} alt="" sizes="100vw" className="h-full w-full object-cover opacity-90" /></div>
          <div className="absolute inset-0"><Image src={stalls} alt="" priority sizes="100vw" className="h-full w-full object-cover" /></div>
          {cfg.hero.motion === "stand" ? (
            <div className="absolute bottom-[9%] left-[46%] w-[8%]">
              <Image src={cfg.hero.character} alt="" sizes="140px" className="h-auto w-full" />
            </div>
          ) : (
            <div className="absolute inset-x-0 bottom-[11%] h-[30%] overflow-hidden">
              <div className="qyka-motion absolute bottom-0 left-0 w-[12%]" style={{ animation: "qyka-ride 9s linear 0.6s infinite" }}>
                <div className="qyka-motion" style={{ animation: "qyka-bob 0.45s ease-in-out infinite" }}>
                  <Image src={cfg.hero.character} alt="" sizes="200px" className="h-auto w-full" />
                </div>
              </div>
            </div>
          )}
          <div className="absolute inset-0"><Image src={front} alt="" sizes="100vw" className="h-full w-full object-cover" /></div>
        </div>
      </div>
    </section>
  );
}

/** The sign-up, as a list on the shared slip: each thing ticks off as it scrolls into view, then "Approved" is stamped. */
function SignUpSlip({ cfg }: { cfg: EarnConfig }) {
  const still = !!useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { once: true, amount: 0.5 });
  const done = still || seen;
  const n = cfg.app.steps.length;
  return (
    <div ref={ref} className="relative mx-auto w-full max-w-[24rem] rotate-[1.5deg]">
      <ListSlip>
        <p className={SLIP_TITLE}>{cfg.form.kind === "rider" ? "My rider sign-up" : "My agent sign-up"}</p>
        <ul>
          {cfg.app.steps.map((step, i) => (
            <li key={step} className={SLIP_ROW + " justify-between gap-2"}>
              <span className="relative min-w-0 truncate">
                {step}
                <motion.span
                  aria-hidden
                  className="absolute left-[-2%] top-1/2 h-[2.5px] w-[104%] origin-left -rotate-1 rounded-full bg-brand-orange-dark"
                  initial={{ scaleX: still ? 1 : 0 }}
                  animate={{ scaleX: done ? 1 : 0 }}
                  transition={{ duration: 0.4, delay: still ? 0 : 0.4 + i * 0.5, ease: [0.65, 0, 0.35, 1] }}
                />
              </span>
              <motion.svg
                viewBox="0 0 24 24"
                className="h-6 w-6 shrink-0 text-brand-green"
                aria-hidden
                initial={{ opacity: still ? 1 : 0, scale: still ? 1 : 0.4 }}
                animate={{ opacity: done ? 1 : 0, scale: done ? 1 : 0.4 }}
                transition={{ type: "spring", stiffness: 380, damping: 18, delay: still ? 0 : 0.75 + i * 0.5 }}
              >
                <path d="M4 13c2.2 1.6 3.9 3.4 5.3 5.6C12 12 15.8 7 21 3.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
              </motion.svg>
            </li>
          ))}
        </ul>
        {/* and then: approved, stamped on */}
        <div className="relative mt-3 h-[72px]">
          <motion.div
            className="absolute left-0 top-0 inline-flex -rotate-6 items-center gap-2 rounded-xl border-[3px] border-brand-green px-4 py-1.5 font-display text-2xl font-extrabold uppercase tracking-[0.12em] text-brand-green"
            initial={still ? false : { opacity: 0, scale: 1.8 }}
            animate={done ? { opacity: 1, scale: 1 } : { opacity: 0, scale: 1.8 }}
            transition={{ type: "spring", stiffness: 420, damping: 16, delay: still ? 0 : 0.9 + n * 0.5 }}
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="3.2" aria-hidden><path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
            Approved
          </motion.div>
          <motion.p
            className="absolute bottom-0 left-0 font-hand text-[1.15rem] leading-tight text-ink/70"
            initial={{ opacity: still ? 1 : 0 }}
            animate={{ opacity: done ? 1 : 0 }}
            transition={{ delay: still ? 0 : 1.2 + n * 0.5 }}
          >
            {cfg.app.done}
          </motion.p>
        </div>
      </ListSlip>
    </div>
  );
}

/**
 * Apply: the one thing these pages ask for, on the deep market green. What the sign-up asks for (ticked off on the
 * slip, then stamped Approved), the store buttons, and until the app is out, "tell me when it's out" and the waitlist.
 */
function ApplySection({ cfg }: { cfg: EarnConfig }) {
  const t = useT();
  const [platform, setPlatform] = useState<Platform | null>(null);
  const slip = useRef<HTMLInputElement>(null);
  const live = isLive("qyka");
  return (
    <section id="apply" data-nav-tone="green" className="relative scroll-mt-16 overflow-hidden" style={GREEN_MAP}>
      <div className="relative mx-auto grid max-w-6xl items-start gap-14 px-4 py-20 sm:px-6 sm:py-28 lg:grid-cols-[1.05fr_0.95fr]">
        <Reveal x={-24} y={0}>
          <p className="font-display text-sm font-bold uppercase tracking-[0.14em] text-[#F7C59F]">Apply</p>
          <h2 className="mt-2 font-display text-[clamp(2.3rem,5vw,3.8rem)] font-extrabold leading-[1.02] tracking-[-0.03em] text-[#FFF6EA]">
            Apply in the <span className="text-brand-orange">Qyka app.</span>
          </h2>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-[#FFF6EA]/75">{cfg.app.body}</p>
          <StoreButtons app="qyka" onComingSoon={(p) => { setPlatform(p); slip.current?.focus(); }} className="mt-8" />
          {live ? null : (
            <div className="mt-8 max-w-md">
              <LaunchSlip ref={slip} app="qyka" title={t.app.slipTitle} platform={platform} onPlatform={setPlatform} className="-rotate-1" />
            </div>
          )}
          {/* not out in your city yet: the waitlist, in one line */}
          <p className="mt-8 max-w-md text-[#FFF6EA]/75">
            <span className="font-display font-bold text-[#FFF6EA]">{cfg.app.webTitle}</span>{" "}
            <Link href={`/?role=${cfg.form.kind === "rider" ? "rider" : "agent"}#${WAITLIST_FORM_ID}`} className="font-bold text-brand-orange underline-offset-4 hover:underline">
              Join the waitlist →
            </Link>
          </p>
        </Reveal>
        <Reveal x={24} y={0} className="lg:sticky lg:top-28 lg:pt-6">
          <SignUpSlip cfg={cfg} />
        </Reveal>
      </div>
    </section>
  );
}

/** One step's own phone (phones and tablets, where there's no room to pin one beside the steps): plays when it's on screen. */
function StepPhone({ role, step }: { role: "agent" | "rider"; step: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const seen = useInView(ref, { amount: 0.55 });
  return (
    <div ref={ref} className="mb-5 lg:hidden">
      <RunPhone role={role} step={step} active={seen} className="mx-auto w-[min(250px,72vw)]" />
    </div>
  );
}

/**
 * A run (or a delivery), start to finish, told on the phone you'd do it on: on a wide screen the phone stays pinned on
 * the left while the steps go by on the right, and switches to each step's app screen as that step reaches the
 * middle of the screen, playing its moment. On phones each step carries its own phone. On the market collage.
 */
function DayStory({ cfg }: { cfg: EarnConfig }) {
  const role = cfg.form.kind;
  const [active, setActive] = useState(0);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setActive(Number((e.target as HTMLElement).dataset.i))),
      { rootMargin: "-45% 0px -45% 0px" },
    );
    items.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);
  return (
    <div className="mt-10 grid gap-8 lg:mt-4 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-16">
      {/* the pinned phone, and where you are in the steps */}
      <div className="hidden lg:block">
        <div className="sticky top-[max(6rem,calc(50vh-19rem))]">
          <RunPhone role={role} step={active} active className="mx-auto w-[300px]" />
          <div className="mt-5 flex justify-center gap-2" aria-hidden>
            {cfg.day.map((_, i) => (
              <span key={i} className={"h-2 rounded-full transition-all duration-300 " + (i === active ? "w-7 bg-brand-orange" : "w-2 bg-ink/20")} />
            ))}
          </div>
        </div>
      </div>
      <ol className="space-y-6 lg:space-y-0">
        {cfg.day.map((d, i) => {
          const on = i === active;
          return (
            <li
              key={d.title}
              ref={(el) => {
                items.current[i] = el;
              }}
              data-i={i}
              className="lg:flex lg:min-h-[76vh] lg:items-center"
            >
              <div
                className={
                  "w-full rounded-[2rem] bg-surface p-5 ring-1 transition-[box-shadow,transform,opacity] duration-500 sm:p-7 " +
                  (on ? "shadow-[0_30px_50px_-30px_rgba(90,60,30,0.55)] ring-brand-orange/40 lg:scale-100" : "shadow-sm ring-line lg:scale-[0.97] lg:opacity-70")
                }
              >
                <StepPhone role={role} step={i} />
                <div className="flex items-start gap-5">
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-sm font-extrabold tabular-nums tracking-[0.18em] text-brand-orange-dark">0{i + 1}</p>
                    <h3 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-ink sm:text-[1.7rem]">{d.title}</h3>
                    <p className="mt-2 leading-relaxed text-muted">{d.body}</p>
                  </div>
                  <div className="relative hidden h-32 w-32 shrink-0 overflow-hidden rounded-2xl bg-canvas sm:block lg:h-36 lg:w-36">
                    <Image src={d.art} alt="" aria-hidden fill sizes="144px" className="object-contain p-2" />
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function EarnPage({ cfg }: { cfg: EarnConfig }) {
  return (
    <div className="grain-overlay min-h-screen overflow-x-clip bg-canvas text-ink">
      <MarketingHeader overlay />
      <main>
        <EarnHero cfg={cfg} />

        {/* PERKS, as a bento: the pay (shown working, counting up) big on the left on deep market green, the other two
            stacked on the right with their demos beside them */}
        <section className="border-y border-line bg-surface">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 sm:py-20">
            <Reveal y={16}>
              <Eyebrow>The deal</Eyebrow>
              <H2>{cfg.perksTitle}</H2>
            </Reveal>
            {(() => {
              const featured = cfg.perks.find((p) => p.demo === "paid") ?? cfg.perks[0];
              const rest = cfg.perks.filter((p) => p !== featured);
              return (
                <Stagger className="mt-10 grid gap-5 lg:grid-cols-[1fr_1.15fr]" stagger={0.1}>
                  <StaggerItem y={24} className="h-full">
                    <div className="flex h-full flex-col rounded-[2rem] p-6 text-[#FFF6EA] sm:p-8" style={GREEN_MAP}>
                      <h3 className="font-display text-3xl font-extrabold tracking-tight">{featured.title}</h3>
                      <p className="mt-2 max-w-md leading-relaxed text-[#FFF6EA]/75">{featured.body}</p>
                      <div className="mt-6 flex-1">
                        <PerkDemoView demo={featured.demo} role={cfg.form.kind} dark />
                      </div>
                      {cfg.estimator ? (
                        <a href="#your-week" className="mt-5 inline-flex items-center gap-1.5 self-start font-display font-bold text-brand-orange hover:underline">
                          Work out your week
                          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M12 5v14M6 13l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" /></svg>
                        </a>
                      ) : null}
                    </div>
                  </StaggerItem>
                  <div className="grid gap-5">
                    {rest.map((p) => (
                      <StaggerItem key={p.title} y={24} className="h-full">
                        <div className="grid h-full items-center gap-5 rounded-[2rem] bg-canvas p-4 ring-1 ring-line sm:grid-cols-[1.05fr_1fr] sm:p-5">
                          <div className="rounded-[1.25rem] bg-white p-3 shadow-[0_10px_24px_-18px_rgba(90,60,30,0.5)] ring-1 ring-line">
                            <PerkDemoView demo={p.demo} role={cfg.form.kind} />
                          </div>
                          <div className="px-1 pb-1 sm:pb-0">
                            <h3 className="font-display text-2xl font-extrabold tracking-tight text-ink">{p.title}</h3>
                            <p className="mt-2 leading-relaxed text-muted">{p.body}</p>
                          </div>
                        </div>
                      </StaggerItem>
                    ))}
                  </div>
                </Stagger>
              );
            })()}
          </div>
        </section>

        {/* A DAY ON THE JOB */}
        <section
          id="day"
          data-nav-tone="sand"
          className="relative scroll-mt-24 bg-[#EFECE4]"
          // each page its own collage: market stalls and produce for agents, phones, pins and routes for riders
          style={{ backgroundImage: `url(/images/${cfg.form.kind === "rider" ? "pattern-delivery" : "pattern-stalls"}.jpg)`, backgroundSize: "672px auto" }}
        >
          {/* a soft beige wash over the collage, so it sits back behind the phone and the steps */}
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[#F3EEE4]/70" />
          <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
            <Reveal y={0}>
              <Eyebrow>How it works</Eyebrow>
              <H2>{cfg.dayTitle}</H2>
            </Reveal>
            <DayStory cfg={cfg} />
          </div>
        </section>

        {/* IS THIS YOU + ESTIMATOR */}
        <section id="your-week" className="scroll-mt-24 border-y border-line bg-surface">
          <div className="mx-auto grid max-w-6xl items-start gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1.1fr_0.9fr]">
            <Reveal x={-24} y={0}>
              <Eyebrow>Is this you?</Eyebrow>
              <H2>Built for people who already know the way.</H2>
              <FitQuiz fit={cfg.fit} />
            </Reveal>
            <Reveal x={24} y={0} className="flex items-center lg:pt-10">{cfg.estimator ? <div className="w-full"><Estimator cfg={cfg.estimator} /></div> : (
              <div className="w-full rounded-3xl border border-line bg-canvas p-6 sm:p-8">
                <h3 className="font-display text-xl font-extrabold text-ink">What you need</h3>
                <ul className="mt-4 space-y-3">
                  {cfg.requirements.map((r) => (
                    <li key={r} className="flex items-start gap-3 text-muted">
                      <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-brand-orange" />
                      {r}
                    </li>
                  ))}
                </ul>
              </div>
            )}</Reveal>
          </div>
        </section>

        {/* REQUIREMENTS (when the estimator took the slot above) + FAQ */}
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-[1fr_1.4fr]">
          <Reveal x={-24} y={0}>
            <Eyebrow>{cfg.estimator ? "Before you apply" : "Common questions"}</Eyebrow>
            <H2>{cfg.estimator ? "What you need." : "Before you ask."}</H2>
            {cfg.estimator && (
              <Stagger className="mt-6 space-y-3" stagger={0.08}>
                {cfg.requirements.map((r) => (
                  <StaggerItem key={r} y={14}>
                    <li className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-4 text-muted">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand-orange" />
                      {r}
                    </li>
                  </StaggerItem>
                ))}
              </Stagger>
            )}
          </Reveal>
          <Reveal x={24} y={0}>
            {cfg.estimator && <p className="mb-3 font-display text-lg font-extrabold">Before you ask</p>}
            <Faq items={cfg.faq} />
          </Reveal>
        </section>

        {/* APPLY: in the app first; the website form underneath for anyone who can't wait */}
        <ApplySection cfg={cfg} />

        {/* CROSS-LINK */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24">
          <Reveal>
            <Link
              href={cfg.other.href}
              className="group flex items-center gap-5 rounded-3xl border border-line bg-surface p-5 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md sm:p-6"
            >
              <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-canvas ring-1 ring-line transition duration-300 group-hover:-rotate-6 group-hover:scale-105">
                <Image src={cfg.other.art} alt="" aria-hidden className="h-14 w-14 object-contain" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="font-display text-xl font-extrabold text-ink">{cfg.other.label}</p>
                <p className="text-muted">{cfg.other.blurb}</p>
              </div>
              <span className="font-display text-2xl font-bold text-brand-orange-dark transition group-hover:translate-x-1">→</span>
            </Link>
          </Reveal>
        </section>
      </main>
      <MarketingFooter />
      <HelpWidget />
    </div>
  );
}

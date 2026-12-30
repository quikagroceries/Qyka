"use client";

// "Play an order": the visitor runs one Qyka order end to end, by hand, on a phone drawn like the app, with a guide
// beside it saying what's happening and what to tap next. Nothing moves on without them: they build the list and
// send it, answer the agent's swap-or-keep question, call the rider, and hand over their PIN at the gate. A money
// panel follows along the way Qyka really charges (backend orders/fees.py): the whole estimate is paid upfront (the
// list, the 7.5% service fee, delivery and an allowance for bank stamp duty); after shopping the bill is what was actually bought plus the fee and
// delivery, and whatever was paid beyond that goes back to the wallet (or, if the bill came to more, the difference
// is paid). Admins can change those amounts, so the demo labels its numbers as examples.
//
// Prices are examples, and say so. Reduced motion: no typing delays or riding, but every choice is still theirs.

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Image, { type StaticImageData } from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { useT } from "@/lib/locale";
import { goToWaitlist } from "@/components/marketing/sections/WaitlistSection";
import { RULED } from "@/components/marketing/paper";

import tomatoes from "@/assets/illustrations/tomatoes.webp";
import pepper from "@/assets/illustrations/pepper.webp";
import onion from "@/assets/illustrations/onion.webp";
import garri from "@/assets/illustrations/garri.webp";
import eggs from "@/assets/illustrations/eggs.webp";
import bananas from "@/assets/illustrations/bananas-1.webp";
import rice from "@/assets/illustrations/rice-bag.webp";
import yam from "@/assets/illustrations/yam.webp";
import beans from "@/assets/illustrations/beans.webp";
import okra from "@/assets/illustrations/okra.webp";
import crayfish from "@/assets/illustrations/crayfish.webp";
import marketPhoto from "@/assets/illustrations/play-order-stall.webp";
import rider from "@/assets/illustrations/landing/dispatch-rider.webp";

export type Item = { id: string; name: string; unit: string; price: number; alt: { label: string; price: number }; src: StaticImageData; aliases: string[] };

// The few market items the demo knows, with the names people actually type for them. Prices are examples.
export const ITEMS: Item[] = [
  { id: "tomatoes", name: "Tomatoes", unit: "1 basket", price: 2500, alt: { label: "a smaller basket", price: 1800 }, src: tomatoes, aliases: ["tomato", "tomatoes", "tomatos"] },
  { id: "pepper", name: "Fresh pepper", unit: "1 pint", price: 1800, alt: { label: "half a pint", price: 1000 }, src: pepper, aliases: ["pepper", "rodo", "tatashe", "ata", "shombo", "scotch bonnet"] },
  { id: "onions", name: "Onions", unit: "1 bag", price: 3000, alt: { label: "half a bag", price: 1700 }, src: onion, aliases: ["onion", "onions", "alubosa"] },
  { id: "garri", name: "Garri", unit: "2 cups", price: 1200, alt: { label: "1 cup", price: 700 }, src: garri, aliases: ["garri", "gari", "eba"] },
  { id: "eggs", name: "Eggs", unit: "1 crate", price: 4200, alt: { label: "half a crate", price: 2300 }, src: eggs, aliases: ["egg", "eggs", "eyin"] },
  { id: "bananas", name: "Bananas", unit: "1 bunch", price: 1000, alt: { label: "a smaller bunch", price: 600 }, src: bananas, aliases: ["banana", "bananas", "ogede"] },
  { id: "rice", name: "Rice", unit: "1 pint", price: 4500, alt: { label: "half a pint", price: 2400 }, src: rice, aliases: ["rice", "ofada", "iresi"] },
  { id: "yam", name: "Yam", unit: "2 tubers", price: 3600, alt: { label: "1 tuber", price: 1800 }, src: yam, aliases: ["yam", "yams", "isu"] },
  { id: "beans", name: "Beans", unit: "1 pint", price: 3800, alt: { label: "half a pint", price: 2000 }, src: beans, aliases: ["beans", "bean", "ewa", "oloyin", "honey beans"] },
  { id: "okra", name: "Okra", unit: "1 heap", price: 800, alt: { label: "a small heap", price: 500 }, src: okra, aliases: ["okra", "okro", "ila"] },
  { id: "crayfish", name: "Crayfish", unit: "1 cup", price: 1500, alt: { label: "half a cup", price: 800 }, src: crayfish, aliases: ["crayfish", "cray fish", "ede"] },
];

/** Lower case, accents off ("ẹyin" → "eyin"), single spaces. */
const norm = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * The search: an item matches when one of its names starts with any word typed (or the whole phrase), so "tat",
 * "garri 2 cups" and "a crate of eggs" all find something. Anything else isn't in the demo, and isn't added.
 */
const FILLER = new Set(["and", "the", "some", "with", "for", "one", "two", "small", "big", "half", "fresh", "cup", "cups", "bag", "bags", "paint", "pint", "pints", "basket", "bunch", "heap", "crate", "tubers"]);

export function search(query: string): Item[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const padded = ` ${q} `;
  // Words worth matching on: not numbers, and not the small words in "a crate of eggs".
  const words = q.split(" ").filter((w) => w.length >= 3 && !/^\d/.test(w) && !FILLER.has(w));
  return ITEMS.filter((it) => it.aliases.some((a) => (q.length >= 3 && a.startsWith(q)) || padded.includes(` ${a} `) || words.some((w) => a.startsWith(w)))).slice(0, 3);
}

/** What the visitor wrote about the amount ("2 cups", "a crate"), if anything: shown on their list. */
export function amountIn(query: string, item: Item): string | null {
  let rest = " " + norm(query) + " ";
  for (const a of [...item.aliases].sort((x, y) => y.length - x.length)) rest = rest.replace(new RegExp(` ${a} `, "g"), " ");
  rest = rest.replace(/ of /g, " ").replace(/\s+/g, " ").trim();
  return rest && /\d|half|small|big|crate|paint|pint|bag|cup|basket|bunch|heap|tuber/.test(rest) ? rest : null;
}

const naira = (n: number) => "₦" + n.toLocaleString("en-NG");
// The default money rules (backend orders/fees.py: SERVICE_FEE_RATE, DELIVERY_FEE_FLAT).
const SERVICE_FEE_RATE = 0.075;
const DELIVERY_FEE = 1500;
const EMTL_PER_TRANSFER = 50;
const EMTL_THRESHOLD = 10000;
/** What's paid upfront when the list is sent: the whole estimate, as fees.required_deposit works it out, including the
 *  most bank stamp duty the stall payments could attract (one charge per full threshold of goods). */
const depositFor = (estimate: number) =>
  estimate + Math.round(estimate * SERVICE_FEE_RATE) + DELIVERY_FEE + Math.floor(estimate / EMTL_THRESHOLD) * EMTL_PER_TRANSFER;

/** Where the money stands at this moment of the order. */
type Money = { deposit: number; bought: number; billed: boolean; fee: number; delivery: number; total: number; balance: number; paid: boolean };
const PIN = "4829";
const RIDE_S = 7;

type Phase = "list" | "chat" | "ride" | "gate" | "done";
type Choice = "swap" | "keep" | null;

/** A number that rolls to its new value. */
function Rolling({ value, still }: { value: number; still: boolean }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    if (still) {
      from.current = value;
      setShown(value);
      return;
    }
    const a = from.current, t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - t0) / 600);
      setShown(Math.round(a + (value - a) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, still]);
  return <span className="tabular-nums">{naira(shown)}</span>;
}

const Check = ({ className = "h-4 w-4" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="3" aria-hidden>
    <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/** The big button at the bottom of the phone screen; it pulses gently when it's the thing to tap next. */
function PhoneAction({ children, onClick, disabled, nudge }: { children: ReactNode; onClick: () => void; disabled?: boolean; nudge?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={
        "relative min-h-[48px] w-full whitespace-nowrap rounded-2xl px-3 font-display text-[0.8rem] font-bold transition active:scale-[0.98] " +
        (disabled ? "bg-sunken text-faint" : "bg-brand-orange text-[#1A1A1A] hover:bg-brand-orange-dark")
      }
    >
      {nudge && !disabled && <span aria-hidden className="absolute inset-0 animate-ping rounded-2xl bg-brand-orange/40 [animation-duration:1.8s]" />}
      <span className="relative">{children}</span>
    </button>
  );
}

/* ── Phone screens ────────────────────────────────────────────────────── */

type Entry = { id: string; amount: string | null };

function ListScreen({ entries, onAdd, onRemove, onSend, deposit }: {
  entries: Entry[]; onAdd: (id: string, amount: string | null) => void; onRemove: (id: string) => void; onSend: () => void; deposit: number;
}) {
  const s = useT().how.sim;
  const [text, setText] = useState("");
  const found = search(text);
  const missing = norm(text).length >= 3 && found.length === 0;
  const listBox = useRef<HTMLDivElement>(null);

  const add = (it: Item, amount: string | null) => {
    onAdd(it.id, amount);
    setText("");
    requestAnimationFrame(() => listBox.current?.scrollTo({ top: 99999, behavior: "smooth" }));
  };
  const submit = () => {
    if (found[0]) add(found[0], amountIn(text, found[0]));
  };

  return (
    <>
      <div className="flex items-center justify-between px-4 pb-2">
        <span className="font-display text-base font-extrabold text-ink">{s.list.yourList}</span>
        <span className="rounded-full bg-[#FBE7D5] px-2.5 py-0.5 text-[0.65rem] font-bold text-ink">{s.list.market}</span>
      </div>

      {/* the list itself, on lined paper */}
      <div
        ref={listBox}
        className="relative mx-3 flex-1 overflow-y-auto rounded-2xl bg-white pl-12 pr-2 pt-3 shadow-[0_8px_18px_-12px_rgba(120,70,30,0.35)] ring-1 ring-line"
        // the same paper as every list on the site (paper.tsx): margin line and 36px rules, under an orange band
        style={{ ...RULED, backgroundPositionY: "0, 11px", backgroundAttachment: "local" }}
      >
        <span aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-brand-orange" />
        {entries.length === 0 ? (
          <div className="-ml-9 flex h-full flex-col items-center justify-center px-2 text-center">
            <p className="font-display text-sm font-extrabold text-ink">{s.list.emptyTitle}</p>
            <p className="mt-1 text-xs text-muted">{s.list.emptyHint}</p>
          </div>
        ) : (
          <ul>
            <AnimatePresence initial={false}>
              {entries.map((e) => {
                const it = ITEMS.find((x) => x.id === e.id)!;
                return (
                  <motion.li
                    key={e.id}
                    layout
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: 10 }}
                    transition={{ duration: 0.18 }}
                    className="-ml-9 flex h-9 items-center gap-2 text-[0.82rem]"
                  >
                    <Image src={it.src} alt="" aria-hidden className="h-6 w-6 object-contain" />
                    <span className="font-semibold text-ink">{it.name}</span>
                    <span className="min-w-0 flex-1 truncate text-muted">{e.amount ?? it.unit}</span>
                    <button
                      type="button"
                      onClick={() => onRemove(e.id)}
                      aria-label={`${s.list.remove} ${it.name}`}
                      className="grid h-7 w-7 place-items-center rounded-full text-faint hover:bg-sunken hover:text-ink"
                    >
                      <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" /></svg>
                    </button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>

      {/* writing the list: type like a message; matches show above the box */}
      <div className="px-3 pt-2">
        <div className="min-h-[2.25rem]">
          {found.length > 0 ? (
            <div className="flex flex-wrap gap-1.5">
              {found.map((it) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => add(it, amountIn(text, it))}
                  className="inline-flex items-center gap-1 rounded-full bg-[#FBE7D5] py-1 pl-1 pr-2.5 text-xs font-bold text-ink transition hover:bg-brand-orange/50 active:scale-95"
                >
                  <Image src={it.src} alt="" aria-hidden className="h-5 w-5 object-contain" />
                  {it.name}
                  <span className="font-normal text-muted">· {amountIn(text, it) ?? it.unit}</span>
                </button>
              ))}
            </div>
          ) : missing ? (
            <p className="text-[0.7rem] leading-snug text-muted">{s.list.notHere}</p>
          ) : entries.length === 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[0.7rem] font-bold text-faint">{s.list.ideas}:</span>
              {["tatashe", "garri 2 cups", "a crate of eggs"].map((idea) => (
                <button key={idea} type="button" onClick={() => setText(idea)} className="rounded-full bg-sunken px-2.5 py-1 text-xs font-semibold text-ink hover:bg-[#FBE7D5]">
                  {idea}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="mt-1.5 flex items-center gap-1.5 rounded-full bg-sunken py-1 pl-4 pr-1"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={s.list.search}
            aria-label={s.list.search}
            className="min-w-0 flex-1 bg-transparent py-1.5 text-sm text-ink placeholder:text-faint focus:outline-none"
            enterKeyHint="done"
          />
          <button
            type="submit"
            disabled={!found.length}
            aria-label={s.list.add}
            className={"grid h-8 w-8 shrink-0 place-items-center rounded-full transition " + (found.length ? "bg-brand-orange text-[#1A1A1A]" : "bg-surface text-faint")}
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg>
          </button>
        </form>
      </div>

      <div className="px-3 pb-3 pt-2">
        <PhoneAction onClick={onSend} disabled={!entries.length} nudge={entries.length > 0}>
          {entries.length ? s.list.send(naira(deposit)) : s.list.pickFirst}
        </PhoneAction>
      </div>
    </>
  );
}

type Msg = { who: "agent" | "you"; text: string; photo?: boolean; ask?: boolean };

function ChatScreen({
  items, choice, onChoose, boughtCount, allBought, balance, onPay, still,
}: {
  items: Item[]; choice: Choice; onChoose: (c: Exclude<Choice, null>) => void; boughtCount: number; allBought: boolean; balance: number; onPay: () => void; still: boolean;
}) {
  const t = useT();
  const st = t.how.stage, s = t.how.sim;
  const first = items[0];
  const msgs: Msg[] = useMemo(() => {
    const base: Msg[] = [
      { who: "agent", text: st.hi(items.map((i) => i.name).join(", ")) },
      { who: "agent", text: st.photo(first.name, naira(first.price)), photo: true },
      { who: "agent", text: st.pricey(first.name, naira(first.price), first.alt.label, naira(first.alt.price)), ask: true },
    ];
    if (!choice) return base;
    return [...base, { who: "you", text: choice === "swap" ? st.youSwap : st.youKeep }];
  }, [items, first, choice, st]);

  // Messages arrive one by one, with the agent "typing" in between; answering only adds, never replays.
  const [shown, setShown] = useState(still ? msgs.length : 0);
  useEffect(() => {
    if (shown >= msgs.length) return;
    const next = msgs[shown];
    const t = setTimeout(() => setShown((n) => n + 1), still ? 0 : next.who === "you" ? 150 : shown === 0 ? 500 : 1300);
    return () => clearTimeout(t);
  }, [shown, msgs, still]);

  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    box.current?.scrollTo({ top: 99999, behavior: still ? "auto" : "smooth" });
  }, [shown, boughtCount, allBought, still]);

  return (
    <>
      <div className="flex items-center gap-2.5 border-b border-line px-4 pb-2.5">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-brand-orange font-display text-base font-extrabold text-[#1A1A1A]">{st.agentName[0]}</span>
        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-extrabold text-ink">{st.agentName}</p>
          <p className="truncate text-[0.7rem] text-muted">{s.chat.meta}</p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-brand-green/15 px-2 py-0.5 text-[0.65rem] font-bold text-brand-green">
          <span className="h-1.5 w-1.5 rounded-full bg-brand-green" />
          {st.online}
        </span>
      </div>

      <div ref={box} className="flex flex-1 flex-col gap-2 overflow-y-auto bg-canvas/60 px-3 py-3" aria-live="polite">
        {msgs.slice(0, shown).map((m, i) => (
          <motion.div
            key={i}
            initial={still ? false : { opacity: 0, y: 10, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ type: "spring", stiffness: 320, damping: 26 }}
            className={
              "max-w-[86%] rounded-2xl px-3 py-2 text-[0.82rem] font-medium leading-snug shadow-sm " +
              (m.who === "you" ? "self-end rounded-br-md bg-brand-orange text-[#1A1A1A]" : "self-start rounded-bl-md bg-surface text-ink ring-1 ring-line")
            }
          >
            {m.photo && (
              <span className="mb-1.5 block overflow-hidden rounded-xl">
                <Image src={marketPhoto} alt="" aria-hidden className="h-28 w-full bg-canvas-deep object-contain p-1" />
              </span>
            )}
            {m.text}
            {m.ask && (
              <span className="mt-2 flex gap-1.5">
                {(["swap", "keep"] as const).map((c) => (
                  <button
                    key={c}
                    type="button"
                    disabled={choice !== null}
                    onClick={() => onChoose(c)}
                    className={
                      "relative rounded-full px-3.5 py-1.5 text-xs font-bold transition active:scale-95 " +
                      (choice === c
                        ? "bg-brand-orange text-[#1A1A1A]"
                        : choice
                          ? "bg-sunken text-faint"
                          : c === "swap"
                            ? "bg-brand-orange text-[#1A1A1A] hover:bg-brand-orange-dark"
                            : "bg-[#FBE7D5] text-ink hover:bg-brand-orange/50")
                    }
                  >
                    {!choice && <span aria-hidden className="absolute inset-0 animate-ping rounded-full bg-brand-orange/30 [animation-duration:1.8s]" />}
                    <span className="relative">{c === "swap" ? st.swap : st.keep}</span>
                  </button>
                ))}
              </span>
            )}
          </motion.div>
        ))}

        {shown < msgs.length && !still && (
          <div className={"flex gap-1 rounded-2xl bg-surface px-3 py-2 shadow-sm ring-1 ring-line " + (msgs[shown]?.who === "you" ? "self-end" : "self-start")}>
            {[0, 1, 2].map((d) => (
              <motion.span key={d} className="h-1.5 w-1.5 rounded-full bg-faint" animate={{ y: [0, -3, 0] }} transition={{ duration: 0.6, delay: d * 0.12, repeat: Infinity }} />
            ))}
          </div>
        )}

        {/* Once you've answered: the agent buys down your list, item by item. */}
        {choice && shown >= msgs.length && (
          <motion.div initial={still ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="self-stretch rounded-2xl bg-surface p-3 shadow-sm ring-1 ring-line">
            <p className="mb-1.5 text-[0.7rem] font-bold uppercase tracking-wide text-faint">{s.chat.bought}</p>
            <ul className="space-y-1.5">
              {items.map((it, i) => {
                const done = i < boughtCount;
                const swapped = i === 0 && choice === "swap";
                return (
                  <li key={it.id} className={"flex items-center gap-2 text-[0.8rem] transition-opacity " + (done ? "" : "opacity-40")}>
                    <span className={"grid h-5 w-5 place-items-center rounded-full " + (done ? "bg-brand-green text-white" : "bg-sunken")}>{done && <Check className="h-3 w-3" />}</span>
                    <span className="min-w-0 flex-1 truncate text-ink">{it.name}{swapped ? `, ${it.alt.label}` : ""}</span>
                    <span className="tabular-nums font-semibold text-ink">{naira(swapped ? it.alt.price : it.price)}</span>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        )}
        {allBought && (
          <motion.p initial={still ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-[86%] self-start rounded-2xl rounded-bl-md bg-surface px-3 py-2 text-[0.82rem] font-medium text-ink shadow-sm ring-1 ring-line">
            {st.done}
          </motion.p>
        )}
      </div>

      <div className="border-t border-line bg-surface px-4 pb-4 pt-3">
        <PhoneAction onClick={onPay} disabled={!allBought} nudge={allBought}>{balance > 0 ? s.chat.payBalance(naira(balance)) : s.chat.sendOn}</PhoneAction>
      </div>
    </>
  );
}

// The delivery map (viewBox 0 0 300 340, phone-shaped so nothing is cropped), drawn like a real street map: pale land
// with rows of building footprints, a stream under bridges, a park, a yellow main road, white streets with their
// names along them, lanes, and a few landmarks. The market is bottom-left, your door top-right, and the route follows
// the actual streets between them: up Adeyemi St, along Market Rd, up Church St and round to your door.
export const MAP_W = 300;
export const MAP_H = 340;
type Pt = [number, number];
const line = (pts: Pt[]) => "M" + pts.map(([x, y]) => `${x} ${y}`).join(" L");
// the streets, as the points they run through (shared points are the junctions)
const MAIN_RD: Pt[] = [[-110, 262], [58, 246], [150, 226], [232, 212], [410, 198]]; // Market Rd
const STREETS: { name?: string; pts: Pt[] }[] = [
  { name: "Adeyemi St", pts: [[50, 470], [55, 300], [58, 246], [62, 190], [66, 118], [70, 50], [72, -130]] },
  { pts: [[144, 470], [150, 226], [153, 120], [150, 46], [150, -130]] },
  { name: "Church St", pts: [[240, 470], [232, 212], [230, 118], [236, 48], [238, -130]] },
  { name: "Ring Rd", pts: [[-110, 124], [66, 118], [153, 120], [230, 118], [410, 112]] },
  { pts: [[-110, 52], [70, 50], [150, 46], [236, 48], [410, 54]] },
];
const LANES: Pt[][] = [
  [[66, 84], [150, 82]], [[8, 186], [62, 190]], [[62, 190], [150, 174]], [[100, 233], [106, 470]], [[190, 219], [194, 470]],
  [[150, 300], [235, 296]], [[232, 168], [410, 160]], [[0, 300], [55, 300]], [[110, 120], [108, 48]], [[236, 84], [410, 86]],
];
const STREAM = "M-110 150 S -40 166, -10 158 S 70 146, 108 166 S 190 196, 236 176 S 290 150, 410 160";
const PARK: Pt[] = [[160, 58], [224, 56], [222, 108], [162, 110]];
export const MARKET = { x: 55, y: 300 };
export const DOOR = { x: 268, y: 51 };
export const ROUTE = line([[55, 300], [58, 246], [150, 226], [232, 212], [230, 118], [236, 48], [268, 51]]);
const LANDMARKS: { x: number; y: number; label: string; colour: string }[] = [
  { x: 110, y: 200, label: "Pharmacy", colour: "#3F9E6B" },
  { x: 196, y: 150, label: "School", colour: "#C9873B" },
  { x: 28, y: 92, label: "Mosque", colour: "#5B8DC9" },
];
// building footprints: rows of little blocks filling the land (the streets are drawn over them)
const BUILDINGS = (() => {
  const out: { x: number; y: number; w: number; h: number }[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
  for (let y = -146; y < MAP_H + 150; y += 15) {
    for (let x = -100; x < MAP_W + 100; ) {
      const w = 8 + Math.round(rnd() * 7);
      const h = 7 + Math.round(rnd() * 5);
      if (rnd() > 0.12) out.push({ x, y: y + Math.round(rnd() * 2), w, h });
      x += w + 3 + Math.round(rnd() * 2);
    }
  }
  return out;
})();

/** The map itself (everything but the route, markers and rider). */
export function StreetMap() {
  const halo = { paintOrder: "stroke" as const, stroke: "#F4F1EA", strokeWidth: 2.4, strokeLinejoin: "round" as const };
  return (
    <g>
      <rect x="-100" y="-150" width={MAP_W + 200} height={MAP_H + 300} fill="#F2EFE8" />
      <g fill="#E5DFD3" stroke="#D9D2C4" strokeWidth="0.5">
        {BUILDINGS.map((b, i) => <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx="1" />)}
      </g>
      {/* the park, with its trees */}
      <path d={line(PARK) + "Z"} fill="#CFE5C4" />
      {[[174, 72], [196, 66], [210, 84], [182, 94], [204, 100], [170, 88]].map(([x, y]) => <circle key={`${x}${y}`} cx={x} cy={y} r="4.5" fill="#B5D6A5" />)}
      <text x="192" y="84" textAnchor="middle" fontSize="6.5" fontWeight="600" fill="#4E8A43" style={halo}>Ring Park</text>
      {/* the stream (under the roads, which cross it on bridges) */}
      <path d={STREAM} fill="none" stroke="#AFD3F0" strokeWidth="8" strokeLinecap="round" />
      {/* lanes, then streets, then the main road, each with a darker edge under a lighter top */}
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        {LANES.map((l, i) => <path key={`lc${i}`} d={line(l)} stroke="#E2DBCD" strokeWidth="5" />)}
        {LANES.map((l, i) => <path key={`l${i}`} d={line(l)} stroke="#FFFFFF" strokeWidth="3.2" />)}
        {STREETS.map((st, i) => <path key={`sc${i}`} d={line(st.pts)} stroke="#D8D0C0" strokeWidth="9.5" />)}
        {STREETS.map((st, i) => <path key={`s${i}`} d={line(st.pts)} stroke="#FFFFFF" strokeWidth="7.5" />)}
        <path d={line(MAIN_RD)} stroke="#E8B75E" strokeWidth="13" />
        <path d={line(MAIN_RD)} stroke="#FCE19A" strokeWidth="10.5" />
      </g>
      {/* street names, along their streets */}
      <defs>
        <path id="map-main" d={line(MAIN_RD)} />
        {STREETS.map((st, i) => <path key={i} id={`map-st-${i}`} d={line(st.name === "Adeyemi St" || st.name === "Church St" ? [...st.pts].reverse() : st.pts)} />)}
      </defs>
      <text fontSize="6.5" fontWeight="700" fill="#8A6A2E" letterSpacing="0.3" style={halo}>
        <textPath href="#map-main" startOffset="70%">Market Rd</textPath>
      </text>
      {STREETS.map((st, i) =>
        st.name ? (
          <text key={i} fontSize="6" fontWeight="600" fill="#7C766A" letterSpacing="0.3" dy="2" style={halo}>
            <textPath href={`#map-st-${i}`} startOffset={st.name === "Ring Rd" ? "30%" : st.name === "Church St" ? "70%" : "42%"}>{st.name}</textPath>
          </text>
        ) : null,
      )}
      {/* a few landmarks */}
      {LANDMARKS.map((l) => (
        <g key={l.label} transform={`translate(${l.x} ${l.y})`}>
          <circle r="4.2" fill={l.colour} stroke="#fff" strokeWidth="1.2" />
          <text x="7" y="2.2" fontSize="6" fontWeight="600" fill="#6E685C" style={halo}>{l.label}</text>
        </g>
      ))}
    </g>
  );
}

function RideScreen({ phase, onArrive, onHandover, still }: { phase: Phase; onArrive: () => void; onHandover: () => void; still: boolean }) {
  const s = useT().how.sim;
  const [eta, setEta] = useState(still ? 0 : 12);
  useEffect(() => {
    if (phase !== "ride") return;
    if (still) {
      onArrive();
      return;
    }
    const step = (RIDE_S * 1000) / 12;
    const timer = setInterval(() => setEta((e) => Math.max(0, e - 1)), step);
    const done = setTimeout(onArrive, RIDE_S * 1000 + 200);
    return () => {
      clearInterval(timer);
      clearTimeout(done);
    };
  }, [phase, still, onArrive]);

  const arrived = phase !== "ride";
  return (
    <>
      <div className="relative flex-1 overflow-hidden bg-[#F2EFE8]">
        <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full font-sans" aria-hidden>
          <StreetMap />
          <path d={ROUTE} fill="none" stroke="#D9702F" strokeOpacity="0.2" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          <motion.path
            d={ROUTE}
            fill="none"
            stroke="#EE9A5A"
            strokeWidth="5"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: still ? 1 : 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: still ? 0 : 1.2, ease: "easeInOut" }}
          />
          {/* market and door */}
          <g transform={`translate(${MARKET.x} ${MARKET.y})`}>
            <circle r="13" fill="#fff" stroke="#D9702F" strokeWidth="2.5" />
            <path d="M-6 -3h12l-1 3h-10z M-5 0h10v6h-10z" fill="#D9702F" />
          </g>
          <g transform={`translate(${DOOR.x} ${DOOR.y})`}>
            {!arrived && !still && (
              <circle r="8" fill="#EE9A5A" opacity="0.5">
                <animate attributeName="r" values="8;22" dur="2s" repeatCount="indefinite" />
                <animate attributeName="opacity" values="0.5;0" dur="2s" repeatCount="indefinite" />
              </circle>
            )}
            <circle r="13" fill="#EE9A5A" stroke="#fff" strokeWidth="2.5" />
            <path d="M-6 0l6 -5l6 5v6h-12z" fill="#fff" />
          </g>
          {/* the rider */}
          <g transform={still || arrived ? `translate(${DOOR.x} ${DOOR.y - 26})` : undefined}>
            <circle r="17" fill="#fff" stroke="#EAD9C4" strokeWidth="1.5" />
            <image href={rider.src} x="-14" y="-12" width="28" height="24" />
            {!still && !arrived && <animateMotion dur={`${RIDE_S}s`} fill="freeze" path={ROUTE} />}
          </g>
        </svg>
        <div className="absolute left-3 top-3 inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 font-display text-xs font-extrabold text-ink shadow-md ring-1 ring-line">
          <span className={"h-2 w-2 rounded-full bg-brand-orange " + (arrived ? "" : "animate-pulse")} />
          {arrived ? s.ride.atGate : s.ride.eta(Math.max(1, eta))}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {phase === "gate" && (
          <motion.div
            initial={still ? false : { y: 40, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            className="border-t border-line bg-surface px-4 pb-4 pt-3"
          >
            <p className="text-sm font-bold text-ink">{s.ride.atGate}</p>
            <p className="mt-0.5 text-xs text-muted">{s.ride.pinHelp}</p>
            <div className="my-3 flex justify-center gap-1.5" aria-label={`${s.ride.pin}: ${PIN.split("").join(" ")}`}>
              {PIN.split("").map((d, i) => (
                <span key={i} className="grid h-11 w-10 place-items-center rounded-xl bg-[#FBE7D5] font-display text-xl font-extrabold text-ink">{d}</span>
              ))}
            </div>
            <PhoneAction onClick={onHandover} nudge>{s.ride.handover}</PhoneAction>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

function DoneScreen({ lines, money, onAgain }: { lines: { name: string; price: number }[]; money: Money; onAgain: () => void }) {
  const t = useT();
  const s = t.how.sim, st = t.how.stage;
  const row = (label: string, value: number, strong = false) => (
    <p className={"flex justify-between " + (strong ? "font-bold text-ink" : "text-muted")}><span>{label}</span><span className="tabular-nums text-ink">{naira(value)}</span></p>
  );
  return (
    <>
      <div className="flex-1 overflow-y-auto px-4 pb-3 text-center">
        <motion.span
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 260, damping: 16 }}
          className="mx-auto mt-1 grid h-14 w-14 place-items-center rounded-full bg-brand-green text-white"
        >
          <Check className="h-7 w-7" />
        </motion.span>
        <p className="mt-2 font-display text-xl font-extrabold text-ink">{s.done.title}</p>
        <p className="text-xs text-muted">{s.done.sub}</p>
        <div className="mt-3 space-y-0.5 rounded-2xl bg-canvas p-3 text-left text-[0.75rem]">
          <p className="mb-1 font-display text-xs font-extrabold text-ink">{st.receipt}</p>
          {lines.map((l) => (
            <p key={l.name} className="flex justify-between gap-2 text-muted"><span className="truncate">{l.name}</span><span className="tabular-nums text-ink">{naira(l.price)}</span></p>
          ))}
          <div className="mt-1.5 space-y-0.5 border-t border-line pt-1.5">
            {row(s.money.fee, money.fee)}
            {row(s.money.delivery, money.delivery)}
            {row(s.money.total, money.total, true)}
            {row(s.money.deposit, money.deposit)}
          </div>
          {money.balance > 0 ? (
            <p className="mt-1.5 flex justify-between rounded-lg bg-brand-green/15 px-2 py-1 font-bold text-[#3F5A27]"><span>{s.money.balancePaid}</span><span className="tabular-nums">{naira(money.balance)}</span></p>
          ) : money.balance === 0 ? null : (
            <p className="mt-1.5 flex justify-between rounded-lg bg-brand-green/15 px-2 py-1 font-bold text-[#3F5A27]"><span>{s.money.refund}</span><span className="tabular-nums">{naira(-money.balance)}</span></p>
          )}
        </div>
      </div>
      <div className="border-t border-line bg-surface px-4 pb-4 pt-3">
        <PhoneAction onClick={onAgain}>{s.done.again}</PhoneAction>
      </div>
    </>
  );
}

/* ── The guide beside the phone ───────────────────────────────────────── */

type Moment = { step: number; title: string; body: string; next?: string };

/** Where you are, what's happening, and what to tap next. Above the phone on small screens, beside it on wide ones. */
function GuideStory({ m, still, done }: { m: Moment; still: boolean; done: boolean }) {
  const s = useT().how.sim;
  return (
    <div className="flex flex-col gap-4 lg:gap-5">
      <ol className="grid grid-cols-3 gap-2">
        {s.phases.map((p, i) => (
          <li key={p}>
            <span className={"block h-1.5 rounded-full transition-colors duration-500 " + (i < m.step || done ? "bg-brand-orange" : i === m.step ? "bg-brand-orange/50" : "bg-sunken")} />
            <span className={"mt-1.5 block text-xs font-bold " + (i === m.step && !done ? "text-ink" : "text-faint")}>{i + 1}. {p}</span>
          </li>
        ))}
      </ol>
      <div aria-live="polite" className="lg:min-h-[9.5rem]">
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={m.title}
            initial={still ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={still ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={{ duration: 0.25 }}
          >
            <h3 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{m.title}</h3>
            <p className="mt-1.5 text-[0.95rem] leading-relaxed text-muted sm:text-base">{m.body}</p>
            {m.next && (
              <p className="mt-3 flex w-fit flex-col gap-0.5 rounded-2xl bg-[#FBE7D5] px-3.5 py-2 text-sm font-bold text-ink sm:flex-row sm:items-center sm:gap-2 sm:rounded-full lg:mt-4">
                <span className="font-display text-[0.65rem] uppercase tracking-wide text-brand-orange-dark">{s.todo}</span>
                {m.next}
              </p>
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

/** Your money, following along: what was paid upfront, what's bought, then the bill and the change back. */
function GuideMoney({ money, onRestart, still }: { money: Money; onRestart: () => void; still: boolean }) {
  const s = useT().how.sim;
  const line = (label: string, value: number) => (
    <div className="flex justify-between text-muted"><dt>{label}</dt><dd className="font-semibold text-ink"><Rolling value={value} still={still} /></dd></div>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="rounded-2xl border border-line bg-surface p-4">
        <p className="font-display text-sm font-extrabold text-ink">{s.money.title}</p>
        {money.deposit === 0 ? (
          <p className="mt-2 text-sm text-muted">{s.money.none}</p>
        ) : (
          <dl className="mt-2 space-y-1.5 text-sm">
            {line(s.money.deposit, money.deposit)}
            {line(s.money.bought, money.bought)}
            {money.billed && (
              <motion.div initial={still ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="space-y-1.5">
                {line(s.money.fee, money.fee)}
                {line(s.money.delivery, money.delivery)}
                <div className="flex justify-between border-t border-line pt-1.5 font-bold text-ink"><dt>{s.money.total}</dt><dd><Rolling value={money.total} still={still} /></dd></div>
                <div className={"flex justify-between rounded-lg px-2 py-1 font-bold " + (money.paid || money.balance <= 0 ? "bg-brand-green/15 text-[#3F5A27]" : "bg-[#FBE7D5] text-ink")}>
                  <dt>{money.balance <= 0 ? s.money.refund : money.paid ? s.money.balancePaid : s.money.balance}</dt>
                  <dd><Rolling value={Math.abs(money.balance)} still={still} /></dd>
                </div>
              </motion.div>
            )}
          </dl>
        )}
        <p className="mt-3 text-[0.7rem] font-semibold text-faint">{s.example}</p>
      </div>
      <button type="button" onClick={onRestart} className="w-fit text-sm font-bold text-muted underline-offset-4 hover:text-ink hover:underline">
        ↺ {s.restart}
      </button>
    </div>
  );
}

function JoinButton({ label }: { label: string }) {
  return (
    <button
      type="button"
      onClick={() => goToWaitlist()}
      className="inline-flex min-h-[52px] w-fit items-center gap-2 rounded-full bg-ink px-7 font-display font-bold text-white transition hover:bg-ink/85 active:scale-[0.97]"
    >
      {label}
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </button>
  );
}

/* ── The whole thing ──────────────────────────────────────────────────── */

export default function OrderSimulator() {
  const t = useT();
  const s = t.how.sim;
  const still = !!useReducedMotion();

  const [phase, setPhase] = useState<Phase>("list");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [choice, setChoice] = useState<Choice>(null);
  const [boughtCount, setBoughtCount] = useState(0);
  const [run, setRun] = useState(0); // bumps on restart, so every screen starts fresh

  // In the order they were written; the amount they typed (if any) shows instead of the usual size.
  const items = useMemo(
    () => entries.map((e) => { const it = ITEMS.find((x) => x.id === e.id)!; return e.amount ? { ...it, unit: e.amount } : it; }),
    [entries],
  );
  const estimate = items.reduce((n, i) => n + i.price, 0);
  const [deposit, setDeposit] = useState(0);
  const [paid, setPaid] = useState(false);
  const priceOf = (it: Item, i: number) => (i === 0 && choice === "swap" ? it.alt.price : it.price);
  const spent = items.slice(0, boughtCount).reduce((n, it, i) => n + priceOf(it, i), 0);
  const allBought = choice !== null && boughtCount >= items.length;
  const fee = Math.round(spent * SERVICE_FEE_RATE);
  const total = spent + fee + DELIVERY_FEE;
  const money: Money = { deposit, bought: spent, billed: allBought, fee, delivery: DELIVERY_FEE, total, balance: total - deposit, paid };

  // After you answer, the agent buys down the list, one item at a time.
  useEffect(() => {
    if (phase !== "chat" || !choice || boughtCount >= items.length) return;
    const timer = setTimeout(() => setBoughtCount((n) => n + 1), still ? 0 : boughtCount === 0 ? 1100 : 750);
    return () => clearTimeout(timer);
  }, [phase, choice, boughtCount, items.length, still]);

  const addEntry = (id: string, amount: string | null) =>
    setEntries((cur) => (cur.some((e) => e.id === id) ? cur.map((e) => (e.id === id ? { id, amount: amount ?? e.amount } : e)) : [...cur, { id, amount }]));
  const removeEntry = (id: string) => setEntries((cur) => cur.filter((e) => e.id !== id));
  const send = () => {
    setDeposit(depositFor(estimate));
    setPhase("chat");
  };
  const restart = () => {
    setPhase("list");
    setEntries([]);
    setChoice(null);
    setBoughtCount(0);
    setDeposit(0);
    setPaid(false);
    setRun((r) => r + 1);
  };
  const arrive = useCallback(() => setPhase((p) => (p === "ride" ? "gate" : p)), []);

  // What the guide says, moment by moment.
  const g: Moment = (() => {
    if (phase === "list") return { step: 0, title: s.list.title, body: s.list.guide, next: s.list.next };
    if (phase === "chat") {
      if (!choice) return { step: 1, title: s.chat.askTitle, body: s.chat.askGuide, next: s.chat.askNext };
      if (!allBought) return { step: 1, title: s.chat.buyingTitle, body: s.chat.buyingGuide };
      const owes = total > deposit;
      return { step: 1, title: s.chat.doneTitle, body: s.chat.doneGuide(naira(Math.abs(total - deposit)), owes), next: s.chat.doneNext(owes) };
    }
    if (phase === "ride") return { step: 2, title: s.ride.title, body: s.ride.guide, next: s.ride.next };
    if (phase === "gate") return { step: 2, title: s.ride.gateTitle, body: s.ride.gateGuide, next: s.ride.gateNext };
    return { step: 2, title: s.done.guideTitle, body: s.done.guide };
  })();

  return (
    <div className="mt-8 grid items-start gap-6 rounded-[2rem] border border-line bg-canvas/70 p-4 sm:p-8 lg:grid-cols-[300px_1fr] lg:gap-x-14 lg:p-10">
      {/* small screens: what's happening sits above the phone, so it's in view while you tap */}
      <div className="lg:hidden">
        <GuideStory m={g} still={still} done={phase === "done"} />
      </div>

      {/* the phone */}
      <div className="mx-auto w-full max-w-[300px]">
        <div className="rounded-[2.4rem] border-[7px] border-ink bg-ink shadow-[0_30px_60px_-30px_rgba(33,26,20,0.6)]">
          {/* A standard phone screen: 390 × 844 (iPhone 14 and most current Androids), shown at a phone's width. */}
          <div className="flex aspect-[390/844] flex-col overflow-hidden rounded-[1.9rem] bg-surface">
            <div className="flex items-center justify-between px-5 pb-2 pt-3 text-[0.7rem] font-bold text-ink">
              <span>09:41</span>
              <span className="h-5 w-20 rounded-full bg-ink" aria-hidden />
              <span aria-hidden className="flex items-center gap-1">
                <span className="flex items-end gap-px">{[4, 6, 8, 10].map((h) => <span key={h} className="w-[3px] rounded-sm bg-ink" style={{ height: h }} />)}</span>
                <span className="ml-1 h-2.5 w-5 rounded-[3px] border border-ink p-px"><span className="block h-full w-3/4 rounded-[1px] bg-brand-green" /></span>
              </span>
            </div>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={`${run}-${phase === "gate" ? "ride" : phase}`}
                className="flex min-h-0 flex-1 flex-col"
                initial={still ? false : { opacity: 0, x: 24 }}
                animate={{ opacity: 1, x: 0 }}
                exit={still ? { opacity: 0 } : { opacity: 0, x: -24 }}
                transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              >
                {phase === "list" && <ListScreen entries={entries} onAdd={addEntry} onRemove={removeEntry} onSend={send} deposit={depositFor(estimate)} />}
                {phase === "chat" && items.length > 0 && (
                  <ChatScreen items={items} choice={choice} onChoose={setChoice} boughtCount={boughtCount} allBought={allBought} balance={total - deposit} onPay={() => { setPaid(true); setPhase("ride"); }} still={still} />
                )}
                {(phase === "ride" || phase === "gate") && <RideScreen phase={phase} onArrive={arrive} onHandover={() => setPhase("done")} still={still} />}
                {phase === "done" && (
                  <DoneScreen lines={items.map((it, i) => ({ name: i === 0 && choice === "swap" ? `${it.name}, ${it.alt.label}` : `${it.name}, ${it.unit}`, price: priceOf(it, i) }))} money={money} onAgain={restart} />
                )}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* wide screens: the story and your money, together beside the phone */}
      <div className="hidden flex-col gap-6 lg:flex lg:pt-4">
        <GuideStory m={g} still={still} done={phase === "done"} />
        <GuideMoney money={money} onRestart={restart} still={still} />
        {phase === "done" && <JoinButton label={s.done.join} />}
      </div>

      {/* small screens: your money under the phone */}
      <div className="lg:hidden">
        <GuideMoney money={money} onRestart={restart} still={still} />
        {phase === "done" && <div className="mt-5"><JoinButton label={s.done.join} /></div>}
      </div>
    </div>
  );
}

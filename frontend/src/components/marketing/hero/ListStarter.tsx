"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";

import { useT } from "@/lib/locale";
import { ADD_ITEM_EVENT, useTypedPlaceholder } from "@/components/marketing/anim";
import QuickPicks from "@/components/marketing/hero/QuickPicks";
import { formatItem, unitFor, type ListItem } from "@/components/marketing/hero/listHelpers";
import { parseLine } from "@/components/marketing/hero/listHelpers";

export default function ListStarter({ id }: { id: string }) {
  const t = useT();
  const [text, setText] = useState("");
  const [items, setItems] = useState<ListItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [focused, setFocused] = useState(false);
  const [flash, setFlash] = useState(false);
  const ref = useRef<HTMLInputElement>(null);
  const placeholder = useTypedPlaceholder(t.hero.placeholders, !text && !focused && items.length === 0);

  // Tapping something already on the list adds one more instead of ignoring it.
  function addItem(line: string) {
    const next = parseLine(line);
    setItems((cur) =>
      cur.some((i) => i.name === next.name)
        ? cur.map((i) => (i.name === next.name ? { ...i, qty: i.qty + 1 } : i))
        : [...cur, next]
    );
    setFlash(true);
    setTimeout(() => setFlash(false), 700);
  }
  function step(name: string, by: number) {
    setItems((cur) =>
      cur.flatMap((i) => {
        if (i.name !== name) return [i];
        const qty = i.qty + by;
        return qty < 1 ? [] : [{ ...i, qty }];
      })
    );
  }

  // The "What do you want to buy?" strip further down feeds this same list.
  useEffect(() => {
    const onAdd = (e: Event) => addItem((e as CustomEvent<{ line: string }>).detail.line);
    window.addEventListener(ADD_ITEM_EVENT, onAdd);
    return () => window.removeEventListener(ADD_ITEM_EVENT, onAdd);
  }, []);

  // Ordering happens in the app: send them to the download buttons.
  function start(e?: FormEvent) {
    e?.preventDefault();
    setBusy(true);
    document.getElementById("get-app")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTimeout(() => setBusy(false), 600);
  }

  const count = items.length;

  return (
    <form
      onSubmit={start}
      aria-label="Start your list"
      className={
        "rounded-[2.2rem] border bg-white/95 p-3 text-left shadow-[0_18px_40px_-24px_rgba(120,70,30,0.35)] backdrop-blur transition-shadow duration-300 sm:p-4 " +
        (flash ? "border-brand-orange ring-4 ring-brand-orange/30" : "border-[#E6D3C0]")
      }
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-3 rounded-full bg-[#FBF7F1] py-1.5 pl-5 pr-4 ring-1 ring-[#E6D3C0] transition focus-within:ring-2 focus-within:ring-brand-orange">
        <svg viewBox="0 0 24 24" className="hidden h-5 w-5 shrink-0 text-ink/60 sm:block" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <path d="M4 6h12M4 11h12M4 16h6M14.5 19.5l5.5-5.5-2-2-5.5 5.5-.5 2.5 2.5-.5Z" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <label htmlFor={id} className="sr-only">{t.hero.listLabel}</label>
        <input
          id={id}
          ref={ref}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={placeholder || t.hero.searchPlaceholder}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          className="min-w-0 flex-1 bg-transparent py-2.5 text-base text-ink placeholder:text-ink/55 focus:outline-none sm:text-lg"
        />
      </div>
        <button
          type="submit"
          disabled={busy}
          className="group/cta inline-flex min-h-[56px] shrink-0 items-center justify-center gap-2 rounded-full bg-brand-orange px-5 font-display text-base font-bold text-[#1A1A1A] shadow-[0_8px_18px_-10px_rgba(217,112,47,0.8)] transition hover:bg-brand-orange-dark active:scale-[0.97] disabled:opacity-60 sm:px-8 sm:text-lg"
        >
          {busy ? t.hero.opening : t.hero.button}
          <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover/cta:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>

      <QuickPicks added={items} onPick={addItem} />

      <AnimatePresence initial={false}>
        {count > 0 && (
          <motion.div
            key="list"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mt-3 border-t border-line px-1 pt-3">
              <div className="flex items-center justify-between px-2 pb-2">
                <span className="font-display text-sm font-extrabold text-ink">
                  Your list <span className="font-semibold text-faint">· {count} {count === 1 ? "item" : "items"}</span>
                </span>
                <button type="button" onClick={() => setItems([])} className="text-xs font-semibold text-faint transition hover:text-ink">
                  Clear
                </button>
              </div>
              <ul className="grid max-h-44 gap-1.5 overflow-y-auto sm:grid-cols-2">
                <AnimatePresence initial={false}>
                  {items.map((i) => (
                    <motion.li
                      key={i.name}
                      layout
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.18 }}
                      className="flex items-center gap-2.5 rounded-2xl bg-canvas py-1.5 pl-2 pr-1.5"
                    >
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white ring-1 ring-line">
                        {i.src && <Image src={i.src} alt="" aria-hidden className="h-6 w-6 object-contain" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-bold text-ink">{i.name}</span>
                        <span className="block text-xs text-muted">{i.unit ? unitFor(i.unit, i.qty) : ""}</span>
                      </span>
                      <span className="flex items-center rounded-full bg-white ring-1 ring-line">
                        <button type="button" onClick={() => step(i.name, -1)} aria-label={`Less ${i.name}`} className="flex h-8 w-8 items-center justify-center rounded-full text-ink transition hover:bg-sunken active:scale-90">
                          {i.qty === 1 ? (
                            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M6 6l12 12M18 6 6 18" strokeLinecap="round" /></svg>
                          ) : (
                            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M5 12h14" strokeLinecap="round" /></svg>
                          )}
                        </button>
                        <span className="w-6 text-center font-display text-sm font-extrabold tabular-nums text-ink" aria-live="polite">{i.qty}</span>
                        <button type="button" onClick={() => step(i.name, 1)} aria-label={`More ${i.name}`} className="flex h-8 w-8 items-center justify-center rounded-full text-ink transition hover:bg-sunken active:scale-90">
                          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg>
                        </button>
                      </span>
                    </motion.li>
                  ))}
                </AnimatePresence>
              </ul>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </form>
  );
}

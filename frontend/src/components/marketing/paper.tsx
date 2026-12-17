"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

/*
 * Paper and pen: the pieces that make a form look written on a market list. Used by the
 * "Tell me when it's out" slips and the waitlist.
 */

// A market list slip: torn top edge, ruled lines and a margin line, the way a shopping list is written on paper.
// Everything on it sits on a 36px grid starting at the 40px top padding, and the ruled line in each row is drawn
// 29px down it, just under the handwriting's baseline (36px tiles with the line at 35px, shifted up by 6px).
export const ROW = 36;
export const PAPER: React.CSSProperties = {
  WebkitMaskImage: "radial-gradient(circle at 8px 0, transparent 7px, #000 7.5px)",
  maskImage: "radial-gradient(circle at 8px 0, transparent 7px, #000 7.5px)",
  WebkitMaskSize: "16px 100%",
  maskSize: "16px 100%",
  backgroundImage:
    "linear-gradient(to right, transparent 0 38px, rgba(238,154,90,.55) 38px 39.5px, transparent 39.5px)," +
    "repeating-linear-gradient(to bottom, transparent 0 35px, rgba(26,26,26,.07) 35px 36px)",
  backgroundPositionY: "0, 34px",
};

/** The ruling alone (margin line and the 36px lines), for paper that isn't a torn slip, like a list inside the app. */
export const RULED: React.CSSProperties = {
  backgroundImage: PAPER.backgroundImage,
  backgroundPositionY: "0, -1px",
};

/** The handwritten heading on a slip: one 36px row tall. */
export const SLIP_TITLE = "font-hand text-[2.1rem] font-bold leading-[36px] text-ink";
/** One written line on a slip: exactly one 36px row, so it sits on its ruled line. */
export const SLIP_ROW = "flex h-9 items-center font-hand text-[1.35rem] leading-9 text-ink";

/**
 * The market list slip every list on the site is written on (the waitlist form's paper): torn top edge, orange band,
 * margin line, rules every 36px, and the same soft shadow. Put SLIP_TITLE and SLIP_ROW lines inside so they sit on
 * the rules.
 */
export function ListSlip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={"drop-shadow-[0_22px_30px_rgba(120,70,30,0.22)] " + className}>
      <div className="relative bg-white pb-8 pl-14 pr-6 pt-10 sm:pr-10" style={PAPER}>
        <span aria-hidden className="absolute inset-x-0 top-0 h-[10px] bg-brand-orange" />
        {children}
      </div>
    </div>
  );
}

/**
 * Text that writes itself on, word by word, left to right, at roughly handwriting speed, the first time it scrolls
 * into view (`go`, from the whole slip). `start` is when to begin (seconds), so lines can follow one another. Plain text for reduced motion.
 */
export function Written({ text, go, start = 0, perChar = 0.035 }: { text: string; go: boolean; start?: number; perChar?: number }) {
  const still = useReducedMotion();
  if (still) return <>{text}</>;
  let at = start;
  const words = text.split(" ");
  return (
    <>
      {words.map((w, i) => {
        const delay = at;
        const duration = Math.max(0.12, w.length * perChar);
        at += duration + perChar;
        return (
          <span key={i}>
            <motion.span
              className="inline-block"
              initial={{ clipPath: "inset(-20% 100% -20% -10%)" }}
              animate={go ? { clipPath: "inset(-20% -15% -20% -10%)" } : undefined}
              transition={{ delay, duration, ease: "linear" }}
            >
              {w}
            </motion.span>
            {i < words.length - 1 ? " " : null}
          </span>
        );
      })}
    </>
  );
}

/** How long Written takes for `text`, so the next line can start where it ends. */
export const writeTime = (text: string, perChar = 0.035) =>
  text.split(" ").reduce((t, w) => t + Math.max(0.12, w.length * perChar) + perChar, 0);

/** A little pen, drawn with its nib at the bottom-left corner (0, 28) so it can sit right where the ink is. */
export function Pen() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden>
      <path d="M6.2 19.6 21.4 4.4a2.6 2.6 0 0 1 3.7 3.7L9.9 23.3l-5.2 1.5 1.5-5.2Z" fill="#E8955A" stroke="#1A1A1A" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="m18.7 7.1 3.7 3.7" stroke="#1A1A1A" strokeWidth="1.4" />
      <path d="M6.2 19.6 9.9 23.3" stroke="#1A1A1A" strokeWidth="1.4" />
      <path d="M4.7 24.8 1 28l3.3-3.5" fill="#1A1A1A" stroke="#1A1A1A" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

/** A pink eraser, tilted, rubbing at its bottom-left corner (0, 28). */
export function Eraser() {
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" fill="none" aria-hidden>
      <path d="M2.5 21.5 15 9l7 7-12.5 12.5H5.2L2.5 25.8a3 3 0 0 1 0-4.3Z" fill="#F4A6B4" stroke="#1A1A1A" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M15 9 19.5 4.5a2 2 0 0 1 2.8 0l4.2 4.2a2 2 0 0 1 0 2.8L22 16" fill="#7BA7D9" stroke="#1A1A1A" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M15 9l7 7" stroke="#1A1A1A" strokeWidth="1.4" />
    </svg>
  );
}

/**
 * What's being typed, drawn on character by character: the real input sits on top with see-through text (so the caret,
 * selection, paste and screen readers all work as normal) and each new character underneath strokes in like a pen.
 */
export function HandInput({
  value, onChange, inputRef, ...rest
}: Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> & {
  value: string;
  onChange: (v: string) => void;
  inputRef?: React.ForwardedRef<HTMLInputElement>;
}) {
  const still = useReducedMotion();
  const [scroll, setScroll] = useState(0);
  // Characters already on the page when this render happened don't draw again (only the new ones do).
  const drawn = useRef(value.length);
  const fresh = drawn.current;
  useEffect(() => {
    drawn.current = value.length;
  }, [value]);
  // The pen rides at the end of the ink while they type, and lifts away after a short pause.
  const ink = useRef<HTMLSpanElement>(null);
  const [penX, setPenX] = useState(0);
  const [writing, setWriting] = useState(false);
  const [tool, setTool] = useState<"pen" | "eraser">("pen");
  const idle = useRef<ReturnType<typeof setTimeout> | null>(null);
  useLayoutEffect(() => {
    setPenX(ink.current?.offsetWidth ?? 0);
  }, [value]);
  useEffect(() => () => { if (idle.current) clearTimeout(idle.current); }, []);
  const typed = (v: string) => {
    const rubbing = v.length < value.length;
    onChange(v);
    if (still) return;
    setTool(rubbing ? "eraser" : "pen");
    setWriting(true);
    if (idle.current) clearTimeout(idle.current);
    idle.current = setTimeout(() => setWriting(false), 900);
  };
  const text = "font-hand text-[1.6rem] font-bold leading-[30px]";
  return (
    <div className="relative" style={{ height: 30, marginBottom: ROW - 30 }}>
      <div aria-hidden className={"pointer-events-none absolute inset-0 overflow-hidden whitespace-pre text-ink " + text}>
        <div style={{ transform: `translateX(${-scroll}px)` }}>
          <span ref={ink}>
          {still
            ? value
            : (
                <AnimatePresence initial={false}>
                  {value.split("").map((ch, i) => (
                    <motion.span
                      key={i}
                      className="inline-block"
                      initial={i >= fresh ? { clipPath: "inset(-30% 100% -30% -10%)", y: 1 } : false}
                      animate={{ clipPath: "inset(-30% -15% -30% -10%)", y: 0, opacity: 1 }}
                      // Rubbed out: it smudges and fades under the eraser.
                      exit={{ opacity: 0, filter: "blur(2px)", x: 2, transition: { duration: 0.22 } }}
                      transition={{ duration: 0.22, ease: "easeOut" }}
                    >
                      {ch === " " ? "\u00a0" : ch}
                    </motion.span>
                  ))}
                </AnimatePresence>
              )}
          </span>
        </div>
      </div>
      <AnimatePresence>
        {writing && (value || tool === "eraser") ? (
          <motion.div
            aria-hidden
            className="pointer-events-none absolute bottom-[3px] left-0 z-10"
            initial={{ opacity: 0, y: -8, rotate: -6 }}
            animate={{ opacity: 1, x: Math.max(0, penX - scroll) - 1, y: [0, -2, 0], rotate: [-4, 2, -4] }}
            exit={{ opacity: 0, y: -14, rotate: -12, transition: { duration: 0.25 } }}
            transition={{
              x: { type: "spring", stiffness: 500, damping: 32 },
              y: { duration: 0.35, repeat: Infinity },
              rotate: { duration: 0.35, repeat: Infinity },
              opacity: { duration: 0.15 },
            }}
            style={{ transformOrigin: "0% 100%" }}
          >
            {tool === "eraser" ? <Eraser /> : <Pen />}
          </motion.div>
        ) : null}
      </AnimatePresence>
      <input
        ref={inputRef}
        value={value}
        onChange={(e) => typed(e.target.value)}
        onScroll={(e) => setScroll(e.currentTarget.scrollLeft)}
        onSelect={(e) => setScroll(e.currentTarget.scrollLeft)}
        {...rest}
        // 30px tall with a 1px underline at its foot: the underline lands exactly on the slip's ruled line.
        className={
          "relative block h-[30px] w-full border-0 border-b border-ink/45 bg-transparent px-0 text-transparent caret-ink placeholder:font-medium placeholder:text-ink/35 focus:border-brand-orange-dark focus:outline-none focus:ring-0 " +
          text
        }
      />
    </div>
  );
}


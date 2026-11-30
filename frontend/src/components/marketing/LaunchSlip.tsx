"use client";

import { forwardRef, useEffect, useState } from "react";
import { motion } from "framer-motion";

import { api } from "@/lib/api";
import { useT } from "@/lib/locale";
import type { AppKey, Platform } from "@/lib/appLinks";

/** Android or iPhone, guessed from the browser so most people don't have to pick. */
export function guessPlatform(): Platform | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return "ios";
  if (/android/.test(ua)) return "android";
  return null;
}

// A market list slip: torn top edge, ruled lines and a margin line, the way a shopping list is written on paper.
const PAPER: React.CSSProperties = {
  WebkitMaskImage: "radial-gradient(circle at 8px 0, transparent 7px, #000 7.5px)",
  maskImage: "radial-gradient(circle at 8px 0, transparent 7px, #000 7.5px)",
  WebkitMaskSize: "16px 100%",
  maskSize: "16px 100%",
  backgroundImage:
    "linear-gradient(to right, transparent 0 38px, rgba(238,154,90,.55) 38px 39.5px, transparent 39.5px)," +
    "repeating-linear-gradient(to bottom, transparent 0 35px, rgba(26,26,26,.07) 35px 36px)",
  backgroundPositionY: "0, 22px",
};

/**
 * "Tell me when it's out": the launch list, written as a slip of paper. A phone number or email, which phone they use,
 * and one tap. On success the confirmation is written onto the slip in place of the form.
 */
const LaunchSlip = forwardRef<HTMLInputElement, {
  app: AppKey;
  title: string;
  platform: Platform | null;
  onPlatform: (p: Platform) => void;
  className?: string;
}>(function LaunchSlip({ app, title, platform, onPlatform, className = "" }, inputRef) {
  const t = useT();
  const [contact, setContact] = useState("");
  const [state, setState] = useState<"idle" | "busy" | "done">("idle");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!platform) {
      const guess = guessPlatform();
      if (guess) onPlatform(guess);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = contact.trim();
    const looksRight = value.includes("@") ? /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) : value.replace(/\D/g, "").length >= 10;
    if (!looksRight) return setError(t.app.slipError);
    setError("");
    setState("busy");
    try {
      await api.joinAppWaitlist({ contact: value, app, ...(platform ? { platform } : {}) });
      setState("done");
    } catch {
      setError(t.app.slipError);
      setState("idle");
    }
  }

  const fieldId = `slip-${app}`;

  return (
    <div className={"relative bg-white pb-7 pl-14 pr-6 pt-10 shadow-[0_18px_40px_-24px_rgba(120,70,30,0.45)] sm:pr-8 " + className} style={PAPER}>
      <h3 className="font-display text-[1.6rem] font-extrabold leading-[36px] tracking-tight text-ink">{title}</h3>
      <p className="mt-[1px] max-w-sm text-[0.95rem] leading-[36px] text-muted">{t.app.slipBody}</p>

      {state === "done" ? (
        <div className="mt-[36px]" role="status">
          <motion.p
            initial={{ clipPath: "inset(0 100% 0 0)" }}
            animate={{ clipPath: "inset(0 0% 0 0)" }}
            transition={{ duration: 0.9, ease: "easeOut" }}
            className="font-display text-lg font-bold leading-[36px] text-brand-orange-dark"
          >
            {t.app.slipDone}
          </motion.p>
          <button
            type="button"
            onClick={() => { setContact(""); setState("idle"); }}
            className="mt-2 text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline"
          >
            {t.app.slipAgain}
          </button>
        </div>
      ) : (
        <form onSubmit={submit} noValidate className="mt-[36px]">
          <label htmlFor={fieldId} className="sr-only">{t.app.slipPlaceholder}</label>
          <input
            ref={inputRef}
            id={fieldId}
            value={contact}
            onChange={(e) => { setContact(e.target.value); setError(""); }}
            placeholder={t.app.slipPlaceholder}
            autoComplete="on"
            aria-invalid={!!error}
            aria-describedby={error ? `${fieldId}-err` : undefined}
            className="block h-9 w-full border-0 border-b-2 border-ink/80 bg-transparent px-0 font-display text-lg font-semibold text-ink placeholder:font-sans placeholder:font-normal placeholder:text-ink/35 focus:border-brand-orange-dark focus:outline-none focus:ring-0"
          />
          {error ? <p id={`${fieldId}-err`} className="mt-1 text-sm font-semibold text-red-700">{error}</p> : null}

          <fieldset className="mt-4 flex flex-wrap items-center gap-2">
            <legend className="sr-only">{t.app.slipPhone}</legend>
            <span aria-hidden className="mr-1 text-sm font-semibold text-muted">{t.app.slipPhone}</span>
            {(["android", "ios"] as const).map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={platform === p}
                onClick={() => onPlatform(p)}
                className={
                  "rounded-full px-4 py-1.5 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark " +
                  (platform === p ? "bg-ink text-white" : "bg-canvas text-ink hover:bg-[#FBE7D5]")
                }
              >
                {p === "android" ? t.app.android : t.app.iphone}
              </button>
            ))}
          </fieldset>

          <button
            type="submit"
            disabled={state === "busy"}
            className="mt-6 inline-flex min-h-[52px] items-center rounded-full bg-brand-orange px-7 font-display text-base font-bold text-[#1A1A1A] shadow-sm transition hover:bg-brand-orange-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark active:scale-[0.98] disabled:opacity-60"
          >
            {state === "busy" ? t.app.slipBusy : t.app.slipButton}
          </button>
        </form>
      )}
    </div>
  );
});

export default LaunchSlip;

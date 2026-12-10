"use client";

import { forwardRef, useEffect, useRef, useState } from "react";
import { motion, useInView } from "framer-motion";

import { HandInput, PAPER, Written, writeTime } from "@/components/marketing/paper";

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
  /** One slim horizontal bar instead of the paper slip. */
  bar?: boolean;
}>(function LaunchSlip({ app, title, platform, onPlatform, className = "", bar = false }, inputRef) {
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
  const paper = useRef<HTMLDivElement>(null);
  const seen = useInView(paper, { once: true, amount: 0.4 });

  if (bar) {
    const toggle = (
      <fieldset className="flex shrink-0 items-center gap-1 rounded-full bg-canvas p-1">
        <legend className="sr-only">{t.app.slipPhone}</legend>
        {(["android", "ios"] as const).map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={platform === p}
            onClick={() => onPlatform(p)}
            className={
              "rounded-full px-3.5 py-1.5 text-sm font-bold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark " +
              (platform === p ? "bg-ink text-white" : "text-ink hover:bg-[#FBE7D5]")
            }
          >
            {p === "android" ? t.app.android : t.app.iphone}
          </button>
        ))}
      </fieldset>
    );
    return (
      <div className={"rounded-[1.75rem] bg-white p-2 shadow-[0_14px_30px_-20px_rgba(120,70,30,0.5)] ring-1 ring-[#EBD7C3] " + className}>
        {state === "done" ? (
          <div role="status" className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
            <p className="font-display font-bold text-ink">✓ {t.app.slipDone}</p>
            <button type="button" onClick={() => { setContact(""); setState("idle"); }} className="text-sm font-semibold text-muted underline-offset-4 hover:text-ink hover:underline">
              {t.app.slipAgain}
            </button>
          </div>
        ) : (
          <form onSubmit={submit} noValidate className="flex flex-col gap-2 md:flex-row md:items-center">
            <span className="hidden shrink-0 pl-4 font-display text-sm font-extrabold text-ink lg:block">{title}</span>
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
              className="min-h-[48px] min-w-0 flex-1 rounded-full bg-canvas px-5 text-base text-ink ring-1 ring-line placeholder:text-ink/45 focus:outline-none focus:ring-2 focus:ring-brand-orange"
            />
            <div className="flex flex-wrap items-center gap-2">
              {toggle}
              <motion.button
                type="submit"
                disabled={state === "busy"}
                whileTap={{ scale: 0.97 }}
                className="inline-flex min-h-[48px] basis-full items-center justify-center whitespace-nowrap rounded-full bg-brand-orange px-6 sm:basis-auto sm:flex-1 md:flex-none font-display text-base font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark disabled:opacity-60"
              >
                {state === "busy" ? t.app.slipBusy : t.app.slipButton}
              </motion.button>
            </div>
          </form>
        )}
        {error ? <p id={`${fieldId}-err`} className="px-4 pb-1 pt-1.5 text-sm font-semibold text-red-700">{error}</p> : null}
      </div>
    );
  }

  return (
    <div ref={paper} className={"relative bg-white pb-7 pl-14 pr-6 pt-10 shadow-[0_18px_40px_-24px_rgba(120,70,30,0.45)] sm:pr-8 " + className} style={PAPER}>
      <h3 className="font-hand text-[2.1rem] font-bold leading-[36px] text-ink">
        <Written text={title} go={seen} perChar={0.045} />
      </h3>
      <p className="max-w-sm font-hand text-[1.35rem] font-medium leading-[36px] text-ink/70">
        <Written text={t.app.slipBody} go={seen} start={writeTime(title, 0.045) + 0.15} perChar={0.022} />
      </p>

      {state === "done" ? (
        <div className="mt-[36px]" role="status">
          <motion.p
            initial={{ clipPath: "inset(0 100% 0 0)" }}
            animate={{ clipPath: "inset(0 0% 0 0)" }}
            transition={{ duration: 0.9, ease: "easeOut" }}
            className="font-hand text-2xl font-bold leading-[36px] text-brand-orange-dark"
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
          <HandInput
            inputRef={inputRef}
            id={fieldId}
            value={contact}
            onChange={(v) => { setContact(v); setError(""); }}
            placeholder={t.app.slipPlaceholder}
            autoComplete="on"
            aria-invalid={!!error}
            aria-describedby={error ? `${fieldId}-err` : undefined}
          />
          {error ? <p id={`${fieldId}-err`} className="mt-1 text-sm font-semibold text-red-700">{error}</p> : null}

          <fieldset className="flex min-h-[72px] flex-wrap items-center gap-2">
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
            className="mt-2 inline-flex min-h-[52px] items-center rounded-full bg-brand-orange px-7 font-display text-base font-bold text-[#1A1A1A] shadow-sm transition hover:bg-brand-orange-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark active:scale-[0.98] disabled:opacity-60"
          >
            {state === "busy" ? t.app.slipBusy : t.app.slipButton}
          </button>
        </form>
      )}
    </div>
  );
});

export default LaunchSlip;

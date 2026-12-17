"use client";

import { useT } from "@/lib/locale";

/**
 * Fills the last place in the markets row while there are only one or two markets, so the row never looks
 * unfinished: an invitation to say where you shop. `dark` for the green Markets band on the home page.
 */
export default function NextMarketCard({ dark = false, onClick }: { dark?: boolean; onClick: () => void }) {
  const n = useT().markets.next;
  return (
    <button
      type="button"
      onClick={onClick}
      className={
        "group flex h-full min-h-[18rem] w-full flex-col items-start justify-between rounded-[2rem] border-2 border-dashed p-6 text-left transition duration-300 hover:-translate-y-1.5 sm:p-7 " +
        (dark ? "border-[#FFF6EA]/35 bg-white/5 text-[#FFF6EA] hover:bg-white/10" : "border-line-strong bg-surface text-ink hover:border-brand-orange")
      }
    >
      <span className={"grid h-14 w-14 place-items-center rounded-2xl " + (dark ? "bg-[#FFF6EA]/10" : "bg-[#FBE7D5]")}>
        {/* a map pin with a plus: a market that isn't on the map yet */}
        <svg viewBox="0 0 32 32" className={"h-8 w-8 " + (dark ? "text-brand-orange" : "text-brand-orange-dark")} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M16 29s9-8.6 9-15.5a9 9 0 0 0-18 0C7 20.4 16 29 16 29Z" />
          <path d="M16 9.5v8M12 13.5h8" />
        </svg>
      </span>
      <span className="mt-6 block">
        <span className="block font-display text-2xl font-extrabold leading-tight">{n.title}</span>
        <span className={"mt-2 block leading-relaxed " + (dark ? "text-[#FFF6EA]/75" : "text-muted")}>{n.body}</span>
      </span>
      <span
        className={
          "mt-6 inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-display text-sm font-bold transition " +
          (dark ? "bg-brand-orange text-[#1A1A1A] group-hover:bg-brand-orange-dark" : "bg-brand-orange/15 text-brand-orange-dark group-hover:bg-brand-orange group-hover:text-[#1A1A1A]")
        }
      >
        {n.cta}
        <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
          <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </span>
    </button>
  );
}

import { useT } from "@/lib/locale";
import { useWaitlistStats } from "@/lib/useWaitlistStats";
import { SHOW_COUNT_FROM, WAITLIST_FORM_ID, WAITLIST_ID } from "@/components/marketing/sections/WaitlistSection";
import { Reveal } from "@/components/marketing/motion";
import { WordReveal } from "@/components/marketing/anim";
import SkyScene from "@/components/marketing/SkyScene";
import { SectionRider, type RiderArt } from "@/components/marketing/SectionRider";
import ListStarter from "@/components/marketing/hero/ListStarter";
import StoreButtons, { announceGetApp } from "@/components/marketing/StoreButtons";

import riderHero from "@/assets/illustrations/rider-narrator.webp";

const RIDER_ART: RiderArt = { src: riderHero, size: "w-24 sm:w-32 lg:w-36", bump: true };

export default function Hero({ caption, listId }: { caption: string; listId: string }) {
  const t = useT();
  const stats = useWaitlistStats();
  return (
    <section className="relative -mt-16 flex min-h-[100svh] flex-col overflow-hidden pt-16 sm:-mt-[72px] sm:pt-[72px]">
      <SkyScene />
      {/* Wash the drawn market back to a warm sepia so it reads as a backdrop, not a picture to look at. */}
      <div aria-hidden className="pointer-events-none absolute inset-0 z-[1] bg-[#FBF6EE]/[0.84] [backdrop-filter:sepia(0.55)_saturate(0.75)]" />
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-[1] h-40 bg-gradient-to-t from-canvas to-transparent" />
      <SectionRider caption={caption} art={RIDER_ART} first />
      <div className="relative z-10 mx-auto w-full max-w-5xl px-4 pb-14 pt-10 text-center sm:px-6 sm:pt-14 lg:pt-20">
        <div className="relative z-10">
          <h1 className="font-slab text-[clamp(2.9rem,7.6vw,5.6rem)] font-extrabold leading-[1.04] tracking-[-0.025em] text-ink">
            <span className="block"><WordReveal key={t.hero.titleA} text={t.hero.titleA} /></span>
            {(() => {
              // Line two: the first word in italic burnt orange, the rest in ink.
              const w = t.hero.titleB.split(" ");
              const head = w[0];
              const rest = w.slice(1).join(" ");
              return (
                <span className="block">
                  <span className="inline-block pr-[0.06em] italic text-brand-orange-dark">
                    <WordReveal key={head} text={head} delay={0.25} />
                  </span>
                  {rest && <>{" "}<WordReveal key={rest} text={rest} delay={0.35} /></>}
                </span>
              );
            })()}
          </h1>
          <Reveal y={16} delay={0.35}>
            <p className="mx-auto mt-6 max-w-2xl text-balance text-lg leading-relaxed text-ink/70 sm:text-xl">
              {t.hero.sub}
            </p>
          </Reveal>
          {/* The app first; the list box below is the way to start right here in the browser. */}
          <Reveal y={16} delay={0.45}>
            <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:flex-wrap sm:justify-center sm:gap-5">
              <StoreButtons app="qyka" soft onComingSoon={announceGetApp} className="sm:justify-center" />
              <a
                href={`#${WAITLIST_ID}`}
                onClick={(e) => {
                  e.preventDefault();
                  document.getElementById(WAITLIST_FORM_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
                  window.setTimeout(() => document.getElementById("wl-name")?.focus({ preventScroll: true }), 600);
                }}
                className="group/wl inline-flex min-h-[64px] items-center gap-3 rounded-full bg-ink px-9 font-display text-lg font-bold text-white shadow-md transition hover:bg-ink/85 active:scale-[0.97]"
              >
                {t.waitlist.heroButton}
                <svg viewBox="0 0 24 24" className="h-5 w-5 transition-transform group-hover/wl:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                  <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </a>
            </div>
            {stats && stats.total >= SHOW_COUNT_FROM ? (
              <p className="mt-3 text-sm font-semibold text-ink/70">{t.waitlist.waiting(stats.total)}</p>
            ) : null}
          </Reveal>
          <div className="mx-auto mt-10 max-w-[56rem]">
            <ListStarter id={listId} />
            <p className="mt-3 text-sm font-medium text-ink/55">{t.hero.webDivider}</p>
          </div>
        </div>
      </div>
    </section>
  );
}

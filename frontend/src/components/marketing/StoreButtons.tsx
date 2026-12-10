"use client";

import { useT } from "@/lib/locale";
import { APP_LINKS, type AppKey, type Platform } from "@/lib/appLinks";

function PlayGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" aria-hidden>
      <path d="M4.5 2.8 14.2 12l-9.7 9.2a1.3 1.3 0 0 1-.7-1.2V4a1.3 1.3 0 0 1 .7-1.2Z" fill="#EE9A5A" />
      <path d="m14.2 12 2.9-2.8 3.4 1.9a1.1 1.1 0 0 1 0 1.8l-3.4 1.9L14.2 12Z" fill="#D9702F" />
      <path d="M4.5 2.8a1.4 1.4 0 0 1 1.3.1l11.3 6.3-2.9 2.8L4.5 2.8Z" fill="#A8AD5C" />
      <path d="M4.5 21.2 14.2 12l2.9 2.8-11.3 6.3a1.4 1.4 0 0 1-1.3.1Z" fill="#1A1A1A" />
    </svg>
  );
}

function AppleGlyph() {
  return (
    <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="#1A1A1A" aria-hidden>
      <path d="M16.4 12.6c0-2.4 2-3.6 2.1-3.7a4.6 4.6 0 0 0-3.6-2c-1.5-.2-3 .9-3.7.9-.8 0-2-.9-3.2-.8A4.8 4.8 0 0 0 4 9.5c-1.7 3-.4 7.4 1.2 9.8.8 1.2 1.8 2.5 3 2.4 1.2 0 1.7-.8 3.1-.8 1.5 0 1.9.8 3.2.8 1.3 0 2.1-1.2 2.9-2.4a9.6 9.6 0 0 0 1.3-2.7 4.2 4.2 0 0 1-2.3-4Z" />
      <path d="M14.1 5.5a4.3 4.3 0 0 0 1-3.1 4.4 4.4 0 0 0-2.9 1.5 4.1 4.1 0 0 0-1 3 3.6 3.6 0 0 0 2.9-1.4Z" />
    </svg>
  );
}

const STORES: { platform: Platform; store: string; glyph: () => React.ReactElement }[] = [
  { platform: "android", store: "Google Play", glyph: PlayGlyph },
  { platform: "ios", store: "App Store", glyph: AppleGlyph },
];

/**
 * The two store buttons for one app. A published app links to its listing; one still on its way says "Coming soon"
 * and hands the click to `onComingSoon`, which takes the person to the launch-list slip with their phone picked.
 */
export default function StoreButtons({
  app,
  onComingSoon,
  className = "",
  soft = false,
}: {
  app: AppKey;
  onComingSoon: (platform: Platform) => void;
  className?: string;
  /** A lighter outline, for the hero where the waitlist button carries the weight. */
  soft?: boolean;
}) {
  const t = useT();
  return (
    // Two equal columns on a narrow phone, side by side as natural-width buttons from sm up.
    <div className={"grid max-w-sm grid-cols-2 gap-2 sm:flex sm:max-w-none sm:flex-wrap sm:gap-3 " + className}>
      {STORES.map(({ platform, store, glyph: Glyph }) => {
        const href = APP_LINKS[app][platform];
        const body = (
          <>
            <Glyph />
            <span className="flex flex-col items-start leading-none">
              <span className="text-[0.7rem] font-semibold text-muted">
                {href ? (platform === "android" ? t.app.getItOn : t.app.downloadOn) : t.app.comingSoon}
              </span>
              <span className="mt-1 whitespace-nowrap font-display text-[0.95rem] font-bold text-ink sm:text-[1.05rem]">{store}</span>
            </span>
          </>
        );
        const cls =
          (soft
            ? "inline-flex min-h-[64px] items-center gap-2 rounded-full border border-[#E6D3C0] bg-white/90 shadow-sm backdrop-blur hover:border-[#C9A88A] !pl-5 !pr-7 "
            : "inline-flex min-h-[56px] items-center gap-2 rounded-2xl border-2 border-ink/90 bg-surface hover:bg-[#FBE7D5] ") +
          "px-3 py-2 sm:gap-3 sm:px-4 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark active:scale-[0.98]";
        return href ? (
          <a key={platform} href={href} target="_blank" rel="noopener noreferrer" className={cls}>
            {body}
          </a>
        ) : (
          <button key={platform} type="button" onClick={() => onComingSoon(platform)} className={cls} aria-label={`${store}: ${t.app.comingSoon}. ${t.app.slipTitle}`}>
            {body}
          </button>
        );
      })}
    </div>
  );
}

/** Store buttons outside the Get the app section send people there (with their phone picked) via this event. */
export const GET_APP_EVENT = "qyka:get-app";
export function announceGetApp(platform: Platform) {
  window.dispatchEvent(new CustomEvent(GET_APP_EVENT, { detail: { platform } }));
  document.getElementById("get-app")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

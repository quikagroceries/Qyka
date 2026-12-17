import Link from "next/link";
import Image from "next/image";

import { coverImageForMarket, type Market, type MarketCardStatus } from "@/lib/markets";

const STATUS_PILL: Record<MarketCardStatus, string> = {
  open: "bg-brand-green/15 text-brand-green",
  closed: "bg-sunken text-faint",
  soon: "bg-brand-orange/20 text-brand-orange-dark",
};

// The one market-card shape - used by Home's teaser row and the full Markets
// directory, so "browse markets" doesn't look like two different products
// depending which page you land on. rounded-[2rem]/bg-canvas to match the
// rest of the marketing site's card language (see MarketingCard.tsx).
export default function MarketCard({
  market,
  status,
  statusLabel,
  venueLabel,
  timeLabel,
  actionLabel,
  showCategories = false,
  plainHeader = false,
  wide = false,
}: {
  market: Market;
  status: MarketCardStatus;
  statusLabel: string;
  venueLabel: string;
  timeLabel?: string;
  actionLabel: string;
  showCategories?: boolean;
  /** A drawn district tag in place of the photo (used when the photo would repeat another card's). */
  plainHeader?: boolean;
  /** Photo beside the details instead of above them, for a market that has the row to itself. */
  wide?: boolean;
}) {
  const href = `/markets/${market.slug}`;

  return (
    <Link
      href={href}
      className={
        "group flex h-full flex-col overflow-hidden rounded-[2rem] border border-line bg-canvas transition duration-300 ease-out hover:-translate-y-1.5 hover:shadow-[0_22px_40px_-20px_rgba(0,0,0,0.45)] " +
        (wide ? "sm:flex-row" : "")
      }
    >
      {plainHeader ? (
        <div className={"relative flex h-48 flex-col justify-between overflow-hidden bg-[#F3E6D6] p-5 " + (wide ? "sm:h-auto sm:min-h-[18rem] sm:w-[46%] sm:shrink-0" : "")}>
          {/* a stall awning, drawn */}
          <svg aria-hidden viewBox="0 0 240 40" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-7 w-full">
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} d={`M${i * 20} 0h20v24a10 10 0 0 1-20 0Z`} fill={i % 2 ? "#FFF6EA" : "#EE9A5A"} />
            ))}
          </svg>
          <svg aria-hidden viewBox="0 0 120 120" className="absolute -bottom-6 -right-4 h-36 w-36 text-[#D9702F]/25 transition duration-300 group-hover:scale-105">
            <path d="M60 8c-20 0-36 16-36 36 0 27 36 66 36 66s36-39 36-66C96 24 80 8 60 8Z" fill="none" stroke="currentColor" strokeWidth="6" />
            <circle cx="60" cy="44" r="13" fill="none" stroke="currentColor" strokeWidth="6" />
          </svg>
          <span />
          <span className="relative">
            <span className="block font-display text-[0.7rem] font-extrabold tracking-[0.18em] text-[#D9702F]">{(market.state || "").toUpperCase()}</span>
            <span className="mt-1 block font-display text-3xl font-extrabold leading-none tracking-tight text-ink">{market.city}</span>
          </span>
        </div>
      ) : (
      <div className={"relative h-48 overflow-hidden " + (wide ? "sm:h-auto sm:min-h-[18rem] sm:w-[46%] sm:shrink-0" : "")}>
        <Image
          src={coverImageForMarket(market)}
          alt=""
          aria-hidden
          fill
          sizes={wide ? "(min-width: 640px) 45vw, 100vw" : "(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"}
          className="object-cover transition duration-300 group-hover:scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-black/0 to-black/0" />
      </div>
      )}
      <div className={"flex flex-1 flex-col p-5 " + (wide ? "sm:justify-center sm:p-8" : "")}>
        <div className="flex items-start justify-between gap-3">
          <h3 className={"font-display font-extrabold " + (wide ? "text-2xl sm:text-3xl" : "text-xl")}>{market.name}</h3>
          <span className={"shrink-0 rounded-full px-2.5 py-1 text-[0.7rem] font-bold " + STATUS_PILL[status]}>
            {status === "open" && (
              <span className="relative mr-1.5 inline-flex h-1.5 w-1.5 align-middle">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-green opacity-70 motion-reduce:hidden" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-brand-green" />
              </span>
            )}
            {statusLabel}
          </span>
        </div>
        <p className="mt-1 text-sm text-faint">
          {market.city} · {venueLabel}
          {timeLabel && <> · {timeLabel}</>}
        </p>
        <p className={"mt-2 text-muted " + (wide ? "line-clamp-4 sm:text-lg" : "line-clamp-2")}>{market.description}</p>
        {(showCategories || wide) && market.categories?.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {market.categories.map((cat) => (
              <span key={cat} className="rounded-full bg-canvas-deep px-2.5 py-1 text-xs font-semibold capitalize text-muted">
                {cat}
              </span>
            ))}
          </div>
        )}
        <span className="mt-4 inline-flex w-fit items-center gap-1.5 rounded-full bg-brand-orange/15 px-4 py-2 font-display text-sm font-bold text-brand-orange-dark transition group-hover:bg-brand-orange group-hover:text-[#1A1A1A]">
          {/* callers' i18n strings carry a trailing "→" of their own (see
              content/i18n.ts `markets.startHere` etc.) - stripped here so it
              doesn't double up with the arrow icon below. */}
          {actionLabel.replace(/\s*→\s*$/, "")}
          <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      </div>
    </Link>
  );
}

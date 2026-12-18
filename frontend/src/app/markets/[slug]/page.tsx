import { SITE_URL } from "@/lib/site";
import { Metadata } from "next";
import { notFound } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { coverImageForMarket, fetchMarketBySlug, fetchMarkets, fetchPriceGuide, isOrderable, type Market, type PriceLine } from "@/lib/markets";
import { illustrationForCategory } from "@/lib/foodVisuals";
import MarketingHeader from "@/components/marketing/MarketingHeader";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import { Section } from "@/components/marketing/Section";
import MarketingCard from "@/components/marketing/MarketingCard";
import { MarketingLinkButton } from "@/components/marketing/MarketingButton";
import WavyDivider from "@/components/ui/WavyDivider";
import { HeroIn, Reveal, Stagger, StaggerItem } from "@/components/marketing/motion";
import NotifyMarketForm from "@/components/marketing/NotifyMarketForm";

import marketCartVendor from "@/assets/illustrations/market-cart-vendor.webp";
import marketStallProduce from "@/assets/illustrations/market-stall-produce.webp";
import vendorStallFish from "@/assets/illustrations/vendor-stall-fish.webp";
import squiggle1 from "@/assets/illustrations/decorative-squiggle-1.webp";
import badgeFreshGuarantee from "@/assets/illustrations/badge-fresh-guarantee.webp";
import badgeRealTimeUpdates from "@/assets/illustrations/badge-real-time-updates.webp";
import produceCrate from "@/assets/illustrations/produce-crate.webp";

// Same "pick an illustration for this market" idea as MarketArt.tsx on the
// shop side, simplified to the categories already on the directory entry -
// a fish market gets the fish-stall art, otherwise produce or the general
// cart vendor, rather than every market page reusing one single image.
function heroIllustrationFor(market: Market) {
  if (market.categories.includes("fish")) return vendorStallFish;
  if (market.categories.includes("produce")) return marketStallProduce;
  return marketCartVendor;
}

const PRICE_GROUPS: [string, string][] = [
  ["produce", "Vegetables & fruit"],
  ["grains", "Grains & beans"],
  ["provisions", "Provisions"],
  ["protein", "Meat & eggs"],
  ["fish", "Fish"],
  ["spices", "Spices & seasoning"],
  ["household", "Household"],
];
const naira = (v: string) => "₦" + Math.round(Number(v)).toLocaleString("en-NG");
const priceRange = (p: PriceLine) => (p.price_high ? `${naira(p.price_low)} – ${naira(p.price_high)}` : naira(p.price_low));
/** "this week", "2 weeks ago", from when the price was last checked. */
function checked(iso: string | null): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days < 7) return "this week";
  const weeks = Math.floor(days / 7);
  return weeks === 1 ? "last week" : `${weeks} weeks ago`;
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

// Pre-render every market the API knows about at build time; markets added
// later (or all of them, if the API was unreachable during the build) render
// on first visit and are then cached and refreshed every 5 minutes.
export const revalidate = 300;
export const dynamicParams = true;

export async function generateStaticParams() {
  return (await fetchMarkets()).map((m) => ({ slug: m.slug }));
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const market = await fetchMarketBySlug(slug).catch(() => null);
  if (!market) {
    return {
      title: "Market Not Found — Qyka Groceries",
    };
  }

  return {
    title: `${market.name} — Qyka Groceries`,
    description: market.description || undefined,
    alternates: {
      canonical: `${SITE_URL}/markets/${market.slug}`,
    },
  };
}

export default async function MarketPage({ params }: PageProps) {
  const { slug } = await params;
  const market = await fetchMarketBySlug(slug);

  if (!market) {
    notFound();
  }
  const prices = await fetchPriceGuide(market.id);
  const priceGroups = PRICE_GROUPS.map(([key, label]) => ({ key, label, lines: prices.filter((p) => p.category === key) })).filter((g) => g.lines.length > 0);
  const lastChecked = prices.reduce<string | null>((max, p) => (p.updated_at && (!max || p.updated_at > max) ? p.updated_at : max), null);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": market.venue_type === "supermarket" ? "GroceryStore" : "Market",
    name: market.name,
    description: market.description,
    address: {
      "@type": "PostalAddress",
      addressLocality: market.city,
      addressRegion: market.state,
      addressCountry: "NG",
    },
    image: coverImageForMarket(market),
  };

  return (
    <div className="grain-overlay min-h-screen bg-canvas text-ink flex flex-col selection:bg-brand-orange/20">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <MarketingHeader />

      <main className="flex-1 pb-16">
        <HeroIn>
          <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 overflow-hidden">
            <div className="pointer-events-none absolute -right-16 -top-16 h-80 w-80 rounded-full bg-brand-orange/15 blur-3xl" aria-hidden />
            <Image
              src={squiggle1}
              alt=""
              aria-hidden
              className="pointer-events-none absolute right-[8%] top-4 hidden w-14 rotate-[8deg] opacity-[0.3] lg:block"
            />
            <Image
              src={heroIllustrationFor(market)}
              alt=""
              aria-hidden
              className="pointer-events-none absolute -right-4 bottom-0 hidden w-40 lg:block xl:w-48"
            />
            <div className="flex flex-col lg:flex-row gap-12 items-start">
              <div className="w-full lg:w-1/2 rounded-[2rem] overflow-hidden aspect-[4/3] relative shadow-sm border border-line bg-canvas-deep">
                <Image
                  src={coverImageForMarket(market)}
                  alt={market.name}
                  fill
                  className="object-cover"
                  priority
                />
              </div>

              <div className="w-full lg:w-1/2 flex flex-col pt-4">
                <Link href="/#markets" className="text-sm font-semibold text-brand-orange-dark mb-6 inline-flex items-center hover:underline">
                  &larr; Back to all markets
                </Link>

                <div className="flex flex-wrap gap-2 mb-4">
                  <span className="bg-surface text-ink text-xs font-bold px-3 py-1.5 rounded-full border border-line shadow-sm">
                    {market.venue_type === "supermarket" ? "Supermarket" : "Open-air Market"}
                  </span>
                  {isOrderable(market) ? (
                    <span className="bg-brand-green/15 text-brand-green text-xs font-bold px-3 py-1.5 rounded-full">
                      Live now
                    </span>
                  ) : (
                    <span className="bg-brand-orange/20 text-brand-orange-dark text-xs font-bold px-3 py-1.5 rounded-full">
                      Opening soon
                    </span>
                  )}
                </div>

                <h1 className="font-display font-extrabold text-4xl sm:text-5xl lg:text-6xl tracking-tight text-ink mb-4 text-balance">
                  {market.name}
                </h1>
                <p className="text-lg text-muted mb-8">{market.city}, {market.state}</p>

                <p className="text-xl text-ink leading-relaxed mb-10 max-w-lg">
                  {market.description}
                </p>

                {isOrderable(market) ? (
                  <MarketingLinkButton href="/#get-app" className="max-w-sm w-full">
                    Get the app to shop here
                  </MarketingLinkButton>
                ) : (
                  <NotifyMarketForm marketLabel={`${market.name} (${market.city})`} />
                )}
              </div>
            </div>
          </div>
        </HeroIn>

        <WavyDivider />

        <Section
          bg="surface"
          eyebrow="In this market"
          title="What you'll find here"
          lede="The categories available when shopping at this location."
        >
          <div className="flex flex-wrap gap-4 mt-8">
            {market.categories.map((cat) => (
              <div key={cat} className="flex flex-col items-center p-6 border border-line rounded-[2rem] bg-surface shadow-sm w-[120px] sm:w-[150px]">
                <div className="w-14 h-14 rounded-full bg-brand-orange/15 mb-4 flex items-center justify-center overflow-hidden">
                  <Image src={illustrationForCategory(cat)} alt="" aria-hidden className="h-10 w-10 object-contain" />
                </div>
                <span className="font-semibold text-ink capitalize">{cat}</span>
              </div>
            ))}
          </div>
        </Section>

        {priceGroups.length > 0 ? (
          <Section
            id="prices"
            bg="canvas"
            eyebrow="Market prices"
            title={`What things cost at ${market.name}`}
            lede={`The usual prices, checked by Qyka and the market's hub${lastChecked ? ` (last checked ${checked(lastChecked)})` : ""}. Use them to plan your list and budget.`}
          >
            <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2">
              {priceGroups.map((g) => (
                <Reveal key={g.key}>
                  <div className="rounded-[2rem] border border-line bg-surface p-6 shadow-sm">
                    <h3 className="mb-3 flex items-center gap-3 font-display text-lg font-bold">
                      <span className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full bg-brand-orange/15">
                        <Image src={illustrationForCategory(g.key)} alt="" aria-hidden className="h-7 w-7 object-contain" />
                      </span>
                      {g.label}
                    </h3>
                    <ul>
                      {g.lines.map((p) => (
                        <li key={p.id} className="flex items-baseline justify-between gap-4 border-t border-dashed border-line py-2.5 first:border-t-0">
                          <span className="text-ink">
                            <span className="font-semibold">{p.item}</span>
                            {p.unit ? <span className="text-sm text-muted"> · {p.unit}</span> : null}
                          </span>
                          <span className="whitespace-nowrap font-bold text-brand-green">{priceRange(p)}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </Reveal>
              ))}
            </div>
            <p className="mt-8 max-w-2xl text-sm text-muted">
              Prices change from day to day. Your Qyka agent bargains for you and tells you the real price before buying anything.
            </p>
          </Section>
        ) : null}

        <Section
          bg="canvas-deep"
          eyebrow="How it works"
          title="How a Qyka agent shops this market"
          lede="Our trained personal shoppers navigate the stalls and aisles so you don't have to."
        >
          <Stagger className="grid grid-cols-1 md:grid-cols-3 gap-8 mt-12">
            {[
              { title: "Careful Selection", desc: "Agents check for freshness and quality just like you would, picking the best produce.", art: badgeFreshGuarantee },
              { title: "Real-time Chat", desc: "If an item is out of stock, they message you directly in the app to find a replacement.", art: badgeRealTimeUpdates },
              { title: "Safe Packaging", desc: "Items are packed carefully so nothing gets crushed or spoiled on the way to your door.", art: produceCrate },
            ].map((step, i) => (
              <StaggerItem key={i}>
                <MarketingCard className="h-full">
                  <div className="w-14 h-14 rounded-2xl bg-surface ring-1 ring-line flex items-center justify-center mb-4">
                    <Image src={step.art} alt="" aria-hidden className="h-9 w-9 object-contain" />
                  </div>
                  <h3 className="font-display font-bold text-xl mb-2">{step.title}</h3>
                  <p className="text-muted">{step.desc}</p>
                </MarketingCard>
              </StaggerItem>
            ))}
          </Stagger>
        </Section>

      </main>

      <MarketingFooter />
    </div>
  );
}

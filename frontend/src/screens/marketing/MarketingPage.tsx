"use client";

import { MotionConfig } from "framer-motion";

import { isOrderable } from "@/lib/markets";
import { useMarketAvailability } from "@/lib/useMarketAvailability";
import MarketingHeader from "@/components/marketing/MarketingHeader";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import HelpWidget from "@/components/marketing/HelpWidget";
import LanguagePrompt from "@/components/marketing/LanguagePrompt";
import { useT } from "@/lib/locale";

import Hero from "@/components/marketing/sections/Hero";
import HowItWorksSection from "@/components/marketing/sections/HowItWorksSection";
import GetAppSection from "@/components/marketing/sections/GetAppSection";
import WaitlistSection from "@/components/marketing/sections/WaitlistSection";
import MarketsSection from "@/components/marketing/sections/MarketsSection";
import TrustSection from "@/components/marketing/sections/TrustSection";
import EarnSection from "@/components/marketing/sections/EarnSection";
import FaqSection from "@/components/marketing/sections/FaqSection";
import { Scene } from "@/components/marketing/Scenery";
import { TextureBand } from "@/components/marketing/craft";
import cartVendor from "@/assets/illustrations/market-cart-vendor.webp";
import peppers from "@/assets/illustrations/pepper.webp";
import scaleVendor from "@/assets/illustrations/vendor-weighing-scale.webp";
import crate from "@/assets/illustrations/produce-crate.webp";
import fishStall from "@/assets/illustrations/vendor-stall-fish.webp";
import FinalCtaSection from "@/components/marketing/sections/FinalCtaSection";

export default function MarketingPage() {
  const t = useT();
  const { liveMarkets, hours } = useMarketAvailability();
  const launchedCount = (liveMarkets || []).filter(isOrderable).length;

  return (
    <MotionConfig reducedMotion="user">
      <div className="grain-overlay min-h-screen overflow-x-clip bg-canvas text-ink">
        <MarketingHeader overlay />

        <main className="relative">
          {/* One story, one action. What Qyka is, how it works, why trust it, then the waitlist (the one form on the
              page). After that: what the app will do, where it's open, earning with Qyka, questions, and a last call. */}
          <Hero caption={t.rider[0]} />
          <HowItWorksSection caption={t.rider[1]} />
          <Scene glow="leaf" art={[{ src: scaleVendor, side: "left", top: 22, width: 200, rotate: -3, drift: 40 }]}>
            <TextureBand src="/images/logistics-pattern-tile.jpg">
              <TrustSection />
            </TextureBand>
          </Scene>
          <Scene glow="palm" glowAt="right" art={[{ src: cartVendor, side: "right", top: 34, width: 210, rotate: 3, drift: 40 }, { src: peppers, side: "left", top: 66, width: 110, rotate: -12, drift: 60 }]}>
            <WaitlistSection />
          </Scene>
          <GetAppSection caption={t.app.rider} />
          {/* Hidden while there are no markets yet (an empty "0 open now" grid). It comes back
              on its own once a market is added in Admin. */}
          {liveMarkets && liveMarkets.length > 0 ? (
            <MarketsSection caption={t.rider[2]} launchedCount={launchedCount} liveMarkets={liveMarkets} hours={hours} />
          ) : null}
          <Scene glow="leaf" art={[{ src: crate, side: "right", top: 30, width: 160, rotate: 6, drift: 50 }]}>
            <EarnSection caption={t.rider[3]} />
          </Scene>
          <Scene glow="palm" art={[{ src: fishStall, side: "right", top: 30, width: 200, rotate: 4, drift: 40 }]}>
            <TextureBand src="/images/stalls-pattern-tile.jpg">
              <FaqSection caption={t.rider[4]} />
            </TextureBand>
          </Scene>
          <Scene glow="tomato" glowAt="right">
            <FinalCtaSection caption={t.rider[5]} hours={hours} />
          </Scene>
        </main>

        <MarketingFooter />
        <HelpWidget />
        <LanguagePrompt />
      </div>
    </MotionConfig>
  );
}

"use client";

import { useEffect } from "react";
import { MotionConfig } from "framer-motion";

import { isOrderable } from "@/lib/markets";
import { useMarketAvailability } from "@/lib/useMarketAvailability";
import MarketingHeader from "@/components/marketing/MarketingHeader";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import HelpWidget from "@/components/marketing/HelpWidget";
import LanguagePrompt from "@/components/marketing/LanguagePrompt";
import { useT } from "@/lib/locale";
import { scrollToSection } from "@/lib/scrollToSection";

import Hero, { gateMarkets } from "@/components/marketing/sections/Hero";
import HowItWorksSection from "@/components/marketing/sections/HowItWorksSection";
import GetAppSection from "@/components/marketing/sections/GetAppSection";
import WaitlistSection from "@/components/marketing/sections/WaitlistSection";
import MarketsSection from "@/components/marketing/sections/MarketsSection";
import TrustSection from "@/components/marketing/sections/TrustSection";
import EarnSection from "@/components/marketing/sections/EarnSection";
import FaqSection from "@/components/marketing/sections/FaqSection";
import { Scene } from "@/components/marketing/Scenery";
import { Band } from "@/components/marketing/craft";
import cartVendor from "@/assets/illustrations/market-cart-vendor.webp";
import peppers from "@/assets/illustrations/pepper.webp";
import FinalCtaSection from "@/components/marketing/sections/FinalCtaSection";
import SkyDevSwitch from "@/components/marketing/SkyDevSwitch";

export default function MarketingPage() {
  const t = useT();
  const { liveMarkets, hours } = useMarketAvailability();
  const launchedCount = (liveMarkets || []).filter(isOrderable).length;

  // Arriving with a section in the address (/#markets from the menu on another page, or a shared link): the browser
  // tries to jump before this long page has finished building (the markets only appear once they've loaded). So start
  // at the top, wait for the section to exist and the page above it to settle, then glide down to it; if the page
  // shifted on the way, glide the last bit.
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (!id) return;
    window.scrollTo({ top: 0, behavior: "auto" });
    const timers: ReturnType<typeof setTimeout>[] = [];
    let tries = 0;
    const look = () => {
      if (!document.getElementById(id)) {
        if (++tries < 30) timers.push(setTimeout(look, 150));
        return;
      }
      timers.push(
        setTimeout(() => {
          scrollToSection(id);
          timers.push(
            setTimeout(() => {
              const top = document.getElementById(id)?.getBoundingClientRect().top ?? 0;
              if (Math.abs(top - 96) > 40) scrollToSection(id);
            }, 1800),
          );
        }, 450),
      );
    };
    timers.push(setTimeout(look, 100));
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="grain-overlay min-h-screen overflow-x-clip bg-canvas text-ink">
        <MarketingHeader overlay />
        <SkyDevSwitch />

        <main className="relative">
          {/* One story, one action. What Qyka is, how it works, why trust it, then the waitlist (the one form on the
              page). After that: what the app will do, where it's open, earning with Qyka, questions, and a last call.

              Backgrounds alternate so no two sections in a row match, with or without the markets: cream, white,
              cream, the patterned waitlist, white, (green markets), cream, white, cream. Keep it that way when adding
              or moving a section. */}
          <Band tone="cream">
            <Hero markets={gateMarkets(liveMarkets || [])} />
          </Band>
          <Band tone="paper">
            <HowItWorksSection caption={t.rider[1]} />
          </Band>
          <Band tone="cream">
            <TrustSection />
          </Band>
          {/* The waitlist brings its own patterned background. */}
          <Scene glow="palm" glowAt="right" art={[{ src: cartVendor, side: "right", top: 34, width: 210, rotate: 3, drift: 40 }, { src: peppers, side: "left", top: 66, width: 110, rotate: -12, drift: 60 }]}>
            <WaitlistSection />
          </Scene>
          <Band tone="paper">
            <GetAppSection caption={t.app.rider} />
          </Band>
          {/* Hidden while there are no markets yet (an empty "0 open now" grid). It comes back
              on its own once a market is added in Admin. It brings its own dark green band. */}
          {liveMarkets && liveMarkets.length > 0 ? (
            <MarketsSection caption={t.rider[2]} launchedCount={launchedCount} liveMarkets={liveMarkets} hours={hours} />
          ) : null}
          <Band tone="cream">
            <EarnSection caption={t.rider[3]} />
          </Band>
          <Band tone="paper">
            <FaqSection caption={t.rider[4]} />
          </Band>
          <Band tone="cream">
            <FinalCtaSection hours={hours} />
          </Band>
        </main>

        <MarketingFooter />
        <HelpWidget />
        <LanguagePrompt />
      </div>
    </MotionConfig>
  );
}

"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { useT } from "@/lib/locale";
import { isLive, type Platform } from "@/lib/appLinks";
import { Reveal } from "@/components/marketing/motion";
import { SectionRider, type RiderArt } from "@/components/marketing/SectionRider";
import LaunchSlip from "@/components/marketing/LaunchSlip";
import StoreButtons, { GET_APP_EVENT } from "@/components/marketing/StoreButtons";

import chatArt from "@/assets/illustrations/agent-customer-conversation.webp";
import routeArt from "@/assets/illustrations/delivery-map-route.webp";
import bellArt from "@/assets/illustrations/notification-bell-alert.webp";
import hubArt from "@/assets/illustrations/map-pin-storefront.webp";
import riderPhone from "@/assets/illustrations/customer-checking-phone.webp";

const PERK_ART = [chatArt, routeArt, bellArt];
const RIDER_ART: RiderArt = { src: riderPhone, size: "w-20 sm:w-28 lg:w-32", bump: true };

/**
 * Where the page sends people: the Qyka app. Why it's the better way to use Qyka, the store buttons, and (until the
 * apps are published) the launch list on a paper slip. Underneath, Qyka Hub for stall owners. Store buttons elsewhere
 * on the page land here through GET_APP_EVENT, with the right phone picked and the slip ready to type in.
 */
export default function GetAppSection({ caption }: { caption: string }) {
  const t = useT();
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [hubPlatform, setHubPlatform] = useState<Platform | null>(null);
  const [hubOpen, setHubOpen] = useState(false);
  const slipInput = useRef<HTMLInputElement>(null);
  const hubInput = useRef<HTMLInputElement>(null);

  const toSlip = (p: Platform) => {
    setPlatform(p);
    slipInput.current?.focus({ preventScroll: true });
  };

  useEffect(() => {
    const onAnnounce = (e: Event) => {
      const p = (e as CustomEvent<{ platform: Platform }>).detail?.platform;
      if (p) setPlatform(p);
      // After the smooth scroll has started, so focusing doesn't jump the page.
      window.setTimeout(() => slipInput.current?.focus({ preventScroll: true }), 450);
    };
    window.addEventListener(GET_APP_EVENT, onAnnounce);
    return () => window.removeEventListener(GET_APP_EVENT, onAnnounce);
  }, []);

  useEffect(() => {
    if (hubOpen) hubInput.current?.focus({ preventScroll: true });
  }, [hubOpen]);

  return (
    <section id="get-app" className="relative mx-auto max-w-6xl scroll-mt-24 px-4 py-16 sm:px-6 sm:py-24">
      <SectionRider caption={caption} art={RIDER_ART} />

      <div className="relative grid items-start gap-10 overflow-hidden rounded-[2rem] bg-[#FBE7D5] p-5 sm:p-12 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="pointer-events-none absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand-orange/25 blur-3xl" />
        <Reveal className="relative">
          <h2 className="max-w-lg font-display text-[clamp(2rem,4.6vw,3.3rem)] font-extrabold leading-[1.05] tracking-tight text-ink">
            {t.app.title}
          </h2>
          <p className="mt-4 max-w-lg text-lg leading-relaxed text-ink/70">{t.app.body}</p>

          <ul className="mt-8 space-y-4">
            {t.app.perks.map((perk, i) => (
              <li key={perk.title} className="flex items-start gap-4">
                <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white shadow-sm">
                  <Image src={PERK_ART[i]} alt="" aria-hidden className="h-12 w-12 object-contain" />
                </span>
                <span className="max-w-md">
                  <span className="block font-display text-lg font-bold text-ink">{perk.title}</span>
                  <span className="block text-[0.95rem] leading-relaxed text-ink/70">{perk.body}</span>
                </span>
              </li>
            ))}
          </ul>

          <StoreButtons app="qyka" onComingSoon={toSlip} className="mt-9" />
        </Reveal>

        {isLive("qyka") ? null : (
          <div className="relative lg:pt-6">
            <LaunchSlip ref={slipInput} app="qyka" title={t.app.slipTitle} platform={platform} onPlatform={setPlatform} className="lg:-rotate-[1.5deg]" />
          </div>
        )}
      </div>

      <div className="mt-5 grid items-center gap-6 rounded-[2rem] border border-line bg-surface p-5 shadow-sm sm:p-10 md:grid-cols-[auto_1fr]">
        <Image src={hubArt} alt="" aria-hidden className="h-28 w-28 object-contain sm:h-36 sm:w-36" />
        <div>
          <h3 className="font-display text-2xl font-extrabold leading-tight text-ink sm:text-3xl">{t.app.hubTitle}</h3>
          <p className="mt-2 max-w-2xl text-muted">{t.app.hubBody}</p>
          <StoreButtons
            app="hub"
            onComingSoon={(p) => { setHubPlatform(p); setHubOpen(true); hubInput.current?.focus({ preventScroll: true }); }}
            className="mt-5"
          />
        </div>
        {hubOpen && !isLive("hub") ? (
          <div className="md:col-span-2">
            <LaunchSlip ref={hubInput} app="hub" title={t.app.hubSlipTitle} platform={hubPlatform} onPlatform={setHubPlatform} className="max-w-xl" />
          </div>
        ) : null}
      </div>
    </section>
  );
}

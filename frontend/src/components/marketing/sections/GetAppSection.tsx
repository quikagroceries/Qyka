"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";

import { useT } from "@/lib/locale";
import { isLive, type Platform } from "@/lib/appLinks";
import { Reveal } from "@/components/marketing/motion";
import { SectionRider, type RiderArt } from "@/components/marketing/SectionRider";
import LaunchSlip from "@/components/marketing/LaunchSlip";
import StoreButtons, { GET_APP_EVENT } from "@/components/marketing/StoreButtons";
import { Tilt } from "@/components/marketing/craft";

import chatArt from "@/assets/illustrations/agent-customer-conversation.webp";
import routeArt from "@/assets/illustrations/delivery-map-route.webp";
import bellArt from "@/assets/illustrations/notification-bell-alert.webp";
import riderPhone from "@/assets/illustrations/customer-checking-phone.webp";
import appScreen from "@/assets/guides/track-order-s2-progress.jpg";

const PERK_ART = [chatArt, routeArt, bellArt];
const RIDER_ART: RiderArt = { src: riderPhone, size: "w-20 sm:w-28 lg:w-32", bump: true };

/** A notification that floats beside the phone, bobbing on a spring. */
function Pill({ children, className, delay = 0 }: { children: React.ReactNode; className: string; delay?: number }) {
  const still = useReducedMotion();
  return (
    <motion.div
      aria-hidden
      className={"absolute z-20 flex items-center gap-2 whitespace-nowrap rounded-full bg-white px-4 py-2.5 text-[0.8rem] font-bold text-ink shadow-[0_14px_30px_-14px_rgba(33,26,20,0.45)] ring-1 ring-[#EBD7C3] " + className}
      initial={still ? false : { opacity: 0, scale: 0.85, y: 10 }}
      whileInView={{ opacity: 1, scale: 1, y: 0 }}
      viewport={{ once: true, amount: 0.6 }}
      transition={{ type: "spring", stiffness: 260, damping: 18, delay }}
    >
      <motion.span
        className="flex items-center gap-2"
        animate={still ? undefined : { y: [-3, 3, -3] }}
        transition={{ duration: 4, repeat: Infinity, ease: "easeInOut", delay: delay * 2 }}
      >
        {children}
      </motion.span>
    </motion.div>
  );
}

/**
 * Where the page sends people: the Qyka app. Why it's the better way to use Qyka, the store buttons, the app itself
 * on a tilted phone, and (until the apps are published) a launch list along the bottom. Store buttons elsewhere on the page land here through GET_APP_EVENT.
 */
export default function GetAppSection({ caption }: { caption: string }) {
  const t = useT();
  const [platform, setPlatform] = useState<Platform | null>(null);
  const slipInput = useRef<HTMLInputElement>(null);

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

  return (
    <section id="get-app" className="relative mx-auto max-w-6xl scroll-mt-24 px-4 pb-44 pt-24 sm:px-6 sm:pb-48 sm:pt-32">
      <SectionRider caption={caption} art={RIDER_ART} />

      <div className="relative rounded-[2rem] bg-[#FBE7D5] p-5 sm:p-12">
        <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[2rem]">
          <div className="absolute inset-0 opacity-40" style={{ backgroundImage: "url(/images/peach-route-grid.jpg)", backgroundSize: "cover", backgroundPosition: "center" }} />
          {/* plain peach behind the words, so the route lines never sit under the copy */}
          <div className="absolute inset-y-0 left-0 w-full lg:w-[70%]" style={{ background: "radial-gradient(ellipse at 30% 45%, #FBE7D5 40%, rgba(251,231,213,0) 75%)" }} />
          <div className="absolute -right-20 -top-24 h-72 w-72 rounded-full bg-brand-orange/25 blur-3xl" />
        </div>

        <div className="relative grid items-start gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          <Reveal>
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

          {/* The app itself, tilted, standing up out of the top of the box, with what it tells you floating beside it. */}
          <div className="relative mx-auto w-[220px] sm:w-[240px] lg:-mt-36">
            <Tilt max={10}>
              <div className="rotate-[6deg] rounded-[2.3rem] border-[8px] border-ink bg-ink shadow-[0_40px_60px_-24px_rgba(33,26,20,0.55)]">
                <div className="relative aspect-[1206/2622] overflow-hidden rounded-[1.8rem] bg-canvas">
                  <Image src={appScreen} alt="The Qyka app showing an order being shopped at Mile 12 Market" fill sizes="240px" className="object-cover object-top" />
                </div>
              </div>
            </Tilt>
            <Pill className="-left-6 top-[30%] sm:-left-32" delay={0.15}>
              <span className="text-base">📸</span>
              {t.app.pills.photo}
            </Pill>
            <Pill className="-right-4 bottom-[16%] sm:-right-16" delay={0.35}>
              <span className="text-base">🛵</span>
              {t.app.pills.rider}
            </Pill>
          </div>
        </div>

        {isLive("qyka") ? null : (
          <LaunchSlip ref={slipInput} bar app="qyka" title={t.app.slipTitle} platform={platform} onPlatform={setPlatform} className="relative mt-10" />
        )}
      </div>

    </section>
  );
}

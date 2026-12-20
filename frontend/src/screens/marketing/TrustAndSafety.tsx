"use client";

import { mailto } from "@/lib/contact";
import Link from "next/link";
import { motion, useReducedMotion } from "framer-motion";
import AnnouncementBar from "@/components/marketing/AnnouncementBar";
import HelpWidget from "@/components/marketing/HelpWidget";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import MarketingHeader from "@/components/marketing/MarketingHeader";
import { EASE, HeroIn, Reveal, Stagger, StaggerItem, ClipReveal } from "@/components/marketing/motion";
import SplitReveal from "@/components/marketing/SplitReveal";
import StickyCta from "@/components/marketing/StickyCta";
import Image, { type StaticImageData } from "next/image";
import trustVideoCheck from "@/assets/illustrations/trust-video-check.webp";
import payStall from "@/assets/illustrations/pay-stall.webp";
import bagCheckedIn from "@/assets/illustrations/bag-checked-in.webp";
import customerCheckingPhone from "@/assets/illustrations/customer-checking-phone.webp";
import deliveryCode from "@/assets/illustrations/delivery-code.webp";
import handshake from "@/assets/illustrations/handshake.webp";

const TRAIL = [
  {
    n: "01",
    title: "List",
    body: "Free-text order — what you actually want from the market, not SKUs.",
    accent: "text-brand-orange",
  },
  {
    n: "02",
    title: "Deposit",
    body: "Wallet or transfer locks the run before anyone shops.",
    accent: "text-brand-orange-dark",
  },
  {
    n: "03",
    title: "Transfers",
    body: "Agents pay stalls by bank transfer — every spend leaves a trail.",
    accent: "text-brand-green",
  },
  {
    n: "04",
    title: "Hub check-in",
    body: "Purchases are photographed, then checked against your list at a market hub.",
    accent: "text-brand-orange",
  },
  {
    n: "05",
    title: "Codes & confirm",
    body: "A rider collects with a code and gives you theirs at the door. The run ends when you confirm.",
    accent: "text-brand-orange-dark",
  },
];

const PILLARS: { title: string; body: string; img: StaticImageData }[] = [
  {
    title: "Transfer pay, not pocket cash",
    body: "Agents pay stalls by bank transfer. No unauthorized cash handling — every spend leaves a trail you can follow.",
    img: payStall,
  },
  {
    title: "Checked at a market hub",
    body: "Purchases are photographed, then checked against your list by a shopkeeper at a hub in the market before a rider ever touches them - so you can see what left the market before it reaches your door.",
    img: bagCheckedIn,
  },
  {
    title: "Deposit or balance first",
    body: "Orders move when payment is clear. Float recycles through the system instead of sitting in someone's pocket.",
    img: customerCheckingPhone,
  },
  {
    title: "Codes at both ends, and you confirm",
    body: "A rider can only collect an order with the right code, and gives it to you at your door with your own. The run isn't done until you confirm. Issues can be raised against the order trail — list, transfers, photos, and the hub's check-in.",
    img: deliveryCode,
  },
];

export default function TrustAndSafety() {
  const reduceMotion = useReducedMotion();

  return (
    <div className="force-light grain-overlay min-h-screen bg-canvas text-ink">
      <AnnouncementBar />
      <MarketingHeader />

      {/* HERO — canvas + ink type like home */}
      <section className="relative overflow-hidden bg-canvas">
        <div className="relative mx-auto grid max-w-6xl items-center gap-10 px-4 pb-14 pt-16 sm:px-6 lg:grid-cols-[1.1fr_0.9fr] lg:gap-12 lg:pb-20 lg:pt-20">
          <div>
            <HeroIn y={20} delay={0.05}>
              <p className="text-sm font-semibold uppercase tracking-wide text-brand-orange">
                Trust &amp; Safety
              </p>
            </HeroIn>
            <SplitReveal
              as="h1"
              mode="load"
              delay={0.12}
              className="mt-3 font-serif text-5xl italic leading-[1.05] tracking-tight sm:text-6xl lg:text-[3.75rem]"
            >
              Built for how money moves when there&apos;s{" "}
              <span className="text-brand-orange">no catalogue</span>.
            </SplitReveal>
            <HeroIn y={20} delay={0.2}>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-ink/60 sm:text-lg">
                Qyka&apos;s differentiator isn&apos;t speed slogans — it&apos;s accountability on
                free-text market runs: transfers, photos, and a clear path from list to door.
              </p>
            </HeroIn>
            <Stagger className="mt-8 flex flex-wrap gap-3" stagger={0.1} delay={0.28} immediate>
              <StaggerItem y={14} scale={0.96}>
                <Link
                  href="/#get-app"
                  className="inline-flex min-h-[48px] items-center rounded-full bg-brand-orange px-6 text-sm font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
                >
                  Get the app
                </Link>
              </StaggerItem>
              <StaggerItem y={14} scale={0.96}>
                <a
                  href={mailto("Trust & Safety")}
                  className="inline-flex min-h-[48px] items-center rounded-full border-2 border-ink px-6 text-sm font-bold text-ink transition hover:bg-ink hover:text-white"
                >
                  Contact support
                </a>
              </StaggerItem>
            </Stagger>
          </div>

          <HeroIn y={36} delay={0.15} className="relative mx-auto w-full max-w-md lg:max-w-none">
            <ClipReveal delay={0.3}>
              <Image
                src={trustVideoCheck}
                alt="A Qyka agent holding a tomato up to her phone's camera so the customer can see it"
                priority
                sizes="(min-width: 1024px) 40rem, 90vw"
                className="h-auto w-full"
              />
            </ClipReveal>
          </HeroIn>
        </div>
      </section>

      {/* TRAIL — white band. No dark surfaces anywhere in this palette. */}
      <div className="relative bg-surface">
        <section className="px-4 py-16 text-ink sm:px-6 sm:py-20">
          <div className="mx-auto max-w-6xl">
            <Reveal y={24} className="max-w-2xl">
              <p className="text-sm font-semibold uppercase tracking-wide text-brand-orange-dark">The trail</p>
              <SplitReveal as="h2" className="mt-2 font-serif text-4xl italic tracking-tight sm:text-5xl">
                Every run leaves a paper trail — without the paper.
              </SplitReveal>
              <p className="mt-3 text-ink/60">
                From the moment you send a list to the moment you confirm delivery, money and proof stay linked.
              </p>
            </Reveal>

            <Stagger className="mt-12 grid gap-8 sm:grid-cols-2 lg:grid-cols-5" stagger={0.08}>
              {TRAIL.map((step, i) => (
                <StaggerItem key={step.n} y={32} scale={0.96}>
                  <motion.span
                    className={"font-display text-4xl font-extrabold " + step.accent}
                    initial={reduceMotion ? false : { opacity: 0, y: 12 }}
                    whileInView={reduceMotion ? undefined : { opacity: 1, y: 0 }}
                    viewport={{ once: true }}
                    transition={{ duration: 0.55, delay: i * 0.06, ease: EASE }}
                  >
                    {step.n}
                  </motion.span>
                  <h3 className="mt-3 font-display text-lg font-bold">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink/55">{step.body}</p>
                </StaggerItem>
              ))}
            </Stagger>
          </div>
        </section>
      </div>


      {/* PILLARS */}
      <section className="px-4 py-16 sm:px-6 sm:py-24">
        <div className="mx-auto max-w-6xl space-y-16 sm:space-y-20">
          <Reveal y={24} className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-wide text-brand-green">Pillars</p>
            <SplitReveal as="h2" className="mt-2 font-serif text-4xl italic tracking-tight sm:text-5xl">
              How trust shows up on a real market run.
            </SplitReveal>
          </Reveal>

          {PILLARS.map((item, i) => {
            const flip = i % 2 === 1;
            return (
              <div key={item.title} className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
                <Reveal y={40} scale={0.96} className={flip ? "lg:order-2" : ""}>
                  <div className="transition hover:-translate-y-1">
                    <div className="relative overflow-hidden rounded-[1.75rem] bg-canvas-deep/70 p-6 ring-1 ring-line">
                      <Image src={item.img} alt="" sizes="(min-width: 1024px) 36rem, 90vw" className="aspect-[16/11] h-auto w-full object-contain" />
                      <span className="absolute bottom-4 left-5 font-display text-5xl font-extrabold text-ink/15">
                        0{i + 1}
                      </span>
                    </div>
                  </div>
                </Reveal>
                <Reveal y={28} delay={0.08} className={flip ? "lg:order-1" : ""}>
                  <p className="text-sm font-semibold uppercase tracking-wide text-brand-orange">
                    Pillar 0{i + 1}
                  </p>
                  <h3 className="mt-2 font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
                    {item.title}
                  </h3>
                  <p className="mt-4 max-w-md text-base leading-relaxed text-ink/65">{item.body}</p>
                </Reveal>
              </div>
            );
          })}
        </div>
      </section>

      {/* IF SOMETHING GOES WRONG — the question everyone actually has */}
      <section className="bg-canvas-deep/60 px-4 py-16 sm:px-6 sm:py-20">
        <div className="mx-auto max-w-5xl">
          <Reveal y={24} className="max-w-xl">
            <p className="text-sm font-semibold uppercase tracking-wide text-brand-orange">In case something&apos;s wrong</p>
            <h2 className="mt-2 font-display text-3xl font-extrabold tracking-tight sm:text-4xl">
              What happens when a run doesn&apos;t go to plan.
            </h2>
          </Reveal>

          <Stagger className="mt-10 grid gap-6 sm:grid-cols-2" stagger={0.08}>
            {[
              {
                icon: "📦",
                t: "Missing item",
                d: "If an item can't be found, your agent flags it before buying a substitute. You decide — not them. Unspent funds are returned to your wallet within 24 hours.",
                badge: "Resolved within the run",
                badgeColor: "bg-brand-green/10 text-brand-green",
              },
              {
                icon: "🕐",
                t: "Late delivery",
                d: "If a run runs long, you'll see live updates in the app. If it misses the promised window, contact support for a service fee refund — no questions asked.",
                badge: "Service fee refundable",
                badgeColor: "bg-brand-orange/10 text-brand-orange-dark",
              },
              {
                icon: "🥩",
                t: "Quality dispute",
                d: "Photo proof is captured at market and before packing. If what arrives doesn't match the photos, raise a dispute against the order trail — not a blank complaint.",
                badge: "Photo trail as evidence",
                badgeColor: "bg-gold/20 text-ink",
              },
              {
                icon: "🛡️",
                t: "Agent conduct",
                d: "Every agent is verified before activation. If you have a concern about conduct during a run, report directly to us — the agent's account is paused pending review.",
                badge: "Account paused immediately",
                badgeColor: "bg-brand-orange-dark/10 text-brand-orange-dark",
              },
            ].map((item) => (
              <StaggerItem key={item.t} y={28} scale={0.97}>
                <div className="flex h-full flex-col rounded-2xl bg-white p-6 shadow-[0_1px_2px_rgba(33,26,20,0.06)] ring-1 ring-ink/5">
                  <div className="mb-3 flex items-start justify-between gap-3">
                    <span className="text-2xl" role="img" aria-hidden>{item.icon}</span>
                    <span className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${item.badgeColor}`}>
                      {item.badge}
                    </span>
                  </div>
                  <h3 className="font-display text-base font-extrabold text-ink">{item.t}</h3>
                  <p className="mt-2 flex-grow text-sm leading-relaxed text-ink/60">{item.d}</p>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </section>

      {/* CTA — orange panel rhythm like home app CTA, simpler shape */}
      <section className="px-4 pb-4 sm:px-6">
        <Reveal
          y={32}
          className="mx-auto grid max-w-6xl items-center gap-10 overflow-hidden rounded-[2rem] bg-brand-orange px-6 py-10 text-[#1A1A1A] sm:px-10 lg:grid-cols-[1.1fr_0.9fr] lg:py-12"
        >
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-[#1A1A1A]/70">Support</p>
            <h2 className="mt-2 font-display text-2xl font-extrabold sm:text-3xl">
              Questions about a live order?
            </h2>
            <p className="mt-3 max-w-md text-[#1A1A1A]/80">
              Open Qyka to chat with your agent, review photos, and track packing through delivery.
              For partnership or pilot questions, email us directly.
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link
                href="/#get-app"
                className="inline-flex min-h-[48px] items-center rounded-full bg-white px-6 text-sm font-bold text-brand-orange transition hover:bg-white/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold"
              >
                Get the app
              </Link>
              <a
                href={mailto("Trust & Safety")}
                className="inline-flex min-h-[48px] items-center rounded-full border-2 border-[#1A1A1A]/30 px-6 text-sm font-bold text-[#1A1A1A] transition hover:bg-[#1A1A1A]/5"
              >
                Contact support
              </a>
            </div>
          </div>
          <Image
            src={handshake}
            alt=""
            sizes="(min-width: 1024px) 32rem, 90vw"
            className="mx-auto h-auto w-full max-w-md object-contain lg:max-w-none"
          />
        </Reveal>
      </section>

      <MarketingFooter />
      <HelpWidget />
      <StickyCta label="Open Qyka" href="/#get-app" />
    </div>
  );
}

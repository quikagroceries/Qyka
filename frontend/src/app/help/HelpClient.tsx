"use client";

import { CONTACT_EMAIL, mailto } from "@/lib/contact";
import { useState } from "react";
import Link from "next/link";
import Image, { type StaticImageData } from "next/image";
import { AGENT_FAQ /* RIDERS OFF: , RIDER_FAQ */ } from "@/content/earnFaq";
import routeArt from "@/assets/illustrations/delivery-map-route.webp";
import walletArt from "@/assets/illustrations/wallet.webp";
import agentArt from "@/assets/illustrations/landing/shopper-agent.webp";
// RIDERS OFF: import riderArt from "@/assets/illustrations/landing/dispatch-rider.webp";
import trustArt from "@/assets/illustrations/handshake.webp";
import chatArt from "@/assets/illustrations/landing/icon-chat.webp";
import listArt from "@/assets/illustrations/landing/step-write-list.webp";
import HelpAnswers, { type AnswerGroup } from "@/components/marketing/HelpAnswers";
import HelpContact from "@/components/marketing/HelpContact";
// RIDERS OFF: import { GREEN_MAP } from "@/components/marketing/craft";

// each topic's picture and tint at the head of its answers
const GROUP_LOOK: Record<string, { art: StaticImageData; tint: string }> = {
  Ordering: { art: listArt, tint: "#FBE7D5" },
  Payment: { art: walletArt, tint: "#F6EBD0" },
  Delivery: { art: routeArt, tint: "#FBE7D5" },
  Safety: { art: trustArt, tint: "#E4ECDC" },
  "For agents": { art: agentArt, tint: "#FBE7D5" },
  // RIDERS OFF: "For riders": { art: riderArt, tint: "#E4ECDC" },
};

// Every answer on the page: the shoppers' questions, then the agents' and riders' (shared with their own pages).
const GROUPS: { name: string; questions: { q: string; a: string }[] }[] = [
  ...LANDING.faq.groups.map((g) => ({ name: g.name, questions: [...g.questions] })),
  { name: "For agents", questions: AGENT_FAQ },
  // RIDERS OFF: { name: "For riders", questions: RIDER_FAQ },
];
const groupId = (name: string) => "topic-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

// The topics, each the FAQ groups it covers, a picture (stand-ins until the help illustrations come) and a tint.
type Topic = { title: string; body: string; groups: string[]; art: StaticImageData; tint: string; more?: { label: string; href: string } };
const TOPICS: Topic[] = [
  { title: "Orders & tracking", body: "Sending your list, what each step means, and where your order is.", groups: ["Ordering", "Delivery"], art: routeArt, tint: "#FBE7D5" },
  { title: "Payments & refunds", body: "Paying upfront, the final bill, fees and your change.", groups: ["Payment"], art: walletArt, tint: "#F6EBD0" },
  { title: "Become an agent", body: "What you need, how runs work and how you're paid.", groups: ["For agents"], art: agentArt, tint: "#FBE7D5", more: { label: "The agent page", href: "/for-agents" } },
  // RIDERS OFF: { title: "Become a rider", body: "Claiming deliveries, pickup codes and how riders are paid.", groups: ["For riders"], art: riderArt, tint: "#E4ECDC", more: { label: "The rider page", href: "/for-riders" } },
  { title: "Trust & safety", body: "How agents are vetted and every naira is accounted for.", groups: ["Safety"], art: trustArt, tint: "#E4ECDC", more: { label: "Trust & safety", href: "/trust-and-safety" } },
  { title: "Something else", body: "Can't find it here? Write to us and a real person will reply.", groups: [], art: chatArt, tint: "#F1ECE2" },
];
import { LANDING } from "@/content/landing";
import MarketingCard from "@/components/marketing/MarketingCard";
import { Section } from "@/components/marketing/Section";
import { GuideLibrary } from "@/components/marketing/HowToGuide";
import HelpHero, { questionId, type HelpQuestion } from "@/components/marketing/HelpHero";
import { scrollToSection } from "@/lib/scrollToSection";

export default function HelpClient() {
  const [searchQuery, setSearchQuery] = useState("");
  const questions: HelpQuestion[] = GROUPS.flatMap((g) => g.questions.map((q) => ({ id: questionId(`${g.name} ${q.q}`), q: q.q, a: q.a, group: g.name })));
  // a question picked from the search or the popular links: show everything again, open it, and glide to it
  const openQuestion = (id: string) => {
    setSearchQuery("");
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        document.getElementById(id)?.dispatchEvent(new Event("qyka-open"));
        scrollToSection(id);
      }),
    );
  };

  const filteredGroups = GROUPS.map(group => {
    const filteredQuestions = group.questions.filter(q => 
      q.q.toLowerCase().includes(searchQuery.toLowerCase()) || 
      q.a.toLowerCase().includes(searchQuery.toLowerCase())
    );
    return { ...group, questions: filteredQuestions };
  }).filter(group => group.questions.length > 0);

  return (
    <main className="flex-1">
      <HelpHero questions={questions} query={searchQuery} setQuery={setSearchQuery} onPick={openQuestion} />

      {/* Browse topics, as a bento of big tiles (the picture leading each one): tap one to glide to its answers below */}
      {!searchQuery && (
        <Section className="py-14 sm:py-20 bg-canvas-deep">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
            <p className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-brand-orange-dark">Browse topics</p>
            <h2 className="mt-2 font-display text-[clamp(2rem,4vw,3rem)] font-extrabold leading-tight tracking-tight">Pick what it&apos;s about.</h2>
            {(() => {
              const count = (groups: string[]) => GROUPS.filter((g) => groups.includes(g.name)).reduce((n, g) => n + g.questions.length, 0);
              const go = (group: string) => scrollToSection(groupId(group));
              const arrow = (
                <svg viewBox="0 0 24 24" className="h-4 w-4 transition-transform group-hover:translate-x-1" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              );
              // one of the small tiles: title, count, a line, and its picture big in the corner
              const Tile = ({ t, cls, style, dark = false }: { t: Topic; cls: string; style?: React.CSSProperties; dark?: boolean }) => (
                <button
                  type="button"
                  onClick={() => go(t.groups[0])}
                  style={style}
                  className={"group relative flex min-h-[15rem] flex-col overflow-hidden rounded-[2rem] p-6 text-left transition duration-300 hover:-translate-y-1 hover:shadow-[0_26px_44px_-26px_rgba(60,40,20,0.6)] " + cls}
                >
                  <span className="relative z-10 max-w-[62%]">
                    <span className="block font-display text-2xl font-extrabold leading-tight">{t.title}</span>
                    <span className={"mt-1 block text-xs font-bold " + (dark ? "text-[#FFF6EA]/60" : "text-ink/50")}>{count(t.groups)} answers</span>
                    <span className={"mt-2 block text-sm leading-relaxed " + (dark ? "text-[#FFF6EA]/75" : "text-ink/70")}>{t.body}</span>
                  </span>
                  <span className={"relative z-10 mt-auto inline-flex items-center gap-1.5 pt-4 font-display text-sm font-bold " + (dark ? "text-brand-orange" : "text-ink")}>See answers {arrow}</span>
                  <span className="absolute -bottom-2 -right-2 h-36 w-36 transition-transform duration-500 group-hover:scale-105 sm:h-40 sm:w-40">
                    <Image src={t.art} alt="" fill sizes="160px" className="object-contain" />
                  </span>
                </button>
              );
              const [orders, payments, agents, /* RIDERS OFF: riders, */ trust, other] = TOPICS;
              const top = GROUPS.find((g) => g.name === "Ordering")!.questions.slice(0, 3);
              return (
                <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:grid-rows-[15rem_15rem]">
                  {/* the big one: orders, with its top questions */}
                  <div className="relative flex flex-col overflow-hidden rounded-[2rem] bg-[#FBE7D5] p-7 sm:col-span-2 lg:row-span-2">
                    <div className="relative z-10 max-w-[60%]">
                      <p className="font-display text-3xl font-extrabold leading-tight text-ink sm:text-4xl">{orders.title}</p>
                      <p className="mt-1 text-xs font-bold text-ink/50">{count(orders.groups)} answers</p>
                      <p className="mt-3 leading-relaxed text-ink/70">{orders.body}</p>
                    </div>
                    <ul className="relative z-10 mt-6 max-w-[70%] space-y-2">
                      {top.map((q) => (
                        <li key={q.q}>
                          <button type="button" onClick={() => openQuestion(questionId(`Ordering ${q.q}`))} className="group flex w-full items-center justify-between gap-3 rounded-2xl bg-white/80 px-4 py-3 text-left text-[0.95rem] font-semibold text-ink shadow-sm transition hover:bg-white">
                            {q.q}
                            <span className="text-brand-orange-dark">{arrow}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <button type="button" onClick={() => go("Ordering")} className="group relative z-10 mt-auto inline-flex items-center gap-1.5 self-start pt-5 font-display font-bold text-brand-orange-dark">
                      All order answers {arrow}
                    </button>
                    <span className="pointer-events-none absolute -bottom-4 -right-6 h-64 w-64 sm:h-72 sm:w-72">
                      <Image src={orders.art} alt="" fill sizes="288px" className="object-contain" />
                    </span>
                  </div>
                  <Tile t={payments} cls="bg-[#F6E6BE] text-ink" />
                  <Tile t={agents} cls="bg-brand-orange text-[#1A1A1A]" />
                  {/* RIDERS OFF: sm:col-span-2 fills the rider tile's space; take it off when that tile is back */}
                  <Tile t={trust} cls="bg-[#DDE8D3] text-ink sm:col-span-2" />
                  {/* RIDERS OFF: <Tile t={riders} cls="text-[#FFF6EA]" style={GREEN_MAP} dark /> */}
                  {/* not here: a person */}
                  <div className="relative flex flex-col items-start gap-4 overflow-hidden rounded-[2rem] bg-ink p-6 text-[#FFF6EA] sm:col-span-2 sm:flex-row sm:items-center lg:col-span-4">
                    <span className="relative h-16 w-16 shrink-0">
                      <Image src={other.art} alt="" fill sizes="64px" className="object-contain" />
                    </span>
                    <span className="flex-1">
                      <span className="block font-display text-2xl font-extrabold">Not here? Talk to a real person.</span>
                      <span className="mt-1 block text-[#FFF6EA]/70">{other.body}</span>
                    </span>
                    <a href="#contact" className="inline-flex min-h-[48px] shrink-0 items-center gap-2 rounded-full bg-brand-orange px-6 font-display font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark">
                      Write to us
                    </a>
                  </div>
                </div>
              );
            })()}
          </div>
        </Section>
      )}

      {/* How to: short clips from the real app, in a little library (pick a guide, watch it, jump between its steps),
          on the delivery collage like the "how it works" on the agent and rider pages */}
      {!searchQuery && (
        <section id="guides" data-nav-tone="sand" className="relative scroll-mt-24 bg-[#EFECE4]" style={{ backgroundImage: "url(/images/pattern-delivery.jpg)", backgroundSize: "672px auto" }}>
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-[#F3EEE4]/80" />
          <div className="relative mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
            <p className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-brand-orange-dark">See how it works</p>
            <h2 className="mt-2 font-display text-[clamp(2rem,4vw,3rem)] font-extrabold leading-tight tracking-tight">Watch it done in the real app.</h2>
            <p className="mt-3 max-w-xl text-lg text-muted">Short, silent clips recorded from the Qyka app. Tap a step to jump to that part.</p>
            <div className="mt-10">
              <GuideLibrary />
            </div>
          </div>
        </section>
      )}

      {/* Every answer, by topic (narrowed by the search at the top) */}
      <Section id="answers" className="scroll-mt-24 bg-surface py-16 sm:py-24">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
          {!searchQuery ? (
            <div className="mb-10">
              <p className="font-display text-sm font-extrabold uppercase tracking-[0.18em] text-brand-orange-dark">Questions</p>
              <h2 className="mt-2 font-display text-[clamp(2rem,4vw,3rem)] font-extrabold leading-tight tracking-tight">Every answer, by topic.</h2>
            </div>
          ) : (
            <p className="mb-8 font-display text-xl font-bold text-ink">
              {filteredGroups.reduce((n, g) => n + g.questions.length, 0)} answers for &ldquo;{searchQuery}&rdquo;
            </p>
          )}
          <HelpAnswers
            query={searchQuery}
            groups={filteredGroups.map((g): AnswerGroup => ({
              name: g.name,
              ...(GROUP_LOOK[g.name] ?? { art: chatArt, tint: "#F1ECE2" }),
              questions: g.questions.map((q) => ({ id: questionId(`${g.name} ${q.q}`), q: q.q, a: q.a })),
            }))}
          />
        </div>
      </Section>

      {/* Still stuck: a real person */}
      <HelpContact />
    </main>
  );
}

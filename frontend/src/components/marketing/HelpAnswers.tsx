"use client";

import { useEffect, useState } from "react";
import Image, { type StaticImageData } from "next/image";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

import { mailto } from "@/lib/contact";
import { scrollToSection } from "@/lib/scrollToSection";

/*
 * Every answer on the help page, by topic. On a wide screen the topics stay in a list on the left (the one you're
 * reading lit up as you scroll, each with how many answers it has; tap to go there); on the right each topic starts
 * with its picture and name, then its questions as cards. Open one for the answer, and a "was this helpful?" under
 * it (a "no" offers a real person). Search from the top of the page narrows everything here.
 */

export type AnswerGroup = { name: string; art: StaticImageData; tint: string; questions: { id: string; q: string; a: string }[] };

function Answer({ id, q, a }: { id: string; q: string; a: string }) {
  const still = !!useReducedMotion();
  const [open, setOpen] = useState(false);
  const [vote, setVote] = useState<"yes" | "no" | null>(null);
  // the search and the topic cards open a question by its id: follow that
  useEffect(() => {
    const el = document.getElementById(id);
    if (!el) return;
    const onOpen = () => setOpen(true);
    el.addEventListener("qyka-open", onOpen);
    return () => el.removeEventListener("qyka-open", onOpen);
  }, [id]);
  return (
    <div
      id={id}
      className={
        "scroll-mt-28 rounded-2xl bg-white ring-1 transition-shadow duration-300 " +
        (open ? "shadow-[0_18px_36px_-26px_rgba(90,60,30,0.6)] ring-brand-orange/50" : "ring-line hover:ring-ink/20")
      }
    >
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left">
        <span className="font-display text-[1.05rem] font-bold text-ink">{q}</span>
        <span className={"grid h-8 w-8 shrink-0 place-items-center rounded-full transition duration-300 " + (open ? "rotate-45 bg-brand-orange text-[#1A1A1A]" : "bg-sunken text-ink")}>
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden><path d="M12 5v14M5 12h14" strokeLinecap="round" /></svg>
        </span>
      </button>
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            initial={still ? false : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={still ? undefined : { height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="mx-5 border-t border-dashed border-line pb-4 pt-3">
              <p className="leading-relaxed text-ink/80">{a}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                {vote === null ? (
                  <>
                    <span className="mr-1 font-semibold text-muted">Was this helpful?</span>
                    <button type="button" onClick={() => setVote("yes")} className="rounded-full bg-sunken px-3 py-1 font-bold text-ink transition hover:bg-[#E4ECDC]">Yes</button>
                    <button type="button" onClick={() => setVote("no")} className="rounded-full bg-sunken px-3 py-1 font-bold text-ink transition hover:bg-[#FBE7D5]">Not really</button>
                  </>
                ) : vote === "yes" ? (
                  <span className="font-semibold text-[#3F6B45]">Glad it helped.</span>
                ) : (
                  <span className="font-semibold text-muted">
                    Sorry about that.{" "}
                    <a href={mailto(`Help: ${q}`)} className="font-bold text-brand-orange-dark hover:underline">Ask a real person →</a>
                  </span>
                )}
              </div>
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export const topicAnchor = (name: string) => "topic-" + name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

export default function HelpAnswers({ groups, query }: { groups: AnswerGroup[]; query: string }) {
  const [current, setCurrent] = useState(groups[0]?.name ?? "");
  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setCurrent((e.target as HTMLElement).dataset.topic || "")),
      { rootMargin: "-30% 0px -60% 0px" },
    );
    document.querySelectorAll<HTMLElement>("[data-topic]").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [groups]);

  return (
    <div className="grid gap-10 lg:grid-cols-[15rem_1fr] lg:gap-14">
      {/* the topics, staying put while you read */}
      <nav aria-label="Topics" className="hidden lg:block">
        <div className="sticky top-28">
          <p className="mb-3 font-display text-xs font-extrabold uppercase tracking-[0.18em] text-faint">Topics</p>
          <ul className="space-y-1">
            {groups.map((g) => {
              const on = g.name === current;
              return (
                <li key={g.name}>
                  <button
                    type="button"
                    onClick={() => scrollToSection(topicAnchor(g.name))}
                    className={"flex w-full items-center justify-between rounded-xl px-3 py-2 text-left font-display text-sm font-bold transition " + (on ? "bg-ink text-[#FFF6EA]" : "text-ink/75 hover:bg-sunken hover:text-ink")}
                  >
                    {g.name}
                    <span className={"rounded-full px-2 py-0.5 text-xs tabular-nums " + (on ? "bg-brand-orange text-[#1A1A1A]" : "bg-sunken text-muted")}>{g.questions.length}</span>
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="mt-6 rounded-2xl border-2 border-dashed border-ink/15 p-4">
            <p className="font-display font-extrabold text-ink">Can&apos;t find it?</p>
            <p className="mt-1 text-sm text-muted">Write to us and a real person will reply.</p>
            <a href="#contact" className="mt-2 inline-block font-display text-sm font-bold text-brand-orange-dark hover:underline">Talk to us ↓</a>
          </div>
        </div>
      </nav>

      {/* the answers, by topic */}
      <div className="space-y-12">
        {query && groups.length === 0 ? (
          <div className="rounded-2xl border-2 border-dashed border-ink/20 p-8 text-center">
            <p className="font-display text-lg font-bold text-ink">No answers for &ldquo;{query}&rdquo; yet.</p>
            <p className="mt-1 text-muted">Try another word, or ask a real person.</p>
            <a href="#contact" className="mt-4 inline-flex min-h-[44px] items-center rounded-full bg-ink px-5 font-display text-sm font-bold text-white hover:bg-ink/85">Talk to us</a>
          </div>
        ) : null}
        {groups.map((g) => (
          <section key={g.name} id={topicAnchor(g.name)} data-topic={g.name} className="scroll-mt-28">
            <div className="mb-5 flex items-center gap-4">
              <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl" style={{ background: g.tint }}>
                <Image src={g.art} alt="" fill sizes="56px" className="object-contain p-1.5" />
              </span>
              <div>
                <h2 className="font-display text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{g.name}</h2>
                <p className="text-sm font-semibold text-faint">{g.questions.length} {g.questions.length === 1 ? "answer" : "answers"}</p>
              </div>
            </div>
            <div className="space-y-3">
              {g.questions.map((q) => (
                <Answer key={q.id} {...q} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import AnnouncementBar from "@/components/marketing/AnnouncementBar";
import HelpWidget from "@/components/marketing/HelpWidget";
import MarketingFooter from "@/components/marketing/MarketingFooter";
import MarketingHeader from "@/components/marketing/MarketingHeader";
import { CONTACT_EMAIL, mailto } from "@/lib/contact";
import handshake from "@/assets/illustrations/handshake.webp";
import reader from "@/assets/illustrations/customer-checking-phone.webp";

/*
 * The three legal pages (Terms, Privacy, NDPR) share this one layout, so they read as a set:
 *   - a canvas hero: the page tag, the title, a plain-language lede, when it last changed, and tabs between the three;
 *   - a white body: "On this page" on the left (sticky on wide screens), numbered sections on the right, each opening
 *     with an "In short" line in everyday words before the full text - for people who won't read legal prose;
 *   - a canvas "questions?" band, then the footer.
 * The words live in src/content/legal/*; this file is only the frame.
 */

export type LegalSection = {
  id: string;
  title: string;
  /** One or two sentences in everyday words, shown first. */
  short: string;
  body: ReactNode;
};

export type LegalDoc = {
  slug: "terms" | "privacy" | "ndpr";
  tab: string;
  tag: string;
  title: string;
  /** The part of the title shown in orange. */
  accent: string;
  lede: string;
  updated: string;
  sections: LegalSection[];
};

const TABS: { slug: LegalDoc["slug"]; label: string }[] = [
  { slug: "terms", label: "Terms of use" },
  { slug: "privacy", label: "Privacy policy" },
  { slug: "ndpr", label: "Data protection (NDPR)" },
];

export default function LegalPage({ doc }: { doc: LegalDoc }) {
  return (
    <div className="force-light grain-overlay min-h-screen bg-canvas text-ink selection:bg-brand-orange/20">
      <AnnouncementBar />
      <MarketingHeader />

      {/* HERO - canvas */}
      <section className="relative overflow-hidden bg-canvas">
        <div className="mx-auto grid max-w-6xl items-end gap-8 px-4 pb-12 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1fr_auto] lg:gap-16 lg:pb-16">
          <div>
            <span className="inline-flex items-center gap-2.5 rounded-full bg-brand-orange p-1 pr-4 text-[#1A1A1A] shadow-[0_10px_24px_-14px_rgba(60,40,20,0.55)]">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-white">
                <Image src={handshake} alt="" sizes="24px" className="h-auto w-5" />
              </span>
              <span className="font-display text-xs font-extrabold uppercase tracking-[0.16em]">Legal</span>
              <span aria-hidden className="h-3.5 w-px bg-[#1A1A1A]/25" />
              <span className="font-display text-sm font-bold">{doc.tag}</span>
            </span>
            <h1 className="mt-5 font-display text-[clamp(2.4rem,5.6vw,4.4rem)] font-extrabold leading-[1] tracking-[-0.035em]">
              {doc.title} <span className="text-brand-orange-dark">{doc.accent}</span>
            </h1>
            <p className="mt-5 max-w-2xl text-lg leading-relaxed text-ink/65">{doc.lede}</p>
            <p className="mt-4 text-sm font-semibold text-muted">Last updated {doc.updated}</p>

            <nav aria-label="Legal pages" className="mt-8 flex flex-wrap gap-2">
              {TABS.map((t) => {
                const here = t.slug === doc.slug;
                return (
                  <Link
                    key={t.slug}
                    href={`/legal/${t.slug}`}
                    aria-current={here ? "page" : undefined}
                    className={
                      "inline-flex min-h-[44px] items-center rounded-full px-5 font-display text-sm font-bold transition " +
                      (here
                        ? "bg-ink text-white"
                        : "bg-white text-ink ring-1 ring-line hover:ring-ink/30")
                    }
                  >
                    {t.label}
                  </Link>
                );
              })}
            </nav>
          </div>
          <Image
            src={reader}
            alt=""
            priority
            sizes="(min-width: 1024px) 260px, 180px"
            className="mx-auto hidden h-auto w-[180px] select-none sm:block lg:w-[240px]"
          />
        </div>
      </section>

      {/* BODY - white */}
      <section className="bg-surface">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-[250px_1fr] lg:gap-16">
          <aside className="lg:sticky lg:top-24 lg:self-start">
            <p className="font-display text-xs font-extrabold uppercase tracking-[0.18em] text-faint">On this page</p>
            <ol className="mt-4 space-y-1 border-l border-line">
              {doc.sections.map((s, i) => (
                <li key={s.id}>
                  <a
                    href={`#${s.id}`}
                    className="-ml-px flex gap-3 border-l-2 border-transparent py-1.5 pl-4 text-sm text-ink/65 transition hover:border-brand-orange hover:text-ink"
                  >
                    <span className="w-5 shrink-0 font-display font-bold text-faint">{i + 1}</span>
                    {s.title}
                  </a>
                </li>
              ))}
            </ol>
          </aside>

          <article className="min-w-0 max-w-3xl">
            {doc.sections.map((s, i) => (
              <section key={s.id} id={s.id} className="scroll-mt-28 border-t border-dashed border-line-strong pb-10 pt-10 first:border-t-0 first:pt-0">
                <h2 className="flex items-baseline gap-4 font-display text-2xl font-extrabold tracking-tight sm:text-[1.7rem]">
                  <span className="font-display text-base font-extrabold text-brand-orange-dark">{String(i + 1).padStart(2, "0")}</span>
                  {s.title}
                </h2>
                <p className="mt-4 rounded-2xl bg-canvas px-5 py-4 text-[0.95rem] leading-relaxed text-ink/80">
                  <span className="mr-2 font-display text-xs font-extrabold uppercase tracking-[0.14em] text-brand-orange-dark">In short</span>
                  {s.short}
                </p>
                <div className="legal-prose mt-5 space-y-4 text-[1.02rem] leading-[1.75] text-ink/75 [&_a]:font-semibold [&_a]:text-brand-orange-dark [&_a]:underline-offset-2 hover:[&_a]:underline [&_h3]:mt-6 [&_h3]:font-display [&_h3]:text-lg [&_h3]:font-bold [&_h3]:text-ink [&_li]:pl-1 [&_strong]:font-semibold [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-6 marker:[&_ul]:text-brand-orange">
                  {s.body}
                </div>
              </section>
            ))}
          </article>
        </div>
      </section>

      {/* QUESTIONS - canvas */}
      <section className="bg-canvas">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-14 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">Questions about this page?</h2>
            <p className="mt-2 max-w-xl text-ink/65">
              Write to us at <a className="font-semibold text-brand-orange-dark hover:underline" href={mailto(doc.tab)}>{CONTACT_EMAIL}</a>. A
              real person reads every message.
            </p>
          </div>
          <a
            href={mailto(doc.tab)}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-full bg-brand-orange px-6 font-display font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark"
          >
            Email us
          </a>
        </div>
      </section>

      <MarketingFooter />
      <HelpWidget />
    </div>
  );
}

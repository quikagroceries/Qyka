"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image, { type StaticImageData } from "next/image";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";

import Brand from "@/components/ui/Brand";
import LanguageSwitcher from "@/components/marketing/LanguageSwitcher";
import { useLocale, useT } from "@/lib/locale";
import { isLive } from "@/lib/appLinks";
import { scrollToSection } from "@/lib/scrollToSection";
import { GREEN_MAP } from "@/components/marketing/craft";

import shopperAgent from "@/assets/illustrations/landing/shopper-agent.webp";
// RIDERS OFF: import dispatchRider from "@/assets/illustrations/landing/dispatch-rider.webp";

/*
 * The site header, kept to what someone deciding about Qyka needs: how it works, whether their market is on it, how
 * to earn with it, and where to get help, then the page's one action (the waitlist before launch, getting the app after). The two ways
 * to earn sit together under "Earn with Qyka", each with its picture and one line on what the job is. The page
 * you're on is marked. On phones and tablets it all folds into a menu under a button. Company links live in the footer.
 */

type EarnItem = { href: string; art: StaticImageData; title: string; sub: string };

/*
 * The bar takes the colour of the section under it. Sections say what they are with data-nav-tone (the market sky,
 * a cream band, the green markets, night...); anything untagged counts as light.
 */
type Tone = "light" | "cream" | "sand" | "green" | "night";
const TONES: Record<Tone, { bar: string; dark: boolean }> = {
  light: { bar: "border-line bg-white", dark: false },
  cream: { bar: "border-[#EBD7C3] bg-[#FFF8EE]", dark: false },
  sand: { bar: "border-[#DDD6C6] bg-[#F7F4ED]", dark: false },
  // over the green sections the bar is the same green-with-street-map they are (GREEN_MAP, set as a style below)
  green: { bar: "border-white/15", dark: true },
  night: { bar: "border-white/10 bg-[#202849]", dark: true },
};

/** Which tone of section is under the header right now (checked as you scroll, and now and then for the sky). */
function useNavTone(): Tone {
  const [tone, setTone] = useState<Tone>("light");
  useEffect(() => {
    let frame = 0;
    const probe = 36; // the middle of the bar
    const check = () => {
      frame = 0;
      let found: Tone = "light";
      document.querySelectorAll<HTMLElement>("[data-nav-tone]").forEach((el) => {
        const r = el.getBoundingClientRect();
        if (r.top <= probe && r.bottom > probe) found = (el.dataset.navTone as Tone) || found;
      });
      setTone((t) => (t === found ? t : found));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(check);
    };
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("qyka-navtone", onScroll);
    const id = setInterval(check, 1000);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("qyka-navtone", onScroll);
      clearInterval(id);
      if (frame) cancelAnimationFrame(frame);
    };
  }, []);
  return tone;
}

/** "Earn with Qyka": a button that opens the two jobs (hover or click on a computer; Escape or a click away closes). */
function EarnMenu({ items, label, active, dark }: { items: EarnItem[]; label: string; active: boolean; dark: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const leave = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  const hold = () => {
    if (leave.current) clearTimeout(leave.current);
    setOpen(true);
  };
  const letGo = () => {
    leave.current = setTimeout(() => setOpen(false), 180);
  };
  return (
    <div ref={box} className="relative" onMouseEnter={hold} onMouseLeave={letGo}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="true"
        className={
          "inline-flex items-center gap-1 whitespace-nowrap rounded-full px-3 py-2 text-[0.95rem] font-medium transition-colors duration-300 " +
          (active ? (dark ? "text-brand-orange" : "text-brand-orange-dark") : dark ? "text-[#FFF6EA]/75 hover:text-[#FFF6EA]" : "text-ink/70 hover:text-ink")
        }
      >
        {label}
        <svg viewBox="0 0 24 24" className={"h-4 w-4 transition-transform " + (open ? "rotate-180" : "")} fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden>
          <path d="M6 9l6 6 6-6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      <AnimatePresence>
        {open ? (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.16 }}
            className="absolute left-1/2 top-full w-[22rem] -translate-x-1/2 pt-3"
          >
            <ul className="rounded-2xl border border-line bg-surface p-2 shadow-[0_24px_40px_-24px_rgba(90,60,30,0.55)]">
              {items.map((it) => (
                <li key={it.href}>
                  <Link href={it.href} onClick={() => setOpen(false)} className="group flex items-center gap-3 rounded-xl p-2.5 transition hover:bg-[#FBE7D5]">
                    <span className="relative h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-sunken">
                      <Image src={it.art} alt="" fill sizes="56px" className="object-contain p-1" />
                    </span>
                    <span className="min-w-0">
                      <span className="block font-display text-[0.98rem] font-bold text-ink group-hover:text-brand-orange-dark">{it.title}</span>
                      <span className="block text-sm leading-snug text-muted">{it.sub}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export default function MarketingHeader({ overlay = false }: { overlay?: boolean }) {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const t = useT();
  const [locale] = useLocale();
  // The Pidgin links are longer, so the bar is wider for them.
  const width = locale === "pcm" ? { snug: "max-w-[63rem]", wide: "max-w-[66rem]" } : { snug: "max-w-[54rem]", wide: "max-w-[60rem]" };
  const live = isLive("qyka");
  const path = usePathname();
  const sectionTone = useNavTone();
  // with the phone menu open the card is a light panel, whatever is underneath
  const tone = TONES[open ? "light" : sectionTone];
  // At the top of the page there's no bar at all, just the logo, links and button on the page itself. The bar (in the
  // section's colour) comes in once you scroll, while the pointer is over it, or with the phone menu open.
  const [hovered, setHovered] = useState(false);
  const barOn = scrolled || open || hovered;
  const dark = tone.dark;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const earn: EarnItem[] = [
    { href: "/for-agents", art: shopperAgent, title: t.earn.agent.cta, sub: t.earn.agent.body },
    // RIDERS OFF: { href: "/for-riders", art: dispatchRider, title: t.earn.rider.cta, sub: t.earn.rider.body },
  ];
  const earning = earn.some((e) => path === e.href);
  const links = [
    { label: t.nav.how, href: "/#how-it-works" },
    // the markets section on the home page ("is my market on Qyka?"), not a page of its own
    { label: t.nav.markets, href: "/#markets" },
  ];
  const help = { label: t.nav.help, href: "/help" };

  // A section link ("/#markets") while already on the home page glides there instead of jumping. From another page
  // it goes to the home page as normal, and the home page glides down once it has loaded (see MarketingPage).
  const glide = (e: React.MouseEvent, href: string) => {
    setOpen(false);
    if (!href.startsWith("/#") || path !== "/") return;
    if (scrollToSection(href.slice(2))) {
      e.preventDefault();
      window.history.pushState(null, "", href);
    }
  };

  const linkClass = (href: string) =>
    "whitespace-nowrap rounded-full px-3 py-2 text-[0.95rem] font-medium transition-colors duration-300 " +
    (path === href ? (dark ? "text-brand-orange" : "text-brand-orange-dark") : dark ? "text-[#FFF6EA]/75 hover:text-[#FFF6EA]" : "text-ink/70 hover:text-ink");

  const row = "flex min-h-[52px] items-center justify-between font-display text-lg font-bold";
  const chevron = (
    <svg viewBox="0 0 24 24" className="h-5 w-5 text-faint" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden>
      <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );

  // A floating bar: a rounded card set in from the edges. At the top of the page it's invisible and comfortably wide;
  // once you scroll it appears, drawn in snug round its contents. Its colour follows the section underneath (useNavTone). The header's
  // total height stays 64px / 72px, which the hero tucks under.
  return (
    <header className="sticky top-0 z-50 px-2 pt-2 sm:px-4 sm:pt-3">
      <div
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        style={barOn && !open && sectionTone === "green" ? GREEN_MAP : undefined}
        className={
          "mx-auto rounded-[1.4rem] border transition-[max-width,background-color,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] " +
          (barOn ? tone.bar + " shadow-[0_14px_34px_-18px_rgba(40,25,10,0.45)] " : "border-transparent bg-transparent shadow-none ") +
          (scrolled && !open ? width.snug : width.wide)
        }
      >
        <div className="flex h-14 items-center justify-between gap-3 pl-3 pr-2 sm:h-[60px] sm:pl-4">
          <Brand dark={dark} />
          <nav className="hidden flex-1 items-center justify-center lg:flex" aria-label="Main">
            {links.map((l) => (
              <Link key={l.href} href={l.href} onClick={(e) => glide(e, l.href)} className={linkClass(l.href)} aria-current={path === l.href ? "page" : undefined}>
                {l.label}
              </Link>
            ))}
            <EarnMenu items={earn} label={t.nav.earn} active={earning} dark={dark} />
            <Link href={help.href} className={linkClass(help.href)} aria-current={path === help.href ? "page" : undefined}>
              {help.label}
            </Link>
          </nav>
          <div className="flex items-center gap-1.5 sm:gap-2">
            <LanguageSwitcher dark={dark} className="hidden lg:inline-flex" />
            <Link
              href={live ? "/#get-app" : "/#waitlist-form"}
              className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-full bg-brand-orange px-5 font-display text-[0.95rem] font-bold text-[#1A1A1A] transition hover:bg-brand-orange-dark active:scale-[0.98]"
            >
              {live ? t.nav.getApp : t.waitlist.heroButton}
            </Link>
            {/* phones: the links live behind this button */}
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-controls="site-menu"
              aria-label={open ? t.nav.close : t.nav.menu}
              className={"grid h-11 w-11 place-items-center rounded-full transition lg:hidden " + (dark ? "text-[#FFF6EA] hover:bg-white/10" : "text-ink hover:bg-[#FBE7D5]")}
            >
              <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden>
                {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
              </svg>
            </button>
          </div>
        </div>
        {open ? (
          <div id="site-menu" className="max-h-[calc(100svh-6rem)] overflow-y-auto border-t border-line px-4 pb-5 pt-2 lg:hidden">
            <ul className="divide-y divide-line">
              {links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} onClick={(e) => glide(e, l.href)} className={row + (path === l.href ? " text-brand-orange-dark" : " text-ink")}>
                    {l.label}
                    {chevron}
                  </Link>
                </li>
              ))}
              <li className="py-3">
                <p className="font-display text-xs font-extrabold uppercase tracking-[0.18em] text-faint">{t.nav.earn}</p>
                <ul className="mt-2 space-y-1">
                  {earn.map((it) => (
                    <li key={it.href}>
                      <Link href={it.href} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl py-1.5 transition active:bg-[#FBE7D5]">
                        <span className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-sunken">
                          <Image src={it.art} alt="" fill sizes="48px" className="object-contain p-1" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className={"block font-display font-bold " + (path === it.href ? "text-brand-orange-dark" : "text-ink")}>{it.title}</span>
                          <span className="block text-sm leading-snug text-muted">{it.sub}</span>
                        </span>
                        {chevron}
                      </Link>
                    </li>
                  ))}
                </ul>
              </li>
              <li>
                <Link href={help.href} onClick={() => setOpen(false)} className={row + (path === help.href ? " text-brand-orange-dark" : " text-ink")}>
                  {help.label}
                  {chevron}
                </Link>
              </li>
            </ul>
            <LanguageSwitcher className="mt-4 inline-flex" />
          </div>
        ) : null}
      </div>
    </header>
  );
}

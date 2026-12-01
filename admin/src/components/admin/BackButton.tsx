"use client";

import { useRouter } from "next/navigation";

import { canGoBackInAdmin } from "@/lib/navHistory";

/**
 * Back to where you came from: the list you clicked in from, with its filters, search and scroll intact. Opened straight
 * from a link with nothing behind it, it goes to `href` (the page's parent list) instead.
 */
export default function BackButton({ href, label }: { href: string; label: string }) {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={() => (canGoBackInAdmin() ? router.back() : router.push(href))}
      className="mb-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-line bg-surface py-1.5 pl-2.5 pr-3.5 text-sm font-semibold text-ink shadow-sm transition hover:bg-sunken focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-orange-dark"
    >
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M15 18l-6-6 6-6" />
      </svg>
      Back to {label}
    </button>
  );
}

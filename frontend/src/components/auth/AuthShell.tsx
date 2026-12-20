"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Card from "@/components/ui/Card";
import signinScene from "@/assets/illustrations/signin-scene.webp";
import tomatoes from "@/assets/illustrations/tomatoes.webp";
import iconChat from "@/assets/illustrations/landing/icon-chat.webp";
import produceCrate from "@/assets/illustrations/produce-crate.webp";

/**
 * One market scene behind the form, bottom right: Ada at Mama Nkechi's stall. It used to be a collage of a dozen small
 * pieces in mixed styles; a single picture in the house style reads calmer and more grown-up. Hidden below `lg`, where
 * there isn't room beside the card.
 */
function Flourishes() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 hidden overflow-hidden lg:block">
      <Image src={signinScene} alt="" priority className="absolute bottom-6 right-[3%] w-[min(34vw,460px)]" />
    </div>
  );
}

// The split layout's right-hand panel: the same headline Home's hero opens with, plus three points, each with a small
// picture of the thing its line describes (no text badges), and the sign-in scene at the foot.
const PANEL_POINTS = [
  {
    art: tomatoes,
    title: "Careful selection",
    body: "Agents check for freshness and quality just like you would, picking the best produce.",
  },
  {
    art: iconChat,
    title: "Real-time chat",
    body: "If an item is out of stock, they message you directly to find a replacement.",
  },
  {
    art: produceCrate,
    title: "Safe packaging",
    body: "Items are packed carefully so nothing gets crushed or spoiled on the way to your door.",
  },
];

function SplitPanel() {
  return (
    <div className="relative hidden w-1/2 flex-col overflow-hidden bg-[#FBE7D5] p-10 lg:flex xl:p-14">
      <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-brand-orange/20 blur-3xl" aria-hidden />

      <h2 className="relative font-display text-3xl font-extrabold leading-[1.1] tracking-tight text-ink xl:text-4xl">
        The market, <span className="text-brand-orange-dark">shopped for you.</span>
      </h2>
      <p className="relative mt-4 max-w-md text-lg leading-relaxed text-ink/70">
        Send your list in plain words. A real person shops it fresh, bargains stall prices, and sends live photos in chat.
      </p>

      <div className="relative mt-8 space-y-5">
        {PANEL_POINTS.map((p) => (
          <div key={p.title} className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-surface ring-1 ring-black/5">
              <Image src={p.art} alt="" aria-hidden className="h-8 w-8 object-contain" />
            </span>
            <div>
              <p className="font-display text-base font-bold text-ink">{p.title}</p>
              <p className="mt-0.5 text-sm text-ink/60">{p.body}</p>
            </div>
          </div>
        ))}
      </div>

      <Image
        src={signinScene}
        alt=""
        aria-hidden
        className="pointer-events-none relative mt-auto w-full max-w-[24rem] self-center object-contain"
      />
    </div>
  );
}

/**
 * Single-column chrome for every sidebar-less page — login, profile setup,
 * agent registration, guarantor verification. Just the focused form,
 * centered on the canvas, with one market scene behind it — no editorial side panel.
 *
 * `split` opts a single screen (currently just /login) into a two-pane card
 * instead - the form on one side, an illustrated testimonial panel on the
 * other. Every other caller is unaffected.
 */
function AuthShell({
  children,
  size = "md",
  split = false,
}: {
  children: ReactNode;
  /** card max-width — "md" for the OTP/setup flows, "lg" for the multi-step wizard. */
  size?: "sm" | "md" | "lg";
  split?: boolean;
}) {
  const maxW = size === "lg" ? "max-w-2xl" : size === "sm" ? "max-w-sm" : "max-w-md";

  if (split) {
    return (
      <div className="force-light flex min-h-screen w-full overflow-hidden bg-surface">
        <div className="relative flex w-full flex-col justify-center overflow-hidden px-6 py-12 sm:px-12 lg:w-1/2 lg:px-16 xl:px-24">
          <div className="relative mx-auto w-full max-w-md">{children}</div>
        </div>
        <SplitPanel />
      </div>
    );
  }

  return (
    <div className="force-light grain-overlay relative flex min-h-screen flex-col overflow-hidden bg-canvas">
      <Flourishes />
      <div className="relative z-[1] flex min-w-0 flex-1 flex-col items-center justify-center px-4 py-12">
        <div className={"w-full " + maxW}>
          <Card className="rounded-2xl p-7 shadow-lg sm:p-8">{children}</Card>
        </div>
      </div>
    </div>
  );
}

export default AuthShell;

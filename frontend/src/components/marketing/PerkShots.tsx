import Image from "next/image";

/*
 * The perks on the agent and rider pages, each shown with a real screenshot from the app it happens in, cropped to
 * the part that matters (public/screens):
 *   hours   - agent: Qyka's "Taking new orders" switch. rider: Qyka Rider's jobs waiting to be claimed.
 *   paid    - what the agent or rider has earned, today and this week.
 *   float   - an agent paying a confirmed stall account, with the photo of the goods required.
 *   checked - Qyka Hub checking a dropped-off bag against its list.
 * Taken from the apps with local demo accounts; the names, orders and amounts are examples.
 */

export type PerkDemo = "hours" | "paid" | "float" | "checked";
export type Role = "agent" | "rider";

type Shot = { src: string; width: number; height: number; alt: string };

const SHOTS: Record<Role, Partial<Record<PerkDemo, Shot>>> = {
  agent: {
    hours: {
      src: "/screens/agent-available.webp",
      width: 900,
      height: 951,
      alt: "The Qyka app's agent home: \"Taking new orders\" switched on, with an order at Wuse Market ready to shop.",
    },
    paid: {
      src: "/screens/agent-earnings.webp",
      width: 900,
      height: 821,
      alt: "The Qyka app's agent earnings: ₦6,000 earned so far and ready to withdraw, ₦6,000 this week, 6 orders.",
    },
    float: {
      src: "/screens/agent-pay.webp",
      width: 900,
      height: 1045,
      alt: "The Qyka app paying a stall: Capital Greens picked, paid to the stall's confirmed account, ₦8,500 for a basket of tomatoes, and a photo of the goods required.",
    },
  },
  rider: {
    hours: {
      src: "/screens/rider-jobs.webp",
      width: 900,
      height: 1004,
      alt: "Qyka Rider's home: two jobs waiting at Wuse Market Hub, each showing what you earn, with a Claim button.",
    },
    paid: {
      src: "/screens/rider-earnings.webp",
      width: 900,
      height: 821,
      alt: "Qyka Rider's earnings: ₦7,000 earned so far and ready to withdraw, ₦7,000 this week, 7 deliveries.",
    },
    checked: {
      src: "/screens/hub-checkin.webp",
      width: 900,
      height: 1306,
      alt: "Qyka Hub checking in an order: each item in the bag switched on against the customer's list.",
    },
  },
};

/** The screenshot for one perk, in a rounded frame. Tall screens are cut off at the bottom with a soft fade. */
export function PerkShot({ demo, role, dark = false }: { demo: PerkDemo; role: Role; dark?: boolean }) {
  const shot = SHOTS[role][demo];
  if (!shot) return null;
  const tall = shot.height / shot.width > 1.2;
  return (
    <div
      className={
        "relative overflow-hidden rounded-[1.25rem] bg-canvas " +
        (dark ? "shadow-[0_24px_48px_-24px_rgba(0,0,0,0.6)] ring-1 ring-white/15" : "shadow-[0_10px_24px_-18px_rgba(90,60,30,0.5)] ring-1 ring-line") +
        (tall ? " max-h-[26rem]" : "")
      }
    >
      <Image src={shot.src} width={shot.width} height={shot.height} alt={shot.alt} sizes="(min-width: 1024px) 32rem, 90vw" className="block h-auto w-full" />
      {tall ? <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-canvas to-transparent" /> : null}
    </div>
  );
}

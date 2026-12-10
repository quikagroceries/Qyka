import Link from "next/link";
import Image from "next/image";

import { useT } from "@/lib/locale";
import { Reveal } from "@/components/marketing/motion";
import { Float } from "@/components/marketing/anim";
import { SectionRider, type RiderArt } from "@/components/marketing/SectionRider";

import riderScooterBasket from "@/assets/illustrations/rider-scooter-basket-1.webp";
import earnAgentPose from "@/assets/illustrations/char-agent-phone-black.webp";
import earnRiderPose from "@/assets/illustrations/char-rider-scooter.webp";

const RIDER_ART: RiderArt = { src: riderScooterBasket, size: "w-20 sm:w-28 lg:w-32", bump: true };

/** A shopping bag with a price tag, drawn: the agent's mark. */
const BagIcon = () => (
  <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M6 11h20l-1.6 15.2a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8L6 11Z" />
    <path d="M11.5 11V8.5a4.5 4.5 0 0 1 9 0V11" />
    <path d="M13 18.5l2.4 2.4 4.6-5" />
  </svg>
);

/** A motorbike, drawn: the rider's mark. */
const BikeIcon = () => (
  <svg viewBox="0 0 32 32" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="7.5" cy="22" r="4" />
    <circle cx="24.5" cy="22" r="4" />
    <path d="M7.5 22h7l4-7h4l2 7" />
    <path d="M18.5 15l-2-5h-3M11 15h7" />
    <path d="M22.5 15l1-4h3" />
  </svg>
);

/** The small printed label at the top of each card: its number and the role, with the role's drawn mark. */
function Tag({ n, label, icon, dark }: { n: string; label: string; icon: React.ReactNode; dark?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className={"font-display text-xs font-extrabold tracking-[0.18em] " + (dark ? "text-[#1A1A1A]/70" : "text-brand-orange-dark")}>
        {n} · {label.toUpperCase()}
      </span>
      <span className={"grid h-12 w-12 place-items-center rounded-2xl transition duration-300 group-hover:-rotate-6 " + (dark ? "bg-[#1A1A1A] text-brand-orange" : "bg-[#FBE7D5] text-brand-orange-dark")}>
        {icon}
      </span>
    </div>
  );
}

export default function EarnSection({ caption }: { caption: string }) {
  const t = useT();
  return (
    <section className="relative mx-auto max-w-6xl px-4 pb-16 sm:px-6 sm:pb-24">
      <SectionRider caption={caption} art={RIDER_ART} dir="rtl" />
      <div className="grid gap-5 md:grid-cols-2">
        <Reveal x={-36} y={0} className="h-full">
          <div className="group relative flex h-full flex-col rounded-[2rem] border-2 border-transparent bg-brand-orange p-7 transition duration-300 ease-out hover:-translate-y-2 hover:border-[#1A1A1A] hover:shadow-[0_30px_50px_-24px_rgba(217,112,47,0.6)] sm:p-9">
            <Tag n="01" label={t.earn.agent.tag} icon={<BagIcon />} dark />
            <h2 className="mt-6 font-display text-3xl font-extrabold leading-tight text-[#1A1A1A] sm:text-4xl">{t.earn.agent.title}</h2>
            <p className="mt-2 max-w-sm text-[#1A1A1A]/80">{t.earn.agent.body}</p>
            <Link
              href="/for-agents"
              className="mt-6 inline-flex min-h-[48px] w-fit items-center rounded-full bg-surface px-6 font-display font-bold text-ink shadow-sm transition hover:bg-canvas active:scale-[0.97]"
            >
              {t.earn.agent.cta}
            </Link>
            <div className="mt-6 rounded-3xl bg-surface p-3">
              <Float amp={4} dur={3.8}><Image src={earnAgentPose} alt="" aria-hidden className="mx-auto h-44 object-contain" /></Float>
            </div>
          </div>
        </Reveal>
        <Reveal x={36} y={0} className="h-full">
          <div className="group relative flex h-full flex-col rounded-[2rem] border-2 border-line bg-surface p-7 shadow-sm transition duration-300 ease-out hover:-translate-y-2 hover:border-brand-orange hover:shadow-[0_30px_50px_-24px_rgba(44,76,50,0.45)] sm:p-9">
            <Tag n="02" label={t.earn.rider.tag} icon={<BikeIcon />} />
            <h2 className="mt-6 font-display text-3xl font-extrabold leading-tight text-ink sm:text-4xl">{t.earn.rider.title}</h2>
            <p className="mt-2 max-w-sm text-muted">{t.earn.rider.body}</p>
            <Link
              href="/for-riders"
              className="mt-6 inline-flex min-h-[48px] w-fit items-center rounded-full bg-brand-orange px-6 font-display font-bold text-[#1A1A1A] shadow-sm transition hover:bg-brand-orange-dark active:scale-[0.97]"
            >
              {t.earn.rider.cta}
            </Link>
            <Float amp={4} dur={3.2}><Image src={earnRiderPose} alt="" aria-hidden className="mx-auto mt-6 h-52 object-contain" /></Float>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

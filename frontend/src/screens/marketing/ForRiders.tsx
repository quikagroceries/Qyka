import EarnPage, { type EarnConfig } from "@/components/marketing/EarnPage";
import { RIDER_FAQ } from "@/content/earnFaq";
import rider from "@/assets/illustrations/landing/hero/rider.webp";
import tracking from "@/assets/illustrations/landing/app-tracking-screen.webp";
import handoff from "@/assets/illustrations/order-handoff-vendor-customer.webp";
import doorHandoff from "@/assets/illustrations/landing/final-door-handoff.webp";
import earnPayoutMoment from "@/assets/illustrations/earn-payout-moment.webp";
import shopperAgent from "@/assets/illustrations/landing/shopper-agent.webp";

const CFG: EarnConfig = {
  eyebrow: "For riders",
  title: "Deliver market hauls,",
  titleAccent: "earn on your schedule.",
  lede: "Claim a delivery, collect it from the market hub with your code, and ride it to the door. Paid a fixed fee for every completed delivery.",
  cta: "Apply in the app",
  hero: { character: rider, motion: "ride" },
  perksTitle: "Your hours. A fixed fee. Ready to ride.",
  perks: [
    { title: "Flexible hours", body: "Come online when it suits you and accept the deliveries that fit your route.", demo: "hours" },
    { title: "A fixed fee per delivery", body: "You know what a delivery pays before you claim it. It counts once the customer confirms they got their order.", demo: "paid" },
    { title: "Already checked and ready", body: "A shopkeeper at the hub has checked every order against the list. You're moving it, not assembling it.", demo: "checked" },
  ],
  dayTitle: "A delivery, start to finish.",
  day: [
    { title: "Claim a delivery", body: "Ready orders from your market appear in the app. Claim one - first to claim gets it, and you take one at a time.", art: tracking },
    { title: "Collect it at the hub", body: "Go to the market hub and show the shopkeeper your 4-digit code. They check it and hand you the order.", art: handoff },
    { title: "Ride it to the door", body: "Bike, keke or car - whatever fits your route. The customer's address and number are in the app.", art: rider },
    { title: "Get their code, then earn", body: "Ask the customer for their 4-digit code and enter it to confirm the drop-off. When they confirm receipt, your earnings land.", art: doorHandoff },
  ],
  fit: [
    {
      title: "You know the routes",
      body: "Market exits, traffic patterns and the fastest way to a doorstep.",
      ifNot: "You'll pick them up: the customer's address and number are in the app. Knowing the area just makes you quicker.",
    },
    {
      title: "You have your own ride",
      body: "Bike, keke or car: whatever gets an order there intact.",
      ifNot: "You'll need a bike, keke or car to deliver. Know a market well? Shopping for people could suit you better.",
      elsewhere: { label: "Shop with Qyka", href: "/for-agents" },
    },
    {
      title: "You're phone-fluent",
      body: "Claiming deliveries, showing your pickup code and entering the customer's code at the door.",
      ifNot: "Every delivery happens on the phone: claiming it, your pickup code at the hub and the customer's code at the door. Get comfortable with that first, then apply.",
    },
  ],
  requirements: [
    "A smartphone with data, since deliveries, codes and drop-off details live in the app",
    "Your own bike, keke or car in good working order",
    "A bank account or wallet your delivery earnings can be paid into",
    "Valid ID (and a rider's licence, where your vehicle requires one)",
  ],
  faq: RIDER_FAQ,
  app: {
    body: "Your registration is done in the app: your ID, two guarantors, your licence and photos of your vehicle. It saves as you go, so you can finish it in pieces. Once you're approved, jobs, pickup codes and your earnings all live there too.",
    steps: ["Your ID", "Two guarantors", "Your rider's licence", "Photos of your bike, keke or car"],
    done: "Approved: your first delivery is waiting.",
    webTitle: "Not out in your city yet?",
    webBody: "Join the waitlist with your name, number and city. We'll tell you the day Qyka opens there, and you'll register in the app.",
  },
  form: {
    kind: "rider",
    heading: "Apply as a rider",
    fields: [
      { key: "full_name", label: "Full name", required: true },
      { key: "phone", label: "Phone", required: true, type: "tel" },
      { key: "area", label: "Area you'd cover", required: true },
      { key: "vehicle", label: "Vehicle (bike, keke, car…)" },
    ],
    art: earnPayoutMoment,
  },
  estimator: { pay: "rider", unit: "Deliveries", min: 5, max: 60, start: 25, footnote: "A fixed fee for each completed delivery. Actual earnings depend on the deliveries you complete." },
  other: {
    label: "Know the market? Shop for others",
    href: "/for-agents",
    art: shopperAgent,
    blurb: "Become an agent and earn on every list you shop.",
  },
};

export default function ForRiders() {
  return <EarnPage cfg={CFG} />;
}

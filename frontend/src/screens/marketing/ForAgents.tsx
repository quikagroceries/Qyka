import EarnPage, { type EarnConfig } from "@/components/marketing/EarnPage";
import { AGENT_FAQ } from "@/content/earnFaq";
import agent from "@/assets/illustrations/landing/hero/agent.webp";
import trader from "@/assets/illustrations/landing/hero/trader.webp";
import hubDropoff from "@/assets/illustrations/hub-dropoff.webp";
import agentWaiting from "@/assets/illustrations/agent-waiting.webp";
import payStall from "@/assets/illustrations/pay-stall.webp";
import earnPayoutMoment from "@/assets/illustrations/earn-payout-moment.webp";
import dispatchRider from "@/assets/illustrations/landing/dispatch-rider.webp";

const CFG: EarnConfig = {
  eyebrow: "For agents",
  title: "Earn shopping a market",
  titleAccent: "you already know.",
  lede: "Customers send lists. You bargain the stalls, pay by transfer with photo proof, drop the haul at the market hub, and get paid when it reaches the customer.",
  cta: "Apply in the app",
  hero: { character: agent, motion: "stand" },
  perksTitle: "Your hours. Your market. Never your money.",
  perks: [
    { title: "Your hours", body: "Switch on when you're free and new orders from your market come to you. Switch off and none do.", demo: "hours" },
    { title: "Paid per completed run", body: "You earn when your customer confirms their order arrived. Earnings are tracked in the app and paid to your linked account.", demo: "paid" },
    { title: "No cash out of pocket", body: "You shop with transfer float authorised for that run, with a photo for every payment. Never your own money.", demo: "float" },
  ],
  dayTitle: "A run, start to finish.",
  day: [
    { title: "Accept a run", body: "A customer list lands for your market. You accept only what you can shop well.", art: agentWaiting },
    { title: "Bargain the stalls", body: "Shop the way you already do: weight, freshness, fair price.", art: trader },
    { title: "Transfer and prove", body: "Pay vendors by transfer and snap photo proof. No unauthorised cash.", art: payStall },
    { title: "Drop it at the hub", body: "Once the customer has paid, take the haul to the hub in your market. The shopkeeper checks it against the list and a rider takes it from there. You're done.", art: hubDropoff },
  ],
  fit: [
    {
      title: "You know the market",
      body: "Stalls, seasons and who sells what, not a warehouse aisle.",
      ifNot: "Agents shop a market they already know well: that's what customers are paying for. If you'd rather be on the move, delivering could suit you better.",
      elsewhere: { label: "Deliver with Qyka", href: "/for-riders" },
    },
    {
      title: "You're phone-fluent",
      body: "Transfers, photos and chat while you move through the market.",
      ifNot: "Every run happens on the phone: paying stalls by transfer, sending photos and chatting with the customer. Get comfortable with those first, then apply.",
    },
    {
      title: "You keep it clean",
      body: "No side cash. Proof on every spend, and a check-in at the hub. Customers trust the trail.",
      ifNot: "This one isn't optional. Every naira is tracked, with a photo for every payment and a check against the list at the hub.",
    },
  ],
  requirements: [
    "A smartphone with data, for chat, photos and transfers on the run",
    "A bank account or wallet the run's transfer float can move through",
    "A specific market you already shop and know the stalls at",
    "Valid ID for verification before your first run",
  ],
  faq: AGENT_FAQ,
  app: {
    body: "Your registration is done in the app: your ID, two guarantors and the market you'll shop. It saves as you go, so you can finish it in pieces. Once you're approved, runs, customer chat, transfers and photo proof all happen there too.",
    steps: ["Your ID", "Two guarantors", "The market you know best", "A quick call from Qyka"],
    done: "Approved: your first run is waiting.",
    webTitle: "Not out in your city yet?",
    webBody: "Join the waitlist with your name, number and city. We'll tell you the day Qyka opens there, and you'll register in the app.",
  },
  form: {
    kind: "agent",
    heading: "Send my details",
    fields: [
      { key: "full_name", label: "Full name", required: true },
      { key: "phone", label: "Phone", required: true, type: "tel" },
      { key: "market_id", label: "Market you know best", required: true, type: "market" },
    ],
    art: earnPayoutMoment,
  },
  estimator: { pay: "agent", unit: "Orders", min: 5, max: 30, start: 15, footnote: "That's the base pay for a normal shop; long shops pay a little more. Actual earnings depend on the runs you complete." },
  other: {
    label: "Got wheels instead? Deliver with Qyka",
    href: "/for-riders",
    art: dispatchRider,
    blurb: "Collect orders from a market hub and ride them to the customer's door.",
  },
};

export default function ForAgents() {
  return <EarnPage cfg={CFG} />;
}

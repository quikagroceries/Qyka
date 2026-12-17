/**
 * The questions agents and riders ask, answered once and used in two places: their own page ("Before you ask") and
 * the help centre, where they're searchable alongside everyone else's questions.
 */

export type QA = { q: string; a: string };

export const AGENT_FAQ: QA[] = [
    { q: "Do I shop with my own money?", a: "No. You shop using transfer float authorised for that run, never your own cash upfront." },
    { q: "How am I paid?", a: "Earnings are tracked per completed run in the app and paid out to your linked account. A run counts once the customer confirms their order arrived." },
    { q: "Do I deliver the order myself?", a: "No. After shopping, you drop the haul at the market hub. The shopkeeper there checks it in and a Qyka rider delivers it." },
    { q: "Do I need the Qyka app?", a: "Yes. You register in the app (it saves as you go), and once you're approved your runs, customer chat, transfers and photo proof all happen there. It's coming to Android and iPhone; until it's in the stores, send your details on this page and we'll call you." },
    { q: "Can I pick which runs I take?", a: "Yes. You only see and accept orders for the market(s) you've registered for." },
];

export const RIDER_FAQ: QA[] = [
    { q: "Do I need the Qyka app?", a: "Yes. You register in the app (it saves as you go), and once you're approved you claim jobs, see pickup codes and track your earnings there. It's coming to Android and iPhone; until it's in the stores you can register on the website instead." },
    { q: "How am I paid?", a: "Earnings are tracked per completed delivery in the app and paid out to your linked account." },
    { q: "Do I deliver across the whole city?", a: "No. You register for an area or market, and only see deliveries starting near you." },
    { q: "What are the codes for?", a: "Your pickup code proves to the shopkeeper that you're the rider who claimed the order. The customer's code, which you ask for at their door, proves you handed it to the right person. Neither can be skipped." },
    { q: "Can I give a delivery back?", a: "Yes, any time before you collect it from the hub - it goes back for other riders. Once you've collected it, it's yours to deliver." },
    { q: "What if I can't find the address?", a: "Drop-off details and the customer's contact are in the app. Chat with them directly if plans change." },
];

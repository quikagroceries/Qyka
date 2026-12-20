# Qyka: where we are and what's left

*Updated 18 December 2026. Launching in **Abuja**.*

## In short

The product is built. Customers, agents, riders and hubs each have their own app, and staff run things from the admin
site. The website handles marketing, help and legal. Everything is committed and pushed to GitHub (`main`).

What stands between us and launch is mostly **setup and testing**, not code:

1. Check the live backend on Render.
2. Set up WhatsApp on Meta.
3. Put in real Abuja market prices.
4. Make new app builds.
5. Get the legal pages reviewed.
6. Run real orders with real people.

---

## What's built

### Qyka app (customers and agents)

- **Ordering**, in four ways:
  - type the list;
  - say it (voice note);
  - send a **photo of a handwritten list**, which the agent reads and writes up;
  - a detailed list.
- **Order again** in one tap from a past order.
- **Market prices:** see what things usually cost at each market before ordering, and add items to your list from there.
  Guests can see it too.
- **Deliver to someone else:** you pay, and the receiver gets the delivery code by text.
- **Live tracking**, chat with your agent, and **in-app voice calls** between customer and agent.
- **Order updates on WhatsApp:** customers are asked once; SMS is the fallback.
- **Accessibility and comfort:**
  - bigger text;
  - English and Pidgin;
  - light and dark appearance;
  - a WhatsApp support button (+234 907 929 2647).
- **Wallet, deposits and payments** through Paystack.

### Qyka Rider

Its own app for riders. It shows the jobs waiting at hubs and who the order is for (including someone receiving it for
the buyer), with a button to call them.

### Qyka Hub (market hub shopkeepers)

- Check in orders dropped off by agents, and hand them to riders.
- Confirm new stalls in the market.
- **Keep the market's price guide up to date.**

### Admin site (Qyka staff)

- Orders, agents, riders, hubs, markets, stalls and applications.
- The live map, payouts and audit log.
- **Market prices:** edit any market's prices, and see what agents actually paid.

### Website (qykagroceries.com)

- The landing page, and pages for earning, agents, riders and help.
- A page for each market, now including **"What things cost"**.
- Terms, Privacy and NDPR pages.
- **Marketing only: there is no ordering on the website.**

---

## What's left

### 1. Setup (needs you or someone with the accounts)

| Task | Why it matters | Who / how |
|---|---|---|
| **Check Render** (live backend) | Two pushes today may have started deploys. The database must be migrated (price guide, WhatsApp). | Open Render, check the latest deploy succeeded and migrations ran. |
| **Meta WhatsApp setup** | WhatsApp updates send nothing until this is done. Meta verification and template approval can take days, so **start early**. | Follow `docs/whatsapp-setup.md` (can be handed to another AI). |
| **Real Abuja prices** | The live price guide starts empty. The sample prices exist only on the development Mac. | Staff: admin site > Market prices. Hubs: Qyka Hub > Market prices. Start with Wuse and Garki, about 15 everyday items each. |
| **Lawyer review of legal pages** | Terms, Privacy and NDPR were drafted, not reviewed. **Privacy should now mention WhatsApp messages.** | A Nigerian lawyer familiar with NDPR. |

### 2. Before release

- **New native builds** of Qyka, Qyka Rider and Qyka Hub. Calls and several new screens only reach phones through a new
  build (via EAS). Then submit to the App Store and Google Play.
- **Testing with real people:** a small pilot in one Abuja market. A few customers, two or three agents, a rider and the
  hub should run real orders from start to finish: list, shopping, payment, hub, rider, delivery code.

### 3. Still to build

| Item | Size | Notes |
|---|---|---|
| **Calls: ring on a locked phone** | Medium | Today a call only rings while the app is open. |
| **Calls with riders** | Small to medium | Riders can phone the customer, but not call in-app. |
| **Test calls on Android** | Small | Tested on iPhone so far. |
| **Ordering by WhatsApp message** | Large | Optional. Customers send their list on WhatsApp instead of the app. Worth doing only if the pilot shows demand. |

### 4. Small fixes

- The **"Use email"** error on the sign-in screen.
- **WhatsApp help buttons** in Qyka Rider and Qyka Hub (the customer app has one).
- **Rider push notifications on iPhone** (Apple push key not yet set up).
- A **Done button** over the number keypad in Qyka Hub's price fields.

### 5. Artwork

- Redraw **Ada's basket** and the **waving** illustration (the prompts are written).

### 6. Housekeeping

- Delete the **Cloudinary test images** (including the sample handwritten list).
- Remove the **local demo accounts** on the development Mac (prices.demo, hub.demo), if wanted.

### Decided against (for now)

- **Website ordering:** the website stays marketing only.
- **Yoruba:** not relevant for Abuja. If a third language is wanted later, **Hausa** is the one, after launch and based
  on what users ask for.

---

## Suggested order to finish

1. **Today:** check Render (about 15 minutes). **Start the Meta setup**, since its waiting time is the longest.
2. **While Meta reviews:** send the legal pages to a lawyer, and have staff enter real prices for the pilot market.
3. **This week:**
   - fix the small items (sign-in error, WhatsApp buttons, Done button, rider push);
   - finish calls (locked-phone ringing, Android test);
   - make **new builds** of all three apps.
4. **Pilot:** one Abuja market, a handful of real customers, agents, a rider and the hub, for about a week. Fix what
   they find.
5. **Launch**, then decide on WhatsApp ordering and Hausa based on what pilot users ask for.

---

## Useful files

- `docs/whatsapp-setup.md`: step-by-step Meta WhatsApp setup.
- `backend/.env.example`: every server setting, with notes (no real values).
- The illustration brief and prompts (artwork).

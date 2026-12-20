# Qyka illustration plan: every picture, and what style it moves to

**Date:** 19 December 2026
**Decision:** the hero market street is the house style. Everything else moves to it or stops being a picture.

This replaces the style chosen in `illustration-brief.md` (black line with orange people). The brief still holds the
technical rules (file names, sizes, transparent backgrounds, checklist); its style section and prompt need rewriting
around the hero look, and every "Lagos" in it becomes Abuja.

---

## 1. The three treatments

Every picture gets one of these. There is no fourth style.

| Treatment | What it is | Where it goes | Example |
|---|---|---|---|
| **Hero scene** | Full hero style: coloured ink sketch, real people, real clothing, a little market around them | Big moments: website heroes and sections, app welcome, sign-in, order delivered, empty states, apply screens | `hero/trader`, `hero/shopper-qyka` |
| **Hero spot** | Same line, same palette, same people, but **one person or one object, no background, less detail** | Cards, small headers, food thumbnails, help topics | a woven basket, a yam, the agent's face and apron |
| **Line icon** | Not a picture. A plain single-colour icon drawn in code (the app's existing icon set) | Buttons, tabs, list rows, sheets, anything smaller than about 64 px | settings cog, bell in a list |

Plus two actions: **Keep** (already hero style) and **Delete** (unused or duplicate).

**Old style letters used in the tables** (from `~/Downloads/style-families.png`):
A = coloured market sketch (hero), B = black line with orange people, C = soft peach faceless,
D = flat cartoon, E = one-offs, F = food icons (mixed).

---

## 2. Every picture in use now

### 2.1 Website: hero street layers (`landing/hero/`)

| Picture | Old style | Used on | New treatment | Action |
|---|---|---|---|---|
| trader, trader-setup | A | Home hero; trader also on /for-agents | Hero scene | Keep |
| shopper, shopper-qyka | A | Home hero; shopper-qyka also on Help hero | Hero scene | Keep |
| porter, keke | A | Home hero | Hero scene | Keep |
| rider-front | A | Home hero | Hero scene | Recolour: jacket green → Qyka orange (section 5) |
| stalls, awning-left, awning-right, lanterns-1, lanterns-2, gate, road, back, front | A | Home hero; stalls/back/front also Help hero and Earn pages | Hero scene | Keep |
| **agent**, **agent-wave** | **D** | Home hero, Help hero, /for-agents | Hero scene | **Redraw.** She is the main character and is the one figure in the street that doesn't match. Top priority. |
| **rider** (side view) | **D** | /for-riders | Hero scene | **Redraw** as the hero rider seen from the side |
| moon, cloud-1, cloud-2, cloud-3 | D | Home hero, Help hero, Earn pages | Hero spot | Redraw lightly: ink line, muted colour |

### 2.2 Website: sections and pages

| Picture | Old style | Used on | New treatment | Action |
|---|---|---|---|---|
| step-write-list | B | How it works step 1, Help | Hero scene | Redraw |
| step-produce-check | B | How it works step 2 | Hero scene | Redraw |
| step-doorstep-handoff | B | How it works step 3 | Hero scene | Redraw |
| dispatch-rider | B | Header menu, How it works, Earn section, /for-agents, Help, simulator, run screens | Hero scene | Redraw |
| shopper-agent | B | Header menu, Earn section, /for-riders, Help | Hero scene | Redraw |
| agent-tomato-approve | B | Trust section, /for-agents | Hero scene | Redraw |
| final-door-handoff | B | Final call-to-action, /for-riders | Hero scene | Redraw |
| app-tracking-screen | B | /for-riders | Hero spot | Redraw (phone with a simple map, no small text) |
| agent-customer-conversation | B | FAQ, sign-in pages | Hero scene | Redraw |
| icon-bell, icon-chat, icon-map-route | B | Get the app section; icon-chat also Help | Hero spot | Redraw |
| order-handoff-vendor-customer | C | /for-agents, /for-riders | Hero scene | Redraw (stall owner handing a bag to the agent) |
| earn-payout-moment | E | /for-agents, /for-riders | Hero scene | Redraw (agent smiling at a "paid" phone at her stall) |
| market-cart-vendor | C | Home markets section, market pages | Hero scene | Redraw |
| market-stall-produce, vendor-stall-fish | C | Market pages, sign-in pages | Hero scene | Redraw as Abuja stalls |
| produce-crate, net-bag, pasta-bag, whole-fish, eggs, garri, pepper, tomatoes | C / F | Markets section, market pages | Hero spot | Redraw (food set, section 2.5) |
| badge-fresh-guarantee, badge-real-time-updates | E | Market pages, sign-in pages | Line icon + text in code | **Replace.** Words inside pictures look cheap; the badge text belongs in the page. |
| decorative-squiggle-1, -2, -arrow, -leaf | E | Market pages, sign-in pages | none | **Delete.** Squiggles are the most childish thing on the site. |
| sky-cloud-flat, -puffy, -round, -small | D | "How it works" sky | Hero spot | Replace with the redrawn hero clouds |
| delivery-map-route | E | Help | Hero spot | Redraw |
| wallet | E | Help | Hero spot | Redraw (a plain leather purse with naira notes, no logo) |
| handshake | C | Help, legal pages | Hero spot | Redraw (two real hands, one with an Ankara sleeve) |
| customer-checking-phone | C | Legal pages | Hero spot | Redraw (Kemi reading her phone) |
| rider-scooter-basket-1 | C | Animated rider on the How it works page | Hero spot | Redraw (hero rider, side view, so it can move) |
| shopping-cart | E | Sign-in pages, "Shop by item" strip | Hero spot | Redraw as a woven basket. Nobody uses a cart at Wuse Market. |
| footer | C | Footer strip | Hero scene | Redraw as a thin strip of hero-style stalls |
| images.jpeg (a real photo) | E | Home "Play an order" demo | Hero scene | **Replace.** A photo next to drawings is the clearest mismatch. |
| Sign-in collage: artichoke, garlic, grapes, onion, pineapple, raspberries, momo-handoff, person-shopping-list, phone-shopping-list, rider-bicycle, rider-scooter-basket-2, scene-agent-laptop-delivery | C / E / F | Login, welcome, setup, vendor pages (`AuthShell`) | Hero scene | **Replace the whole collage with one hero scene** (section 3). Drop the pieces from these pages. |

### 2.3 Customer and agent app (Qyka)

| Picture | Old style | Used on | New treatment | Action |
|---|---|---|---|---|
| shopper-agent | B | Welcome, sign-in, intro slides, new order, order screen, account, earnings, agent home | Hero scene | Redraw (same file as the website) |
| step-write-list | B | Welcome, sign-in, sign-up, guest sheet, new order, account | Hero scene | Redraw |
| agent-tomato-approve, step-doorstep-handoff | B | Intro slides | Hero scene | Redraw |
| step-produce-check | B | Agent home | Hero scene | Redraw |
| dispatch-rider, final-door-handoff | B | Order screen, account, earnings; final-door also customer home | Hero scene | Redraw |
| agent-customer-conversation | B | Messages, inbox, agent profile, order screen, language slide | Hero scene | Redraw |
| app-tracking-screen | B | Customer home, account | Hero spot | Redraw |
| icon-map-route | B | New order | Hero spot | Redraw |
| market-stall-produce, market-cart-vendor, vendor-stall-pantry-jars | C | New order, price guide, agent home | Hero scene | Redraw |
| grocery-basket | C | New order, earnings | Hero spot | Redraw |
| map-pin-storefront, shopping-cart | C / E | Agent home | Hero spot | Redraw (pin becomes a basket on a market stall) |
| earn-payout-moment | E | Payouts | Hero scene | Redraw |
| wallet, shop, history | E | Wallet, earnings, agent home | Hero spot | Redraw (wallet), **line icon** (shop, history) |
| review-rating-bubble | E | Order screen (rating) | Hero spot | Redraw (Kemi holding the Qyka bag, smiling) |
| handshake | C | Agent registration done | Hero scene | Redraw (agent welcomed by a stall owner) |
| settings | E | Sign-out sheet, switch-view sheet | Line icon | **Replace** |
| tomatoes, carrot, eggs, bread-loaf-1 | F | Intro slides | Hero spot | Redraw (food set) |
| All food icons (`foodVisuals.ts`) | F | Item thumbnails in lists and orders | Hero spot | Redraw (food set, section 2.5) |

Every picture in the apps has a night copy in `assets/illustrations/dark/` (listed in `lib/nightArt.ts`). Each redrawn
or new picture needs its night copy made again.

### 2.4 Rider app (Qyka Rider) and hub app (Qyka Hub)

| Picture | Old style | Used on | New treatment | Action |
|---|---|---|---|---|
| dispatch-rider | B | Rider sign-in, home, account, earnings | Hero scene | Redraw (shared file) |
| step-doorstep-handoff, icon-map-route, map-pin-storefront, wallet | B / C / E | Rider home | Hero scene / spot | Redraw |
| shopper-agent, final-door-handoff, step-write-list, app-tracking-screen | B | Rider account, earnings | Hero scene | Redraw (shared files) |
| market-stall-produce, market-cart-vendor, produce-crate | C | Hub home, prices, application status | Hero scene / spot | Redraw |
| order-handoff-vendor-customer | C | Hub setup, hub order screen | Hero scene | Redraw |
| rider-bicycle | C | Hub setup, hub home | Hero scene | Redraw as the hero rider collecting at the hub |
| map-pin-storefront | C | Hub sign-in, hub home | Hero spot | Redraw |
| net-bag, garlic, decorative-squiggle-1, -2, -leaf | C / E / F | Hub sign-in and order backdrops | none | **Delete** from the backdrops; use a plain cream background |
| earn-payout-moment, grocery-basket, wallet, handshake | E / C | Both apps: earnings, payouts, registration done | Hero scene / spot | Redraw (shared files) |
| settings | E | Sign-out sheet | Line icon | **Replace** |

### 2.5 The food set (about 40 pictures, one style)

All food becomes **hero spot**: ink line, muted real colours, no face, no background, sitting in a basin, a basket or a
small heap the way it is sold at the market.

- **Draw first (Abuja staples):** tomatoes, pepper (tatashe and rodo), onion, yam, garri, beans, rice bag, okra,
  crayfish, whole fish (dried and fresh), plantain, palm oil, eggs, ugu leaves, egusi, ogbono, kpomo, chicken, beef.
- **Then:** bread loaf, milk tin, Indomie-style noodles pack (no brand), sugar, salt, seasoning cubes (no brand),
  groundnut oil, bananas, oranges, pineapple, watermelon, carrots, cabbage, cucumber, garlic, ginger, Irish potatoes.
- **Drop:** croissant, muffin, artichoke, raspberries, mixed berries, cheese wedge, butter block, broccoli, honey jar,
  roast chicken. They aren't Abuja market items and make the set feel imported.

---

## 3. New pictures we need

All are **hero scene** unless marked spot. "Cast" is the character from the brief's section 3.

### 3.1 Website

| # | Picture | Where | What it shows |
|---|---|---|---|
| W1 | Sign-in scene | Login, welcome, setup, vendor pages (replaces the collage) | Ada the agent at a stall, phone in hand, Mama Nkechi behind the tomatoes |
| W2 | About page scene | /about (no picture today) | Wide view of an Abuja market morning: Ada, a rider arriving, the hub kiosk in the background |
| W3 | Trust and safety scene | /trust-and-safety (no picture today) | Ada holding a tomato up to her phone camera on a video call |
| W4 | One stall-front per market | Each /markets page | The market's own feel: Wuse (covered stalls), Garki, Utako and so on, one picture each |
| W5 | Play-an-order backdrop | Home "Play an order" demo (replaces the photo) | A busy tomato and pepper stall, hero style |
| W6 | Hub shopkeeper (spot) | /for-riders, Hub pages | Mr Ola behind his counter with Qyka bags on the shelf |

### 3.2 Customer app

| # | Picture | Where | What it shows |
|---|---|---|---|
| C1 | Order delivered | Order screen when delivered | Rider handing the Qyka bag to Kemi at her gate |
| C2 | Deliver to someone else | That option on new order, and its success screen | An older woman (Mum) at her door taking the bag, phone showing a code |
| C3 | Photo of a handwritten list (spot) | New order, the photo option | A hand holding a paper list over a phone |
| C4 | Voice-note list (spot) | New order, the voice option | Kemi speaking into her phone, a market basket by her feet |
| C5 | Order again (spot) | Home card | A woven basket with a folded list tucked in it |
| C6 | No orders yet | Orders tab when empty | Kemi at her kitchen table writing a list |
| C7 | No messages yet | Messages tab when empty | Ada's phone face-up on a stall table, quiet |
| C8 | No notifications | Notifications screen (no picture today) | A quiet market gate in the morning |
| C9 | Location permission (spot) | When the app asks for location | A map pin over an Abuja street corner |
| C10 | Can't connect / something went wrong (spot) | Error and offline screens | The rider waiting patiently by his scooter |

### 3.3 Agent side (inside the Qyka app)

| # | Picture | Where | What it shows |
|---|---|---|---|
| G1 | Become an agent | Apply screen (no picture today) | Ada tying on her orange apron at the market entrance |
| G2 | Waiting for orders | Agent home while available | Ada under an awning, phone in hand, basket at her feet |
| G3 | Pay a stall | Pay-a-stall step | Ada showing her phone to Mama Nkechi, who nods |
| G4 | Drop at the hub | Drop-off step | Ada handing the bag across Mr Ola's counter |
| G5 | Agent chat empty | Agent messages (no picture today) | Same as C7, from Ada's side |

### 3.4 Rider app

| # | Picture | Where | What it shows |
|---|---|---|---|
| R1 | Become a rider | Apply screen (no picture today) | The rider buckling his helmet beside his scooter |
| R2 | Waiting for jobs | Home with no jobs | The rider parked under a tree, checking his phone |
| R3 | Pick up at the hub | Pickup step | Mr Ola passing the bag to the rider |
| R4 | Delivery code | Hand-over step | Kemi reading the code from her phone to the rider |

### 3.5 Hub app

| # | Picture | Where | What it shows |
|---|---|---|---|
| H1 | Open a hub | Apply screen (no picture today) | Mr Ola opening the shutters of his kiosk |
| H2 | No stalls yet | Stalls tab when empty (no picture today) | Mama Nkechi at her stall, waiting to be signed up |
| H3 | Stall owner (spot) | Stall detail header (no picture today) | Mama Nkechi, head and shoulders, waving |
| H4 | Bag checked in | Check-in done | Mr Ola placing a tagged bag on the shelf |
| H5 | No history yet | History tab when empty (no picture today) | A tidy shelf of empty Qyka bags |

**Total new:** 6 website, 10 customer, 5 agent, 4 rider, 5 hub = **30 new pictures**, plus about **35 redraws** and the
**food set** (about 40 spots).

---

## 4. Files to delete (not used anywhere)

In `frontend/src/assets/illustrations/`: all the `.jpeg` drafts (`Agent at Tomato Stall.jpeg`, `Gemini_Generated_Image_…`
×10, `Hero Wide Market Street.jpeg`, `How It Works Step …` ×3, `hero-*.png.jpeg` ×8 and the other named drafts),
plus `badge-express-delivery`, `badge-human-first-shopping`, `char-agent-phone-black`, `char-rider-scooter`, `concierge`,
`decorative-dot-arrow`, `decorative-dotted-squares`, `delivery-drone`, `earn-agent-earning`, `earn-keke-car`,
`earn-rider-bikes`, `final-cta-kitchen`, `kitchen`, `notification-bell-alert`, `rider-narrator`, `sky-star-*`,
`track`, `truck-cold-delivery`, `trust-chat-tomato`, `vendor-stall-dairy`, `vendor-weighing-scale`,
`landing/hero-market-street`. Keep `landing/hero/goat`, `rider-side` and `cloud-4`: they're hero style and may be wanted.

---

## 5. One decision before drawing: the cast's look

The brief's cast was written for the old style. The hero street has its own versions, and they don't match the brief:

- **The rider (decided 19 Dec 2026):** the hero rider's look (orange helmet, orange scooter, cream T-shirt, dark
  trousers) with the jacket changed from green to **Qyka orange** (#EE9A5A), so riders are recognisable everywhere.
  Redraw `hero/rider-front` to match, so the home page agrees with every other picture.
- **The agent:** the hero agent is the flat-cartoon one (style D) and gets redrawn anyway. Keep her look: black T-shirt,
  orange apron, woven basket, phone.
- **The stall owner:** the hero trader (Ankara wrapper, head tie, yellow umbrella) becomes Mama Nkechi everywhere.

With these settled, draw the cast sheets (agent, rider, stall owner, each in hero style, front and side), and attach them to
every request after that.

---

## 6. Suggested order

1. **Cast sheets:** agent, rider, stall owner, customer, hub shopkeeper.
2. **The hero agent** (`hero/agent`, `hero/agent-wave`) so the home page is all one style.
3. **The ten most-seen redraws:** shopper-agent, step-write-list, dispatch-rider, final-door-handoff,
   agent-customer-conversation, the three How it works steps, agent-tomato-approve, market-stall-produce.
4. **The sign-in scene (W1)**, then delete the collage pieces.
5. **Food set:** the Abuja staples first.
6. **New app moments:** C1 order delivered, G3 pay a stall, R3 pickup at the hub, then the empty states.
7. **Everything else.** Then the deletes in section 4, and night copies for the apps.

Keep the **file names** of redraws the same, so the code picks them up with no changes. New pictures need code to
place them.

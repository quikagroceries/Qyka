# Qyka illustration brief: redraw every picture in one style

**For:** the AI image agent (or illustrator) redrawing Qyka's illustrations.
**Goal:** every picture on the website (qykagroceries.com) and in the three apps (Qyka, Qyka Rider, Qyka Hub) looks like it
was drawn by the same hand, on the same day, with the same pen.
**References:** `docs/illustration-references/`. Attach `00-reference-sheet.png` and `99-palette.png` to every single
request, plus the 2–3 individual references (`01-…` to `12-…`) closest to that picture: a person's character
reference from section 3, and a similar object or scene.

---

## 0. How to work through this brief

1. Read the whole brief before drawing anything. Sections 1–5 are rules that apply to **every** picture.
2. **Start with a test batch of three** and stop for approval: `hero/agent.png`, `wallet.png`, `tomatoes.png`
   (one person, one object, one food icon). If those three match the references, carry on.
3. Then work in this order: the hero (section 7), app and website scenes (section 8), objects and icons (section 9),
   food icons (section 10).
4. Every request to the image model starts with the **style block** in section 11, word for word, then the
   one-line description of the picture from the tables below.
5. Check every result against the checklist in section 12 before delivering it. Redraw anything that fails one point.
6. Deliver files with **exactly** the file names in the tables (section 13). Code already points at these names.

---

## 1. What Qyka is (so the pictures make sense)

Qyka is a grocery service for Lagos, Nigeria. A customer sends a shopping list from their phone. A Qyka **agent**
(a real person, in an orange apron) goes to a local open-air market (Mile 12, Oyingbo, Balogun and so on), checks the
produce on video, bargains with the stall owners and pays them. She drops the bag at the market's **hub** (a small
Qyka shop in the market run by a **shopkeeper**). A **rider** on a scooter collects it and delivers it to the customer's
door, where the customer gives a code to receive it.

The feeling: warm, trustworthy, local, human, a little playful. Real Nigerian market life, drawn simply. Not corporate
stock art, not childish cartoons, not a photo.

---

## 2. The style: non-negotiable rules

Study `00-reference-sheet.png`. All twelve pictures on it are the target. When this brief and the references disagree,
**the references win**.

### 2.1 Line
- **One bold black outline everywhere**, `#1A1A1A`, the same thickness on every part of the picture: people, objects,
  background. Not thinner for small details, not thicker for the outside edge.
- Thickness: **about 1% of the picture's longer side** (8 px on an 800 px picture, 10 px on 1024 px, 5 px on a
  512 px food icon). Food icons and small icons may go to 1.2% so they survive being shown at 36 px.
- Round line ends and round corners. Lines are clean and confident with a very slight hand-drawn feel: no wobble,
  no sketchy double lines, no broken or "pencil" strokes.
- Every shape is closed by an outline. No shape is defined by colour alone.

### 2.2 Colour (fills)
Flat fills only. **No gradients, no shading, no textures, no glows, no drop shadows, no 3D.**

| Use | Colour | Hex |
|---|---|---|
| Outline, hair, black clothing | Ink black | `#1A1A1A` |
| Main accent (clothes, aprons, boxes, bags, the one thing to look at) | Qyka orange | `#EE9A5A` |
| Darker accent, only for a small detail on orange | Burnt orange | `#D9702F` |
| Light accent (paper bags, helmets, soft items) | Peach | `#F6C4A0` |
| Skin, white clothing, paper, walls | Paper white (leave unfilled) | `#FFFFFF` |
| Off-white items (bags, doors, sacks) | Cream | `#F4EDE1` |

Rules:
- **Orange is the hero colour.** In every picture with people, orange marks the Qyka person (agent's apron, rider's
  shirt and delivery box, the Qyka bag). Black and white do everything else.
- **Produce may keep its own colour**, but only these muted, flat colours, and only on the food itself:
  tomato red `#D2553A`, leaf green `#7A8F3A`, banana yellow `#F2C14E`, earth brown `#9A6A3A`.
  A basket of tomatoes is red; the basket stays black line on white or cream.
- The "approved" tick badge uses deep green `#2C4C32` (see `agent-tomato-approve`). Nothing else is green except leaves.
- **Never** use: blue, purple, pink, grey fills, bright yellow skies, rainbow umbrellas, patterned Ankara fabric in
  many colours. (Ankara may appear as a simple black-and-orange or black-and-white pattern.)

### 2.3 People
- Proportions: natural adult proportions, slightly simplified (head about 1/7 of height). Not chibi, not big-headed.
- **Faces are drawn**: two small dot or short-line eyes, a small curved nose line, a simple smile, small ear.
  Friendly and calm. No blush, no eyelashes, no detailed lips. (This is the difference from the old "faceless" style:
  never draw faceless people.)
- **Skin is left paper white** (unfilled), exactly as in the references. Who the person is comes from hair, clothing and
  context. (If Qyka later decides on a brown skin fill, it must then be applied to every person in every picture,
  references included. Don't mix.)
- Hair is solid black: afro puffs, high buns, low buns, short cropped hair, simple head wraps (gele) in orange or black.
- Hands are simple: four fingers allowed, no detailed knuckles, holding things clearly.
- Clothing is plain: T-shirts, aprons, jackets, wrappers, simple trousers. Black or orange or white.

### 2.4 Composition
- **Transparent background.** No floor, no ground shadow, no sky, no frame, no circle behind the subject. Scenes may
  have a few props (a door, a stall edge) that fade out by simply ending; no full rooms.
- One clear subject or moment per picture. Lots of breathing room inside the shape.
- Straight-on or slight three-quarter view. No dramatic perspective, no fish-eye.
- Fine parallel **hatching lines are allowed sparingly** for wood grain or a table edge (see `step-produce-check`),
  never for shading.

### 2.5 Text inside pictures
- Avoid text. When a picture needs a word (a speech bubble saying "Approve?", a sign), use short, simple, hand-lettered
  black text, spelled exactly as given in the table.
- The brand name is always lowercase **qyka** when it appears on a bag, box or shirt. No other logos, no real brands.

### 2.6 Night mode (no extra work)
Don't draw dark versions. The apps make a night copy automatically by turning the black ink into cream. That only works
if the outline is pure ink black and fills stay in the palette above, so stick to it exactly.

---

## 3. The cast: the same people in every picture

These five characters repeat across the brand. Draw them the same way every time, as in the references.

| Character | Look | Reference |
|---|---|---|
| **Ada, the agent** | Woman, 20s–30s. Black hair in a high bun. Black T-shirt, **orange apron** with a pocket, cream trousers, black flats. Usually holds a phone and a woven basket. | `shopper-agent`, `step-produce-check`, `agent-tomato-approve` |
| **Tunde, the rider** | Young man. **White open-face helmet**, **orange T-shirt or orange jacket over black T-shirt**, orange trousers or dark trousers, white sneakers. Rides a white scooter with black wheels and an **orange square delivery box** on the back. | `dispatch-rider`, `step-doorstep-handoff`, `final-door-handoff` |
| **Kemi, the customer** | Woman. Black hair in a low bun. **Black T-shirt, orange skirt or trousers.** At her door or on her phone. | `final-door-handoff`, `step-doorstep-handoff`, `agent-customer-conversation` |
| **Bayo, the customer (second)** | Man, short cropped black hair, **orange T-shirt**. | `agent-customer-conversation` |
| **Mama Nkechi, the stall owner** | Market woman, 40s–50s. Black or orange **head wrap**, white blouse, black wrapper with a simple black-and-white pattern. Friendly, often waving or weighing. | none yet: first drawn in `hero/trader.png`; reuse after approval |
| **Sule, the porter** | Wiry man, orange head cloth, white vest, black trousers rolled up, pushing a wheelbarrow. | none yet: first drawn in `hero/porter.png` |
| **Mr Ola, the hub shopkeeper** | Man, 40s, short hair, black polo shirt with a small orange **qyka** badge, behind a counter with shelves. | none yet: first drawn in `hub-shopkeeper.png` |

## 4. The world: recurring things

- **Market stall:** wooden table with fine hatching on the edge, a **black-and-white striped scalloped awning** on thin
  posts (orange-and-white for a second stall), produce in woven baskets or plastic basins.
- **Woven basket:** black line on white, simple cross-weave, round handle. Contents in produce colours.
- **Qyka bag:** a peach or orange paper bag with handles, small lowercase "qyka" on it (optional).
- **Delivery box:** orange square box with a black outline, lid line, small strap.
- **Scooter:** white body, black tyres with white hubs, small mirror. Seen from the side.
- **Phone:** black frame, rounded corners, white screen with simple orange and black UI lines.
- **Keke (tricycle taxi):** cream body with black outline, black roof, orange stripe. Not bright yellow.
- **Route:** dotted black line ending in an orange map pin (see `icon-map-route`).

---

## 5. Technical output

| Thing | Rule |
|---|---|
| Format | PNG, **transparent background**, sRGB |
| Scenes and people | Longer side **1600 px** (it will be scaled down) |
| Objects and small icons | **1024 × 1024**, subject centred, filling about 80% |
| Food icons | **1024 × 1024**, single item, centred, filling about 80%, same visual weight as each other |
| Hero layers | The exact canvas size listed for each in section 7 (they stack on top of each other) |
| Padding | About 4% empty margin on every side; nothing touches the edge (except hero strips, which run edge to edge horizontally) |
| Line thickness | About 1% of the longer side (section 2.1). Same across the whole set |
| One picture per file | No sheets, no variations in one image, no labels |

---

## 6. Already right: do NOT redraw, use as references

These are the style. They stay as they are (files in `frontend/src/assets/illustrations/landing/`):

`dispatch-rider` · `shopper-agent` · `agent-customer-conversation` · `step-produce-check` · `final-door-handoff` ·
`agent-tomato-approve` · `app-tracking-screen` · `step-write-list` · `step-doorstep-handoff` · `icon-map-route` ·
`icon-bell` · `icon-chat`

---

## 7. The website hero: an animated market street (redraw all)

The home page opens on a Lagos market street at dawn/evening, built from **separate layers** that are animated
(people walk, the keke drives past, clouds drift, lanterns glow). Each layer is its own transparent PNG. All layers are
drawn **at the same scale**: a standing adult is about 900 px tall on these canvases. Keep the canvas sizes so they line
up with the code.

**Wide strips** (1728 × 576, run the full width, transparent above, bottom edge is the ground line at the very bottom):

| File | What it shows |
|---|---|
| `hero/back.png` | Far background: a low, simple line skyline of Lagos market roofs, a few palm trees and water tanks. Very light: thin-looking because it is far away, but the **same line weight**, with no fills except cream. Must sit quietly behind everything. |
| `hero/stalls.png` | Middle distance: a row of 6–8 market stalls with striped awnings (black/white and orange/white alternating), baskets of produce, two tiny traders. Leave a clear gap in the middle third for the road. |
| `hero/road.png` | The market road coming toward the viewer, centre of the strip: a simple cream path with a few black line pebbles and tyre marks. |
| `hero/front.png` | Foreground left and right: piles of produce in baskets and basins, crates, a sack of rice. Nothing in the middle third. |

**Framing pieces:**

| File | Canvas | What it shows |
|---|---|---|
| `hero/awning-left.png` | 760 × 570 | Corner of a striped awning hanging in from the top-left, with a bunch of bananas (yellow) and a woven basket hanging from it. |
| `hero/awning-right.png` | 596 × 591 | The same from the top-right, with plantains (green) and a basket. |
| `hero/gate.png` | 821 × 687 | Market entrance: two posts and a **blank** wooden signboard on top, small triangle bunting (orange, black, cream) under it. The sign stays blank (text is added by the website). |
| `hero/lanterns-1.png` | 900 × 258 | A string of hanging bulbs and two small lanterns, black line, bulbs filled peach `#F6C4A0` (they glow by code at night). |
| `hero/lanterns-2.png` | 900 × 266 | A second, slightly different string. |
| `hero/moon.png` | 300 × 314 | A simple crescent moon, black line, cream fill, two small sparkle stars. **No face.** |
| `hero/cloud-1.png` … `cloud-4.png` | 393 × 224, 370 × 186, 281 × 170, 227 × 125 | Simple puffy clouds, black line, cream fill, flat bottom. Four different shapes. |

**People and vehicles** (each on its own canvas, feet at the bottom edge, facing as stated):

| File | Canvas | What it shows |
|---|---|---|
| `hero/agent.png` | 420 × 905 | **Ada** standing, three-quarter view facing right, basket of tomatoes on her left arm, looking at her phone in her right hand, smiling. |
| `hero/agent-wave.png` | 460 × 949 | **Ada**, same pose but the phone hand is raised in a wave. Must match `agent.png` exactly except the arm (they swap in animation). |
| `hero/shopper.png` | 372 × 1011 | Market woman walking right, basket of mixed produce balanced on her head, wrapper and blouse in black/white pattern with an orange head wrap. |
| `hero/shopper-qyka.png` | 412 × 1007 | Same woman, same walk, also carrying an orange **qyka** bag in her free hand. |
| `hero/porter.png` | 480 × 418 | **Sule** pushing a wheelbarrow of yams and a sack, walking left. |
| `hero/keke.png` | 480 × 299 | A keke (tricycle taxi) from the side, facing left, driver visible, cream body, black roof, orange stripe. |
| `hero/rider.png` | 520 × 426 | **Tunde** on his scooter, side view facing right, delivery box on the back (like `dispatch-rider`). |
| `hero/rider-front.png` | 589 × 921 | **Tunde** riding toward the viewer, front view, helmet, orange jacket, box visible behind him. |
| `hero/rider-side.png` | 640 × 473 | **Tunde** riding left, side view (mirror pose of `rider.png`, not a flipped copy: the box and mirror are on the correct sides). |
| `hero/trader.png` | 460 × 625 | **Mama Nkechi** behind a small table of tomatoes and peppers under a plain umbrella (cream with black ribs), waving. |
| `hero/trader-setup.png` | 520 × 508 | A male trader setting a crate of tomatoes on a wooden table, a small scale beside him, baskets under the table. |
| `hero/goat.png` | 380 × 306 | A small market goat crossing, side view facing right, black line, white body with a few black patches. |

---

## 8. Scenes for the apps and website (redraw)

Longer side 1600 px unless a ratio is given. People are always the cast in section 3.

| File | Where it appears | What it shows |
|---|---|---|
| `person-shopping-list.png` | Website, onboarding | **Kemi** from the waist up writing a paper shopping list with a pen, a smile. |
| `phone-shopping-list.png` | Chat, guest screens | A phone (section 4) showing a checklist with three ticked orange boxes and two empty ones. Title on screen: "My list". |
| `market-cart-vendor.png` | Order progress, website | A wooden market cart with two big wheels, striped awning, baskets of produce, a trader behind it. |
| `market-stall-produce.png` | Agent "needs attention", website | A single market stall front: striped awning, table with baskets of tomatoes, peppers, onions; no person. |
| `momo-handoff.png` | Website "how it works" | **Ada** paying a stall owner by phone: both look at Ada's phone, which shows a big orange tick; produce on the table between them. (Name kept for the code: it shows a payment, not mobile money specifically.) |
| `order-handoff-vendor-customer.png` | Order history, website | **Tunde** handing an orange qyka bag to **Bayo** at a gate, both smiling. Different angle from `final-door-handoff`. |
| `rider-bicycle.png` | Website riders page | **Tunde** on a bicycle with the delivery box on his back, riding right. |
| `rider-scooter-basket-1.png` | Website, app | **Tunde** on the scooter with a full woven basket strapped to the back instead of the box, riding right. |
| `rider-scooter-basket-2.png` | Website, app | The same, riding left, a bag of bread and leaves peeking out of the basket. |
| `char-rider-scooter.png` | Old app screens | Replace with a copy of `dispatch-rider` (no new drawing needed; deliver the same file under this name). |
| `scene-agent-laptop-delivery.png` | Website | **Ada** sitting on a crate, phone in hand, a small market stall behind her and a little Qyka delivery van (cream, black outline, orange stripe) driving off. |
| `earn-payout-moment.png` | Earn page, app | **Ada** smiling at her phone, which shows "₦" and a big orange tick; a few small black-line coins around her. |
| `trust-chat-tomato.png` | Website "trust" section | A phone screen showing a chat: a photo bubble of three tomatoes (red) and a short message bubble with two black lines; a small round avatar of Ada at the top. |
| `vendor-stall-fish.png` | Market picker | A stall with an orange-and-white awning, a fish on ice in a basin (black line, cream fish), a trader behind. |
| `vendor-stall-dairy.png` | Market picker | A stall with milk cartons, eggs in a tray and a wedge of cheese, black/white awning, trader behind. |
| `vendor-stall-pantry-jars.png` | Market picker | A stall with shelves of jars and sacks (rice, beans, garri) and bottles of palm oil (red-orange `#D2553A`), awning above. |
| `vendor-weighing-scale.png` | Market picker | **Mama Nkechi** weighing peppers on a simple hanging/table scale. |
| `hub-shopkeeper.png` | **New.** Qyka Hub app, "to hub" | **Mr Ola** behind a small counter with shelves of orange qyka bags labelled by number. |
| `goodbye.png` | **New.** Sign-out sheet | **Ada** waving goodbye with a friendly smile, basket on her arm, from the waist up. |
| `registration-done.png` | **New.** After applying | A clipboard with a big orange tick and a handshake below it, small sparkles. |
| `empty-orders.png` | **New.** "No orders yet" | An empty woven basket on a table with a small paper list leaning against it. |
| `empty-messages.png` | **New.** "No messages" | Two empty speech bubbles (one orange, one white), like `icon-chat` but larger and calmer. |
| `empty-earnings.png` | **New.** "No earnings yet" | An open wallet (see `wallet.png`) with nothing inside and a small dotted line leading to a coin. |

---

## 9. Objects and small icons (redraw)

1024 × 1024, centred. Same line weight as everything else. These are shown small (36–96 px), so keep details few.

| File | What it shows |
|---|---|
| `wallet.png` | A folded wallet, black line, **orange** body, cream inner edge, a small card peeking out (cream with an orange stripe). No "W", no card logos. |
| `handshake.png` | Two hands shaking, one sleeve orange, one sleeve black, skin white. |
| `grocery-basket.png` | Woven basket full of produce: tomatoes, a bunch of leaves, a loaf, a pepper. |
| `produce-crate.png` | A wooden crate (cream with hatching) holding apples, carrots and a pineapple top. |
| `net-bag.png` | An empty string shopping bag, black line net, round handles. |
| `shopping-cart.png` | A simple shopping cart with an orange paper bag in it. |
| `delivery-map-route.png` | A folded paper map (cream, black street lines), dotted route, orange pin at the end. Calmer than the old coloured map. |
| `map-pin-storefront.png` | A big orange map pin with a tiny shop front (striped awning) inside the round head. |
| `history.png` | A round clock, black line, white face, orange hands, a small circular arrow around it. No "HISTORY" text. |
| `settings.png` | A single gear, black line, orange fill, a small wrench crossing it. |
| `shop.png` | A small shop front with a striped awning and a window of produce. No "GROCERY" sign. |
| `track.png` | A phone with a dotted route and an orange pin, smaller and simpler than `app-tracking-screen`. |
| `review-rating-bubble.png` | A speech bubble with five stars, four filled orange, one empty. |
| `notification-bell-alert.png` | Like `icon-bell`, with a small orange dot showing "!". |
| `badge-fresh-guarantee.png` | A round rosette badge (cream with black line, orange ribbon tails) with a leaf and a small tick in the centre. No text. |
| `badge-real-time-updates.png` | A round badge (cream, black line) with a small orange clock and a dotted route around it. No text. |
| `footer.png` | Footer strip, **2400 × 300**: a row of tiny market stalls, a keke and a rider in the distance, very light, sitting on one ground line. |
| `decorative-squiggle-1.png`, `-2`, `-arrow`, `-leaf` | Small hand-drawn black doodles (a loop, a wave, a curved arrow, a leaf with a curl), 512 × 512, same line weight. Used sparingly on the website. |
| `sky-cloud-flat.png`, `-puffy`, `-round`, `-small` | Same family as the hero clouds (black line, cream fill). |

---

## 10. Food icons (redraw the whole set the same way)

1024 × 1024, transparent, **one item or one natural bunch per file, centred, filling about 80%**, slight
three-quarter view, black outline, fills from the produce colours in section 2.2 plus cream and orange. All icons must
look the same size next to each other when shown at 36 px in a list, so a single egg and a bag of rice take up the same
area. No faces on food, no sparkles, no labels except where stated.

| File | Item | Notes |
|---|---|---|
| `tomatoes.png` | Three tomatoes on a short vine | red, green stalks |
| `pepper.png` | Three scotch bonnet peppers (ata rodo) | red, small green stems |
| `onion.png` | One red onion | earth brown/peach skin, a few line rings |
| `garlic.png` | One garlic bulb with a clove beside it | cream |
| `yam.png` | One long yam tuber with a cut end | earth brown skin, cream cut |
| `garri.png` | A bowl of garri with a small scoop | cream grains drawn as dots, orange bowl |
| `beans.png` | A small sack of beans, open at the top | cream sack, brown beans |
| `rice-bag.png` | A woven rice sack, open, grains visible | cream sack, the word **rice** hand-lettered small |
| `pasta-bag.png` | A packet of spaghetti | peach packet, cream pasta through a window |
| `crayfish.png` | A small heap of dried crayfish | orange-red |
| `whole-fish.png` | One whole fish, side view | cream with black line scales |
| `eggs.png` | Three eggs, one cracked open | cream |
| `okra.png` | Three okra pods | green |
| `corn.png` | One corn cob, husk pulled back | yellow, green husk |
| `carrot.png` | Two carrots with tops | orange, green tops |
| `broccoli.png` | One broccoli head | green |
| `artichoke.png` | One artichoke | green |
| `bananas-1.png` | A bunch of bananas | yellow |
| `apple-fruit-1.png` | One apple with a leaf | red, green leaf |
| `grapes.png` | A bunch of grapes | earth brown/purple not allowed: use red `#D2553A` grapes |
| `mixed-berries.png` | A small bowl of berries | red |
| `raspberries.png` | A few raspberries | red |
| `pineapple.png` | One pineapple | yellow body, green crown |
| `bread-loaf-1.png` | A sliced loaf (agege bread style) | earth brown crust, cream inside |
| `croissant.png` | One croissant | earth brown/peach |
| `muffin.png` | One muffin | peach case, brown top |
| `butter-block.png` | A block of butter in a half-open wrapper | cream/yellow |
| `cheese-wedge-1.png` | A wedge of cheese | yellow with holes |
| `milk-carton-1.png` | A milk carton | white with an orange band |
| `honey-jar.png` | A jar of honey with a dipper | orange-yellow |
| `roast-chicken.png` | A whole roast chicken on a plate | earth brown |
| **New:** `palm-oil.png` | A plastic bottle of palm oil | red-orange oil, cream cap |
| **New:** `plantain.png` | Two ripe plantains | yellow with black spots |
| **New:** `ugu.png` | A bunch of ugu (pumpkin) leaves | green |
| **New:** `stockfish.png` | A piece of dried stockfish | cream |
| **New:** `beef.png` | A cut of beef on butcher paper | red, cream paper |
| **New:** `chicken.png` | A whole raw chicken | cream/peach |
| **New:** `egusi.png` | A small bowl of ground egusi | cream |
| **New:** `semovita.png` | A bag of semolina flour | cream bag, small "semo" lettering |
| **New:** `groundnut-oil.png` | A bottle of vegetable oil | yellow oil, cream cap |
| **New:** `seasoning-cubes.png` | Three seasoning cubes in wrappers | orange wrappers, no brand |
| **New:** `salt.png` | A small bag of salt | white |

---

## 11. The prompt to use (copy word for word, then add one line)

> Flat vector illustration in a bold, clean black ink line-art style. Uniform black outline (#1A1A1A) of the same
> thickness on every shape, about 1% of the image width, round line ends. Flat fills only, from this palette: Qyka
> orange #EE9A5A as the main accent, burnt orange #D9702F for tiny details, peach #F6C4A0, cream #F4EDE1, and
> white left unfilled. Food may use muted flat tomato red #D2553A, leaf green #7A8F3A, banana yellow #F2C14E and
> earth brown #9A6A3A. No gradients, no shading, no texture, no glow, no drop shadow, no 3D. People have simple drawn
> faces (dot eyes, a small nose line, a gentle smile), skin left white, solid black hair, plain clothing in black,
> orange or white, natural adult proportions. Set in a Lagos, Nigeria open-air market world. Transparent background,
> no ground, no frame, centred with generous margin. Match the attached reference images exactly in line weight,
> colours, faces and level of detail.
>
> **Draw:** *(paste the description from the table, including the character's name and look from section 3)*

Negative prompt (if the tool has one): `gradient, shading, 3d, realistic, photo, texture, watercolor, sketchy lines,
thin lines, faceless, blank face, blue, purple, pink, grey background, shadow, frame, border, text, watermark, logo,
multiple views, sticker outline, white border`

### 11.1 Fixing a picture that is almost right

Use this when a drawing is good except for one or two things (a wrong colour, an extra object, a background that
isn't transparent). Attach the picture to fix, plus `00-reference-sheet.png` and `99-palette.png`. Asking for a small
edit keeps what is already right; asking for a redraw usually loses it.

> Edit the attached illustration. Keep everything exactly the same (the pose, face, hair, clothing, colours, line
> thickness, size and position on the canvas), except for these changes:
>
> - *(one line per change, saying what it is now and what it must become, for example: "The basket is filled brown:
>   draw it as black outline on plain white, with the same shape and weave lines.")*
>
> Stay in the house style: a bold black outline (#1A1A1A) of the same thickness on every shape, flat fills only from
> the attached palette, no gradients, shading, texture, glow or shadows, and skin left white. Fully transparent
> background, with no white border or sticker edge. PNG, *(canvas size from the tables)*.

### 11.2 A matching pose of a picture that already exists

Use this for any picture that must line up with another one: the hero's agent and her wave, and any other pair or set
that swaps in animation or sits side by side. Attach the **approved** base picture (after its fixes), plus
`00-reference-sheet.png` and `99-palette.png`.

> Using the attached illustration as the exact base, draw the same *(person or object)* in the same position, size
> and style, with only this change: *(the new pose, for example: "the hand holding the phone is now raised in a
> friendly wave, open palm facing the viewer, at about head height; no phone in this picture")*.
>
> Everything else must match the original exactly: the face and expression, hair, clothing and colours, everything
> being carried, the line thickness, and where they stand on the canvas. Only the changed part may move. Bold black
> outline (#1A1A1A) of the same thickness everywhere, flat fills only, no gradients, shading or shadows, skin left
> white. Fully transparent background, with no white border or sticker edge. PNG, *(canvas size from the tables)*,
> with the feet touching the bottom edge in the same place as the original.

**Check a matching pose by laying it over the base picture:** everything except the changed part should line up
exactly. If the face, body or anything being carried has shifted, ask again.

---

## 12. Quality checklist (reject and redraw if any answer is "no")

1. Put it next to `00-reference-sheet.png`. Does it look like the same artist drew it?
2. Is the outline pure black and the **same thickness** everywhere, including small details?
3. Are all fills flat and from the palette? No gradients, shading or extra colours?
4. Is the background fully transparent, with no ground shadow, frame or white sticker edge?
5. Do people have faces (eyes, nose line, smile), and do the cast members look like themselves (section 3)?
6. Is orange used for the Qyka person or the one important thing, not everywhere?
7. Is there any text that wasn't asked for, a real brand or a logo? (There must not be.)
8. At 36 px (food and icons) and at 120 px (scenes), is it still clear what it is?
9. Hero layers: is it the exact canvas size, and is a standing adult about 900 px tall?
10. Is the file name exactly as listed?

---

## 13. Delivery

- One folder, `qyka-illustrations/`, with subfolders `hero/`, `scenes/`, `objects/`, `food/`.
- File names exactly as in the tables (PNG). We convert them to WebP and make the night copies ourselves.
- Also deliver a single contact sheet (`contact-sheet.png`) of everything on white, so the set can be checked side by
  side before it goes into the website and apps.

# Shop build plans

All five section shops are built: the bookstore, the electronics shop, the café, the net café and
the gym. These were the plans for the section shops, in the order you walk past them: electronics, café, net café, gym. Each one is built the way the bookstore was:
a detailed room from the kit (`src/scenes/kit.ts`), a camera spot inside, two glowing hotspots,
and something that comes to you and opens with real HTML laid over it.

## How to read the coordinates

All positions are in room space, the same as `src/scenes/interiors/`:

- The opening is at x = 0, facing the lane (+x). The back wall is at x = -4.2.
- The side walls are at z = ±3.6. Looking in from the lane, **+z is your left**.
- The floor is at y = 0.02 and the ceiling at y = 3.0.

Camera spots are first guesses. Each one gets tuned in the browser, as the bookstore's was
(its first spot had the table lamps in front of the favourites shelf).

**Bookstore, changed after the planning board (Dec 2026):** the favourites book now stands on a
brass rest at the front edge of the table of picks (not in a gap on the back case); the camera's
look moved to (-3.85, 1.05, 1.5) so it and the own-works stand both fit a phone's view.

---

## 0. Groundwork (before the first new shop)

**Status: done.** The café added `card` and a `menu` layout (a chalkboard) and a `steam` cue; the
net café added `launcher` and `plaque` and the `keys` / `chime` / `clink` cues; the gym added
`timeline` and `log`, the `clank` / `thud` cues, and **toys** (`ShopVisit.toys`: something with no
glow and no page that you can knock about, like the heavy bag; visit.ts gives it a pointer and
calls its `poke`). As built: hotspots take `fly: { item, out }` or
`approach: { surface }` (no separate `view`: the camera works out where to stand from the
surface's corners); anything that flies implements `Reveal` in `interiors/shared.ts`; content is
built per layout in `src/pages.ts`. Everything you click into is **English only** (the user's
call: most visitors don't read Chinese): hotspots have no `zh` label, and the pages have no
Chinese line over the title. Chinese stays in the scenery (signs, tags, menus).

These are shared changes the four shops need. None of them change how the bookstore looks.

1. **Split `interiors.ts`.** It is ~1,100 lines with one shop. Move it to `src/scenes/interiors/`:
   `shared.ts` (types, `glowMesh`, `hitBox`, `canvasTexture`), `books.ts`, then one file per shop.
2. **Two ways to reveal something.** Today every hotspot flies a book to you. Add a `mode`:
   - `fly` (as now): an object leaves its place, comes to the camera and opens.
   - `approach`: the camera moves up to a surface (a monitor, a wall board) and the HTML is laid
     over that surface. This needs a `view: { eye, look }` and the surface's four corners.
3. **Generalise the book.** The visitor only needs an object with a root, an `open` amount
   (0..1), its size when shown, and the corners to lay HTML over. `Book` already has all of
   that. New objects (a card, a phone, a trophy) implement the same shape.
4. **Page layouts.** The reader has one layout today (a two-page spread). Add:
   - `card`: one portrait index card;
   - `screen`: a 16:9 window, laid over a monitor;
   - `phone`: a tall rounded screen;
   - `plaque`: a panel beside a trophy.
5. **Coming in through the door.** Electronics, net café and gym have glass fronts with a door
   gap at z between -0.8 and 0.8. The camera path gets an optional `via` point in that gap, so
   it walks through the door instead of through the glass.
6. **Turn off the stand-in rooms.** `shops3d.ts` still builds each kind's old contents (the
   `if (kind === 'cafe')` blocks and so on). Skip those once a kind is furnished, as was done for
   the bookstore. The shopfront (pilasters, sign, awning, glass, A-frame board) stays.
7. **Content files.** One data file per shop in `src/data/`, like `shelf.ts`, with placeholders
   until you fill them in (fields listed under each shop).
8. **No rain indoors.** This already works for any shop that has a visit.

**Budget per shop**, using the bookstore as a guide:
- about 40k triangles and about 25 meshes after merging;
- one 1024² atlas (the atlas throws "atlas full" if it overflows).

Measure draw calls and triangles at each shop's stop before and after.

---

## 1. Electronics (shop-3, right side of the lane): "My desk and electronics setup"

**Status: built** (`src/scenes/interiors/electronics.ts`, the phone in `src/scenes/phone.ts`).
Where it ended up differing from the plan below:
- The desk sits at (-2.5, z -0.6) and the bench is centred at x -3.05, so that both hotspots fit
  on a phone screen from one camera spot. Eye (-0.4, 1.62, 0.6), look (-3.18, 1.15, -1.53), via
  (0.35, 1.6, 0.15).
- The chair is at the desk's left end, swung round, so it doesn't block the monitor or the bench.
- The ceiling is painted dark: a pale one right over the room's light blew out and bloomed over
  phone-width views. Ceiling panels and strips stay under the bloom threshold (they glared from
  the lane).
- The glow frames: round the monitor and speakers, and round the bench top and pegboard.
- No solder smoke (it couldn't be seen against the white pegboard from where you stand), and the
  opened phone on the mat is set dressing beside the real one, not put back together.
- Content still to fill in: `DESK` and `DEVICES` in `src/data/setup.ts`. The intros in
  `src/pages.ts` ("What I work and play at, piece by piece." / "The electronics I use every
  day.") are placeholders.
- On a phone, the desk's monitor page is small (about 320 × 180 px), its list scrolls.

A Causeway Bay repair shop (電腦 · 手機 · 即日維修): cool white light, white walls and a glass
front. Your desk is set up at the centre like a museum piece, and the repair bench is along the
side.

### The room

- **Back wall: a wall of screens.** About 12 monitors and TVs of mixed sizes on black shelving,
  in place of today's even grid. They show calm pictures from the atlas (wallpapers, a weather
  app, a clock, a test card), and change one at a time every few seconds.
- **Centre left: the showcase desk** (hotspot 1). A replica of your desk on a low plinth at about
  (-2.3, z 1.2), facing the door:
  - a walnut desktop on black legs;
  - the monitor or monitors on an arm, with the screen lit;
  - a keyboard with real keycaps;
  - mouse, desk mat, speakers, headphones on a stand, a light bar, a laptop on a stand;
  - a mug, a plant, and a cable tray;
  - a proper office chair.

  It also gets two rope stanchions in front, small product tags on stands, and track spotlights
  faked as light pools.
- **Right wall: the repair bench** (hotspot 2). A long bench with:
  - a pegboard of tools (screwdrivers, tweezers, spudgers);
  - a soldering station whose tip glows, with a thin wisp of smoke;
  - a ring-light magnifier;
  - a phone opened up on an anti-static mat;
  - a multi-drawer parts cabinet with labels;
  - a multimeter and solder spools;
  - a stack of devices with paper repair tickets.
- **By the door:** a glass counter with phones and watches under it, a till, and a 即日維修 /
  SAME DAY REPAIR sign. Cables and accessories in blister packs hang on slatwall on the left wall.
- **Light:** cool white (0xf2f8ff), with warm light pools from the spots on the desk.

### Going in

Enter through the door gap (`via` about (0.4, 1.6, 0)). Eye about (-0.4, 1.62, 0.3), looking
toward (-3.4, 1.2, -0.8): the desk is ahead to the left and the bench along the right.

### Hotspots

1. **My desk setup** (`approach`). The camera sits down at the desk, at seated eye height, facing
   the monitor. The monitor's screen becomes a `screen` page: a desktop-style window listing the
   setup by category (Display, Input, Audio, Computer, Desk), each item with its name and a line
   on why you chose it.
   - *Later:* hovering an item could light up that object on the desk.
2. **My electronics** (`fly`). The opened phone on the bench gets put back together, lifts off
   the mat and comes to you, and its screen wakes. It becomes a `phone` page: an app-like list of
   your devices (name, what you use it for, since when).

### Content file: `src/data/setup.ts`

- `DESK`: `{ category, name, note?, link? }[]`
- `DEVICES`: `{ name, kind, since?, note?, link? }[]`

### Sound

- A soft keyboard tap when the camera sits down at the desk.
- A phone unlock click when its screen wakes.

---

## 2. Café (shop-2, left side): "My favorite orders and recipes"

**Status: built** (`src/scenes/interiors/cafe.ts`, the index card in `src/scenes/card.ts`).
The user changed the brief: a **western coffee shop** (a neighbourhood café, or a Starbucks-like
chain without any real brand), not the Hong Kong café with 鴛鴦 first planned. Nothing in it
copies a real logo or name; the sign over the door stays 咖啡 / CAFÉ and the tagline is now
"Espresso bar · Fresh bakes · Open late".

### The room as built

- **Back: the espresso bar.** A walnut back bar with a steel top along the back wall (fridges
  below, a tile band above), and a front counter with its customer face at x -2.1, running from
  z -0.65 to 2.95: oak slats, a green kick, a marble top. On the bar:
  - a two-group espresso machine with gauges, steam wands, lit keypads and cups on the warmer;
  - two grinders, a knock box, a gooseneck kettle on a scale, a pour-over stand, milk jugs, cup
    stacks, a blender and a syrup rack;
  - on the counter: a tilted tablet till, a card reader, a tip jar, a biscotti jar, a vase, and a
    pick-up ledge at the far end with a lit "PICK UP" sign and drinks waiting.
- **Above the bar: three chalk menu boards** (BAKERY / ESPRESSO / BREW BAR, with prices and chalk
  drawings), each with a brass picture light, an "open late" neon with a moon, and two shelves of
  mugs, jars, bags of beans and a pothos.
- **The pastry case**, at the near end of the counter (z -0.65 to 0.6), lit warm, three shelves:
  croissants, pain au chocolat, scones, muffins, cinnamon rolls, cookies, a cake with slices cut
  out, a banana loaf, with price tags, and a cake dome on top.
- **Back right corner: milk and sugar.** A cabinet with carafes, a sugar caddy, stirrers, a water
  jar and glasses, and above it the **community board** (cork, at back-wall z -1.95, y 1.62):
  flyers, polaroids and index cards. One card is the recipes hotspot.
- **Right wall:** plaster over a green wainscot, a leather banquette with cushions and two tables
  with bentwood chairs, shelves of beans, mugs and tumblers to take home, a print, the restroom
  door and a clock ("NIGHT OWL") that shows the real time.
- **Middle:** a two-top with bentwood chairs, cups with steam, a croissant and a laptop.
- **Left wall (brick): a lounge corner.** A rug, two armchairs, a coffee table, a floor lamp and
  two prints.
- **Front right:** a fig tree. Outside: an A-frame chalkboard.
- **Light:** warm pendants over the tables, a herringbone oak floor, a green back wall. The
  ceiling is dark and unlit: a lit one picked up a warm glare patch that filled the top of a phone
  screen.
- **Moving bits:** steam from cups (soft scrolling planes that face you), and the clock's hands.
- Budget: 38 meshes, about 32k triangles.

### Going in

No glass, so no `via`. Eye (0.75, 1.62, 0.6), looking at (-4.2, 1.5, -0.37): the menu boards
ahead, the community board to the right of the bar. Both hotspots fit on a phone screen from here.

### Hotspots (as built, differing from the first plan)

1. **My favourite orders** (`approach`, not a flying ticket). The camera goes up to the middle
   menu board and a `menu` page is laid over it: a chalkboard, each order on one line with dotted
   leaders to where, and how you take it underneath. A milk-steam hiss plays as you go.
2. **My recipes** (`fly`). One index card unpins from the community board (with its push pin),
   flies to you and turns over. Its back is a `card` page: a ruled index card with the title
   handwritten across the top, then serves and time, "You'll need", "Method" and a note. With
   more than one recipe it gets ‹ n / N › to page through them.

On a phone (375 × 812) both pages fit: the board is about 323 × 360 px, the card about 324 × 483,
text about 12.5 px.

### Content file: `src/data/cafe.ts`

Both lists are empty, so the pages say they're still being written up. Fill in:

- `ORDERS`: `{ drink, where?, how?, note? }[]`
- `RECIPES`: `{ title, serves?, time?, ingredients: string[], steps: string[], note? }[]`

The intros in `src/pages.ts` ("What I always end up ordering, and how I take it." / "Things I
cook and bake, one to a card.") are placeholders.

### Sound

- `steam`: a milk-steam hiss as you go up to the board.
- Paper sliding as the card comes off, and turning as it opens.

---

## 3. Net café (shop-4, right side): "A compilation of my gaming achievements"

**Status: done** (`src/scenes/interiors/netcafe.ts`, the trophy in `src/scenes/trophy.ts`, content
in `src/data/games.ts`, the `launcher` and `plaque` layouts). Checked in the browser on desktop
and at phone width (375 × 812), with both pages filled and empty; about 42 meshes and 33k
triangles for the whole shop. Where it differs from the plan:
- The featured pod is on the **back wall** (right of the trophy wall, room z -0.45..-2.05), not
  the second booth on the right, so both hotspots fit on a phone screen from the door.
- Booths: four on the right wall, two on the left (the front desk and drinks fridge take the rest).
- Eye (-0.3, 1.6, 0.3), look (-4.2, 1.32, -0.08), via (0.35, 1.6, 0.1). On a phone the VIP
  screen is fully in view and the trophy wall's left bay is cut off at the edge (the two don't
  both fit from the door; the trophy itself, in the middle bay, does).
- The trophy page comes out beside the trophy on a wide screen and under it on a tall one.
- On a short screen the launcher drops its tab bar, intro and stats and keeps the list.
- **Changed after the planning board (Dec 2026):** the VIP screen shows **clips**, not
  achievements. The hotspot is `clips` ("My clips"); the launcher opens on its Clips tab, a grid of
  highlight tiles from `CLIPS` in `src/data/games.ts` (placeholder tiles while it's empty). The
  painted 3D screen shows the same grid.

A 24-hour Hong Kong net café and esports room (網吧): dark walls, red neon, RGB glow under the
desks. Glass front.

### The room

- **Booths along both side walls,** with dividers: four on the right, three on the left (the
  front desk takes the first left-hand place). In each booth:
  - a gaming monitor showing a varied game-like scene from the atlas;
  - an RGB keyboard with underglow, and a headset on a hook;
  - energy drink cans and a cup noodle;
  - a proper gaming chair: winged back, armrests, a five-star base.
- **Featured booth** (hotspot 1). One booth is the VIP pod: a big curved monitor, a lit
  nameplate, and a red rim light.
- **Back wall: the trophy wall** (hotspot 2):
  - lit shelves of trophies and hanging medals;
  - framed certificates;
  - an LED backlight;
  - a neon 名人堂 / HALL OF FAME sign, replacing today's ONLINE 24H.
- **By the door, on the left: the front desk** with:
  - a membership card reader;
  - a lit price board (時租 hourly rates);
  - a snack fridge with cans;
  - a cup noodle shelf and a hot-water dispenser.
- **Light:** dim red/magenta, with monitor glow pooled on the desks and RGB strips (cheap glow
  boxes).

### Going in

Through the door gap. Eye in the aisle about (-0.4, 1.6, 0), looking down it to the trophy wall:
booths on both sides, with the featured booth chosen so it's in view (probably the second on
the right).

### Hotspots

1. **My achievements** (`approach`). The camera sits down in the featured booth. The curved
   monitor becomes a `screen` page styled as a game launcher's achievements screen: games with
   badges, completion %, rank, hours, and a few screenshots.
2. **Trophies** (`fly`). A trophy lifts off its shelf, comes to you and turns slowly. A `plaque`
   page opens beside it with your titles and placings (event, result, date).

### Content file: `src/data/games.ts`

- `GAMES`: `{ title, platform?, hours?, completion?, rank?, badges?: string[], note? }[]`
- `TROPHIES`: `{ event, result, date?, note?, link? }[]`

### Sound

- An "achievement unlocked" two-note chime when the screen opens.
- Faint keyboard clatter while you're inside.

---

## 4. Gym (shop-5, left side): "Training journey"

**Status: done** (`src/scenes/interiors/gym.ts`, content in `src/data/training.ts`, the
`timeline` and `log` layouts, `clank` / `thud` cues, and toys). Checked in the browser on desktop
and at phone width, with both pages filled and empty, and the bag clicked; about 41 meshes and
10k triangles for the whole shop.

A 24/7 gym: dark walls, a black rubber floor flecked grey, lime branding, cool white strips
overhead (kept dim), and a satin mirror along the back wall with a lime line over it. Glass front.

### The room as built

- **Middle: the lifting platform** (2.4 m square at (-2.85, 0.55); oak planks down the middle,
  rubber either side):
  - a black power rack: holes up the front uprights, lime J-hooks, safety arms, a pull-up bar
    across the front, plate horns on the back uprights with green, black, red/blue and white
    plates stored on them, and a leather belt hung on a peg;
  - a bar on the hooks loaded with red, blue and yellow bumpers and lime collars;
  - a bucket of chalk at the side, chalk dust on the floor.
- **The plyo box** (hotspot 2) at (-2.1, -1.05), stencilled 24 and 20, with the training log
  lying on top.
- **Right of it: the heavy bag** (a toy, below) from a ceiling bracket at (-2.85, -1.55).
- **Along the mirror:** a two-tier dumbbell rack (hex dumbbells in pairs, heavier on the bottom
  tier), a flat bench with red boxing gloves on it, and a RE-RACK YOUR WEIGHTS / 用完請放回原位
  sign. Over the platform, the **round timer**: red seven-segment digits counting a 3:00 round,
  then a 1:00 rest, with work and rest lamps.
- **Left wall: the journey wall** (hotspot 1): a whiteboard with a hand-drawn chart (the line
  climbing, a dip circled "injury", the goal dashed across the top), sticky notes and magnets;
  six polaroids clipped to a string above it; the members' PR BOARD (會員個人紀錄) chalkboard
  nearer the window.
- **Two treadmills** by the window, runners facing the street.
- **Right wall:** the lime stripe and the 24/7 FITNESS / 24小時健身室 mark up high; lockers by
  the door, a water fountain with a bottle filler, a rower.
- **The plant** outside the glass, by the door.
- **Light:** cool white (0xf2f8ff, 10), from over the platform.

### Going in

Through the door gap (via (-0.15, 1.62, -0.35)) to the front right corner: eye (-0.5, 1.65,
-2.3), looking across the room to the back left, look (-3.15, 1.11, 1.21). The journey board is
on the left, the rack in the middle, the plyo box nearer on the right. Both hotspots fit on a
phone screen from there; the bag is out of frame on a phone and at the right edge on desktop.

### Hotspots (as built)

1. **My training journey** (`approach`). The camera walks up to the board and a `timeline` page
   lies over it: the title in marker, then each milestone down a lime line, its date in red to
   the left, a note, and a photo if there is one.
2. **My lifts** (`fly`). The log (a black spiral notebook, using `Book`) lifts off the plyo box
   and opens as a `log` spread on squared paper, punched down the middle: personal records on
   the left (lift, weight in blue pen, date), the programme on the right (day, focus, lifts).
   The glow is round the top of the box, since the book covered most of a glow its own size.

### The heavy bag (a toy)

No glow and no page; the pointer changes over it. Click it and it swings away from you (a damped
pendulum both ways, plus a twist on its swivel) and settles, with a thud and a jingle of chain.

### Content file: `src/data/training.ts`

- `MILESTONES`: `{ date, title, note?, photo? }[]`, oldest first.
- `PRS`: `{ lift, weight, date? }[]`
- `PROGRAMME`: `{ day, focus, lifts: string[] }[]`

### Sound

- A plate clank when the log comes off the box, the book's own open and shut sounds after that.
- A thud for the bag.

---

## Order of work and checks

1. Groundwork (section 0), with the bookstore re-checked afterwards to confirm nothing changed.
2. Electronics, café, net café, gym, one at a time. For each:
   - build the room;
   - screenshot it from the lane;
   - go in and tune the camera spot;
   - add the hotspots and reveals.
3. Check every shop in the browser:
   - mouse: open, close beside the item, Esc twice, Back to the street, and scroll to leave;
   - phone width: the item and its page fit, and the text is readable;
   - draw calls and triangles at its stop.
4. At the end, decide whether phones need a lighter version of the rooms (for example, no
   keycaps or bumper-plate detail on the low tier).

## What only you can fill in

The rooms and animations don't need any of this, and placeholders will stand in until you
provide it:

- **Electronics:** your actual desk items and devices.
- **Café:** your favourite orders, and the recipes.
- **Net café:** clips, and any tournament results.
- **Gym:** training milestones, PRs and your programme.
- **Photos:** any you'd like on the polaroids, screenshots or milestones. Images would go in
  `public/img/`.

# Dominion

A fast real-time conquest game in the browser. Pick an era and a country, then conquer the world. Plain HTML, CSS and JavaScript: no install, no server.

## Run it

Double-click `index.html`. Or serve the folder (run this **inside** the game folder):

```bash
python3 -m http.server 8000 --bind 127.0.0.1
```

Then open http://localhost:8000.

## How to play

| Do this | What happens |
|---|---|
| Tap empty land | Your troops claim it |
| Tap a country, building or ship | A small tag with icons and numbers |
| Tap enemy land (at war) | Attack there |
| Double tap anything (or right-click, or long press) | Round icon menu for that country, building or water |
| Hammer button (bottom) | Build toolbar: City, Factory, Port, Airbase, Defense Post, Warship. Tap an icon, then tap your land (or water for a warship) |
| People button (top) | Army panel: troops at home and regrowth, stance (defend, balanced, attack), a home reserve, every front with reinforce and recall |
| Flask button (top) | Tech tree: five branches, tier 2 needs tier 1, plus the one-time war tech unlocks |
| `[` and `]` | Fewer or more troops per attack |
| Disk button (top) | Saves: slots, load, rename, delete, export and import JSON |
| Speed buttons | Pause, 1x, 2x, 4x, 8x (keys: Space, 1 to 4) |
| D key | Debug overlay: every tap, double tap and what it hit |
| Escape | Closes the newest menu or panel |

**Round menu** (icons only, hover for a name). It closes on Escape, on its X, or on a tap anywhere else.

| Target | Icons |
|---|---|
| Neutral country | handshake (ally), coin (trade), swords (declare war) |
| Ally | broken handshake (cancel alliance), coin or crossed coin (trade), swords (war, asks a confirm tap) |
| Enemy | swords (attack methods), crown (Annex, locked until 100% control), white flag (ask for peace) |
| Your land | hammer (build), lightning (auto attack), flask (tech) |
| Your building | arrow (upgrade), info |
| Water | ship (buy a warship here) |

**Attack methods.** The swords open a second row: Ground, Air, Drones, Cyber, Naval. Combine and switch any time. Locked ones are grey with a lock; unlock them once in the Tech panel (names fit the era, such as Fire Catapults in Ancient and Stealth Bombers in Modern). Air needs an Airbase, Naval needs a Port and a warship.

**Control and Annex.** Each enemy at war with you shows a control ring on the map and a % in the war bar. Taking its land, cities, ports, factories and capital raises it; cities and the capital count most. At 100% the crown lights up: tap it to annex the whole country (flag flip and gold bonus). Taking a capital alone no longer takes the country. A peace (white flag, no terms) ends the war and control fades.

**Win** when every other country is annexed or gone.

## Balance and tests

Every number is in `js/config.js`.

```bash
node tests/sim.js all 20 easy 20      # scripted game in every era, no browser
npm install jsdom && node tests/ui.js  # menus, taps, double taps, round-menu buttons, panels and placing in every era
```

## Credits

Modern borders: [Natural Earth](https://www.naturalearthdata.com/) (public domain). Historical borders: [historical-basemaps](https://github.com/aourednik/historical-basemaps) by André Ourednik (GPL-3.0); the files in `data/eras/` carry that licence.

## What changed in this version

**Look**
- **Design tokens:** every colour, font, spacing step, corner radius, shadow, easing and the map palette live in `css/theme.css`.
- **WebGL map:**
  - relief on the real mountain ranges, with biome colours and hillshade
  - an ocean that is darker offshore, with moving water, surf and a soft land shadow
  - owner colour as a 46% tint over the terrain, with thin smooth borders: gold for your frontier, red at war
  - without WebGL2 (or with `?nogl` in the URL), the old 2D map is used
- **Sprites:** top-down art for cities, factories (smoking), ports, airbases and star forts. Ships have wakes, trains have shadows.
- **Labels:** country names scale smoothly, fade in, never cover a bigger label and move off cities.
- **Panels:** frosted paper with grain, eased open and close, and hover, press and focus states on every button.

**Motion**
- **Camera:** time-based easing, and the map glides on after a fast drag.
- **Fronts:** captured land soaks in with a short glow instead of flipping square by square.
- **Vehicles and counters:** ships and trains turn smoothly and ships roll a little. Top-bar numbers count up or down.

**Realism**
- **Population and money:** troops follow population density and gold follows GDP, so Germany or Bengal are strong and Siberia is cheap but thin.
- **Mountains:** attacks cost up to 3.2x more on high ground.
- **Overstretch:** big AI empires get fewer troops from land far from their capital, as you already did.

**Control**
- **Army panel:** stance, home reserve, and per-front reinforce and recall.
- **Tech tree:** prerequisites, with effects shown as numbers.

## Assumptions

- **Control formula:** 30% from land (taking half of what they had at the start of the war counts as all of it) and 70% from the buildings and capital they had when the war began, by weight: capital 30, city 12, port 5, factory 5, airbase 3, defense 2. Land other countries take from your enemy does not count for you.
- **Capitals:** when you take an enemy capital, its government moves inland and the war goes on. If an AI takes your capital, you still lose. Between two AIs, a fallen capital still ends their war, and scraps still merge into the winner.
- **Ground push** keeps 45% of your troops at home, so turning it on cannot empty your country.
- **Naval assault** seizes a port with the shore around it (radius 4) once your ships sit next to it unopposed for 10 s (5 s with the battleship-tier unlock).
- **Flags** are flag icons in the country's colour.
- **Terrain** has no real elevation data: relief is procedural, anchored to the real mountain ranges, deserts and rainforests.
- **Recall** brings 85% of an attack's troops home; the rest are lost on the way back.

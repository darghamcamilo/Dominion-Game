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
| Flask button (top) | Tech panel: upgrades and the one-time war tech unlocks |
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

1. **Double tap fixed.** Custom pointer detection: two taps within 300 ms and 20 px, ignored if the pointer moved enough to pan. Mouse and touch. Every tap is hit tested (country, building, ship, water). Right-click and long press also open the menu. A ripple marks each tap, and the D key shows a debug log.
2. **Menus close.** The round menu closes on outside tap, Escape or its X. The build toolbar and tech panel have toggle buttons and remember open or closed between sessions.
3. **Saves.** Multiple slots showing era, country, time saved and world %. Autosave every 60 s into its own slot plus a Save button. Load, delete (two taps), rename, export and import JSON. IndexedDB, with localStorage as fallback. A load restores land, troops, gold, buildings, ships, trade routes, alliances, wars, war methods, control, tech and speed.
4. **Diplomacy is Alliance, Trade and War only.** Gifts, embargoes, sending troops and the other options are gone. The player's trade routes have no limit.
5. **Visible trade.** Owner-coloured trade boats sail along real water paths. Land-connected partners get rail lines with trains, and factories run trains to your cities. More routes means more vehicles and more gold. Zoomed out, vehicles draw as batched dots.
6. **Buildings:** City, Factory, Port, Airbase, Defense Post. Each costs more the more of that type you own, can be upgraded, shows an owner-coloured icon, and is captured with its tile.
7. **Warships.** Buy one on any water tile (needs a port), tap it then tap water to move it. It fights on its own, captures enemy trade ships (cargo gold to you, their route cut for 60 s), blockades enemy ports and shells coastal buildings.
8. **War methods.** Ground, Air, Drones, Cyber, Naval, each with its own map effect and game effect.
9. **Control % and Annex** replace capital annexing and every other way to take a country.

## Assumptions

- **Control formula:** 30% from land (taking half of what they had at the start of the war counts as all of it) and 70% from the buildings and capital they had when the war began, by weight: capital 30, city 12, port 5, factory 5, airbase 3, defense 2. Land other countries take from your enemy does not count for you.
- **Capitals:** when you take an enemy capital, its government moves inland and the war goes on. If an AI takes your capital, you still lose. Between two AIs, a fallen capital still ends their war, and scraps still merge into the winner.
- **Ground push** keeps 45% of your troops at home, so turning it on cannot empty your country.
- **Naval assault** seizes a port with the shore around it (radius 4) once your ships sit next to it unopposed for 10 s (5 s with the battleship-tier unlock).
- **Flags** are flag icons in the country's colour.

# Dominion

A single-player grand strategy game that runs in the browser. Pick a real country in one of seven eras and rule it in real time, with pause and three speeds. Grow the economy, make deals, fight wars on land and sea, research technology and outlast the AI.

No build step, no backend, no install. Everything is plain HTML, CSS and JavaScript.

## Running it

Option 1: double-click `index.html`. It works straight from `file://` because the game uses plain script tags, not ES modules.

Option 2: serve the folder, which some browsers prefer for localStorage:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

Tested in Chromium. Any current desktop browser should work. It is not designed for phones.

## Look

- **Design tokens:** every colour, font (Inter, with Cinzel for titles), spacing step, corner radius, shadow, easing and the map palette live in `css/theme.css`.
- **Map:** a WebGL layer draws the ground and the sea under the countries:
  - relief on the real mountain ranges, deserts and rainforests (procedural, there is no elevation data), with hillshade and fine texture
  - an ocean that is darker offshore, with moving water, surf and a soft land shadow
  - countries as a see-through tint, so the terrain shows, with a thin coastline and thin borders
- **Fallback:** add `?nogl` to the URL (or use a browser without WebGL2) to get the classic flat map.
- **Motion:** the camera eases when you zoom or jump to a country and glides on after a fast drag. Panels slide in, tab content fades in, and buttons all share the same hover, press and focus states.

## Controls

| Input | Action |
|---|---|
| Space | Pause / resume |
| 1, 2, 3 | Speed 1x, 2x, 4x (1x = one day per second) |
| Mouse wheel / drag | Zoom and pan the map |
| Click a country | Country panel (stats, diplomacy, war, navy, tech) |
| Click your fleet, then a sea zone | Move order |
| Esc | Close a dialog |
| Gear button (top bar) | Save, load, victory goals, quit to title |

## Eras

| Era | Start | Notes |
|---|---|---|
| Age of the Khans | 1206 | Horse archers, siege engines, no real navies outside a few coasts |
| Age of Conquistadors | 1519 | Carracks and galleons, colonisation of the Americas |
| Napoleonic Wars | 1805 | Ships of the line, line infantry, coalitions |
| The Great War | 1914 | Dreadnoughts, U-boats, trenches; Suez and Panama open |
| World War II | 1939 | Carriers, armour, strategic bombing |
| The Cold War | 1962 | NATO and Warsaw Pact blocs, nuclear-era tech names |
| Modern Day | 2026 | Drones and cyber branch, real 2020s data |

Each era has its own map borders, countries, governments, ship classes, tech names and starting wars.

## What to test, phase by phase

**Phase 1: map and economy**
1. Pick an era, then a country on the selection screen.
2. Check the top bar: treasury, income per day, stability and date.
3. Try pause, 1x, 2x and 4x. The date should advance at the right speed.
4. Click any country. The panel shows population, GDP, army, resources and coast or landlocked.
5. Open the Economy breakdown and check that income minus expenses matches the treasury change.

**Phase 2: governments, trade and diplomacy**
1. Change your government. Stability drops and income, tech speed and ally willingness change.
2. Open a trade deal with a neighbour (land route) and with a far country (sea route).
3. Set a tariff, then an embargo, and watch income and relations move.
4. Propose an alliance, a defensive pact or a non-aggression pact. Weak relations or a hostile government should get a refusal with a reason.
5. Break a deal and watch your reputation drop with everyone.

**Phase 3: war**
1. Declare war with a casus belli, then try one without. Without one you lose stability and reputation.
2. In the War Room, set a strategy on each front (Blitz, Defensive Hold, Attrition, Naval Blockade, Guerrilla, All-Out Offensive).
3. Read the battle log. Each line explains troops, tech, terrain, supply, morale and the strategy matchup.
4. Push warscore up, then offer peace: annex, reparations, vassal or white peace.
5. After annexing, check for the one-time payout and the new regions' income.

**Phase 4: navy**
1. Play the UK in World War II and open the Admiralty tab.
2. Build destroyers, cruisers, submarines and carriers (carriers need the right naval tech). Landlocked countries and countries without ports cannot build.
3. Move a fleet to a sea zone and set it to patrol, raid or hold.
4. Watch Germany's surface fleet shelter in port while U-boats raid distant lanes.
5. Check that a blockade cuts the enemy's sea trade and adds warscore.
6. Look at the chokepoints list (Suez, Panama, Hormuz, Malacca, Gibraltar) and who controls each.
7. Launch an amphibious invasion on a coastal front. Sea control makes it much easier.

**Phase 5: technology**
1. Open the Tech tab and switch between Land, Naval, Air (or the era's name for it) and Drones/Cyber.
2. Start a project. It is paid upfront and takes time. Only one runs at a time.
3. Check that locked techs show their prerequisite, and that a tech many rich countries already know is cheaper.
4. Compare a small country's cost with a big one's. The price scales with the economy.
5. In a war, a big tech gap should let the smaller side hold against more troops.

**Phase 6: AI, events, victory and saving**
1. Run Napoleonic or Khans at 4x for a few years. AI countries start their own wars, sign pacts and trade.
2. Events (coups, famines, trade booms, border incidents, rebellions, breakthroughs, scandals) pause the game and offer choices.
3. Your own country panel shows the victory goals (share of world GDP and of land) and your progress.
4. Open the menu, save to a slot, quit to the title, then use Continue or load the slot.
5. Reach a goal and hold it for 180 days to win, then choose "Keep playing" for sandbox.

## Balance

Every balance number is in `js/config.js`: economy, stability, governments, war, navy, tech, AI, events and victory. Change a number and reload.

## Project layout

```
index.html          page shell and script order
css/style.css       all styling
data/countries.js   modern country stats
data/eras.js        era definitions (governments, ships, tech names, starting wars)
data/eras/*.js      per-era map borders, built by tools/build_eras.js
data/seazones.js    sea zones, links and chokepoints
js/config.js        every balance number
js/game.js          core state, daily and monthly ticks, hooks
js/map.js           canvas map, zoom, pan, fleets
js/ui.js            panels, tabs, modals, top bar
js/government.js    governments and stability
js/diplomacy.js     relations, pacts, reputation
js/trade.js         trade routes, tariffs, embargoes
js/war.js           wars, fronts, battles, peace
js/warroom.js       War Room tab
js/colonize.js      colonisation of unclaimed land
js/navy.js          ships, sea control, blockades, raiding, naval battles
js/admiralty.js     Admiralty tab and fleet orders
js/tech.js          research and the tech tree tab
js/ai.js            AI personalities and decisions
js/events.js        random events
js/save.js          save/load, victory, game menu
js/main.js          title screen and era loading
tools/              scripts that build the era maps
```

## Rebuilding the era maps

The files in `data/eras/` are generated. You only need this if you change the borders.

```bash
node tools/build_eras.js <natural-earth-110m-countries.geojson> <historical-basemaps-geojson-dir>
```

## Credits and licences

- Modern borders: [Natural Earth](https://www.naturalearthdata.com/), public domain.
- Historical borders: [historical-basemaps](https://github.com/aourednik/historical-basemaps) by André Ourednik, GPL-3.0. The derived files in `data/eras/` carry that licence.

## Assumptions

Decisions made without asking, as the brief requested.

**Data**
- Stats are estimates. Modern figures are rounded from 2023 to 2025 public sources (IMF GDP, World Bank population, IISS-style troop counts). Historical figures are scaled guesses from Maddison-style GDP estimates and period histories, so treat them as plausible, not precise.
- Map borders are simplified (110m Natural Earth, simplified historical polygons). Small states and islands are merged or left out where the source map lacks them.
- Resources (oil, food, metals) are 0 to 10 indexes, not tonnes.
- Money is in billions of the era's currency label, normalised so each era's world GDP feels comparable in play.

**Time and pace**
- One game day per second at 1x. Economy ticks daily; stability, events and victory checks run monthly.
- Wars are slow by design. A front moves a few percent a week and peace usually takes months, never days.

**Economy and government**
- Six governments with multipliers for income, stability, war weariness, tech speed, recruitment and ally willingness. Changing one costs a stability hit and a short transition.
- Trade value depends on both economies and the route. Sea routes can be blockaded or raided, land routes are cut by war.

**War**
- Fronts are abstract lines between neighbours (or landings across the sea), not unit-by-unit movement.
- Combat power = troops × tech multiplier × terrain × supply × morale × strategy matchup, with randomness. The tech multiplier grows faster than linearly, so numbers alone stop winning once the tech gap is large.
- Annexing gives a one-time payout plus the region's income. Full annexation needs warscore 75, 90% of their land occupied and at least 90 days of war; short of that you take reparations, a vassal or ceded regions.

**Navy**
- Ship classes are renamed per era (galleys and carracks early, carriers and SSNs late), but the five roles (transport, destroyer, cruiser, submarine, carrier) stay the same.
- Sea control is per zone, not per tile. Submarines count little for control but are strong at raiding and hard to detect.
- A fleet in port is a "fleet in being": it avoids battle but still blocks nothing.
- Chokepoints only exist once they are open historically (Suez from 1869, Panama from 1914). Whoever holds the land at a chokepoint can close it to enemies.

**Technology**
- Four branches with four tiers each, renamed per era (Land, Naval, Air or its era stand-in, Drones/Cyber or its era stand-in).
- Research is bought with money only and paid upfront. Cost scales with your economy so small states are not locked out, and it falls when much of the world already has the tech.
- Cancelling refunds half.

**AI**
- Four personalities: aggressive, trader, isolationist and opportunist. Famous powers have a hand-picked one per era; everyone else gets a fixed pseudo-random one, skewed more aggressive before 1900.
- AI thinks about each country every 30 days. War chance depends on personality, era (medieval eras are more warlike), stability, war weariness and a strength ratio.
- AI never declares more than six wars at once, and rests for two years after a war.

**Events and victory**
- The player sees events about five times as often as an average AI so the game stays lively. One event at a time.
- Default victory: 35% of world GDP or 35% of land, held for 180 days. If you already start near that, the goal rises to start + 8 points.
- Sandbox mode has no goal. You can switch to it after winning.

**Saves**
- localStorage only: one autosave every 180 game days and three manual slots. Clearing site data deletes saves.

**Known limits**
- No multiplayer.
- No unit micromanagement.
- The AI does not plan multi-step naval invasions as well as a human.
- The event log keeps the last 400 entries.

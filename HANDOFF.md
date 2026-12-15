# Handoff: Dominion rewrite

Read this first if you are picking up the work in a new session.

## State in one line

The rewrite is finished, tested and pushed on branch `claude/dominion-game` (draft PR #2 into `main`). Nothing is half-written. The open question is whether to merge PR #2 or play it first.

## Session 4 (Dec 15, 2026): icon-only UI, take over, annex, conquer the world

Camilo's spec this round: a double-tap round icon menu, no words in the game screen, easier conquest (troop-ratio speed, Take Over, capital annex, auto attack), mild size-scaled obstacles, win by eliminating everyone, 8x speed, and a 20 to 40 minute Easy conquest. All done. See the README "What changed" and "Assumptions" sections.

- **Engine (`js/game.js`):**
  - `annex()` flips a whole country on capital loss, only when the player wins or loses it. AI-vs-AI capital loss calls `capitalMoved()`.
  - Scrap merge in `setOwner`.
  - Troop-ratio front speed in `attackTick`, plus conscripts.
  - `takeOver` / `pushTakeover` / `takeoverTick`.
  - `betrayal` (sets `distrust`), `gift`, `sendTroopsTo`, `embargo`.
  - `farLoss` (player only), the late-game regrowth boost, and the player's Easy edge (`playerGrowth` / `playerStrength`).
  - `checkEnd` triggers on all others dead.
  - `event()` replaces text notes with map animations.
- **AI (`js/ai.js`):** `coalition()`, the distrust check in `decide`, and anti-player alliances in `diplomacy`.
- **UI:**
  - `js/ui.js`: the round menu (`radialButtons`), tag, bubbles, pings, icon top and bottom bars, and the victory screen.
  - `js/map.js`: double tap, touch-safe input, `effect()` / `drawEffects()` and the `Draw` helpers.
- **Tests:** `tests/ui.js` now taps, double taps and presses every round-menu button. Both tests pass.
- **Pacing:** use the scripted conqueror from session 4 (it lived in the scratchpad; easy to rebuild: auto attack plus take over the weakest neighbour). Big starts took about 8 to 16 game minutes for the script.

## Session 3 (Dec 15, 2026): desktop only, simpler

Camilo asked for three things after merging PR #2: remove the phone layout (desktop only), no requirement to start a war, and a simpler in-game UI. Done:

- **Desktop only:**
  - Removed the phone CSS, pinch zoom and double tap.
  - Input is now mouse only: left click acts, drag pans, scroll zooms, right click opens the menu, hover shows a tooltip.
- **No war requirement:**
  - Clicking (or boating to) any country that isn't your ally declares war automatically (`G.canAttack` returns `declare`, and `G.attack` calls `declareWar`).
  - The player has no truce after peace. AIs still respect the 60-second truce.
- **Simpler UI:**
  - The left sidebar, Diplomacy list, info card and double-tap menu are gone.
  - Tech and Menu are dropdowns in the top bar.
  - Country info is a hover tooltip.
  - The right-click menu has at most two buttons: Ally or Cancel alliance, Trade or Cancel trade, and Ask for peace at war.
  - Gift Gold, Send Troops and Embargo were deleted.
- **Tests:** `tests/ui.js` now uses `UI.click` / `UI.rightClick` / `pop`. Both tests pass. Playwright desktop check: no errors.

The goals list below is the original spec. Where it says tap, double tap, phone or sidebar, session 3 replaces it.

## Session 2 (Dec 15, 2026)

- Tests are now in the repo: `tests/sim.js` (Node rules sim, every era) and `tests/ui.js` (jsdom click-through of the whole UI, every era). Both pass.
- Late-game gold (old step 3): tech prices now scale with income (`income` seconds per tech in `js/config.js`), warship price growth 35% to 50%. In 30-minute sims unspent gold dropped from about 150K to 300K down to 20K to 60K, and the top tech is still unbought at 30 minutes.
- Still open: once all 8 techs are owned, gold builds up again. A real fix is one gold sink; not added because the spec says add one only if Camilo asks.

## Original goals for the rewrite (from Camilo)

Make it play almost like OpenFront.io: simple, fast, readable, fun in the first 30 seconds. When in doubt, delete a feature. Don't ask questions; decide and list changes. The details:

1. **New game flow**
   - Main menu with New Game.
   - The New Game screen picks:
     - era (Ancient, Napoleonic 1805, WW1, WW2, Cold War, Modern)
     - country, from a list or by tapping the map
     - number of AIs
     - difficulty (Easy is the default)
   - An era changes only the map, the countries, unit and ship names and art, and the top tech tier.
   - Start begins the game immediately.
2. **Core loop**
   - Real time with pause.
   - Territory drawn as coloured land.
   - Only troops and gold are always visible; both grow from land and population.
   - Tap neutral land to expand.
   - Old bars and panels are removed. Government is a cosmetic label with a small bonus.
   - The sidebar has 3 buttons: Diplomacy, Tech, Settings.
3. **Taps**
   - Single tap shows an info card: name, troops, gold, relation.
   - Double tap opens a context menu with only the actions that make sense:
     - Neutral: Ally, Trade, Declare War, Gift Gold
     - Allied: Cancel Alliance, Trade, Send Troops
     - Trading: Cancel Trade, Embargo
     - At war: Attack, Ask for Peace
   - AI proposals appear as toasts with Accept/Decline, at most 2 visible, and old ones expire.
4. **War**
   - Troop slider from 10% to 100%.
   - Tap enemy land to attack. The bigger troop ratio wins, with a small tech bonus.
   - Auto Attack toggle.
   - Boats sail across water automatically if you have a port.
   - Warships come from one button and defend the coast.
   - A war ends on capital loss or accepted peace.
   - A war bar shows your troops against the enemy's.
5. **Trade**
   - One tap creates a route that trade ships sail.
   - Longer routes pay more.
   - Warships can sink trade ships.
6. **Tech**
   - 6 to 8 era-named upgrades bought with gold, one effect each, no prerequisites.
   - Conquest gives gold.
7. **AI**
   - AIs behave like OpenFront bots and are imperfect.
   - On Easy they rarely attack and accept most offers.
   - A small country must survive the first 5 minutes with no input.
8. **UI**
   - Big buttons, phone and desktop, smooth zoom and pan, optional sounds.
   - Win by holding 60% of the map, or by being the last major country.

The deliverable is code, a README on running it, and a list of what was deleted and changed plus assumptions. The README has all of this.

## Done (all on the branch, commit d3f92b3)

- **Engine:**
  - `js/grid.js` holds the tile raster (about 146k land tiles) and water BFS.
  - `js/game.js` holds the rules: troops, gold, attacks, boats, warships, trade, diplomacy, capitals, surrender, victory.
- **AI:** `js/ai.js`, scaled by difficulty.
- **Map:** `js/map.js` draws the cached base and land mask, the territory raster, ships, labels, and handles mouse input.
- **UI:**
  - `js/ui.js`: top bar with Tech/Menu dropdowns, war bar, hover tooltip, right-click menu, proposals, toasts, slider.
  - `js/main.js`: main menu, New Game screen with live map preview, game loop.
- **Supporting files:**
  - `js/sound.js`: synthesized sounds with a toggle.
  - `css/style.css`: desktop layout.
- **Data:**
  - `data/eras.js` holds era names, units, ships, tech names and curated colours.
  - `data/eras/*.js` maps were rebuilt.
  - The new `ancient.js` comes from historical-basemaps `world_100.geojson`.
- **Removed:** about 15 old modules, the Khans and Conquest eras, save/load, events and sea zones.
- **Tests:**
  - Node headless sims for all eras (average tick about 1.5 ms, worst about 35 ms with every country active).
  - Scripted-player survival and win sims.
  - Playwright on desktop and iPhone 13: no page errors, about 60 fps.
  - The first session's test scripts were lost; session 2 added `tests/sim.js` and `tests/ui.js`.

## Next steps, in order

1. Camilo plays it, on Easy first, then decides on merging PR #2.
2. Collect his notes and tune `js/config.js`. Every balance number is there.
3. Late-game gold: partly fixed in session 2 (tech scales with income). If he still sees gold piling up, the next option is one gold sink if he asks (Gift Gold was deleted in session 3) (the spec said prefer deleting).
4. Optional, only if asked: bring back the Khans and Conquistador eras.
   - Add them to `ERAS` and `ERA_ORDER` in `data/eras.js`.
   - Add them to the `ERAS` list in `tools/build_eras.js` with sources `world_1200` and `world_1500`.
   - Rebuild the maps.

## Decisions and gotchas

- **Globals:** top-level `const G/UI/MapView/Sound` are NOT `window` properties. Use `typeof X !== 'undefined'`, never `window.X`. This bug once silently stopped territory repainting.
- **Troops away count:** troops away on attacks and boats count against the troop cap (`c.away`). Without that, AIs banked millions of troops.
- **Capitals:**
  - A lost capital ends the war, and the capital moves to the most interior tile.
  - An AI loser smaller than 0.4 times the winner surrenders all its land.
  - The player never surrenders.
- **AI vs the player:**
  - The player is protected for `protectSeconds`.
  - `playerWarGap` sets the minimum time between AI war declarations on the player.
  - On Easy and Normal, AIs don't pile on while you're already at war.
  - `playerShare` is the share of troops an AI commits against you.
- **Search budget:** expensive AI sea searches are limited to 1 per tick (`S.searches`). AI diplomacy slows when there are many AIs. This keeps frames smooth with 150+ AIs.
- **Rendering:**
  - The static layers (ocean, coasts, land mask) are cached and only re-rendered when the view changes.
  - The territory raster is composited through the mask each frame.
  - `resize()` returns early on no-op resizes, so camera moves don't get cancelled.
- **Map edges:** the map doesn't wrap at the date line.
- **Licence:** `data/eras/*.js` historical maps are GPL-3.0 (historical-basemaps).
- **Untracked leftover:** `/home/user/dominion` (outside the repo) is an old copy Camilo can delete.
- **Running locally:** run the server inside the repo folder, never from home. Use `python3 -m http.server 8000 --bind 127.0.0.1`.

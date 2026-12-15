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
| Tap a country | A small tag: flag, name, troops, gold, relation dot (green ally, grey neutral, red enemy) |
| Tap enemy land | Attack: your troops push in and capture it |
| Double tap a country (or right-click) | A round menu of icons around that spot |
| Bottom slider | How many of your troops each attack uses (10% to 100%) |
| Lightning button | Auto attack: your army keeps taking the weakest land next to you |
| Ship button | Build a warship (it guards your coast and sinks enemy boats and trade ships) |
| Speed buttons | Pause, 1x, 2x, 4x, 8x (keys: Space, 1 to 4) |
| Flask / gear | Tech upgrades / pause, sound, restart, main menu |

**Round menu.** Icons only; hover (or long press on touch) shows the name.

| Situation | Icons |
|---|---|
| Neutral | handshake (ally), coin (trade), crossed swords (declare war), gift |
| Allied | broken handshake (cancel alliance), coin (trade), arrow (send troops), swords (war, asks one confirm tap) |
| Trading | crossed coin (cancel trade), no-entry sign (embargo) |
| Enemy | swords (attack), crown (take over), white flag (ask for peace) |

Green means friendly, red hostile, gold money.

**Take over** (crown) sends your troops straight at that country's capital and keeps reinforcing until it falls or you tap the crown again.

**Capitals.** When a country's capital falls to you, the whole country becomes yours at once, with a flag flip and a gold bonus. If your capital falls, you lose.

**AI offers** (ally, trade, peace) pop up as bubbles above the country. Tap the check or the X. They vanish after 15 seconds.

**Win** when every other country is gone. The globe in the top bar shows how much of the world you hold.

## Eras

Ancient (100 AD), Napoleonic (1805), World War I, World War II, Cold War, Modern. Only the map, names, ship art and tech names change; the rules are the same.

## Balance and tests

Every number is in `js/config.js`.

```bash
node tests/sim.js all 20 easy 20      # scripted game in every era, no browser
npm install jsdom && node tests/ui.js  # clicks through menus, taps, double taps and every round-menu button in every era
```

## Credits

Modern borders: [Natural Earth](https://www.naturalearthdata.com/) (public domain). Historical borders: [historical-basemaps](https://github.com/aourednik/historical-basemaps) by André Ourednik (GPL-3.0); the files in `data/eras/` carry that licence.

## What changed in this version

- **Round icon menu** on double tap (and right-click), color coded, one tap per action, a confirm tap only for war on an ally. Gift, Send troops and Embargo are back as icons.
- **No words in the game screen.**
  - The top bar is icons and numbers: troops, gold, world control %, speed.
  - Tapping a country shows a tiny tag.
  - AI offers are bubbles on the map.
  - Events (war, peace, alliances, trade, conquests, sunk ships) are map animations.
  - Failed actions show an icon ping where you tapped.
  - The text toasts, tooltip and right-click word menu are gone.
- **Easier conquest:**
  - Front speed scales with your troop ratio (3x rolls through, close fights crawl).
  - Captured land adds troops at once.
  - New Take Over (crown) attack.
  - A capital that falls to you annexes the whole country, with a gold bonus.
  - Scraps of countries (under 12 tiles or 3% of their start) are annexed automatically.
- **Mild obstacles as you grow:**
  - Your land far from your capital adds fewer troops (up to 40% less).
  - Past 10% of the world, AIs next to you ally with each other, and allies of your enemies may join wars against you.
  - Breaking an alliance makes nearby AIs refuse your alliance and trade offers for 3 minutes.
- **Win** by eliminating everyone (was 60% of the land). Victory screen with an animated crown.
- **8x speed.**
- **Pacing:**
  - Troops regrow more slowly, defenders are tougher, and a capital costs the defender's whole army.
  - Your troops regrow 1.8x faster once 3 or fewer rivals remain.
  - On Easy your troops regrow 40% faster and fight 15% harder.
- **Touch:** tap, double tap and long press work on touch screens. The layout is still desktop-first.

## Assumptions

- **Declaring war:** a single tap on a neutral country now only shows its tag. You start a war with the swords icon. Tapping enemy land (already at war) attacks straight away. Otherwise every tap would start a war.
- **Annexing capitals:** the whole-country annex applies when you win or lose a capital. When one AI takes another AI's capital, that war ends and the loser's capital moves inland. This stops AIs from merging into a few giants that small players can never beat. Scraps still merge for everyone.
- **Allies:** you can attack an ally only through the swords icon, which asks for one confirm tap and cancels the alliance first.
- **Game length:** scripted test players conquered the world on Easy in about 8 minutes (British Empire 1939), 14 (Brazil today) and 16 (Rome). A human plays slower, so I expect roughly 15 to 30 minutes from a big or mid-sized start. Small starts (Poland 1939) are much harder and can take longer than 40 minutes.
- **Flags:** a flag is a flag icon in the country's colour (there are no real flag images).
- **AI offer limit:** at most 3 offer bubbles show at once.

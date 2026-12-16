// Every balance number in one place. Times are in game seconds (1x speed = real seconds).
const CONFIG = {
  grid: { cols: 1100 },              // map tiles across the world; rows follow the projection
  tickMs: 100,                       // one simulation tick = 0.1 game seconds
  maxTicksPerFrame: 8,
  speeds: [1, 2, 4, 8],
  // Gestures: two taps within doubleMs and doublePx = double tap; moving more than the slop = pan, not a tap.
  autosaveMs: 60000,
  input: { doubleMs: 300, doublePx: 20, longMs: 500, mouseSlop: 6, touchSlop: 10 },

  troops: {
    base: 2500,                      // every country can hold at least this many
    perWeight: 22,                   // max troops per unit of land weight (population-weighted tiles)
    growth: 0.005,                   // share of max troops regrown per second when empty (slows as you fill up)
    lateGame: { alive: 3, growth: 1.8 }, // when 3 or fewer rivals are left, your troops regrow 1.8x faster
    startShare: 0.55,                // troops at game start, as share of max
    playerStartFloor: 0.7,           // the player starts at least this full
    overflowDecay: 0.02,             // per second, troops above max (after losing land) bleed off
    far: { start: 150, range: 600, max: 0.4 }, // player only: land over `start` tiles from your capital adds up to 40% fewer troops
  },
  // Realism: population and GDP density drive troops and gold; mountains slow attacks; big AI empires overstretch.
  realism: {
    popFloor: 0.12, popPower: 0.85, weightMin: 0.1, weightMax: 7,   // tile weight = floor + (1-floor) * (density / world mean)^power
    neutralMin: 0.35,                                              // empty land never costs less than this weight to claim
    mountainFrom: 0.42, mountainFull: 0.8, mountainCost: 2.2,      // relief above 0.42 starts to cost more, up to 3.2x on high peaks
    aiFar: { start: 220, range: 700, max: 0.45 },                  // AI land far from its capital adds up to 45% fewer troops
  },
  gold: {
    perWeight: 0.55,                 // gold per second = perWeight * landWeight^exponent
    exponent: 0.65,
    startSeconds: 40,                // starting gold = this many seconds of income
  },
  attack: {
    minTroops: 50,
    neutralCost: 6,                  // troops to take one tile of empty land (times tile weight)
    defenseBonus: 1.5,              // defenders fight better than attackers
    defenderLoss: 0.6,               // defender troops lost per tile, as share of the attacker's cost
    minTileCost: 2,
    capitalMult: 15,                 // a capital tile is this much harder to take...
    capitalArmy: 1,                  // ...and costs at least this share of the defender's whole army
    smallCountryTiles: 600,          // countries smaller than this defend better...
    smallCountryBonus: 0.6,          // ...up to +60% for the tiniest
    speed: 0.3,                      // tiles taken per tick = speed * sqrt(frontier) * troop-ratio factor
    neutralSpeed: 1.4,               // empty land is grabbed faster
    clickBias: 0.04,                 // how strongly an attack pushes toward the tile you tapped
    takeoverBias: 0.6,               // a Ground war push drives this hard toward its target area
    ratioExp: 0.8, ratioMin: 0.3, ratioMax: 3, // front speed = (your attack / their troops)^0.8, clamped: 3x troops rolls through
    conscript: 0.05,                 // each enemy tile you take adds this share of its troop value to your army at once
    conscriptNeutral: 0.08,          // same for empty land
    plunder: 0.5,                    // share of the loser's gold-per-tile you take with each tile
  },
  boats: {
    maxPerCountry: 3,
    speed: 2.5,                      // water tiles per tick
    hp: 25,
  },
  warships: {
    cost: 2500, costGrowth: 0.5,     // price rises 50% per warship you already have
    max: 30,
    hp: 100, damage: 2.2,            // per tick, scaled by navy tech
    range: 3,                        // firing range in tiles
    sight: 22,                       // spots enemy ships this far away
    speed: 1.4,
    patrolRadius: 70,
    leash: 30,                       // a warship with orders chases enemies only this far from its spot
    bombardRange: 8, bombard: 1.2,   // shells enemy coastal buildings within 8 tiles (building hp 100)
    blockadeRange: 6,                // an enemy warship this close blockades a port
    cargoMult: 3,                    // a captured trade ship pays 3 deliveries' worth of gold
    routeRebuild: 60,                // the victim's route is cut for this many seconds
  },
  trade: {
    interval: 4,                     // a trade boat or train leaves every N seconds per route (alternating ends)
    payout: 0.9,                     // gold per arrival = payout * routeLength^0.8 (both sides)
    trainSpeed: 1.6,                 // land tiles per tick
    lengthExp: 0.8,
    shipSpeed: 2,
    shipHp: 15,
  },
  diplomacy: {
    truceSeconds: 60,                // after peace an AI won't restart that war for this long (you can attack any time)
    peaceAskCooldown: 20,
    proposalSeconds: 15,             // AI offer bubbles disappear after this long
    maxVisibleProposals: 3,
    distrustSeconds: 180,            // after you break an alliance, nearby AIs refuse your offers this long
  },
  // Taking a capital annexes the whole country. Countries cut down to a scrap (mergeTiles or mergeShare of their start) are annexed too.
  // Conquest bonus = eliminationBonus + their gold + bonusSeconds of your income.
  conquest: { eliminationBonus: 3000, bonusSeconds: 20, mergeTiles: 12, mergeShare: 0.03 },
  // Control % of an enemy at war with you. Cities and the capital count most. 100% unlocks Annex.
  control: {
    weights: { capital: 30, city: 12, port: 5, factory: 5, airbase: 3, defense: 2 },
    landWeight: 0.3,     // 30% of control is land, 70% is the buildings it had when the war began
    landGoal: 0.5,       // taking half its land counts as full land control
    decay: 0.01,         // after peace control fades by 1 point per second
    annexBonus: 5000, annexSeconds: 30,
  },

  // Buildings. Effects are per level and stack; each city/factory bonus is capped at +150%.
  buildings: {
    costGrowth: 0.15,                // each one you own of a type makes the next 15% dearer
    upgradeMult: 0.8, maxLevel: 5, minSpacing: 4, hp: 100, cap: 1.5,
    startCityTiles: 1500, startCitiesMax: 3, // every country starts with a capital city, a port, and a city per 1500 tiles (max 3)
    city: { cost: 3000, troops: 0.06, gold: 0.08, growth: 0.05 },
    factory: { cost: 4000, growth: 0.08, trainEvery: 5, payout: 1.2 },
    port: { cost: 2500 },
    airbase: { cost: 5000, planes: 3 },
    defense: { cost: 1500, radius: 8, mult: 1.8, perLevel: 0.25 },
  },

  // War methods (Step 8). Unlock price = unlock + unlockIncome seconds of your gold income.
  war: {
    unlock: { air: 8000, drones: 6000, cyber: 10000, naval: 9000 }, unlockIncome: 30, groundReserve: 0.45,
    air: { every: 6, cost: 500, killShare: 0.04, buildingDmg: 35, radius: 7, soften: 0.5, softenSec: 20, speed: 6 },
    drones: { every: 3, cost: 150, swarm: 8, killShare: 0.012, techEdge: 0.3, buildingDmg: 15, radius: 4, speed: 4 },
    cyber: { cost: 2000, duration: 25, cooldown: 60 },
    naval: { every: 2, coastKill: 0.004, portRange: 3, captureSec: 10, beachhead: 4, battleship: 2, bombardBoost: 2 },
  },

  // Tech: same 8 effects in every era, only the names change (data/eras.js).
  // Price = cost + `income` seconds of your current gold income, so upgrades stay worth saving for as you grow.
  // Tech tree: five branches; a tier-2 tech needs the tier-1 tech of its branch (req). Indices match each era's tech names.
  tech: [
    { fx: 'strength', v: 0.15, cost: 4000, income: 10, branch: 'army', text: 'Troops fight 15% harder.' },
    { fx: 'speed', v: 0.3, cost: 4000, income: 15, branch: 'move', text: 'Attacks advance 30% faster.' },
    { fx: 'gold', v: 0.25, cost: 5000, income: 20, branch: 'econ', text: '+25% gold income.' },
    { fx: 'navy', v: 0.5, cost: 6000, income: 40, branch: 'navy', text: 'Warships 50% stronger.' },
    { fx: 'growth', v: 0.3, cost: 9000, income: 60, branch: 'people', text: 'Troops regrow 30% faster.' },
    { fx: 'trade', v: 0.5, cost: 12000, income: 90, branch: 'econ', req: 2, text: 'Trade routes earn 50% more.' },
    { fx: 'strength', v: 0.25, cost: 20000, income: 150, branch: 'army', req: 0, text: 'Troops fight 25% harder.' },
    { fx: 'speed', v: 0.4, cost: 26000, income: 200, branch: 'move', req: 1, text: 'Attacks advance 40% faster.' },
  ],
  // Your army's stance (Army panel): trade attack for defence or the other way round.
  stances: {
    attack: { atk: 1.15, def: 0.9 },
    balanced: { atk: 1, def: 1 },
    defend: { atk: 0.88, def: 1.25 },
  },
  recallShare: 0.85,                 // recalled attacks bring this share of their troops home

  // Government is a label with one small flavor bonus.
  governments: {
    dem: { name: 'Democracy', fx: 'gold', v: 0.1, text: '+10% gold' },
    mon: { name: 'Monarchy', fx: 'maxTroops', v: 0.1, text: '+10% max troops' },
    com: { name: 'Communist state', fx: 'growth', v: 0.1, text: '+10% troop growth' },
    jun: { name: 'Military junta', fx: 'strength', v: 0.08, text: '+8% troop strength' },
    the: { name: 'Theocracy', fx: 'defense', v: 0.15, text: '+15% defense' },
    rep: { name: 'Republic', fx: 'trade', v: 0.15, text: '+15% trade income' },
  },

  // AI difficulty. "player*" values only apply to how AIs treat the player:
  // playerWarGap = seconds between any two AI war declarations on you, playerShare = share of troops an AI sends at you,
  // playerRatio = how much stronger than you an AI must be before it attacks.
  difficulty: {
    easy: { name: 'Easy', growth: 0.85, strength: 0.9, aggression: 0.18, attackPlayer: 0.25, protectSeconds: 300, playerCapital: 2, playerGrowth: 1.4, playerStrength: 1.15,
      acceptAlly: 0.85, acceptTrade: 0.92, acceptPeace: 0.6, techEvery: 40, minRatio: 2,
      playerWarGap: 300, playerShare: 0.5, playerRatio: 1.5 },
    normal: { name: 'Normal', growth: 1, strength: 1, aggression: 0.45, attackPlayer: 0.6, protectSeconds: 240, playerCapital: 1.4, playerGrowth: 1.1, playerStrength: 1.05,
      acceptAlly: 0.6, acceptTrade: 0.75, acceptPeace: 0.4, techEvery: 25, minRatio: 1.3,
      playerWarGap: 150, playerShare: 0.8, playerRatio: 1.2 },
    hard: { name: 'Hard', growth: 1.15, strength: 1.1, aggression: 1, attackPlayer: 1, protectSeconds: 150, playerCapital: 1, playerGrowth: 1, playerStrength: 1,
      acceptAlly: 0.4, acceptTrade: 0.55, acceptPeace: 0.25, techEvery: 15, minRatio: 1.1,
      playerWarGap: 75, playerShare: 1, playerRatio: 1 },
  },
  ai: {
    thinkSeconds: 2,
    attackAt: 0.45,                  // AIs attack once troops reach this share of max
    sendShare: [0.2, 0.4],           // and send this share
    globalPeaceSeconds: 90,          // no AI starts a war with anyone for the first 90 seconds
    warChance: 0.07,                 // per think, times difficulty aggression and the AI's own temper
    navalSearchEvery: 15, navalRange: 140,
    diplomacyEvery: 25,
    proposeToPlayerEvery: 45,
    maxAlliances: 2,
    maxTradeRoutes: 4,               // AI-to-AI routes per AI (keeps the seas readable)
    coalitionShare: 0.1,             // once you hold this share of the world, AIs near you ally against you...
    coalitionJoin: 0.03,             // ...and an ally of your enemy may join the war (chance per think, times your share x 3)
  },
  aiCountOptions: [10, 20, 40, 0],   // 0 = every country on the map
  defaultAiCount: 20,
};

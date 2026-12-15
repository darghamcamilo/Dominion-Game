// Every balance number in one place. Times are in game seconds (1x speed = real seconds).
const CONFIG = {
  grid: { cols: 1100 },              // map tiles across the world; rows follow the projection
  tickMs: 100,                       // one simulation tick = 0.1 game seconds
  maxTicksPerFrame: 8,
  speeds: [1, 2, 4],

  troops: {
    base: 2500,                      // every country can hold at least this many
    perWeight: 22,                   // max troops per unit of land weight (population-weighted tiles)
    growth: 0.035,                   // share of max troops regrown per second when empty (slows as you fill up)
    startShare: 0.55,                // troops at game start, as share of max
    playerStartFloor: 0.7,           // the player starts at least this full
    overflowDecay: 0.02,             // per second, troops above max (after losing land) bleed off
  },
  gold: {
    perWeight: 0.55,                 // gold per second = perWeight * landWeight^exponent
    exponent: 0.65,
    startSeconds: 40,                // starting gold = this many seconds of income
  },
  attack: {
    minTroops: 50,
    neutralCost: 6,                  // troops to take one tile of empty land (times tile weight)
    defenseBonus: 1.25,              // defenders fight better than attackers
    defenderLoss: 0.6,               // defender troops lost per tile, as share of the attacker's cost
    minTileCost: 2,
    capitalMult: 15,                 // a capital tile is this much harder to take
    smallCountryTiles: 600,          // countries smaller than this defend better...
    smallCountryBonus: 0.6,          // ...up to +60% for the tiniest
    speed: 0.5,                      // tiles taken per tick = speed * sqrt(frontier)
    neutralSpeed: 1.4,               // empty land is grabbed faster
    clickBias: 0.04,                 // how strongly an attack pushes toward the tile you tapped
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
  },
  trade: {
    interval: 10,                    // a trade ship leaves every N seconds per route
    payout: 2.2,                     // gold per arrival = payout * routeLength^0.8 (both sides)
    lengthExp: 0.8,
    shipSpeed: 2,
    shipHp: 15,
    maxRoutes: 10,
    embargoSeconds: 300,
  },
  diplomacy: {
    truceSeconds: 60,                // after peace, no new war between the two for this long
    peaceAskCooldown: 20,
    proposalSeconds: 20,             // AI offers disappear after this long
    maxVisibleProposals: 2,
    giftShare: 0.2,                  // Gift Gold sends this share of your gold
  },
  // Capital lost to a country more than 1/surrenderRatio times bigger: the AI loser surrenders all its land.
  conquest: { eliminationBonus: 3000, capitalPlunder: 0.25, surrenderRatio: 0.4 },
  victory: { landShare: 0.6, majors: 5 },

  // Tech: same 8 effects in every era, only the names change (data/eras.js).
  // Price = cost + `income` seconds of your current gold income, so upgrades stay worth saving for as you grow.
  tech: [
    { fx: 'strength', v: 0.15, cost: 4000, income: 10, text: 'Troops fight 15% harder.' },
    { fx: 'speed', v: 0.3, cost: 4000, income: 15, text: 'Attacks advance 30% faster.' },
    { fx: 'gold', v: 0.25, cost: 5000, income: 20, text: '+25% gold income.' },
    { fx: 'navy', v: 0.5, cost: 6000, income: 40, text: 'Warships 50% stronger.' },
    { fx: 'growth', v: 0.3, cost: 9000, income: 60, text: 'Troops regrow 30% faster.' },
    { fx: 'trade', v: 0.5, cost: 12000, income: 90, text: 'Trade routes earn 50% more.' },
    { fx: 'strength', v: 0.25, cost: 20000, income: 150, text: 'Troops fight 25% harder.' },
    { fx: 'speed', v: 0.4, cost: 26000, income: 200, text: 'Attacks advance 40% faster.' },
  ],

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
    easy: { name: 'Easy', growth: 0.85, strength: 0.9, aggression: 0.18, attackPlayer: 0.25, protectSeconds: 300,
      acceptAlly: 0.85, acceptTrade: 0.92, acceptPeace: 0.6, techEvery: 40, minRatio: 2,
      playerWarGap: 300, playerShare: 0.5, playerRatio: 1.5 },
    normal: { name: 'Normal', growth: 1, strength: 1, aggression: 0.45, attackPlayer: 0.6, protectSeconds: 240,
      acceptAlly: 0.6, acceptTrade: 0.75, acceptPeace: 0.4, techEvery: 25, minRatio: 1.3,
      playerWarGap: 150, playerShare: 0.8, playerRatio: 1.2 },
    hard: { name: 'Hard', growth: 1.15, strength: 1.1, aggression: 1, attackPlayer: 1, protectSeconds: 150,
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
  },
  aiCountOptions: [10, 20, 40, 0],   // 0 = every country on the map
  defaultAiCount: 20,
};

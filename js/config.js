// =============================================================================================
// DOMINION BALANCE CONFIG
// Every tunable number in the game lives here. Money is in billions ($B) at modern scale.
// Absolute prices (ships, tech, troop upkeep) are multiplied by the era's "eraScale" =
// worldGDP(era) / economy.refWorldGdp, so the same numbers work for 1206 and 2026.
// =============================================================================================
window.CONFIG = {
  time: {
    msPerDayAt1x: 1000,          // one game day per second at 1x
    speeds: [1, 2, 4],
    maxDaysPerFrame: 6,
  },

  economy: {
    refWorldGdp: 105000,          // world GDP the absolute prices below are written for
    discretionaryRate: 0.04,      // share of GDP the state can spend freely each year
    startTreasuryYears: 0.3,      // starting treasury = this many years of revenue
    stabilityGrowthPerPoint: 0.0003, // extra yearly growth per stability point above 50
    warGrowthPenalty: 0.02,       // yearly growth lost while at war
    occupiedGrowthPenalty: 0.10,  // yearly growth lost at 100% occupation
    stabilityIncome: [0.75, 1.2], // revenue multiplier at stability 0 and 100
    debtInterest: 0.07,           // yearly interest on negative treasury
    maxDebtYears: 1.0,            // debt cap = years of revenue; beyond it the army deserts
    integrationDays: 900,         // days for conquered land to reach full yield
    conqueredStartIntegration: 0.25,
    tributeRate: 0.15,            // share of a vassal's revenue paid to its overlord
    resourceDeficitThreshold: 3,  // resource access below this is a shortage
    oilShortageIncome: 0.08,      // revenue lost with an oil (era: fuel/horses) shortage
    metalShortageCost: 0.35,      // extra recruiting/shipbuilding cost with a metals shortage
    foodShortageStability: 8,     // stability target lost with a food shortage
    debtStabilityPenalty: 15,     // stability target lost at a full year of revenue in debt
  },

  // Growth per year by era (pre-industrial economies barely grew).
  eraGrowth: { khans: 0.002, conquest: 0.003, napoleon: 0.006, greatwar: 0.015, ww2: 0.02, coldwar: 0.045, modern: 0.025 },
  // How much long-distance trade mattered: scales trade deal value (medieval trade was thin).
  eraTrade: { khans: 0.35, conquest: 0.45, napoleon: 0.6, greatwar: 0.8, ww2: 0.75, coldwar: 0.9, modern: 1.0 },
  // Default military spending % of GDP for countries without curated data.
  eraMilPct: { khans: 8, conquest: 6, napoleon: 6, greatwar: 4, ww2: 6, coldwar: 4, modern: 1.5 },

  stability: {
    driftPerDay: 0.02,            // fraction of the gap to target closed each day
    warWearinessWeight: 0.35,     // target stability lost per war-weariness point
    occupationWeight: 0.25,       // target lost per % of homeland occupied
    unjustWarHit: 15,             // immediate hit for a war with no casus belli
    govChangeHit: 25,             // immediate hit when changing government
    govChangeCooldownDays: 365,
    govTransitionDays: 120,       // income penalty period after a change
    govTransitionIncome: 0.8,
    rebellionThreshold: 25,       // below this, rebellions become likely
  },

  military: {
    refUpkeepPer1k: 0.05,         // $B per year per 1,000 troops before country cost factor
    costFactorRange: [0.02, 150],
    recruitCostYears: 0.6,        // recruiting 1k troops costs this many years of their upkeep
    trainingDays: 45,
    maxMobilizationPct: 0.03,     // troops cap as share of population
    recruitBatches: [5, 25, 100], // thousands per click (scaled up for big countries in UI)
    numbersExponent: 0.78,        // combat power ~ troops^this: numbers have diminishing returns
    techExponent: 1.6,            // combat power ~ (1 + tech)^this: tech scales harder
  },

  ships: {
    // cost & upkeep in $B (x eraScale); build in days; attack/defense per ship
    transport: { cost: 0.4, upkeep: 0.06, build: 120, attack: 0, defense: 1, asw: 0, capacity: 20 },
    destroyer: { cost: 2.0, upkeep: 0.25, build: 240, attack: 3, defense: 3, asw: 3 },
    cruiser:   { cost: 3.5, upkeep: 0.45, build: 330, attack: 6, defense: 6, asw: 1 },
    submarine: { cost: 2.6, upkeep: 0.30, build: 300, attack: 4, defense: 2, asw: 1, raid: 1, stealth: 0.6 },
    carrier:   { cost: 13.0, upkeep: 1.6, build: 720, attack: 10, defense: 7, asw: 2, airSupport: 1 },
  },

  governments: {
    // income: revenue mult | stability: base target | weariness: war-weariness gain mult
    // tech: tech cost mult (lower = faster research) | recruit: recruiting cost mult
    // morale: bonus front morale | unjust: penalty mult for wars without a reason
    // ally: how willing others are to sign pacts with this government (added to acceptance score)
    dem: { income: 1.08, stability: 68, weariness: 1.4, tech: 0.9, recruit: 1.1, morale: 0, unjust: 1.6, ally: 8 },
    mon: { income: 1.0, stability: 64, weariness: 1.0, tech: 1.0, recruit: 1.0, morale: 3, unjust: 1.0, ally: 2 },
    com: { income: 0.92, stability: 60, weariness: 0.7, tech: 1.0, recruit: 0.85, morale: 5, unjust: 0.8, ally: -2 },
    jun: { income: 0.85, stability: 52, weariness: 0.6, tech: 1.15, recruit: 0.75, morale: 8, unjust: 0.6, ally: -10 },
    the: { income: 0.9, stability: 60, weariness: 0.8, tech: 1.25, recruit: 0.9, morale: 10, unjust: 0.8, ally: -8 },
    rep: { income: 1.0, stability: 62, weariness: 1.1, tech: 0.95, recruit: 1.0, morale: 2, unjust: 1.2, ally: 4 },
  },
  // Relation modifier between government types (row = them, col = you). Also drives alliance willingness.
  govAffinity: {
    dem: { dem: 25, mon: 5, com: -25, jun: -25, the: -20, rep: 10 },
    mon: { dem: 5, mon: 20, com: -20, jun: 0, the: 5, rep: 0 },
    com: { dem: -25, mon: -20, com: 30, jun: 0, the: -10, rep: 5 },
    jun: { dem: -25, mon: 0, com: 0, jun: 15, the: 0, rep: 5 },
    the: { dem: -20, mon: 5, com: -10, jun: 0, the: 30, rep: 0 },
    rep: { dem: 10, mon: 0, com: 5, jun: 5, the: 0, rep: 15 },
  },

  diplomacy: {
    sameBloc: 30, neighbor: -5, randomSpread: 10,
    relationDecayPerMonth: 0.04,  // relations drift back toward their baseline
    startReputation: 50,
    reputationRecoveryPerMonth: 0.6,
    breakTrade: { rep: 4, rel: 15 },
    breakPact: { rep: 15, rel: 40 },        // cancelling an alliance/defensive pact/NAP
    breakNapWar: { rep: 25, rel: 60 },      // declaring war through a non-aggression pact
    refuseCallToArms: { rel: 35 },
    embargoRelation: 30,
    insultRelation: 25, giftRelationPerPctOfRevenue: 3,
    // acceptance thresholds (score needed)
    threshold: { trade: 0, nap: 15, defensive: 35, alliance: 55, peace: 0 },
    weights: { relation: 0.6, reputation: 0.5, sharedEnemy: 15, sharedFriend: 6, tradeLink: 6, powerRatio: 12 },
    personalityBias: {
      agg: { trade: -5, nap: -10, defensive: 0, alliance: 5 },
      tra: { trade: 20, nap: 10, defensive: 0, alliance: -5 },
      iso: { trade: -10, nap: 15, defensive: -15, alliance: -25 },
      opp: { trade: 5, nap: 0, defensive: 0, alliance: 0 },
    },
    proposalCooldownDays: 60,     // after a refusal
    giftShareOfRevenue: 0.1,      // a gift costs this share of your yearly revenue
    giftRelation: 12, giftMaxRelation: 60,
    insultCooldownDays: 90,
    inboxExpireDays: 30,
    aiProposalChance: 0.06,       // monthly chance an AI country sends the player an offer
    pactMinDays: 180,             // a pact younger than this costs double to cancel
  },

  trade: {
    valueRate: 0.003,             // yearly value per side = rate * sqrt(gdpA * gdpB)
    capOfOwnTax: 0.12,            // one deal is worth at most this share of your own tax base
    startFill: 0.5,               // countries start with this share of their deal slots used
    seaMult: 0.95, landMult: 1.1, transitMult: 0.88,
    distancePenaltyPerDay: 0.008, // sea route value lost per travel day
    maxDistancePenalty: 0.45,
    complementarityPerPoint: 0.03,// bonus per resource point one side has and the other lacks
    tariffLevels: [0, 0.1, 0.25],
    tariffRelationPenalty: 40,    // per 100% tariff, AI acceptance penalty
    tariffVolumeLoss: 0.8,        // trade volume lost per 100% combined tariff
    tariffCustomsShare: 0.8,      // share of the tariff you collect as customs revenue
    tariffMonthlyRelation: 8,     // relations lost per month per 100% tariff you impose
    maxTransitHops: 3,
    baseDeals: 3, dealsPerLog2Gdp: 1, maxDeals: 14,
    contestedRouteMult: 0.5,      // value kept on a route through a contested zone
    raidLossPerSubPower: 0.015,   // share of route value lost per enemy raider attack point
    maxRaidLoss: 0.7,
    resourceAccessShare: 0.7,     // share of a partner's surplus you can draw on
  },

  war: {
    battleEveryDays: 3,
    baseProgress: 0.5,            // % of the enemy economy occupied per decisive battle before size scaling
    defenderBonus: 1.25,          // fortifications, interior lines: every defender gets this
    decisiveRoll: 0.2,            // log power edge (plus noise) needed for a breakthrough
    sizeRefArea: 500000,          // km2; bigger countries take sqrt(area/ref) longer
    baseLossRate: 0.0016,          // share of engaged troops lost per battle (scaled by power ratio)
    terrainDefender: true,
    supplyRegenLand: 5, supplyRegenOverseas: 3, supplyUsePerDay: 3,
    supplyCostPer1kPerDay: 0.00012, // $B per 1k troops per day at the front (x costFactor)
    moraleWin: 1.5, moraleLoss: 3, moraleRegen: 0.8,
    weariness: { perDay: 0.03, perCasualtyPct: 0.6, decayPerDay: 0.05 },
    amphibiousPenalty: 0.55,      // until a 5% beachhead exists
    beachhead: 5,
    occupationIncomeLoss: 0.6,    // share of occupied land's revenue lost
    warscore: { occupation: 0.75, battles: 0.25, blockadePerDay: 0.05, maxBlockade: 15 },
    peace: { reparations: 25, vassal: 55, annex: 75, annexOccupation: 90, cede: 40, reparationsYears: 0.5, cedeShare: 0.3 },
    minDaysBeforeAnnex: 90,
    conquestPayoutGdp: 0.08, conquestPayoutTreasury: 0.5,
    aiPeaceWarscore: 40,          // AI losing by this much offers peace
    exhaustedWeariness: 60,       // AI this war-weary accepts white peace
    reasonlessRep: 20,
    callAllyBaseAccept: 40,
    casusBelliDays: 730,          // how long event-given reasons last
    reasons: { border: true, resources: true, ideology: true, revenge: true },
  },

  // Battle strategies (names change per era; mechanics are shared)
  strategies: {
    blitz:     { atk: 1.35, def: 0.8,  speed: 2.0, intensity: 1.3, supply: 2.0, morale: -0.6, ownLoss: 1.1, enemyLoss: 1.2 },
    defensive: { atk: 0.6,  def: 1.45, speed: 0.3, intensity: 0.7, supply: 0.7, morale: 0.4,  ownLoss: 0.7, enemyLoss: 1.0 },
    attrition: { atk: 0.95, def: 1.1,  speed: 0.6, intensity: 1.0, supply: 1.0, morale: -0.2, ownLoss: 0.9, enemyLoss: 1.3 },
    blockade:  { atk: 0.5,  def: 1.0,  speed: 0.2, intensity: 0.4, supply: 0.6, morale: 0.1,  ownLoss: 0.6, enemyLoss: 0.8, needsNavy: true },
    guerrilla: { atk: 0.7,  def: 1.25, speed: 0.4, intensity: 0.6, supply: 0.4, morale: 0.3,  ownLoss: 0.6, enemyLoss: 1.1, roughBonus: 1.25 },
    allout:    { atk: 1.6,  def: 0.9,  speed: 1.6, intensity: 1.8, supply: 2.5, morale: -1.2, ownLoss: 1.5, enemyLoss: 1.4 },
  },
  // matchup[yours][theirs] multiplies YOUR power
  matchups: {
    blitz:     { defensive: 0.75, attrition: 1.2, guerrilla: 0.85, allout: 1.1 },
    defensive: { blitz: 1.25, attrition: 0.85, allout: 1.15 },
    attrition: { defensive: 1.2, guerrilla: 1.1, blitz: 0.85 },
    guerrilla: { blitz: 1.25, allout: 1.2, attrition: 0.85 },
    allout:    { attrition: 1.15, defensive: 0.9, guerrilla: 0.85 },
    blockade:  {},
  },
  terrain: { plains: 1.0, forest: 1.15, mountains: 1.4, desert: 1.1, jungle: 1.3, arctic: 1.25, mixed: 1.1 },
  roughTerrain: ['forest', 'mountains', 'jungle', 'arctic'],
  desertSupplyUse: 1.3,

  navy: {
    battleLossRate: 0.06,         // share of power-equivalent ships lost per day of battle
    controlRatio: 1.5,            // power needed over hostile power to control a zone
    blockadeIncomeLoss: 0.15,     // revenue lost when every home zone is enemy-controlled
    blockadeSupplyRegen: 0.4,     // overseas supply regen kept under blockade
    transportCapacity: 20,        // thousand troops per transport
    portRequired: true,           // ships are built in, and return to, zones next to an owned (unoccupied) coastal region
    subControlWeight: 0.3,
    subDetectMax: 0.25,           // at best, escorts find this share of submarines in a zone each day
    subHuntRate: 0.5,             // anti-sub attacks are this effective once a submarine is found        // submarines barely count for holding a zone
    homeWaterDefense: 1.15,       // defense bonus in your own port zones (coastal batteries)
    retreatRatio: 0.4,            // patrol fleets withdraw when their side has less than this share of the enemy's power
    raidScale: 20,                // raid power that takes ~63% of a route's value (before escorts)
    raidMax: 0.6,                 // most a single zone's raiders can take from a route
    escortWeight: 2,              // anti-sub power of escorts counts this much against raiders
    cutRoute: 0.1,                // value a sea route keeps when it runs through enemy-held waters
    blockadeWarscoreShare: 0.4,   // share of the enemy leader's ports you must hold to earn blockade warscore
    blockadeStrategyShare: 0.3,   // share of enemy ports held for the Naval Blockade strategy to bite
    carrierLandingBonus: 0.15,    // landing bonus per carrier group off the beaches
    slotsPerGdpShare: 120,        // shipyard slots = 1 + coastal share of world GDP x this
    maxSlots: 10, maxQueue: 12,
    carrierTech: 'N2',            // tech needed to build capital ships (carriers)
    aiThinkDays: 7, aiBuildDays: 60,
  },

  tech: {
    sizeRefShare: 0.005,          // country GDP share of world at which cost mult = 1
    sizeExponent: 0.8, sizeMultRange: [0.02, 40], // cost grows a bit slower than the economy: big states research cheaper per $ of income
    tierCost: [12, 26, 45, 75],     // base $B per tier at modern scale (x eraScale x size mult x government)
    airPerLevel: 0.07,            // power bonus per level of air superiority
    reconTerrainCut: 0.25,        // share of enemy terrain bonus removed per recon level (max 2)
    droneCounterCut: 0.75,        // share of enemy drone bonus negated by counter-drone
    researchDays: [60, 120, 180, 270], // days to research a tier (x government tech multiplier)
    perTechGeneral: 0.035,        // every tech adds this to the general land tech multiplier (war.js techMult)
    diffusionDiscount: 0.3,       // cost cut when the whole world already knows a tech (scaled by GDP share that has it)
    cancelRefund: 0.5,            // share of the price returned when a project is cancelled
    warDamageCap: 0.25,           // most tax income strategic bombing + grid attacks can take
    aiResearchEveryDays: 30,
    aiReserveYears: 0.15,         // AI keeps this much revenue before buying tech
  },

  // Shared tech mechanics. Names and flavour come from data/eras.js per era.
  // Effects: landAtk/landDef (added to land tech multiplier), supplyEff (less supply use), speed (advance),
  // enemyLoss/ownLoss (casualty mults), morale, recruitCost, income, tradeIncome, shipCost, shipBuild,
  // navalAtk/navalDef, asw, subRaid, subAtk, carrierAtk, carrierSupport, landingCut, transportCap,
  // recon (reveals enemy strategy, cuts their terrain bonus), air (superiority level), bombing,
  // stratBombing (enemy revenue cut in war), droneAtk, counterDrone, cyberDef, cyberAtk (enemy supply), gridWar (enemy revenue)
  techTree: {
    L1: { branch: 'land', tier: 1, req: [], fx: { landAtk: 0.05, landDef: 0.05 } },
    L2: { branch: 'land', tier: 2, req: ['L1'], fx: { supplyEff: 0.15, speed: 0.1 } },
    L3: { branch: 'land', tier: 2, req: ['L1'], fx: { landAtk: 0.12, blitz: 0.1 } },
    L4: { branch: 'land', tier: 3, req: ['L2'], fx: { enemyLoss: 0.15 } },
    L5: { branch: 'land', tier: 3, req: ['L3'], fx: { ownLoss: -0.15 } },
    L6: { branch: 'land', tier: 4, req: ['L4', 'L5'], fx: { landAtk: 0.1, landDef: 0.1, morale: 5 } },
    L7: { branch: 'land', tier: 2, req: ['L1'], fx: { recruitCost: -0.2, income: 0.02 } },
    N1: { branch: 'naval', tier: 1, req: [], fx: { shipCost: -0.15, shipBuild: -0.2, tradeIncome: 0.05 } },
    N2: { branch: 'naval', tier: 2, req: ['N1'], fx: { navalAtk: 0.15 } },
    N3: { branch: 'naval', tier: 2, req: ['N1'], fx: { asw: 0.3 } },
    N4: { branch: 'naval', tier: 3, req: ['N3'], fx: { subRaid: 0.4, subAtk: 0.2 } },
    N5: { branch: 'naval', tier: 3, req: ['N2'], fx: { navalDef: 0.2 } },
    N6: { branch: 'naval', tier: 4, req: ['N2', 'N5'], fx: { carrierAtk: 0.3, carrierSupport: 1 } },
    N7: { branch: 'naval', tier: 2, req: ['N1'], fx: { landingCut: 0.5, transportCap: 0.3 } },
    A1: { branch: 'air', tier: 1, req: [], fx: { recon: 1 } },
    A2: { branch: 'air', tier: 2, req: ['A1'], fx: { air: 1 } },
    A3: { branch: 'air', tier: 3, req: ['A2'], fx: { bombing: 0.12 } },
    A4: { branch: 'air', tier: 3, req: ['A2'], fx: { air: 2 } },
    A5: { branch: 'air', tier: 4, req: ['A3', 'A4'], fx: { stratBombing: 0.1 } },
    A6: { branch: 'air', tier: 4, req: ['A4'], fx: { air: 2 } },
    D1: { branch: 'cyber', tier: 1, req: [], fx: { recon: 1 } },
    D2: { branch: 'cyber', tier: 2, req: ['D1'], fx: { droneAtk: 0.1 } },
    D3: { branch: 'cyber', tier: 4, req: ['D2'], fx: { droneAtk: 0.2 } },
    D4: { branch: 'cyber', tier: 2, req: ['D1'], fx: { counterDrone: 1 } },
    C1: { branch: 'cyber', tier: 1, req: [], fx: { cyberDef: 1, tradeIncome: 0.03 } },
    C2: { branch: 'cyber', tier: 3, req: ['C1'], fx: { cyberAtk: 0.1 } },
    C3: { branch: 'cyber', tier: 4, req: ['C2'], fx: { gridWar: 0.05, cyberAtk: 0.05 } },
  },

  colonize: {
    costPerKkm2: 0.02,            // $B per 1,000 km2 (x eraScale)
    days: 120,
    nativeResistance: 0.25,       // chance the attempt fails and must be retried
    startIntegration: 0.15,
  },

  map: { minZoom: 1, maxZoom: 18, labelMinPx: 9, maxDpr: 1.5, glScale: 0.6 }, // maxDpr caps canvas pixel density; glScale = WebGL ground resolution per device pixel

  // ------------------------------------------------------------------ AI personalities (js/ai.js)
  ai: {
    thinkDays: 30,                // each AI country reconsiders wars, pacts, trade and its army this often
    warChance: { agg: 0.12, opp: 0.06, tra: 0.01, iso: 0.005 },   // chance per think to start a war when a target qualifies
    minRatio: { agg: 1.6, opp: 1.4, tra: 2.5, iso: 3 },          // own side strength needed over the target's side
    unjustChance: { agg: 0.08, opp: 0.03, tra: 0, iso: 0 },        // share of their wars started without a reason
    eraAggression: { khans: 1.4, conquest: 1.2, napoleon: 1.1, greatwar: 1, ww2: 1, coldwar: 0.35, modern: 0.25 },
    maxAiWars: 6,                 // AI-started wars running at once, world-wide
    restYears: 2,                 // after a war ends, wait this long before starting another
    minStability: 35, maxWeariness: 25,
    pactChance: { agg: 0.06, opp: 0.08, tra: 0.1, iso: 0.1 },
    tradeChance: { agg: 0.3, opp: 0.4, tra: 0.8, iso: 0.15 },
    colonizeChance: { agg: 0.3, opp: 0.2, tra: 0.3, iso: 0.05 },
    maxAlliances: 3,
    maxPacts: 5,                  // AI stops signing new treaties past this many (bloc treaties included)
    warArmyBoost: 1.25,           // AI wants this much more army than at the start while at war
    recruitReserveYears: 0.1,
  },

  // ------------------------------------------------------------------ events (js/events.js)
  events: {
    // monthly chance per country, before conditions scale it
    coup: 0.08,                   // x (30 - stability) / 30, only below 30 stability
    famine: 0.004, famineShortageMult: 4,
    tradeBoom: 0.006,
    borderIncident: 0.006,
    rebellion: 0.04,              // x unrest, only below 25 stability or with restless conquered land
    breakthrough: 0.012,
    scandal: 0.006,
    boom: 0.004,
    incidentCbDays: 730,
    playerMult: 5,                // the player's country sees events this much more often (keeps a game lively)
  },

  // ------------------------------------------------------------------ victory (js/save.js)
  victory: {
    gdpShare: 0.35,               // share of world GDP ...
    landShare: 0.35,              // ... or of all land
    minGain: 0.08,                // the goal is at least this far above where you started
    holdDays: 180,                // and must be held this long
    autosaveDays: 180,
  },
};

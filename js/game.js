// Core engine: game state, era setup, countries, economy, stability and the daily tick.
// Feature modules (diplomacy, war, navy, tech, ai, events) register hooks with G.register().
const G = {
  S: null,        // saved state
  E: null,        // era definition (data/eras.js)
  M: null,        // era map (static regions)
  R: {},          // static region lookup id -> map region
  owned: {},      // country id -> [region ids]   (derived, rebuilt by reindex)
  mods: [],
  listeners: { change: [] },

  register(mod) { this.mods.push(mod); },
  hook(name, ...args) { for (const m of this.mods) if (m[name]) m[name](...args); },
  c(id) { return this.S.countries[id]; },
  get P() { return this.S.countries[this.S.player]; },
  // Living countries, cached: it is asked for many times per game day. The cache resets when a country is born or
  // dies (aliveVer) or a different game is loaded. Callers that sort get their own copy (see build.js, conduct.js).
  aliveVer: 0,
  alive() {
    const S = this.S;
    if (this._alv && this._alvC === S.countries && this._alvV === this.aliveVer) return this._alv;
    this._alvC = S.countries; this._alvV = this.aliveVer;
    return (this._alv = Object.values(S.countries).filter((c) => c.alive));
  },
  gov(c) { return CONFIG.governments[c.gov]; },
  govName(g) { return (this.E.govs && this.E.govs[g]) || g; },
  shipName(t) { return this.E.ships[t]; },
  resName(r) { return this.E.res[r]; },
  rel(a, b) { if (a === b) return 100; const k = U.key(a, b); return k in this.S.rel ? this.S.rel[k] : this.relBase(a, b); },
  setRel(a, b, v) { this.S.rel[U.key(a, b)] = U.clamp(v, -100, 100); },
  addRel(a, b, d) { if (a !== b) this.setRel(a, b, this.rel(a, b) + d); },
  _relBase: {},
  relBase(a, b) {
    const k = U.key(a, b);
    if (k in this._relBase) return this._relBase[k];
    const ca = this.c(a), cb = this.c(b);
    let v = 0;
    if (ca && cb) {
      v += (CONFIG.govAffinity[ca.gov][cb.gov] + CONFIG.govAffinity[cb.gov][ca.gov]) / 2;
      for (const bl in this.blocs) if (this.blocs[bl].has(a) && this.blocs[bl].has(b)) { v += CONFIG.diplomacy.sameBloc; break; }
      if (this.neighbors(a).has(b)) v += CONFIG.diplomacy.neighbor;
      v += (U.hash(k) - 0.5) * 2 * CONFIG.diplomacy.randomSpread;
    }
    if (this.relOverride && k in this.relOverride) v = this.relOverride[k];
    return (this._relBase[k] = U.clamp(Math.round(v), -100, 100));
  },

  // ---------------------------------------------------------------- setup
  newGame(eraId, playerId, opts = {}) {
    const E = ERAS[eraId], M = ERA_MAPS[eraId];
    this.E = E; this.M = M; this.R = {}; this._relBase = {};
    for (const r of M.regions) this.R[r.id] = r;
    const S = this.S = {
      v: 2, era: eraId, start: E.start, day: 0, speed: 1, paused: true, player: playerId,
      mode: opts.mode || 'conquest', seed: (opts.seed != null ? opts.seed : (Date.now() & 0x7fffffff)),
      regions: {}, countries: {}, rel: {}, pacts: {}, trades: [], embargoes: {}, cbs: {}, wars: [], fleets: [],
      log: [], inbox: [], nextId: 1, colonizing: [], flags: {},
    };
    for (const r of M.regions) S.regions[r.id] = { owner: r.owner, gdp: Math.max(0.002, r.gdp || 0), pop: Math.max(0.005, r.pop || 0), core: r.owner, integ: 1 };
    for (const into in E.merge || {}) for (const from of E.merge[into]) {
      for (const id in S.regions) if (S.regions[id].owner === from) { S.regions[id].owner = into; S.regions[id].core = into; }
    }
    this.reindex();
    // world scale for absolute prices
    const worldGdp = U.sum(Object.values(S.regions), (r) => r.gdp);
    S.eraScale = worldGdp / CONFIG.economy.refWorldGdp;
    // countries
    for (const id in this.owned) this.makeCountry(id);
    this.applyStatOverrides();
    for (const id in this.owned) {
      const ids = this.owned[id];
      S.countries[id].home = ids.includes(id) ? id : ids.slice().sort((a, b) => S.regions[b].gdp - S.regions[a].gdp)[0];
    }
    S.worldGdp = U.sum(Object.values(S.regions), (r) => r.gdp);
    S.eraScale = S.worldGdp / CONFIG.economy.refWorldGdp;
    this.setupBlocs();
    const cs = Object.values(S.countries);
    const gpcs = cs.map((c) => c.gdp / Math.max(0.01, c.pop)).sort((a, b) => a - b);
    const median = gpcs[Math.floor(gpcs.length / 2)] || 1;
    for (const c of cs) this.finishCountry(c, median);
    this.assignColors();
    this.hook('init', S);
    for (const c of cs) {
      const b = this.budget(c);
      c.treasury = Math.max(0, b.revenue * 365 * CONFIG.economy.startTreasuryYears);
      c.lastBudget = b;
    }
    this.log(`${E.name}: you lead ${this.P.name}.`, 'info', [S.player]);
    this.emit();
  },

  makeCountry(id) {
    const E = this.E, cur = (E.modernData ? COUNTRY_DATA[id] : (E.curated || {})[id]) || {};
    const mr = this.R[id];
    this.aliveVer++;
    this.S.countries[id] = {
      id, name: cur.name || (mr ? mr.name : id), cur, alive: true,
      gov: cur.gov || null, ai: cur.ai || null, terrain: cur.terrain || null,
      treasury: 0, stability: 60, weariness: 0, reputation: CONFIG.diplomacy.startReputation,
      troops: 0, training: [], shipQueue: [], techs: [], milPct: cur.mil || CONFIG.eraMilPct[E.id],
      govCooldown: 0, govTransition: 0, overlord: null, cooldowns: {}, color: cur.color || null,
    };
  },

  applyStatOverrides() {
    // Curated GDP/population replace the map estimate for the country's main region.
    for (const c of Object.values(this.S.countries)) {
      const cur = c.cur, main = this.S.regions[c.id];
      if (!main) continue;
      const others = this.owned[c.id].filter((r) => r !== c.id).map((r) => this.S.regions[r]);
      if (cur.gdp != null) main.gdp = Math.max(cur.gdp * 0.2, cur.gdp - U.sum(others, (r) => r.gdp));
      if (cur.pop != null) main.pop = Math.max(cur.pop * 0.2, cur.pop - U.sum(others, (r) => r.pop));
    }
  },

  finishCountry(c, medianGpc) {
    const E = this.E, cur = c.cur, mr = this.R[c.id] || this.R[this.owned[c.id][0]];
    this.refreshStats(c);
    const [lon, lat] = mr.label;
    const year = E.year;
    if (!c.gov || !E.govs[c.gov]) c.gov = year < 1800 ? 'mon' : (year < 1900 ? 'mon' : 'rep');
    if (!E.govs[c.gov]) c.gov = Object.keys(E.govs)[0];
    if (!c.ai) {
      const h = U.hash(c.id + 'ai'), early = year < 1900;
      c.ai = h < (early ? 0.22 : 0.12) ? 'agg' : h < (early ? 0.45 : 0.32) ? 'opp' : h < 0.6 ? 'tra' : 'iso';
    }
    if (!c.terrain) c.terrain = (E.modernData && SUBREGION_TERRAIN[mr.sub]) || U.terrainAt(lon, lat);
    if (E.modernData && cur.oil != null) c.res = { oil: cur.oil, food: cur.food, metals: cur.metals };
    else if (cur.res) c.res = { oil: cur.res[0], food: cur.res[1], metals: cur.res[2] };
    else c.res = U.resourcesAt(lon, lat, year, c.id);
    c.coastal = this.owned[c.id].some((r) => this.R[r].zones.length);
    // army
    const mob = this.M.mobilization;
    c.troops = Math.max(1, Math.round(cur.troops != null ? cur.troops : c.pop * mob * 1000));
    // tech level
    let lvl = cur.tech;
    if (lvl == null) {
      const g = c.gdp / Math.max(0.01, c.pop) / medianGpc;
      lvl = g > 2.5 ? 3 : g > 1.4 ? 2 : g > 0.7 ? 1 : 0;
      if (E.modernData && cur.tech == null) lvl = Math.min(lvl, 2);
    }
    const tree = CONFIG.techTree;
    c.techs = Object.keys(tree).filter((t) => tree[t].tier <= Math.min(lvl, 3));
    for (const t of cur.xt || []) if (!c.techs.includes(t)) c.techs.push(t);
    c.fx = this.techFx(c);
    // navy -> fleets
    let navy = null;
    if (c.coastal) {
      if (cur.navy) navy = cur.navy;
      else {
        const share = c.gdp / this.S.worldGdp;
        const d = Math.min(30, Math.round(share * 400));
        navy = [Math.round(d * 0.4), d, Math.round(share * 60), Math.round(d * 0.25), share > 0.05 ? 1 : 0];
      }
    }
    if (navy && navy.some((n) => n > 0)) this.createStartFleets(c, navy);
    // cost factor: starting forces cost exactly the country's military budget
    const budget = c.gdp * c.milPct / 100;
    const ref = this.armyRefUpkeep(c.troops) + this.navyRefUpkeep(c.id);
    c.costFactor = U.clamp(ref > 0 ? budget / ref : 1, CONFIG.military.costFactorRange[0], CONFIG.military.costFactorRange[1]);
    c.stability = CONFIG.governments[c.gov].stability;
    c.quality = cur.q || (this.E.modernData && QUALITY[c.id]) || 1;
  },

  createStartFleets(c, navy) {
    const types = ['transport', 'destroyer', 'cruiser', 'submarine', 'carrier'];
    // fleets are based where the coastal economy is (home waters first)
    const w = {};
    for (const r of this.owned[c.id]) for (const z of this.R[r].zones) w[z] = (w[z] || 0) + this.S.regions[r].gdp * (r === c.home ? 3 : 1) / this.R[r].zones.length;
    const zones = Object.keys(w).sort((a, b) => w[b] - w[a]);
    const total = navy.reduce((a, b) => a + b, 0);
    const split = Math.min(zones.length, total >= 60 ? 3 : total >= 20 ? 2 : 1);
    const shares = [[1], [0.55, 0.45], [0.5, 0.3, 0.2]][split - 1];
    const names = split === 1 ? ['Home Fleet'] : ['First Fleet', 'Second Fleet', 'Third Fleet'];
    const left = navy.slice();
    for (let i = 0; i < split; i++) {
      const ships = {};
      types.forEach((t, k) => {
        const n = i === split - 1 ? left[k] : Math.round(navy[k] * shares[i]);
        left[k] -= n;
        if (n > 0) ships[t] = n;
      });
      if (Object.keys(ships).length) this.S.fleets.push({ id: 'F' + this.S.nextId++, owner: c.id, zone: zones[i], ships, mission: 'patrol', move: null, name: names[i] });
    }
  },

  setupBlocs() {
    const E = this.E;
    this.blocs = {};
    this.relOverride = {};
    const src = E.modernData ? BLOCS : (E.blocs || {});
    for (const b in src) this.blocs[b] = new Set(src[b].filter((id) => this.S.countries[id]));
    const rels = E.modernData ? RELATION_OVERRIDES : (E.relations || []);
    for (const [a, b, v] of rels) if (this.S.countries[a] && this.S.countries[b]) this.relOverride[U.key(a, b)] = v;
    const pactBlocs = E.modernData ? PACT_BLOCS : (E.pactBlocs || []);
    for (const bl of pactBlocs) {
      const m = [...(this.blocs[bl] || [])];
      for (let i = 0; i < m.length; i++) for (let j = i + 1; j < m.length; j++) this.S.pacts[U.key(m[i], m[j])] = { type: 'defensive', since: 0 };
    }
    for (const [a, b, t] of (E.modernData ? START_PACTS : (E.pacts || []))) {
      if (this.S.countries[a] && this.S.countries[b]) this.S.pacts[U.key(a, b)] = { type: t, since: 0 };
    }
    for (const [a, b, t] of (E.reasons || [])) {
      if (this.S.countries[a] && this.S.countries[b]) this.S.cbs[a + '>' + b] = { type: t, until: CONFIG.war.casusBelliDays };
    }
  },

  // Neighbour colouring so adjacent countries never share a fill.
  assignColors() {
    const PALETTE = ['#e9c46a', '#9cc5a1', '#f4a582', '#a7c7e7', '#d4a5c9', '#c9d58b', '#f2cc8f', '#b5c99a',
      '#e6a8a8', '#9fc3c9', '#d9b38c', '#bfb3dd', '#f1d27a', '#a8d5ba', '#e8b4a0', '#c2cfe0'];
    const cs = Object.values(this.S.countries).sort((a, b) => b.gdp - a.gdp);
    for (const c of cs) {
      if (c.color) continue;
      const used = new Set();
      for (const n of this.neighbors(c.id)) { const nc = this.c(n); if (nc && nc.color) used.add(nc.color); }
      const start = Math.floor(U.hash(c.id) * PALETTE.length);
      let col = PALETTE[start];
      for (let i = 0; i < PALETTE.length; i++) { const p = PALETTE[(start + i) % PALETTE.length]; if (!used.has(p)) { col = p; break; } }
      c.color = col;
    }
  },

  // ---------------------------------------------------------------- derived data
  reindex() {
    this.owned = {};
    for (const id in this.S.regions) {
      const o = this.S.regions[id].owner;
      if (!o) continue;
      (this.owned[o] = this.owned[o] || []).push(id);
    }
    this._nb = {};
  },
  refreshStats(c) {
    const rs = (this.owned[c.id] || []).map((id) => this.S.regions[id]);
    c.gdp = U.sum(rs, (r) => r.gdp);
    c.pop = U.sum(rs, (r) => r.pop);
    c.area = U.sum(this.owned[c.id] || [], (id) => this.R[id].area);
  },
  neighbors(id) {
    if (this._nb && this._nb[id]) return this._nb[id];
    const out = new Set();
    for (const rid of this.owned[id] || []) for (const a of this.R[rid].adj) {
      const o = this.S.regions[a] && this.S.regions[a].owner;
      if (o && o !== id) out.add(o);
    }
    this._nb = this._nb || {};
    return (this._nb[id] = out);
  },
  zonesOf(id) {
    const z = new Set();
    for (const rid of this.owned[id] || []) for (const x of this.R[rid].zones) z.add(x);
    return z;
  },
  techFx(c) {
    const fx = {};
    for (const t of c.techs) { const d = CONFIG.techTree[t]; if (!d) continue; for (const k in d.fx) fx[k] = (fx[k] || 0) + d.fx[k]; }
    return fx;
  },
  armyRefUpkeep(troopsK) { return troopsK * CONFIG.military.refUpkeepPer1k * this.S.eraScale; },
  navyRefUpkeep(cid) {
    let s = 0;
    for (const f of this.S.fleets) if (f.owner === cid) for (const t in f.ships) s += f.ships[t] * CONFIG.ships[t].upkeep;
    return s * this.S.eraScale;
  },
  shipsOf(cid) {
    const out = { transport: 0, destroyer: 0, cruiser: 0, submarine: 0, carrier: 0 };
    for (const f of this.S.fleets) if (f.owner === cid) for (const t in f.ships) out[t] += f.ships[t];
    return out;
  },
  access(c, r) { return (c.access && c.access[r] != null) ? c.access[r] : c.res[r]; },
  shortage(c, r) { return this.access(c, r) < CONFIG.economy.resourceDeficitThreshold; },

  // ---------------------------------------------------------------- economy
  // Daily budget, broken down for the UI. Modules add lines through the 'budget' hook.
  budget(c) {
    const ec = CONFIG.economy, gov = this.gov(c), fx = c.fx || {};
    const b = { rev: {}, exp: {}, mult: {}, revenue: 0, expense: 0, net: 0 };
    let eff = 0, core = 0;
    for (const id of this.owned[c.id] || []) {
      const r = this.S.regions[id];
      const occ = r.occ ? r.occ.pct / 100 * CONFIG.war.occupationIncomeLoss : 0;
      eff += r.gdp * r.integ * (1 - occ);
      if (r.core === c.id) core += r.gdp * (1 - occ);
    }
    const st = U.lerp(ec.stabilityIncome[0], ec.stabilityIncome[1], c.stability / 100);
    let mult = gov.income * st * (1 + (fx.income || 0));
    if (c.govTransition > 0) mult *= CONFIG.stability.govTransitionIncome;
    if (this.shortage(c, 'oil')) mult *= 1 - ec.oilShortageIncome;
    b.mult = { government: gov.income, stability: st, tech: 1 + (fx.income || 0) };
    b.rev.tax = eff * ec.discretionaryRate * mult / 365;
    b.rev.defense = core * c.milPct / 100 / 365;
    b.exp.army = this.armyRefUpkeep(c.troops + U.sum(c.training, (t) => t.amt)) * c.costFactor / 365;
    b.exp.navy = this.navyRefUpkeep(c.id) * c.costFactor / 365;
    this.hook('budget', c, b, mult);
    if (c.treasury < 0) b.exp.interest = -c.treasury * ec.debtInterest / 365;
    b.revenue = U.sum(Object.values(b.rev));
    b.expense = U.sum(Object.values(b.exp));
    b.net = b.revenue - b.expense;
    return b;
  },

  recruitCost(c, k) {
    const m = CONFIG.military;
    let cost = this.armyRefUpkeep(k) * c.costFactor * m.recruitCostYears * this.gov(c).recruit * (1 + ((c.fx || {}).recruitCost || 0));
    if (this.shortage(c, 'metals')) cost *= 1 + CONFIG.economy.metalShortageCost;
    return cost;
  },
  maxTroops(c) { return c.pop * 1000 * CONFIG.military.maxMobilizationPct; },
  recruit(c, k) {
    k = Math.floor(+k);
    if (!(k > 0)) return { ok: false, why: 'Nothing to recruit.' };
    const cost = this.recruitCost(c, k);
    const queued = U.sum(c.training, (t) => t.amt);
    if (c.troops + queued + k > this.maxTroops(c)) return { ok: false, why: 'Manpower limit reached (' + U.troops(this.maxTroops(c)) + ').' };
    if (c.treasury < cost) return { ok: false, why: 'Not enough money (' + U.money(cost) + ').' };
    c.treasury -= cost;
    c.training.push({ amt: k, days: CONFIG.military.trainingDays });
    return { ok: true, cost };
  },
  disband(c, k) {
    if (!(+k > 0)) return 0;
    const free = c.troops - this.committedTroops(c);
    k = Math.min(k, Math.max(0, free));
    c.troops -= k;
    return k;
  },
  committedTroops(c) { return 0; }, // replaced by war module

  // ---------------------------------------------------------------- time
  tick() {
    const S = this.S;
    S.day++;
    this.hook('preDaily', S);
    const sc = CONFIG.stability, ec = CONFIG.economy;
    for (const c of Object.values(S.countries)) {
      if (!c.alive) continue;
      const b = this.budget(c);
      c.treasury += b.net;
      c.lastBudget = b;
      // training
      for (const t of c.training) t.days--;
      const done = c.training.filter((t) => t.days <= 0);
      if (done.length) {
        c.troops += U.sum(done, (t) => t.amt);
        c.training = c.training.filter((t) => t.days > 0);
        if (c.id === S.player) this.log(`${U.troops(U.sum(done, (t) => t.amt))} new ${this.E.troops} finished training.`, 'mil', [c.id]);
      }
      if (c.govTransition > 0) c.govTransition--;
      if (c.govCooldown > 0) c.govCooldown--;
      // debt spiral
      const cap = -b.revenue * 365 * ec.maxDebtYears;
      if (c.treasury < cap && c.troops > 1) {
        c.troops *= 0.995;
        if (c.id === S.player && S.day % 15 === 0) this.log('Unpaid soldiers are deserting. Cut costs or find income.', 'bad', [c.id]);
      }
      // stability
      c.stabTarget = this.stabilityTarget(c);
      c.stability += (c.stabTarget - c.stability) * sc.driftPerDay;
      c.stability = U.clamp(c.stability, 0, 100);
    }
    this.hook('daily', S);
    if (S.day % 30 === 0) {
      this.growth(30);
      this.hook('monthly', S);
    }
    this.emit();
  },

  stabilityTarget(c) {
    const sc = CONFIG.stability;
    let t = this.gov(c).stability;
    const parts = { base: t };
    parts.weariness = -c.weariness * sc.warWearinessWeight;
    if (c.treasury < 0) parts.debt = -CONFIG.economy.debtStabilityPenalty * Math.min(1, -c.treasury / Math.max(0.0001, (c.lastBudget ? c.lastBudget.revenue : 1) * 365));
    if (this.shortage(c, 'food')) parts.food = -CONFIG.economy.foodShortageStability;
    const occ = this.occupiedShare(c);
    if (occ > 0) parts.occupation = -occ * 100 * sc.occupationWeight;
    const extra = {};
    this.hook('stability', c, extra);
    Object.assign(parts, extra);
    c.stabParts = parts;
    return U.clamp(U.sum(Object.values(parts)), 0, 100);
  },
  occupiedShare(c) {
    let tot = 0, occ = 0;
    for (const id of this.owned[c.id] || []) { const r = this.S.regions[id]; tot += r.gdp; if (r.occ) occ += r.gdp * r.occ.pct / 100; }
    return tot > 0 ? occ / tot : 0;
  },
  growth(days) {
    const ec = CONFIG.economy, base = CONFIG.eraGrowth[this.S.era];
    for (const c of Object.values(this.S.countries)) {
      if (!c.alive) continue;
      let g = base + (c.stability - 50) * ec.stabilityGrowthPerPoint;
      if (this.atWar && this.atWar(c.id)) g -= ec.warGrowthPenalty;
      for (const id of this.owned[c.id] || []) {
        const r = this.S.regions[id];
        let gr = g - (r.occ ? r.occ.pct / 100 * ec.occupiedGrowthPenalty : 0);
        r.gdp *= 1 + gr * days / 365;
        r.pop *= 1 + Math.max(0, base * 0.6) * days / 365;
        if (r.integ < 1) r.integ = Math.min(1, r.integ + days / ec.integrationDays);
      }
      this.refreshStats(c);
    }
    this.S.worldGdp = U.sum(Object.values(this.S.regions), (r) => r.gdp);
  },

  // ---------------------------------------------------------------- territory
  transferRegion(rid, to, opts = {}) {
    const r = this.S.regions[rid];
    const from = r.owner;
    r.owner = to;
    r.occ = null;
    if (to && r.core !== to) r.integ = opts.integ != null ? opts.integ : CONFIG.economy.conqueredStartIntegration;
    if (to && r.core === to) r.integ = 1;
    this.reindex();
    if (from && this.c(from)) {
      this.refreshStats(this.c(from));
      if (!(this.owned[from] || []).length) this.kill(from, to);
    }
    if (to) this.refreshStats(this.c(to));
    this.hook('territory', rid, from, to);
    this.mapDirty = true;
  },
  kill(id, by) {
    const c = this.c(id);
    if (!c || !c.alive) return;
    c.alive = false; this.aliveVer++;
    c.troops = 0; c.training = [];
    this.S.fleets = this.S.fleets.filter((f) => f.owner !== id);
    for (const k of Object.keys(this.S.pacts)) if (k.split('|').includes(id)) delete this.S.pacts[k];
    this.S.trades = this.S.trades.filter((t) => t.a !== id && t.b !== id);
    this.hook('countryDied', id, by);
    this.log(`${c.name} has ceased to exist${by && this.c(by) ? ', absorbed by ' + this.c(by).name : ''}.`, 'war', [id, by]);
    if (id === this.S.player) this.S.gameOver = { won: false, text: `${c.name} has fallen.` };
  },

  // ---------------------------------------------------------------- log / events
  log(text, type = 'info', who = []) {
    this.S.log.push({ day: this.S.day, text, type, who: who.filter(Boolean) });
    if (this.S.log.length > 400) this.S.log.splice(0, this.S.log.length - 400);
    this.logDirty = true;
  },
  emit() { for (const f of this.listeners.change) f(); },
};

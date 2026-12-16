// Core rules: countries, troops and gold, attacks, boats, warships, trade, diplomacy, capitals, victory.
const G = {
  E: null, M: null, g: null, cat: null, S: null, eraId: null,
  get C() { return this.S.C; },
  get owner() { return this.S.owner; },

  // ================================================================ era catalog
  // Rasterizes the era map once and builds the list of countries the player can pick.
  prepareEra(id) {
    this.eraId = id; this.E = ERAS[id]; this.M = ERA_MAPS[id];
    const M = this.M, E = this.E, g = this.g = Grid.build(M);
    const regs = M.regions, kOf = {}, ids = [];
    for (const r of regs) if (r.owner && !(r.owner in kOf)) { kOf[r.owner] = ids.length; ids.push(r.owner); }
    const regK = regs.map((r) => (r.owner ? kOf[r.owner] : -1));
    const regCells = new Int32Array(regs.length);
    for (let c = 0; c < g.N; c++) if (g.region[c] >= 0) regCells[g.region[c]]++;
    let pop = 0, cells = 0;
    regs.forEach((r, ri) => { if (regCells[ri]) { pop += r.pop; cells += regCells[ri]; } });
    const meanDens = pop / Math.max(1, cells);
    const regW = regs.map((r, ri) => U.clamp(0.35 + 0.65 * Math.sqrt((r.pop / Math.max(1, regCells[ri])) / meanDens), 0.3, 3));
    g.weight = new Float32Array(g.N); g.cc = new Int16Array(g.N).fill(-1);
    for (let c = 0; c < g.N; c++) { const ri = g.region[c]; if (ri < 0) continue; g.weight[c] = regW[ri]; g.cc[c] = regK[ri]; }
    const cat = ids.map((id, k) => {
      const cur = (E.curated && E.curated[id]) || {};
      const core = regs.find((r) => r.id === id);
      return { k, id, name: cur.name || (core && core.name) || id.replace(/_/g, ' '), gov: cur.gov, color: cur.color || null,
        cells: 0, weight: 0, pop: 0, any: -1, core };
    });
    regs.forEach((r, ri) => { if (regK[ri] >= 0) cat[regK[ri]].pop += r.pop; });
    for (let c = 0; c < g.N; c++) { const k = g.cc[c]; if (k < 0) continue; const x = cat[k]; x.cells++; x.weight += g.weight[c]; if (x.any < 0) x.any = c; }
    for (const x of cat) {
      if (!x.gov || !E.govs.includes(x.gov)) x.gov = E.year < 1900 ? 'mon' : E.govs[0];
      x.capital = x.cells ? this.findCapital(x) : -1;
    }
    this.assignColors(cat);
    this.cat = cat;
    this.landTotal = 0; for (let c = 0; c < g.N; c++) if (g.region[c] >= 0) this.landTotal++;
  },
  findCapital(x) {
    const g = this.g;
    let lab = null;
    if (x.core && x.core.label) lab = U.proj(x.core.label[0], x.core.label[1]);
    if (!lab) {
      const regs = this.M.regions.filter((r) => r.owner === x.id).sort((a, b) => b.area - a.area);
      if (regs.length) lab = U.proj(regs[0].label[0], regs[0].label[1]);
    }
    if (!lab) return x.any;
    const c0 = Grid.cellAt(g, lab[0], lab[1]);
    const near = c0 >= 0 ? this.nearestCell(c0, (c) => g.cc[c] === x.k, 60) : -1;
    return near >= 0 ? near : x.any;
  },
  // Square-ring search outward from c for a tile that passes test.
  nearestCell(c, test, maxR) {
    const g = this.g, i0 = c % g.cols, j0 = (c / g.cols) | 0;
    if (test(c)) return c;
    for (let r = 1; r <= maxR; r++) {
      for (let d = -r; d <= r; d++) {
        const pts = [[i0 + d, j0 - r], [i0 + d, j0 + r], [i0 - r, j0 + d], [i0 + r, j0 + d]];
        for (const [i, j] of pts) {
          if (i < 0 || j < 0 || i >= g.cols || j >= g.rows) continue;
          const n = j * g.cols + i;
          if (test(n)) return n;
        }
      }
    }
    return -1;
  },
  // Curated colours stay; everyone else gets a pastel hue as far as possible from their neighbours' hues.
  assignColors(cat) {
    const g = this.g, adj = cat.map(() => new Set());
    for (let c = 0; c < g.N; c++) {
      const a = g.cc[c]; if (a < 0) continue;
      const r = c + 1, d = c + g.cols;
      if ((c % g.cols) < g.cols - 1 && g.cc[r] >= 0 && g.cc[r] !== a) { adj[a].add(g.cc[r]); adj[g.cc[r]].add(a); }
      if (d < g.N && g.cc[d] >= 0 && g.cc[d] !== a) { adj[a].add(g.cc[d]); adj[g.cc[d]].add(a); }
    }
    const hueOf = (hex) => {
      const [r, gg, b] = U.hexToRgb(hex).map((v) => v / 255), mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), d = mx - mn;
      if (!d) return 0;
      let h = mx === r ? ((gg - b) / d) % 6 : mx === gg ? (b - r) / d + 2 : (r - gg) / d + 4;
      return (h * 60 + 360) % 360;
    };
    const hue = cat.map((x) => (x.color ? hueOf(x.color) : null));
    const order = cat.map((x) => x.k).sort((a, b) => cat[b].weight - cat[a].weight);
    for (const k of order) {
      const x = cat[k];
      if (!x.color) {
        const taken = [...adj[k]].map((n) => hue[n]).filter((h) => h != null);
        let best = 0, bd = -1;
        const off = U.hash(x.id) * 360;
        for (let s = 0; s < 36; s++) {
          const h = (off + s * 10) % 360;
          const dmin = taken.length ? Math.min(...taken.map((t) => { const dd = Math.abs(t - h) % 360; return Math.min(dd, 360 - dd); })) : 180;
          if (dmin > bd) { bd = dmin; best = h; }
        }
        hue[k] = best;
        x.color = U.hsl(best, 42 + U.hash(x.id + 's') * 18, 66 + U.hash(x.id + 'l') * 8);
      }
      x.rgb = U.hexToRgb(x.color);
    }
  },

  // ================================================================ new game
  newGame(opt) {
    const g = this.g, cat = this.cat, D = CONFIG.difficulty[opt.difficulty || 'easy'];
    const others = cat.filter((x) => x.cells > 0 && x.k !== opt.player).sort((a, b) => b.weight - a.weight);
    const ais = opt.aiCount ? others.slice(0, opt.aiCount) : others;
    const C = [null], idxOfK = new Int16Array(cat.length);
    const add = (x, ai) => {
      const c = { i: C.length, k: x.k, id: x.id, name: x.name, color: x.color, rgb: x.rgb, gov: ai ? x.gov : (opt.gov || x.gov),
        ai, alive: true, tiles: 0, weight: 0, sx: 0, sy: 0, troops: 0, gold: 0, techs: CONFIG.tech.map(() => false),
        capital: x.capital, border: new Set(), coast: new Set(), coastArr: [], warships: 0, boats: 0, away: 0, fx: {},
        label: { c: x.capital, size: 0 }, opinion: (U.hash(x.id + 'op') - 0.5) * 0.4, aggr: 0.6 + U.hash(x.id + 'ag') * 0.8,
        next: { think: 0, naval: 0, dip: 0, tech: 0 }, goldRate: 0, farW: 0, distrust: 0, startTiles: 0 };
      idxOfK[x.k] = c.i; C.push(c); return c;
    };
    add(cat[opt.player], false);
    for (const x of ais) add(x, true);
    const owner = new Int16Array(g.N);
    for (let c = 0; c < g.N; c++) owner[c] = g.region[c] < 0 ? -1 : (g.cc[c] >= 0 ? idxOfK[g.cc[c]] : 0);
    this.S = {
      C, owner, D, diffId: opt.difficulty || 'easy', time: 0, ticks: 0, speed: 1, paused: false, player: 1,
      rel: new Map(), attacks: [], ships: [], routes: [], proposals: [], nextProposal: 1, share: 0.3, gameOver: null,
      pending: [], conquered: 0, startOpts: opt, lastAiOffer: 0, takeover: 0,
    };
    for (let c = 0; c < g.N; c++) { const o = owner[c]; if (o > 0) this.gain(C[o], c); }
    for (let c = 0; c < g.N; c++) if (owner[c] > 0) this.updBorder(c);
    this.startingBuildings();
    for (const c of C) {
      if (!c) continue;
      this.computeFx(c);
      c.troops = this.maxTroops(c) * CONFIG.troops.startShare;
      if (!c.ai) c.troops = Math.max(c.troops, this.maxTroops(c) * CONFIG.troops.playerStartFloor);
      c.gold = this.goldRate(c) * CONFIG.gold.startSeconds;
      c.coastArr = [...c.coast];
      c.startTiles = c.tiles;
      c.next.think = 2 + (c.i % 20) * 0.1;
    }
    this.updateLabels();
  },

  // After loading a save: rebuild everything that is derived from land ownership.
  rebuildDerived() {
    const S = this.S, g = this.g;
    for (let c = 0; c < g.N; c++) { const o = S.owner[c]; if (o > 0) this.gain(S.C[o], c); }
    for (let c = 0; c < g.N; c++) if (S.owner[c] > 0) this.updBorder(c);
    for (const c of S.C) if (c) { this.computeFx(c); c.coastArr = [...c.coast]; }
    for (const at of S.attacks) { at.cands = []; this.seed(at); if (at.landing >= 0) at.cands.push(at.landing); }
    S.bAt = new Map(S.buildings.map((b) => [b.cell, b])); S.bver = (S.bver || 0) + 1; if (!(S.linesDirty instanceof Set)) S.linesDirty = new Set();
    this.updateLabels();
  },
  gain(c, cell) { const g = this.g; c.tiles++; c.weight += g.weight[cell]; c.farW += this.farLoss(c, cell); c.sx += cell % g.cols; c.sy += (cell / g.cols) | 0; if (g.coast[cell]) c.coast.add(cell); },
  lose(c, cell) { const g = this.g; c.tiles--; c.weight -= g.weight[cell]; c.farW -= this.farLoss(c, cell); c.sx -= cell % g.cols; c.sy -= (cell / g.cols) | 0; c.border.delete(cell); if (g.coast[cell]) c.coast.delete(cell); },
  // Player only: land far from the capital grows fewer troops (a mild brake on huge empires).
  farLoss(c, cell) {
    if (c.ai) return 0;
    const F = CONFIG.troops.far, d = this.cellDist(cell, c.capital);
    return d <= F.start ? 0 : this.g.weight[cell] * Math.min(F.max, (d - F.start) / F.range);
  },

  // A tile is a border tile if any land neighbour has a different owner.
  updBorder(cell) {
    const o = this.S.owner[cell]; if (o <= 0) return;
    const owner = this.S.owner;
    let b = false;
    Grid.each4(this.g, cell, (n) => { if (owner[n] >= 0 && owner[n] !== o) b = true; });
    if (b) this.S.C[o].border.add(cell); else this.S.C[o].border.delete(cell);
  },

  setOwner(cell, o) {
    const S = this.S, old = S.owner[cell];
    if (old === o || old < 0) return;
    if (old > 0) this.lose(S.C[old], cell);
    S.owner[cell] = o;
    if (o > 0) this.gain(S.C[o], cell);
    this.updBorder(cell);
    Grid.each4(this.g, cell, (n) => this.updBorder(n));
    if (typeof MapView !== 'undefined') MapView.touch(cell);
    if (o > 0 && S.bAt.has(cell)) this.captureBuilding(cell, o);
    if (old > 0) {
      const L = S.C[old];
      if (L.tiles === 0) S.pending.push(['dead', old, o]);
      else if (o > 0 && L.tiles <= Math.max(CONFIG.conquest.mergeTiles, L.startTiles * CONFIG.conquest.mergeShare)) S.pending.push(['annex', old, o]);
      else if (o > 0 && cell === L.capital) S.pending.push([this.isPlayer(o) || this.isPlayer(old) ? 'annex' : 'capital', old, o]);
    }
  },

  // ================================================================ economy
  computeFx(c) {
    const fx = { strength: 0, speed: 0, gold: 0, navy: 0, growth: 0, trade: 0, defense: 0, maxTroops: 0 };
    CONFIG.tech.forEach((t, i) => { if (c.techs[i]) fx[t.fx] += t.v; });
    const gv = CONFIG.governments[c.gov]; if (gv) fx[gv.fx] += gv.v;
    c.fx = fx;
  },
  maxTroops(c) { return (CONFIG.troops.base + CONFIG.troops.perWeight * (c.weight - c.farW)) * (1 + c.fx.maxTroops) * (1 + Math.min(CONFIG.buildings.cap, CONFIG.buildings.city.troops * this.bfx(c).city)); },
  goldRate(c) { return CONFIG.gold.perWeight * Math.pow(Math.max(1, c.weight), CONFIG.gold.exponent) * (1 + c.fx.gold) * (1 + Math.min(CONFIG.buildings.cap, CONFIG.buildings.city.gold * this.bfx(c).city)); },
  atk(c) { return (1 + c.fx.strength) * (c.ai ? this.S.D.strength : this.S.D.playerStrength); },
  def(c) {
    const A = CONFIG.attack;
    const small = 1 + A.smallCountryBonus * Math.max(0, 1 - c.tiles / A.smallCountryTiles);
    return (1 + c.fx.strength) * (1 + c.fx.defense) * A.defenseBonus * small * (c.ai ? this.S.D.strength : this.S.D.playerStrength);
  },
  // Troops away on attacks and boats count against the cap, so you cannot bank troops by attacking.
  economy(c, dt) {
    const T = CONFIG.troops, max = this.maxTroops(c), total = c.troops + c.away;
    if (total < max) {
      const late = !c.ai && this.S.aliveAI <= T.lateGame.alive ? T.lateGame.growth : 1;
      const f = this.bfx(c), B = CONFIG.buildings;
      const rate = T.growth * (1 + c.fx.growth) * (1 + Math.min(B.cap, B.city.growth * f.city + B.factory.growth * f.factory)) * (c.ai ? this.S.D.growth : late * this.S.D.playerGrowth);
      c.troops += Math.min(max - total, rate * max * dt * Math.max(0.04, 1 - total / max));
    } else if (c.troops > max) c.troops -= (c.troops - max) * T.overflowDecay * dt;
    c.goldRate = this.goldRate(c);
    c.gold += c.goldRate * dt;
  },

  // ================================================================ relations
  rel(a, b) {
    const k = a < b ? a * 8192 + b : b * 8192 + a;
    let r = this.S.rel.get(k);
    if (!r) { r = { ally: false, war: false, route: null, truce: 0, peaceAsk: 0, warStart: 0, tilesAtStart: {} }; this.S.rel.set(k, r); }
    return r;
  },
  status(a, b) { if (a === b) return 'self'; const r = this.rel(a, b); return r.war ? 'war' : r.ally ? 'ally' : 'neutral'; },
  atWar(a) { const out = []; for (const c of this.S.C) if (c && c.alive && c.i !== a && this.rel(a, c.i).war) out.push(c.i); return out; },
  allies(a) { const out = []; for (const c of this.S.C) if (c && c.alive && c.i !== a && this.rel(a, c.i).ally) out.push(c.i); return out; },
  isPlayer(i) { return i === this.S.player; },
  name(i) { return i > 0 ? this.S.C[i].name : 'empty land'; },

  declareWar(a, b) {
    const r = this.rel(a, b), S = this.S;
    if (r.war || r.ally || (!this.isPlayer(a) && S.time < r.truce)) return false;
    r.war = true; r.warStart = S.time; r.tilesAtStart = { [a]: S.C[a].tiles, [b]: S.C[b].tiles };
    if (r.route) this.cancelTrade(a, b, true);
    S.C[b].opinion -= 0.4;
    if (this.isPlayer(a) || this.isPlayer(b)) this.event('war', this.isPlayer(a) ? b : a, 'war');
    return true;
  },
  makePeace(a, b, why) {
    const r = this.rel(a, b), S = this.S;
    if (!r.war) return;
    r.war = false; r.truce = S.time + CONFIG.diplomacy.truceSeconds;
    for (const at of S.attacks) if ((at.from === a && at.to === b) || (at.from === b && at.to === a)) { S.C[at.from].troops += at.troops; at.troops = 0; at.dead = true; }
    if (this.isPlayer(a) || this.isPlayer(b)) this.event('peace', this.isPlayer(a) ? b : a, 'peace');
    if (this.S.takeover && (this.S.takeover === a || this.S.takeover === b) && (this.isPlayer(a) || this.isPlayer(b))) this.S.takeover = 0;
  },
  ally(a, b) {
    const r = this.rel(a, b); if (r.war) return false;
    r.ally = true;
    if (this.isPlayer(a) || this.isPlayer(b)) this.event('ally', this.isPlayer(a) ? b : a, 'ally');
    return true;
  },
  cancelAlliance(a, b) {
    const r = this.rel(a, b); if (!r.ally) return;
    r.ally = false; this.S.C[b].opinion -= 0.3;
    if (this.isPlayer(a)) { this.event('unally', b); this.betrayal(b); }
    else if (this.isPlayer(b)) this.event('unally', a);
  },
  // Breaking an alliance: AIs near you or near the betrayed refuse your alliance and trade offers for a while.
  betrayal(victim) {
    const S = this.S, near = new Set([...this.contacts(S.player).keys(), ...this.contacts(victim).keys(), victim]);
    for (const o of near) if (o > 0 && o !== S.player && S.C[o].alive) S.C[o].distrust = S.time + CONFIG.diplomacy.distrustSeconds;
  },
  // ================================================================ trade
  startTrade(a, b) {
    const S = this.S, r = this.rel(a, b), A = S.C[a], B = S.C[b];
    if (r.war || r.route) return false; // no cap: you can trade with everyone at once
    // Connected by land (shared border or any land path): a rail line from their capital to the nearest land of ours.
    // Otherwise trade boats over the sea.
    const own = S.owner, rail = Grid.straighten(this.g, Grid.landPath(this.g, [B.capital], (c) => own[c] === a, 70000), true);
    let path = null;
    if (!rail) { // sea trade runs port to port
      const pa = this.portWater(a), pb = this.portWater(b);
      if (pa.size && pb.size) path = Grid.waterPath(this.g, [...pb], (c) => pa.has(c), 60000);
    }
    if (path) path = Grid.straighten(this.g, path, false);
    const len = rail ? rail.length : path ? path.length : Math.max(10, this.cellDist(A.capital, B.capital));
    const route = { a, b, kind: rail ? 'rail' : path ? 'sea' : 'none', path, rail, len, t: CONFIG.trade.interval * Math.random(), dir: 0 };
    r.route = route; S.routes.push(route); S.routesVer = (S.routesVer || 0) + 1;
    if (this.isPlayer(a) || this.isPlayer(b)) this.event('trade', this.isPlayer(a) ? b : a, 'trade');
    return true;
  },
  routesOf(i) { let n = 0; for (const r of this.S.routes) if (r.a === i || r.b === i) n++; return n; },
  cancelTrade(a, b, quiet) {
    const S = this.S, r = this.rel(a, b);
    if (!r.route) return;
    const route = r.route; r.route = null;
    S.routes = S.routes.filter((x) => x !== route); S.routesVer = (S.routesVer || 0) + 1;
    for (const s of S.ships) if (s.route === route) s.dead = true;
    if (!quiet && (this.isPlayer(a) || this.isPlayer(b))) this.event('untrade', this.isPlayer(a) ? b : a);
  },
  payout(route, side) {
    const T = CONFIG.trade, c = this.S.C[side];
    return T.payout * Math.pow(route.len, T.lengthExp) * (1 + c.fx.trade);
  },
  tradeTick(dt) {
    const S = this.S, T = CONFIG.trade;
    for (const r of S.routes) {
      r.t += dt;
      if (r.t < T.interval) continue;
      r.t = 0;
      const fromA = r.dir === 0; r.dir ^= 1;
      const owner = fromA ? r.a : r.b;
      if (r.kind === 'rail') S.ships.push({ kind: 'train', owner, route: r, path: r.rail, rev: !fromA, pos: 0, hp: 1, speed: T.trainSpeed });
      else if (r.kind === 'sea') S.ships.push({ kind: 'trade', owner, route: r, path: r.path, rev: !fromA, pos: 0, hp: T.shipHp, speed: T.shipSpeed });
      else this.paid(r);
    }
  },
  paid(r) {
    const S = this.S, A = S.C[r.a], B = S.C[r.b];
    if (!A.alive || !B.alive) return;
    A.gold += this.payout(r, r.a); B.gold += this.payout(r, r.b);
  },

  // ================================================================ attacks
  waterTouches(w, i) { let t = false; const o = this.S.owner; Grid.each4(this.g, w, (n) => { if (o[n] === i) t = true; }); return t; },
  touchesAt(cell, i) { let t = false; const o = this.S.owner; Grid.each4(this.g, cell, (n) => { if (o[n] === i) t = true; }); return t; },
  cellDist(a, b) { const g = this.g; return Math.hypot((a % g.cols) - (b % g.cols), ((a / g.cols) | 0) - ((b / g.cols) | 0)); },
  // owner -> number of border contacts (0 = empty land)
  contacts(i) {
    const m = new Map(), o = this.S.owner;
    for (const c of this.S.C[i].border) Grid.each4(this.g, c, (n) => { const x = o[n]; if (x >= 0 && x !== i) m.set(x, (m.get(x) || 0) + 1); });
    return m;
  },
  // Is the patch of `o` land that contains `cell` connected to country i by land (bounded search)?
  landReach(i, cell, o, limit) {
    const g = this.g, own = this.S.owner, st = ++g.stamp, q = g.queue;
    let h = 0, t = 0; q[t++] = cell; g.seen[cell] = st;
    while (h < t && t < limit) {
      const c = q[h++];
      let hit = false;
      Grid.each4(g, c, (n) => {
        if (own[n] === i) hit = true;
        else if (own[n] === o && g.seen[n] !== st) { g.seen[n] = st; q[t++] = n; }
      });
      if (hit) return true;
    }
    return false;
  },
  // Can country i attack the tile? Returns { ok, why, mode: 'land' | 'boat', target }.
  canAttack(i, cell) {
    const S = this.S, o = S.owner[cell];
    if (o < 0) return { ok: false, why: 'That is water.', code: 'water' };
    if (o === i) return { ok: false, why: 'That is your land.', code: 'own' };
    if (o > 0) {
      const r = this.rel(i, o);
      if (r.ally) return { ok: false, why: `${this.name(o)} is your ally.`, code: 'ally' };
    }
    // Attacking someone you are not at war with simply starts the war.
    const declare = o > 0 && !this.rel(i, o).war;
    if (this.landReach(i, cell, o, 5000)) return { ok: true, mode: 'land', target: o, declare };
    if (!S.C[i].coast.size) return { ok: false, why: 'No sea route: you have no coastline.', code: 'sea' };
    return { ok: true, mode: 'boat', target: o, declare };
  },
  sendTroops(i, share) { const c = this.S.C[i]; return Math.floor(c.troops * share); },

  attack(i, cell, troops) {
    const chk = this.canAttack(i, cell);
    if (!chk.ok) return chk;
    if (troops < CONFIG.attack.minTroops) return { ok: false, why: 'Not enough troops.', code: 'troops' };
    if (chk.declare && !this.declareWar(i, chk.target)) return { ok: false, why: `Can't attack ${this.name(chk.target)} right now.`, code: 'no' };
    if (chk.mode === 'boat') return this.launchBoat(i, cell, troops);
    this.landAttack(i, chk.target, troops, cell);
    return { ok: true, mode: 'land', target: chk.target };
  },
  landAttack(i, to, troops, aim) {
    const S = this.S, A = S.C[i], g = this.g;
    A.troops -= troops;
    let at = S.attacks.find((x) => x.from === i && x.to === to && !x.dead && x.landing < 0);
    if (!at) { at = { from: i, to, troops: 0, cands: [], landing: -1, aimI: -1, aimJ: -1 }; S.attacks.push(at); this.seed(at); }
    at.troops += troops;
    if (aim != null && aim >= 0) { at.aimI = aim % g.cols; at.aimJ = (aim / g.cols) | 0; }
    if (typeof Sound !== 'undefined' && this.isPlayer(i)) Sound.play('attack');
  },
  seed(at) {
    const o = this.S.owner, A = this.S.C[at.from];
    for (const c of A.border) Grid.each4(this.g, c, (n) => { if (o[n] === at.to) at.cands.push(n); });
  },
  tileCost(A, to, cell) {
    const K = CONFIG.attack, w = this.g.weight[cell];
    if (to === 0) return K.neutralCost * w / this.atk(A);
    const B = this.S.C[to];
    const dens = B.troops / Math.max(1, B.weight);
    let cost = Math.max(K.minTileCost, dens * w) * this.def(B) / this.atk(A);
    cost *= this.defenseMult(B, cell);
    // A capital is defended by a real share of the whole army: you need a bigger force there, not just a lucky spearhead.
    if (cell === B.capital) cost = Math.max(cost * K.capitalMult, B.troops * K.capitalArmy * this.def(B) / this.atk(A)) * (B.ai ? 1 : this.S.D.playerCapital);
    return cost;
  },
  pickCell(at) {
    const cands = at.cands, own = this.S.owner, g = this.g;
    let best = -1, bs = -Infinity;
    const picks = [];
    const samples = at.takeover ? 18 : 6, bias = at.takeover ? CONFIG.attack.takeoverBias : CONFIG.attack.clickBias;
    for (let s = 0; s < samples && cands.length; s++) {
      const k = (Math.random() * cands.length) | 0;
      if (picks.includes(k)) continue;
      picks.push(k);
    }
    const bad = [];
    for (const k of picks) {
      const c = cands[k];
      if (own[c] !== at.to || (c !== at.landing && !this.touchesAt(c, at.from))) { bad.push(k); continue; }
      let n = 0; Grid.each4(g, c, (x) => { if (own[x] === at.from) n++; });
      let s = n + Math.random() * 0.8;
      if (at.aimI >= 0) s -= Math.hypot((c % g.cols) - at.aimI, ((c / g.cols) | 0) - at.aimJ) * bias;
      if (s > bs) { bs = s; best = k; }
    }
    const res = best >= 0 ? cands[best] : -1;
    const rm = best >= 0 ? bad.concat([best]) : bad;
    rm.sort((a, b) => b - a);
    for (const k of rm) { cands[k] = cands[cands.length - 1]; cands.pop(); }
    return res;
  },
  attackTick() {
    const S = this.S, K = CONFIG.attack, own = S.owner;
    for (const at of S.attacks) {
      if (at.dead) continue;
      const A = S.C[at.from];
      if (!A.alive || (at.to > 0 && (!S.C[at.to].alive || !this.rel(at.from, at.to).war))) { if (A.alive) A.troops += at.troops; at.dead = true; continue; }
      // More troops than the defender = faster front (3x rolls through, close fights crawl).
      const ratio = at.to === 0 ? K.neutralSpeed : U.clamp(Math.pow(at.troops / Math.max(1, S.C[at.to].troops), K.ratioExp), K.ratioMin, K.ratioMax);
      if (at.takeover && at.to > 0) { const cap = S.C[at.to].capital; at.aimI = cap % this.g.cols; at.aimJ = (cap / this.g.cols) | 0; }
      let n = Math.ceil(K.speed * Math.sqrt(at.cands.length) * (1 + A.fx.speed) * ratio);
      let tries = n * 3;
      while (n > 0 && tries-- > 0 && at.cands.length) {
        const cell = this.pickCell(at);
        if (cell < 0) continue;
        const cost = this.tileCost(A, at.to, cell);
        if (at.troops < cost) { at.spent = true; at.troops = 0; break; }
        at.troops -= cost;
        if (at.to > 0) {
          const B = S.C[at.to];
          B.troops = Math.max(0, B.troops - (B.troops / Math.max(1, B.weight)) * this.g.weight[cell] * K.defenderLoss);
          const pl = B.gold / Math.max(1, B.tiles) * K.plunder; B.gold -= pl; A.gold += pl;
        }
        const room = this.maxTroops(A) - A.troops - A.away;
        if (room > 0) A.troops += Math.min(room, CONFIG.troops.perWeight * this.g.weight[cell] * (at.to > 0 ? K.conscript : K.conscriptNeutral));
        this.setOwner(cell, at.from);
        if (cell === at.landing) at.landing = -1;
        Grid.each4(this.g, cell, (x) => { if (own[x] === at.to) at.cands.push(x); });
        n--;
      }
      if (!at.cands.length || at.troops <= 0) {
        if (at.troops > 0) A.troops += at.troops;
        at.dead = true;
      }
    }
    if (S.attacks.some((a) => a.dead)) S.attacks = S.attacks.filter((a) => !a.dead);
  },

  // ================================================================ ships
  launchBoat(i, cell, troops) {
    const S = this.S, A = S.C[i], g = this.g, own = S.owner;
    if (A.boats >= CONFIG.boats.maxPerCountry) return { ok: false, why: `You already have ${CONFIG.boats.maxPerCountry} boats at sea.`, code: 'boats' };
    const o = own[cell];
    let land = g.coast[cell] ? cell : this.nearestCell(cell, (c) => g.coast[c] && own[c] === o, 25);
    if (land < 0) return { ok: false, why: 'Tap closer to their coast to land by sea.', code: 'sea' };
    const pw = this.portWater(i);
    if (!pw.size) return { ok: false, why: 'You need a port.', code: 'port' };
    const path = Grid.waterPath(g, Grid.waterAround(g, land), (c) => pw.has(c), 60000);
    if (!path) return { ok: false, why: 'No sea route there.', code: 'sea' };
    A.troops -= troops; A.boats++;
    S.ships.push({ kind: 'boat', owner: i, troops, path, rev: false, pos: 0, hp: CONFIG.boats.hp, speed: CONFIG.boats.speed, target: land });
    if (typeof Sound !== 'undefined' && this.isPlayer(i)) Sound.play('attack');
    return { ok: true, mode: 'boat', target: o };
  },
  warshipCost(c) { const W = CONFIG.warships; return Math.round(W.cost * (1 + W.costGrowth * c.warships)); },
  buildWarship(i) {
    const S = this.S, c = S.C[i], W = CONFIG.warships, g = this.g;
    const ports = this.owned(i, 'port');
    if (!ports.length) return { ok: false, why: 'You need a port.', code: 'port' };
    if (c.warships >= W.max) return { ok: false, why: 'Your navy is at its limit.' };
    const cost = this.warshipCost(c);
    if (c.gold < cost) return { ok: false, why: `Need ${U.num(cost)} gold.` };
    const water = Grid.waterAround(g, ports[(Math.random() * ports.length) | 0].cell);
    if (!water.length) return { ok: false, why: 'No open water near your ports.' };
    c.gold -= cost; c.warships++;
    const w = water[0];
    S.ships.push({ kind: 'war', owner: i, x: w % g.cols + 0.5, y: ((w / g.cols) | 0) + 0.5, hp: W.hp, goal: null, tgt: null, stuck: 0, scan: 0 });
    return { ok: true };
  },
  shipPos(s) {
    if (s.kind === 'war') return [s.x, s.y];
    const p = s.path, n = p.length, g = this.g;
    const f = Math.min(s.pos, n - 1), k = Math.floor(f), t = f - k;
    const a = s.rev ? p[n - 1 - k] : p[k], b = s.rev ? p[Math.max(0, n - 2 - k)] : p[Math.min(n - 1, k + 1)];
    const ax = a % g.cols + 0.5, ay = ((a / g.cols) | 0) + 0.5, bx = b % g.cols + 0.5, by = ((b / g.cols) | 0) + 0.5;
    return [ax + (bx - ax) * t, ay + (by - ay) * t];
  },
  shipTick() {
    const S = this.S, g = this.g, W = CONFIG.warships;
    for (const s of S.ships) {
      if (s.dead) continue;
      if (!S.C[s.owner].alive) { s.dead = true; continue; }
      if (s.kind === 'war') { this.warshipMove(s); continue; }
      s.pos += s.speed;
      if (s.pos >= s.path.length - 1) { s.dead = true; s.kind === 'boat' ? this.boatArrive(s) : s.line ? this.payLine(s) : this.paid(s.route); }
    }
    // combat
    const wars = S.ships.filter((s) => s.kind === 'war' && !s.dead);
    for (const w of wars) {
      if (--w.scan <= 0) {
        w.scan = 5; w.tgt = null;
        let bd = W.sight * W.sight;
        for (const o of S.ships) {
          if (o.dead || o === w || o.kind === 'train' || o.owner === w.owner || !this.rel(w.owner, o.owner).war) continue;
          const [ox, oy] = this.shipPos(o), d = (ox - w.x) ** 2 + (oy - w.y) ** 2;
          if (d < bd) { bd = d; w.tgt = o; }
        }
      }
      const t = w.tgt;
      if (t && !t.dead) {
        const [tx, ty] = this.shipPos(t);
        if ((tx - w.x) ** 2 + (ty - w.y) ** 2 <= W.range * W.range) {
          t.hp -= W.damage * (1 + S.C[w.owner].fx.navy);
          w.firing = 3;
          if (t.hp <= 0) this.sink(t, w.owner);
        }
      }
      if (w.firing) w.firing--;
    }
    if (S.ships.some((s) => s.dead)) S.ships = S.ships.filter((s) => !s.dead);
  },
  sink(s, by) {
    const S = this.S;
    s.dead = true;
    if (s.kind === 'boat') S.C[s.owner].boats--;
    if (s.kind === 'war') S.C[s.owner].warships--;
    const name = s.kind === 'war' ? this.E.ships.war : s.kind === 'boat' ? this.E.ships.boat : this.E.ships.trade;
    if (this.isPlayer(s.owner) || this.isPlayer(by)) { const [x, y] = this.shipPos(s); this.event('sink', -1, this.isPlayer(by) ? 'capture' : null, { gx: x, gy: y, good: this.isPlayer(by), name }); }
  },
  boatArrive(s) {
    const S = this.S, i = s.owner, A = S.C[i], t = s.target, o = S.owner[t];
    A.boats--;
    if (o === i) { A.troops += s.troops; return; }
    if (o > 0 && !this.rel(i, o).war) { A.troops += s.troops; return; }
    const at = { from: i, to: o, troops: s.troops, cands: [t], landing: t, aimI: -1, aimJ: -1, takeover: !!s.takeover };
    S.attacks.push(at);
  },
  warshipMove(w) {
    const S = this.S, g = this.g, W = CONFIG.warships, c = S.C[w.owner];
    let gx, gy;
    if (w.tgt && !w.tgt.dead) [gx, gy] = this.shipPos(w.tgt);
    else {
      if (!w.goal || w.stuck > 25 || (Math.abs(w.goal[0] - w.x) + Math.abs(w.goal[1] - w.y) < 2)) {
        w.stuck = 0;
        const arr = c.coastArr;
        let pick = null;
        for (let k = 0; k < 12 && arr.length; k++) {
          const x = arr[(Math.random() * arr.length) | 0];
          const xi = x % g.cols, xj = (x / g.cols) | 0;
          if (Math.abs(xi - w.x) + Math.abs(xj - w.y) > W.patrolRadius) continue;
          const wa = Grid.waterAround(g, x); if (!wa.length) continue;
          pick = [wa[0] % g.cols + 0.5, ((wa[0] / g.cols) | 0) + 0.5]; break;
        }
        w.goal = pick || [w.x, w.y];
      }
      [gx, gy] = w.goal;
    }
    const dx = gx - w.x, dy = gy - w.y, d = Math.hypot(dx, dy);
    if (d < 0.5) return;
    const sp = Math.min(W.speed, d), base = Math.atan2(dy, dx);
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
      const nx = w.x + Math.cos(base + off) * sp, ny = w.y + Math.sin(base + off) * sp;
      const cell = Math.floor(ny) * g.cols + Math.floor(nx);
      if (nx < 0 || ny < 0 || nx >= g.cols || ny >= g.rows || g.region[cell] >= 0) continue;
      w.x = nx; w.y = ny; w.dir = base + off; if (off) w.stuck++; return;
    }
    w.stuck += 5;
  },

  // ================================================================ tech
  // Base price plus some seconds of income, rounded to 100, so a big empire still has to save up.
  techCost(c, t) { const T = CONFIG.tech[t]; return Math.round((T.cost + (T.income || 0) * this.goldRate(c)) / 100) * 100; },
  buyTech(i, t) {
    const c = this.S.C[i];
    if (c.techs[t]) return { ok: false, why: 'Already researched.' };
    const cost = this.techCost(c, t);
    if (c.gold < cost) return { ok: false, why: `Need ${U.num(cost)} gold.` };
    c.gold -= cost; c.techs[t] = true; this.computeFx(c);
    return { ok: true };
  },

  // ================================================================ proposals (AI -> player)
  propose(from, to, kind) {
    const S = this.S;
    if (this.isPlayer(to)) {
      if (S.proposals.some((p) => p.from === from && p.kind === kind)) return;
      S.proposals.push({ id: S.nextProposal++, from, kind, shown: -1 });
      return;
    }
    if (AI.decide(to, from, kind)) this.accept(from, to, kind);
  },
  accept(a, b, kind) {
    if (kind === 'ally') this.ally(a, b);
    else if (kind === 'trade') this.startTrade(a, b);
    else if (kind === 'peace') this.makePeace(a, b);
  },
  answer(id, yes) {
    const S = this.S, p = S.proposals.find((x) => x.id === id);
    if (!p) return;
    S.proposals = S.proposals.filter((x) => x !== p);
    if (!S.C[p.from].alive) return;
    if (yes) this.accept(p.from, S.player, p.kind);
    else S.C[p.from].opinion -= 0.1;
  },

  // ================================================================ tick
  tick() {
    const S = this.S, dt = CONFIG.tickMs / 1000;
    if (S.gameOver && !S.gameOver.watch) return;
    S.time += dt; S.ticks++;
    S.searches = 1; // expensive AI sea searches allowed this tick (keeps frames smooth with 150+ AIs)
    let alive = 0; for (const c of S.C) if (c) { c.away = 0; if (c.alive && c.ai) alive++; }
    S.aliveAI = alive;
    for (const a of S.attacks) S.C[a.from].away += a.troops;
    for (const sh of S.ships) if (sh.kind === 'boat') S.C[sh.owner].away += sh.troops;
    for (const c of S.C) if (c && c.alive) this.economy(c, dt);
    this.attackTick();
    this.shipTick();
    this.tradeTick(dt);
    this.lineTick(dt);
    this.resolvePending();
    for (const c of S.C) if (c && c.alive && c.ai && S.time >= c.next.think) { c.next.think = S.time + CONFIG.ai.thinkSeconds * (0.8 + Math.random() * 0.4); AI.think(c); }
    const P = S.C[S.player];
    if (P.alive && P.autoAttack && S.ticks % 20 === 0) this.autoAttack(P);
    if (S.ticks % 30 === 0) this.updateLabels();
    if (S.ticks % 10 === 5) this.takeoverTick();
    if (S.ticks % 10 === 0) {
      for (const c of S.C) if (c && c.alive) c.coastArr = c.coast.size ? [...c.coast] : [];
      this.checkEnd();
      for (const p of S.proposals) if (p.shown >= 0 && S.time - p.shown > CONFIG.diplomacy.proposalSeconds) p.expired = true;
      S.proposals = S.proposals.filter((p) => !p.expired && S.C[p.from].alive);
    }
  },
  resolvePending() {
    const S = this.S;
    while (S.pending.length) {
      const [kind, l, w] = S.pending.shift();
      const L = S.C[l];
      if (kind === 'dead' && L.alive && L.tiles === 0) this.eliminate(l, w);
      else if (kind === 'annex' && L.alive && L.tiles > 0 && w > 0 && S.C[w].alive) this.annex(l, w);
      else if (kind === 'capital' && L.alive && L.tiles > 0 && S.owner[L.capital] !== l) this.capitalMoved(l, w);
    }
  },
  // Capital taken (or only a scrap of land left): the whole country flips to the winner at once.
  annex(l, w) {
    const S = this.S, own = S.owner, L = S.C[l];
    const at = S.owner[L.capital] === l ? L.capital : L.label.c;
    this.event('flip', -1, this.isPlayer(w) || this.isPlayer(l) ? 'capture' : null, { cell: at, from: L.color, to: S.C[w].color, mine: this.isPlayer(w), lost: this.isPlayer(l) });
    for (let c = 0; c < this.g.N; c++) if (own[c] === l) this.setOwner(c, w);
    this.resolvePending();
  },
  // Between two AIs a fallen capital ends the war and the government moves inland (keeps the world from clumping into giants).
  capitalMoved(l, w) {
    const L = this.S.C[l];
    L.capital = this.interiorCell(l);
    if (w > 0 && this.rel(l, w).war) this.makePeace(l, w);
  },
  // The tile of country i farthest from any border (multi-source BFS from its border tiles).
  interiorCell(i) {
    const g = this.g, own = this.S.owner, st = ++g.stamp, q = g.queue, C = this.S.C[i];
    let h = 0, t = 0, last = -1;
    for (const c of C.border) { g.seen[c] = st; q[t++] = c; last = c; }
    if (!t) for (const c of C.coast) { g.seen[c] = st; q[t++] = c; last = c; }
    while (h < t) {
      const c = q[h++]; last = c;
      Grid.each4(g, c, (n) => { if (own[n] === i && g.seen[n] !== st) { g.seen[n] = st; q[t++] = n; } });
    }
    return last >= 0 ? last : C.capital;
  },
  eliminate(l, w) {
    const S = this.S, L = S.C[l];
    L.alive = false; L.troops = 0;
    if (w > 0) {
      const W = S.C[w], bonus = CONFIG.conquest.eliminationBonus + L.gold + W.goldRate * CONFIG.conquest.bonusSeconds;
      W.gold += bonus;
      if (this.isPlayer(w)) { S.conquered++; this.event('gold', -1, null, { cell: W.label.c, amount: bonus }); }
    }
    L.gold = 0;
    for (const r of S.routes.filter((x) => x.a === l || x.b === l)) this.cancelTrade(r.a, r.b, true);
    for (const s of S.ships) if (s.owner === l) s.dead = true;
    for (const c of S.C) if (c && c.i !== l) { const r = this.rel(l, c.i); r.war = false; r.ally = false; }
    S.proposals = S.proposals.filter((p) => p.from !== l);
    if (S.takeover === l) S.takeover = 0;
  },
  // Take over: commit troops straight at the capital and keep feeding the attack until the country falls.
  takeOver(i, o) {
    const S = this.S, T = S.C[o];
    if (!T || !T.alive || o === i) return { ok: false, code: 'no' };
    if (this.rel(i, o).ally) this.cancelAlliance(i, o);
    if (!this.rel(i, o).war && !this.declareWar(i, o)) return { ok: false, code: 'no' };
    if (this.isPlayer(i)) S.takeover = o;
    return this.pushTakeover(i, o);
  },
  pushTakeover(i, o) {
    const S = this.S, A = S.C[i], T = S.C[o];
    const troops = this.sendTroops(i, S.share);
    if (troops < CONFIG.attack.minTroops) return { ok: false, code: 'troops' };
    if (this.landReach(i, T.capital, o, 400000)) {
      this.landAttack(i, o, troops, T.capital);
      const at = S.attacks.find((x) => x.from === i && x.to === o && !x.dead && x.landing < 0);
      if (at) at.takeover = true;
      return { ok: true, mode: 'land' };
    }
    if (S.ships.some((s) => s.kind === 'boat' && s.owner === i && s.takeover)) return { ok: true, mode: 'boat' };
    const r = this.launchBoat(i, T.capital, troops);
    if (r.ok) { const b = S.ships[S.ships.length - 1]; b.takeover = true; }
    return r;
  },
  takeoverTick() {
    const S = this.S, o = S.takeover, P = S.C[S.player];
    if (!o) return;
    if (!S.C[o].alive || !this.rel(S.player, o).war || !P.alive) { S.takeover = 0; return; }
    const live = S.attacks.find((x) => x.from === S.player && x.to === o && !x.dead && x.takeover);
    if ((!live || live.troops < P.troops * 0.1) && P.troops > this.maxTroops(P) * 0.2) this.pushTakeover(S.player, o);
  },
  autoAttack(P) {
    const S = this.S;
    if (S.attacks.some((a) => a.from === P.i && a.landing < 0 && !a.takeover)) return;
    if (P.troops < this.maxTroops(P) * 0.25) return;
    const m = this.contacts(P.i);
    let target = null;
    if (m.has(0)) target = 0;
    else {
      let bd = Infinity;
      for (const [o] of m) if (o > 0 && this.rel(P.i, o).war) { const d = S.C[o].troops / Math.max(1, S.C[o].weight); if (d < bd) { bd = d; target = o; } }
    }
    if (target == null) return;
    const troops = this.sendTroops(P.i, S.share);
    if (troops >= CONFIG.attack.minTroops) this.landAttack(P.i, target, troops, null);
  },
  // Win: every other country gone. Lose: no land left.
  checkEnd() {
    const S = this.S, P = S.C[S.player];
    if (S.gameOver) return;
    if (!P.alive) { S.gameOver = { won: false }; return; }
    if (!S.C.some((c) => c && c.alive && c.i !== S.player)) S.gameOver = { won: true };
  },
  worldShare(i) { return this.S.C[i].tiles / this.landTotal; },
  // Name goes on the centre of each country's biggest connected piece (not the middle of an empire's colonies).
  updateLabels() {
    const S = this.S, g = this.g, own = S.owner, st = ++g.stamp, q = g.queue;
    const best = new Map();
    for (let c = 0; c < g.N; c++) {
      const o = own[c];
      if (o <= 0 || g.seen[c] === st) continue;
      let h = 0, t = 0, sx = 0, sy = 0;
      q[t++] = c; g.seen[c] = st;
      while (h < t) {
        const x = q[h++]; sx += x % g.cols; sy += (x / g.cols) | 0;
        Grid.each4(g, x, (n) => { if (own[n] === o && g.seen[n] !== st) { g.seen[n] = st; q[t++] = n; } });
      }
      const b = best.get(o);
      if (!b || t > b.n) best.set(o, { n: t, cx: Math.round(sx / t), cy: Math.round(sy / t) });
    }
    for (const [o, b] of best) {
      const C = S.C[o], cell = b.cy * g.cols + b.cx;
      const lc = own[cell] === o ? cell : this.nearestCell(cell, (x) => own[x] === o, 40);
      C.label = { c: lc >= 0 ? lc : C.capital, size: Math.sqrt(b.n) };
    }
  },

  // Everything the war bar needs.
  warStatus(i) {
    const S = this.S, en = this.atWar(i);
    if (!en.length) return null;
    const mine = S.C[i].troops + S.attacks.filter((a) => a.from === i).reduce((s, a) => s + a.troops, 0);
    const theirs = en.reduce((s, e) => s + S.C[e].troops + S.attacks.filter((a) => a.from === e).reduce((t, a) => t + a.troops, 0), 0);
    return { mine, theirs, enemies: en };
  },
  // Something worth showing on the map (no text): kind, country it happened at, optional sound and extra data.
  event(kind, at, sound, data) {
    if (typeof MapView !== 'undefined') MapView.effect(kind, at, data || {});
    if (sound && typeof Sound !== 'undefined') Sound.play(sound);
  },
};

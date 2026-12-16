// Buildings: City, Factory, Port, Airbase, Defense Post. Placed on your own land, captured with the tile they stand on.
// Factories run trains on short rail lines to your nearest city. Ports are needed for boats, warships and sea trade.
Object.assign(G, {
  BTYPES: ['city', 'factory', 'port', 'airbase', 'defense'],

  // ---------------------------------------------------------------- lookups
  buildingAt(cell) { return this.S.bAt.get(cell) || null; },
  owned(i, type) { return this.S.buildings.filter((b) => b.owner === i && (!type || b.type === type)); },
  bName(type) { return (this.E.bnames && this.E.bnames[type]) || type; },
  // Aggregate effect of a country's buildings (sum of levels per type), cached until a building changes.
  bfx(c) {
    if (c.bfxv === this.S.bver) return c.bfxc;
    const f = { city: 0, factory: 0, port: 0, airbase: 0, defense: 0 };
    for (const b of this.S.buildings) if (b.owner === c.i && !(b.off > this.S.time)) f[b.type] += b.level;
    c.bfxc = f; c.bfxv = this.S.bver;
    return f;
  },
  bCost(i, type) {
    const B = CONFIG.buildings[type];
    return Math.round(B.cost * (1 + CONFIG.buildings.costGrowth * this.owned(i, type).length) / 50) * 50;
  },
  upgradeCost(b) { return Math.round(CONFIG.buildings[b.type].cost * CONFIG.buildings.upgradeMult * b.level / 50) * 50; },

  // ---------------------------------------------------------------- placing
  canBuild(i, type, cell) {
    const S = this.S, g = this.g, B = CONFIG.buildings;
    if (cell < 0 || S.owner[cell] !== i) return { ok: false, code: 'own' };
    if (type === 'port' && !g.coast[cell]) return { ok: false, code: 'sea' };
    const r = B.minSpacing, ci = cell % g.cols, cj = (cell / g.cols) | 0;
    for (const b of S.buildings) {
      const bi = b.cell % g.cols, bj = (b.cell / g.cols) | 0;
      if (Math.abs(bi - ci) <= r && Math.abs(bj - cj) <= r) return { ok: false, code: 'near' };
    }
    if (S.C[i].gold < this.bCost(i, type)) return { ok: false, code: 'gold' };
    return { ok: true };
  },
  build(i, type, cell, free) {
    const S = this.S;
    if (!free) {
      const chk = this.canBuild(i, type, cell); if (!chk.ok) return chk;
      S.C[i].gold -= this.bCost(i, type);
    }
    const b = { id: S.nextB++, type, cell, owner: i, level: 1, hp: CONFIG.buildings.hp, capital: false };
    S.buildings.push(b); S.bAt.set(cell, b); S.bver++;
    if (type === 'factory' || type === 'city') S.linesDirty.add(i);
    if (!free && this.isPlayer(i)) this.event('build', -1, 'click', { cell, type });
    return { ok: true, b };
  },
  upgrade(i, b) {
    const c = this.S.C[i];
    if (!b || b.owner !== i) return { ok: false, code: 'own' };
    if (b.level >= CONFIG.buildings.maxLevel) return { ok: false, code: 'max' };
    const cost = this.upgradeCost(b);
    if (c.gold < cost) return { ok: false, code: 'gold' };
    c.gold -= cost; b.level++; b.hp = CONFIG.buildings.hp; this.S.bver++;
    this.event('build', -1, 'capture', { cell: b.cell, type: b.type });
    return { ok: true };
  },
  // A building changes hands with its tile.
  captureBuilding(cell, o) {
    const b = this.S.bAt.get(cell); if (!b || o <= 0) return;
    const old = b.owner; b.owner = o; b.capital = false; this.S.bver++;
    this.S.linesDirty.add(old); this.S.linesDirty.add(o);
    if (typeof this.onBuildingCaptured === 'function') this.onBuildingCaptured(b, old, o);
  },
  removeBuilding(b) {
    const S = this.S;
    S.buildings = S.buildings.filter((x) => x !== b); S.bAt.delete(b.cell); S.bver++; S.linesDirty.add(b.owner);
  },

  // ---------------------------------------------------------------- starting buildings: capital city, a port, a few cities
  startingBuildings() {
    const S = this.S, g = this.g;
    S.buildings = []; S.bAt = new Map(); S.nextB = 1; S.bver = 1; S.lines = []; S.linesDirty = new Set();
    for (const c of S.C) {
      if (!c) continue;
      const cap = this.build(c.i, 'city', c.capital, true).b; cap.capital = true;
      if (c.coast.size) {
        const port = this.nearestCell(c.capital, (x) => g.coast[x] && S.owner[x] === c.i && this.canBuild(c.i, 'port', x).code !== 'near', 80);
        if (port >= 0) this.build(c.i, 'port', port, true);
      }
      const extra = Math.min(CONFIG.buildings.startCitiesMax, Math.floor(c.tiles / CONFIG.buildings.startCityTiles));
      const regs = this.M.regions.filter((r) => r.owner === c.id).sort((a, b) => b.pop - a.pop);
      let made = 0;
      for (const r of regs) {
        if (made >= extra) break;
        const [x, y] = U.proj(r.label[0], r.label[1]), at = Grid.cellAt(g, x, y);
        const cell = at >= 0 ? this.nearestCell(at, (n) => S.owner[n] === c.i && this.canBuild(c.i, 'city', n).code !== 'near' && this.canBuild(c.i, 'city', n).code !== 'own', 12) : -1;
        if (cell >= 0) { this.build(c.i, 'city', cell, true); made++; }
      }
    }
    for (const c of S.C) if (c) S.linesDirty.add(c.i);
  },

  // ---------------------------------------------------------------- factory rail lines and their trains
  rebuildLines(i) {
    const S = this.S, g = this.g, own = S.owner;
    S.lines = S.lines.filter((l) => l.owner !== i);
    for (const s of S.ships) if (s.kind === 'train' && s.line && !S.lines.some((l) => l.id === s.line)) s.dead = true;
    if (!S.C[i] || !S.C[i].alive) return;
    const cities = this.owned(i, 'city');
    for (const f of this.owned(i, 'factory')) {
      let best = null, bd = Infinity;
      for (const c of cities) { const d = this.cellDist(c.cell, f.cell); if (d < bd) { bd = d; best = c; } }
      if (!best) continue;
      const path = Grid.landPath(g, [best.cell], (c) => c === f.cell, 6000);
      if (!path || path.length < 2) continue;
      const rail = Grid.straighten(g, path, true);
      S.lines.push({ id: S.nextB++, owner: i, from: f.id, to: best.id, rail, len: rail.length, t: Math.random() * CONFIG.buildings.factory.trainEvery, dir: 0 });
    }
    S.routesVer = (S.routesVer || 0) + 1;
  },
  lineTick(dt) {
    const S = this.S, F = CONFIG.buildings.factory;
    if (S.linesDirty.size) { for (const i of S.linesDirty) this.rebuildLines(i); S.linesDirty.clear(); }
    for (const l of S.lines) {
      const f = S.buildings.find((b) => b.id === l.from);
      if (f && f.off > S.time) continue; // disabled factory
      l.t += dt * (f ? f.level : 1);
      if (l.t < F.trainEvery) continue;
      l.t = 0; l.dir ^= 1;
      S.ships.push({ kind: 'train', owner: l.owner, line: l.id, path: l.rail, rev: !!l.dir, pos: 0, hp: 1, speed: CONFIG.trade.trainSpeed });
    }
  },
  payLine(s) {
    const S = this.S, l = S.lines.find((x) => x.id === s.line);
    if (!l || !S.C[l.owner].alive) return;
    S.C[l.owner].gold += CONFIG.buildings.factory.payout * Math.pow(l.len, 0.8) * (1 + S.C[l.owner].fx.trade);
  },

  // ---------------------------------------------------------------- effects used by the rules
  defenseMult(B, cell) {
    const D = CONFIG.buildings.defense, g = this.g, ci = cell % g.cols, cj = (cell / g.cols) | 0;
    let m = 1;
    for (const b of this.S.buildings) {
      if (b.owner !== B.i || b.type !== 'defense' || b.off > this.S.time) continue;
      const d = Math.hypot((b.cell % g.cols) - ci, ((b.cell / g.cols) | 0) - cj);
      if (d <= D.radius) m = Math.max(m, D.mult + D.perLevel * (b.level - 1));
    }
    return m;
  },
  portWater(i) {
    const set = new Set();
    for (const b of this.owned(i, 'port')) if (!(b.off > this.S.time) && !b.blockaded) for (const w of Grid.waterAround(this.g, b.cell)) set.add(w);
    return set;
  },
});

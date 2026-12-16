// Warships: placed on any water tile, moved by order, auto-fight, capture enemy trade ships,
// blockade enemy ports (their trade and boats stop) and bombard enemy coastal buildings.
Object.assign(G, {
  // ---------------------------------------------------------------- buying and orders
  placeWarship(i, cell) {
    const S = this.S, c = S.C[i], W = CONFIG.warships, g = this.g;
    if (!this.owned(i, 'port').length) return { ok: false, code: 'port' };
    if (cell < 0 || g.region[cell] >= 0) return { ok: false, code: 'water' };
    if (c.warships >= W.max) return { ok: false, code: 'max' };
    const cost = this.warshipCost(c);
    if (c.gold < cost) return { ok: false, code: 'gold' };
    c.gold -= cost; c.warships++;
    const s = this.spawnWarship(i, cell);
    if (this.isPlayer(i)) this.event('build', -1, 'click', { gx: s.x, gy: s.y });
    return { ok: true, ship: s };
  },
  spawnWarship(i, cell) {
    const g = this.g, S = this.S;
    const s = { kind: 'war', id: (S.nextShip = (S.nextShip || 0) + 1), owner: i, x: cell % g.cols + 0.5, y: ((cell / g.cols) | 0) + 0.5, hp: CONFIG.warships.hp, goal: null, tgt: null, stuck: 0, scan: 0, hold: null, order: null };
    S.ships.push(s);
    return s;
  },
  // AIs (and anything without a chosen spot) launch from one of their ports.
  buildWarship(i) {
    const ports = this.owned(i, 'port');
    if (!ports.length) return { ok: false, code: 'port' };
    const water = Grid.waterAround(this.g, ports[(Math.random() * ports.length) | 0].cell);
    if (!water.length) return { ok: false, code: 'sea' };
    return this.placeWarship(i, water[0]);
  },
  shipCell(s) { return Math.floor(s.y) * this.g.cols + Math.floor(s.x); },
  // Sail to a water tile along a real sea path, then hold there.
  orderShip(s, cell) {
    const g = this.g;
    if (!s || s.dead || s.kind !== 'war' || cell < 0 || g.region[cell] >= 0) return false;
    const from = this.shipCell(s);
    const path = from === cell ? [cell] : Grid.waterPath(g, [cell], (c) => c === from, 60000);
    if (!path) return false;
    s.order = { path: Grid.straighten(g, path, false), k: 0 }; s.hold = cell; s.tgt = null;
    return true;
  },

  // ---------------------------------------------------------------- movement
  warshipMove(w) {
    const S = this.S, g = this.g, W = CONFIG.warships, c = S.C[w.owner];
    let gx, gy;
    const holdFar = w.hold != null && Math.hypot((w.hold % g.cols) + 0.5 - w.x, ((w.hold / g.cols) | 0) + 0.5 - w.y) > W.leash;
    if (w.tgt && !w.tgt.dead && !w.order && !holdFar) [gx, gy] = this.shipPos(w.tgt);
    else if (w.order) {
      const p = w.order.path;
      while (w.order.k < p.length - 1 && Math.hypot((p[w.order.k] % g.cols) + 0.5 - w.x, ((p[w.order.k] / g.cols) | 0) + 0.5 - w.y) < 1.2) w.order.k++;
      const t = p[w.order.k]; gx = (t % g.cols) + 0.5; gy = ((t / g.cols) | 0) + 0.5;
      if (w.order.k >= p.length - 1 && Math.hypot(gx - w.x, gy - w.y) < 0.6) w.order = null;
    } else if (w.hold != null) { gx = (w.hold % g.cols) + 0.5; gy = ((w.hold / g.cols) | 0) + 0.5; }
    else {
      if (!w.goal || w.stuck > 25 || (Math.abs(w.goal[0] - w.x) + Math.abs(w.goal[1] - w.y) < 2)) {
        w.stuck = 0;
        const arr = c.coastArr;
        let pick = null;
        for (let k = 0; k < 12 && arr.length; k++) {
          const x = arr[(Math.random() * arr.length) | 0];
          if (Math.abs((x % g.cols) - w.x) + Math.abs(((x / g.cols) | 0) - w.y) > W.patrolRadius) continue;
          const wa = Grid.waterAround(g, x); if (!wa.length) continue;
          pick = [wa[0] % g.cols + 0.5, ((wa[0] / g.cols) | 0) + 0.5]; break;
        }
        w.goal = pick || [w.x, w.y];
      }
      [gx, gy] = w.goal;
    }
    const dx = gx - w.x, dy = gy - w.y, d = Math.hypot(dx, dy);
    if (d < 0.4) return;
    const sp = Math.min(W.speed, d), base = Math.atan2(dy, dx);
    for (const off of [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9]) {
      const nx = w.x + Math.cos(base + off) * sp, ny = w.y + Math.sin(base + off) * sp;
      const cell = Math.floor(ny) * g.cols + Math.floor(nx);
      if (nx < 0 || ny < 0 || nx >= g.cols || ny >= g.rows || g.region[cell] >= 0) continue;
      w.x = nx; w.y = ny; w.dir = base + off; if (off) w.stuck++; return;
    }
    w.stuck += 5;
    if (w.order && w.stuck > 40) { w.order = null; w.stuck = 0; }
  },

  // ---------------------------------------------------------------- combat, capture, bombard
  navalTick() {
    const S = this.S, W = CONFIG.warships, g = this.g;
    const wars = S.ships.filter((s) => s.kind === 'war' && !s.dead);
    for (const w of wars) {
      const navy = 1 + S.C[w.owner].fx.navy;
      if (--w.scan <= 0) {
        w.scan = 5; w.tgt = null; w.btgt = null;
        let bd = W.sight * W.sight;
        for (const o of S.ships) {
          if (o.dead || o === w || o.kind === 'train' || o.owner === w.owner || !this.rel(w.owner, o.owner).war) continue;
          const [ox, oy] = this.shipPos(o), d = (ox - w.x) ** 2 + (oy - w.y) ** 2;
          if (d < bd) { bd = d; w.tgt = o; }
        }
        let bb = W.bombardRange * W.bombardRange;
        for (const b of S.buildings) {
          if (b.owner === w.owner || !g.coast[b.cell] || !this.rel(w.owner, b.owner).war) continue;
          if (b.type === 'port' && this.isPlayer(w.owner) && this.methodOn(b.owner, 'naval')) continue; // naval assault seizes ports instead of sinking them
          const d = ((b.cell % g.cols) + 0.5 - w.x) ** 2 + (((b.cell / g.cols) | 0) + 0.5 - w.y) ** 2;
          if (d < bb) { bb = d; w.btgt = b; }
        }
      }
      const t = w.tgt;
      if (t && !t.dead) {
        const [tx, ty] = this.shipPos(t);
        if ((tx - w.x) ** 2 + (ty - w.y) ** 2 <= W.range * W.range) {
          if (t.kind === 'trade') this.captureTrade(t, w.owner);
          else { t.hp -= W.damage * navy; w.firing = 3; if (t.hp <= 0) this.sink(t, w.owner); }
          continue;
        }
      }
      const b = w.btgt;
      if (b && S.bAt.get(b.cell) === b && b.owner !== w.owner) {
        const assault = this.isPlayer(w.owner) && this.methodOn(b.owner, 'naval') ? (this.warTech(S.C[w.owner], 'naval') ? CONFIG.war.naval.bombardBoost : 1.3) : 1;
        b.hp -= W.bombard * navy * assault;
        w.firing = 3;
        if (S.ticks % 8 === 0 && (this.isPlayer(w.owner) || this.isPlayer(b.owner))) this.event('shell', -1, 'attack', { gx: w.x, gy: w.y, cell: b.cell });
        if (b.hp <= 0) this.wreck(b, w.owner);
      }
      if (w.firing) w.firing--;
    }
  },
  // A captured trade ship turns to the captor's colour, its cargo is paid to the captor, and the route is cut until rebuilt.
  captureTrade(t, by) {
    const S = this.S, r = t.route;
    const cargo = r ? this.payout(r, t.owner) * CONFIG.warships.cargoMult : 0;
    S.C[by].gold += cargo;
    if (r) r.broken = S.time + CONFIG.warships.routeRebuild;
    const [gx, gy] = this.shipPos(t);
    if (this.isPlayer(by) || this.isPlayer(t.owner)) this.event('capture', -1, this.isPlayer(by) ? 'capture' : null, { gx, gy, amount: cargo, good: this.isPlayer(by) });
    t.owner = by; t.route = null; t.captured = true;
  },
  // Shelling: a building loses a level, a level-1 building is destroyed (a capital city keeps standing at 1 hp).
  wreck(b, by) {
    if (this.isPlayer(by) || this.isPlayer(b.owner)) this.event('boom', -1, 'attack', { cell: b.cell });
    if (b.level > 1) { b.level--; b.hp = CONFIG.buildings.hp; this.S.bver++; return; }
    if (b.capital) { b.hp = 1; return; }
    this.removeBuilding(b);
  },
  // Ports with an enemy warship nearby are blockaded: no boats leave and their sea trade stops.
  blockadeTick() {
    const S = this.S, g = this.g, R = CONFIG.warships.blockadeRange ** 2;
    const wars = S.ships.filter((s) => s.kind === 'war' && !s.dead);
    for (const b of S.buildings) {
      if (b.type !== 'port') continue;
      const bx = (b.cell % g.cols) + 0.5, by = ((b.cell / g.cols) | 0) + 0.5, was = !!b.blockaded;
      b.blockaded = wars.some((w) => w.owner !== b.owner && (w.x - bx) ** 2 + (w.y - by) ** 2 < R && this.rel(w.owner, b.owner).war);
      if (b.blockaded !== was) S.bver++;
    }
  },
  // A sea route stops while either end's port is blockaded, gone, or while the route is being rebuilt after a capture.
  routeBlocked(r) {
    const S = this.S;
    if (r.broken > S.time) return true;
    if (r.kind !== 'sea') return false;
    for (const id of [r.pa, r.pb]) {
      if (id == null) continue;
      const b = S.buildings.find((x) => x.id === id);
      if (!b || b.blockaded || (b.owner !== r.a && b.owner !== r.b)) return true;
    }
    return false;
  },
});

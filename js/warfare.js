// War methods you pick per enemy (combine freely, switch any time):
//   ground  - a continuous troop push toward the target area (always available)
//   air     - sorties from your airbases bomb troops and buildings and soften the area for the ground push
//   drones  - cheap strikes on troops and buildings, much stronger against lower-tech enemies
//   cyber   - one shot: the enemy's buildings, trade routes and troop growth stop for a short time
//   naval   - your free warships sail to their coast, shell troops and buildings and seize their ports
// Air, drones and cyber are one-time unlocks in the Tech panel; naval needs a port and a warship, battleship tech doubles it.
// Control: while at war with you, each enemy has a control % (land taken plus its cities, ports, factories and capital).
// At 100% the Annex icon takes the whole country; that is the only way to take one short of grinding every tile.
Object.assign(G, {
  METHODS: ['ground', 'air', 'drones', 'cyber', 'naval'],
  warOf(o) {
    const S = this.S; S.wars = S.wars || {};
    if (!S.wars[o]) S.wars[o] = { methods: [], target: S.C[o].capital, nextAir: 0, nextDrone: 0, nextNaval: 0, cyberReady: 0, ports: {} };
    return S.wars[o];
  },
  warTech(c, key) { return !!(c.warTech && c.warTech[key]); },
  warTechCost(c, key) { const W = CONFIG.war; return Math.round((W.unlock[key] + W.unlockIncome * this.goldRate(c)) / 100) * 100; },
  buyWarTech(i, key) {
    const c = this.S.C[i]; c.warTech = c.warTech || {};
    if (c.warTech[key]) return { ok: false, code: 'have' };
    const cost = this.warTechCost(c, key);
    if (c.gold < cost) return { ok: false, code: 'gold' };
    c.gold -= cost; c.warTech[key] = true;
    return { ok: true };
  },
  // Can country i use method m right now? Returns { ok, need } where need names what is missing.
  methodReady(i, m) {
    const c = this.S.C[i];
    if (m === 'ground') return { ok: true };
    if (m === 'air') return !this.warTech(c, 'air') ? { ok: false, need: 'tech' } : !this.owned(i, 'airbase').length ? { ok: false, need: 'airbase' } : { ok: true };
    if (m === 'drones') return this.warTech(c, 'drones') ? { ok: true } : { ok: false, need: 'tech' };
    if (m === 'cyber') return !this.warTech(c, 'cyber') ? { ok: false, need: 'tech' } : this.S.time < (c.cyberReady || 0) ? { ok: false, need: 'cooldown' } : { ok: true };
    if (m === 'naval') return !this.owned(i, 'port').length ? { ok: false, need: 'port' } : !this.S.ships.some((s) => s.kind === 'war' && s.owner === i) ? { ok: false, need: 'warship' } : { ok: true };
    return { ok: false };
  },
  // Turn a method on or off against enemy o (cyber fires once). Declares war if needed.
  setMethod(i, o, m, on, cell) {
    const S = this.S;
    if (!this.rel(i, o).war) { if (this.rel(i, o).ally) this.cancelAlliance(i, o); if (!this.declareWar(i, o)) return { ok: false, need: 'war' }; }
    const w = this.warOf(o);
    if (cell != null && cell >= 0) w.target = cell;
    if (on) { const r = this.methodReady(i, m); if (!r.ok) return r; }
    if (m === 'cyber') return on ? this.cyber(i, o) : { ok: true };
    w.methods = w.methods.filter((x) => x !== m);
    if (on) w.methods.push(m);
    if (on && m === 'ground') this.pushGround(i, o);
    if (on && m === 'air') w.nextAir = S.time;
    if (on && m === 'drones') w.nextDrone = S.time;
    if (on && m === 'naval') w.nextNaval = S.time;
    return { ok: true };
  },
  methodOn(o, m) { const w = this.S.wars && this.S.wars[o]; return !!(w && w.methods.includes(m)); },

  // ---------------------------------------------------------------- per-tick driver (player's wars)
  warfareTick() {
    const S = this.S, P = S.player, me = S.C[P], W = CONFIG.war;
    if (!S.wars) return;
    for (const k of Object.keys(S.wars)) {
      const o = +k, w = S.wars[k], T = S.C[o];
      if (!T || !T.alive || !this.rel(P, o).war || !me.alive) { w.methods = []; continue; }
      if (S.owner[w.target] !== o) w.target = this.nearestCell(w.target, (c) => S.owner[c] === o, 40) >= 0 ? this.nearestCell(w.target, (c) => S.owner[c] === o, 40) : T.capital;
      if (w.methods.includes('ground') && S.ticks % 10 === 5) {
        const live = S.attacks.find((x) => x.from === P && x.to === o && !x.dead && x.takeover);
        // refeed only when the push is nearly spent, and never below the home reserve (an empty homeland gets overrun)
        if ((!live || live.troops < me.troops * 0.05) && me.troops > this.maxTroops(me) * Math.max(CONFIG.war.groundReserve, S.reserve || 0)) this.pushGround(P, o);
      }
      if (w.methods.includes('air') && S.time >= w.nextAir) {
        w.nextAir = S.time + W.air.every;
        if (!this.methodReady(P, 'air').ok || me.gold < W.air.cost) continue;
        me.gold -= W.air.cost; this.sortie(P, o, w.target, 'air');
      }
      if (w.methods.includes('drones') && S.time >= w.nextDrone) {
        w.nextDrone = S.time + W.drones.every;
        if (me.gold < W.drones.cost) continue;
        me.gold -= W.drones.cost; this.sortie(P, o, w.target, 'drones');
      }
      if (w.methods.includes('naval') && S.time >= w.nextNaval) { w.nextNaval = S.time + W.naval.every; this.navalAssault(P, o, w); }
    }
  },
  // Ground: a driven push aimed at the war target; by boat if their land is not reachable.
  pushGround(i, o) {
    const S = this.S, T = S.C[o], tgt = this.warOf(o).target;
    const troops = this.sendTroops(i, S.share);
    if (troops < CONFIG.attack.minTroops) return { ok: false, code: 'troops' };
    if (this.landReach(i, tgt, o, 400000)) {
      this.landAttack(i, o, troops, tgt);
      const at = S.attacks.find((x) => x.from === i && x.to === o && !x.dead && x.landing < 0);
      if (at) at.takeover = true;
      return { ok: true };
    }
    if (S.ships.some((s) => s.kind === 'boat' && s.owner === i && s.takeover)) return { ok: true };
    const r = this.launchBoat(i, tgt, troops);
    if (r.ok) S.ships[S.ships.length - 1].takeover = true;
    return r;
  },
  // Air and drone strikes fly from a base to the target and hit when they arrive.
  sortie(i, o, cell, kind) {
    const S = this.S, g = this.g, W = CONFIG.war[kind];
    let from;
    if (kind === 'air') { let bd = Infinity; for (const b of this.owned(i, 'airbase')) { const d = this.cellDist(b.cell, cell); if (d < bd) { bd = d; from = b.cell; } } }
    else { const near = this.nearestCell(cell, (c) => S.owner[c] === i, 150); from = near >= 0 ? near : S.C[i].capital; }
    const n = kind === 'air' ? Math.max(1, this.bfx(S.C[i]).airbase * CONFIG.buildings.airbase.planes) : W.swarm;
    const dist = this.cellDist(from, cell);
    S.strikes = S.strikes || [];
    S.strikes.push({ kind, owner: i, target: o, from, cell, n, t: 0, dur: Math.max(1, dist / W.speed) });
  },
  strikesTick(dt) {
    const S = this.S; if (!S.strikes || !S.strikes.length) return;
    for (const s of S.strikes) {
      s.t += dt * 10;
      if (s.t >= s.dur && !s.hit) { s.hit = true; this.strikeHit(s); }
    }
    S.strikes = S.strikes.filter((s) => s.t < s.dur + 8); // keep a moment for the blast animation
  },
  strikeHit(s) {
    const S = this.S, T = S.C[s.target], A = S.C[s.owner], W = CONFIG.war[s.kind], g = this.g;
    if (!T || !T.alive) return;
    let kill = W.killShare;
    if (s.kind === 'air') kill *= Math.min(3, s.n / 3);
    if (s.kind === 'drones') kill *= 1 + W.techEdge * Math.max(0, A.techs.filter(Boolean).length - T.techs.filter(Boolean).length);
    const dead = T.troops * kill; T.troops -= dead;
    const ci = s.cell % g.cols, cj = (s.cell / g.cols) | 0;
    for (const b of S.buildings) {
      if (b.owner !== s.target) continue;
      if (Math.hypot((b.cell % g.cols) - ci, ((b.cell / g.cols) | 0) - cj) > W.radius) continue;
      b.hp -= W.buildingDmg; if (b.hp <= 0) this.wreck(b, s.owner);
    }
    if (s.kind === 'air') { S.soft = (S.soft || []).filter((z) => z.until > S.time); S.soft.push({ owner: s.target, cell: s.cell, r: W.radius * 1.5, until: S.time + W.softenSec, mult: W.soften }); }
    s.killed = dead;
    if (this.isPlayer(s.owner)) this.event('blast', -1, 'attack', { cell: s.cell, kind: s.kind, amount: dead });
  },
  // Bombed areas are easier to take for a while.
  softMult(B, cell) {
    const S = this.S; if (!S.soft || !S.soft.length) return 1;
    const g = this.g, ci = cell % g.cols, cj = (cell / g.cols) | 0;
    let m = 1;
    for (const z of S.soft) if (z.owner === B.i && z.until > S.time && Math.hypot((z.cell % g.cols) - ci, ((z.cell / g.cols) | 0) - cj) <= z.r) m = Math.min(m, z.mult);
    return m;
  },
  // Cyber: buildings off, trade routes cut, troop growth stopped, for a short time.
  cyber(i, o) {
    const S = this.S, C = CONFIG.war.cyber, me = S.C[i], T = S.C[o];
    if (me.gold < C.cost) return { ok: false, need: 'gold' };
    me.gold -= C.cost;
    const until = S.time + C.duration;
    for (const b of S.buildings) if (b.owner === o) b.off = until;
    for (const r of S.routes) if (r.a === o || r.b === o) r.broken = Math.max(r.broken || 0, until);
    T.cyberUntil = until; S.bver++;
    me.cyberReady = S.time + C.cooldown;
    this.event('glitch', o, 'war', { until, owner: o });
    return { ok: true };
  },
  // Naval: idle warships head for the enemy coast near the target; ships there shell coastal troops,
  // and a port with our warship beside it and no enemy warship near is seized.
  navalAssault(i, o, w) {
    const S = this.S, g = this.g, N = CONFIG.war.naval, boost = this.warTech(S.C[i], 'naval') ? N.battleship : 1;
    const mine = S.ships.filter((s) => s.kind === 'war' && s.owner === i && !s.dead);
    if (!mine.length) return;
    // Pick the enemy coast near the target; if the fleet cannot sail there (lake, other ocean), the nearest enemy coast it can reach.
    if (w.navalWater == null || !Grid.waterAround(g, w.navalCoast).length || S.owner[w.navalCoast] !== o) {
      w.navalWater = null;
      const coast = this.nearestCell(w.target, (c) => g.coast[c] && S.owner[c] === o, 120), from = this.shipCell(mine[0]);
      const water = coast >= 0 ? Grid.waterAround(g, coast)[0] : -1;
      if (water >= 0 && Grid.waterPath(g, [water], (c) => c === from, 60000)) { w.navalWater = water; w.navalCoast = coast; }
      else {
        const path = Grid.waterPath(g, [from], (c) => this.waterTouches(c, o), 60000);
        if (path) { w.navalWater = path[0]; let land = -1; Grid.each4(g, path[0], (n) => { if (S.owner[n] === o) land = n; }); w.navalCoast = land; }
      }
      if (w.navalWater == null) return;
    }
    const water = w.navalWater, coast = w.navalCoast;
    for (const s of mine) if (!s.order && (s.hold == null || this.cellDist(s.hold, water) > 12) && !s.tgt) this.orderShip(s, water);
    let shelling = 0;
    for (const s of mine) {
      const sc = this.shipCell(s);
      if (this.cellDist(sc, water) > CONFIG.warships.bombardRange) continue;
      shelling++;
      const T = S.C[o]; T.troops -= T.troops * N.coastKill * boost;
      if (S.ticks % 2 === 0) this.event('shell', -1, null, { gx: s.x, gy: s.y, cell: coast });
    }
    for (const b of this.owned(o, 'port')) {
      const near = mine.some((s) => this.cellDist(this.shipCell(s), b.cell) <= N.portRange);
      const guarded = S.ships.some((s) => s.kind === 'war' && s.owner === o && this.cellDist(this.shipCell(s), b.cell) <= CONFIG.warships.blockadeRange);
      if (near && !guarded) {
        w.ports[b.id] = (w.ports[b.id] || 0) + N.every;
        if (w.ports[b.id] >= N.captureSec / boost) { delete w.ports[b.id]; this.beachhead(b.cell, i, o, N.beachhead); this.resolvePending(); this.event('flip', -1, 'capture', { cell: b.cell, from: S.C[o].color, to: S.C[i].color, mine: true }); }
      } else delete w.ports[b.id];
    }
    w.shelling = shelling;
  },
  // A seized port comes with the shore around it, so the landing holds against the first counterattack.
  beachhead(cell, i, o, r) {
    const S = this.S, g = this.g, ci = cell % g.cols, cj = (cell / g.cols) | 0;
    this.setOwner(cell, i);
    for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (di * di + dj * dj > r * r) continue;
      const c = (cj + dj) * g.cols + ci + di;
      if (c >= 0 && c < g.N && S.owner[c] === o) this.setOwner(c, i);
    }
  },

  // ---------------------------------------------------------------- control % (player's wars only)
  // Snapshot of what the enemy held when the war began; control counts how much of that you now own.
  ctrlStart(o) {
    const S = this.S, Wt = CONFIG.control.weights; S.ctrl = S.ctrl || {};
    const old = S.ctrl[o], carry = old ? old.v : 0;
    const bld = [];
    for (const b of S.buildings) if (b.owner === o) bld.push([b.cell, b.capital ? Wt.capital : Wt[b.type] || 1]);
    if (!bld.some((x) => x[0] === S.C[o].capital)) bld.push([S.C[o].capital, Wt.capital]);
    S.ctrl[o] = { tiles0: Math.max(1, S.C[o].tiles), taken: 0, bld, wTot: bld.reduce((t, x) => t + x[1], 0), carry, v: carry, live: true };
  },
  ctrlEnd(o) { const k = this.S.ctrl && this.S.ctrl[o]; if (k) k.live = false; },
  // Called from setOwner: land moving between you and an enemy you are fighting.
  ctrlTile(old, o) {
    const S = this.S, P = S.player;
    if (o === P && S.ctrl[old] && S.ctrl[old].live) S.ctrl[old].taken++;
    else if (old === P && S.ctrl[o] && S.ctrl[o].live) S.ctrl[o].taken = Math.max(0, S.ctrl[o].taken - 1);
  },
  ctrlCalc(o) {
    const S = this.S, k = S.ctrl[o], C = CONFIG.control, P = S.player;
    const land = Math.min(1, k.taken / (k.tiles0 * C.landGoal));
    let got = 0; for (const [cell, w] of k.bld) if (S.owner[cell] === P) got += w;
    const bld = k.wTot ? got / k.wTot : land;
    const raw = C.landWeight * land + (1 - C.landWeight) * bld;
    return Math.min(1, k.carry + (1 - k.carry) * raw);
  },
  ctrlTick(dt) {
    const S = this.S; S.ctrl = S.ctrl || {};
    for (const e of this.atWar(S.player)) if (!S.ctrl[e] || !S.ctrl[e].live) this.ctrlStart(e); // wars from older saves
    for (const key of Object.keys(S.ctrl)) {
      const o = +key, k = S.ctrl[key], T = S.C[o];
      if (!T || !T.alive) { delete S.ctrl[key]; continue; }
      if (k.live && !this.rel(S.player, o).war) k.live = false;
      if (k.live) k.v = this.ctrlCalc(o);
      else { k.v = Math.max(0, k.v - CONFIG.control.decay * dt); if (k.v <= 0) delete S.ctrl[key]; }
    }
  },
  control(o) { const k = this.S.ctrl && this.S.ctrl[o]; return k ? k.v : 0; },
  canAnnex(i, o) { return this.isPlayer(i) && this.rel(i, o).war && this.S.C[o] && this.S.C[o].alive && this.control(o) >= 0.999; },
  // Annex: the whole country flips to you (flag flip), plus a gold bonus.
  annexWar(i, o) {
    if (!this.canAnnex(i, o)) return { ok: false };
    const S = this.S, L = S.C[o], W = S.C[i], bonus = Math.round(CONFIG.control.annexBonus + L.gold + W.goldRate * CONFIG.control.annexSeconds);
    W.gold += bonus;
    this.event('gold', -1, null, { cell: S.owner[L.capital] === o ? L.capital : L.label.c, amount: bonus });
    this.annex(o, i);
    return { ok: true, bonus };
  },
});

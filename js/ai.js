// AI countries: expand into empty land, pick fights with weaker neighbours, trade, ally, buy tech and warships.
// Deliberately imperfect; difficulty scales growth, aggression and how easily they say yes to the player.
const AI = {
  think(c) {
    const S = G.S, D = S.D, A = CONFIG.ai, max = G.maxTroops(c);
    const fill = c.troops / max;
    this.peace(c);
    if (S.time >= c.next.tech) { c.next.tech = S.time + D.techEvery * (0.7 + Math.random() * 0.6); this.buy(c); }
    const crowd = Math.max(1, S.C.length / 25); // with many AIs each one talks less often
    if (S.time >= c.next.dip) { c.next.dip = S.time + A.diplomacyEvery * crowd * (0.6 + Math.random() * 0.8); this.diplomacy(c); }
    if (c.coast.size && c.warships < Math.min(10, 1 + c.tiles / 2500) && c.gold > G.warshipCost(c) * 3) G.buildWarship(c.i);
    if (S.time >= (c.next.build || 0)) { c.next.build = S.time + 30 + Math.random() * 30; this.construct(c); }
    this.coalition(c);
    if (fill < A.attackAt) return;
    const mine = S.attacks.filter((a) => a.from === c.i);
    if (mine.length >= 2) return;
    const busyWith = new Set(mine.map((a) => a.to));
    const share = A.sendShare[0] + Math.random() * (A.sendShare[1] - A.sendShare[0]);
    const troops = Math.floor(c.troops * share);
    const m = G.contacts(c.i);
    // 1. empty land next door
    if (m.has(0) && !busyWith.has(0) && Math.random() < 0.9) { G.landAttack(c.i, 0, troops, null); return; }
    // 2. wars already running: hit the weakest enemy we touch
    let tgt = null, best = Infinity;
    for (const [o] of m) {
      if (o <= 0 || busyWith.has(o) || !G.rel(c.i, o).war) continue;
      const d = S.C[o].troops / Math.max(1, S.C[o].weight);
      if (d < best) { best = d; tgt = o; }
    }
    if (tgt) { G.landAttack(c.i, tgt, tgt === S.player ? Math.floor(troops * D.playerShare) : troops, null); return; }
    // 3. start a new war
    if (S.time > A.globalPeaceSeconds && fill > 0.7 && Math.random() < D.aggression * c.aggr * CONFIG.ai.warChance) {
      const w = this.pickVictim(c, m);
      if (w && G.declareWar(c.i, w)) {
        if (w === S.player) S.nextPlayerWar = S.time + D.playerWarGap;
        G.landAttack(c.i, w, w === S.player ? Math.floor(troops * D.playerShare) : troops, null);
        return;
      }
    }
    // 4. nothing to do on land: look across the water
    if (!m.has(0) && c.coast.size && S.time >= c.next.naval && c.boats < 2 && S.searches > 0) {
      S.searches--;
      c.next.naval = S.time + A.navalSearchEvery * crowd * (0.7 + Math.random() * 0.6);
      this.naval(c, troops);
    }
  },

  // The bigger the player, the more an ally of the player's enemy is tempted to join the war (mild).
  coalition(c) {
    const S = G.S, P = S.player, share = G.worldShare(P), A = CONFIG.ai;
    if (share < A.coalitionShare || S.time < S.D.protectSeconds) return;
    const r = G.rel(c.i, P);
    if (r.war || r.ally || S.time < r.truce) return;
    if (!G.allies(c.i).some((x) => G.rel(x, P).war)) return;
    if (Math.random() < A.coalitionJoin * share * 3 * S.D.attackPlayer && G.declareWar(c.i, P)) {
      G.landAttack(c.i, P, Math.floor(c.troops * 0.3 * S.D.playerShare), null);
    }
  },

  pickVictim(c, m) {
    const S = G.S, D = S.D, P = S.player;
    if (G.atWar(c.i).length >= 2) return null;
    let best = null, bs = 0;
    for (const [o, n] of m) {
      if (o <= 0) continue;
      const r = G.rel(c.i, o), T = S.C[o];
      if (r.ally || r.war || S.time < r.truce) continue;
      if (o === P) {
        if (S.time < D.protectSeconds || S.time < (S.nextPlayerWar || 0)) continue;
        if (D.playerShare < 1 && G.atWar(P).length) continue;
        if (Math.random() > D.attackPlayer * (1 - U.clamp(c.opinion, -0.5, 0.8))) continue;
      }
      const ratio = c.troops / Math.max(1, T.troops + T.away);
      if (ratio < D.minRatio * (o === P ? D.playerRatio : 1)) continue;
      const s = ratio * Math.sqrt(n) * (r.route ? 0.4 : 1);
      if (s > bs) { bs = s; best = o; }
    }
    return best;
  },

  naval(c, troops) {
    const S = G.S, g = G.g, own = S.owner;
    const arr = c.coastArr.length ? c.coastArr : [...c.coast];
    const src = [];
    const step = Math.max(1, Math.floor(arr.length / 150));
    for (let k = 0; k < arr.length; k += step) for (const w of Grid.waterAround(g, arr[k])) src.push(w);
    const okTarget = (o) => o === 0 || (o > 0 && o !== c.i && G.rel(c.i, o).war);
    let land = -1;
    const path = Grid.waterPath(g, src, (w) => {
      let hit = -1;
      Grid.each4(g, w, (n) => { if (hit < 0 && okTarget(own[n])) hit = n; });
      if (hit >= 0) { land = hit; return true; }
      return false;
    }, CONFIG.ai.navalRange);
    if (path && land >= 0) G.launchBoat(c.i, land, troops);
  },

  // Ask for peace when losing badly or when the war drags on.
  peace(c) {
    const S = G.S;
    for (const e of G.atWar(c.i)) {
      const r = G.rel(c.i, e), E = S.C[e];
      if (S.time < r.peaceAsk || S.time - r.warStart < 30) continue;
      const lost = 1 - c.tiles / Math.max(1, r.tilesAtStart[c.i] || c.tiles);
      const weak = c.troops < E.troops * 0.5;
      const long = S.time - r.warStart > 240;
      if (!(weak || lost > 0.3 || (long && Math.random() < 0.2))) continue;
      r.peaceAsk = S.time + 30;
      if (G.isPlayer(e)) G.propose(c.i, e, 'peace');
      else if (this.decide(e, c.i, 'peace')) G.makePeace(c.i, e);
    }
  },

  // Does AI `me` accept `kind` from `from`?
  decide(me, from, kind) {
    const S = G.S, D = S.D, c = S.C[me], o = S.C[from];
    const player = G.isPlayer(from);
    const op = player ? c.opinion : 0;
    if (player && (kind === 'ally' || kind === 'trade') && S.time < c.distrust) return false;
    // AIs that both border a big player band together
    const P = S.player, big = G.worldShare(P) >= CONFIG.ai.coalitionShare;
    const threat = !player && big && G.contacts(me).has(P) && G.contacts(from).has(P) ? 0.35 : 0;
    if (kind === 'trade') {
      if (!player && G.routesOf(me) >= CONFIG.ai.maxTradeRoutes) return false; // the player's trade has no cap
      return Math.random() < (player ? D.acceptTrade : 0.7) + op * 0.3;
    }
    if (kind === 'ally') {
      if (G.allies(me).length >= CONFIG.ai.maxAlliances + (player ? 1 : 0)) return false;
      const sharedEnemy = G.atWar(me).some((e) => G.rel(from, e).war);
      return Math.random() < (player ? D.acceptAlly - (big ? 0.15 : 0) : 0.35) + op * 0.4 + (sharedEnemy ? 0.3 : 0) + threat;
    }
    if (kind === 'peace') {
      const r = G.rel(me, from);
      const ratio = c.troops / Math.max(1, o.troops);
      const lostMe = 1 - c.tiles / Math.max(1, r.tilesAtStart[me] || c.tiles);
      let p = (player ? D.acceptPeace : 0.5) + lostMe * 1.5 + (ratio < 1 ? (1 - ratio) * 0.6 : 0) - (ratio > 2 ? 0.35 : 0) + op * 0.3;
      if (S.time - r.warStart < 20) p -= 0.3;
      return Math.random() < p;
    }
    return false;
  },

  diplomacy(c) {
    const S = G.S, P = S.player;
    const others = S.C.filter((x) => x && x.alive && x.i !== c.i);
    if (!others.length) return;
    let o = U.pick(others);
    // when the player is big, AIs next to the player look for partners who also border the player
    if (G.worldShare(P) >= CONFIG.ai.coalitionShare && G.contacts(c.i).has(P) && Math.random() < 0.6) {
      const fr = others.filter((x) => x.i !== P && !G.rel(c.i, x.i).ally && G.contacts(x.i).has(P));
      if (fr.length) { o = U.pick(fr); if (G.allies(c.i).length < CONFIG.ai.maxAlliances + 1) { G.propose(c.i, o.i, 'ally'); return; } }
    }
    const r = G.rel(c.i, o.i);
    if (r.war) return;
    if (o.i === P) {
      if (S.time - S.lastAiOffer < CONFIG.ai.proposeToPlayerEvery) return;
      S.lastAiOffer = S.time;
    }
    if (!r.route && Math.random() < 0.6 && (o.i === P || (G.routesOf(c.i) < CONFIG.ai.maxTradeRoutes && S.searches-- > 0))) G.propose(c.i, o.i, 'trade');
    else if (!r.ally && Math.random() < 0.25 + c.opinion * 0.3 && G.allies(c.i).length < CONFIG.ai.maxAlliances) G.propose(c.i, o.i, 'ally');
  },

  // AIs build too: mostly cities and factories, ports on the coast, forts near enemies.
  construct(c) {
    const S = G.S, g = G.g, own = S.owner;
    const type = U.pick(['city', 'city', 'factory', 'factory', 'defense', c.coast.size ? 'port' : 'city', S.D.name === 'Hard' ? 'airbase' : 'city']);
    if (c.gold < G.bCost(c.i, type) * 1.5) return;
    const pool = type === 'port' ? c.coastArr : type === 'defense' ? [...c.border] : null;
    for (let k = 0; k < 12; k++) {
      let cell;
      if (pool && pool.length) cell = pool[(Math.random() * pool.length) | 0];
      else { const at = (Math.random() * g.N) | 0; cell = G.nearestCell(at, (x) => own[x] === c.i, 1); if (cell < 0) { const b = [...c.border]; cell = b.length ? b[(Math.random() * b.length) | 0] : c.capital; cell = G.nearestCell(cell, (x) => own[x] === c.i && !c.border.has(x), 6); } }
      if (cell >= 0 && G.canBuild(c.i, type, cell).ok) { G.build(c.i, type, cell); return; }
    }
  },
  buy(c) {
    const t = c.techs.findIndex((x) => !x);
    if (t >= 0 && c.gold > G.techCost(c, t) * 1.2) G.buyTech(c.i, t);
  },
};

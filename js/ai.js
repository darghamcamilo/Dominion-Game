// AI personalities: aggressive, trader, isolationist and opportunist countries start their own wars,
// sign pacts and trade deals with each other, keep their armies up and settle empty land.
(function () {
  const A = () => CONFIG.ai;
  const NAMES = { agg: 'Aggressive', opp: 'Opportunist', tra: 'Trader', iso: 'Isolationist' };

  Object.assign(G, {
    AI_NAMES: NAMES,
    // countries this one can reach: land neighbours, plus coastal states sharing its waters
    aiReach(id) {
      const out = new Set(this.neighbors(id));
      const C = this.c(id);
      if (C.coastal && this.portZones) {
        const mine = this.portZones(id);
        for (const o of this.alive()) if (o.id !== id && o.coastal && [...this.portZones(o.id)].some((z) => mine.has(z))) out.add(o.id);
      }
      return out;
    },
    sideStrength(ids) { return U.sum(ids, (x) => this.strength(this.c(x))); },

    // ---------------------------------------------------------------- war
    aiConsiderWar(c) {
      const S = this.S, a = A(), id = c.id;
      if (c.overlord || c.stability < a.minStability || c.weariness > a.maxWeariness || c.treasury < 0) return;
      if (this.atWar(id)) return;
      if (S.day < 90 || (c.lastWarEnd != null && S.day - c.lastWarEnd < a.restYears * 365)) return;
      if (S.wars.filter((w) => w.ai).length >= a.maxAiWars) return;
      const gov = this.gov(c);
      const roll = a.warChance[c.ai] * (a.eraAggression[S.era] || 1) * (gov.weariness < 0.9 ? 1.3 : gov.weariness > 1.2 ? 0.6 : 1);
      if (U.rng() >= roll) return;
      const allies = [...new Set([...this.pactPartners(id, ['alliance']), ...this.vassalsOf(id)])];
      const unjustOk = U.rng() < a.unjustChance[c.ai]; // decided once, not per candidate
      let best = null, bv = 0;
      for (const b of this.aiReach(id)) {
        const B = this.c(b);
        if (!B || !B.alive || !this.canDeclare(id, b).ok) continue;
        const reasons = this.reasonsAgainst(id, b);
        if (!reasons.length && !unjustOk) continue;
        const la = this.likelyAllies(id, b);
        const mine = this.sideStrength([id, ...allies.filter((x) => !la.def.includes(x))]) * 0.85 + this.strength(c) * 0.15;
        const theirs = this.sideStrength([b, ...la.def]);
        let ratio = mine / Math.max(1, theirs);
        // opportunists strike at the distracted and the unstable
        if (c.ai === 'opp' && (this.atWar(b) || B.stability < 35)) ratio *= 1.35;
        if (ratio < a.minRatio[c.ai]) continue;
        let v = ratio * Math.pow(B.gdp + 0.001, 0.3) * (this.rel(id, b) < -20 ? 1.3 : 1) * (reasons.includes('revenge') ? 1.3 : 1) * (this.neighbors(id).has(b) ? 1.2 : 0.8);
        if (b === S.player) v *= 1.05; // the player is just another state
        if (v > bv) { bv = v; best = { b, reason: reasons[0] || 'none' }; }
      }
      if (!best) return;
      const r = this.declareWar(id, best.b, best.reason, { callAllies: true });
      if (r && r.ok && r.war) r.war.ai = true;
    },

    // ---------------------------------------------------------------- pacts
    aiConsiderPacts(c) {
      const a = A(), id = c.id, P = this.S.player;
      if (U.rng() >= a.pactChance[c.ai]) return;
      const alliances = this.pactPartners(id, ['alliance']).length;
      if (this.pactPartners(id, ['nap', 'defensive', 'alliance']).length >= a.maxPacts) return;
      const want = c.ai === 'iso' ? ['defensive', 'nap'] : c.ai === 'tra' ? ['nap', 'defensive'] : c.ai === 'agg' ? ['alliance', 'nap'] : ['alliance', 'defensive', 'nap'];
      const order = { nap: 1, defensive: 2, alliance: 3 };
      const cands = [...this.aiReach(id)].concat(this.alive().filter((o) => o.id !== id && this.sharedEnemies(id, o.id) > 0).map((o) => o.id));
      let best = null, bv = 0;
      for (const b of new Set(cands)) {
        const B = this.c(b);
        if (!B || !B.alive || B.overlord || c.overlord || this.atWarWith(id, b)) continue;
        if (!this.pact(id, b) && this.pactPartners(b, ['nap', 'defensive', 'alliance']).length >= a.maxPacts) continue;
        if (this.rel(id, b) < 15) continue;
        const cur = this.pact(id, b), curRank = cur ? order[cur.type] : 0;
        for (const kind of want) {
          if (order[kind] <= curRank) continue;
          if (kind === 'alliance' && alliances >= a.maxAlliances) continue;
          // both sides must want it
          if (!this.evaluate(id, b, kind).ok || !this.evaluate(b, id, kind).ok) continue;
          const v = this.rel(id, b) + (kind === 'alliance' ? 20 : kind === 'defensive' ? 10 : 0) + Math.log10(1 + B.gdp) * 5;
          if (v > bv) { bv = v; best = { b, kind }; }
          break;
        }
      }
      if (!best) return;
      if (best.b === P) this.propose(id, P, best.kind);
      else {
        this.signPact(id, best.b, best.kind);
        if (best.kind === 'alliance' && (this.neighbors(P).has(id) || this.neighbors(P).has(best.b))) this.log(`${c.name} and ${this.c(best.b).name} have formed an alliance.`, 'world', [id, best.b]);
      }
    },

    // ---------------------------------------------------------------- trade
    aiConsiderTrade(c) {
      const a = A(), id = c.id, P = this.S.player;
      if (U.rng() >= a.tradeChance[c.ai]) return;
      if (this.tradesOf(id).length >= this.tradeLimit(c)) return;
      const pool = new Set(this.aiReach(id));
      const all = this.alive();
      for (let i = 0; i < 12; i++) pool.add(U.pick(all).id);
      let best = null, bv = 0;
      for (const b of pool) {
        if (b === id || !this.canTrade(id, b).ok) continue;
        const B = this.c(b);
        if (this.tradesOf(b).length >= this.tradeLimit(B)) continue;
        const route = this.findRoute(id, b);
        if (!route) continue;
        const v = Math.sqrt(c.gdp * B.gdp) * route.mult * (1 + this.rel(id, b) / 200);
        if (v > bv && this.evaluate(id, b, 'trade').ok && this.evaluate(b, id, 'trade').ok) { bv = v; best = { b, route }; }
      }
      if (!best) return;
      if (best.b === P) this.propose(id, P, 'trade');
      else this.createTrade(id, best.b, best.route);
    },

    // ---------------------------------------------------------------- army
    aiArmy(c) {
      const a = A(), b = c.lastBudget; if (!b) return;
      const yr = b.revenue * 365;
      const atWar = this.atWar(c.id);
      if (c.baseTroops == null) c.baseTroops = c.troops;
      // under real threat a country arms up even in peace
      const threat = [...this.neighbors(c.id)].some((n) => this.c(n) && this.atWarWith(c.id, n)) ? 1.15 : 1;
      const target = Math.min(this.maxTroops(c), c.baseTroops * (atWar ? a.warArmyBoost : threat));
      const have = c.troops + U.sum(c.training, (t) => t.amt);
      if (have < target * 0.92) {
        let k = Math.floor(Math.min(target - have, Math.max(1, target * 0.1)));
        while (k >= 1 && c.treasury - this.recruitCost(c, k) < yr * a.recruitReserveYears) k = Math.floor(k / 2);
        if (k >= 1) this.recruit(c, k);
      } else if (!atWar && c.treasury < -yr * 0.3 && c.troops > c.baseTroops * 0.5) {
        this.disband(c, Math.floor(c.troops * 0.03));
      }
    },

    // ---------------------------------------------------------------- settlers
    aiColonize(c) {
      if (!this.canColonize || U.rng() >= A().colonizeChance[c.ai]) return;
      if (this.S.colonizing.some((x) => x.c === c.id)) return;
      const free = new Set();
      for (const rid of this.owned[c.id] || []) for (const n of this.R[rid].adj) if (this.S.regions[n] && !this.S.regions[n].owner) free.add(n);
      let best = null, bc = Infinity;
      for (const rid of free) {
        const chk = this.canColonize(c.id, rid);
        if (chk.ok && chk.cost < c.treasury * 0.3 && chk.cost < bc) { bc = chk.cost; best = rid; }
      }
      if (best) this.colonize(c.id, best);
    },
  });

  G.register({
    init(S) { for (const c of Object.values(S.countries)) c.baseTroops = c.troops; },
    daily(S) {
      const every = A().thinkDays;
      for (const c of G.alive()) {
        if (c.id === S.player) continue;
        const h = Math.floor(U.hash('ai' + c.id) * 1000);
        if ((S.day + h) % every !== 0) continue;
        G.aiArmy(c);
        G.aiConsiderWar(c);
        G.aiConsiderPacts(c);
        G.aiConsiderTrade(c);
        G.aiColonize(c);
      }
    },
    peace(war) { for (const id of war.a.concat(war.b)) { const c = G.c(id); if (c) c.lastWarEnd = G.S.day; } },
  });
})();

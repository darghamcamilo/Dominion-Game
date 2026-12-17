// War: declarations with reasons, allies called to arms, fronts with strategies, battles, occupation,
// warscore and peace treaties (white peace, reparations, ceding land, vassalage, annexation).
(function () {
  const W = () => CONFIG.war;
  const STRATS = ['blitz', 'defensive', 'attrition', 'blockade', 'guerrilla', 'allout'];
  const STRAT_INFO = {
    blitz: 'Fast, hard-hitting advance. Burns supply and morale; weak if the enemy digs in.',
    defensive: 'Dig in and hold. Strong against fast attacks, barely advances.',
    attrition: 'Grind the enemy down. Steady losses on both sides, beats a static defense.',
    blockade: 'Use the navy to starve the enemy: cuts their supply and income, no land push. Needs a fleet.',
    guerrilla: 'Hit and run on home soil. Cheap, low losses, deadly in rough terrain, cannot conquer.',
    allout: 'Everything forward. Highest power and speed, heavy losses, exhausts supply fast.',
  };
  const REASONS = {
    border: { name: 'Border dispute', desc: 'You share a border and a quarrel over it.' },
    resources: { name: 'Resources', desc: 'You lack a resource they have in abundance.' },
    ideology: { name: 'Ideology', desc: 'Your regimes are sworn ideological enemies.' },
    revenge: { name: 'Revenge', desc: 'They wronged you: past war, held land or an incident.' },
    none: { name: 'No reason', desc: 'A war of pure ambition. Costs stability and reputation.' },
  };

  Object.assign(G, {
    STRATS, STRAT_INFO, REASONS,
    stratName(s) { return (this.E.strategies && this.E.strategies[s]) || s; },
    warsOf(id) { return this.S.wars.filter((w) => w.a.includes(id) || w.b.includes(id)); },
    sideOf(w, id) { return w.a.includes(id) ? 'a' : w.b.includes(id) ? 'b' : null; },
    enemiesIn(w, id) { const s = this.sideOf(w, id); return s === 'a' ? w.b : s === 'b' ? w.a : []; },
    atWar(id) { return this.S.wars.some((w) => w.a.includes(id) || w.b.includes(id)); },
    atWarWith(a, b) { return this.S.wars.some((w) => (w.a.includes(a) && w.b.includes(b)) || (w.b.includes(a) && w.a.includes(b))); },
    warBetween(a, b) { return this.S.wars.find((w) => (w.a.includes(a) && w.b.includes(b)) || (w.b.includes(a) && w.a.includes(b))); },
    warAllyOf(a, b) { return a !== b && this.S.wars.some((w) => (w.a.includes(a) && w.a.includes(b)) || (w.b.includes(a) && w.b.includes(b))); },
    committedTroops(c) { return Math.min(c.troops, U.sum(this.frontsOf(c.id), (f) => f.share[c.id] || 0) * c.troops); },
    frontsOf(id) { const out = []; for (const w of this.S.wars) for (const f of w.fronts) if (f.x === id || f.y === id) out.push(f); return out; },
    truce(a, b) { const t = this.S.flags['truce:' + U.key(a, b)]; return t && t > this.S.day ? t - this.S.day : 0; },
    vassalsOf(id) { return this.alive().filter((c) => c.overlord === id).map((c) => c.id); },

    // ---------------------------------------------------------------- reasons (casus belli)
    reasonsAgainst(a, b) {
      const A = this.c(a), B = this.c(b), out = [];
      if (!A || !B) return out;
      const nb = this.neighbors(a).has(b);
      const claims = (this.owned[b] || []).some((r) => this.S.regions[r].core === a) || (this.owned[a] || []).some((r) => this.S.regions[r].core === b);
      if (nb && (claims || this.rel(a, b) < 0)) out.push('border');
      if (['oil', 'food', 'metals'].some((r) => this.shortage(A, r) && B.res[r] >= 6) && (nb || (A.coastal && B.coastal))) out.push('resources');
      if (CONFIG.govAffinity[A.gov][B.gov] + CONFIG.govAffinity[B.gov][A.gov] <= -40 && this.rel(a, b) < 10) out.push('ideology');
      const cb = this.S.cbs[a + '>' + b];
      if ((cb && cb.until > this.S.day) || (this.owned[b] || []).some((r) => this.S.regions[r].core === a)) out.push('revenge');
      return [...new Set(out)];
    },
    canDeclare(a, b) {
      const A = this.c(a), B = this.c(b);
      if (!A || !B || !B.alive || a === b) return { ok: false, why: 'Not possible.' };
      if (this.atWarWith(a, b)) return { ok: false, why: 'Already at war.' };
      if (A.overlord) return { ok: false, why: 'Vassals cannot declare wars.' };
      if (B.overlord === a) return { ok: false, why: 'They are your vassal.' };
      const p = this.pact(a, b);
      if (p && p.type !== 'nap') return { ok: false, why: `Break your ${this.PACT_NAME[p.type].toLowerCase()} first.` };
      const tr = this.truce(a, b); if (tr) return { ok: false, why: `Truce for ${tr} more days.` };
      if (this.warAllyOf(a, b)) return { ok: false, why: 'You fight on the same side.' };
      return { ok: true, nap: !!p };
    },
    // Who would join each side if a declares on b (defensive pacts and alliances of b; a's allies only if called).
    likelyAllies(a, b) {
      const def = [...new Set([...this.pactPartners(b, ['alliance', 'defensive']), ...this.vassalsOf(b), ...(this.c(b).overlord ? [this.c(b).overlord] : [])])].filter((x) => x !== a && !this.pactPartners(a, ['alliance', 'defensive']).includes(x));
      const att = [...new Set([...this.pactPartners(a, ['alliance']), ...this.vassalsOf(a)])].filter((x) => x !== b && !def.includes(x));
      return { att, def };
    },

    declareWar(a, b, reason, opts = {}) {
      const chk = this.canDeclare(a, b);
      if (!chk.ok && !opts.force) return chk;
      const A = this.c(a), B = this.c(b), w = W(), S = this.S;
      reason = reason || 'none';
      if (chk.nap) this.cancelPact(a, b, { throughWar: true });
      if (reason === 'none') {
        A.stability = Math.max(0, A.stability - CONFIG.stability.unjustWarHit * this.gov(A).unjust);
        A.reputation = U.clamp(A.reputation - w.reasonlessRep, 0, 100);
        for (const o of this.alive()) if (o.id !== a && o.id !== b && this.rel(o.id, b) > 30) this.addRel(a, o.id, -10);
      }
      this.addRel(a, b, -40);
      const war = { id: 'W' + S.nextId++, a: [a], b: [b], leadA: a, leadB: b, reason, start: S.day, won: { a: 0, b: 0 }, score: 0, fronts: [], log: [], blockade: { a: 0, b: 0 }, losses: {} };
      S.wars.push(war);
      const rn = REASONS[reason].name.toLowerCase();
      this.log(`${A.name} declared war on ${B.name} (${reason === 'none' ? 'without a reason' : rn}).`, a === S.player || b === S.player ? 'war' : 'world', [a, b]);
      this.warLog(war, `${A.name} declares war on ${B.name}. Reason: ${REASONS[reason].name}.`);
      this.makeFronts(war, a); this.makeFronts(war, b);
      // vassals and overlords are bound to fight
      for (const v of this.vassalsOf(a)) this.joinWar(war, v, 'a', true);
      for (const v of this.vassalsOf(b)) this.joinWar(war, v, 'b', true);
      if (B.overlord && B.overlord !== a) this.joinWar(war, B.overlord, 'b', true);
      // defenders' pacts trigger; attacker may call alliances
      for (const ally of this.pactPartners(b, ['alliance', 'defensive'])) if (ally !== a && !war.a.includes(ally) && !war.b.includes(ally)) this.callToArms(war, b, ally, 'b');
      if (opts.callAllies !== false) for (const ally of (opts.callList || this.pactPartners(a, ['alliance']))) if (ally !== b && !war.a.includes(ally) && !war.b.includes(ally)) this.callToArms(war, a, ally, 'a');
      this.hook('warStarted', war);
      MapView.dirty = true;
      return { ok: true, war };
    },
    callToArms(war, caller, ally, side) {
      const C = this.c(caller), Al = this.c(ally); if (!Al || !Al.alive) return;
      const p = this.pact(caller, ally);
      if (this.atWarWith(ally, caller)) return;
      if (ally === this.S.player) {
        this.S.inbox.push({ id: 'I' + this.S.nextId++, from: caller, kind: 'callToArms', opts: { war: war.id, side }, day: this.S.day, expires: this.S.day + 20,
          text: `calls you to war against ${this.c(side === 'a' ? war.leadB : war.leadA).name}` });
        this.log(`${C.name} calls on you to honour your ${p ? this.PACT_NAME[p.type].toLowerCase() : 'friendship'} against ${this.c(side === 'a' ? war.leadB : war.leadA).name}.`, 'war', [caller, ally]);
        return;
      }
      const ev = this.evaluate(caller, ally, 'callToArms', { war, side, defensive: side === 'b' });
      if (ev.ok) this.joinWar(war, ally, side);
      else this.refuseCall(war, caller, ally);
    },
    refuseCall(war, caller, ally) {
      const p = this.pact(caller, ally);
      this.addRel(caller, ally, -CONFIG.diplomacy.refuseCallToArms.rel);
      if (p) { this.c(ally).reputation = U.clamp(this.c(ally).reputation - (p.type === 'defensive' ? 10 : 6), 0, 100); delete this.S.pacts[U.key(caller, ally)]; }
      const msg = `${this.c(ally).name} refused the call to arms from ${this.c(caller).name}${p ? ', ending their ' + this.PACT_NAME[p.type].toLowerCase() : ''}.`;
      this.log(msg, [caller, ally].includes(this.S.player) ? 'bad' : 'world', [caller, ally]);
      this.warLog(war, msg);
    },
    joinWar(war, id, side, silent) {
      if (war.a.includes(id) || war.b.includes(id)) return;
      const enemies = side === 'a' ? war.b : war.a;
      for (const e of enemies) { const p = this.pact(id, e); if (p) delete this.S.pacts[U.key(id, e)]; }
      war[side].push(id);
      for (const e of enemies) this.addRel(id, e, -30);
      this.makeFronts(war, id);
      const msg = `${this.c(id).name} joins the war on the side of ${this.c(side === 'a' ? war.leadA : war.leadB).name}.`;
      this.log(msg, war.a.concat(war.b).includes(this.S.player) ? 'war' : 'world', [id]);
      this.warLog(war, msg);
      MapView.dirty = true;
    },
    leaveWar(war, id) {
      for (const side of ['a', 'b']) war[side] = war[side].filter((x) => x !== id);
      war.fronts = war.fronts.filter((f) => { if (f.x === id || f.y === id) { this.clearFrontOcc(f); return false; } return true; });
      this.refreshOccupation();
    },

    // ---------------------------------------------------------------- fronts
    hasFront(war, a, b, type) { return war.fronts.some((f) => ((f.x === a && f.y === b) || (f.x === b && f.y === a)) && (!type || f.type === type)); },
    makeFronts(war, id) {
      const side = this.sideOf(war, id), enemies = this.enemiesIn(war, id);
      const nb = this.neighbors(id), C = this.c(id);
      const leads = [war.leadA, war.leadB];
      for (const e of enemies) {
        const x = side === 'a' ? id : e, y = side === 'a' ? e : id;
        if (nb.has(e) && !this.hasFront(war, id, e, 'land')) this.addFront(war, x, y, 'land');
        // a land border through colonies does not reach the heartland: add a seaborne front too
        if (C.coastal && this.c(e).coastal && (leads.includes(id) || leads.includes(e)) && !this.hasFront(war, id, e, 'overseas') &&
            this.hasFront(war, id, e, 'land') && (this.reachShare(e, id, 'land') < 0.5 || this.reachShare(id, e, 'land') < 0.5) &&
            (this.shipsOf(id).transport > 0 || this.shipsOf(e).transport > 0)) this.addFront(war, x, y, 'overseas');
      }
      if (!war.fronts.some((f) => f.x === id || f.y === id)) {
        // no land contact: an overseas front against the enemy leader (or the nearest coastal enemy)
        const C = this.c(id);
        const lead = side === 'a' ? war.leadB : war.leadA;
        const target = [lead, ...enemies].find((e) => this.c(e).coastal);
        if (C.coastal && target && !war.fronts.some((f) => (f.x === id && f.y === target) || (f.y === id && f.x === target))) this.addFront(war, side === 'a' ? id : target, side === 'a' ? target : id, 'overseas');
      }
    },
    addFront(war, x, y, type) {
      const f = { id: 'F' + this.S.nextId++, war: war.id, x, y, type, L: 0,
        share: { [x]: 0, [y]: 0 }, auto: { [x]: true, [y]: true }, strat: { [x]: 'attrition', [y]: 'defensive' },
        morale: { [x]: 70, [y]: 70 }, supply: { [x]: 100, [y]: 100 }, last: null, won: { [x]: 0, [y]: 0 } };
      war.fronts.push(f);
      this.autoShares(x); this.autoShares(y);
      for (const id of [x, y]) if (id !== this.S.player) f.strat[id] = this.aiStrategy(f, id);
      return f;
    },
    // Split a country's army across its fronts: AI weighs by enemy strength, keeps a reserve.
    autoShares(id) {
      const fs = this.frontsOf(id); if (!fs.length) return;
      const C = this.c(id);
      const manual = fs.filter((f) => !f.auto[id]);
      const autos = fs.filter((f) => f.auto[id]);
      const used = U.sum(manual, (f) => f.share[id]);
      const avail = Math.max(0, 0.85 - used);
      const wts = autos.map((f) => { const e = this.c(f.x === id ? f.y : f.x); return Math.pow(Math.max(1, e.troops), 0.78) * (f.type === 'overseas' ? 0.5 : 1); });
      const tot = U.sum(wts) || 1;
      autos.forEach((f, i) => { f.share[id] = avail * wts[i] / tot; });
      const cap = this.overseasCap(id);
      const ov = fs.filter((f) => f.type === 'overseas');
      if (ov.length && C.troops > 0) { const max = cap / C.troops / ov.length; for (const f of ov) if (f.auto[id]) f.share[id] = Math.min(f.share[id], max); }
    },
    overseasCap(id) {
      const C = this.c(id), tr = this.shipsOf(id).transport;
      return tr * CONFIG.navy.transportCapacity * (1 + ((C.fx || {}).transportCap || 0)) * (this.landingMult ? this.landingMult(id) : 1);
    },
    frontTroops(f, id) {
      const C = this.c(id); let t = (f.share[id] || 0) * C.troops;
      const atk = (f.L >= 0 ? f.x : f.y) === id;
      if (f.type === 'overseas' && atk && Math.abs(f.L) < 1) t = Math.min(t, this.overseasCap(id)); // the landing force must fit in transports
      return t;
    },
    clearFrontOcc(f) { f.L = 0; },

    // ---------------------------------------------------------------- combat
    techMult(c, kind) {
      const fx = c.fx || {};
      return Math.pow(1 + c.techs.length * CONFIG.tech.perTechGeneral + (kind === 'atk' ? fx.landAtk || 0 : fx.landDef || 0), CONFIG.military.techExponent);
    },
    sidePower(f, id, role, enemy, soilId) {
      const C = this.c(id), E = this.c(enemy), fx = C.fx || {}, efx = E.fx || {}, st = CONFIG.strategies[f.strat[id]];
      const t = this.frontTroops(f, id);
      const k = {};
      k.tech = this.techMult(C, role === 'inv' ? 'atk' : 'def');
      k.strategy = role === 'inv' ? st.atk : st.def;
      // the matchup table lists both directions, so each side takes the square root
      k.matchup = Math.sqrt((CONFIG.matchups[f.strat[id]] || {})[f.strat[enemy]] || 1);
      k.morale = 0.5 + f.morale[id] / 100;
      k.supply = 0.5 + 0.5 * f.supply[id] / 100;
      if (role === 'def') {
        const soil = this.c(soilId);
        let terr = CONFIG.terrain[soil.terrain] || 1;
        const recon = Math.min(2, efx.recon || 0);
        terr = 1 + (terr - 1) * (1 - CONFIG.tech.reconTerrainCut * recon);
        if (f.strat[id] === 'guerrilla' && CONFIG.roughTerrain.includes(soil.terrain)) terr *= st.roughBonus || 1;
        k.terrain = terr;
        k.fortified = W().defenderBonus;
      }
      // air superiority only helps the side that has it (no double counting)
      k.air = U.clamp(1 + CONFIG.tech.airPerLevel * Math.max(0, (fx.air || 0) - (efx.air || 0)) + (role === 'inv' ? fx.bombing || 0 : 0), 1, 1.6);
      k.drones = 1 + (fx.droneAtk || 0) * (1 - CONFIG.tech.droneCounterCut * Math.min(1, efx.counterDrone || 0));
      if (f.strat[id] === 'blitz') k.strategy *= 1 + (fx.blitz || 0);
      if (f.type === 'overseas' && role === 'inv' && Math.abs(f.L) < W().beachhead) k.landing = W().amphibiousPenalty * (1 + (fx.landingCut || 0)) * (this.seaControlMult ? this.seaControlMult(id, enemy) : 1);
      if (C.quality && C.quality !== 1) k.quality = C.quality;
      let p = Math.pow(Math.max(0, t), CONFIG.military.numbersExponent);
      for (const v of Object.values(k)) p *= v;
      return { p, t, k };
    },
    battle(war, f) {
      const S = this.S, w = W();
      const X = this.c(f.x), Y = this.c(f.y);
      const sx = CONFIG.strategies[f.strat[f.x]], sy = CONFIG.strategies[f.strat[f.y]];
      // who attacks: whoever's soil the line is on defends; at the border the more offensive strategy attacks
      let inv;
      if (f.L > 0) inv = f.x; else if (f.L < 0) inv = f.y;
      else if (f.focus && (f.focus[f.x] || f.focus[f.y])) inv = f.focus[f.x] ? f.x : f.y; // a direct attack order
      else {
        const ox = sx.atk >= 0.9, oy = sy.atk >= 0.9;
        if (!ox && !oy) { this.skirmish(war, f); return; }
        inv = ox && (!oy || sx.atk >= sy.atk) ? f.x : f.y;
      }
      const def = inv === f.x ? f.y : f.x;
      const soilId = f.L > 0 ? f.y : f.L < 0 ? f.x : def;
      const I = this.sidePower(f, inv, 'inv', def, soilId), D = this.sidePower(f, def, 'def', inv, soilId);
      if (I.t < 0.3 && D.t < 0.3) return;
      if (f.strat[inv] === 'blockade' || f.strat[inv] === 'guerrilla') { if (f.L === 0) { this.skirmish(war, f); return; } }
      const r = (I.p + 1e-6) / (D.p + 1e-6);
      const roll = Math.log(r) + (U.rng() - 0.5) * 1.0;
      const SI = CONFIG.strategies[f.strat[inv]], SD = CONFIG.strategies[f.strat[def]];
      const intensity = (SI.intensity + SD.intensity) / 2;
      const engaged = Math.min(I.t, D.t) + 0.25 * Math.abs(I.t - D.t);
      const fi = this.c(inv).fx || {}, fd = this.c(def).fx || {};
      const winInv = roll > W().decisiveRoll, winDef = roll < -W().decisiveRoll;
      let lossI = w.baseLossRate * intensity * engaged * Math.pow(1 / Math.max(0.2, r), 0.6) * SI.ownLoss * SD.enemyLoss * (1 + (fi.ownLoss || 0)) * (1 + (fd.enemyLoss || 0)) * (winDef ? 1.3 : 0.85);
      let lossD = w.baseLossRate * intensity * engaged * Math.pow(Math.max(0.2, r), 0.6) * SD.ownLoss * SI.enemyLoss * (1 + (fd.ownLoss || 0)) * (1 + (fi.enemyLoss || 0)) * (winInv ? 1.3 : 0.85);
      lossI = Math.min(lossI, I.t * 0.3); lossD = Math.min(lossD, D.t * 0.3);
      this.takeLosses(war, inv, lossI); this.takeLosses(war, def, lossD);
      // the line moves
      const soil = this.c(soilId);
      // bigger theatres take longer; only the land this front can reach counts (not far-off colonies)
      const theatre = U.sum(this.regionOrder(soil.id, soil.id === f.y ? f.x : f.y, f.type), (rid) => this.R[rid].area) || soil.area;
      const sizeK = Math.sqrt(Math.max(1, theatre / w.sizeRefArea));
      let moved = 0;
      const dir = inv === f.x ? 1 : -1;
      if (winInv) {
        moved = w.baseProgress * SI.speed * (1 + (fi.speed || 0)) * Math.sqrt(U.clamp(r, 1, 3)) / sizeK;
        if (f.morale[def] < 15) moved *= 1.8; // rout
        if (f.strat[inv] === 'guerrilla' || f.strat[inv] === 'blockade') moved = 0;
        const cap = 100 * this.reachShare(dir > 0 ? f.y : f.x, dir > 0 ? f.x : f.y, f.type);
        const before = f.L;
        f.L = U.clamp(f.L + dir * moved, -cap, cap);
        if (dir > 0 && before > f.L) f.L = before; if (dir < 0 && before < f.L) f.L = before;
        moved = Math.abs(f.L - before);
      } else if (winDef && f.L !== 0) {
        moved = w.baseProgress * Math.max(0.5, SD.speed) * Math.sqrt(U.clamp(1 / r, 1, 3)) / sizeK;
        const before = f.L;
        f.L = dir > 0 ? Math.max(0, f.L - moved) : Math.min(0, f.L + moved);
        moved = Math.abs(before - f.L);
      }
      const winner = winInv ? inv : winDef ? def : null;
      if (winner) { f.won[winner]++; war.won[this.sideOf(war, winner)]++; }
      f.morale[inv] = U.clamp(f.morale[inv] + (winInv ? w.moraleWin : winDef ? -w.moraleLoss : -0.5) + SI.morale, 0, 100);
      f.morale[def] = U.clamp(f.morale[def] + (winDef ? w.moraleWin : winInv ? -w.moraleLoss : -0.5) + SD.morale, 0, 100);
      // battle report
      const region = this.frontRegion(f, soil.id === f.y ? f.x : f.y, soil.id);
      const IN = this.c(inv).name, DN = this.c(def).name;
      const why = this.explain(I.k, D.k, inv, def, soil);
      const verdict = winInv ? `${IN} broke through${moved ? ` (+${moved.toFixed(1)}% of ${soil.name})` : ''}` : winDef ? `${DN} held${moved ? ` and pushed back ${moved.toFixed(1)}%` : ''}` : 'Inconclusive';
      const text = `Battle near ${region}: ${IN} (${this.stratName(f.strat[inv])}, ${U.troops(I.t)}) vs ${DN} (${this.stratName(f.strat[def])}, ${U.troops(D.t)}). Power ${r.toFixed(2)}:1. ${verdict}. Losses ${U.troops(lossI)} / ${U.troops(lossD)}.${why ? ' ' + why : ''}`;
      f.last = { day: S.day, text, winner, r };
      const news = winInv && moved ? `${IN} broke through near ${region} (+${moved.toFixed(1)}% of ${soil.name}).` : winDef && moved ? `${DN} pushed ${IN} back near ${region}.` : null;
      this.warLog(war, text, f, news);
      this.applyOccupation(f);
    },
    skirmish(war, f) {
      for (const id of [f.x, f.y]) { const t = this.frontTroops(f, id); this.takeLosses(war, id, t * 0.0015); }
      // blockade strategy: the fleet starves the other side
      for (const [me, them] of [[f.x, f.y], [f.y, f.x]]) {
        if (f.strat[me] === 'blockade' && (this.blockading ? this.blockading(me, them) : this.navalEdge(me, them) > 1.2)) f.supply[them] = Math.max(0, f.supply[them] - 6);
      }
      f.last = { day: this.S.day, text: `Standoff: both sides dig in. Skirmishes only.`, winner: null, r: 1 };
    },
    navalEdge(a, b) {
      const pw = (id) => U.sum(Object.entries(this.shipsOf(id)), ([t, n]) => n * (CONFIG.ships[t].attack + CONFIG.ships[t].defense)) * (1 + ((this.c(id).fx || {}).navalAtk || 0));
      return (pw(a) + 1) / (pw(b) + 1);
    },
    explain(ki, kd, inv, def, soil) {
      const out = [], IN = this.c(inv).name, DN = this.c(def).name;
      if (kd.terrain && kd.terrain > 1.12) out.push(`${soil.terrain} terrain ×${kd.terrain.toFixed(2)} for ${DN}`);
      const tr = ki.tech / kd.tech;
      if (tr > 1.2) out.push(`${IN} tech edge ×${tr.toFixed(2)}`); else if (tr < 0.83) out.push(`${DN} tech edge ×${(1 / tr).toFixed(2)}`);
      if (ki.matchup > 1.05) out.push(`${IN}'s strategy counters theirs`);
      if (kd.matchup > 1.05) out.push(`${DN}'s strategy counters theirs`);
      if (ki.supply < 0.8) out.push(`${IN} short of supply`);
      if (kd.supply < 0.8) out.push(`${DN} short of supply`);
      if (ki.morale < 0.85) out.push(`${IN} morale low`);
      if (kd.morale < 0.85) out.push(`${DN} morale low`);
      if ((ki.quality || 1) / (kd.quality || 1) > 1.15) out.push(`${IN} troop quality ×${(ki.quality || 1).toFixed(1)}`);
      if ((kd.quality || 1) / (ki.quality || 1) > 1.15) out.push(`${DN} troop quality ×${(kd.quality || 1).toFixed(1)}`);
      if (ki.landing) out.push(`amphibious landing ×${ki.landing.toFixed(2)}`);
      if (Math.abs(ki.air - kd.air) > 0.1) out.push(`air superiority to ${ki.air > kd.air ? IN : DN}`);
      if (ki.drones > 1.05 || kd.drones > 1.05) out.push(`drones ×${Math.max(ki.drones, kd.drones).toFixed(2)} for ${ki.drones > kd.drones ? IN : DN}`);
      return out.length ? 'Factors: ' + out.slice(0, 3).join('; ') + '.' : '';
    },
    takeLosses(war, id, k) {
      const C = this.c(id); if (!C || k <= 0) return;
      k = Math.min(k, C.troops);
      C.troops -= k;
      war.losses[id] = (war.losses[id] || 0) + k;
      const wc = W().weariness;
      C.weariness = U.clamp(C.weariness + k / Math.max(1, C.troops + k) * 100 * wc.perCasualtyPct * this.gov(C).weariness, 0, 100);
    },
    frontRegion(f, from, soil) {
      const list = this.regionOrder(soil, from, f.type);
      const occ = Math.abs(f.L) / 100, tot = U.sum(list, (r) => this.S.regions[r].gdp);
      let acc = 0;
      for (const r of list) { acc += this.S.regions[r].gdp; if (acc >= occ * tot) return this.R[r].name; }
      return list.length ? this.R[list[list.length - 1]].name : this.c(soil).name;
    },
    // Regions of `soil` ordered by distance from the enemy (`from`): border land falls first, the capital last.
    regionOrder(soil, from, type) {
      const key = soil + '<' + from + ':' + type;
      this._ord = this._ord || {};
      if (this._ord[key] && this._ord[key].v === this._ordV) return this._ord[key].list;
      const mine = new Set(this.owned[soil] || []);
      const dist = {}; const q = [];
      for (const r of mine) {
        const touches = type === 'overseas' ? this.R[r].zones.length > 0 : this.R[r].adj.some((a) => this.S.regions[a] && this.S.regions[a].owner === from);
        if (touches) { dist[r] = 0; q.push(r); }
      }
      while (q.length) { const r = q.shift(); for (const a of this.R[r].adj) if (mine.has(a) && !(a in dist)) { dist[a] = dist[r] + 1; q.push(a); } }
      // only land reachable from the front can be occupied through it
      const home = this.c(soil).home;
      const list = [...mine].filter((r) => r in dist).sort((a, b) => (dist[a] - dist[b]) || (a === home) - (b === home) || this.S.regions[a].gdp - this.S.regions[b].gdp);
      this._ord[key] = { v: this._ordV, list };
      return list;
    },
    reachShare(soil, from, type) {
      const tot = U.sum(this.owned[soil] || [], (r) => this.S.regions[r].gdp);
      return tot > 0 ? U.sum(this.regionOrder(soil, from, type), (r) => this.S.regions[r].gdp) / tot : 0;
    },
    // Turn every front's line into per-region occupation for both countries.
    applyOccupation(f) { this._occDirty = true; },
    refreshOccupation() {
      this._occDirty = false;
      for (const r of Object.values(this.S.regions)) r.occ = null;
      const claims = {}; // soil -> [{by, pct}]
      for (const w of this.S.wars) for (const f of w.fronts) {
        if (f.L > 0) (claims[f.y] = claims[f.y] || []).push({ by: f.x, pct: f.L, type: f.type });
        else if (f.L < 0) (claims[f.x] = claims[f.x] || []).push({ by: f.y, pct: -f.L, type: f.type });
      }
      for (const soil in claims) {
        const tot = U.sum(this.owned[soil] || [], (r) => this.S.regions[r].gdp);
        let sum = U.sum(claims[soil], (c) => c.pct);
        const scale = sum > 100 ? 100 / sum : 1;
        for (const cl of claims[soil]) {
          let need = cl.pct * scale / 100 * tot;
          for (const rid of this.regionOrder(soil, cl.by, cl.type)) {
            if (need <= 0) break;
            const r = this.S.regions[rid];
            const free = r.gdp * (1 - (r.occ ? r.occ.pct / 100 : 0));
            if (free <= 0) continue;
            const take = Math.min(free, need);
            const pct = (r.occ ? r.occ.pct : 0) + take / r.gdp * 100;
            r.occ = { by: r.occ && r.occ.pct > take / r.gdp * 100 ? r.occ.by : cl.by, pct: Math.min(100, pct) };
            need -= take;
          }
        }
      }
      MapView.dirty = true;
    },

    // ---------------------------------------------------------------- warscore & peace
    sideGdp(ids) { return U.sum(ids, (id) => this.c(id) ? this.c(id).gdp : 0); },
    occupiedBy(soilIds, byIds) {
      let occ = 0, tot = 0;
      const by = new Set(byIds);
      for (const s of soilIds) for (const rid of this.owned[s] || []) { const r = this.S.regions[rid]; tot += r.gdp; if (r.occ && by.has(r.occ.by)) occ += r.gdp * r.occ.pct / 100; }
      return tot > 0 ? occ / tot : 0;
    },
    updateScore(war) {
      const ws = W().warscore;
      const occA = this.occupiedBy(war.b, war.a), occB = this.occupiedBy(war.a, war.b);
      // occupying the enemy leader counts double: its fall ends the war
      const leadA = this.occupiedBy([war.leadB], war.a), leadB = this.occupiedBy([war.leadA], war.b);
      const occ = ((occA + leadA) - (occB + leadB)) / 2 * 100 * ws.occupation;
      const bt = (war.won.a - war.won.b) / (war.won.a + war.won.b + 4) * 100 * ws.battles;
      const bl = Math.min(ws.maxBlockade, war.blockade.a * ws.blockadePerDay) - Math.min(ws.maxBlockade, war.blockade.b * ws.blockadePerDay);
      war.score = U.clamp(Math.round(occ + bt + bl), -100, 100);
      war.occLead = { a: leadA, b: leadB };
    },
    scoreFor(war, id) { return this.sideOf(war, id) === 'a' ? war.score : -war.score; },
    peaceTerms(war, me) {
      const p = W().peace, sc = this.scoreFor(war, me);
      const lead = this.sideOf(war, me) === 'a' ? war.leadA : war.leadB;
      const enemyLead = this.sideOf(war, me) === 'a' ? war.leadB : war.leadA;
      const occLead = this.occupiedBy([enemyLead], this.sideOf(war, me) === 'a' ? war.a : war.b);
      const days = this.S.day - war.start;
      const isLead = me === lead;
      const T = [];
      T.push({ type: 'white', need: null, name: 'White peace', desc: 'Everyone goes home. No gains, no losses.' });
      if (!isLead) T.push({ type: 'separate', need: null, name: 'Separate peace', desc: 'Leave the war on your own. Your allies fight on.' });
      if (isLead) {
        T.push({ type: 'reparations', need: p.reparations, name: 'Reparations', desc: `They pay ${Math.round(p.reparationsYears * 100)}% of a year's revenue over two years.` });
        T.push({ type: 'cede', need: p.cede, name: 'Cede occupied land', desc: 'You keep the regions you mostly occupy, plus a war payout.' });
        T.push({ type: 'vassal', need: p.vassal, name: 'Vassalize', desc: `They keep their land but pay you ${Math.round(CONFIG.economy.tributeRate * 100)}% of revenue and follow you to war.` });
        T.push({ type: 'annex', need: p.annex, name: 'Annex', desc: `Take everything. Needs ${p.annexOccupation}% of their land occupied and ${W().minDaysBeforeAnnex} days of war.`, extra: occLead * 100 >= p.annexOccupation && days >= W().minDaysBeforeAnnex });
      }
      for (const t of T) t.ok = t.need == null ? true : sc >= t.need && (t.type !== 'annex' || t.extra);
      return { score: sc, terms: T, enemyLead, occLead };
    },
    // Would `them` accept peace of `type` demanded by `me`?
    peaceAcceptable(war, me, type) {
      const them = this.sideOf(war, me) === 'a' ? war.leadB : war.leadA;
      const T = this.c(them), sc = this.scoreFor(war, me), days = this.S.day - war.start;
      if (type === 'white' || type === 'separate') {
        if (sc > 5) return { ok: true, why: 'They are losing and glad to stop.' };
        if (T.weariness > W().exhaustedWeariness) return { ok: true, why: 'Their people are exhausted.' };
        if (days > 365 && Math.abs(sc) < 15) return { ok: true, why: 'A long stalemate.' };
        return { ok: false, why: `They think they can win (warscore ${-sc} in their favour).` };
      }
      const t = this.peaceTerms(war, me).terms.find((x) => x.type === type);
      return t && t.ok ? { ok: true, why: 'They cannot refuse: warscore ' + sc + '.' } : { ok: false, why: `Needs warscore ${t ? t.need : '?'}${type === 'annex' ? ' and full occupation' : ''}.` };
    },
    makePeace(war, winner, type) {
      const S = this.S, wSide = this.sideOf(war, winner);
      const loser = wSide === 'a' ? war.leadB : war.leadA;
      const W_ = this.c(winner), L = this.c(loser);
      const p = W().peace;
      let summary = '';
      if (type === 'separate') {
        this.leaveWar(war, winner);
        this.log(`${W_.name} made a separate peace and left the war.`, 'war', [winner]);
        this.checkWarEnd(war);
        return;
      }
      if (type === 'reparations') {
        const total = (L.lastBudget ? L.lastBudget.revenue * 365 : 0) * p.reparationsYears;
        L.reparations = { to: winner, perDay: total / 730, days: 730 };
        summary = `${L.name} pays ${U.money(total)} in reparations to ${W_.name}.`;
      }
      // peace removes occupation first, then land changes hands
      const occupied = (this.owned[loser] || []).filter((rid) => { const r = S.regions[rid]; return r.occ && this.sideOf(war, r.occ.by) === wSide && r.occ.pct >= 50; });
      this.endWar(war);
      if (type === 'cede') {
        let gdp = 0;
        const list = occupied.length ? occupied : (this.owned[loser] || []).filter((rid) => this.R[rid].adj.some((a) => S.regions[a] && S.regions[a].owner === winner)).slice(0, 1);
        let moved = 0;
        for (const rid of list) { if ((this.owned[loser] || []).length <= 1) break; gdp += S.regions[rid].gdp; this.transferRegion(rid, winner); moved++; }
        const pay = gdp * W().conquestPayoutGdp; W_.treasury += pay;
        summary = moved ? `${L.name} cedes ${moved} region${moved === 1 ? '' : 's'} to ${W_.name}. War spoils: ${U.money(pay)}.`
          : `${L.name} has no land it can give up without ceasing to exist; ${W_.name} settles for peace.`;
      }
      if (type === 'vassal') {
        L.overlord = winner;
        for (const k of Object.keys(S.pacts)) if (k.split('|').includes(loser)) delete S.pacts[k];
        summary = `${L.name} becomes a vassal of ${W_.name}.`;
      }
      if (type === 'annex') {
        const gdp = L.gdp, pay = gdp * W().conquestPayoutGdp + Math.max(0, L.treasury) * W().conquestPayoutTreasury;
        W_.treasury += pay;
        for (const v of this.vassalsOf(loser)) this.c(v).overlord = null;
        for (const rid of (this.owned[loser] || []).slice()) this.transferRegion(rid, winner);
        summary = `${W_.name} annexes ${L.name}. War spoils: ${U.money(pay)}.`;
      }
      if (type === 'white') summary = `White peace between ${W_.name} and ${L.name}.`;
      if (L.alive) S.cbs[loser + '>' + winner] = { type: 'revenge', until: S.day + W().casusBelliDays };
      this.log(summary || 'Peace.', [winner, loser].includes(S.player) || war.a.concat(war.b).includes(S.player) ? 'war' : 'world', [winner, loser]);
      this.hook('peace', war, winner, loser, type);
    },
    endWar(war) {
      const S = this.S;
      S.wars = S.wars.filter((w) => w !== war);
      for (const x of war.a) for (const y of war.b) S.flags['truce:' + U.key(x, y)] = S.day + 365 * 2;
      this.refreshOccupation();
      for (const id of war.a.concat(war.b)) this.autoShares(id);
      MapView.dirty = true;
    },
    checkWarEnd(war) {
      if (!this.S.wars.includes(war)) return;
      if (!war.a.length || !war.b.length || !this.c(war.leadA).alive || !this.c(war.leadB).alive) {
        // a leader died: the next member leads, or the war is over
        war.a = war.a.filter((id) => this.c(id).alive); war.b = war.b.filter((id) => this.c(id).alive);
        if (!war.a.length || !war.b.length) { this.endWar(war); return; }
        if (!war.a.includes(war.leadA)) war.leadA = war.a[0];
        if (!war.b.includes(war.leadB)) war.leadB = war.b[0];
      }
    },
    warLog(war, text, f, news) {
      war.log.push({ day: this.S.day, text, front: f ? f.id : null });
      if (war.log.length > 80) war.log.shift();
      // only real breakthroughs reach the chronicle; the war room keeps the full log
      if (f && (f.x === this.S.player || f.y === this.S.player) && f.last && f.last.winner && /broke through|pushed back/.test(text) && (this.S.day - (f.lastNews || -99)) > 20) {
        f.lastNews = this.S.day;
        this.log(news || text.split(':')[0] + '.', 'war', [f.x, f.y]);
      }
    },

    // ---------------------------------------------------------------- AI choices
    aiStrategy(f, id) {
      const enemy = f.x === id ? f.y : f.x, C = this.c(id), E = this.c(enemy);
      const mine = Math.pow(Math.max(1, (f.share[id] || 0.3) * C.troops), 0.78) * this.techMult(C, 'atk') * (C.quality || 1);
      const theirs = Math.pow(Math.max(1, (f.share[enemy] || 0.3) * E.troops), 0.78) * this.techMult(E, 'def') * (E.quality || 1);
      const ratio = mine / theirs;
      const onMySoil = (f.x === id && f.L < 0) || (f.y === id && f.L > 0);
      const rough = CONFIG.roughTerrain.includes(C.terrain);
      let pick;
      if (ratio > 1.6) pick = C.ai === 'agg' ? 'allout' : 'blitz';
      else if (ratio > 1.1) pick = C.ai === 'agg' ? 'blitz' : 'attrition';
      else if (ratio > 0.75) pick = onMySoil && rough ? 'guerrilla' : 'defensive';
      else pick = rough || onMySoil ? 'guerrilla' : 'defensive';
      if (f.type === 'overseas' && ratio < 1 && this.navalEdge(id, enemy) > 1.5) pick = 'blockade';
      // with reconnaissance the AI sees your strategy and counters it
      const recon = (C.fx || {}).recon || 0;
      if (recon > 0 && U.rng() < 0.5 + recon * 0.2) {
        const theirStrat = f.strat[enemy];
        const cands = ratio > 1.3 ? ['blitz', 'attrition', 'allout', 'defensive'] : ['defensive', 'guerrilla', 'attrition', 'blitz'];
        let best = pick, bv = 0;
        for (const s of cands) { const v = (CONFIG.matchups[s] || {})[theirStrat] || 1; if (v > bv) { bv = v; best = s; } }
        if (bv > 1) pick = best;
      }
      if (pick === 'blockade' && !C.coastal) pick = 'defensive';
      return pick;
    },
    aiWarThink(war) {
      for (const f of war.fronts) for (const id of [f.x, f.y]) if (id !== this.S.player) f.strat[id] = this.aiStrategy(f, id);
      for (const id of war.a.concat(war.b)) if (id !== this.S.player) this.autoShares(id);
      // peace between AI sides, or AI offers to the player
      const P = this.S.player, involved = war.a.concat(war.b).includes(P);
      const days = this.S.day - war.start;
      for (const lead of [war.leadA, war.leadB]) {
        if (lead === P) continue;
        const sc = this.scoreFor(war, lead), L = this.c(lead);
        const other = lead === war.leadA ? war.leadB : war.leadA;
        if (other === P) {
          if (sc <= -W().aiPeaceWarscore && !this.S.inbox.some((i) => i.kind === 'peace' && i.from === lead)) {
            const terms = this.peaceTerms(war, P).terms.filter((t) => t.ok && t.type !== 'separate');
            const best = terms[terms.length - 1];
            this.S.inbox.push({ id: 'I' + this.S.nextId++, from: lead, kind: 'peace', opts: { war: war.id, type: best.type, winner: P }, day: this.S.day, expires: this.S.day + 30, text: `offers peace: ${best.name.toLowerCase()} in your favour` });
            this.log(`${L.name} sues for peace and offers: ${best.name}.`, 'war', [lead]);
          } else if (sc >= 60 && days > 120 && !this.S.inbox.some((i) => i.kind === 'peace' && i.from === lead)) {
            const t = this.peaceTerms(war, lead).terms.filter((x) => x.ok && x.type !== 'white' && x.type !== 'separate').pop();
            if (t) {
              this.S.inbox.push({ id: 'I' + this.S.nextId++, from: lead, kind: 'peace', opts: { war: war.id, type: t.type, winner: lead }, day: this.S.day, expires: this.S.day + 30, text: `demands your surrender: ${t.name.toLowerCase()}` });
              this.log(`${L.name} demands: ${t.name}. Refusing means the war goes on.`, 'war', [lead]);
            }
          } else if (L.weariness > W().exhaustedWeariness && Math.abs(sc) < 25 && !this.S.inbox.some((i) => i.kind === 'peace' && i.from === lead)) {
            this.S.inbox.push({ id: 'I' + this.S.nextId++, from: lead, kind: 'peace', opts: { war: war.id, type: 'white', winner: lead }, day: this.S.day, expires: this.S.day + 30, text: 'offers a white peace' });
          }
          continue;
        }
        if (!involved || (lead !== P && other !== P)) {
          if (sc >= 50 && days > 90) {
            const terms = this.peaceTerms(war, lead).terms.filter((t) => t.ok && t.type !== 'separate' && t.type !== 'white');
            let pick = terms.find((t) => t.type === 'annex') && (L.ai === 'agg' || this.c(other).gdp < L.gdp * 0.15) ? 'annex' : null;
            if (!pick) pick = (terms.find((t) => t.type === 'vassal') && L.ai !== 'tra') ? 'vassal' : (terms.find((t) => t.type === 'cede') ? 'cede' : (terms.length ? terms[0].type : 'white'));
            this.makePeace(war, lead, pick);
            return;
          }
          if ((days > 720 && Math.abs(sc) < 20) || this.c(other).weariness > W().exhaustedWeariness + 15 || L.weariness > W().exhaustedWeariness + 15) {
            this.makePeace(war, lead, 'white');
            return;
          }
        }
      }
      // AI non-leaders that are exhausted leave
      for (const id of war.a.concat(war.b)) {
        if (id === P || id === war.leadA || id === war.leadB) continue;
        if (this.c(id).weariness > W().exhaustedWeariness + 10) { this.makePeace(war, id, 'separate'); return; }
      }
    },

    frontsForMap() {
      const out = [], P = this.S.player;
      const pt = (id, other, type) => { const l = this.regionOrder(id, other, type); const r = this.R[l[0]] || this.R[this.c(id).home] || this.R[(this.owned[id] || [])[0]]; return r ? r.label : [0, 0]; };
      for (const w of this.S.wars) for (const f of w.fronts) {
        if (!this.c(f.x).alive || !this.c(f.y).alive) continue;
        const home = (id) => { const r = this.R[this.c(id).home] || this.R[(this.owned[id] || [])[0]]; return r ? r.label : [0, 0]; };
        out.push(f.type === 'overseas' ? { a: home(f.x), b: home(f.y), progress: f.L, mine: f.x === P || f.y === P, overseas: true, f, x: f.x, y: f.y }
          : { a: pt(f.x, f.y, f.type), b: pt(f.y, f.x, f.type), progress: f.L, mine: f.x === P || f.y === P, overseas: false, f, x: f.x, y: f.y });
      }
      return out;
    },
  });

  G.register({
    load() { G._ord = {}; G._ordV = 0; G._occDirty = false; },
    init(S) {
      G._ord = {}; G._ordV = 0; G._occDirty = false;
      // the era's starting wars
      for (const [a, b, reason, occ] of G.E.wars || []) {
        if (!G.c(a) || !G.c(b)) continue;
        const r = G.declareWar(a, b, reason, { force: true, callAllies: false });
        if (r.ok && occ) { for (const f of r.war.fronts) if (f.x === a && f.y === b) f.L = occ; G.refreshOccupation(); G.updateScore(r.war); }
      }
      G.S.log = G.S.log.filter((l) => l.type !== 'war'); // start-of-game wars are context, not news
    },
    preDaily(S) {
      const w = W();
      for (const war of S.wars.slice()) {
        for (const f of war.fronts) {
          for (const id of [f.x, f.y]) {
            const C = G.c(id), enemy = f.x === id ? f.y : f.x, st = CONFIG.strategies[f.strat[id]];
            let regen = f.type === 'overseas' ? w.supplyRegenOverseas * (G.seaSupplyMult ? G.seaSupplyMult(id, enemy, f) : 1) : w.supplyRegenLand;
            const efx = G.c(enemy).fx || {}, fx = C.fx || {};
            regen *= 1 - Math.max(0, (efx.cyberAtk || 0) - (fx.cyberDef ? 0.05 : 0));
            const onMySoil = (f.x === id && f.L < 0) || (f.y === id && f.L > 0) || f.L === 0;
            let use = w.supplyUsePerDay * st.supply * (1 - (fx.supplyEff || 0)) * (C.terrain === 'desert' || G.c(enemy).terrain === 'desert' ? CONFIG.desertSupplyUse : 1);
            if (onMySoil) use *= 0.75;
            f.supply[id] = U.clamp(f.supply[id] + regen - use, 0, 100);
            const cap = 70 + G.gov(C).morale + (fx.morale || 0);
            if (f.morale[id] < cap) f.morale[id] = Math.min(cap, f.morale[id] + w.moraleRegen);
          }
          if ((S.day + f.id.length) % w.battleEveryDays === 0) G.battle(war, f);
        }
        if (G._occDirty) G.refreshOccupation();
        G.updateScore(war);
        // war weariness
        for (const id of war.a.concat(war.b)) {
          const C = G.c(id);
          const invaded = G.occupiedShare(C) > 0.02 ? 2 : 1;
          C.weariness = U.clamp(C.weariness + w.weariness.perDay * G.gov(C).weariness * invaded, 0, 100);
        }
        // capitulation: a fully occupied leader surrenders
        for (const side of ['a', 'b']) {
          const lead = side === 'a' ? war.leadA : war.leadB;
          if (war.occLead && war.occLead[side === 'a' ? 'b' : 'a'] >= 0.97 && G.c(lead).alive) {
            const winner = side === 'a' ? war.leadB : war.leadA;
            if (winner !== S.player && lead !== S.player) { G.makePeace(war, winner, 'annex'); break; }
            if (lead === S.player && winner !== S.player) { G.makePeace(war, winner, 'annex'); break; }
          }
        }
      }
    },
    daily(S) {
      for (const c of G.alive()) {
        if (!G.atWar(c.id) && c.weariness > 0) c.weariness = Math.max(0, c.weariness - W().weariness.decayPerDay * (c.weariness > 50 ? 1.5 : 1));
        if (c.reparations) { c.reparations.days--; if (c.reparations.days <= 0 || !G.c(c.reparations.to).alive) c.reparations = null; }
      }
      if (S.day % 30 === 15) for (const war of S.wars.slice()) G.aiWarThink(war);
      for (const war of S.wars.slice()) G.checkWarEnd(war);
    },
    budget(c, b) {
      let sup = 0;
      for (const f of G.frontsOf(c.id)) sup += G.frontTroops(f, c.id);
      if (sup > 0) b.exp.supply = sup * W().supplyCostPer1kPerDay * c.costFactor * G.S.eraScale;
      if (c.reparations) b.exp.reparations = c.reparations.perDay;
      let rin = 0; for (const o of G.alive()) if (o.reparations && o.reparations.to === c.id) rin += o.reparations.perDay;
      if (rin) b.rev.reparationsIn = rin;
      if (c.overlord) { const lb = c.lastBudget; if (lb) b.exp.tributeOut = lb.rev.tax * CONFIG.economy.tributeRate; }
      let trib = 0; for (const v of G.vassalsOf(c.id)) { const lb = G.c(v).lastBudget; if (lb) trib += lb.rev.tax * CONFIG.economy.tributeRate; }
      if (trib) b.rev.tribute = trib;
    },
    stability(c, parts) {
      // freshly conquered land is restless
      let un = 0, tot = 0;
      for (const rid of G.owned[c.id] || []) { const r = G.S.regions[rid]; tot += r.gdp; if (r.core !== c.id) un += r.gdp * (1 - r.integ); }
      if (tot && un / tot > 0.02) parts.unrest = -Math.round(un / tot * 25);
    },
    territory() { G._ordV = (G._ordV || 0) + 1; for (const w of G.S.wars) for (const id of w.a.concat(w.b)) if (G.c(id).alive) G.makeFronts(w, id); },
    countryDied(id) {
      for (const w of G.S.wars.slice()) { if (w.a.includes(id) || w.b.includes(id)) { w.fronts = w.fronts.filter((f) => f.x !== id && f.y !== id); G.checkWarEnd(w); } }
      for (const c of G.alive()) if (c.overlord === id) c.overlord = null;
    },
    evaluate(kind, from, to, add, opts) {
      if (kind !== 'callToArms') return;
      const war = opts.war, enemy = opts.side === 'a' ? war.leadB : war.leadA;
      const p = G.pact(from, to);
      add(p ? `Bound by ${G.PACT_NAME[p.type].toLowerCase()}` : 'No treaty', p ? (p.type === 'alliance' ? 45 : opts.defensive ? CONFIG.war.callAllyBaseAccept : 10) : -20);
      if (!opts.defensive && p && p.type === 'defensive') add('Pact is defensive only', -40);
      const ep = G.pact(to, enemy);
      if (ep) add(`Treaty with ${G.c(enemy).name}`, -35);
      add('Relations with the enemy', -G.rel(to, enemy) * 0.3);
      const ratio = G.strength(G.c(enemy)) / Math.max(1, G.strength(G.c(to)));
      if (ratio > 3) add('Enemy is far stronger', -15);
      if (G.atWar(to)) add('Already at war', -12);
      if (G.c(to).weariness > 40) add('War-weary', -15);
    },
  });
  // diplomacy threshold for calls
  CONFIG.diplomacy.threshold.callToArms = CONFIG.diplomacy.threshold.callToArms ?? 20;

  // answers to call-to-arms and peace offers from the inbox
  G.register({
    answerSpecial(item, yes) {
      const war = G.S.wars.find((w) => w.id === item.opts.war);
      const P = G.S.player;
      if (!war) return;
      if (item.kind === 'callToArms') {
        if (yes) G.joinWar(war, P, item.opts.side); else G.refuseCall(war, item.from, P);
      } else if (item.kind === 'peace') {
        if (yes) G.makePeace(war, item.opts.winner, item.opts.type);
        else G.log(`You rejected ${G.c(item.from).name}'s peace terms. The war goes on.`, 'war', [item.from]);
      }
    },
  });
})();

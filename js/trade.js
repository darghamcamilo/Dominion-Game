// Trade: deals over land (shared border or friendly transit) or sea (zone graph through chokepoints),
// tariffs, embargoes, resource access and blockade/raid hooks. Plus the Trade tab.
(function () {
  const LV = () => CONFIG.trade.tariffLevels;

  Object.assign(G, {
    embargoed(a, b) { return !!(this.S.embargoes[a + '>' + b] || this.S.embargoes[b + '>' + a]); },
    tradeOf(a, b) { return this.S.trades.find((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a)); },
    tradesOf(id) { return this.S.trades.filter((t) => t.a === id || t.b === id); },
    tradeLimit(c) {
      const tc = CONFIG.trade;
      return U.clamp(Math.floor(tc.baseDeals + tc.dealsPerLog2Gdp * Math.log2(1 + c.gdp / (this.S.eraScale * 50))), 2, tc.maxDeals);
    },
    canTrade(a, b) {
      const A = this.c(a), B = this.c(b);
      if (!A || !B || !A.alive || !B.alive || a === b) return { ok: false, why: 'Not possible.' };
      if (this.atWarWith && this.atWarWith(a, b)) return { ok: false, why: 'You are at war.' };
      if (this.embargoed(a, b)) return { ok: false, why: 'An embargo is in place.' };
      if (this.tradeOf(a, b)) return { ok: false, why: 'You already trade.' };
      if (this.tradesOf(a).length >= this.tradeLimit(A)) return { ok: false, why: `${A.name} has no free trade slots (${this.tradeLimit(A)}).` };
      if (this.tradesOf(b).length >= this.tradeLimit(B)) return { ok: false, why: `${B.name} has no free trade slots.` };
      const route = this.findRoute(a, b);
      if (!route) return { ok: false, why: 'No land or sea route connects you.' };
      return { ok: true, route };
    },

    // Best route between two countries. Land is cheapest; transit through friendly third countries is allowed.
    findRoute(a, b) {
      const tc = CONFIG.trade;
      let land = null;
      if (this.neighbors(a).has(b)) land = { type: 'land', via: [], mult: tc.landMult };
      else {
        // BFS across land borders through countries at peace with both ends and not embargoing them
        const ok = (x) => !(this.atWarWith && (this.atWarWith(x, a) || this.atWarWith(x, b))) && !this.embargoed(x, a) && !this.embargoed(x, b);
        const prev = { [a]: null }; let frontier = [a], found = false;
        for (let hop = 0; hop < tc.maxTransitHops && !found; hop++) {
          const next = [];
          for (const x of frontier) for (const n of this.neighbors(x)) {
            if (n in prev) continue;
            if (n === b) { prev[n] = x; found = true; break; }
            if (!ok(n)) continue;
            prev[n] = x; next.push(n);
          }
          frontier = next;
        }
        if (found) {
          const via = []; let x = prev[b];
          while (x && x !== a) { via.unshift(x); x = prev[x]; }
          land = { type: 'land', via, mult: tc.landMult * Math.pow(tc.transitMult, via.length) };
        }
      }
      const sea = this.seaRoute(a, b);
      if (sea) sea.mult = tc.seaMult * (1 - Math.min(tc.maxDistancePenalty, sea.days * tc.distancePenaltyPerDay));
      if (land && (!sea || land.mult >= sea.mult)) return land;
      return sea || land;
    },
    seaGraph() {
      if (this._seaGraph && this._seaGraph.era === this.S.era) return this._seaGraph;
      const g = { era: this.S.era, adj: {} };
      for (const z of SEA_ZONES.zones) g.adj[z.id] = [];
      for (const [x, y, days, cp] of SEA_ZONES.links) {
        const ch = cp && SEA_ZONES.chokepoints[cp];
        if (ch && ch.opened && this.E.year < ch.opened) continue;
        g.adj[x].push({ to: y, days, cp }); g.adj[y].push({ to: x, days, cp });
      }
      return (this._seaGraph = g);
    },
    // Dijkstra over sea zones. `who` are the parties whose ships must pass (closed straits block them).
    zonePath(fromZones, toZones, who) {
      const g = this.seaGraph(), dist = {}, prev = {}, Q = new Set();
      for (const z in g.adj) { dist[z] = Infinity; Q.add(z); }
      for (const z of fromZones) dist[z] = 0;
      const target = new Set(toZones);
      while (Q.size) {
        let u = null; for (const z of Q) if (u === null || dist[z] < dist[u]) u = z;
        if (dist[u] === Infinity) break;
        Q.delete(u);
        if (target.has(u)) {
          const zones = [u], chokes = []; let x = u;
          while (prev[x]) { if (prev[x].cp) chokes.unshift(prev[x].cp); x = prev[x].from; zones.unshift(x); }
          return { zones, days: dist[u] + 2, chokes };
        }
        for (const e of g.adj[u]) {
          if (e.cp && this.chokeClosedFor && who.some((w) => this.chokeClosedFor(e.cp, w))) continue;
          const nd = dist[u] + e.days;
          if (nd < dist[e.to]) { dist[e.to] = nd; prev[e.to] = { from: u, cp: e.cp }; }
        }
      }
      return null;
    },
    seaRoute(a, b) {
      const za = [...this.zonesOf(a)], zb = [...this.zonesOf(b)];
      if (!za.length || !zb.length) return null;
      const p = this.zonePath(za, zb, [a, b]);
      return p ? { type: 'sea', zones: p.zones, days: p.days, chokes: p.chokes } : null;
    },

    // Per-side yearly value of a deal, after route, tariffs, complementarity, blockades and raids.
    dealValue(t) {
      const tc = CONFIG.trade, A = this.c(t.a), B = this.c(t.b);
      const base = tc.valueRate * (CONFIG.eraTrade[this.S.era] || 1) * Math.sqrt(A.gdp * B.gdp) * t.route.mult;
      const tA = LV()[t.tariff[t.a] || 0], tB = LV()[t.tariff[t.b] || 0];
      const volume = Math.max(0.1, 1 - tc.tariffVolumeLoss * (tA + tB));
      const status = this.routeStatus ? this.routeStatus(t) : 1;
      t.blocked = status < 0.999;
      const side = (me, other, tMine) => {
        let comp = 0;
        for (const r of ['oil', 'food', 'metals']) comp += Math.max(0, other.res[r] - me.res[r]);
        let v = base * volume * status * (1 + comp * tc.complementarityPerPoint) * (1 + ((me.fx || {}).tradeIncome || 0));
        v += base * status * tMine * tc.tariffCustomsShare;
        return Math.min(v, me.gdp * CONFIG.economy.discretionaryRate * tc.capOfOwnTax * (1 + tMine));
      };
      t.value = { [t.a]: side(A, B, tA), [t.b]: side(B, A, tB) };
      return t.value;
    },
    createTrade(a, b, route) {
      route = route || this.findRoute(a, b);
      if (!route) return null;
      const t = { id: 'T' + this.S.nextId++, a, b, route, tariff: { [a]: 0, [b]: 0 }, since: this.S.day, value: {} };
      this.S.trades.push(t);
      this.dealValue(t);
      this.addRel(a, b, 4);
      this.recomputeAccess([a, b]);
      if (!this._seeding && (a === this.S.player || b === this.S.player)) this.log(`Trade deal signed: ${this.c(a).name} and ${this.c(b).name} (${route.type === 'land' ? 'overland' : 'by sea'}).`, 'trade', [a, b]);
      MapView.dirty = true;
      return t;
    },
    cancelTrade(by, other, opts = {}) {
      const t = this.tradeOf(by, other); if (!t) return;
      this.S.trades = this.S.trades.filter((x) => x !== t);
      if (!opts.silent) {
        const pen = CONFIG.diplomacy.breakTrade;
        this.c(by).reputation = U.clamp(this.c(by).reputation - pen.rep, 0, 100);
        this.addRel(by, other, -pen.rel);
        this.log(`${this.c(by).name} cancelled its trade deal with ${this.c(other).name}.`, by === this.S.player || other === this.S.player ? 'trade' : 'world', [by, other]);
      }
      this.recomputeAccess([by, other]);
      MapView.dirty = true;
    },
    setTariff(by, other, level) {
      const t = this.tradeOf(by, other); if (!t) return;
      const old = t.tariff[by] || 0;
      t.tariff[by] = U.clamp(+level, 0, LV().length - 1);
      if (t.tariff[by] > old) this.addRel(by, other, -(LV()[t.tariff[by]] - LV()[old]) * CONFIG.trade.tariffRelationPenalty * 0.5);
      this.dealValue(t);
    },
    setEmbargo(by, target, on) {
      const k = by + '>' + target;
      if (on) {
        if (this.S.embargoes[k]) return;
        this.S.embargoes[k] = { since: this.S.day };
        if (this.tradeOf(by, target)) this.cancelTrade(by, target, { silent: true });
        this.addRel(by, target, -CONFIG.diplomacy.embargoRelation);
        for (const f of this.pactPartners(target, ['alliance'])) this.addRel(by, f, -8);
        this.log(`${this.c(by).name} placed an embargo on ${this.c(target).name}.`, by === this.S.player || target === this.S.player ? 'trade' : 'world', [by, target]);
      } else {
        if (!this.S.embargoes[k]) return;
        delete this.S.embargoes[k];
        this.addRel(by, target, 8);
        this.log(`${this.c(by).name} lifted its embargo on ${this.c(target).name}.`, 'trade', [by, target]);
      }
      for (const t of this.S.trades) if (t.route.type === 'land' && t.route.via.some((x) => x === by || x === target)) t.reroute = true;
      MapView.dirty = true;
    },
    // Resource access = own production + a share of trade partners' surplus (cut by blockades/raids).
    recomputeAccess(ids) {
      const tc = CONFIG.trade;
      const list = ids ? ids.map((i) => this.c(i)).filter(Boolean) : this.alive();
      for (const c of list) {
        const acc = { oil: c.res.oil, food: c.res.food, metals: c.res.metals };
        for (const t of this.tradesOf(c.id)) {
          const o = this.c(t.a === c.id ? t.b : t.a); if (!o) continue;
          const st = this.routeStatus ? this.routeStatus(t) : 1;
          for (const r in acc) acc[r] += Math.max(0, o.res[r] - 5) * tc.resourceAccessShare * st * 0.5;
        }
        for (const r in acc) acc[r] = Math.min(10, acc[r]);
        c.access = acc;
      }
    },
    tradeIncome(c) { return U.sum(this.tradesOf(c.id), (t) => (t.value && t.value[c.id]) || 0); },

    // Signed starting trade network: neighbours and big economies, filled to about half of each country's slots.
    seedTrades() {
      const tc = CONFIG.trade;
      this._seeding = true;
      const cs = this.alive().slice().sort((a, b) => b.gdp - a.gdp);
      const top = cs.slice(0, 30).map((c) => c.id);
      for (const c of cs) {
        const want = Math.ceil(this.tradeLimit(c) * tc.startFill);
        if (this.tradesOf(c.id).length >= want) continue;
        const cands = [...new Set([...this.neighbors(c.id), ...top])].filter((o) => o !== c.id && this.rel(c.id, o) > -10)
          .map((o) => [o, Math.sqrt(this.c(o).gdp) * (this.neighbors(c.id).has(o) ? 1.6 : 1)]).sort((x, y) => y[1] - x[1]);
        for (const [o] of cands) {
          if (this.tradesOf(c.id).length >= want) break;
          const oc = this.c(o);
          if (this.tradesOf(o).length >= Math.ceil(this.tradeLimit(oc) * 0.8)) continue;
          const chk = this.canTrade(c.id, o);
          if (chk.ok) this.createTrade(c.id, o, chk.route);
        }
      }
      this._seeding = false;
      this.recomputeAccess();
    },

    tradeRoutesForMap() {
      const P = this.S.player, out = [];
      const home = (id) => { const c = this.c(id); const r = this.R[c.home] || this.R[this.owned[id][0]]; return r.label; };
      const portNear = (id, zone) => { for (const rid of this.owned[id] || []) if (this.R[rid].zones.includes(zone)) return this.R[rid].label; return home(id); };
      const anchors = Object.fromEntries(SEA_ZONES.zones.map((z) => [z.id, z.anchor]));
      const linkCp = (x, y) => { for (const [a, b, , cp] of SEA_ZONES.links) if ((a === x && b === y) || (a === y && b === x)) return cp; return null; };
      const mine = this.S.trades.filter((t) => t.a === P || t.b === P);
      const others = this.S.trades.filter((t) => !(t.a === P || t.b === P)).sort((x, y) => (y.value[y.a] || 0) - (x.value[x.a] || 0)).slice(0, 40);
      for (const t of mine.concat(others)) {
        if (!this.c(t.a).alive || !this.c(t.b).alive) continue;
        let pts;
        if (t.route.type === 'land') pts = [home(t.a), ...t.route.via.map(home), home(t.b)];
        else {
          const z = t.route.zones;
          pts = [portNear(t.a, z[0])];
          z.forEach((zid, i) => { if (i > 0) { const cp = linkCp(z[i - 1], zid); if (cp) pts.push(SEA_ZONES.chokepoints[cp].pos); } pts.push(anchors[zid]); });
          pts.push(portNear(t.b, z[z.length - 1]));
        }
        out.push({ points: pts, mine: t.a === P || t.b === P, blocked: t.blocked, sea: t.route.type === 'sea' });
      }
      return out;
    },
  });

  G.register({
    init() { G.seedTrades(); },
    budget(c, b) { const v = G.tradeIncome(c); if (v) b.rev.trade = v / 365; },
    monthly(S) {
      const tc = CONFIG.trade;
      for (const t of S.trades.slice()) {
        if (!G.c(t.a).alive || !G.c(t.b).alive || (G.atWarWith && G.atWarWith(t.a, t.b))) { S.trades.splice(S.trades.indexOf(t), 1); continue; }
        // re-check the route each month: borders, wars and closed straits change
        const r = G.findRoute(t.a, t.b);
        if (!r) {
          S.trades.splice(S.trades.indexOf(t), 1);
          G.log(`The trade route between ${G.c(t.a).name} and ${G.c(t.b).name} was cut.`, t.a === S.player || t.b === S.player ? 'bad' : 'world', [t.a, t.b]);
          continue;
        }
        t.route = r; t.reroute = false;
        G.dealValue(t);
        for (const side of [t.a, t.b]) {
          const lv = LV()[t.tariff[side] || 0];
          if (lv > 0) G.addRel(side, side === t.a ? t.b : t.a, -lv * tc.tariffMonthlyRelation);
        }
      }
      G.recomputeAccess();
    },
    evaluate(kind, from, to, add) {
      if (kind !== 'trade') return;
      const A = G.c(from), B = G.c(to);
      const gain = Math.sqrt(A.gdp / Math.max(0.001, B.gdp));
      add('Market access', U.clamp(6 + Math.log2(gain) * 4, 0, 18));
      let tariffs = 0;
      for (const t of G.tradesOf(from)) tariffs = Math.max(tariffs, LV()[t.tariff[from] || 0]);
      add('Your tariffs', -tariffs * CONFIG.trade.tariffRelationPenalty);
      let need = 0;
      for (const r of ['oil', 'food', 'metals']) if (B.res[r] < 4 && A.res[r] >= 6) need += 4;
      add('They need your goods', need);
      if (Object.keys(G.S.embargoes).some((k) => k.startsWith(from + '>') && G.pact(to, k.split('>')[1]))) add('You embargo their friends', -10);
    },
    acceptDeal(kind, from, to) { if (kind === 'trade') { const chk = G.canTrade(from, to); if (chk.ok) G.createTrade(from, to, chk.route); } },
    countryDied(id) { for (const k of Object.keys(G.S.embargoes)) if (k.split('>').includes(id)) delete G.S.embargoes[k]; },
    territory() { for (const t of G.S.trades) t.reroute = true; },
  });

  // ================================================================== UI
  const routeTag = (t) => t.route.type === 'land'
    ? `<span class="tag">${Icons.svg('map', 12)} Land${t.route.via.length ? ' via ' + t.route.via.map((v) => U.esc(G.c(v).name)).join(', ') : ''}</span>`
    : `<span class="tag blue">${Icons.svg('anchor', 12)} Sea · ${t.route.days}d${t.route.chokes.length ? ' · ' + t.route.chokes.map((c) => U.esc(SEA_ZONES.chokepoints[c].name.replace(/^(Strait of |Canal)/, ''))).join(', ') : ''}</span>`;
  const tariffSeg = (t, me) => `<div class="seg">${LV().map((v, i) => `<button class="${(t.tariff[me] || 0) === i ? 'on' : ''}" data-act="tariff" data-arg="${t.a === me ? t.b : t.a}:${i}">${i ? Math.round(v * 100) + '%' : 'Free'}</button>`).join('')}</div>`;

  UI.on('askTrade', (to) => {
    const chk = G.canTrade(G.S.player, to);
    const ev = chk.ok ? G.evaluate(G.S.player, to, 'trade') : { kind: 'trade', to, parts: [], score: 0, need: 0, blocked: chk.why, ok: false };
    if (chk.ok) {
      const tmp = { a: G.S.player, b: to, route: chk.route, tariff: {}, value: {} };
      const v = G.dealValue(tmp);
      ev.extra = UI.section('The deal', UI.kv([['Route', routeTag(tmp)], ['You earn', U.money(v[G.S.player]) + '/yr'], ['They earn', U.money(v[to]) + '/yr']]), 'scale');
    }
    UI.evalModal(ev, 'sendTrade', to);
  });
  UI.on('sendTrade', (to) => {
    UI.closeModal();
    const ev = G.propose(G.S.player, to, 'trade');
    UI.toast(ev.ok ? `Trade deal with ${G.c(to).name} signed.` : `${G.c(to).name} refused.`, ev.ok ? 'good' : 'bad');
  });
  UI.on('cancelTrade', (to) => { G.cancelTrade(G.S.player, to); });
  UI.on('tariff', (arg) => { const [to, lv] = arg.split(':'); G.setTariff(G.S.player, to, +lv); });
  UI.on('embargo', (to) => {
    UI.modal(`<h2>Embargo ${U.esc(G.c(to).name)}?</h2><p class="sub">Ends any trade between you, costs ${CONFIG.diplomacy.embargoRelation} relations and angers their allies. Your straits will also close to their ships once you control them.</p>
      <div class="btnrow">${UI.btn('Impose embargo', 'confirmEmbargo', to, { cls: 'danger' })}${UI.btn('Cancel', 'closeModal', null, { cls: 'ghost' })}</div>`, { pause: true });
  });
  UI.on('confirmEmbargo', (to) => { G.setEmbargo(G.S.player, to, true); UI.closeModal(); });
  UI.on('liftEmbargo', (to) => G.setEmbargo(G.S.player, to, false));

  UI.extras.push((c) => {
    const P = G.S.player; if (c.id === P) return '';
    const t = G.tradeOf(P, c.id);
    let body;
    if (t) body = UI.kv([['Route', routeTag(t)], ['You earn', U.money(t.value[P] || 0) + '/yr'], ['They earn', U.money(t.value[c.id] || 0) + '/yr'], ['Your tariff', tariffSeg(t, P)]]) +
      (t.blocked ? '<p class="hint neg">Route under blockade or raids.</p>' : '') + `<div class="btnrow">${UI.btn('Cancel deal', 'cancelTrade', c.id, { cls: 'sm ghost', icon: 'close' })}</div>`;
    else if (G.S.embargoes[P + '>' + c.id]) body = `<p class="hint">You have an embargo on them.</p><div class="btnrow">${UI.btn('Lift embargo', 'liftEmbargo', c.id, { cls: 'sm' })}</div>`;
    else {
      const chk = G.canTrade(P, c.id);
      body = `<p class="hint">${chk.ok ? 'No trade deal yet.' : U.esc(chk.why)}${G.S.embargoes[c.id + '>' + P] ? ' They embargo you.' : ''}</p>`;
      body += `<div class="btnrow">${UI.btn('Propose trade', 'askTrade', c.id, { cls: 'sm', icon: 'scale', disabled: !chk.ok })}${UI.btn('Embargo', 'embargo', c.id, { cls: 'sm ghost', icon: 'shield' })}</div>`;
    }
    if (t) body += `<div class="btnrow">${UI.btn('Embargo', 'embargo', c.id, { cls: 'sm ghost', icon: 'shield' })}</div>`;
    return UI.section('Trade', body, 'scale');
  });

  function suggestions(P) {
    const sug = [];
    for (const c of G.alive()) {
      if (c.id === P.id) continue;
      const chk = G.canTrade(P.id, c.id); if (!chk.ok) continue;
      const tmp = { a: P.id, b: c.id, route: chk.route, tariff: {}, value: {} };
      sug.push([c.id, G.dealValue(tmp)[P.id], chk.route]);
    }
    return sug.sort((a, b) => b[1] - a[1]);
  }

  UI.tab({
    id: 'trade', order: 5, icon: 'scale', label: 'Trade', short: 'Trade',
    render() {
      const P = G.P, deals = G.tradesOf(P.id).sort((a, b) => (b.value[P.id] || 0) - (a.value[P.id] || 0));
      const inc = G.tradeIncome(P);
      let html = UI.section('Overview', UI.kv([['Trade income', U.money(inc) + '/yr'], ['Deals', `${deals.length} / ${G.tradeLimit(P)}`]]) +
        '<p class="hint">Slots grow with your economy. Land routes are cheapest; sea routes lose value with distance and can be blockaded or raided.</p>', 'scale');
      html += UI.section('Your deals', deals.length ? deals.map((t) => {
        const o = t.a === P.id ? t.b : t.a;
        return `<div class="deal"><div class="row">${UI.countryLink(o)}<b class="${t.blocked ? 'neg' : 'pos'}">+${U.money(t.value[P.id] || 0)}/yr</b></div>
          <div class="row">${routeTag(t)}${tariffSeg(t, P.id)}${UI.btn('', 'cancelTrade', o, { cls: 'sm ghost', icon: 'close', tip: 'Cancel deal' })}</div></div>`;
      }).join('') : '<p class="hint">No trade deals.</p>', 'handshake');
      html += UI.section('Resource access', UI.resBars(P) + '<p class="hint">Partners with a surplus (above 5) cover your shortfalls.</p>', 'bolt');
      // suggestions
      if (deals.length < G.tradeLimit(P)) {
        const ck = G.S.day + ':' + deals.length + ':' + Object.keys(G.S.embargoes).length;
        if (!UI._sugCache || UI._sugCache.k !== ck) UI._sugCache = { k: ck, list: suggestions(P) };
        const sug = UI._sugCache.list;
        html += UI.section('Best new partners', sug.slice(0, 8).map(([id, v, r]) => `<div class="row">${UI.countryLink(id)}<span class="tag ${r.type === 'sea' ? 'blue' : ''}">${r.type}</span><b>+${U.money(v)}/yr</b>${UI.btn('Offer', 'askTrade', id, { cls: 'sm' })}</div>`).join('') || '<p class="hint">Nobody can trade with you right now.</p>', 'chart');
      }
      const emb = Object.keys(G.S.embargoes).filter((k) => k.startsWith(P.id + '>')).map((k) => k.split('>')[1]);
      const onMe = Object.keys(G.S.embargoes).filter((k) => k.endsWith('>' + P.id)).map((k) => k.split('>')[0]);
      if (emb.length || onMe.length) html += UI.section('Embargoes', emb.map((id) => `<div class="row">${UI.countryLink(id)}<span class="tag bad">You embargo</span>${UI.btn('Lift', 'liftEmbargo', id, { cls: 'sm' })}</div>`).join('') +
        onMe.map((id) => `<div class="row">${UI.countryLink(id)}<span class="tag bad">Embargoes you</span></div>`).join(''), 'shield');
      return html;
    },
  });
})();

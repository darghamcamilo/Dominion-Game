// Building and money.
//  - Build in any region you own: grow the city, factories (workshops before 1760), a port, a railway
//    (roads before 1830) and an air base (from 1914). Each costs gold, takes time, raises the region's
//    wealth and shows up on the map.
//  - Easier money: higher taxes, a clear "where your money comes from" card with the best trade deals
//    you could sign, and a soft cap: gold piled above three years of revenue slowly leaks away.
//  - The Projects tab, where this and later systems (spies, space race, wonders...) live.
(function () {
  const P = () => G.S.player;
  const year = () => G.E.year + (G.S ? G.S.day / 365.25 : 0);
  // daily revenue, never zero: a missing or empty budget must not make things free
  const rev = (c) => Math.max((c.lastBudget && c.lastBudget.revenue) || G.budget(c).revenue || 0, (c.gdp || 0) * 0.02 / 365, 1e-6);

  CONFIG.economy.discretionaryRate = 0.05; // was 0.04: a quarter more tax money for everyone
  CONFIG.economy.idleYears = 3;            // gold above this many years of revenue leaks away
  CONFIG.economy.idleLeakPerDay = 0.0012;

  // ------------------------------------------------------------------ the Projects tab
  UI.projects = UI.projects || [];
  UI.addProject = (p) => { UI.projects.push(p); UI.projects.sort((a, b) => a.order - b.order); };
  UI.tab({
    id: 'projects', order: 7.5, icon: 'star', label: 'Projects', short: 'Projects',
    render() { return UI.projects.filter((p) => !p.hidden || !p.hidden()).map((p) => p.render()).join('') || '<p class="hint">Nothing here yet.</p>'; },
  });

  // ------------------------------------------------------------------ what you can build
  const B = {
    city: { max: 3, days: 240, k: 0.45, icon: 'users', gdp: 0.08, pop: 0.1,
      name: () => (year() < 1500 ? 'Grow the town' : 'Grow the city'),
      what: 'More homes, markets and workshops. Region wealth +8% and population +10% per level, so more taxes and more recruits.' },
    factory: { max: 3, days: 180, k: 0.3, icon: 'gear', gdp: 0.15,
      name: () => (year() < 1760 ? 'Workshops and mills' : year() < 1950 ? 'Factory' : 'Industrial park'),
      what: 'Region wealth +15% per factory. The fastest way to grow your income: it pays for itself in a few years.' },
    port: { max: 1, days: 200, k: 0.3, icon: 'anchor', gdp: 0.05, coastal: true,
      name: () => (year() < 1800 ? 'Harbour' : year() < 1960 ? 'Port' : 'Container port'),
      what: 'Region wealth +5%, and your trade deals earn 10% more (up to +30% with three ports).' },
    rail: { max: 1, days: 160, k: 0.28, icon: 'map', gdp: 0.06,
      name: () => (year() < 1830 ? 'Paved roads' : year() < 1964 ? 'Railway' : 'High-speed rail'),
      what: 'Region wealth +6%, and your armies fighting on your own soil get supplies faster.' },
    air: { max: 1, days: 200, k: 0.35, icon: 'plane', gdp: 0.02, since: 1914,
      name: () => (year() < 1950 ? 'Airfield' : 'Air base'),
      what: 'Your air force fights 5% harder on every front (up to +15% with three air bases).' },
  };
  const ORDER = ['city', 'factory', 'port', 'rail', 'air'];
  const builds = () => (G.S.builds = G.S.builds || {});
  const at = (rid) => (builds()[rid] = builds()[rid] || { q: [] });
  const count = (cid, k) => U.sum(G.owned[cid] || [], (rid) => (builds()[rid] && builds()[rid][k]) || 0);

  Object.assign(G, {
    BUILD: B, BUILD_ORDER: ORDER,
    buildName(k) { return B[k].name(); },
    built(rid, k) { const b = builds()[rid]; return (b && b[k]) || 0; },
    queued(rid, k) { const b = builds()[rid]; return b ? b.q.filter((x) => x.k === k).length : 0; },
    buildCost(cid, rid, k) {
      const C = this.c(cid), r = this.S.regions[rid];
      const share = C.gdp > 0 ? r.gdp / C.gdp : 1;
      const lvl = this.built(rid, k) + this.queued(rid, k);
      return Math.max(rev(C) * 365 * share * B[k].k, rev(C) * 365 * 0.03) * (1 + 0.5 * lvl);
    },
    canBuild(cid, rid, k) {
      const r = this.S.regions[rid], d = B[k];
      if (!r || r.owner !== cid) return { ok: false, why: 'You can only build on your own land.' };
      if (d.since && year() < d.since) return { ok: false, why: `Not before ${d.since}.` };
      if (d.coastal && !this.R[rid].zones.length) return { ok: false, why: 'Needs a coastline.' };
      if (this.built(rid, k) + this.queued(rid, k) >= d.max) return { ok: false, why: d.max === 1 ? 'Already built here.' : `At most ${d.max} here.` };
      if (r.occ && r.occ.pct > 20) return { ok: false, why: 'The enemy holds this land.' };
      const cost = this.buildCost(cid, rid, k);
      if (this.c(cid).treasury < cost) return { ok: false, why: 'Not enough money (' + U.money(cost) + ').' };
      return { ok: true, cost };
    },
    startBuild(cid, rid, k) {
      const chk = this.canBuild(cid, rid, k); if (!chk.ok) return chk;
      this.c(cid).treasury -= chk.cost;
      at(rid).q.push({ k, done: this.S.day + B[k].days, start: this.S.day });
      return { ok: true, cost: chk.cost, days: B[k].days };
    },
    finishBuild(rid, k) {
      const r = this.S.regions[rid], b = at(rid), d = B[k];
      b[k] = (b[k] || 0) + 1;
      r.gdp *= 1 + d.gdp;
      if (d.pop) r.pop *= 1 + d.pop;
      if (r.owner) this.refreshStats(this.c(r.owner));
      if (typeof World !== 'undefined' && World.cities.length) { World.buildCities(); World.railSig = ''; }
      MapView.dirty = true;
      if (r.owner === P()) {
        this.log(`Finished: ${this.buildName(k).toLowerCase()} in ${this.R[rid].name}.`, 'info', [r.owner]);
        UI.toast(`${this.buildName(k)} finished in ${this.R[rid].name}.`, 'good');
      }
    },
    ports(cid) { return count(cid, 'port'); },
    airbases(cid) { return count(cid, 'air'); },
    hasRail(cid) { return count(cid, 'rail') > 0; },
    // best trade deals the player could sign today
    bestDeals(me, n = 5) {
      const S = this.S;
      if (this._deals && this._deals.day > S.day - 15 && this._deals.me === me && this._deals.n === S.trades.length) return this._deals.list;
      const cands = new Set(this.neighbors(me));
      for (const c of this.alive().slice().sort((a, b) => b.gdp - a.gdp).slice(0, 30)) cands.add(c.id);
      const out = [];
      for (const id of cands) {
        if (id === me) continue;
        const chk = this.canTrade(me, id); if (!chk.ok) continue;
        const tmp = { a: me, b: id, route: chk.route, tariff: {}, value: {} };
        const v = this.dealValue(tmp)[me];
        const ev = this.evaluate(me, id, 'trade');
        out.push({ id, v, ok: ev.ok });
      }
      out.sort((a, b) => (b.ok - a.ok) || b.v - a.v);
      const list = out.slice(0, n);
      this._deals = { day: S.day, me, n: S.trades.length, list };
      return list;
    },
  });

  // ------------------------------------------------------------------ effects
  const baseArms = G.armsMult;
  G.armsMult = function (f, id, role) {
    let m = baseArms.call(this, f, id, role);
    const n = Math.min(3, this.airbases(id));
    if (n && this.armsOf(f, id).includes('air') && this.armsAvailable(id, this.frontEnemy(f, id)).includes('air')) m *= 1 + 0.05 * n;
    return m;
  };

  G.register({
    daily(S) {
      for (const rid in builds()) {
        const b = builds()[rid]; if (!b.q.length) continue;
        const done = b.q.filter((x) => x.done <= S.day);
        if (!done.length) continue;
        b.q = b.q.filter((x) => x.done > S.day);
        const r = S.regions[rid];
        for (const x of done) if (r && r.owner) G.finishBuild(rid, x.k);
      }
    },
    preDaily(S) {
      for (const war of S.wars) for (const f of war.fronts) for (const id of [f.x, f.y]) {
        const onMine = (f.x === id && f.L < 0) || (f.y === id && f.L > 0) || f.L === 0;
        if (onMine && G.hasRail(id)) f.supply[id] = Math.min(100, f.supply[id] + 0.6);
      }
    },
    budget(c, b) {
      const n = Math.min(3, G.ports(c.id));
      if (n && b.rev.trade) b.rev.trade *= 1 + 0.1 * n;
      const yearly = U.sum(Object.values(b.rev)) * 365, cap = yearly * CONFIG.economy.idleYears;
      if (cap > 0 && c.treasury > cap) b.exp.idle = (c.treasury - cap) * CONFIG.economy.idleLeakPerDay;
    },
    territory(rid, from, to) {
      // buildings stay with the land; anything still under construction is lost
      const b = builds()[rid]; if (b && from !== to) b.q = [];
    },
  });

  // ------------------------------------------------------------------ the map
  function hostOf(rid) { const l = World.byRegion && World.byRegion[rid]; return l && l.length ? l.slice().sort((a, b) => b.size - a.size)[0] : null; }

  const baseCities = World.buildCities;
  World.buildCities = function () {
    baseCities.call(this);
    const all = builds();
    for (const rid in all) {
      const b = all[rid], host = hostOf(rid); if (!host) continue;
      if (b.city) host.boost = 1 + 0.15 * b.city;
      for (let k = 0; k < (b.factory || 0); k++) {
        const [lon, lat] = this.unproj(host);
        let spot = null;
        for (let t = 0; t < 12 && !spot; t++) {
          const ang = host.seed * 6.283 + k * 2.1 + 3.7 + t * 0.52, dist = host.size * (1.0 + 0.2 * k + 0.05 * t) * (host.boost || 1) * this.cityK;
          const fl = lon + Math.cos(ang) * dist / Math.cos(lat * Math.PI / 180), fa = lat + Math.sin(ang) * dist;
          if (this.isLand(fl, fa)) spot = [fl, fa];
        }
        if (!spot) continue;
        const [wx, wy] = U.proj(spot[0], spot[1]);
        const item = { wx, wy, rid, seed: U.hash(rid + 'b' + k), ang: ((host.seed * 7 + k) % 1) * 0.6 - 0.3, host, built: true };
        if (this.tier === 'steam' || this.tier === 'modern') this.factories.push(item); else this.mills.push(item);
      }
    }
  };
  const baseRails = World.buildRails;
  World.buildRails = function () {
    const sig = Object.keys(builds()).filter((r) => builds()[r].rail).join(',');
    if (sig !== this._bSig) { this._bSig = sig; this.railSig = ''; }
    const before = this.railSig;
    baseRails.call(this);
    if (this.railSig === before) return;
    for (const rid in builds()) {
      if (!builds()[rid].rail) continue;
      const host = hostOf(rid); if (!host) continue;
      const a = this.unprojCity(host);
      const near = this.cities.filter((c) => c !== host && c.cls <= 3).map((c) => ({ c, d: this.deg(a, this.unprojCity(c)) })).filter((x) => x.d < 9 && x.d > 0.3).sort((x, y) => x.d - y.d).slice(0, 3);
      for (const { c } of near) {
        const b = this.unprojCity(c);
        if (!this.overLand(a, b)) continue;
        this.rails.push({ owner: G.S.regions[rid].owner, track: this.track(this.wiggle(a, b, host.seed + c.seed)), a: host, b: c, built: true });
      }
    }
  };
  const baseStatic = World.drawStatic;
  World.drawStatic = function (ctx, mv) {
    baseStatic.call(this, ctx, mv);
    if (!G.S || !G.S.builds) return;
    const s = mv.view.scale / mv.fit, pxDeg = mv.view.scale * 0.0152;
    const R = 0.2 * pxDeg * (1 + 1.2 / Math.sqrt(s)) * this.iconK;
    if (R < 2.2) return;
    for (const rid in builds()) {
      const b = builds()[rid], host = hostOf(rid); if (!host || (!b.port && !b.air)) continue;
      const [lon, lat] = this.unprojCity(host);
      if (b.port) {
        const [cx, cy] = this.nearestWater(lon, lat), wl = cx / 2 - 180 + 0.25, wa = 90 - cy / 2 - 0.25;
        const [x, y] = mv.toScreen(...U.proj(wl, wa));
        if (x > -30 && y > -30 && x < mv.w + 30 && y < mv.h + 30) drawPort(ctx, x, y, R, host.seed);
      }
      if (b.air) {
        const ang = host.seed * 9.1, d = host.size * 1.35 * (host.boost || 1) * this.cityK;
        const [x, y] = mv.toScreen(...U.proj(lon + Math.cos(ang) * d / Math.cos(lat * Math.PI / 180), lat + Math.sin(ang) * d));
        if (x > -30 && y > -30 && x < mv.w + 30 && y < mv.h + 30) drawAirbase(ctx, x, y, R, host.seed);
      }
    }
  };
  function drawPort(ctx, x, y, R, seed) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(seed * 6.28);
    ctx.fillStyle = 'rgba(20,30,40,.35)'; ctx.fillRect(-R * 1.1 + R * 0.12, -R * 0.25 + R * 0.15, R * 2.2, R * 0.5);
    ctx.fillStyle = '#8d8a82'; ctx.fillRect(-R * 1.1, -R * 0.25, R * 2.2, R * 0.5);           // quay
    ctx.fillStyle = '#6f6b63'; for (const px of [-0.7, 0, 0.7]) ctx.fillRect(px * R - R * 0.09, R * 0.25, R * 0.18, R * 0.75); // piers
    ctx.strokeStyle = '#d9a72b'; ctx.lineWidth = Math.max(1, R * 0.1);                         // cranes
    for (const px of [-0.55, 0.45]) { ctx.beginPath(); ctx.moveTo(px * R, -R * 0.1); ctx.lineTo(px * R + R * 0.35, R * 0.55); ctx.stroke(); }
    ctx.fillStyle = '#b5533c'; ctx.fillRect(-R * 0.95, -R * 0.2, R * 0.35, R * 0.4); ctx.fillStyle = '#3b6e8f'; ctx.fillRect(-R * 0.5, -R * 0.2, R * 0.35, R * 0.4); // containers / sheds
    ctx.restore();
  }
  function drawAirbase(ctx, x, y, R, seed) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(seed * 3.1 % 3.14);
    ctx.fillStyle = 'rgba(20,24,30,.3)'; ctx.fillRect(-R * 1.4 + R * 0.1, -R * 0.18 + R * 0.12, R * 2.8, R * 0.36);
    ctx.fillStyle = '#5d6064'; ctx.fillRect(-R * 1.4, -R * 0.18, R * 2.8, R * 0.36);               // runway
    ctx.strokeStyle = '#f3f1e8'; ctx.lineWidth = Math.max(0.6, R * 0.05); ctx.setLineDash([R * 0.25, R * 0.2]);
    ctx.beginPath(); ctx.moveTo(-R * 1.25, 0); ctx.lineTo(R * 1.25, 0); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = '#7b7f84'; ctx.fillRect(-R * 0.5, R * 0.25, R, R * 0.35);                    // apron
    ctx.fillStyle = '#9aa0a6'; ctx.fillRect(-R * 0.45, R * 0.62, R * 0.4, R * 0.3); ctx.fillRect(R * 0.05, R * 0.62, R * 0.4, R * 0.3); // hangars
    ctx.restore();
  }

  // ------------------------------------------------------------------ UI
  function buildModal(rid) {
    const me = P(), reg = G.S.regions[rid]; if (!reg || reg.owner !== me) return;
    UI._build = rid;
    const q = (builds()[rid] || { q: [] }).q;
    const rows = ORDER.map((k) => {
      const d = B[k], chk = G.canBuild(me, rid, k), lvl = G.built(rid, k), qn = G.queued(rid, k);
      const cost = G.buildCost(me, rid, k);
      const notYet = d.since && year() < d.since, noCoast = d.coastal && !G.R[rid].zones.length;
      if (notYet || noCoast) return `<div class="choice static dimmed"><b>${Icons.svg(d.icon, 16)} ${U.esc(G.buildName(k))}</b><small class="neg">${U.esc(chk.why)}</small></div>`;
      return `<div class="choice static ${chk.ok ? '' : 'dimmed'}"><b>${Icons.svg(d.icon, 16)} ${U.esc(G.buildName(k))} <span class="tag">${lvl}/${d.max}${qn ? ` · ${qn} building` : ''}</span></b>
        <small>${U.esc(d.what)}</small><small class="dim">Cost ${U.money(cost)} · ${d.days} days</small>${!chk.ok ? `<small class="neg">${U.esc(chk.why)}</small>` : ''}
        ${UI.btn(chk.ok ? 'Build' : 'Can\'t build', 'build', rid + ':' + k, { cls: 'sm ' + (chk.ok ? 'primary' : ''), disabled: !chk.ok })}</div>`;
    }).join('');
    const queue = q.length ? `<h4 class="list-h">Under construction</h4>` + q.map((x) => `<div class="row"><b>${U.esc(G.buildName(x.k))}</b>${UI.bar(G.S.day - x.start, x.done - x.start)}<small>${x.done - G.S.day} days</small></div>`).join('') : '';
    UI.modal(`<h2>Build in ${U.esc(G.R[rid].name)}</h2><p class="sub">Treasury ${U.money(G.P.treasury)} · region wealth ${U.money(reg.gdp)}/yr</p>
      <div class="choices">${rows}</div>${queue}<div class="btnrow">${UI.btn('Done', 'closeBuild', null, { cls: 'primary' })}</div>`, { pause: true, size: 'wide' });
  }
  UI.buildModal = buildModal;
  UI.on('openBuild', (rid) => buildModal(rid || UI.selected || G.P.home));
  UI.on('closeBuild', () => { UI._build = null; UI.closeModal(); });
  UI.on('build', (arg) => {
    const [rid, k] = arg.split(':');
    const r = G.startBuild(P(), rid, k);
    UI.toast(r.ok ? `${G.buildName(k)} started in ${G.R[rid].name}: ${r.days} days, ${U.money(r.cost)}.` : r.why, r.ok ? 'good' : 'bad');
    if (UI._build) buildModal(UI._build);
  });

  UI.addProject({
    order: 1,
    render() {
      const me = P(), list = (G.owned[me] || []).slice().sort((a, b) => G.S.regions[b].gdp - G.S.regions[a].gdp);
      const rows = list.slice(0, 12).map((rid) => {
        const b = builds()[rid] || { q: [] };
        const have = ORDER.filter((k) => b[k]).map((k) => `<span class="tag" title="${U.esc(G.buildName(k))}">${Icons.svg(B[k].icon, 12)}${b[k] > 1 ? b[k] : ''}</span>`).join('');
        return `<div class="row"><b>${U.esc(G.R[rid].name)}</b>${have}${b.q.length ? `<small class="dim">${b.q.length} building</small>` : ''}${UI.btn('Build', 'openBuild', rid, { cls: 'sm primary', icon: 'gear' })}</div>`;
      }).join('');
      return UI.section('Build', `<p class="hint">Factories pay for themselves fastest. You can also double click your own land and press the gear.</p>${rows}${list.length > 12 ? `<p class="hint">${list.length - 12} smaller regions not shown: double click them on the map.</p>` : ''}`, 'gear');
    },
  });

  // where the money comes from: the Economy tab gets a clear card first
  const et = UI.tabs.find((t) => t.id === 'economy');
  if (et) {
    const base = et.render;
    et.render = function () {
      const me = P(), C = G.P, b = C.lastBudget || G.budget(C);
      const best = G.bestDeals(me, 4);
      const facRid = (G.owned[me] || []).filter((rid) => G.canBuild(me, rid, 'factory').ok || G.built(rid, 'factory') + G.queued(rid, 'factory') < 3).sort((a, b) => G.S.regions[b].gdp - G.S.regions[a].gdp)[0];
      const cap = U.sum(Object.values(b.rev)) * 365 * CONFIG.economy.idleYears;
      let h = `<div class="big ${b.net < 0 ? 'neg' : 'pos'}">${U.signed(b.net, U.money)}<small> per day</small></div>
        ${UI.kv([['Taxes', '+' + U.money(b.rev.tax || 0)], ['Trade deals', '+' + U.money(b.rev.trade || 0) + ` <span class="dim">(${G.tradesOf(me).length} of ${G.tradeLimit(C)} slots)</span>`], ...(b.rev.arms ? [['Arms sales', '+' + U.money(b.rev.arms)]] : []), ['Spending', '−' + U.money(b.expense)]])}`;
      h += `<h4 class="list-h">Ways to earn more</h4>`;
      if (facRid) h += `<div class="row">${Icons.svg('gear', 14)}<small>Build a factory in <b>${U.esc(G.R[facRid].name)}</b>: +15% of that region's wealth.</small>${UI.btn('Build', 'openBuild', facRid, { cls: 'sm primary' })}</div>`;
      h += best.length ? best.map((d) => `<div class="row">${UI.countryLink(d.id)}<small>Trade deal: about <b>+${U.money(d.v)}/yr</b>${d.ok ? '' : ' <span class="dim">(they may refuse)</span>'}</small>${UI.btn('Propose', 'askTrade', d.id, { cls: 'sm ' + (d.ok ? 'primary' : '') })}</div>`).join('')
        : `<p class="hint">${G.tradesOf(me).length >= G.tradeLimit(C) ? 'All your trade slots are full. Grow your economy for more.' : 'No country can trade with you right now.'}</p>`;
      if (C.troops > G.maxTroops(C) * 0.6 && !G.atWar(me)) h += `<p class="hint">Your army costs ${U.money(b.exp.army || 0)} a day. At peace, a smaller army frees money.</p>`;
      if (b.exp.idle) h += `<p class="hint neg">You hold more than ${CONFIG.economy.idleYears} years of revenue (${U.money(cap)}). The extra slowly leaks away: spend it on projects.</p>`;
      return UI.section('Where your money comes from', h, 'coin') + base.call(this);
    };
  }

  // round menu: a gear on your own land
  UI.radialExtras = UI.radialExtras || [];
  UI.radialExtras.push((out, rid) => {
    if (!rid) return;
    const reg = G.S.regions[rid];
    if (reg && reg.owner === P()) out.splice(Math.min(1, out.length), 0, { icon: 'gear', tip: 'Build here: city, factory, port, rail, air base', tone: 'gold', run: () => buildModal(rid) });
  });
})();

// Eight more ways to make money, each with something to spend it on so gold never piles up idle:
//  1. Resource deposits: real oil fields, gold and silver mines, rubber plantations and coal fields on
//     the map, each appearing in the year it was found. Whoever owns the land earns from it every day.
//     Expand your mines, or buy foreign land that has one.
//  2. Ten-year tribute: a peace term. The loser pays a tenth of its revenue every year for ten years.
//  3. Loans: lend gold to countries short of money and earn interest. If they default you can seize
//     land on your border, forgive the debt, or wait.
//  4. Tax rate: six steps from very low to crushing. More gold, less stability, riots and revolts.
//  5. Trade routes grow: a deal earns up to 60% more the longer it runs. Blockades set it back and a war
//     ends it.
//  6. Industry upgrades: water mills, steam, electricity, assembly lines, automation, robotics, AI.
//     Pay once, earn more every day after. Each one is worth more with factories built.
//  7. Tourism: wonders, the Olympics (or a World's Fair), big cities and peace bring visitors who spend.
//  8. War bonds: borrow from your own people in wartime, repay with interest once the war is over.
(function () {
  const P = () => G.S.player;
  const year = () => G.E.year + (G.S ? G.S.day / 365.25 : 0);
  // daily revenue, never zero: a missing or empty budget must not make things free
  const rev = (c) => Math.max((c.lastBudget && c.lastBudget.revenue) || G.budget(c).revenue || 0, (c.gdp || 0) * 0.02 / 365, 1e-6);
  const addMod = (c, m) => { c.mods = c.mods || []; c.mods.push(m); };
  const rep = (id, d) => { const c = G.c(id); c.reputation = U.clamp(c.reputation + d, 0, 100); };
  const name = (id) => (G.c(id) ? G.c(id).name : 'another country');
  const rname = (rid) => (G.R[rid] ? G.R[rid].name : 'a province');
  const mine = (ids) => ids.includes(P());
  const log = (t, ids, good) => G.log(t, mine(ids) ? (good ? 'good' : 'bad') : 'world', ids);
  const st = () => {
    const s = (G.S.money = G.S.money || {});
    s.dep = s.dep || {}; s.conc = s.conc || {}; s.loans = s.loans || []; s.bonds = s.bonds || {};
    return s;
  };

  // budget and stability lines get plain names in the Economy tab
  UI.budgetNames = Object.assign(UI.budgetNames || {}, {
    idle: 'Idle gold leaking', arms: 'Arms sales', nukes: 'Nuclear arsenal', deposits: 'Mines, oil and plantations',
    tribute10: 'Ten-year tribute in', tributeOut10: 'Ten-year tribute out', loansIn: 'Loan repayments in', loanPay: 'Loans to repay',
    bonds: 'War bond repayments', weapons: 'War production', tourism: 'Tourism', industry: 'Industry upgrades',
  });
  UI.stabNames = Object.assign(UI.stabNames || {}, { taxes: 'Tax rate', wonders: 'Wonders' });

  // ================================================================== 1. RESOURCE DEPOSITS
  // [type, lon, lat, year found, name]
  const SITES = [
    ['oil', -79.7, 41.6, 1859, 'Pennsylvania oil'], ['oil', 26.0, 44.9, 1857, 'Ploiești oil'], ['oil', 49.9, 40.4, 1871, 'Baku oil'],
    ['oil', 98.3, 4.0, 1885, 'Sumatra oil'], ['oil', -119.0, 35.4, 1892, 'California oil'], ['oil', -94.1, 30.0, 1901, 'Texas oil'],
    ['oil', 49.3, 31.9, 1908, 'Persian oil'], ['oil', -97.9, 22.2, 1910, 'Tampico oil'], ['oil', -71.6, 10.3, 1914, 'Maracaibo oil'],
    ['oil', 44.4, 35.5, 1927, 'Kirkuk oil'], ['oil', 47.9, 29.0, 1938, 'Burgan oil'], ['oil', 49.5, 25.5, 1938, 'Ghawar oil'],
    ['oil', -113.5, 53.5, 1947, 'Alberta oil'], ['oil', 6.1, 31.7, 1956, 'Hassi Messaoud oil'], ['oil', 6.5, 4.8, 1956, 'Niger Delta oil'],
    ['oil', 19.5, 29.5, 1959, 'Libyan oil'], ['oil', 125.0, 46.6, 1959, 'Daqing oil'], ['oil', 76.7, 61.1, 1965, 'Siberian oil'],
    ['oil', -148.5, 70.3, 1968, 'Prudhoe Bay oil'], ['oil', 5.7, 58.9, 1969, 'North Sea oil'], ['oil', -2.1, 57.1, 1975, 'Forties oil'],
    ['gold', -11.0, 13.5, 1000, 'Bambuk gold'], ['gold', -1.6, 6.7, 1000, 'Ashanti gold'], ['gold', 33.0, 21.0, 1000, 'Nubian gold'],
    ['gold', -65.75, -19.6, 1545, 'Potosí silver'], ['gold', -102.6, 22.8, 1546, 'Zacatecas silver'], ['gold', -43.5, -20.4, 1695, 'Minas Gerais gold'],
    ['gold', 60.6, 56.8, 1745, 'Ural gold'], ['gold', -120.8, 38.9, 1848, 'California gold'], ['gold', 143.85, -37.56, 1851, 'Victorian gold'],
    ['gold', -119.65, 39.3, 1859, 'Comstock silver'], ['gold', 28.0, -26.2, 1886, 'Witwatersrand gold'], ['gold', 121.5, -30.75, 1893, 'Kalgoorlie gold'],
    ['gold', -139.4, 64.0, 1896, 'Klondike gold'], ['gold', 150.8, 62.5, 1930, 'Kolyma gold'],
    ['rubber', -60.0, -3.1, 1850, 'Amazon rubber'], ['rubber', 80.6, 7.0, 1880, 'Ceylon rubber'], ['rubber', 21.5, -1.0, 1885, 'Congo rubber'],
    ['rubber', 101.7, 3.1, 1895, 'Malayan rubber'], ['rubber', 99.0, 3.0, 1900, 'Sumatra rubber'], ['rubber', 106.7, 11.5, 1900, 'Indochina rubber'],
    ['rubber', 100.5, 7.5, 1905, 'Siamese rubber'], ['rubber', -10.4, 6.5, 1926, 'Liberian rubber'],
    ['coal', 112.5, 37.9, 1000, 'Shanxi coal'], ['coal', -1.6, 54.97, 1600, 'Newcastle coal'], ['coal', 3.0, 50.4, 1720, 'Nord coal'],
    ['coal', -3.4, 51.7, 1750, 'Welsh coal'], ['coal', 18.9, 50.3, 1790, 'Silesian coal'], ['coal', 7.2, 51.5, 1800, 'Ruhr coal'],
    ['coal', 151.4, -32.8, 1800, 'Hunter Valley coal'], ['coal', -76.0, 40.9, 1820, 'Pennsylvania coal'], ['coal', 37.8, 48.0, 1870, 'Donbas coal'],
    ['coal', -81.6, 37.8, 1870, 'Appalachian coal'], ['coal', 130.7, 33.7, 1870, 'Kyushu coal'], ['coal', 86.4, 23.75, 1894, 'Jharia coal'],
    ['coal', 86.1, 54.0, 1920, 'Kuzbass coal'], ['coal', -105.5, 44.0, 1970, 'Powder River coal'],
  ];
  const TYPE = {
    oil: { icon: 'flame', what: 'Oil field', k: () => (year() >= 1950 ? 2.2 : 1.4), dev: 'Drill more wells' },
    gold: { icon: 'coin', what: 'Mine', k: () => 1.0, dev: 'Dig deeper shafts' },
    rubber: { icon: 'globe', what: 'Plantation', k: () => (year() >= 1950 ? 0.4 : 0.9), dev: 'Plant more trees' },
    coal: { icon: 'bolt', what: 'Coal field', k: () => (year() >= 1975 ? 0.5 : year() >= 1760 ? 1.0 : 0.6), dev: 'Sink new pits' },
  };
  const CONC = { share: 0.5, years: 25, priceYears: 5 }; // a concession: half the output for 25 years
  const DEP_BASE = 20;      // a deposit pays DEP_BASE × eraScale × type weight per year
  const MAX_LVL = 2;        // two expansions, +50% each

  // which region each site falls in, for this era's map
  function siteRid(s) {
    const [, lon, lat] = s;
    if (mapReady()) {
      try { const r = MapView.regionAtWorld(...U.proj(lon, lat)); if (r && G.S.regions[r]) return r; } catch (e) { /* fall back */ }
    }
    let best = null, bd = 8 * 8;
    for (const r of G.M.regions) {
      if (!G.S.regions[r.id] || !r.label) continue;
      const dx = (r.label[0] - lon) * Math.cos(lat * Math.PI / 180), dy = r.label[1] - lat, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = r.id; }
    }
    return best;
  }
  // the map's shapes for this era are built: point-in-region works
  const mapReady = () => typeof MapView !== 'undefined' && MapView.rings && MapView.bbox && G.M.regions.every((r) => MapView.rings[r.id] && MapView.bbox[r.id]);
  function depMap() {
    if (G._dep && G._dep.era === G.S.era && G._dep.y === Math.floor(year()) && G._dep.exact) return G._dep;
    let rids = G._depRid && G._depRid.era === G.S.era ? G._depRid : null;
    if (!rids) { const exact = mapReady(); rids = { era: G.S.era, at: SITES.map(siteRid), exact }; if (exact) G._depRid = rids; }
    const list = [], byRid = {};
    SITES.forEach((s, i) => {
      if (year() < s[3] || !rids.at[i]) return;
      const d = { i, type: s[0], lon: s[1], lat: s[2], since: s[3], name: s[4], rid: rids.at[i] };
      list.push(d); (byRid[d.rid] = byRid[d.rid] || []).push(d);
    });
    return (G._dep = { era: G.S.era, y: Math.floor(year()), list, byRid, exact: rids.exact });
  }
  Object.assign(G, {
    DEPOSIT_TYPES: TYPE,
    deposits() { return depMap().list; },
    depositsIn(rid) { return depMap().byRid[rid] || []; },
    depositLevel(d) { return st().dep[d.i] || 0; },
    depositYearly(d, lvl) {
      lvl = lvl == null ? this.depositLevel(d) : lvl;
      return DEP_BASE * (this.S.eraScale || 0.001) * TYPE[d.type].k() * (1 + 0.5 * lvl);
    },
    // the owner earns it all, unless a foreign company holds the concession: then they split it
    // what a country earns from the ground is capped at 10% of its wealth, so a tiny oil state is rich but not absurd
    depositIncome(cid) {
      let own = 0, abroad = 0;
      for (const d of this.deposits()) {
        const o = this.S.regions[d.rid] && this.S.regions[d.rid].owner, c = this.concession(d), v = this.depositYearly(d);
        if (o === cid) own += c ? v * (1 - CONC.share) : v;
        else if (c && c.by === cid) abroad += v * CONC.share;
      }
      const C = this.c(cid);
      return Math.min(own, ((C && C.gdp) || 0) * 0.1) + abroad;
    },
    concession(d) { const c = st().conc[d.i]; return c && c.until > this.S.day && this.c(c.by) && this.c(c.by).alive && this.S.regions[d.rid].owner !== c.by ? c : null; },
    concessionPrice(d) { return this.depositYearly(d) * CONC.share * CONC.priceYears; },
    canConcession(me, d) {
      const owner = this.S.regions[d.rid].owner, O = this.c(owner);
      if (owner === me) return { ok: false, why: 'It is already yours.' };
      if (!O || !O.alive) return { ok: false, why: 'Nobody to deal with.' };
      if (owner === P() && me !== P()) return { ok: false, why: 'Not for sale.' };
      const c = this.concession(d); if (c) return { ok: false, why: c.by === me ? 'Your company already works it.' : `${name(c.by)} holds the concession.` };
      if (this.atWarWith(me, owner)) return { ok: false, why: 'You are at war with them.' };
      if (this.rel(me, owner) < -5) return { ok: false, why: `They will not deal with you (relations ${Math.round(this.rel(me, owner))}).` };
      const price = this.concessionPrice(d);
      if (this.c(me).treasury < price) return { ok: false, why: 'Not enough money (' + U.money(price) + ').' };
      return { ok: true, price };
    },
    buyConcession(me, i) {
      const d = this.deposits().find((x) => x.i === +i); if (!d) return { ok: false, why: 'Not possible.' };
      const chk = this.canConcession(me, d); if (!chk.ok) return chk;
      const owner = this.S.regions[d.rid].owner;
      this.c(me).treasury -= chk.price; this.c(owner).treasury += chk.price;
      st().conc[d.i] = { by: me, until: this.S.day + CONC.years * 365 };
      this.addRel(me, owner, 3);
      log(`${name(me)} bought the concession for ${d.name} from ${name(owner)}: half its output for ${CONC.years} years.`, [me, owner], true);
      return { ok: true, price: chk.price, d };
    },
    expandCost(d) { return this.depositYearly(d, 0) * 1.5 * (1 + this.depositLevel(d)); },
    canExpand(me, d) {
      if (!d || this.S.regions[d.rid].owner !== me) return { ok: false, why: 'You do not own this land.' };
      if (this.depositLevel(d) >= MAX_LVL) return { ok: false, why: 'Fully developed.' };
      const cost = this.expandCost(d);
      if (this.c(me).treasury < cost) return { ok: false, why: 'Not enough money (' + U.money(cost) + ').' };
      return { ok: true, cost };
    },
    expandDeposit(me, i) {
      const d = this.deposits().find((x) => x.i === +i), chk = this.canExpand(me, d); if (!chk.ok) return chk;
      this.c(me).treasury -= chk.cost; st().dep[d.i] = this.depositLevel(d) + 1;
      return { ok: true, cost: chk.cost, d };
    },
    // buying land that holds a deposit, from a country at peace with you
    landPrice(me, rid) {
      const r = this.S.regions[rid], seller = r.owner, rel = this.rel(me, seller);
      const dep = U.sum(this.depositsIn(rid), (d) => this.depositYearly(d));
      let p = r.gdp * 0.6 + dep * 6;
      if (r.core === seller) p *= 1.6;          // their own people's land costs more
      if (rel < 30) p *= 1.3;
      return Math.max(p, rev(this.c(me)) * 30);
    },
    canBuyLand(me, rid) {
      const r = this.S.regions[rid]; if (!r) return { ok: false, why: 'Not possible.' };
      const seller = r.owner, S_ = this.c(seller);
      if (seller === me) return { ok: false, why: 'You already own it.' };
      if (!S_ || !S_.alive) return { ok: false, why: 'Nobody can sell it.' };
      if (seller === P() && me !== P()) return { ok: false, why: 'Not for sale.' };
      if (this.atWarWith(me, seller)) return { ok: false, why: 'You are at war with them.' };
      if (rid === S_.home) return { ok: false, why: 'No country sells its capital.' };
      if ((this.owned[seller] || []).length <= 1) return { ok: false, why: 'It is all the land they have.' };
      if (S_.overlord && S_.overlord !== me) return { ok: false, why: `Their overlord, ${name(S_.overlord)}, will not allow it.` };
      const rel = this.rel(me, seller), need = r.core === seller ? 40 : 5;
      if (rel < need) return { ok: false, why: `They will not sell${r.core === seller ? ' their own people\'s land' : ''} to you (relations ${Math.round(rel)}, need ${need}).` };
      const price = this.landPrice(me, rid);
      if (this.c(me).treasury < price) return { ok: false, why: 'Not enough money (' + U.money(price) + ').' };
      return { ok: true, price };
    },
    buyLand(me, rid) {
      const chk = this.canBuyLand(me, rid); if (!chk.ok) return chk;
      const seller = this.S.regions[rid].owner, core = this.S.regions[rid].core === seller;
      this.c(me).treasury -= chk.price; this.c(seller).treasury += chk.price;
      this.transferRegion(rid, me);
      if (core) { this.addRel(me, seller, -10); const S_ = this.c(seller); S_.stability = Math.max(0, S_.stability - 3); }
      log(`${name(me)} bought ${rname(rid)} from ${name(seller)} for ${U.money(chk.price)}.`, [me, seller], true);
      MapView.dirty = true;
      return { ok: true, price: chk.price, seller };
    },
  });

  // ================================================================== 2. TEN-YEAR TRIBUTE
  const TRIB = { need: 35, share: 0.10, days: 3650 };
  const baseTerms = G.peaceTerms;
  G.peaceTerms = function (war, me) {
    const r = baseTerms.call(this, war, me);
    const lead = this.sideOf(war, me) === 'a' ? war.leadA : war.leadB;
    if (me !== lead) return r;
    const t = { type: 'tribute', need: TRIB.need, name: 'Tribute for ten years', desc: `They pay you ${Math.round(TRIB.share * 100)}% of their revenue every year for ten years. Smaller than reparations at first, far more in the end.` };
    t.ok = r.score >= t.need;
    const at = r.terms.findIndex((x) => x.type === 'reparations');
    r.terms.splice(at >= 0 ? at + 1 : r.terms.length, 0, t);
    return r;
  };
  const basePeace = G.makePeace;
  G.makePeace = function (war, winner, type) {
    if (type !== 'tribute') return basePeace.call(this, war, winner, type);
    const loser = this.sideOf(war, winner) === 'a' ? war.leadB : war.leadA;
    const L = this.c(loser), W_ = this.c(winner), ol = this.log;
    this.log = function (txt, ...a) { return ol.call(this, txt === 'Peace.' ? `${L.name} will pay ${W_.name} a tenth of its revenue every year for ten years.` : txt, ...a); };
    try { basePeace.call(this, war, winner, type); } finally { this.log = ol; }
    if (L.alive) L.tribute10 = { to: winner, days: TRIB.days };
  };
  // who receives what today: built once per day
  function receipts() {
    if (G._rcpt && G._rcpt.day === G.S.day) return G._rcpt;
    const trib = {}, loan = {};
    for (const o of G.alive()) if (o.tribute10 && o.lastBudget) trib[o.tribute10.to] = (trib[o.tribute10.to] || 0) + o.lastBudget.revenue * TRIB.share;
    for (const l of st().loans) if (l.status === 'ok') loan[l.from] = (loan[l.from] || 0) + l.perDay;
    return (G._rcpt = { day: G.S.day, trib, loan });
  }

  // ================================================================== 3. LOANS
  const LOAN_YEARS = 5;
  Object.assign(G, {
    loansOf(id) { return st().loans.filter((l) => l.from === id || l.to === id); },
    loanRate(them) {
      const T = this.c(them);
      let r = 0.06;
      if (T.stability < 40) r += 0.04;
      if (T.treasury < 0) r += 0.04;
      if (this.atWar(them)) r += 0.03;
      return r;
    },
    loanSize(me, them, big) {
      const A = this.c(me);
      return Math.min(rev(this.c(them)) * 365 * (big ? 0.5 : 0.25), Math.max(0, A.treasury) * 0.5);
    },
    // countries that would take a loan from you
    borrowers(me) {
      return this.alive().filter((o) => o.id !== me && !o.overlord && this.rel(me, o.id) > -20 && !this.atWarWith(me, o.id)
        && !st().loans.some((l) => l.from === me && l.to === o.id && l.status !== 'done')
        && (o.treasury < rev(o) * 365 * 0.5 || this.atWar(o.id)))
        .sort((a, b) => rev(b) - rev(a));
    },
    canLend(me, them, big) {
      if (!this.borrowers(me).some((o) => o.id === them)) return { ok: false, why: 'They do not want a loan from you right now.' };
      const amt = this.loanSize(me, them, big);
      if (amt < rev(this.c(me)) * 0.5) return { ok: false, why: 'You do not have enough spare gold.' };
      return { ok: true, amt };
    },
    lend(me, them, big) {
      const chk = this.canLend(me, them, big); if (!chk.ok) return chk;
      const rate = this.loanRate(them), owed = chk.amt * (1 + rate * LOAN_YEARS), days = LOAN_YEARS * 365;
      this.c(me).treasury -= chk.amt; this.c(them).treasury += chk.amt;
      const l = { id: 'L' + this.S.nextId++, from: me, to: them, lent: chk.amt, owed, perDay: owed / days, days, rate, status: 'ok', day: this.S.day };
      st().loans.push(l);
      this.addRel(me, them, 8);
      log(`${name(me)} lent ${U.money(chk.amt)} to ${name(them)} at ${Math.round(rate * 100)}% a year.`, [me, them], true);
      return { ok: true, loan: l };
    },
    // a defaulted loan: take land on your border, forgive it, or keep waiting
    seizeCollateral(me, id) {
      const l = st().loans.find((x) => x.id === id && x.from === me && x.status === 'default'); if (!l) return { ok: false, why: 'No such loan.' };
      const them = l.to, mineSet = new Set(this.owned[me] || []);
      const cands = (this.owned[them] || []).filter((rid) => rid !== this.c(them).home && this.R[rid].adj.some((a) => mineSet.has(a)))
        .sort((a, b) => (this.depositsIn(b).length - this.depositsIn(a).length) || (this.S.regions[b].gdp - this.S.regions[a].gdp));
      l.status = 'done';
      if (cands.length && (this.owned[them] || []).length > 1) {
        const rid = cands[0]; this.transferRegion(rid, me);
        this.addRel(me, them, -35);
        this.S.cbs[them + '>' + me] = { type: 'revenge', until: this.S.day + CONFIG.war.casusBelliDays };
        log(`${name(me)} seized ${rname(rid)} from ${name(them)} over an unpaid debt.`, [me, them], true);
        MapView.dirty = true;
        return { ok: true, rid };
      }
      this.S.cbs[me + '>' + them] = { type: 'revenge', until: this.S.day + CONFIG.war.casusBelliDays };
      this.addRel(me, them, -20);
      log(`${name(them)} has no land on ${name(me)}'s border to give up. ${name(me)} now has a reason for war.`, [me, them], false);
      return { ok: true, rid: null };
    },
    forgiveLoan(me, id) {
      const l = st().loans.find((x) => x.id === id && x.from === me && x.status !== 'done'); if (!l) return { ok: false, why: 'No such loan.' };
      l.status = 'done'; this.addRel(me, l.to, 25); rep(me, 3);
      log(`${name(me)} forgave ${name(l.to)}'s debt.`, [me, l.to], true);
      return { ok: true };
    },
  });

  // ================================================================== 4. TAX RATE
  const TAX = [
    { n: 'Very low', mult: 0.7, stab: 8, riot: 0 }, { n: 'Low', mult: 0.85, stab: 4, riot: 0 }, { n: 'Normal', mult: 1, stab: 0, riot: 0 },
    { n: 'High', mult: 1.2, stab: -6, riot: 0.03 }, { n: 'Very high', mult: 1.4, stab: -14, riot: 0.08 }, { n: 'Crushing', mult: 1.6, stab: -24, riot: 0.15 },
  ];
  const taxOf = (c) => TAX[U.clamp((c.taxLvl == null ? 2 : c.taxLvl), 0, TAX.length - 1)];
  Object.assign(G, {
    TAX_LEVELS: TAX,
    setTax(me, lvl) { const c = this.c(me); c.taxLvl = U.clamp(+lvl, 0, TAX.length - 1); return { ok: true, t: taxOf(c) }; },
  });
  function taxUnrest(c) {
    const t = taxOf(c); if (!t.riot || U.rng() > t.riot) return;
    const own = (G.owned[c.id] || []).slice(); if (!own.length) return;
    // a region held from another people may break away when taxes crush it
    const foreign = own.filter((rid) => G.S.regions[rid].core && G.S.regions[rid].core !== c.id && rid !== c.home);
    if (t.mult >= 1.6 && c.stability < 25 && foreign.length && own.length > 1 && U.rng() < 0.4 && G.liberate) {
      const rid = U.pick(foreign), core = G.S.regions[rid].core;
      if (!G.atWarWith(c.id, core)) {
        const r = G.liberate(c.id, core, [rid]);
        if (r && r.ok) { G.addRel(c.id, core, -20); log(`Crushing taxes: ${rname(rid)} rose up and broke away from ${c.name} to rejoin ${name(core)}.`, [c.id], false); return; }
      }
    }
    const rid = U.pick(own), r = G.S.regions[rid];
    r.gdp *= 0.97;
    addMod(c, { name: 'Tax riots', days: 90, stab: -4 });
    log(`Tax riots in ${rname(rid)}: shops burned and tax collectors chased out. Its wealth falls 3%.`, [c.id], false);
  }

  // ================================================================== 5. TRADE ROUTES GROW WITH AGE
  const GROW = { perYear: 0.06, max: 0.6 };
  const ageBonus = (t) => (t && t.grow != null ? Math.min(GROW.max, t.grow / 365 * GROW.perYear) : 0);
  G.routeBonus = ageBonus;
  const baseValue = G.dealValue;
  G.dealValue = function (t) {
    const v = baseValue.call(this, t), f = 1 + ageBonus(t);
    if (f !== 1 && v) for (const k in v) v[k] *= f;
    return v;
  };
  function seedGrowth() { for (const t of G.S.trades || []) if (t.grow == null) t.grow = t.since <= 1 ? 365 * 2 : Math.max(0, G.S.day - t.since); }

  // ================================================================== 6. INDUSTRY UPGRADES
  const UPG = [
    { k: 'water', since: 1000, name: 'Water mills and windmills', note: 'Mills ground grain and fulled cloth across medieval Europe and Song China.' },
    { k: 'steam', since: 1775, name: 'Steam engines', note: 'James Watt\'s engine of 1776 drove the first factories, mines and railways.' },
    { k: 'electric', since: 1885, name: 'Electrification', note: 'Power stations from the 1880s freed factories from the steam shaft.' },
    { k: 'assembly', since: 1913, name: 'Assembly lines', note: 'Ford\'s moving line of 1913 cut the time to build a car from 12 hours to 90 minutes.' },
    { k: 'auto', since: 1960, name: 'Automation', note: 'Machine tools run by computers spread through industry in the 1960s and 1970s.' },
    { k: 'robots', since: 1985, name: 'Robots and computers', note: 'Japan led the world in factory robots by the 1980s.' },
    { k: 'ai', since: 2015, name: 'AI and smart factories', note: 'Sensors and learning software now run whole plants with few hands.' },
  ];
  const UPG_DAYS = 150;
  // only the three newest inventions are on offer: older ones are already part of every economy
  const offered = () => { const inv = UPG.filter((u) => year() >= u.since); return inv.slice(-3); };
  const facLvls = (cid) => U.sum(G.owned[cid] || [], (rid) => (G.built ? G.built(rid, 'factory') : 0));
  Object.assign(G, {
    INDUSTRY: UPG,
    upgradesOf(c) { return c.upg || []; },
    upgradeShare(cid) { return 0.004 + 0.001 * Math.min(8, facLvls(cid)); },  // of GDP per year, per upgrade
    industryIncome(c) { return (c.gdp || 0) * this.upgradeShare(c.id) * this.upgradesOf(c).length; },
    upgradeCost(c) { return rev(c) * 365 * 0.15 * (1 + 0.3 * this.upgradesOf(c).length); },
    canUpgrade(me, k) {
      const c = this.c(me), u = UPG.find((x) => x.k === k);
      if (!u) return { ok: false, why: 'Not possible.' };
      if (this.upgradesOf(c).includes(k)) return { ok: false, why: 'Done.' };
      if (year() < u.since) return { ok: false, why: 'Not invented yet.' };
      if (!offered().includes(u)) return { ok: false, why: 'Already common everywhere.' };
      if (c.upgProg) return { ok: false, why: 'Already installing ' + UPG.find((x) => x.k === c.upgProg.k).name.toLowerCase() + '.' };
      const cost = this.upgradeCost(c);
      if (c.treasury < cost) return { ok: false, why: 'Not enough money (' + U.money(cost) + ').' };
      return { ok: true, cost };
    },
    startUpgrade(me, k) {
      const chk = this.canUpgrade(me, k); if (!chk.ok) return chk;
      const c = this.c(me); c.treasury -= chk.cost;
      c.upgProg = { k, start: this.S.day, end: this.S.day + UPG_DAYS };
      return { ok: true, cost: chk.cost, days: UPG_DAYS };
    },
  });

  // ================================================================== 7. TOURISM
  const hosting = (id) => { const f = (G.S.flags || {})['host:' + id] || 0; return f - G.S.day; }; // days until they may host again
  Object.assign(G, {
    tourismParts(c) {
      const g = c.gdp || 0, out = {};
      const won = G.S.intr && G.S.intr.wonders ? Object.values(G.S.intr.wonders).filter((o) => o === c.id).length : 0;
      if (won) out.wonders = g * 0.004 * won;
      const h = hosting(c.id);
      if (h > 365 * 3) out.games = g * 0.006; else if (h > 0) out.games = g * 0.002;
      const cities = U.sum(G.owned[c.id] || [], (rid) => (G.built ? G.built(rid, 'city') : 0));
      out.visitors = g * 0.0015 * (c.stability / 100) * (1 + 0.1 * Math.min(10, cities));
      const f = G.atWar(c.id) ? 0.3 : 1;
      for (const k in out) out[k] *= f;
      return out;
    },
    tourism(c) { return U.sum(Object.values(this.tourismParts(c))); },
  });

  // ================================================================== 8. WAR BONDS
  const BOND = { size: 0.25, interest: 0.25, years: 5, max: 3, wait: 365 * 3 };
  const bondsOf = (id) => (st().bonds[id] = st().bonds[id] || { list: [], banned: 0 });
  Object.assign(G, {
    bondsFor(id) { return bondsOf(id); },
    canBonds(me) {
      const b = bondsOf(me), c = this.c(me);
      if (!this.atWar(me)) return { ok: false, why: 'Only in wartime.' };
      if (b.banned > this.S.day) return { ok: false, why: 'Nobody trusts your bonds since you defaulted.' };
      if (b.list.filter((x) => !x.repaying).length >= BOND.max) return { ok: false, why: `You already sold ${BOND.max} issues in this war.` };
      return { ok: true, amt: rev(c) * 365 * BOND.size };
    },
    issueBonds(me) {
      const chk = this.canBonds(me); if (!chk.ok) return chk;
      const c = this.c(me), b = bondsOf(me), first = !b.list.some((x) => !x.repaying);
      c.treasury += chk.amt;
      b.list.push({ amt: chk.amt, owed: chk.amt * (1 + BOND.interest), day: this.S.day, repaying: false });
      if (first) addMod(c, { name: year() < 1900 ? 'War loan drive' : 'Bond drive', days: 180, stab: 3 });
      return { ok: true, amt: chk.amt };
    },
    defaultBonds(me) {
      const b = bondsOf(me), c = this.c(me); if (!b.list.length) return { ok: false, why: 'You owe nothing.' };
      b.list = []; b.banned = this.S.day + 3650;
      addMod(c, { name: 'Bonds defaulted', days: 730, stab: -15 });
      rep(me, -8);
      log(`${c.name} refused to repay its war bonds. Savers are ruined and furious.`, [me], false);
      return { ok: true };
    },
  });

  // ================================================================== hooks
  G.register({
    init() { st(); seedGrowth(); },
    load() { st(); seedGrowth(); G._dep = null; G._depRid = null; },
    daily(S) {
      for (const c of G.alive()) {
        if (c.tribute10) { c.tribute10.days--; if (c.tribute10.days <= 0 || !G.c(c.tribute10.to) || !G.c(c.tribute10.to).alive) c.tribute10 = null; }
        if (c.upgProg && S.day >= c.upgProg.end) {
          const k = c.upgProg.k; c.upg = (c.upg || []).concat(k); c.upgProg = null;
          if (c.id === P()) { const u = UPG.find((x) => x.k === k); G.log(`${u.name} installed. Your industry earns ${U.money(G.industryIncome(c) / 365)} a day now.`, 'good', [c.id]); }
        }
      }
      for (const l of st().loans) {
        if (l.status !== 'ok') continue;
        l.days--; l.owed = Math.max(0, l.owed - l.perDay);
        if (l.days <= 0) { l.status = 'done'; if (mine([l.from, l.to])) G.log(`${name(l.to)} paid off its loan from ${name(l.from)}.`, 'good', [l.from, l.to]); }
      }
      for (const id in st().bonds) {
        const b = st().bonds[id];
        for (const x of b.list) if (!x.repaying && (!G.atWar(id) || S.day - x.day > BOND.wait)) { x.repaying = true; x.perDay = x.owed / (BOND.years * 365); }
        for (const x of b.list) if (x.repaying) x.owed -= x.perDay;
        b.list = b.list.filter((x) => x.owed > 1e-9);
      }
    },
    monthly(S) {
      // trade routes mature; blockades set them back
      for (const t of S.trades) { if (t.grow == null) t.grow = 0; t.grow = t.blocked ? Math.max(0, t.grow - 90) : t.grow + 30; }
      // a war between holder and host ends a concession: the host nationalises it
      for (const i in st().conc) {
        const c = st().conc[i], d = G.deposits().find((x) => x.i === +i);
        if (!d || c.until <= S.day) { delete st().conc[i]; continue; }
        const owner = S.regions[d.rid].owner;
        if (owner === c.by) { delete st().conc[i]; continue; }
        if (G.atWarWith(owner, c.by)) { delete st().conc[i]; if (mine([owner, c.by])) G.log(`${name(owner)} nationalised ${d.name}. ${name(c.by)}'s concession is gone.`, c.by === P() ? 'bad' : 'good', [owner, c.by]); }
      }
      // loans: a broke, hostile or warring borrower may default; a recovered one may resume
      for (const l of st().loans) {
        const T = G.c(l.to);
        if (!T || !T.alive || !G.c(l.from) || !G.c(l.from).alive) { l.status = 'done'; continue; }
        if (l.status === 'ok') {
          const broke = T.treasury < -rev(T) * 365 * 0.6, hostile = G.rel(l.from, l.to) < -50 || G.atWarWith(l.from, l.to);
          if ((broke || hostile) && U.rng() < 0.25) {
            l.status = 'default';
            if (l.from === P()) G.log(`${T.name} stopped paying its debt to you (${U.money(l.owed)} still owed). See Projects: seize land, forgive or wait.`, 'bad', [l.from, l.to]);
          }
        } else if (l.status === 'default' && T.treasury > 0 && !G.atWarWith(l.from, l.to) && U.rng() < 0.1) {
          l.status = 'ok';
          if (l.from === P()) G.log(`${T.name} has started paying its debt again.`, 'good', [l.from, l.to]);
        }
      }
      st().loans = st().loans.filter((l) => l.status !== 'done' || S.day - l.day < 365 * 6).slice(-60);
      for (const c of G.alive()) {
        taxUnrest(c);
        // AI countries modernise their industry too, and develop their own deposits
        if (c.id !== P()) {
          const next = offered().find((u) => !(c.upg || []).includes(u.k));
          if (next && !c.upgProg && U.rng() < 0.03) { const cost = G.upgradeCost(c); if (c.treasury > cost * 2) G.startUpgrade(c.id, next.k); }
          if (U.rng() < 0.02) for (const d of G.deposits()) if (S.regions[d.rid].owner === c.id && G.canExpand(c.id, d).ok && c.treasury > G.expandCost(d) * 3) { G.expandDeposit(c.id, d.i); break; }
        }
      }
    },
    budget(c, b) {
      const dep = G.depositIncome(c.id); if (dep) b.rev.deposits = dep / 365;
      const t = taxOf(c); if (t.mult !== 1 && b.rev.tax) b.rev.tax *= t.mult;
      const ind = G.industryIncome(c); if (ind) b.rev.industry = ind / 365;
      const tour = G.tourism(c); if (tour) b.rev.tourism = tour / 365;
      const rc = receipts();
      if (rc.trib[c.id]) b.rev.tribute10 = rc.trib[c.id];
      if (c.tribute10 && c.lastBudget) b.exp.tributeOut10 = c.lastBudget.revenue * TRIB.share;
      if (rc.loan[c.id]) b.rev.loansIn = rc.loan[c.id];
      const pay = U.sum(st().loans, (l) => (l.to === c.id && l.status === 'ok' ? l.perDay : 0)); if (pay) b.exp.loanPay = pay;
      const bd = st().bonds[c.id]; if (bd) { const v = U.sum(bd.list, (x) => (x.repaying ? x.perDay : 0)); if (v) b.exp.bonds = v; }
    },
    stability(c, parts) { const t = taxOf(c); if (t.stab) parts.taxes = t.stab; },
    countryDied(id) {
      for (const l of st().loans) if (l.from === id || l.to === id) l.status = 'done';
      delete st().bonds[id];
      for (const i in st().conc) if (st().conc[i].by === id) delete st().conc[i];
      for (const o of G.alive()) if (o.tribute10 && o.tribute10.to === id) o.tribute10 = null;
    },
  });

  // ================================================================== map: deposits drawn where they are
  const baseStatic = World.drawStatic;
  World.drawStatic = function (ctx, mv) {
    baseStatic.call(this, ctx, mv);
    if (!G.S || !G.M) return;
    const s = mv.view.scale / mv.fit, pxDeg = mv.view.scale * 0.0152;
    const R = 0.15 * pxDeg * (1 + 1.2 / Math.sqrt(s)) * (this.iconK || 1);
    if (R < 1.8) return;
    for (const d of G.deposits()) {
      const [x, y] = mv.toScreen(...U.proj(d.lon, d.lat));
      if (x < -20 || y < -20 || x > mv.w + 20 || y > mv.h + 20) continue;
      drawDeposit(ctx, x, y, R, d.type, G.depositLevel(d));
    }
  };
  function drawDeposit(ctx, x, y, R, type, lvl) {
    ctx.save(); ctx.translate(x, y);
    ctx.fillStyle = 'rgba(20,20,20,.28)'; ctx.beginPath(); ctx.ellipse(R * 0.1, R * 0.55, R * 0.9, R * 0.3, 0, 0, 6.283); ctx.fill();
    const lw = Math.max(0.7, R * 0.12);
    if (type === 'oil') {         // derrick and a storage tank
      ctx.strokeStyle = '#2b2b2b'; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(-R * 0.55, R * 0.5); ctx.lineTo(-R * 0.15, -R * 0.9); ctx.lineTo(R * 0.25, R * 0.5);
      ctx.moveTo(-R * 0.45, R * 0.15); ctx.lineTo(R * 0.15, R * 0.15); ctx.moveTo(-R * 0.33, -R * 0.25); ctx.lineTo(R * 0.03, -R * 0.25); ctx.stroke();
      ctx.fillStyle = '#c9c4b8'; ctx.strokeStyle = '#5a564e'; ctx.lineWidth = lw * 0.6;
      ctx.beginPath(); ctx.rect(R * 0.35, R * 0.05, R * 0.55, R * 0.45); ctx.fill(); ctx.stroke();
      if (lvl) { ctx.beginPath(); ctx.rect(R * 0.35, -R * 0.35, R * 0.55, R * 0.35); ctx.fill(); ctx.stroke(); }
    } else if (type === 'gold') { // stacked ingots
      const bar = (bx, by) => { ctx.beginPath(); ctx.moveTo(bx - R * 0.35, by + R * 0.18); ctx.lineTo(bx + R * 0.35, by + R * 0.18); ctx.lineTo(bx + R * 0.25, by - R * 0.12); ctx.lineTo(bx - R * 0.25, by - R * 0.12); ctx.closePath(); ctx.fill(); ctx.stroke(); };
      ctx.fillStyle = '#e2b53b'; ctx.strokeStyle = '#8a6612'; ctx.lineWidth = lw * 0.6;
      bar(-R * 0.36, R * 0.3); bar(R * 0.36, R * 0.3); bar(0, 0);
      if (lvl) bar(0, -R * 0.3);
    } else if (type === 'rubber') { // tree with a tapping cup
      ctx.fillStyle = '#6b4a2b'; ctx.fillRect(-R * 0.09, -R * 0.1, R * 0.18, R * 0.65);
      ctx.fillStyle = '#2f6b33'; ctx.beginPath(); ctx.arc(0, -R * 0.35, R * 0.5, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#3f8a44'; ctx.beginPath(); ctx.arc(-R * 0.15, -R * 0.5, R * 0.25, 0, 6.283); ctx.fill();
      ctx.fillStyle = '#f2efe6'; ctx.fillRect(R * 0.1, R * 0.15, R * 0.16, R * 0.14);
      if (lvl) { ctx.fillStyle = '#2f6b33'; ctx.beginPath(); ctx.arc(R * 0.6, -R * 0.05, R * 0.3, 0, 6.283); ctx.fill(); }
    } else {                      // coal: pit head wheel and a heap
      ctx.strokeStyle = '#3a3a3a'; ctx.lineWidth = lw;
      ctx.beginPath(); ctx.moveTo(-R * 0.5, R * 0.5); ctx.lineTo(-R * 0.2, -R * 0.55); ctx.lineTo(R * 0.1, R * 0.5); ctx.stroke();
      ctx.beginPath(); ctx.arc(-R * 0.2, -R * 0.55, R * 0.22, 0, 6.283); ctx.stroke();
      ctx.fillStyle = '#1e1e1e'; ctx.beginPath(); ctx.moveTo(R * 0.05, R * 0.5); ctx.lineTo(R * 0.45, -R * 0.05); ctx.lineTo(R * 0.85, R * 0.5); ctx.closePath(); ctx.fill();
      if (lvl) { ctx.beginPath(); ctx.moveTo(-R * 0.9, R * 0.5); ctx.lineTo(-R * 0.65, R * 0.15); ctx.lineTo(-R * 0.4, R * 0.5); ctx.closePath(); ctx.fill(); }
    }
    ctx.restore();
  }

  // ================================================================== UI actions
  const toast = (r, okText) => UI.toast(r.ok ? okText(r) : r.why, r.ok ? 'good' : 'bad');
  UI.on('setTax', (lvl) => { const r = G.setTax(P(), lvl); UI.toast(`Tax rate: ${r.t.n.toLowerCase()}.`, r.t.stab < 0 ? 'bad' : 'good'); });
  UI.on('expandDep', (i) => toast(G.expandDeposit(P(), i), (r) => `${TYPE[r.d.type].dev}: ${r.d.name} now pays ${U.money(G.depositYearly(r.d))}/yr.`));
  UI.on('concession', (i) => toast(G.buyConcession(P(), i), (r) => `Concession for ${r.d.name}: +${U.money(G.depositYearly(r.d) * CONC.share)}/yr for ${CONC.years} years.`));
  UI.on('buyLand', (rid) => toast(G.buyLand(P(), rid), (r) => `${rname(rid)} is yours (${U.money(r.price)}).`));
  UI.on('lend', (arg) => { const [id, big] = arg.split(':'); toast(G.lend(P(), id, big === 'big'), (r) => `Lent ${U.money(r.loan.lent)} to ${name(id)}. They repay ${U.money(r.loan.owed)} over ${LOAN_YEARS} years.`); });
  UI.on('seize', (id) => toast(G.seizeCollateral(P(), id), (r) => (r.rid ? `You took ${rname(r.rid)} as payment.` : 'They have no land on your border. You have a reason for war instead.')));
  UI.on('forgive', (id) => toast(G.forgiveLoan(P(), id), () => 'Debt forgiven. They and the world think better of you.'));
  UI.on('industry', (k) => toast(G.startUpgrade(P(), k), (r) => `Installing: ${r.days} days, ${U.money(r.cost)}.`));
  UI.on('bonds', () => toast(G.issueBonds(P()), (r) => `War bonds sold: +${U.money(r.amt)} now. You repay with interest after the war.`));
  UI.on('bondDefault', () => toast(G.defaultBonds(P()), () => 'You refused to repay. Your people will not forget.'));

  // ================================================================== UI: Projects sections
  UI.addProject({ order: 1.2, render() {
    const me = P(), all = G.deposits();
    if (!all.length) return '';
    const owned = all.filter((d) => G.S.regions[d.rid].owner === me);
    const mineRows = owned.map((d) => {
      const lvl = G.depositLevel(d), chk = G.canExpand(me, d);
      return `<div class="row">${Icons.svg(TYPE[d.type].icon, 14)}<b>${U.esc(d.name)}</b><small class="pos">+${U.money(G.depositYearly(d))}/yr</small><span class="tag">${lvl}/${MAX_LVL}</span>${lvl < MAX_LVL ? (chk.ok ? UI.btn(TYPE[d.type].dev, 'expandDep', d.i, { cls: 'sm primary', tip: `Costs ${U.money(chk.cost)}. Pays 50% more.` }) : `<small class="dim">${U.esc(chk.why)}</small>`) : ''}</div>`;
    }).join('');
    const near = new Set(); for (const rid of G.owned[me] || []) for (const a of G.R[rid].adj) near.add(a);
    const held = all.filter((d) => { const c = G.concession(d); return c && c.by === me; });
    const heldRows = held.map((d) => `<div class="row">${Icons.svg(TYPE[d.type].icon, 14)}<b>${U.esc(d.name)}</b><small>concession in ${UI.countryLink(G.S.regions[d.rid].owner)} until ${U.date(G.concession(d).until)}</small><small class="pos">+${U.money(G.depositYearly(d) * CONC.share)}/yr</small></div>`).join('');
    const buy = all.filter((d) => G.S.regions[d.rid].owner !== me && !held.includes(d)).map((d) => ({ d, chk: G.canBuyLand(me, d.rid), con: G.canConcession(me, d), near: near.has(d.rid) }))
      .sort((a, b) => (b.chk.ok - a.chk.ok) || (b.con.ok - a.con.ok) || (b.near - a.near) || (G.depositYearly(b.d) - G.depositYearly(a.d))).slice(0, 6);
    const buyRows = buy.map(({ d, chk, con }) => `<div class="row">${Icons.svg(TYPE[d.type].icon, 14)}<b>${U.esc(d.name)}</b><small>${U.esc(rname(d.rid))}, ${UI.countryLink(G.S.regions[d.rid].owner)} · +${U.money(G.depositYearly(d))}/yr</small>${chk.ok ? UI.btn('Buy the land ' + U.money(chk.price), 'buyLand', d.rid, { cls: 'sm' }) : ''}${con.ok ? UI.btn('Concession ' + U.money(con.price), 'concession', d.i, { cls: 'sm', tip: `Your company works it: you get half the output for ${CONC.years} years. A war with them ends it.` }) : ''}${!chk.ok && !con.ok ? `<small class="dim">${U.esc(con.why)}</small>` : ''}</div>`).join('');
    return UI.section('Mines, oil and plantations', `<p class="hint">Real deposits appear on the map in the year they were found. Whoever owns the land earns from them every day: buy it, win it in a war, or take it for an unpaid debt. Where they will not sell, buy a concession, as Britain did for Persian oil in 1901.</p>
      ${mineRows || '<p class="hint">You own none yet.</p>'}${heldRows ? '<h4 class="list-h">Your concessions abroad</h4>' + heldRows : ''}${buyRows ? '<h4 class="list-h">Others you could get</h4>' + buyRows : ''}`, 'bolt');
  } });

  UI.addProject({ order: 1.4, render() {
    const me = P(), C = G.P, have = G.upgradesOf(C), cost = G.upgradeCost(C), each = (C.gdp || 0) * G.upgradeShare(me);
    const rows = UPG.filter((u) => offered().includes(u) || have.includes(u.k)).map((u) => {
      const done = have.includes(u.k), chk = G.canUpgrade(me, u.k), now = C.upgProg && C.upgProg.k === u.k;
      return `<div class="choice static ${done ? '' : chk.ok ? '' : 'dimmed'}"><b>${U.esc(u.name)}${done ? ' <span class="tag pos">done</span>' : ''}</b><small class="dim">${U.esc(u.note)}</small>
        ${now ? `<div class="row">${UI.bar(G.S.day - C.upgProg.start, C.upgProg.end - C.upgProg.start)}<small>${C.upgProg.end - G.S.day} days</small></div>` : done ? '' : chk.ok ? UI.btn('Install ' + U.money(cost), 'industry', u.k, { cls: 'sm primary' }) : `<small class="dim">${U.esc(chk.why)}</small>`}</div>`;
    }).join('');
    return UI.section('Industry upgrades', `<p class="hint">Pay once, earn more every day after. Each upgrade adds about <b>${U.money(each)}/yr</b> and pays for itself in about ${Math.max(1, Math.round(cost / Math.max(1e-9, each)))} years. Every factory you build makes each upgrade worth more.</p>
      ${have.length ? `<div class="row"><b>Industry income</b><small class="pos">+${U.money(G.industryIncome(C))}/yr</small></div>` : ''}<div class="choices">${rows}</div>`, 'gear');
  } });

  UI.addProject({ order: 1.6, render() {
    const me = P(), loans = st().loans.filter((l) => l.from === me && l.status !== 'done');
    const mineRows = loans.map((l) => `<div class="row">${UI.countryLink(l.to)}<small>${U.money(l.owed)} still owed · ${Math.round(l.rate * 100)}%</small>${l.status === 'default'
      ? `<small class="neg">stopped paying</small>${UI.btn('Seize land', 'seize', l.id, { cls: 'sm danger', tip: 'Take a region on your border. They will hate you for it.' })}${UI.btn('Forgive', 'forgive', l.id, { cls: 'sm' })}`
      : `<small class="pos">+${U.money(l.perDay)}/day</small>`}</div>`).join('');
    const offers = G.borrowers(me).slice(0, 5).map((o) => {
      const s = G.loanSize(me, o.id, false), b = G.loanSize(me, o.id, true), r = G.loanRate(o.id);
      return `<div class="row">${UI.countryLink(o.id)}<small class="dim">${Math.round(r * 100)}% a year${o.treasury < 0 ? ', in debt' : ''}${G.atWar(o.id) ? ', at war' : ''}</small>${UI.btn('Lend ' + U.money(s), 'lend', o.id + ':small', { cls: 'sm', disabled: !G.canLend(me, o.id, false).ok })}${UI.btn(U.money(b), 'lend', o.id + ':big', { cls: 'sm', disabled: !G.canLend(me, o.id, true).ok, tip: 'A bigger loan' })}</div>`;
    }).join('');
    return UI.section('Loans', `<p class="hint">Lend spare gold and get it back with interest over ${LOAN_YEARS} years. Countries that go broke, turn hostile or fight you may stop paying. Then you can seize land on your border.</p>
      ${mineRows}${offers ? '<h4 class="list-h">Who would borrow from you</h4>' + offers : '<p class="hint">Nobody needs a loan right now.</p>'}`, 'coin');
  } });

  UI.addProject({ order: 1.8, hidden: () => !G.atWar(P()) && !bondsOf(P()).list.length, render() {
    const me = P(), b = bondsOf(me), chk = G.canBonds(me), owed = U.sum(b.list, (x) => x.owed);
    return UI.section('War bonds', `<p class="hint">Borrow from your own people: about 3 months of revenue now, repaid with ${Math.round(BOND.interest * 100)}% interest over ${BOND.years} years once the war ends. Up to ${BOND.max} issues per war. The first one rallies the country.</p>
      ${owed ? `<div class="row"><b>You owe your people</b><small class="neg">${U.money(owed)}</small>${UI.btn('Refuse to repay', 'bondDefault', null, { cls: 'sm danger', tip: 'Stability −15 for two years, reputation −8, no bonds for ten years' })}</div>` : ''}
      <div class="row">${chk.ok ? UI.btn('Sell war bonds: +' + U.money(chk.amt), 'bonds', null, { cls: 'primary' }) : `<small class="dim">${U.esc(chk.why)}</small>`}</div>`, 'scroll');
  } });

  UI.addProject({ order: 1.9, render() {
    const C = G.P, p = G.tourismParts(C), n = { wonders: 'Wonders', games: year() >= 1896 ? 'The Olympics' : year() >= 1851 ? "World's Fair" : 'Festivals', visitors: 'Visitors to your cities' };
    const rows = Object.entries(p).filter(([, v]) => v > 1e-12).map(([k, v]) => `<div class="row"><b>${n[k]}</b><small class="pos">+${U.money(v)}/yr</small></div>`).join('');
    return UI.section('Tourism', `<p class="hint">Visitors come for wonders, the Olympics and big, calm cities. A war cuts tourism by two thirds. Host the games from the Diplomacy tab, build wonders above, and grow your cities.</p>${rows}`, 'star');
  } });

  // round menu: expand a deposit you own, or buy land that has one
  UI.radialExtras = UI.radialExtras || [];
  UI.radialExtras.push((out, rid) => {
    if (!rid) return;
    const ds = G.depositsIn(rid); if (!ds.length) return;
    const reg = G.S.regions[rid], me = P(), d = ds[0];
    if (reg.owner === me) {
      const chk = G.canExpand(me, d);
      out.splice(Math.max(0, out.length - 1), 0, { icon: TYPE[d.type].icon, tip: `${d.name}: +${U.money(G.depositYearly(d))}/yr.${chk.ok ? ` ${TYPE[d.type].dev} for ${U.money(chk.cost)}` : ' ' + chk.why}`, tone: 'good', run: () => { if (chk.ok) UI.act('expandDep', d.i); else UI.toast(chk.why, 'bad'); } });
    } else {
      const chk = G.canBuyLand(me, rid), con = G.canConcession(me, d);
      const tip = chk.ok ? 'Buy this land for ' + U.money(chk.price) : con.ok ? `Buy the concession for ${U.money(con.price)}: half the output for ${CONC.years} years` : con.why;
      out.splice(Math.max(0, out.length - 1), 0, { icon: 'coin', tip: `${d.name} (+${U.money(G.depositYearly(d))}/yr). ${tip}`, tone: 'good', run: () => { if (chk.ok) UI.act('buyLand', rid); else if (con.ok) UI.act('concession', d.i); else UI.toast(con.why, 'bad'); } });
    }
  });

  // ================================================================== Economy tab: tax rate and income beyond taxes
  const et = UI.tabs.find((t) => t.id === 'economy');
  if (et) {
    const base = et.render;
    et.render = function () {
      const html = base.call(this), C = G.P, b = C.lastBudget || G.budget(C), lvl = C.taxLvl == null ? 2 : C.taxLvl, t = taxOf(C);
      const seg = TAX.map((x, i) => UI.btn(x.n, 'setTax', i, { cls: 'sm' + (i === lvl ? ' primary' : ''), tip: `Taxes ×${x.mult}, stability ${x.stab >= 0 ? '+' : ''}${x.stab}${x.riot ? `, ${Math.round(x.riot * 100)}% chance of riots each month` : ''}` })).join('');
      const extra = [['deposits', 'Mines and oil'], ['industry', 'Industry'], ['tourism', 'Tourism'], ['tribute10', 'Tribute'], ['loansIn', 'Loans repaid'], ['reparationsIn', 'Reparations'], ['tribute', 'Vassals']]
        .filter(([k]) => b.rev[k]).map(([k, l]) => [l, '+' + U.money(b.rev[k])]);
      let h = `<div class="btnrow">${seg}</div><p class="hint">${t.mult > 1 ? `More gold, but stability ${t.stab} and a ${Math.round(t.riot * 100)}% monthly chance of tax riots.${t.mult >= 1.6 ? ' Conquered regions may rise up and break away.' : ''}` : t.mult < 1 ? `Less gold, but your people are happier (stability +${t.stab}).` : 'The usual rate. Raise it for cash, lower it to calm unrest.'}</p>`;
      if (extra.length) h += `<h4 class="list-h">Income beyond taxes</h4>` + UI.kv(extra);
      const sec = UI.section('Tax rate', h, 'scale');
      const at = html.indexOf('</section>');
      return at >= 0 ? html.slice(0, at + 10) + sec + html.slice(at + 10) : sec + html;
    };
  }

  // Trade tab: how much each route has grown
  const tt = UI.tabs.find((t) => t.id === 'trade');
  if (tt) {
    const base = tt.render;
    tt.render = function () {
      const html = base.call(this), me = P(), deals = G.tradesOf(me);
      if (!deals.length) return html;
      const rows = deals.slice().sort((a, b) => (b.grow || 0) - (a.grow || 0)).map((t) => {
        const o = t.a === me ? t.b : t.a, bo = ageBonus(t);
        return `<div class="row">${UI.countryLink(o)}<small class="dim">${((t.grow || 0) / 365).toFixed(1)} years</small>${UI.bar(bo, GROW.max)}<small class="${bo > 0 ? 'pos' : 'dim'}">+${Math.round(bo * 100)}%</small>${t.blocked ? '<small class="neg">blockaded</small>' : ''}</div>`;
      }).join('');
      return html + UI.section('Routes grow with time', `<p class="hint">Each deal earns ${Math.round(GROW.perYear * 100)}% more for every year it runs, up to +${Math.round(GROW.max * 100)}%. A blockade sets it back, and a war ends it.</p>${rows}`, 'trend');
    };
  }
})();

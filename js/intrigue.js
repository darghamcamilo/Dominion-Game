// Statecraft beyond war, each gated by era and tied into gold and world opinion:
//  spies, random world events, the space race, world wonders, elections and revolutions,
//  arms deals, independence movements and nuclear deterrence.
(function () {
  const P = () => G.S.player;
  const year = () => G.E.year + (G.S ? G.S.day / 365.25 : 0);
  // daily revenue, never zero: a missing or empty budget must not make things free
  const rev = (c) => Math.max((c.lastBudget && c.lastBudget.revenue) || G.budget(c).revenue || 0, (c.gdp || 0) * 0.02 / 365, 1e-6);
  const months = (c, m) => rev(c) * 30 * m;
  const addMod = (c, m) => { c.mods = c.mods || []; c.mods.push(m); };
  const rep = (id, d) => { const c = G.c(id); c.reputation = U.clamp(c.reputation + d, 0, 100); };
  const mine = (ids) => ids.includes(P());
  const worldRel = (id, d, except = [], cap = 100) => { for (const o of G.alive()) if (o.id !== id && !except.includes(o.id)) G.setRel(id, o.id, Math.min(cap, G.rel(id, o.id) + d)); };
  const st = () => G.S.intr = G.S.intr || { spyCd: {}, ops: [], wonders: {}, wprog: {}, space: { first: {}, done: {}, prog: {} }, arms: [], nprog: {}, treaty: {}, world: [], nextElection: null };
  const name = (id) => (G.c(id) ? G.c(id).name : 'another country');
  const rname = (rid) => (G.R[rid] ? G.R[rid].name : 'a province');
  const log = (t, ids, good) => G.log(t, mine(ids) ? (good ? 'good' : 'bad') : 'world', ids);

  // ================================================================== SPIES
  const MISSIONS = {
    steal: { icon: 'flask', k: 1.0, name: () => (year() < 1700 ? 'Steal their secrets' : 'Steal technology'),
      what: 'Your agents copy one invention they know and you do not. You get it for free.' },
    sabotage: { icon: 'flame', k: 0.8, name: () => (year() < 1760 ? 'Burn their workshops' : year() < 1990 ? 'Sabotage a factory' : 'Sabotage their industry'),
      what: 'Their richest region loses 7% of its wealth and their taxes drop 6% for half a year.' },
    revolt: { icon: 'users', k: 0.9, name: () => 'Stir up a revolt',
      what: 'Fund rebels and agitators. Their stability falls by 12 at once and keeps sinking for half a year.' },
    coup: { icon: 'crown', k: 1.6, name: () => 'Back a coup',
      what: 'Arm and pay their officers to seize power. If it works, a military government takes over and owes you. Needs them below 50 stability.' },
  };
  Object.assign(G, {
    SPY: MISSIONS,
    spyCost(me, t, k) { return Math.max(months(this.c(me), 0.5), months(this.c(t), 0.25)) * MISSIONS[k].k; },
    spyOdds(me, t, k) {
      const A = this.c(me), B = this.c(t);
      let o = 0.55 + (50 - B.stability) / 200 + (A.techs.length - B.techs.length) / 80;
      if (B.gov === 'com' || B.gov === 'jun') o -= 0.1; if (B.gov === 'dem') o += 0.05;
      if (k === 'coup') o -= 0.15;
      o -= 0.1 * Math.max(0, Math.log10(this.strength(B) / Math.max(1e-9, this.strength(A))));
      return U.clamp(o, 0.1, 0.85);
    },
    stealable(me, t) {
      const A = this.c(me), B = this.c(t);
      const all = B.techs.filter((x) => !A.techs.includes(x));
      const open = all.filter((x) => this.techState(A, x) === 'open');
      return open.length ? open : all.filter((x) => (this.techTier ? true : true));
    },
    canSpy(me, t, k) {
      const B = this.c(t);
      if (!B || !B.alive || t === me) return { ok: false, why: 'Not possible.' };
      const cd = st().spyCd[me + '>' + t];
      if (cd && cd > this.S.day) return { ok: false, why: `Your network there is lying low for ${cd - this.S.day} more days.` };
      if (k === 'steal' && !this.stealable(me, t).length) return { ok: false, why: 'They know nothing you could use yet.' };
      if (k === 'coup' && B.stability >= 50) return { ok: false, why: 'Their government is too secure (needs under 50 stability).' };
      if (k === 'coup' && B.gov === 'jun') return { ok: false, why: 'The army already rules there.' };
      const cost = this.spyCost(me, t, k);
      if (this.c(me).treasury < cost) return { ok: false, why: 'Not enough money (' + U.money(cost) + ').' };
      return { ok: true, cost, odds: this.spyOdds(me, t, k) };
    },
    spy(me, t, k) {
      const chk = this.canSpy(me, t, k); if (!chk.ok) return chk;
      const A = this.c(me), B = this.c(t), S = this.S;
      A.treasury -= chk.cost;
      st().spyCd[me + '>' + t] = S.day + 120;
      const won = U.rng() < chk.odds, caught = U.rng() < (won ? 0.12 : 0.7);
      let text = '';
      if (won) {
        if (k === 'steal') { const list = this.stealable(me, t), id = list[Math.floor(U.rng() * list.length)]; A.techs.push(id); A.fx = this.techFx(A); text = `Your agents stole ${this.techName(id)} from ${B.name}.`; }
        if (k === 'sabotage') {
          const rid = (this.owned[t] || []).slice().sort((a, b) => S.regions[b].gdp - S.regions[a].gdp)[0];
          if (rid) { S.regions[rid].gdp *= 0.93; const bd = S.builds && S.builds[rid]; if (bd && bd.factory) { bd.factory--; if (typeof World !== 'undefined' && World.cities.length) World.buildCities(); MapView.dirty = true; } }
          addMod(B, { name: 'Sabotage', days: 180, income: -0.06 }); this.refreshStats(B);
          text = `Saboteurs struck ${rid ? this.R[rid].name : B.name}. Their industry is reeling.`;
        }
        if (k === 'revolt') { B.stability = Math.max(0, B.stability - 12); addMod(B, { name: 'Unrest stirred from abroad', days: 180, stab: -6 }); text = `Riots and strikes spread across ${B.name}.`; }
        if (k === 'coup') {
          const to = this.availableGovs().includes('jun') ? 'jun' : this.availableGovs()[0];
          this.changeGov(B, to, { force: true, hit: 0, reason: 'coup' }); B.stability = 35;
          this.setRel(me, t, Math.max(55, this.rel(me, t) + 40));
          text = `The coup in ${B.name} worked. The new rulers know who paid for it.`;
          if (!caught) log(`Coup in ${B.name}: the army has seized power.`, [t], false);
        }
      } else text = k === 'coup' ? `The coup in ${B.name} collapsed before it began.` : `The mission in ${B.name} failed.`;
      if (caught) {
        this.setRel(me, t, this.rel(me, t) - (k === 'coup' ? 45 : 28)); rep(me, k === 'coup' ? -10 : -5);
        A.infamy = (A.infamy || 0) + (k === 'coup' ? 6 : 2);
        text += ` Your agents were caught. ${B.name} is furious and the world is talking.`;
        log(`${B.name} caught spies from ${A.name}${k === 'coup' ? ' plotting a coup' : ''}.`, [me, t], false);
      }
      st().ops.unshift({ day: S.day, me, t, k, won, caught }); st().ops = st().ops.slice(0, 12);
      return { ok: true, won, caught, text };
    },
  });

  // ================================================================== WORLD EVENTS
  const E = G.EVENTS;
  const oilRank = () => { const l = G.alive().map((c) => (c.res && c.res.oil) || 0).sort((a, b) => a - b); return { lo: l[Math.floor(l.length * 0.4)], hi: l[Math.floor(l.length * 0.85)] }; };
  const WEV = {
    pandemic: { since: -9999, w: 1, title: () => (year() < 1900 ? 'Plague' : year() < 1950 ? 'Pandemic flu' : 'Pandemic'),
      world: () => (year() < 1900 ? 'Plague is spreading along the trade routes.' : 'A new disease is spreading around the world.'),
      ai: (c) => addMod(c, { name: 'Pandemic', days: 240, stab: -5, income: -0.08 }) },
    crash: { since: 1700, w: 0.8, title: () => (year() < 1900 ? 'Financial panic' : 'Stock market crash'),
      world: () => (year() < 1900 ? 'Banks are failing in the great trading cities.' : 'Stock markets have crashed around the world.'),
      who: (c, med) => c.gdp >= med, ai: (c) => addMod(c, { name: 'Market crash', days: 365, stab: -4, income: -0.12 }) },
    oil: { since: 1950, w: 0.8, title: () => 'Oil shock', world: () => 'Oil producers have cut supply and prices have tripled.',
      ai: (c, r) => { const o = (c.res && c.res.oil) || 0; if (o >= r.hi) addMod(c, { name: 'Oil windfall', days: 365, income: 0.12 }); else if (o <= r.lo) addMod(c, { name: 'Oil shock', days: 365, income: -0.08, stab: -3 }); } },
    rush: { since: 1500, w: 1.2, title: () => (year() < 1500 ? 'Silver strike' : year() < 1930 ? 'Gold rush' : 'Oil discovery'), world: () => '' },
  };
  E.w_pandemic = { title: 'Pandemic', chance: () => 0, fire: () => null, ai: () => 0, text: () => (year() < 1900 ? 'Plague has reached your ports. People are dying in the cities and fear is spreading faster than the sickness.' : 'A new disease has reached your country. Hospitals are filling up.'),
    choices: [
      { label: 'Close the borders and quarantine', hint: 'Taxes −14% and trade −30% for 8 months, but only −2 stability.', apply: (c) => { addMod(c, { name: 'Quarantine', days: 240, stab: -2, income: -0.14, trade: -0.3 }); return 'The country holds its breath behind closed doors.'; } },
      { label: 'Keep the country open', hint: 'Taxes only −4%, but −10 stability as the sickness spreads.', apply: (c) => { addMod(c, { name: 'Pandemic', days: 240, stab: -10, income: -0.04 }); return 'Trade goes on. So does the dying.'; } },
    ] };
  E.w_crash = { title: 'Market crash', chance: () => 0, fire: () => null, ai: () => 0, text: () => (year() < 1900 ? 'Your great banking houses are failing one after another. Merchants cannot get credit.' : 'The stock market has crashed. Banks are on the edge and savings are vanishing.'),
    choices: [
      { label: 'Bail out the banks', hint: (c) => `Costs ${U.money(months(c, 2))}. Taxes −5% for a year.`, ok: (c) => c.treasury >= months(c, 2), apply: (c) => { c.treasury -= months(c, 2); addMod(c, { name: 'Bailout', days: 365, income: -0.05, stab: -1 }); return 'The banks survive on public money.'; } },
      { label: 'Let them fail', hint: 'Free, but taxes −15% and −6 stability for a year.', apply: (c) => { addMod(c, { name: 'Depression', days: 365, income: -0.15, stab: -6 }); return 'Factories close and queues form.'; } },
    ] };
  E.w_oilIn = { title: 'Oil shock', chance: () => 0, fire: () => null, ai: () => 0, text: () => 'Oil producers have cut supply and the price has tripled. Your country runs on imported oil.',
    choices: [
      { label: 'Ration fuel', hint: 'Taxes −4% and −5 stability for a year.', apply: (c) => { addMod(c, { name: 'Fuel rationing', days: 365, income: -0.04, stab: -5 }); return 'Queues at every petrol station.'; } },
      { label: 'Pay any price', hint: (c) => `Costs ${U.money(months(c, 1.5))} now, no other harm.`, ok: (c) => c.treasury >= months(c, 1.5), apply: (c) => { c.treasury -= months(c, 1.5); return 'The tankers keep coming, at a price.'; } },
    ] };
  E.w_oilOut = { title: 'Oil boom', chance: () => 0, fire: () => null, ai: () => 0, text: () => 'Producers have cut supply and the oil price has tripled. You sell oil to the world.',
    choices: [
      { label: 'Raise prices with them', hint: 'Taxes +15% for a year. Oil importers resent you (−6 relations).', apply: (c) => { addMod(c, { name: 'Oil windfall', days: 365, income: 0.15 }); const r = oilRank(); for (const o of G.alive()) if (o.id !== c.id && (o.res && o.res.oil || 0) <= r.lo) G.addRel(c.id, o.id, -6); return 'The money pours in.'; } },
      { label: 'Keep your prices fair', hint: 'Taxes +6% for a year and importers thank you (+6 relations).', apply: (c) => { addMod(c, { name: 'Oil windfall', days: 365, income: 0.06 }); const r = oilRank(); for (const o of G.alive()) if (o.id !== c.id && (o.res && o.res.oil || 0) <= r.lo) G.addRel(c.id, o.id, 6); rep(c.id, 3); return 'The world remembers who kept the lights on.'; } },
    ] };
  E.w_rush = { title: 'A rich find', chance: () => 0, fire: () => null, ai: () => 0, text: (c, d) => `${d.what} has been found in ${rname(d.rid)}. Prospectors are pouring in.`,
    choices: [
      { label: 'Welcome the prospectors', hint: 'The region grows 25% richer. −3 stability from the chaos.', apply: (c, d) => { if (G.S.regions[d.rid]) G.S.regions[d.rid].gdp *= 1.25; c.stability = Math.max(0, c.stability - 3); G.refreshStats(c); return 'Boom towns spring up overnight.'; } },
      { label: 'Claim it for the state', hint: (c) => `${U.money(months(c, 2))} straight into the treasury, the region grows 10%.`, apply: (c, d) => { if (G.S.regions[d.rid]) G.S.regions[d.rid].gdp *= 1.1; c.treasury += months(c, 2); G.refreshStats(c); return 'The state mint runs day and night.'; } },
    ] };

  function worldEvent(force) {
    const S = G.S, y = year();
    const opts = Object.entries(WEV).filter(([k, v]) => y >= v.since && (!force || k === force));
    if (!opts.length) return;
    let roll = U.rng() * U.sum(opts, ([, v]) => v.w), type = opts[0][0];
    for (const [k, v] of opts) { roll -= v.w; if (roll <= 0) { type = k; break; } }
    const ev = WEV[type], me = P(), C = G.P;
    st().world.unshift({ day: S.day, type, title: ev.title() }); st().world = st().world.slice(0, 6);
    if (type === 'rush') {
      const pool = U.rng() < 0.3 ? (G.owned[me] || []) : Object.keys(S.regions).filter((r) => S.regions[r].owner);
      const rid = pool[Math.floor(U.rng() * pool.length)]; if (!rid) return;
      const owner = S.regions[rid].owner, what = y < 1500 ? 'Silver' : y < 1930 ? 'Gold' : y < 2000 ? 'Oil' : 'Rare metals';
      if (owner === me) G.fireEvent(C, 'w_rush', { rid, what });
      else { S.regions[rid].gdp *= 1.2; G.refreshStats(G.c(owner)); log(`${what} found in ${G.R[rid].name}. ${name(owner)} gets richer.`, [owner], true); }
      return;
    }
    const med = (() => { const l = G.alive().map((c) => c.gdp).sort((a, b) => a - b); return l[Math.floor(l.length / 2)]; })();
    const r = oilRank();
    G.log(`${ev.title()}: ${ev.world()}`, 'world', []);
    for (const c of G.alive()) {
      if (ev.who && !ev.who(c, med)) continue;
      if (c.id === me) {
        if (type === 'oil') { const o = (c.res && c.res.oil) || 0; if (o >= r.hi) G.fireEvent(c, 'w_oilOut', {}); else if (o <= r.lo) G.fireEvent(c, 'w_oilIn', {}); }
        else G.fireEvent(c, 'w_' + type, {});
      } else ev.ai(c, r);
    }
  }

  G.worldEvent = worldEvent;

  // ================================================================== SPACE RACE
  const SPACE = {
    sat: { since: 1955, m: 4, days: 540, name: 'First satellite' },
    man: { since: 1959, m: 5, days: 540, req: 'sat', name: 'First person in space' },
    moon: { since: 1964, m: 9, days: 900, req: 'man', name: 'Moon landing' },
    station: { since: 1975, m: 6, days: 720, req: 'man', name: 'Space station' },
  };
  const spaceDone = (id) => st().space.done[id] || [];
  Object.assign(G, {
    SPACE,
    canSpace(id, k) {
      const d = SPACE[k], s = st().space, C = this.c(id);
      if (year() < d.since) return { ok: false, why: `Not before ${d.since}.` };
      if (spaceDone(id).includes(k)) return { ok: false, why: 'Done.' };
      if (d.req && !spaceDone(id).includes(d.req)) return { ok: false, why: `Needs ${SPACE[d.req].name.toLowerCase()} first.` };
      if (s.prog[id]) return { ok: false, why: 'One space program at a time.' };
      const cost = months(C, d.m);
      if (C.treasury < cost) return { ok: false, why: 'Not enough money (' + U.money(cost) + ').' };
      return { ok: true, cost };
    },
    startSpace(id, k) { const chk = this.canSpace(id, k); if (!chk.ok) return chk; this.c(id).treasury -= chk.cost; st().space.prog[id] = { k, end: this.S.day + SPACE[k].days, start: this.S.day }; return { ok: true, cost: chk.cost, days: SPACE[k].days }; },
    finishSpace(id, k) {
      const s = st().space, C = this.c(id), first = !s.first[k];
      (s.done[id] = s.done[id] || []).push(k); delete s.prog[id];
      if (first) { s.first[k] = id; rep(id, 10); worldRel(id, 5, [], 80); addMod(C, { name: SPACE[k].name, days: 365, stab: 8, income: 0.03 }); }
      else { rep(id, 3); addMod(C, { name: SPACE[k].name, days: 240, stab: 4 }); }
      log(first ? `${C.name} is first in the world: ${SPACE[k].name.toLowerCase()}! The whole planet is watching.` : `${C.name} has achieved a ${SPACE[k].name.toLowerCase().replace(/^first /, '')}.`, [id], true);
      if (id === P()) UI.toast(`${SPACE[k].name}${first ? ': first in the world!' : '.'}`, 'good');
    },
  });

  // ================================================================== WONDERS
  const WONDERS = {
    wall: { until: 1700, m: 10, days: 1095, name: () => 'Great Wall', what: 'Your troops defending your own land fight 12% harder.' },
    canal: { m: 12, days: 1095, name: () => (year() < 1850 ? 'Grand Canal' : 'Suez Canal'), what: 'Trade deals earn 15% more. +5 relations with every trade partner.' },
    panama: { since: 1880, m: 14, days: 1095, name: () => 'Panama Canal', what: 'Trade deals earn 20% more, and every seafaring nation thanks you (+4 relations with coastal countries).' },
    railway: { since: 1860, m: 10, days: 1095, name: () => 'Trans-Siberian Railway', what: 'Taxes +5%, and your armies on your own soil are always well supplied.' },
    tower: { m: 8, days: 900, name: () => (year() < 1700 ? 'Grand Cathedral' : year() < 1950 ? 'Eiffel Tower' : 'World\'s tallest tower'), what: '+8 reputation and +4 stability for good. Visitors bring trade.' },
    dam: { since: 1930, m: 9, days: 1095, name: () => 'Hoover Dam', what: 'Taxes +4% and +2 stability: cheap power for every factory.' },
  };
  const wonderOf = (id, k) => st().wonders[k] === id;
  Object.assign(G, {
    WONDERS,
    hasWonder(id, k) { return G.S && G.S.intr ? wonderOf(id, k) : false; },
    canWonder(id, k) {
      const d = WONDERS[k], s = st(), C = this.c(id), y = year();
      if (d.since && y < d.since) return { ok: false, why: `Not before ${d.since}.` };
      if (d.until && y > d.until) return { ok: false, why: 'The age for this has passed.' };
      if (s.wonders[k]) return { ok: false, why: `${name(s.wonders[k])} already built it.` };
      if (s.wprog[id]) return { ok: false, why: 'One wonder at a time.' };
      if ((k === 'canal' || k === 'panama') && !C.coastal) return { ok: false, why: 'Needs a coastline.' };
      const cost = months(C, d.m);
      if (C.treasury < cost) return { ok: false, why: 'Not enough money (' + U.money(cost) + ').' };
      return { ok: true, cost };
    },
    startWonder(id, k) { const chk = this.canWonder(id, k); if (!chk.ok) return chk; this.c(id).treasury -= chk.cost; st().wprog[id] = { k, end: this.S.day + WONDERS[k].days, start: this.S.day, paid: chk.cost, name: WONDERS[k].name() }; return { ok: true, cost: chk.cost, days: WONDERS[k].days }; },
    finishWonder(id) {
      const s = st(), p = s.wprog[id], C = this.c(id); delete s.wprog[id];
      if (s.wonders[p.k]) { C.treasury += p.paid * 0.5; if (id === P()) UI.toast(`${name(s.wonders[p.k])} finished the ${p.name} first. Half the money comes back.`, 'bad'); return; }
      s.wonders[p.k] = id; s.wname = s.wname || {}; s.wname[p.k] = p.name;
      if (p.k === 'canal') for (const t of this.tradesOf(id)) this.addRel(id, t.a === id ? t.b : t.a, 5);
      if (p.k === 'panama') for (const o of this.alive()) if (o.coastal && o.id !== id) this.addRel(id, o.id, 4);
      if (p.k === 'tower') rep(id, 8);
      log(`${C.name} has completed the ${p.name}, a wonder of the world.`, [id], true);
      if (id === P()) UI.toast(`The ${p.name} is complete!`, 'good');
      // anyone else building it gets half back
      for (const o in s.wprog) if (s.wprog[o].k === p.k) { this.c(o).treasury += s.wprog[o].paid * 0.5; if (o === P()) UI.toast(`${C.name} finished the ${p.name} first. Half your money comes back.`, 'bad'); delete s.wprog[o]; }
    },
  });

  // ================================================================== ARMS DEALS
  Object.assign(G, {
    armsDeal(me, warId, side) {
      const war = this.S.wars.find((w) => w.id === warId); if (!war) return { ok: false, why: 'That war is over.' };
      if (war.a.includes(me) || war.b.includes(me)) return { ok: false, why: 'You are fighting in it.' };
      const s = st(); s.arms = s.arms.filter((d) => !(d.me === me && d.war === warId));
      if (side) s.arms.push({ me, war: warId, side, since: this.S.day });
      return { ok: true };
    },
    armsFor(me) { return st().arms.filter((d) => d.me === me); },
    armsIncome(d) {
      const war = this.S.wars.find((w) => w.id === d.war); if (!war) return 0;
      const buy = d.side === 'both' ? [war.leadA, war.leadB] : [d.side === 'a' ? war.leadA : war.leadB];
      return U.sum(buy, (id) => rev(this.c(id)) * 0.03);
    },
  });

  // ================================================================== NUCLEAR WEAPONS
  const nukeName = () => (year() < 1952 ? 'Atomic bomb' : 'Nuclear weapons');
  Object.assign(G, {
    hasNuke(id) { const c = this.c(id); return !!(c && c.nuke); },
    canNuke(id) {
      const C = this.c(id);
      if (year() < 1942) return { ok: false, why: 'Not before 1942.' };
      if (C.nuke) return { ok: false, why: 'You already have them.' };
      if (st().nprog[id]) return { ok: false, why: 'Already being built.' };
      const cost = months(C, 10);
      if (C.treasury < cost) return { ok: false, why: 'Not enough money (' + U.money(cost) + ').' };
      return { ok: true, cost, days: year() < 1960 ? 1095 : 730 };
    },
    startNuke(id) { const chk = this.canNuke(id); if (!chk.ok) return chk; this.c(id).treasury -= chk.cost; st().nprog[id] = { end: this.S.day + chk.days, start: this.S.day }; return chk; },
    finishNuke(id) {
      const C = this.c(id); delete st().nprog[id]; C.nuke = true;
      const friends = this.pactPartners(id, ['alliance', 'defensive']);
      worldRel(id, -8, friends); rep(id, -6);
      log(`${C.name} has tested ${year() < 1952 ? 'an atomic bomb' : 'a nuclear weapon'}. No one will dare invade them now, and everyone is afraid.`, [id], false);
      if (id === P()) UI.toast(`${nukeName()} ready. No AI country will invade you.`, 'good');
    },
    canTreaty(id) {
      const C = this.c(id);
      if (!C.nuke) return { ok: false, why: 'Only nuclear powers can sign.' };
      const others = this.alive().filter((o) => o.nuke && o.id !== id);
      if (!others.length) return { ok: false, why: 'No other nuclear power to sign with.' };
      const t = st().treaty[id]; if (t && t > this.S.day) return { ok: false, why: `Your last treaty runs ${Math.ceil((t - this.S.day) / 365)} more years.` };
      return { ok: true, others };
    },
    signTreaty(id) {
      const chk = this.canTreaty(id); if (!chk.ok) return chk;
      st().treaty[id] = this.S.day + 3650;
      for (const o of chk.others) this.addRel(id, o.id, 15);
      worldRel(id, 3); rep(id, 5); addMod(this.c(id), { name: 'Arms treaty', days: 365, stab: 3 });
      log(`${name(id)} signed an arms control treaty with ${chk.others.length} nuclear power${chk.others.length > 1 ? 's' : ''}.`, [id], true);
      return { ok: true, n: chk.others.length };
    },
  });
  // deterrence: no AI attacks a nuclear power
  const baseCan = G.canDeclare;
  G.canDeclare = function (a, b) {
    const r = baseCan.call(this, a, b);
    if (r.ok && a !== this.S.player && this.hasNuke(b)) return { ok: false, why: 'They have nuclear weapons.' };
    return r;
  };

  // ================================================================== ELECTIONS AND REVOLUTION
  const winOdds = (c) => U.clamp((c.stability - (c.weariness || 0) * 0.3) / 70, 0.08, 0.95);
  const vote = (c, bonus) => {
    const won = U.rng() < Math.min(0.97, winOdds(c) + bonus);
    if (won) { addMod(c, { name: 'Fresh mandate', days: 365, stab: 6 }); return 'You won the election. The people have spoken for you.'; }
    addMod(c, { name: 'Lost the election', days: 365, stab: -6, income: -0.03 });
    c.weariness = Math.max(0, (c.weariness || 0) - 20);
    return 'You lost the election. The new cabinet changes course, but you keep your country.';
  };
  E.w_election = { title: 'Election', chance: () => 0, fire: () => null, ai: () => 0,
    text: (c) => `The country votes this month. Polls give you about ${Math.round(winOdds(c) * 100)}% to win. Unhappy voters and a long war count against you.`,
    choices: [
      { label: 'Campaign hard', hint: (c) => `Costs ${U.money(months(c, 1))}. Your odds +15%.`, ok: (c) => c.treasury >= months(c, 1), apply: (c) => { c.treasury -= months(c, 1); return vote(c, 0.15); } },
      { label: 'Promise tax cuts', hint: 'Taxes −5% for two years. Your odds +20%.', apply: (c) => { addMod(c, { name: 'Tax cuts', days: 730, income: -0.05 }); return vote(c, 0.2); } },
      { label: 'Let your record speak', hint: 'Free.', apply: (c) => vote(c, 0) },
    ] };
  E.w_revolution = { title: 'Revolution', chance: () => 0, fire: () => null, ai: () => 0,
    text: () => 'Crowds have filled the capital and soldiers are refusing orders. The people want a new government.',
    choices: [
      { label: 'Crush it', hint: 'Lose 15% of your army. +12 stability, but the world turns against you.', apply: (c) => { c.troops *= 0.85; c.stability = Math.min(100, c.stability + 12); worldRel(c.id, -4); rep(c.id, -6); c.infamy = (c.infamy || 0) + 5; return 'The square is cleared. Nobody will forget it.'; } },
      { label: 'Give in to reform', hint: (c, d) => `Your government becomes a ${G.govName(d.to)}. Stability resets to 45.`, apply: (c, d) => { G.changeGov(c, d.to, { force: true, hit: 0, reason: 'revolution' }); c.stability = 45; rep(c.id, 4); return `A ${G.govName(d.to)} takes power peacefully.`; } },
    ] };

  // ================================================================== INDEPENDENCE MOVEMENTS
  E.w_indep = { title: 'Independence movement', chance: () => 0, fire: () => null, ai: () => 0,
    text: (c, d) => `The people of ${rname(d.rid)} are marching for independence. They want to be ${name(d.core)} again.`,
    choices: [
      { label: 'Grant independence', hint: (c, d) => `${rname(d.rid)} becomes free. They become friendly and the world respects you.`, ok: (c, d) => !!G.S.regions[d.rid] && !!G.c(d.core) && G.S.regions[d.rid].owner === c.id && (G.owned[c.id] || []).length > 1, apply: (c, d) => { const r = G.liberate(c.id, d.core, [d.rid]); return r.ok ? `${name(d.core)} is free.` : r.why; } },
      { label: 'Promise more rights', hint: 'The region calms down (better integration). −2 stability.', apply: (c, d) => { const r = G.S.regions[d.rid]; if (r) r.integ = Math.min(1, r.integ + 0.15); c.stability = Math.max(0, c.stability - 2); return 'The marches end, for now.'; } },
      { label: 'Crush the movement', hint: 'Lose 3% of your army and reputation. It may rise again.', apply: (c, d) => { c.troops *= 0.97; rep(c.id, -5); worldRel(c.id, -2); c.infamy = (c.infamy || 0) + 3; return 'Soldiers clear the streets.'; } },
    ] };

  // ================================================================== HOOKS
  let frontWar = new Map();
  const baseSide = G.sidePower;
  G.sidePower = function (f, id, role, enemy, soilId) {
    const r = baseSide.call(this, f, id, role, enemy, soilId);
    if (!this.S.intr) return r;
    if (role === 'def' && soilId === id && this.hasWonder(id, 'wall')) r.p *= 1.12;
    const war = frontWar.get(f);
    if (war) for (const d of st().arms) if (d.war === war.id) {
      const side = this.sideOf(war, id);
      if (d.side === 'both' || d.side === side) r.p *= 1.08;
    }
    return r;
  };
  const baseRail = G.hasRail;
  if (baseRail) G.hasRail = function (id) { return baseRail.call(this, id) || this.hasWonder(id, 'railway'); };

  G.register({
    init() { initNukes(); },
    load() { st(); },
    daily(S) {
      const s = st();
      frontWar = new Map(); for (const w of S.wars) for (const f of w.fronts) frontWar.set(f, w);
      for (const id in s.space.prog) if (s.space.prog[id].end <= S.day) { if (G.c(id).alive) G.finishSpace(id, s.space.prog[id].k); else delete s.space.prog[id]; }
      for (const id in s.wprog) if (s.wprog[id].end <= S.day) { if (G.c(id).alive) G.finishWonder(id); else delete s.wprog[id]; }
      for (const id in s.nprog) if (s.nprog[id].end <= S.day) { if (G.c(id).alive) G.finishNuke(id); else delete s.nprog[id]; }
      // arms deals end with their war
      const live = new Set(S.wars.map((w) => w.id));
      for (const d of s.arms) if (!live.has(d.war) && d.me === P()) UI.toast('A war you were arming has ended. That deal is over.', 'info');
      s.arms = s.arms.filter((d) => live.has(d.war));
      // a democracy votes every four years
      const C = G.P;
      if (C && C.gov === 'dem') {
        if (s.nextElection == null || s.nextElection < S.day - 400) s.nextElection = S.day + 60 + Math.floor(U.rng() * 1400);
        if (S.day >= s.nextElection) { s.nextElection = S.day + 1461; G.fireEvent(C, 'w_election', {}); }
      }
    },
    monthly(S) {
      const s = st(), y = year(), me = P();
      if (U.rng() < 0.035) worldEvent();
      // arms dealing: relations move every month, selling to both sides may be exposed
      for (const d of s.arms.slice()) {
        const war = S.wars.find((w) => w.id === d.war); if (!war) continue;
        const A = war.leadA, B = war.leadB;
        if (d.side === 'both') {
          if (U.rng() < 0.12) {
            G.addRel(d.me, A, -25); G.addRel(d.me, B, -25); rep(d.me, -8);
            s.arms = s.arms.filter((x) => x !== d);
            log(`${name(d.me)} was caught selling weapons to both ${name(A)} and ${name(B)}. Both are furious.`, [d.me, A, B], false);
          } else { G.addRel(d.me, A, 1); G.addRel(d.me, B, 1); }
        } else {
          const buyer = d.side === 'a' ? A : B, other = d.side === 'a' ? B : A;
          G.setRel(d.me, buyer, Math.min(85, G.rel(d.me, buyer) + 3)); G.addRel(d.me, other, -4);
        }
      }
      // AI spies against the player
      for (const c of G.alive()) {
        if (c.id === me || G.rel(c.id, me) > -25 || U.rng() > 0.015) continue;
        const k = U.rng() < 0.5 ? 'sabotage' : 'revolt';
        const r = G.spy.call(G, c.id, me, k);
        if (r.ok && (r.won || r.caught)) G.log(r.caught ? `Your police caught agents from ${c.name} trying to ${k === 'revolt' ? 'stir up unrest' : 'sabotage your industry'}.` : `Strikes and sabotage hit your country. Some say foreign money is behind it.`, r.caught ? 'diplo' : 'bad', [me, c.id]);
      }
      // revolution in a crumbling autocracy (the player)
      const C = G.P;
      if (C && C.gov !== 'dem' && C.gov !== 'rep' && C.stability < 12 && U.rng() < 0.15 && !(S.pendingEvents || []).length) {
        const to = ['dem', 'rep'].find((g) => G.availableGovs().includes(g));
        if (to) G.fireEvent(C, 'w_revolution', { to });
      }
      // independence movements, 1850 to 2000
      if (y >= 1850 && y <= 2000) {
        for (const rid in S.regions) {
          const r = S.regions[rid], owner = r.owner;
          if (!owner || !r.core || r.core === owner || !G.c(r.core)) continue;
          const O = G.c(owner); if ((G.owned[owner] || []).length < 2 || G.atWar(owner)) continue;
          if (r.integ > 0.75 && O.stability > 40) continue;
          if (U.rng() > (y >= 1945 ? 0.012 : 0.005)) continue;
          if (owner === me) { if (!(S.pendingEvents || []).length) G.fireEvent(O, 'w_indep', { rid, core: r.core }); continue; }
          if (U.rng() < 0.55) G.liberate(owner, r.core, [rid]); else O.stability = Math.max(0, O.stability - 3);
        }
      }
      // the AI: space programs, wonders and the bomb for the great powers
      const big = G.alive().filter((c) => c.id !== me).sort((a, b) => b.gdp - a.gdp).slice(0, 6);
      for (const c of big) {
        if (y >= 1955 && !s.space.prog[c.id] && U.rng() < 0.05) { const k = Object.keys(SPACE).find((k) => G.canSpace(c.id, k).ok); if (k) G.startSpace(c.id, k); }
        if (!s.wprog[c.id] && U.rng() < 0.01) { const ks = Object.keys(WONDERS).filter((k) => G.canWonder(c.id, k).ok); if (ks.length) G.startWonder(c.id, ks[Math.floor(U.rng() * ks.length)]); }
        if (y >= 1945 && U.rng() < (big.indexOf(c) < 3 ? 0.03 : 0.006) && G.canNuke(c.id).ok) G.startNuke(c.id);
      }
    },
    budget(c, b) {
      if (!G.S.intr) return;
      const s = st();
      for (const d of s.arms) if (d.me === c.id) { const v = G.armsIncome(d); if (v) b.rev.arms = (b.rev.arms || 0) + v; }
      if (wonderOf(c.id, 'canal') && b.rev.trade) b.rev.trade *= 1.15;
      if (wonderOf(c.id, 'panama') && b.rev.trade) b.rev.trade *= 1.2;
      if (b.rev.tax) { let m = 1; if (wonderOf(c.id, 'railway')) m += 0.05; if (wonderOf(c.id, 'dam')) m += 0.04; if (wonderOf(c.id, 'tower')) m += 0.02; b.rev.tax *= m; }
      if (c.nuke) b.exp.nukes = (b.rev.tax || 0) * (s.treaty[c.id] > G.S.day ? 0.01 : 0.02);
    },
    stability(c, parts) {
      if (!G.S.intr) return;
      let v = 0; if (wonderOf(c.id, 'tower')) v += 4; if (wonderOf(c.id, 'dam')) v += 2;
      if (v) parts.wonders = v;
    },
    countryDied(id) { const s = G.S.intr; if (!s) return; delete s.space.prog[id]; delete s.wprog[id]; delete s.nprog[id]; s.arms = s.arms.filter((d) => d.me !== id); },
  });
  function initNukes() {
    const y = year();
    const have = y >= 2017 ? ['USA', 'RUS', 'GBR', 'FRA', 'CHN', 'IND', 'PAK', 'ISR', 'PRK'] : y >= 1964 ? ['USA', 'RUS', 'SOV', 'GBR', 'FRA', 'CHN'] : y >= 1949 ? ['USA', 'SOV', 'RUS'] : [];
    for (const id of have) { const c = G.c(id); if (c) c.nuke = true; }
  }

  // ================================================================== UI
  const close = () => UI.closeModal();
  function spyModal(t) {
    const me = P(), B = G.c(t); if (!B || t === me) return;
    UI._spy = t;
    const rows = Object.keys(MISSIONS).map((k) => {
      const d = MISSIONS[k], chk = G.canSpy(me, t, k), odds = G.spyOdds(me, t, k);
      return `<div class="choice static ${chk.ok ? '' : 'dimmed'}"><b>${Icons.svg(d.icon, 16)} ${U.esc(d.name())}</b><small>${U.esc(d.what)}</small>
        <small class="dim">Cost ${U.money(G.spyCost(me, t, k))} · about ${Math.round(odds * 100)}% to work · if caught: relations crash and your reputation drops</small>${chk.ok ? '' : `<small class="neg">${U.esc(chk.why)}</small>`}
        ${UI.btn(chk.ok ? 'Send agents' : 'Not now', 'spyGo', t + ':' + k, { cls: 'sm ' + (chk.ok ? 'primary' : ''), disabled: !chk.ok })}</div>`;
    }).join('');
    UI.modal(`<h2>Spies in ${U.esc(B.name)}</h2><p class="sub">Stability ${Math.round(B.stability)} · relations ${Math.round(G.rel(me, t))}</p><div class="choices">${rows}</div><div class="btnrow">${UI.btn('Close', 'closeSpy', null, { cls: 'primary' })}</div>`, { pause: true, size: 'wide' });
  }
  UI.spyModal = spyModal;
  UI.on('openSpy', (t) => spyModal(t));
  UI.on('closeSpy', () => { UI._spy = null; close(); });
  UI.on('spyGo', (arg) => {
    const [t, k] = arg.split(':'); const r = G.spy(P(), t, k);
    UI.toast(r.ok ? r.text : r.why, r.ok ? (r.won && !r.caught ? 'good' : 'bad') : 'bad');
    if (UI._spy) spyModal(UI._spy);
  });
  UI.on('space', (k) => { const r = G.startSpace(P(), k); UI.toast(r.ok ? `${SPACE[k].name} program started: ${r.days} days.` : r.why, r.ok ? 'good' : 'bad'); UI.refresh(true); });
  UI.on('wonder', (k) => { const r = G.startWonder(P(), k); UI.toast(r.ok ? `Work begins on the ${WONDERS[k].name()}: ${Math.round(r.days / 365)} years.` : r.why, r.ok ? 'good' : 'bad'); UI.refresh(true); });
  UI.on('nuke', () => { const r = G.startNuke(P()); UI.toast(r.ok ? `${nukeName()} program started: ${Math.round(r.days / 365)} years.` : r.why, r.ok ? 'good' : 'bad'); UI.refresh(true); });
  UI.on('treaty', () => { const r = G.signTreaty(P()); UI.toast(r.ok ? `Arms treaty signed with ${r.n} nuclear power${r.n > 1 ? 's' : ''}.` : r.why, r.ok ? 'good' : 'bad'); UI.refresh(true); });
  UI.on('arms', (arg) => { const [w, side] = arg.split(':'); const r = G.armsDeal(P(), w, side === 'stop' ? null : side); if (!r.ok) UI.toast(r.why, 'bad'); UI.refresh(true); });

  const bar = (p) => UI.bar(G.S.day - p.start, p.end - p.start);

  UI.addProject({ order: 2, render() {
    const me = P(), rivals = G.alive().filter((c) => c.id !== me).sort((a, b) => G.rel(me, a.id) - G.rel(me, b.id)).slice(0, 5);
    const ops = st().ops.filter((o) => o.me === me).slice(0, 3).map((o) => `<div class="row"><small>${U.date(o.day)}</small><small>${U.esc(MISSIONS[o.k].name())} in ${U.esc(name(o.t))}: <b class="${o.won ? 'pos' : 'neg'}">${o.won ? 'worked' : 'failed'}</b>${o.caught ? ' <span class="neg">(caught)</span>' : ''}</small></div>`).join('');
    return UI.section('Spies', `<p class="hint">Steal technology, sabotage factories, stir up revolts or back a coup. Double click any foreign country and press the target, or pick a rival here.</p>
      ${rivals.map((c) => `<div class="row">${UI.countryLink(c.id)}<small class="dim">relations ${Math.round(G.rel(me, c.id))}</small>${UI.btn('Spy', 'openSpy', c.id, { cls: 'sm', icon: 'target' })}</div>`).join('')}${ops ? '<h4 class="list-h">Recent missions</h4>' + ops : ''}`, 'target');
  } });

  UI.addProject({ order: 3, hidden: () => year() < 1945, render() {
    const me = P(), s = st().space, p = s.prog[me];
    const rows = Object.keys(SPACE).map((k) => {
      const d = SPACE[k], chk = G.canSpace(me, k), first = s.first[k];
      const tag = spaceDone(me).includes(k) ? '<span class="tag pos">done</span>' : first ? `<span class="tag">first: ${U.esc(name(first))}</span>` : '<span class="tag">nobody yet</span>';
      return `<div class="row"><b>${U.esc(d.name)}</b>${tag}<small class="dim">${U.money(months(G.P, d.m))}</small>${chk.ok ? UI.btn('Start', 'space', k, { cls: 'sm primary' }) : `<small class="dim">${U.esc(chk.why)}</small>`}</div>`;
    }).join('');
    return UI.section('Space race', `<p class="hint">Being first in the world gives +10 reputation, better relations with everyone and a year of national pride. Later ones still help.</p>${p ? `<div class="row"><b>${U.esc(SPACE[p.k].name)}</b>${bar(p)}<small>${p.end - G.S.day} days</small></div>` : ''}${rows}`, 'star');
  } });

  UI.addProject({ order: 4, render() {
    const me = P(), s = st(), p = s.wprog[me];
    const rows = Object.keys(WONDERS).filter((k) => { const d = WONDERS[k], y = year(); return s.wonders[k] || ((!d.since || y >= d.since - 30) && (!d.until || y <= d.until)); }).map((k) => {
      const d = WONDERS[k], chk = G.canWonder(me, k), owner = s.wonders[k];
      const nm = owner ? (s.wname && s.wname[k]) || d.name() : d.name();
      return `<div class="choice static ${owner && owner !== me ? 'dimmed' : ''}"><b>${U.esc(nm)}${owner ? ` <span class="tag ${owner === me ? 'pos' : ''}">${owner === me ? 'yours' : U.esc(name(owner))}</span>` : ''}</b><small>${U.esc(d.what)}</small>
        ${owner ? '' : chk.ok ? `<small class="dim">${U.money(chk.cost)} · ${Math.round(d.days / 365)} years</small>` + UI.btn('Build', 'wonder', k, { cls: 'sm primary' }) : `<small class="dim">${U.esc(chk.why)}</small>`}</div>`;
    }).join('');
    return UI.section('Wonders of the world', `<p class="hint">Only one country can own each wonder. If someone finishes first, you get half your money back.</p>${p ? `<div class="row"><b>${U.esc(p.name)}</b>${bar(p)}<small>${p.end - G.S.day} days</small></div>` : ''}<div class="choices">${rows}</div>`, 'crown');
  } });

  UI.addProject({ order: 5, render() {
    const me = P(), wars = G.S.wars.filter((w) => !w.a.includes(me) && !w.b.includes(me)).slice(0, 6);
    if (!wars.length) return UI.section('Arms deals', '<p class="hint">No wars to sell weapons into right now.</p>', 'swords');
    const rows = wars.map((w) => {
      const d = G.armsFor(me).find((x) => x.war === w.id), A = w.leadA, B = w.leadB;
      const now = d ? (d.side === 'both' ? 'Selling to both' : `Selling to ${name(d.side === 'a' ? A : B)}`) + ` · +${U.money(G.armsIncome(d))}/day` : '';
      return `<div class="row"><b>${UI.countryLink(A)} vs ${UI.countryLink(B)}</b>${now ? `<small class="pos">${U.esc(now)}</small>` : ''}</div>
        <div class="btnrow">${UI.btn('Arm ' + U.esc(name(A)), 'arms', w.id + ':a', { cls: 'sm' + (d && d.side === 'a' ? ' primary' : '') })}${UI.btn('Arm ' + U.esc(name(B)), 'arms', w.id + ':b', { cls: 'sm' + (d && d.side === 'b' ? ' primary' : '') })}${UI.btn('Both sides', 'arms', w.id + ':both', { cls: 'sm' + (d && d.side === 'both' ? ' primary' : ''), tip: 'Twice the money, but each month there is a 12% chance both find out' })}${d ? UI.btn('Stop', 'arms', w.id + ':stop', { cls: 'sm' }) : ''}</div>`;
    }).join('');
    return UI.section('Arms deals', `<p class="hint">Sell weapons into other people's wars: earn 3% of the buyer's income every day, and they fight 8% harder. The buyer likes you more, the other side less.</p>${rows}`, 'swords');
  } });

  UI.addProject({ order: 6, hidden: () => year() < 1942, render() {
    const me = P(), C = G.P, p = st().nprog[me], others = G.alive().filter((o) => o.nuke && o.id !== me);
    let h = `<p class="hint">With the bomb, no AI country will ever invade you. But testing it scares the world (−8 relations with everyone but your allies) and it costs upkeep. An arms treaty halves the upkeep and wins back goodwill.</p>`;
    h += others.length ? `<p class="hint">Nuclear powers: ${others.map((o) => U.esc(o.name)).join(', ')}.</p>` : '';
    if (C.nuke) { const t = G.canTreaty(me); h += `<div class="row"><b class="pos">You have ${U.esc(nukeName().toLowerCase())}.</b>${t.ok ? UI.btn('Sign an arms treaty', 'treaty', null, { cls: 'sm primary' }) : `<small class="dim">${U.esc(t.why)}</small>`}</div>`; }
    else if (p) h += `<div class="row"><b>${U.esc(nukeName())}</b>${bar(p)}<small>${p.end - G.S.day} days</small></div>`;
    else { const chk = G.canNuke(me); h += `<div class="row"><b>${U.esc(nukeName())}</b><small class="dim">${U.money(months(C, 10))}</small>${chk.ok ? UI.btn('Start the program', 'nuke', null, { cls: 'sm danger' }) : `<small class="dim">${U.esc(chk.why)}</small>`}</div>`; }
    return UI.section('Nuclear weapons', h, 'bolt');
  } });

  UI.addProject({ order: 7, render() {
    const s = st(), C = G.P;
    let h = '';
    if (C.gov === 'dem' && s.nextElection) h += `<div class="row"><b>Next election</b><small>${U.date(s.nextElection)}</small><small class="dim">polls: ${Math.round(winOdds(C) * 100)}% to win</small></div>`;
    h += s.world.length ? s.world.map((w) => `<div class="row"><small>${U.date(w.day)}</small><b>${U.esc(w.title)}</b></div>`).join('') : '<p class="hint">No world crisis yet. Pandemics, market crashes, oil shocks and gold rushes can strike at any time.</p>';
    return UI.section('World events', h, 'globe');
  } });

  // round menu: spy on any foreign country
  UI.radialExtras = UI.radialExtras || [];
  UI.radialExtras.push((out, rid) => {
    if (!rid) return;
    const reg = G.S.regions[rid], owner = reg && reg.owner;
    if (owner && owner !== P()) out.splice(Math.max(0, out.length - 1), 0, { icon: 'target', tip: 'Spy missions: steal tech, sabotage, revolt, coup', tone: 'bad', run: () => spyModal(owner) });
  });
})();

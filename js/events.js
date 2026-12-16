// Random events: coups, famines, trade booms, border incidents, rebellions, breakthroughs, scandals and booms.
// Events hit AI countries silently (with a world log line); the player gets a modal, often with a choice.
// Lasting effects are timed modifiers on the country (c.mods), applied through the stability and budget hooks.
(function () {
  const EV = () => CONFIG.events;
  const P = () => G.S.player;
  const addMod = (c, m) => { c.mods = c.mods || []; c.mods.push(m); };
  const taxMonths = (c, m) => ((c.lastBudget && c.lastBudget.rev.tax) || 0) * 30 * m;

  // Each event: chance(c) -> monthly probability; fire(c) -> data or null; text(c, d); choices for the player
  // (label, hint, apply(c, d)); ai(c, d) applies the AI's pick. Data must be JSON (it is saved).
  const EVENTS = {
    coup: {
      title: 'Coup attempt',
      chance: (c) => (c.stability < 30 && c.gov !== 'jun' ? EV().coup * (30 - c.stability) / 30 : c.gov === 'jun' && c.stability < 15 ? EV().coup * 0.5 : 0),
      fire: (c) => (G.availableGovs(c).includes(c.gov === 'jun' ? 'rep' : 'jun') ? { to: c.gov === 'jun' ? 'rep' : 'jun' } : null),
      text: (c, d) => `Officers have moved troops into the capital and demand power${d.to === 'rep' ? ' for a civilian council' : ''}. Unrest has made them bold.`,
      choices: [
        { label: 'Purge the plotters', hint: 'Lose 8% of your army and 5 stability. Your government survives.', apply: (c) => { c.troops *= 0.92; c.stability = Math.max(0, c.stability - 5); return 'The plot is crushed. Many officers are gone.'; } },
        { label: 'Step aside', hint: (c, d) => `The government becomes a ${G.govName(d.to)}. Stability resets to 40.`, apply: (c, d) => { G.changeGov(c, d.to, { force: true, hit: 0, reason: 'coup' }); c.stability = 40; return `A ${G.govName(d.to)} now rules.`; } },
      ],
      ai: (c, d) => (U.rng() < 0.55 ? 1 : 0),
      world: (c, d, pick) => (pick === 1 ? `Coup in ${c.name}: a ${G.govName(d.to).toLowerCase()} takes power.` : `A coup attempt in ${c.name} has been crushed.`),
    },
    famine: {
      title: 'Famine',
      chance: (c) => EV().famine * (G.shortage(c, 'food') ? EV().famineShortageMult : 1),
      fire: (c) => ({ cost: taxMonths(c, 3) }),
      text: () => 'Harvests have failed across several provinces. Prices soar and people are going hungry.',
      choices: [
        { label: 'Buy grain abroad', hint: (c, d) => `Costs ${U.money(d.cost)}. Halves the damage.`, ok: (c, d) => c.treasury >= d.cost, apply: (c, d) => { c.treasury -= d.cost; famine(c, 0.5); return 'Grain ships ease the worst of it.'; } },
        { label: 'Ration and endure', hint: '−10 stability and −5% tax income for six months, 1% of people lost.', apply: (c) => { famine(c, 1); return 'The country tightens its belt.'; } },
      ],
      ai: (c, d) => (c.treasury >= d.cost * 2 ? 0 : 1),
      world: (c) => `Famine grips ${c.name}.`,
    },
    tradeBoom: {
      title: 'Trade boom',
      chance: (c) => (G.tradesOf(c.id).length >= 2 ? EV().tradeBoom : 0),
      fire: () => ({}),
      text: () => 'Merchants report record business. Ports and markets are busier than anyone remembers.',
      choices: [{ label: 'Excellent', hint: '+25% trade income for a year.', apply: (c) => { addMod(c, { name: 'Trade boom', days: 365, trade: 0.25 }); return null; } }],
      ai: () => 0,
    },
    boom: {
      title: 'Economic boom',
      chance: (c) => (c.stability > 55 && !G.atWar(c.id) ? EV().boom : 0),
      fire: () => ({}),
      text: () => 'New workshops, mines and fields are booming. Tax collectors are pleasantly surprised.',
      choices: [{ label: 'Good news', hint: '+6% tax income for a year.', apply: (c) => { addMod(c, { name: 'Boom', days: 365, income: 0.06 }); return null; } }],
      ai: () => 0,
    },
    borderIncident: {
      title: 'Border incident',
      chance: (c) => ([...G.neighbors(c.id)].some((n) => G.rel(c.id, n) < 10 && !G.atWarWith(c.id, n)) ? EV().borderIncident : 0),
      fire: (c) => {
        const ns = [...G.neighbors(c.id)].filter((n) => G.rel(c.id, n) < 10 && !G.atWarWith(c.id, n) && G.c(n));
        if (!ns.length) return null;
        return { other: U.pick(ns) };
      },
      who: (c, d) => [c.id, d.other],
      text: (c, d) => `Soldiers from ${G.c(d.other).name} fired across the border, killing several of ours. The press demands an answer.`,
      choices: [
        { label: 'Demand reparations', hint: (c, d) => `−15 relations with ${G.c(d.other).name}. You gain a border dispute: a reason for war for two years.`, apply: (c, d) => { incident(c.id, d.other, true); return `${G.c(d.other).name} refuses to apologise. You have a grievance.`; } },
        { label: 'Let it go', hint: '+3 stability. No reason for war.', apply: (c, d) => { G.addRel(c.id, d.other, -4); c.stability = Math.min(100, c.stability + 3); return 'Cooler heads prevail.'; } },
      ],
      ai: () => 0,
      world: (c, d) => `Border clash between ${c.name} and ${G.c(d.other).name}.`,
    },
    rebellion: {
      title: 'Rebellion',
      chance: (c) => {
        const unrest = -((c.stabParts && c.stabParts.unrest) || 0);
        if (c.stability >= 25 && unrest < 4) return 0;
        return EV().rebellion * Math.max((25 - c.stability) / 25, unrest / 25);
      },
      fire: (c) => {
        const own = G.owned[c.id] || [];
        if (own.length < 2) return null;
        let pick = null, low = 2;
        for (const rid of own) { const r = G.S.regions[rid]; if (r.core !== c.id && r.integ < low) { low = r.integ; pick = rid; } }
        if (!pick && c.stability < 15) pick = own.filter((r) => r !== c.home).sort((a, b) => G.S.regions[a].gdp - G.S.regions[b].gdp)[0];
        return pick ? { rid: pick, cost: taxMonths(c, 1.5) } : null;
      },
      text: (c, d) => `${G.R[d.rid].name} has risen in revolt${G.S.regions[d.rid].core !== c.id && G.c(G.S.regions[d.rid].core) && G.c(G.S.regions[d.rid].core).alive ? ` and wants to return to ${G.c(G.S.regions[d.rid].core).name}` : ''}.`,
      choices: [
        { label: 'Crush the revolt', hint: (c, d) => `Costs ${U.money(d.cost)} and 3% of your army. Two in three times it works.`, ok: (c, d) => c.treasury >= d.cost, apply: (c, d) => { c.treasury -= d.cost; c.troops *= 0.97; if (U.rng() < 0.67) { G.S.regions[d.rid].integ = Math.min(1, G.S.regions[d.rid].integ + 0.2); return 'Order is restored.'; } return lose(c, d.rid); } },
        { label: 'Let them go', hint: 'Lose the region, +5 stability.', apply: (c, d) => { c.stability = Math.min(100, c.stability + 5); return lose(c, d.rid); } },
      ],
      ai: (c, d) => (c.treasury > d.cost * 2 ? 0 : 1),
      world: (c, d) => `Revolt in ${G.R[d.rid].name} (${c.name}).`,
    },
    breakthrough: {
      title: 'Breakthrough',
      chance: (c) => (c.research && c.research.days > 20 ? EV().breakthrough : 0),
      fire: (c) => ({ tech: c.research.id }),
      text: (c, d) => `Your scholars report a breakthrough on ${G.techName(d.tech)}. The work will finish much sooner.`,
      choices: [{ label: 'Splendid', hint: 'Halves the remaining research time.', apply: (c) => { if (c.research) c.research.days = Math.ceil(c.research.days / 2); return null; } }],
      ai: () => 0,
    },
    scandal: {
      title: 'Scandal',
      chance: (c) => (['dem', 'rep', 'mon'].includes(c.gov) ? EV().scandal : 0),
      fire: () => ({}),
      text: (c) => `A senior minister has been caught taking bribes${c.gov === 'mon' ? ' from foreign courts' : ''}. Everyone is talking about it.`,
      choices: [
        { label: 'Sack the minister', hint: '−4 stability now, then it blows over.', apply: (c) => { c.stability = Math.max(0, c.stability - 4); return 'A new minister is sworn in.'; } },
        { label: 'Cover it up', hint: 'No cost now. Two in five times it leaks: −10 reputation and −8 stability for four months.', apply: (c) => { if (U.rng() < 0.4) { c.reputation = Math.max(0, c.reputation - 10); addMod(c, { name: 'Cover-up exposed', days: 120, stab: -8 }); return 'The cover-up leaks. It is worse than the bribes.'; } return 'The story dies down.'; } },
      ],
      ai: () => (U.rng() < 0.5 ? 0 : 1),
    },
  };

  function famine(c, k) {
    addMod(c, { name: 'Famine', days: 180, stab: -10 * k, income: -0.05 * k });
    for (const rid of G.owned[c.id] || []) G.S.regions[rid].pop *= 1 - 0.01 * k;
    G.refreshStats(c);
  }
  function incident(a, b, grievance) {
    G.addRel(a, b, -15);
    if (grievance) G.S.cbs[a + '>' + b] = { type: 'border', until: G.S.day + EV().incidentCbDays };
  }
  function lose(c, rid) {
    const core = G.S.regions[rid].core;
    const to = core && core !== c.id && G.c(core) && G.c(core).alive ? core : null;
    G.transferRegion(rid, to);
    return to ? `${G.R[rid].name} rejoins ${G.c(to).name}.` : `${G.R[rid].name} breaks away. Nobody rules it now.`;
  }

  Object.assign(G, {
    EVENTS,
    fireEvent(c, type, data) {
      const ev = EVENTS[type];
      if (c.id === this.S.player) {
        this.S.pendingEvents = this.S.pendingEvents || [];
        this.S.pendingEvents.push({ id: 'E' + this.S.nextId++, type, data, day: this.S.day });
        return;
      }
      const pick = ev.ai(c, data);
      ev.choices[Math.min(pick, ev.choices.length - 1)].apply(c, data);
      if (ev.world) {
        const who = ev.who ? ev.who(c, data) : [c.id];
        const near = who.some((x) => x === this.S.player || this.neighbors(this.S.player).has(x));
        if (type === 'borderIncident' && data.other === this.S.player) this.log(`${c.name} blames you for a border clash. They now have a reason for war.`, 'bad', [c.id]);
        else if (near || type === 'coup' || type === 'rebellion') this.log(ev.world(c, data, pick), 'world', who);
      }
    },
    resolveEvent(eid, idx) {
      const list = this.S.pendingEvents || [];
      const e = list.find((x) => x.id === eid); if (!e) return null;
      const ev = EVENTS[e.type], ch = ev.choices[idx];
      const C = this.P;
      if (!ch || (ch.ok && !ch.ok(C, e.data))) return null;
      this.S.pendingEvents = list.filter((x) => x !== e);
      const res = ch.apply(C, e.data);
      this.log(`${ev.title}: ${ch.label.toLowerCase()}.${res ? ' ' + res : ''}`, 'event', [C.id]);
      return res;
    },
    modsOf(c) { return c.mods || []; },
  });

  G.register({
    monthly(S) {
      for (const c of G.alive()) {
        // a player gets at most one new event a month; pending ones wait
        if (c.id === S.player && (S.pendingEvents || []).length) continue;
        for (const type in EVENTS) {
          const p = EVENTS[type].chance(c) * (c.id === S.player ? EV().playerMult : 1);
          if (p > 0 && U.rng() < p) {
            const d = EVENTS[type].fire(c);
            if (d) { G.fireEvent(c, type, d); break; }
          }
        }
      }
    },
    daily() {
      for (const c of G.alive()) {
        if (!c.mods || !c.mods.length) continue;
        for (const m of c.mods) m.days--;
        c.mods = c.mods.filter((m) => m.days > 0);
      }
    },
    stability(c, parts) {
      const s = U.sum(G.modsOf(c), (m) => m.stab || 0);
      if (s) parts.events = s;
    },
    budget(c, b) {
      const inc = U.sum(G.modsOf(c), (m) => m.income || 0), tr = U.sum(G.modsOf(c), (m) => m.trade || 0);
      if (inc && b.rev.tax) b.rev.tax *= 1 + inc;
      if (tr && b.rev.trade) b.rev.trade *= 1 + tr;
    },
  });

  // ------------------------------------------------------------------ UI
  const hintOf = (ch, c, d) => (typeof ch.hint === 'function' ? ch.hint(c, d) : ch.hint);
  UI.showEvent = function () {
    const list = G.S.pendingEvents || [];
    if (!list.length || U.byId('modal-root').classList.contains('open')) return;
    const e = list[0], ev = EVENTS[e.type], C = G.P;
    const html = `<h2>${U.esc(ev.title)}</h2><p class="sub">${U.date(e.day)}</p><p class="event-text">${U.esc(ev.text(C, e.data))}</p>
      <div class="choices">${ev.choices.map((ch, i) => {
        const ok = !ch.ok || ch.ok(C, e.data);
        return `<button class="choice ${ok ? '' : 'dimmed'}" data-act="eventChoice" data-arg="${e.id}:${i}" ${ok ? '' : 'disabled'}><b>${U.esc(ch.label)}</b><small>${U.esc(hintOf(ch, C, e.data))}</small></button>`;
      }).join('')}</div>`;
    UI.modal(html, { pause: true, noClose: true, cls: 'event' });
  };
  UI.on('eventChoice', (arg) => {
    const [id, i] = String(arg).split(':');
    const res = G.resolveEvent(id, +i);
    UI.closeModal();
    if (res) UI.toast(res, 'info');
    setTimeout(() => UI.showEvent(), 50);
  });
  // timed effects on your own country panel
  UI.extras.push((c) => {
    const mods = G.modsOf(c);
    if (!mods.length) return '';
    const fx = (m) => [m.stab ? `${m.stab > 0 ? '+' : ''}${Math.round(m.stab)} stability` : '', m.income ? `${m.income > 0 ? '+' : ''}${Math.round(m.income * 100)}% tax` : '', m.trade ? `+${Math.round(m.trade * 100)}% trade` : ''].filter(Boolean).join(', ');
    return UI.section('Situation', mods.map((m) => `<div class="row"><b>${U.esc(m.name)}</b><small>${fx(m)}</small><span class="dim">${m.days}d</span></div>`).join(''), 'bolt');
  });
})();

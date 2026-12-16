// Technology: bought with money, one project at a time, four branches with prerequisites and concrete effects.
// Names come from the era (data/eras.js techNames); mechanics are shared (CONFIG.techTree). Plus AI research and the tab.
(function () {
  const T = () => CONFIG.tech;
  const TREE = () => CONFIG.techTree;
  const BRANCHES = ['land', 'naval', 'air', 'cyber'];
  const pct = (v) => Math.round(Math.abs(v) * 100) + '%';

  // human-readable effect lines; `E` gives era words
  function fxText(k, v, E) {
    const air = (E && E.airTerm) || 'Air';
    switch (k) {
      case 'landAtk': return `+${pct(v)} land attack`;
      case 'landDef': return `+${pct(v)} land defense`;
      case 'supplyEff': return `−${pct(v)} supply used at the front`;
      case 'speed': return `+${pct(v)} advance when winning`;
      case 'enemyLoss': return `+${pct(v)} enemy casualties`;
      case 'ownLoss': return `−${pct(v)} own casualties`;
      case 'morale': return `+${v} front morale cap`;
      case 'recruitCost': return `−${pct(v)} recruiting cost`;
      case 'income': return `+${pct(v)} tax income`;
      case 'tradeIncome': return `+${pct(v)} trade income`;
      case 'shipCost': return `−${pct(v)} ship cost`;
      case 'shipBuild': return `−${pct(v)} ship build time`;
      case 'navalAtk': return `+${pct(v)} naval attack`;
      case 'navalDef': return `+${pct(v)} naval defense`;
      case 'asw': return `+${pct(v)} anti-submarine power`;
      case 'subRaid': return `+${pct(v)} convoy raiding`;
      case 'subAtk': return `+${pct(v)} submarine attack`;
      case 'carrierAtk': return `+${pct(v)} capital ship strike power`;
      case 'carrierSupport': return 'capital ships give double landing support';
      case 'landingCut': return `amphibious landings ×${(1 + v).toFixed(1)} stronger`;
      case 'transportCap': return `+${pct(v)} troops per transport`;
      case 'recon': return 'reconnaissance: see enemy strategy, cut their terrain bonus';
      case 'air': return `+${v} ${air.toLowerCase()} superiority level (+${pct(v * CONFIG.tech.airPerLevel)} power over weaker ${air.toLowerCase()})`;
      case 'bombing': return `+${pct(v)} attack power from ${air.toLowerCase()} strikes`;
      case 'stratBombing': return `${E && E.year >= 1914 ? 'strategic bombing' : 'raids deep in enemy land'}: enemies at war lose ${pct(v)} of tax income`;
      case 'droneAtk': return `+${pct(v)} combat power`;
      case 'counterDrone': return 'negates 75% of the enemy bonus from that weapon';
      case 'cyberDef': return 'protects your supply lines from sabotage';
      case 'cyberAtk': return `−${pct(v)} enemy supply at the front`;
      case 'gridWar': return `${E && E.year >= 1990 ? 'attacks on power grids' : 'sabotage of workshops and roads'}: enemies at war lose ${pct(v)} of tax income`;
      case 'blitz': return `+${pct(v)} Blitz strength`;
      default: return `${k} ${v}`;
    }
  }

  Object.assign(G, {
    TECH_BRANCHES: BRANCHES,
    techName(id) { return (this.E.techNames && this.E.techNames[id]) || id; },
    techEffects(id) { const d = TREE()[id]; return Object.entries(d.fx).map(([k, v]) => fxText(k, v, this.E)); },
    hasTech(c, id) { return c.techs.includes(id); },
    // share of world GDP held by countries that already know it
    techSpread(id) {
      let have = 0;
      for (const c of this.alive()) if (c.techs.includes(id)) have += c.gdp;
      return have / Math.max(1e-9, this.S.worldGdp || 1);
    },
    techSizeMult(c) {
      const t = T(), share = c.gdp / Math.max(1e-9, this.S.worldGdp || 1);
      return U.clamp(Math.pow(share / t.sizeRefShare, t.sizeExponent), t.sizeMultRange[0], t.sizeMultRange[1]);
    },
    techCost(c, id) {
      const d = TREE()[id], t = T();
      return t.tierCost[d.tier - 1] * this.S.eraScale * this.techSizeMult(c) * this.gov(c).tech * (1 - t.diffusionDiscount * this.techSpread(id));
    },
    techDays(c, id) { return Math.round(T().researchDays[TREE()[id].tier - 1] * this.gov(c).tech); },
    techState(c, id) {
      if (c.techs.includes(id)) return 'owned';
      if (c.research && c.research.id === id) return 'active';
      return TREE()[id].req.every((r) => c.techs.includes(r)) ? 'open' : 'locked';
    },
    canResearch(c, id) {
      const st = this.techState(c, id);
      if (st === 'owned') return { ok: false, why: 'Already known.' };
      if (st === 'active') return { ok: false, why: 'In progress.' };
      if (st === 'locked') return { ok: false, why: 'Needs ' + TREE()[id].req.filter((r) => !c.techs.includes(r)).map((r) => this.techName(r)).join(' and ') + ' first.' };
      if (c.research) return { ok: false, why: `Already researching ${this.techName(c.research.id)}.` };
      const cost = this.techCost(c, id);
      if (c.treasury < cost) return { ok: false, why: `Not enough money (${U.money(cost)}).` };
      return { ok: true, cost };
    },
    startResearch(c, id) {
      const chk = this.canResearch(c, id);
      if (!chk.ok) return chk;
      c.treasury -= chk.cost;
      const days = this.techDays(c, id);
      c.research = { id, days, total: days, paid: chk.cost };
      return { ok: true, cost: chk.cost, days };
    },
    cancelResearch(c) {
      if (!c.research) return 0;
      const back = c.research.paid * T().cancelRefund;
      c.treasury += back; c.research = null;
      return back;
    },
    finishResearch(c) {
      const id = c.research.id;
      c.research = null;
      if (!c.techs.includes(id)) c.techs.push(id);
      c.fx = this.techFx(c);
      if (c.id === this.S.player) this.log(`Research complete: ${this.techName(id)}. ${this.techEffects(id).join('; ')}.`, 'good', [c.id]);
      else if (TREE()[id].tier >= 4 && this.neighbors(this.S.player).has(c.id)) this.log(`${c.name} has mastered ${this.techName(id)}.`, 'world', [c.id]);
    },
    // land tech multiplier against an enemy, for the UI
    techEdge(a, b) { return this.techMult(this.c(a), 'atk') / this.techMult(this.c(b), 'def'); },

    // ---------------------------------------------------------------- AI
    aiResearch(c) {
      if (c.research) return;
      const b = c.lastBudget; if (!b) return;
      const reserve = b.revenue * 365 * T().aiReserveYears;
      const open = Object.keys(TREE()).filter((id) => this.techState(c, id) === 'open');
      if (!open.length) return;
      const atWar = this.atWar && this.atWar(c.id);
      // personality and situation decide what matters
      const w = { land: 1, naval: c.coastal ? 0.8 : 0, air: 0.9, cyber: 0.7 };
      if (atWar) { w.land += 1; w.air += 0.6; }
      if (c.ai === 'agg') { w.land += 0.6; w.air += 0.4; }
      if (c.ai === 'tra') { w.naval += c.coastal ? 0.8 : 0; w.cyber += 0.4; }
      if (c.ai === 'iso') { w.cyber += 0.5; w.land += 0.3; }
      if (c.ai === 'opp') w.air += 0.3;
      let best = null, bv = -1;
      for (const id of open) {
        const d = TREE()[id], cost = this.techCost(c, id);
        if (c.treasury - cost < reserve) continue;
        const v = (w[d.branch] || 0.5) * (1 + (d.fx.income || 0) * 10 + (d.fx.tradeIncome || 0) * 6) / Math.pow(d.tier, 0.5) * (0.7 + U.rng() * 0.6);
        if (v > bv) { bv = v; best = id; }
      }
      // slower-researching governments hesitate more often
      if (best && U.rng() < 0.9 / this.gov(c).tech) this.startResearch(c, best);
    },
  });

  G.register({
    init(S) { for (const c of Object.values(S.countries)) { c.research = c.research || null; c.fx = G.techFx(c); } },
    daily(S) {
      for (const c of G.alive()) {
        if (c.research && --c.research.days <= 0) G.finishResearch(c);
        if (c.id !== S.player && (S.day + Math.floor(U.hash(c.id) * 997)) % T().aiResearchEveryDays === 0) G.aiResearch(c);
      }
    },
    // strategic bombing and grid attacks by enemies at war cut tax income
    budget(c, b) {
      if (!G.warsOf || !b.rev.tax) return;
      const fx = c.fx || {};
      let cut = 0;
      for (const w of G.warsOf(c.id)) for (const e of G.enemiesIn(w, c.id)) {
        const E = G.c(e); if (!E || !E.alive) continue;
        const efx = E.fx || {};
        if (efx.stratBombing) cut += efx.stratBombing * U.clamp(1 + ((efx.air || 0) - (fx.air || 0)) * 0.25, 0.25, 1.5);
        if (efx.gridWar) cut += efx.gridWar * (fx.cyberDef ? 0.5 : 1);
      }
      if (cut > 0) b.exp.warDamage = b.rev.tax * Math.min(T().warDamageCap, cut);
    },
  });

  // ------------------------------------------------------------------ UI
  UI.on('research', (id) => {
    const r = G.startResearch(G.P, id);
    UI.toast(r.ok ? `Researching ${G.techName(id)}: ${U.money(r.cost)}, ${r.days} days.` : r.why, r.ok ? 'good' : 'bad');
  });
  UI.on('cancelResearch', () => { const back = G.cancelResearch(G.P); UI.toast(`Project cancelled. ${U.money(back)} returned.`, 'info'); });
  UI.on('techBranch', (b) => { UI.techBranch = b; });

  // their tech in the country panel
  UI.extras.push((c) => {
    if (c.id === G.S.player) return '';
    const edge = G.techEdge(G.S.player, c.id);
    return UI.section('Technology', UI.kv([
      ['Known', `${c.techs.length} <span class="dim">vs yours ${G.P.techs.length}</span>`],
      ['Your land edge', `<span class="${edge >= 1 ? 'pos' : 'neg'}">×${edge.toFixed(2)}</span>`],
      c.research ? ['Researching', U.esc(G.techName(c.research.id))] : null,
    ]), 'flask');
  });

  function card(c, id) {
    const d = TREE()[id], st = G.techState(c, id);
    const cost = G.techCost(c, id), days = G.techDays(c, id);
    const chk = st === 'open' ? G.canResearch(c, id) : null;
    const req = d.req.length ? `<small class="dim">Needs ${d.req.map((r) => U.esc(G.techName(r))).join(' + ')}</small>` : '';
    const spread = G.techSpread(id);
    let foot = '';
    if (st === 'owned') foot = '<span class="tag good">Known</span>';
    else if (st === 'active') foot = `${UI.bar(c.research.total - c.research.days, c.research.total)}<small>${c.research.days}d left</small>${UI.btn('Cancel', 'cancelResearch', null, { cls: 'sm ghost', tip: `Refunds ${Math.round(T().cancelRefund * 100)}%` })}`;
    else foot = `<small>${U.money(cost)} · ${days}d${spread > 0.05 ? ` · <span class="pos">−${Math.round(T().diffusionDiscount * spread * 100)}% known abroad</span>` : ''}</small>` +
      (st === 'open' ? UI.btn('Research', 'research', id, { cls: 'sm', disabled: !chk.ok, tip: chk.ok ? '' : chk.why }) : '');
    return `<div class="tech ${st}"><div class="tech-h"><b>${U.esc(G.techName(id))}</b><span class="tier">${'I'.repeat(Math.min(3, d.tier))}${d.tier === 4 ? 'V' : ''}</span></div>
      <ul>${G.techEffects(id).map((t) => `<li>${U.esc(t)}</li>`).join('')}</ul>${req}<div class="tech-f">${foot}</div></div>`;
  }

  UI.tab({
    id: 'tech', order: 8, icon: 'flask', label: 'Technology', short: 'Tech',
    badge() { return G.P && !G.P.research && Object.keys(TREE()).some((id) => G.canResearch(G.P, id).ok) ? '•' : ''; },
    render() {
      const C = G.P, E = G.E;
      const branch = UI.techBranch || 'land';
      const rivals = [...G.neighbors(C.id)].map((id) => G.c(id)).filter(Boolean).sort((a, b) => b.techs.length - a.techs.length);
      let html = UI.section('Research', UI.kv([
        ['Known', `${C.techs.length} of ${Object.keys(TREE()).length}`],
        ['General tech bonus', `×${G.techMult(C, 'atk').toFixed(2)} attack · ×${G.techMult(C, 'def').toFixed(2)} defense`],
        ['Project', C.research ? `${U.esc(G.techName(C.research.id))} <span class="dim">(${C.research.days}d)</span>` : '<span class="warn">none</span>'],
        ['Speed', `${U.esc(G.govName(C.gov))}: ×${(1 / G.gov(C).tech).toFixed(2)}`],
        rivals[0] ? ['Most advanced neighbour', `${UI.countryLink(rivals[0].id)} ${rivals[0].techs.length} techs`] : null,
      ]) + '<p class="hint">Technology is bought with money, one project at a time. Price grows with the size of your economy and falls when much of the world already knows it. Each tech also adds to your general tech multiplier, so a modern army beats a bigger, older one.</p>', 'flask');
      html += `<div class="seg branches">${BRANCHES.map((b) => `<button class="${b === branch ? 'on' : ''}" data-act="techBranch" data-arg="${b}">${U.esc(E.branches[b])}</button>`).join('')}</div>`;
      const ids = Object.keys(TREE()).filter((id) => TREE()[id].branch === branch).sort((a, b) => TREE()[a].tier - TREE()[b].tier);
      html += `<div class="techs">${[1, 2, 3, 4].map((tier) => {
        const row = ids.filter((id) => TREE()[id].tier === tier);
        return row.length ? `<h4 class="list-h">Tier ${tier}</h4>` + row.map((id) => card(C, id)).join('') : '';
      }).join('')}</div>`;
      return html;
    },
  });
})();

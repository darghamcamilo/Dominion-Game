// Governments: effects, regime change (stability hit, transition period, cooldown) and the Government tab.
(function () {
  const BLURB = {
    dem: 'Rich and inventive, but voters tire of war fast and hate unjust wars.',
    mon: 'Balanced and steady. Loyal subjects, average at everything.',
    com: 'Cheap mass armies and a population that endures long wars. Weaker economy.',
    jun: 'Soldiers are cheap and morale high, but the economy and stability suffer and few want you as an ally.',
    the: 'Fanatical morale and endurance. Slow to adopt new technology.',
    rep: 'Pragmatic: decent income and tech, moderately war-weary.',
  };

  Object.assign(G, {
    availableGovs() { return Object.keys(this.E.govs || {}).filter((g) => CONFIG.governments[g]); },
    canChangeGov(c, gov) {
      if (gov === c.gov) return { ok: false, why: 'Already your government.' };
      if (!this.availableGovs().includes(gov)) return { ok: false, why: 'Not possible in this era.' };
      if (c.govCooldown > 0) return { ok: false, why: `The new regime needs ${c.govCooldown} more days to settle.` };
      if (this.atWar && this.atWar(c.id) && c.stability < 40) return { ok: false, why: 'Too unstable to change regime in wartime.' };
      return { ok: true };
    },
    changeGov(c, gov, opts = {}) {
      const st = CONFIG.stability;
      if (!opts.force) { const chk = this.canChangeGov(c, gov); if (!chk.ok) return chk; }
      const old = c.gov;
      c.gov = gov;
      c.stability = Math.max(0, c.stability - (opts.hit != null ? opts.hit : st.govChangeHit));
      c.govTransition = st.govTransitionDays;
      c.govCooldown = st.govChangeCooldownDays;
      // relations drift toward the new ideological baseline: reset cached baselines and nudge stored values
      for (const k of Object.keys(this._relBase)) if (k.split('|').includes(c.id)) delete this._relBase[k];
      for (const o of this.alive()) {
        if (o.id === c.id) continue;
        const aff = CONFIG.govAffinity;
        const d = ((aff[o.gov][gov] + aff[gov][o.gov]) - (aff[o.gov][old] + aff[old][o.gov])) / 2;
        if (U.key(c.id, o.id) in this.S.rel) this.addRel(c.id, o.id, d * 0.6);
      }
      this.log(`${c.name} is now a ${this.govName(gov)}${opts.reason ? ' (' + opts.reason + ')' : ''}.`, c.id === this.S.player ? 'event' : 'world', [c.id]);
      return { ok: true };
    },
  });

  G.register({
    stability(c, parts) {
      if (c.govTransition > 0) parts.transition = -Math.round(8 * c.govTransition / CONFIG.stability.govTransitionDays);
    },
  });

  // ------------------------------------------------------------------ UI
  const pct = (x) => (x >= 1 ? '+' : '−') + Math.round(Math.abs(x - 1) * 100) + '%';
  function effectRows(g) {
    const d = CONFIG.governments[g];
    return [
      ['Income', `<span class="${d.income >= 1 ? 'pos' : 'neg'}">${pct(d.income)}</span>`],
      ['Base stability', d.stability + '%'],
      ['War weariness', `<span class="${d.weariness <= 1 ? 'pos' : 'neg'}">×${d.weariness.toFixed(1)}</span>`],
      ['Research cost', `<span class="${d.tech <= 1 ? 'pos' : 'neg'}">${pct(d.tech)}</span>`],
      ['Recruit cost', `<span class="${d.recruit <= 1 ? 'pos' : 'neg'}">${pct(d.recruit)}</span>`],
      ['Front morale', '+' + d.morale],
      ['Ally appeal', `<span class="${d.ally >= 0 ? 'pos' : 'neg'}">${d.ally >= 0 ? '+' : ''}${d.ally}</span>`],
    ];
  }

  UI.tab({
    id: 'gov', order: 3, icon: 'crown', label: 'Government', short: 'Regime',
    render() {
      const P = G.P, cur = P.gov;
      let html = UI.section('Current regime', `<div class="country-head"><span class="crest">${Icons.svg('crown', 18)}</span><div><b>${U.esc(G.govName(cur))}</b><small>${BLURB[cur]}</small></div></div>` +
        UI.kv(effectRows(cur)) +
        (P.govTransition > 0 ? `<p class="hint neg">Transition: ${P.govTransition} days of reduced income.</p>` : '') +
        (P.govCooldown > 0 ? `<p class="hint">Next change possible in ${P.govCooldown} days.</p>` : ''), 'crown');
      html += `<h4 class="list-h">Change regime <span class="tag bad">−${CONFIG.stability.govChangeHit} stability</span></h4>`;
      for (const g of G.availableGovs()) {
        if (g === cur) continue;
        const chk = G.canChangeGov(P, g);
        html += UI.section(U.esc(G.govName(g)), `<p class="sub">${BLURB[g]}</p>` + UI.kv(effectRows(g)) +
          UI.btn('Adopt ' + U.esc(G.govName(g)), 'changeGov', g, { cls: 'wide', disabled: !chk.ok, tip: chk.why || '' }));
      }
      html += `<p class="hint">Changing government costs stability at once, cuts income by ${Math.round((1 - CONFIG.stability.govTransitionIncome) * 100)}% for ${CONFIG.stability.govTransitionDays} days and shifts how other regimes feel about you.</p>`;
      return html;
    },
  });
  UI.on('changeGov', (g) => {
    UI.modal(`<h2>Adopt ${U.esc(G.govName(g))}?</h2><p class="sub">Stability drops by ${CONFIG.stability.govChangeHit} now and income is reduced during a ${CONFIG.stability.govTransitionDays}-day transition. You cannot change again for a year.</p>
      <div class="btnrow">${UI.btn('Proclaim it', 'confirmGov', g, { cls: 'primary', icon: 'crown' })}${UI.btn('Cancel', 'closeModal', null, { cls: 'ghost' })}</div>`, { pause: true });
  });
  UI.on('confirmGov', (g) => {
    const r = G.changeGov(G.P, g);
    UI.closeModal();
    UI.toast(r.ok ? `${G.P.name} is now a ${G.govName(g)}.` : r.why, r.ok ? 'good' : 'bad');
  });
})();

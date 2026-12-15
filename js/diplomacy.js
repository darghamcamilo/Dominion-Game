// Diplomacy: relations, reputation, pacts (alliance / defensive pact / non-aggression), proposals and
// the AI's accept-or-refuse logic, the player's inbox, and the Diplomacy tab.
(function () {
  const RANK = { nap: 1, defensive: 2, alliance: 3 };
  const PACT_NAME = { nap: 'Non-aggression pact', defensive: 'Defensive pact', alliance: 'Alliance' };
  const KIND_NAME = { trade: 'Trade deal', nap: 'Non-aggression pact', defensive: 'Defensive pact', alliance: 'Alliance', callToArms: 'Call to arms', peace: 'Peace' };

  Object.assign(G, {
    PACT_NAME, KIND_NAME,
    pact(a, b) { return this.S.pacts[U.key(a, b)] || null; },
    isFriend(a, b) {
      if (a === b) return true;
      const p = this.pact(a, b);
      if (p && (p.type === 'alliance' || p.type === 'defensive')) return true;
      const ca = this.c(a), cb = this.c(b);
      return !!(ca && cb && (ca.overlord === b || cb.overlord === a));
    },
    pactPartners(id, types) {
      const out = [];
      for (const k in this.S.pacts) {
        const [a, b] = k.split('|');
        if ((a === id || b === id) && (!types || types.includes(this.S.pacts[k].type))) out.push(a === id ? b : a);
      }
      return out.filter((x) => this.c(x) && this.c(x).alive);
    },
    // Rough military weight used by the AI before the war module adds tech, navy and air detail.
    strength(c) {
      const m = CONFIG.military;
      const navy = U.sum(Object.entries(this.shipsOf(c.id)), ([t, n]) => n * (CONFIG.ships[t].attack + CONFIG.ships[t].defense)) * 0.4;
      return Math.pow(Math.max(1, c.troops), m.numbersExponent) * Math.pow(1 + c.techs.length * 0.03, m.techExponent) * (c.quality || 1) + navy;
    },
    sharedEnemies(a, b) {
      let n = 0;
      for (const o of this.alive()) {
        if (o.id === a || o.id === b) continue;
        const wa = this.atWarWith ? this.atWarWith(a, o.id) : false, wb = this.atWarWith ? this.atWarWith(b, o.id) : false;
        if ((wa || this.rel(a, o.id) < -40) && (wb || this.rel(b, o.id) < -40)) n++;
      }
      return n;
    },

    // How the AI country `to` judges an offer of `kind` from `from`. Returns a full breakdown so the UI can explain it.
    evaluate(from, to, kind, opts = {}) {
      const d = CONFIG.diplomacy, w = d.weights, A = this.c(from), B = this.c(to);
      const parts = [];
      const add = (label, v) => { if (Math.abs(v) >= 0.5) parts.push([label, Math.round(v)]); };
      let blocked = null;
      if (!A || !B || !A.alive || !B.alive) blocked = 'Not possible.';
      else if (this.atWarWith && this.atWarWith(from, to)) blocked = 'You are at war.';
      else if ((B.cooldowns[from + ':' + kind] || 0) > this.S.day) blocked = `They refused recently. Try again in ${B.cooldowns[from + ':' + kind] - this.S.day} days.`;
      if (!blocked && RANK[kind]) {
        const p = this.pact(from, to);
        if (p && RANK[p.type] >= RANK[kind]) blocked = 'You already have a ' + PACT_NAME[p.type].toLowerCase() + '.';
      }
      const need = (d.threshold[kind] != null ? d.threshold[kind] : 0) + (opts.needAdd || 0);
      if (!blocked) {
        add('Relations', this.rel(from, to) * w.relation);
        add('Your reputation', (A.reputation - 50) * w.reputation);
        const aff = CONFIG.govAffinity[B.gov][A.gov];
        add('Government ties', aff * 0.4 + (RANK[kind] ? this.gov(A).ally : 0));
        add(`Their temperament`, (d.personalityBias[B.ai] || {})[kind] || 0);
        if (RANK[kind] || kind === 'callToArms') {
          add('Common enemies', Math.min(2, this.sharedEnemies(from, to)) * w.sharedEnemy);
          const common = this.pactPartners(from, ['alliance', 'defensive']).filter((x) => this.pactPartners(to, ['alliance', 'defensive']).includes(x)).length;
          add('Common friends', Math.min(3, common) * w.sharedFriend);
          if (this.S.trades.some((t) => (t.a === from && t.b === to) || (t.a === to && t.b === from))) add('Trade partners', w.tradeLink);
          if (kind !== 'nap') {
            const ratio = this.strength(A) / Math.max(1, this.strength(B));
            add('Your strength', U.clamp(Math.log2(ratio) * w.powerRatio, -20, 20));
            // a threatened country wants protectors
            let threat = 0;
            for (const n of this.neighbors(to)) { const nc = this.c(n); if (n !== from && this.rel(to, n) < -30 && this.strength(nc) > this.strength(B) * 1.3) threat = 10; }
            add('They feel threatened', threat);
          } else {
            // non-aggression appeals to the weaker side
            const ratio = this.strength(A) / Math.max(1, this.strength(B));
            add('Fear of your army', U.clamp(Math.log2(ratio) * 6, -8, 12));
          }
        }
        this.hook('evaluate', kind, from, to, add, opts);
      }
      const score = U.sum(parts, (p) => p[1]);
      return { kind, from, to, parts, score, need, blocked, ok: !blocked && score >= need };
    },

    // `from` offers `kind` to `to`. AI targets answer at once; the player gets an inbox item.
    propose(from, to, kind, opts = {}) {
      if (to === this.S.player) {
        if (this.S.inbox.some((i) => i.from === from && i.kind === kind)) return { queued: false };
        this.S.inbox.push({ id: 'I' + this.S.nextId++, from, kind, opts, day: this.S.day, expires: this.S.day + CONFIG.diplomacy.inboxExpireDays });
        this.log(`${this.c(from).name} proposes a ${KIND_NAME[kind].toLowerCase()}.`, 'diplo', [from, to]);
        return { queued: true };
      }
      const ev = this.evaluate(from, to, kind, opts);
      if (ev.ok) this.accept(from, to, kind, opts);
      else if (!ev.blocked) this.c(to).cooldowns[from + ':' + kind] = this.S.day + CONFIG.diplomacy.proposalCooldownDays;
      if (from === this.S.player || to === this.S.player) {
        this.log(`${this.c(to).name} ${ev.ok ? 'accepted' : 'refused'} your ${KIND_NAME[kind].toLowerCase()}.`, ev.ok ? 'diplo' : 'bad', [from, to]);
      }
      return ev;
    },
    accept(from, to, kind, opts) {
      if (RANK[kind]) return this.signPact(from, to, kind);
      this.hook('acceptDeal', kind, from, to, opts || {});
    },
    signPact(a, b, type) {
      const k = U.key(a, b), old = this.S.pacts[k];
      this.S.pacts[k] = { type, since: this.S.day };
      this.addRel(a, b, old ? 5 : 10);
      const wl = a === this.S.player || b === this.S.player ? 'diplo' : 'world';
      this.log(`${this.c(a).name} and ${this.c(b).name} signed a${type === 'alliance' ? 'n' : ''} ${PACT_NAME[type].toLowerCase()}.`, wl, [a, b]);
      MapView.dirty = true;
    },
    cancelPact(by, other, opts = {}) {
      const k = U.key(by, other), p = this.S.pacts[k];
      if (!p) return;
      delete this.S.pacts[k];
      if (!opts.silent) {
        const d = CONFIG.diplomacy, young = this.S.day - p.since < d.pactMinDays ? 2 : 1;
        const pen = opts.throughWar ? d.breakNapWar : d.breakPact;
        this.c(by).reputation = U.clamp(this.c(by).reputation - pen.rep * young, 0, 100);
        this.addRel(by, other, -pen.rel * young);
        // the other's friends notice
        for (const f of this.pactPartners(other, ['alliance', 'defensive'])) if (f !== by) this.addRel(by, f, -pen.rel * 0.25);
        this.log(`${this.c(by).name} broke its ${PACT_NAME[p.type].toLowerCase()} with ${this.c(other).name}. Reputation suffers.`, by === this.S.player ? 'bad' : 'world', [by, other]);
      }
      MapView.dirty = true;
    },
    giftCost(c) { return Math.max(0.0001, (c.lastBudget ? c.lastBudget.revenue : 0) * 365 * CONFIG.diplomacy.giftShareOfRevenue); },
    gift(from, to) {
      const A = this.c(from), cost = this.giftCost(A), d = CONFIG.diplomacy;
      if (A.treasury < cost) return { ok: false, why: 'Not enough money (' + U.money(cost) + ').' };
      const rel = this.rel(from, to);
      if (rel >= d.giftMaxRelation) return { ok: false, why: 'Gifts cannot improve relations further.' };
      A.treasury -= cost; this.c(to).treasury += cost;
      // bigger economies are less impressed by the same sum
      const impress = U.clamp(Math.sqrt(A.gdp / Math.max(0.001, this.c(to).gdp)), 0.4, 1.6);
      this.addRel(from, to, d.giftRelation * impress);
      this.log(`${A.name} sent a gift of ${U.money(cost)} to ${this.c(to).name}.`, 'diplo', [from, to]);
      return { ok: true, cost };
    },
    denounce(from, to) {
      const A = this.c(from), d = CONFIG.diplomacy;
      if ((A.cooldowns['denounce:' + to] || 0) > this.S.day) return { ok: false, why: 'You denounced them recently.' };
      A.cooldowns['denounce:' + to] = this.S.day + d.insultCooldownDays;
      this.addRel(from, to, -d.insultRelation);
      for (const o of this.alive()) if (o.id !== from && o.id !== to && this.rel(o.id, to) < -30) this.addRel(from, o.id, 6);
      this.log(`${A.name} publicly denounced ${this.c(to).name}.`, from === this.S.player ? 'diplo' : 'world', [from, to]);
      return { ok: true };
    },
    answerInbox(id, yes) {
      const i = this.S.inbox.findIndex((x) => x.id === id); if (i < 0) return;
      const item = this.S.inbox[i]; this.S.inbox.splice(i, 1);
      if (!this.c(item.from) || !this.c(item.from).alive) return;
      if (item.kind === 'callToArms' || item.kind === 'peace') { this.hook('answerSpecial', item, yes); return; }
      if (yes) { this.accept(item.from, this.S.player, item.kind, item.opts); }
      else { this.addRel(item.from, this.S.player, -3); this.log(`You declined ${this.c(item.from).name}'s ${KIND_NAME[item.kind].toLowerCase()}.`, 'diplo', [item.from]); }
    },
  });

  G.register({
    monthly(S) {
      const d = CONFIG.diplomacy;
      // relations drift back toward their baseline
      for (const k in S.rel) {
        const [a, b] = k.split('|');
        const base = G.relBase(a, b), v = S.rel[k];
        S.rel[k] = v + (base - v) * d.relationDecayPerMonth;
      }
      for (const c of G.alive()) {
        if (c.reputation < d.startReputation) c.reputation = Math.min(d.startReputation, c.reputation + d.reputationRecoveryPerMonth);
      }
      S.inbox = S.inbox.filter((i) => i.expires > S.day && G.c(i.from) && G.c(i.from).alive);
      // AI countries occasionally court the player
      if (U.rng() < d.aiProposalChance * 4) {
        const P = S.player;
        const cands = G.alive().filter((c) => c.id !== P && !(G.atWarWith && G.atWarWith(P, c.id)) && G.rel(P, c.id) > 15);
        if (cands.length) {
          const c = U.pick(cands);
          const kinds = ['trade', 'nap', 'defensive', 'alliance'];
          for (const kind of kinds.sort(() => U.rng() - 0.5)) {
            if (kind === 'trade' && (!G.canTrade || !G.canTrade(c.id, P).ok)) continue;
            const ev = G.evaluate(P, c.id, kind, { needAdd: 10 }); // they only offer what they clearly want
            if (ev.ok) { G.propose(c.id, P, kind); break; }
          }
        }
      }
    },
    countryDied(id) { G.S.inbox = G.S.inbox.filter((i) => i.from !== id); },
  });

  // ================================================================== UI
  function relBadge(v) { v = Math.round(v); return `<span class="tag ${v >= 30 ? 'good' : v <= -30 ? 'bad' : ''}">${v > 0 ? '+' : ''}${v}</span>`; }

  function evalModal(ev, act, arg) {
    const t = G.c(ev.to);
    const verdict = ev.blocked ? `<span class="tag bad">${U.esc(ev.blocked)}</span>` :
      ev.ok ? `<span class="tag good">They will accept (${ev.score} ≥ ${ev.need})</span>` : `<span class="tag bad">They will refuse (${ev.score} < ${ev.need})</span>`;
    const rows = ev.parts.map(([l, v]) => [U.esc(l), `<span class="${v < 0 ? 'neg' : 'pos'}">${v > 0 ? '+' : ''}${v}</span>`]);
    UI.modal(`<h2>${KIND_NAME[ev.kind]} with ${U.esc(t.name)}</h2>
      <p class="sub">${U.esc(G.govName(t.gov))} · ${({ agg: 'aggressive', tra: 'trade-minded', iso: 'isolationist', opp: 'opportunist' })[t.ai]} leadership. Their reasoning:</p>
      ${UI.section('How they weigh it', (rows.length ? UI.kv(rows) : '<p class="hint">Nothing to weigh.</p>') + `<p class="hint">Needed: ${ev.need}. ${verdict}</p>`, 'scale')}
      ${ev.extra || ''}
      <div class="btnrow">${UI.btn(ev.ok ? 'Send proposal' : 'Send anyway', act, arg, { cls: ev.ok ? 'primary' : '', icon: 'scroll', disabled: !!ev.blocked })}${UI.btn('Cancel', 'closeModal', null, { cls: 'ghost' })}</div>`, { pause: true });
  }
  UI.evalModal = evalModal;

  UI.on('askPact', (arg) => {
    const [to, kind] = arg.split(':');
    evalModal(G.evaluate(G.S.player, to, kind), 'sendPact', arg);
  });
  UI.on('sendPact', (arg) => {
    const [to, kind] = arg.split(':');
    UI.closeModal();
    const ev = G.propose(G.S.player, to, kind);
    UI.toast(ev.ok ? `${G.c(to).name} signed the ${KIND_NAME[kind].toLowerCase()}.` : `${G.c(to).name} refused.`, ev.ok ? 'good' : 'bad');
  });
  UI.on('cancelPact', (to) => {
    const p = G.pact(G.S.player, to), d = CONFIG.diplomacy, young = G.S.day - p.since < d.pactMinDays ? 2 : 1;
    UI.modal(`<h2>Break the ${PACT_NAME[p.type].toLowerCase()}?</h2><p class="sub">Breaking your word costs ${d.breakPact.rep * young} reputation and ${d.breakPact.rel * young} relations with ${U.esc(G.c(to).name)}${young > 1 ? ' (doubled: the pact is new)' : ''}. Their friends will remember too.</p>
      <div class="btnrow">${UI.btn('Break it', 'confirmCancelPact', to, { cls: 'danger' })}${UI.btn('Keep it', 'closeModal', null, { cls: 'ghost' })}</div>`, { pause: true });
  });
  UI.on('confirmCancelPact', (to) => { G.cancelPact(G.S.player, to); UI.closeModal(); });
  UI.on('gift', (to) => { const r = G.gift(G.S.player, to); UI.toast(r.ok ? `Gift sent (${U.money(r.cost)}).` : r.why, r.ok ? 'good' : 'bad'); });
  UI.on('denounce', (to) => { const r = G.denounce(G.S.player, to); UI.toast(r.ok ? 'Denounced.' : r.why, r.ok ? 'info' : 'bad'); });
  UI.on('inbox', (arg) => { const [id, yes] = arg.split(':'); G.answerInbox(id, yes === '1'); UI.renderLog(true); });

  // diplomacy actions on a foreign country's panel
  UI.extras.push((c) => {
    const P = G.S.player;
    if (c.id === P) return '';
    const rel = G.rel(P, c.id), p = G.pact(P, c.id), war = G.atWarWith && G.atWarWith(P, c.id);
    let body = `<div class="res"><span>Relations</span>${UI.bar((rel + 100) / 2, 100, rel < -20 ? 'bad' : rel > 20 ? 'good' : '')}<b>${rel > 0 ? '+' : ''}${Math.round(rel)}</b></div>`;
    body += UI.kv([
      ['Status', war ? '<span class="tag bad">At war</span>' : p ? `<span class="tag blue">${PACT_NAME[p.type]}</span>` : c.overlord === P ? '<span class="tag gold">Your vassal</span>' : '<span class="tag">No treaty</span>'],
      ['Their reputation', Math.round(c.reputation)],
      c.overlord ? ['Overlord', UI.countryLink(c.overlord)] : null,
      ['Allies', G.pactPartners(c.id, ['alliance', 'defensive']).slice(0, 4).map((x) => UI.countryLink(x)).join(' ') || '—'],
    ]);
    if (!war) {
      const btns = [];
      for (const k of ['nap', 'defensive', 'alliance']) if (!p || RANK[p.type] < RANK[k]) btns.push(UI.btn({ nap: 'Non-aggression', defensive: 'Defense pact', alliance: 'Alliance' }[k], 'askPact', c.id + ':' + k, { cls: 'sm', tip: PACT_NAME[k] }));
      body += `<div class="btnrow">${btns.join('')}</div>`;
      body += `<div class="btnrow">${UI.btn('Gift ' + U.money(G.giftCost(G.P)), 'gift', c.id, { cls: 'sm', icon: 'coin' })}${UI.btn('Denounce', 'denounce', c.id, { cls: 'sm ghost', icon: 'bolt' })}${p ? UI.btn('Break pact', 'cancelPact', c.id, { cls: 'sm ghost', icon: 'close' }) : ''}</div>`;
    }
    return UI.section('Diplomacy', body, 'handshake');
  });

  // proposals waiting for the player, shown above the chronicle
  UI.renderInbox = () => {
    const items = G.S.inbox;
    if (!items.length) return '';
    return `<div class="inbox"><div class="log-head">${Icons.svg('inbox', 18)}<h3>Proposals</h3><span class="tag gold">${items.length}</span></div>` +
      items.slice(0, 4).map((i) => `<div class="inbox-item"><div>${UI.countryLink(i.from)} <small>${U.esc(i.text || 'offers a ' + KIND_NAME[i.kind].toLowerCase())}</small></div>
        <div class="btnrow">${UI.btn('Accept', 'inbox', i.id + ':1', { cls: 'sm good' })}${UI.btn('Decline', 'inbox', i.id + ':0', { cls: 'sm ghost' })}</div></div>`).join('') + '</div>';
  };

  UI.tab({
    id: 'diplomacy', order: 4, icon: 'handshake', label: 'Diplomacy', short: 'Diplomacy',
    badge() { return G.S.inbox.length || ''; },
    render() {
      const P = G.P;
      let html = UI.section('Standing', UI.kv([
        ['Reputation', `${UI.bar(P.reputation, 100, P.reputation < 30 ? 'bad' : 'good')} ${Math.round(P.reputation)}`],
        ['Treaties', G.pactPartners(P.id).length],
        ['Trade deals', G.S.trades.filter((t) => t.a === P.id || t.b === P.id).length],
      ]) + '<p class="hint">Reputation falls when you break deals or start wars without a reason, and slowly recovers.</p>', 'star');
      const pacts = G.pactPartners(P.id).map((id) => ({ id, p: G.pact(P.id, id) })).sort((a, b) => RANK[b.p.type] - RANK[a.p.type]);
      html += UI.section('Treaties', pacts.length ? pacts.map(({ id, p }) => `<div class="row">${UI.countryLink(id)}<span class="tag blue">${PACT_NAME[p.type]}</span>${UI.btn('', 'cancelPact', id, { cls: 'sm ghost', icon: 'close', tip: 'Break' })}</div>`).join('') : '<p class="hint">No treaties. Select a country on the map to propose one.</p>', 'scroll');
      // neighbours and the great powers
      const big = G.alive().slice().sort((a, b) => b.gdp - a.gdp).slice(0, 8).map((c) => c.id);
      const ids = [...new Set([...G.neighbors(P.id), ...big])].filter((id) => id !== P.id && G.c(id).alive);
      ids.sort((a, b) => G.rel(P.id, b) - G.rel(P.id, a));
      html += UI.section('Neighbours & great powers', ids.slice(0, 24).map((id) => `<div class="row">${UI.countryLink(id)}${G.pact(P.id, id) ? `<span class="tag blue">${G.pact(P.id, id).type === 'nap' ? 'NAP' : G.pact(P.id, id).type === 'alliance' ? 'Ally' : 'Pact'}</span>` : ''}${relBadge(G.rel(P.id, id))}</div>`).join(''), 'globe');
      return html;
    },
  });
})();

// War Room UI: declare war (reasons, allies), fronts (strategy, troops, morale, supply), battle log, peace.
(function () {
  const P = () => G.S.player;
  const stratOpts = (sel, coastal) => G.STRATS.filter((s) => s !== 'blockade' || coastal).map((s) => `<option value="${s}" ${s === sel ? 'selected' : ''}>${U.esc(G.stratName(s))}</option>`).join('');
  const scoreBar = (sc) => {
    const l = sc >= 0 ? 50 : 50 + sc / 2, w = Math.abs(sc) / 2;
    return `<div class="score"><i style="left:${l}%;width:${w}%" class="${sc >= 0 ? 'up' : 'down'}"></i><span style="left:50%"></span></div>`;
  };

  // ------------------------------------------------------------ declare war
  let pendingReason = null, callSet = null;
  UI.on('askWar', (to) => {
    const reasons = G.reasonsAgainst(P(), to);
    pendingReason = reasons[0] || 'none';
    callSet = new Set(G.pactPartners(P(), ['alliance']).filter((a) => a !== to));
    warModal(to);
  });
  function warModal(to) {
    const T = G.c(to), me = G.P, chk = G.canDeclare(P(), to);
    const reasons = G.reasonsAgainst(P(), to);
    const allies = G.likelyAllies(P(), to);
    const mySide = [P(), ...[...callSet], ...G.vassalsOf(P())], theirSide = [to, ...allies.def];
    const str = (ids) => U.sum(ids, (id) => G.strength(G.c(id)));
    const ratio = str(mySide) / Math.max(1, str(theirSide));
    const gov = G.gov(me);
    let html = `<h2>Declare war on ${U.esc(T.name)}?</h2><p class="sub">${U.esc(G.govName(T.gov))} · ${U.troops(T.troops)} ${G.E.troops} · ${U.esc(T.terrain)} terrain (defender bonus ×${CONFIG.terrain[T.terrain]})</p>`;
    if (!chk.ok) html += `<p class="hint neg">${U.esc(chk.why)}</p>`;
    html += `<h4 class="list-h">Reason</h4><div class="choices">` + [...reasons, 'none'].map((r) => `<button class="choice ${pendingReason === r ? 'on' : ''} ${r === 'none' ? 'bad' : ''}" data-act="pickReason" data-arg="${to}:${r}"><b>${G.REASONS[r].name}</b><small>${G.REASONS[r].desc}</small></button>`).join('') + '</div>';
    if (pendingReason === 'none') html += `<p class="hint neg">No reason: −${Math.round(CONFIG.stability.unjustWarHit * gov.unjust)} stability (${U.esc(G.govName(me.gov))}), −${CONFIG.war.reasonlessRep} reputation, and their friends turn on you.</p>`;
    if (chk.nap) html += `<p class="hint neg">You have a non-aggression pact: breaking it costs ${CONFIG.diplomacy.breakNapWar.rep} reputation.</p>`;
    const myAllies = G.pactPartners(P(), ['alliance']).filter((a) => a !== to && !allies.def.includes(a));
    if (myAllies.length) html += `<h4 class="list-h">Call your allies</h4><div class="choices">` + myAllies.map((a) => `<button class="choice sm ${callSet.has(a) ? 'on' : ''}" data-act="toggleCall" data-arg="${to}:${a}">${UI.countryLink(a)}</button>`).join('') + '</div>';
    html += UI.section('Balance of power', UI.kv([
      ['Your side', mySide.map((x) => UI.countryLink(x)).join(' ')],
      ['Their side', theirSide.map((x) => UI.countryLink(x)).join(' ') + (allies.def.length ? ' <small class="dim">(pacts)</small>' : '')],
      ['Strength ratio', `<span class="${ratio >= 1 ? 'pos' : 'neg'}">${ratio.toFixed(2)} : 1</span>`],
    ]) + '<p class="hint">Strength counts troops (with diminishing returns), tech and fleets. Terrain, supply, strategy and morale decide the battles.</p>', 'scale');
    html += `<div class="btnrow">${UI.btn('Declare war', 'confirmWar', to, { cls: 'danger', icon: 'swords', disabled: !chk.ok })}${UI.btn('Cancel', 'closeModal', null, { cls: 'ghost' })}</div>`;
    UI.modal(html, { pause: true, size: 'wide' });
  }
  UI.on('pickReason', (arg) => { const [to, r] = arg.split(':'); pendingReason = r; warModal(to); });
  UI.on('toggleCall', (arg) => { const [to, a] = arg.split(':'); callSet.has(a) ? callSet.delete(a) : callSet.add(a); warModal(to); });
  UI.on('confirmWar', (to) => {
    const r = G.declareWar(P(), to, pendingReason, { callList: [...callSet] });
    UI.closeModal();
    if (!r.ok) { UI.toast(r.why, 'bad'); return; }
    UI.toast(`War declared on ${G.c(to).name}.`, 'bad');
    UI.active = 'war'; UI.renderDock();
    MapView.mode = 'war'; UI.renderMapCtl();
  });

  // ------------------------------------------------------------ front controls
  UI.on('setStrat', (v, el) => { const f = findFront(el.dataset.front); if (f) f.strat[P()] = v; el.blur(); });
  UI.on('setShare', (v, el) => {
    const f = findFront(el.dataset.front); if (!f) return;
    f.auto[P()] = false; f.share[P()] = +v / 100;
    const fs = G.frontsOf(P()), sum = U.sum(fs, (x) => x.share[P()]);
    if (sum > 1) for (const x of fs) if (x !== f) x.share[P()] *= Math.max(0, 1 - f.share[P()]) / Math.max(1e-6, sum - f.share[P()]);
    el.blur();
  });
  UI.on('autoShare', (id) => { const f = findFront(id); if (f) { f.auto[P()] = true; G.autoShares(P()); } });
  function findFront(id) { for (const w of G.S.wars) for (const f of w.fronts) if (f.id === id) return f; return null; }

  // ------------------------------------------------------------ peace
  UI.on('askPeace', (wid) => {
    const war = G.S.wars.find((w) => w.id === wid); if (!war) return;
    const pt = G.peaceTerms(war, P());
    let html = `<h2>Negotiate peace</h2><p class="sub">Warscore ${pt.score > 0 ? '+' : ''}${pt.score} in your favour · ${Math.round(pt.occLead * 100)}% of ${U.esc(G.c(pt.enemyLead).name)} occupied.</p>${scoreBar(pt.score)}`;
    html += '<div class="choices">' + pt.terms.map((t) => {
      const acc = G.peaceAcceptable(war, P(), t.type);
      return `<div class="choice static ${acc.ok ? '' : 'dimmed'}"><b>${t.name}${t.need != null ? ` <span class="tag ${t.ok ? 'good' : ''}">needs ${t.need}</span>` : ''}</b><small>${t.desc}</small>
        <small class="${acc.ok ? 'pos' : 'neg'}">${U.esc(acc.why)}</small>${UI.btn(acc.ok ? 'Propose' : 'They refuse', 'sendPeace', wid + ':' + t.type, { cls: 'sm ' + (acc.ok ? 'primary' : ''), disabled: !acc.ok })}</div>`;
    }).join('') + '</div>';
    UI.modal(html, { pause: true, size: 'wide' });
  });
  UI.on('sendPeace', (arg) => {
    const [wid, type] = arg.split(':');
    const war = G.S.wars.find((w) => w.id === wid); if (!war) return;
    const acc = G.peaceAcceptable(war, P(), type);
    UI.closeModal();
    if (!acc.ok) { UI.toast('They refused.', 'bad'); return; }
    G.makePeace(war, P(), type);
    UI.toast('Peace signed.', 'good');
  });

  // ------------------------------------------------------------ country panel: war section
  UI.extras.push((c) => {
    if (c.id === P()) return '';
    const w = G.warBetween(P(), c.id);
    if (w) return UI.section('War', `<p class="hint neg">At war since ${U.date(w.start)}. Warscore ${G.scoreFor(w, P())}.</p>${UI.btn('Open war room', 'tab', 'war', { cls: 'sm', icon: 'swords' })}`, 'swords');
    const reasons = G.reasonsAgainst(P(), c.id), chk = G.canDeclare(P(), c.id);
    return UI.section('War', `<p class="hint">${reasons.length ? 'Reasons: ' + reasons.map((r) => `<span class="tag bad">${G.REASONS[r].name}</span>`).join(' ') : 'You have no reason for war against them.'}</p>
      ${chk.ok ? UI.btn('Declare war…', 'askWar', c.id, { cls: 'sm danger', icon: 'swords' }) : `<p class="hint">${U.esc(chk.why)}</p>`}`, 'swords');
  });

  // ------------------------------------------------------------ the tab
  function frontCard(war, f) {
    const me = P(), enemy = f.x === me ? f.y : f.x, E = G.c(enemy), C = G.P;
    const myT = G.frontTroops(f, me), enT = G.frontTroops(f, enemy);
    const recon = ((C.fx || {}).recon || 0) > 0;
    const occMine = (f.x === me ? f.L : -f.L);
    const lineTxt = occMine > 0 ? `You hold ${occMine.toFixed(1)}% of ${U.esc(E.name)}` : occMine < 0 ? `They hold ${(-occMine).toFixed(1)}% of your land` : 'Front on the border';
    return `<div class="front">
      <div class="row">${UI.countryLink(enemy)}<span class="tag ${f.type === 'overseas' ? 'blue' : ''}">${f.type === 'overseas' ? 'Overseas' : 'Land'} front</span></div>
      <div class="line"><div class="lbar"><i style="width:${50 + Math.max(-50, Math.min(50, occMine / 2))}%"></i></div><small>${lineTxt}</small></div>
      <div class="vs"><div><small>You</small><b>${U.troops(myT)}</b></div><div class="mid">vs</div><div><small>${U.esc(E.name)}</small><b>${U.troops(enT)}</b></div></div>
      <div class="res"><span>Morale</span>${UI.bar(f.morale[me], 100, f.morale[me] < 35 ? 'bad' : 'good')}<b>${Math.round(f.morale[me])}</b></div>
      <div class="res"><span>Supply</span>${UI.bar(f.supply[me], 100, f.supply[me] < 35 ? 'bad' : 'warn')}<b>${Math.round(f.supply[me])}</b></div>
      <label class="ctl"><span>Strategy</span><select data-change="setStrat" data-front="${f.id}">${stratOpts(f.strat[me], C.coastal)}</select></label>
      <p class="hint">${G.STRAT_INFO[f.strat[me]]}</p>
      <p class="hint">Enemy strategy: ${recon ? `<b>${U.esc(G.stratName(f.strat[enemy]))}</b>` : '<i>unknown (research reconnaissance)</i>'}</p>
      <h4 class="list-h">Weapons ${UI.btn('', 'openArms', f.id, { cls: 'sm ghost', icon: 'gear', tip: 'Choose weapons' })}</h4>${UI.armsBlock ? UI.armsBlock(f) : ''}
      <label class="ctl"><span>Troops ${Math.round((f.share[me] || 0) * 100)}%${f.auto[me] ? ' (auto)' : ''}</span><input type="range" min="0" max="100" step="5" value="${Math.round((f.share[me] || 0) * 100)}" data-change="setShare" data-front="${f.id}"></label>
      ${f.auto[me] ? '' : UI.btn('Auto', 'autoShare', f.id, { cls: 'sm ghost' })}
      ${f.type === 'overseas' ? `<p class="hint">Landing force limited by transports: ${U.troops(G.overseasCap(me))}.</p>` : ''}
      ${f.last ? `<p class="battle">${U.esc(f.last.text)}</p>` : ''}
    </div>`;
  }

  UI.tab({
    id: 'war', order: 6, icon: 'swords', label: 'War Room', short: 'War',
    badge() { return G.warsOf(G.S.player).length || ''; },
    render() {
      const me = P(), C = G.P, wars = G.warsOf(me);
      let html = UI.section('Army', UI.kv([
        [U.esc(G.E.troops[0].toUpperCase() + G.E.troops.slice(1)), U.troops(C.troops)],
        ['At the front', U.troops(G.committedTroops(C))],
        ['In reserve', U.troops(C.troops - G.committedTroops(C))],
        ['War weariness', `${UI.bar(C.weariness, 100, C.weariness > 40 ? 'bad' : 'warn')} ${Math.round(C.weariness)}`],
      ]), 'users');
      if (!wars.length) {
        const targets = [...G.neighbors(me)].filter((id) => G.reasonsAgainst(me, id).length && G.canDeclare(me, id).ok);
        html += UI.section('At peace', `<p class="hint">Select a country to declare war. Wars need time: expect months of fighting and real losses.</p>` +
          (targets.length ? targets.slice(0, 10).map((id) => `<div class="row">${UI.countryLink(id)}${G.reasonsAgainst(me, id).map((r) => `<span class="tag bad">${G.REASONS[r].name}</span>`).join('')}${UI.btn('War…', 'askWar', id, { cls: 'sm danger' })}</div>`).join('') : '<p class="hint">No neighbour gives you a reason for war right now.</p>'), 'shield');
        return html;
      }
      for (const war of wars) {
        const sc = G.scoreFor(war, me), mine = G.sideOf(war, me);
        const enemyLead = mine === 'a' ? war.leadB : war.leadA;
        const ours = mine === 'a' ? war.a : war.b, theirs = mine === 'a' ? war.b : war.a;
        const lossMine = U.sum(ours, (id) => war.losses[id] || 0), lossTheirs = U.sum(theirs, (id) => war.losses[id] || 0);
        let body = `${scoreBar(sc)}<div class="row"><small>Warscore</small><b class="${sc >= 0 ? 'pos' : 'neg'}">${sc > 0 ? '+' : ''}${sc}</b></div>`;
        body += UI.kv([
          ['Reason', G.REASONS[war.reason].name], ['Since', U.date(war.start) + ` (${G.S.day - war.start} days)`],
          ['Your side', ours.map((x) => UI.countryLink(x)).join(' ')], ['Enemies', theirs.map((x) => UI.countryLink(x)).join(' ')],
          ['Losses', `${U.troops(lossMine)} <span class="dim">vs</span> ${U.troops(lossTheirs)}`],
        ]);
        const myFronts = war.fronts.filter((f) => f.x === me || f.y === me);
        body += myFronts.length ? myFronts.map((f) => frontCard(war, f)).join('') : '<p class="hint">You have no front in this war: no shared border and no transports to land troops. Build transports or support allies with a naval blockade.</p>';
        if (UI.conductBlock) body += UI.conductBlock(war);
        body += `<div class="btnrow">${UI.btn('Negotiate peace', 'askPeace', war.id, { cls: 'primary', icon: 'scroll' })}</div>`;
        body += `<h4 class="list-h">Battle log</h4><div class="wlog">${war.log.slice(-8).reverse().map((l) => `<p><time>${U.date(l.day)}</time>${U.esc(l.text)}</p>`).join('')}</div>`;
        html += UI.section(`${U.esc(G.c(war.leadA).name)} vs ${U.esc(G.c(war.leadB).name)}`, body, 'swords');
        void enemyLead;
      }
      return html;
    },
  });
})();

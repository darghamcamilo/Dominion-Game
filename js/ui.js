// UI shell: top bar, side dock + panels, log, modals, toasts, tooltip, start flow.
// Feature UIs register tabs with UI.tab({...}) and actions with UI.on(name, fn).
const UI = {
  tabs: [], extras: [], active: 'realm', selected: null, actions: {}, interacting: false, logFilter: 'mine',
  tab(def) { this.tabs.push(def); this.tabs.sort((a, b) => a.order - b.order); },
  on(name, fn) { this.actions[name] = fn; },
  act(name, arg, el) { const f = this.actions[name]; if (f) { f(arg, el); this.refresh(true); MapView.dirty = true; } },

  init() {
    const panel = U.byId('panel');
    panel.addEventListener('pointerdown', () => { this.interacting = true; });
    window.addEventListener('pointerup', () => { setTimeout(() => { this.interacting = false; }, 50); });
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (el && !el.disabled) { e.preventDefault(); this.act(el.dataset.act, el.dataset.arg, el); }
    });
    document.addEventListener('change', (e) => {
      const el = e.target.closest('[data-change]');
      if (el) this.act(el.dataset.change, el.value, el);
    });
    document.addEventListener('input', (e) => {
      const el = e.target.closest('[data-input]');
      if (el) this.act(el.dataset.input, el.value, el);
    });
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input, select, textarea')) return;
      if (e.code === 'Space') { e.preventDefault(); this.act('togglePause'); }
      if (e.key === '1' || e.key === '2' || e.key === '3') this.act('speed', [1, 2, 4][+e.key - 1]);
      if (e.key === 'Escape') this.closeModal();
    });
    this.on('togglePause', () => { if (!G.S) return; G.S.paused = !G.S.paused; this.renderTop(); });
    this.on('speed', (v) => { if (!G.S) return; G.S.speed = +v; G.S.paused = false; this.renderTop(); });
    this.on('tab', (id) => { this.active = id; this.renderDock(); this.renderPanel(true); });
    this.on('select', (id) => this.select(id));
    this.on('mapMode', (m) => { MapView.mode = m; MapView.dirty = true; this.renderMapCtl(); });
    this.on('zoom', (f) => MapView.zoomAt(MapView.w / 2, MapView.h / 2, +f));
    this.on('closeModal', () => this.closeModal());
    this.on('logFilter', (f) => { this.logFilter = f; this.renderLog(true); });
    this.on('recruit', (k) => { const r = G.recruit(G.P, +k); this.toast(r.ok ? `Recruiting ${U.troops(+k)} ${G.E.troops} for ${U.money(r.cost)}` : r.why, r.ok ? 'good' : 'bad'); });
    this.on('disband', (k) => { const n = G.disband(G.P, +k); this.toast(n > 0 ? `Disbanded ${U.troops(n)} ${G.E.troops}.` : 'All troops are committed to fronts.', n > 0 ? 'info' : 'bad'); });
    this.on('focusPlayer', () => { this.select(G.S.player); this.focusCountry(G.S.player); });
    this.on('gotoCountry', (id) => { this.select(id); this.focusCountry(id); });
  },

  // ---------------------------------------------------------------- layout
  buildShell() {
    U.byId('app').classList.remove('hidden');
    document.body.dataset.theme = G.E.theme;
    this.renderTop(); this.renderDock(); this.renderMapCtl(); this.renderPanel(true); this.renderLog(true);
  },
  renderTop() {
    if (!G.S) return;
    const P = G.P, b = P.lastBudget || G.budget(P), S = G.S;
    const stat = (icon, label, val, cls = '', tip = '') => `<div class="stat ${cls}" title="${U.esc(tip)}">${Icons.svg(icon, 18)}<div><small>${label}</small><b>${val}</b></div></div>`;
    const speedBtn = (v) => `<button class="spd ${!S.paused && S.speed === v ? 'on' : ''}" data-act="speed" data-arg="${v}" title="${v}x speed (key ${[1, 2, 4].indexOf(v) + 1})">${Icons.svg(['play', 'ff2', 'ff3'][[1, 2, 4].indexOf(v)], 15)}</button>`;
    const netTip = 'Daily revenue ' + U.money(b.revenue) + ' / expenses ' + U.money(b.expense);
    this.patch(U.byId('topbar'), `
      <div class="brand"><span class="crest">${Icons.svg('crown', 20)}</span><div><b>DOMINION</b><small>${U.esc(G.E.name)}</small></div></div>
      <button class="realm-chip" data-act="focusPlayer"><i style="background:${P.color}"></i>${U.esc(P.name)}<small>${U.esc(G.govName(P.gov))}</small></button>
      <div class="stats">
        ${stat('coin', 'Treasury', U.money(P.treasury), P.treasury < 0 ? 'neg' : '')}
        ${stat('trend', 'Net / day', U.signed(b.net, U.money), b.net < 0 ? 'neg' : 'pos', netTip)}
        ${stat('heart', 'Stability', Math.round(P.stability) + '%', P.stability < 35 ? 'neg' : '', 'Target ' + Math.round(P.stabTarget || P.stability) + '%')}
        ${stat('flame', 'War weariness', Math.round(P.weariness), P.weariness > 40 ? 'neg' : '')}
        ${stat('star', 'Reputation', Math.round(P.reputation), P.reputation < 30 ? 'neg' : '')}
      </div>
      <div class="clock">
        <div class="date">${Icons.svg('clock', 16)}<b>${U.date(S.day)}</b></div>
        <div class="speeds">
          <button class="spd pause ${S.paused ? 'on' : ''}" data-act="togglePause" title="Pause (Space)">${Icons.svg('pause', 16)}</button>
          ${speedBtn(1)}${speedBtn(2)}${speedBtn(4)}
        </div>
      </div>
      <button class="iconbtn" data-act="openMenu" title="Save, load and settings">${Icons.svg('gear', 20)}</button>`);
  },
  renderDock() {
    U.byId('dock').innerHTML = this.tabs.filter((t) => !t.hidden || !t.hidden()).map((t) => {
      const badge = t.badge ? t.badge() : '';
      return `<button class="dock-btn ${this.active === t.id ? 'on' : ''}" data-act="tab" data-arg="${t.id}" title="${t.label}">
        ${Icons.svg(t.icon, 22)}<span>${t.short || t.label}</span>${badge ? `<em>${badge}</em>` : ''}</button>`;
    }).join('');
  },
  // Replace only the children whose markup changed, so buttons keep their hover and press states between refreshes.
  patch(el, html) {
    const t = document.createElement('template'); t.innerHTML = html.trim();
    const next = [...t.content.childNodes], prev = [...el.childNodes];
    if (next.length !== prev.length) { el.replaceChildren(...next); return; }
    next.forEach((n, k) => { const o = prev[k]; if (o.nodeType !== n.nodeType || (o.outerHTML || o.textContent) !== (n.outerHTML || n.textContent)) o.replaceWith(n); });
  },
  renderPanel(force) {
    if (!G.S) return;
    const panel = U.byId('panel');
    if (!force && (this.interacting || panel.contains(document.activeElement) && document.activeElement.matches('input,select'))) return;
    const t = this.tabs.find((x) => x.id === this.active) || this.tabs[0];
    const scroll = U.byId('panel-body') ? U.byId('panel-body').scrollTop : 0;
    // Same tab and same selection: keep the scroll position (pressing a button in the panel used to jump to the top).
    // Only a different tab or a different country starts at the top, with the fade-in.
    const key = t.id + '|' + (this.selected || ''), same = panel._key === key;
    const body = t.render();
    const html = `<div class="panel-head">${Icons.svg(t.icon, 20)}<h2>${t.title ? t.title() : t.label}</h2></div><div id="panel-body" class="panel-body${same ? '' : ' fresh'}">${body}</div>`;
    const plain = html.replace(' fresh', '');
    // only touch the DOM when something changed (keeps hover states and avoids flicker)
    if (same && panel._html === plain) return;
    panel.innerHTML = html; panel._html = plain; panel._key = key;
    if (same) U.byId('panel-body').scrollTop = scroll;
  },
  renderMapCtl() {
    const modes = [['political', 'map', 'Political'], ['diplomacy', 'handshake', 'Diplomacy'], ['trade', 'scale', 'Trade'], ['naval', 'anchor', 'Naval'], ['war', 'swords', 'War']];
    U.byId('mapctl').innerHTML = `<div class="modes">${modes.map(([m, i, l]) => `<button class="${MapView.mode === m ? 'on' : ''}" data-act="mapMode" data-arg="${m}" title="${l} map">${Icons.svg(i, 17)}<span>${l}</span></button>`).join('')}</div>
      <div class="zoom"><button data-act="zoom" data-arg="1.4">${Icons.svg('plus', 16)}</button><button data-act="zoom" data-arg="0.7">${Icons.svg('minus', 16)}</button></div>`;
  },
  renderLog(force) {
    if (!G.S || (!force && !G.logDirty)) return;
    G.logDirty = false;
    const P = G.S.player;
    const items = G.S.log.filter((l) => this.logFilter === 'all' || l.who.includes(P) || l.type === 'world' || l.type === 'event').slice(-80).reverse();
    const inbox = this.renderInbox ? this.renderInbox() : '';
    U.byId('logpanel').innerHTML = `${inbox}<div class="log-head">${Icons.svg('scroll', 18)}<h3>Chronicle</h3>
      <div class="seg"><button class="${this.logFilter === 'mine' ? 'on' : ''}" data-act="logFilter" data-arg="mine">Mine</button><button class="${this.logFilter === 'all' ? 'on' : ''}" data-act="logFilter" data-arg="all">World</button></div></div>
      <ul class="log">${items.map((l) => `<li class="t-${l.type}"><time>${U.date(l.day)}</time>${U.esc(l.text)}</li>`).join('') || '<li class="empty">Nothing yet.</li>'}</ul>`;
  },
  refresh(force) {
    if (!G.S) return;
    this.renderTop();
    this.renderPanel(force);
    this.renderLog(force);
    if (force) this.renderDock();
  },

  // ---------------------------------------------------------------- selection
  select(rid) {
    this.selected = rid;
    MapView.selected = rid;
    MapView.dirty = true;
    this.active = 'realm';
    this.renderDock(); this.renderPanel(true);
  },
  focusCountry(cid) {
    const ids = G.owned[cid] || []; if (!ids.length) return;
    const r = G.R[ids.includes(cid) ? cid : ids[0]];
    const zoom = U.clamp(3.2 - Math.log10(Math.max(1, G.c(cid).area / 1e5)), 1.2, 5);
    MapView.centerOn(r.label[0], r.label[1], zoom);
  },
  selectedCountry() {
    const r = this.selected && G.S.regions[this.selected];
    return r && r.owner ? G.c(r.owner) : null;
  },

  // ---------------------------------------------------------------- widgets
  bar(v, max, cls = '') { const p = U.clamp(v / max, 0, 1) * 100; return `<div class="bar ${cls}"><i style="width:${p.toFixed(1)}%"></i></div>`; },
  kv(rows) { return `<dl class="kv">${rows.filter(Boolean).map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>`; },
  section(title, body, icon) { return `<section class="card"><h4>${icon ? Icons.svg(icon, 16) : ''}${title}</h4>${body}</section>`; },
  btn(label, act, arg, opts = {}) {
    return `<button class="btn ${opts.cls || ''}" data-act="${act}" ${arg != null ? `data-arg="${U.esc(arg)}"` : ''} ${opts.disabled ? 'disabled' : ''} title="${U.esc(opts.tip || '')}">${opts.icon ? Icons.svg(opts.icon, 16) : ''}${label}</button>`;
  },
  resBars(c) {
    return ['oil', 'food', 'metals'].map((r) => {
      const own = c.res[r], acc = G.access(c, r);
      const short = acc < CONFIG.economy.resourceDeficitThreshold;
      return `<div class="res ${short ? 'short' : ''}"><span>${U.esc(G.resName(r))}</span>${this.bar(own, 10, 'r-' + r)}<b>${own}${acc > own ? ` → ${acc.toFixed(1)}` : ''}</b></div>`;
    }).join('');
  },
  countryLink(id) { const c = G.c(id); return c ? `<a class="clink" data-act="gotoCountry" data-arg="${id}"><i style="background:${c.color}"></i>${U.esc(c.name)}</a>` : U.esc(id); },

  // ---------------------------------------------------------------- modal / toast / tooltip
  modal(html, opts = {}) {
    const root = U.byId('modal-root');
    root.innerHTML = `<div class="modal-back ${opts.cls || ''}"><div class="modal ${opts.size || ''}">${opts.noClose ? '' : `<button class="modal-x" data-act="closeModal">${Icons.svg('close', 18)}</button>`}${html}</div></div>`;
    root.classList.add('open');
    if (opts.pause && G.S) { this._wasPaused = G.S.paused; G.S.paused = true; }
  },
  closeModal() {
    const root = U.byId('modal-root'); root.classList.remove('open'); root.innerHTML = '';
    if (this._wasPaused === false && G.S) G.S.paused = false;
    this._wasPaused = null;
  },
  toast(text, type = 'info') {
    const t = document.createElement('div');
    t.className = 'toast ' + type; t.textContent = text;
    U.byId('toasts').appendChild(t);
    setTimeout(() => t.classList.add('out'), 3200);
    setTimeout(() => t.remove(), 3700);
  },
  tooltip(rid, e) {
    const tt = U.byId('tooltip');
    if (!rid || !e) { tt.classList.remove('on'); return; }
    const reg = G.S.regions[rid], st = G.R[rid], c = reg.owner && G.c(reg.owner);
    let html = `<b>${U.esc(c ? c.name : st.name)}</b>`;
    if (c && st.name !== c.name) html += `<small>${U.esc(st.name)}</small>`;
    if (!c) html += `<small>Unclaimed · ${U.pop(reg.pop)} people</small>`;
    else {
      html += `<small>${U.esc(G.govName(c.gov))} · GDP ${U.money(c.gdp)}/yr · ${U.troops(c.troops)} ${G.E.troops}</small>`;
      if (c.id !== G.S.player) {
        const rel = Math.round(G.rel(G.S.player, c.id));
        html += `<small>Relations <span class="${rel < 0 ? 'neg' : 'pos'}">${rel > 0 ? '+' : ''}${rel}</span>${G.atWarWith && G.atWarWith(G.S.player, c.id) ? ' · <span class="neg">AT WAR</span>' : ''}</small>`;
      }
      if (reg.occ) html += `<small class="neg">${Math.round(reg.occ.pct)}% occupied by ${U.esc(G.c(reg.occ.by) ? G.c(reg.occ.by).name : '?')}</small>`;
    }
    tt.innerHTML = html;
    tt.classList.add('on');
    const r = U.byId('mapwrap').getBoundingClientRect();
    tt.style.left = (e.clientX - r.left + 16) + 'px';
    tt.style.top = (e.clientY - r.top + 12) + 'px';
  },
};

// ======================================================================= core tabs
UI.tab({
  id: 'realm', order: 1, icon: 'flag', label: 'Country', short: 'Country',
  title() { const c = UI.selectedCountry(); return c ? U.esc(c.name) : (UI.selected ? 'Unclaimed land' : 'Country'); },
  render() {
    if (!UI.selected) return `<p class="hint">Click any country on the map to inspect it.</p>${UI.btn('Show my country', 'focusPlayer', null, { icon: 'pin', cls: 'wide' })}`;
    const reg = G.S.regions[UI.selected], st = G.R[UI.selected];
    const c = reg.owner && G.c(reg.owner);
    if (!c) return UI.unclaimedPanel ? UI.unclaimedPanel(UI.selected) :
      UI.section('Unclaimed land', UI.kv([['Region', U.esc(st.name)], ['People', U.pop(reg.pop)], ['Wealth', U.money(reg.gdp) + '/yr']]));
    const me = c.id === G.S.player;
    const ships = G.shipsOf(c.id), nShips = U.sum(Object.values(ships));
    const aiNames = { agg: 'Aggressive', tra: 'Trader', iso: 'Isolationist', opp: 'Opportunist' };
    let html = `<div class="country-head"><i class="swatch" style="background:${c.color}"></i><div><b>${U.esc(c.name)}</b>
      <small>${U.esc(G.govName(c.gov))}${me ? ' · You' : ' · ' + aiNames[c.ai]}</small></div></div>`;
    if (st.name !== c.name) html += `<p class="sub">Region: ${U.esc(st.name)}${reg.core && reg.core !== c.id ? ` (conquered, ${Math.round(reg.integ * 100)}% integrated)` : ''}</p>`;
    html += UI.section('Overview', UI.kv([
      ['Population', U.pop(c.pop)],
      ['GDP', U.money(c.gdp) + ' / yr'],
      ['Treasury', me ? U.money(c.treasury) : '~' + U.money(c.treasury)],
      ['Stability', `${UI.bar(c.stability, 100, c.stability < 35 ? 'bad' : 'good')} ${Math.round(c.stability)}%`],
      [U.esc(G.E.troops[0].toUpperCase() + G.E.troops.slice(1)), U.troops(c.troops)],
      ['Fleet', c.coastal ? `${Math.round(nShips)} ships` : 'Landlocked (no ports)'],
      ['Techs', c.techs.length + ' / ' + Object.keys(CONFIG.techTree).length],
      ['Terrain', c.terrain[0].toUpperCase() + c.terrain.slice(1)],
      ['Territories', (G.owned[c.id] || []).length + ' · ' + U.num(c.area) + ' km²'],
    ]), 'chart');
    html += UI.section('Resources', UI.resBars(c), 'bolt');
    for (const f of UI.extras) html += f(c) || '';
    return html;
  },
});

UI.tab({
  id: 'economy', order: 2, icon: 'coin', label: 'Economy', short: 'Economy',
  render() {
    const P = G.P, b = P.lastBudget || G.budget(P);
    const names = { tax: 'Taxes', defense: 'Defense budget', trade: 'Trade deals', tribute: 'Tribute in', territories: 'Territories',
      army: 'Army upkeep', navy: 'Navy upkeep', supply: 'War supply', interest: 'Debt interest', tributeOut: 'Tribute out', reparations: 'Reparations', reparationsIn: 'Reparations in', building: 'Shipyards', blockade: 'Blockade losses', warDamage: 'Bombing & sabotage', ...(UI.budgetNames || {}) };
    const rows = (o, sign) => Object.entries(o).filter(([, v]) => Math.abs(v) > 1e-9).map(([k, v]) =>
      `<tr><td>${names[k] || k}</td><td class="${sign}">${sign === 'neg' ? '−' : '+'}${U.money(v)}</td><td class="dim">${U.money(v * 365)}/yr</td></tr>`).join('');
    let html = UI.section('Daily budget', `<table class="budget">${rows(b.rev, 'pos')}${rows(b.exp, 'neg')}
      <tr class="total"><td>Net</td><td class="${b.net < 0 ? 'neg' : 'pos'}">${U.signed(b.net, U.money)}</td><td class="dim">${U.money(b.net * 365)}/yr</td></tr></table>
      <p class="hint">Tax multipliers: government ×${b.mult.government.toFixed(2)}, stability ×${b.mult.stability.toFixed(2)}${b.mult.tech > 1 ? `, tech ×${b.mult.tech.toFixed(2)}` : ''}.</p>`, 'coin');
    const parts = P.stabParts || {};
    const pn = { base: 'Government base', weariness: 'War weariness', debt: 'Debt', food: 'Food shortage', occupation: 'Occupation', transition: 'Regime change', events: 'Events', unrest: 'Unrest in conquests', ...(UI.stabNames || {}) };
    html += UI.section('Stability', `<div class="big">${Math.round(P.stability)}% <small>→ ${Math.round(P.stabTarget || 0)}%</small></div>` +
      UI.kv(Object.entries(parts).map(([k, v]) => [pn[k] || k, `<span class="${v < 0 ? 'neg' : ''}">${v >= 0 && k !== 'base' ? '+' : ''}${Math.round(v)}</span>`])), 'heart');
    const queued = U.sum(P.training, (t) => t.amt), max = G.maxTroops(P);
    const scale = Math.max(1, Math.pow(10, Math.floor(Math.log10(Math.max(1, P.troops / 20)))));
    const batches = CONFIG.military.recruitBatches.map((k) => k * scale / (scale >= 10 ? 5 : 1));
    html += UI.section(`Army (${U.esc(G.E.troops)})`, UI.kv([
      ['Active', U.troops(P.troops)], ['In training', queued ? U.troops(queued) + ` (${Math.max(...P.training.map((t) => t.days))} days)` : '—'],
      ['Manpower cap', U.troops(max)], ['Upkeep per 1k', U.money(G.armyRefUpkeep(1) * P.costFactor) + '/yr'],
    ]) + `<div class="btnrow">${batches.map((k) => UI.btn('+' + U.troops(k), 'recruit', k, { tip: 'Cost ' + U.money(G.recruitCost(P, k)) })).join('')}</div>
      <div class="btnrow">${batches.map((k) => UI.btn('−' + U.troops(k), 'disband', k, { cls: 'ghost' })).join('')}</div>`, 'users');
    html += UI.section('Resources', UI.resBars(P) + '<p class="hint">Below 3 is a shortage. Trade with producers to fix it.</p>', 'bolt');
    return html;
  },
});

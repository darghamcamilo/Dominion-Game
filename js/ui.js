// In-game UI, icons and numbers only: top bar, war bar, tap tag, round double-tap menu, AI offer bubbles on the map,
// feedback pings, bottom bar (troop slider, auto attack, warship), Tech + Menu dropdowns, victory screen.
// Icon names show on hover (desktop) or long press (touch) via data-tip.
const UI = {
  actions: {}, pop: null, panels: { build: false, tech: false, army: false }, menuFor: 0, menuCell: -1, tagFor: 0, tagCell: -1, overShown: false, askCd: {}, confirmFor: 0,
  on(name, fn) { this.actions[name] = fn; },
  act(name, arg) { const f = this.actions[name]; if (f) f(arg); },
  get S() { return G.S; },
  get P() { return G.S.C[G.S.player]; },

  init() {
    // long press shows an icon's name and swallows the click that follows
    let timer = null, held = null;
    document.addEventListener('pointerdown', (e) => {
      const el = e.target.closest('[data-tip]');
      clearTimeout(timer);
      if (el) timer = setTimeout(() => { held = el; el.classList.add('tipshow'); setTimeout(() => el.classList.remove('tipshow'), 1400); }, 450);
      if (!e.target.closest('#radial, #pop, #topbar, #tag, #bubbles, #modal, #bottom, #warbar, #buildbar, #techpanel, #armypanel') && e.target.id !== 'map') { this.closeRadial(); this.closePop(); }
    });
    document.addEventListener('pointerup', () => clearTimeout(timer));
    document.addEventListener('pointercancel', () => clearTimeout(timer));
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (held) { const h = held; held = null; if (el === h || (el && h.contains(el))) { e.preventDefault(); return; } }
      if (!el || el.disabled) return;
      e.preventDefault();
      if (el.closest('#radial') && performance.now() - this.radialAt < 350) return; // a stray click from the gesture that opened it
      Sound.play('click');
      this.act(el.dataset.act, el.dataset.arg);
    });
    document.addEventListener('input', (e) => {
      if (e.target.id === 'share') this.setShare(+e.target.value);
      if (e.target.id === 'reserve' && G.S) { G.S.reserve = +e.target.value / 100; this.armyDirty = true; this.renderArmy(); }
    });
    document.addEventListener('change', async (e) => {
      if (e.target.id !== 'importfile' || !e.target.files[0]) return;
      try { await Save.importText(await e.target.files[0].text()); } catch (err) { this.ping(innerWidth / 2, innerHeight / 2, 'upload'); }
      e.target.value = ''; if (this.svOpen) this.renderSaves();
    });
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input')) return;
      if (e.key === 'Escape' && this.svOpen) { this.closeSaves(); return; }
      if (!G.S || Main.mode !== 'game') return;
      if (e.code === 'Space') { e.preventDefault(); this.act('pause'); }
      const k = '1234'.indexOf(e.key); if (k >= 0) this.act('speed', CONFIG.speeds[k]);
      if (e.key === 'Escape') this.escape();
      if (e.key === '[' || e.key === ']') this.setShare(this.S.share * 100 + (e.key === ']' ? 5 : -5)); // troops per attack
    });
    this.bindActions();
  },

  // ---------------------------------------------------------------- HUD
  startGame() {
    const S = this.S, P = this.P, E = G.E;
    this.overShown = false; this.pop = null; this.askCd = {}; this.confirmFor = 0;
    U.byId('hud').classList.remove('hidden');
    U.byId('topbar').innerHTML = `
      <span class="swatch big" style="background:${P.color}" data-tip="${U.esc(P.name)}"></span>
      <div class="tb-stat" data-tip="${U.esc(E.troops)}">${Icons.svg(E.unitArt, 22)}<div><b id="tb-troops">0</b><div class="fill"><i id="tb-fill"></i></div></div></div>
      <div class="tb-stat gold" data-tip="Gold">${Icons.svg('coin', 22)}<b id="tb-gold">0</b></div>
      <div class="tb-stat world" data-tip="World control">${Icons.svg('globe', 22)}<b id="tb-world">0%</b></div>
      <div class="tb-speed" id="tb-speed"></div>
      <div class="tb-tools">
        <button data-act="panel" data-arg="army" id="tg-army" data-tip="Army">${Icons.svg('users', 20)}</button>
        <button data-act="panel" data-arg="tech" id="tg-tech" data-tip="Tech">${Icons.svg('flask', 20)}</button>
        <button data-act="saves" id="tg-saves" data-tip="Saves">${Icons.svg('save', 20)}</button>
        <button data-act="pop" data-arg="menu" data-tip="Menu">${Icons.svg('gear', 20)}</button>
      </div>`;
    U.byId('bottom').innerHTML = `
      <div class="slider" data-tip="Troops per attack">${Icons.svg(E.unitArt, 20)}<input type="range" id="share" min="10" max="100" step="5" value="${Math.round(S.share * 100)}"><b id="sl-pct"></b><small id="sl-n"></small></div>
      <button class="ibtn" data-act="auto" id="btn-auto" data-tip="Auto attack">${Icons.svg('bolt', 24)}</button>
      <button class="ibtn" data-act="panel" data-arg="build" id="tg-build" data-tip="Build">${Icons.svg('hammer', 24)}</button>`;
    this.loadPanels();
    this.closeAll();
    this.applyPanels();
    U.byId('bubbles').innerHTML = ''; U.byId('pings').innerHTML = '';
    this.setShare(S.share * 100);
    this.update();
  },
  setShare(v) {
    this.S.share = U.clamp(v, 10, 100) / 100;
    const el = U.byId('sl-pct'); if (el) el.textContent = Math.round(this.S.share * 100) + '%';
    const sl = U.byId('share'); if (sl) sl.style.setProperty('--fill', ((this.S.share * 100 - 10) / 90 * 100).toFixed(1) + '%');
    this.updateShare();
  },
  updateShare() { const n = U.byId('sl-n'); if (n) n.textContent = U.num(this.P.troops * this.S.share); },

  update() {
    const S = this.S; if (!S || Main.mode !== 'game') return;
    const P = this.P, max = G.maxTroops(P);
    this.tween('tb-troops', P.troops);
    U.byId('tb-fill').style.width = U.clamp(P.troops / max * 100, 0, 100) + '%';
    this.tween('tb-gold', P.gold);
    U.byId('tb-world').textContent = (G.worldShare(S.player) * 100).toFixed(G.worldShare(S.player) < 0.1 ? 1 : 0) + '%';
    const speeds = CONFIG.speeds.map((s) => `<button data-act="speed" data-arg="${s}" class="${!S.paused && S.speed === s ? 'on' : ''}">${s}x</button>`).join('');
    const sp = `<button data-act="pause" class="${S.paused ? 'on' : ''}" data-tip="${S.paused ? 'Resume' : 'Pause'}">${Icons.svg(S.paused ? 'play' : 'pause', 18)}</button>` + speeds;
    const box = U.byId('tb-speed'); if (box.dataset.k !== sp) { box.dataset.k = sp; box.innerHTML = sp; }
    this.updateShare();
    U.byId('btn-auto').classList.toggle('on', !!P.autoAttack);
    if (this.panels.build) this.renderBuild();
    if (this.panels.tech && (S.ticks % 5 === 0 || this.techDirty)) this.renderTech();
    if (this.panels.army && (S.ticks % 3 === 0 || this.armyDirty)) this.renderArmy();
    this.renderWar();
    this.renderBubbles();
    if (this.menu && S.ticks % 5 === 0 && (this.menu.sub === 'methods' || (this.menu.o > 0 && G.rel(S.player, this.menu.o).war))) this.renderRadial();
    if (this.tagFor) this.renderTag();
    if (this.pop && (S.ticks % 5 === 0 || this.popDirty)) this.renderPop();
    if (S.gameOver && !this.overShown) this.showGameOver();
  },
  // Top bar numbers glide to their new value instead of jumping (big jumps flash green or red).
  tween(id, v) {
    const el = U.byId(id); if (!el) return;
    const T = (this.tw = this.tw || {}), t = T[id] || (T[id] = { v, shown: v });
    if (Math.abs(v - t.v) > Math.max(500, Math.abs(t.v) * 0.08)) { el.classList.remove('up', 'down'); void el.offsetWidth; el.classList.add(v > t.v ? 'up' : 'down'); }
    t.v = v;
    if (!this.twLoop) {
      this.twLoop = true;
      const step = () => {
        let busy = false;
        for (const k in T) { const q = T[k]; if (Math.abs(q.v - q.shown) > 0.5) { q.shown += (q.v - q.shown) * 0.22; busy = true; } else q.shown = q.v; const e = U.byId(k); if (e) e.textContent = U.num(q.shown); }
        if (busy) requestAnimationFrame(step); else this.twLoop = false;
      };
      requestAnimationFrame(step);
    }
  },
  renderWar() {
    const S = this.S, ws = G.warStatus(S.player), el = U.byId('warbar');
    if (!ws) { U.vis(el, false); return; }
    U.vis(el, true);
    const p = ws ? ws.mine / Math.max(1, ws.mine + ws.theirs) : 1;
    const dots = ws.enemies.slice(0, 4).map((e) => { const w = S.wars && S.wars[e], ms = w ? w.methods : [], cv = G.control(e);
      const ann = G.canAnnex(S.player, e) ? `<button class="ann" data-act="wb-annex" data-arg="${e}" data-tip="Annex ${U.esc(S.C[e].name)}">${Icons.svg('crown', 15)}</button>` : '';
      return `<span class="enemy" data-tip="${U.esc(S.C[e].name)}"><span class="swatch" style="background:${S.C[e].color}"></span><b class="ctl">${Math.floor(cv * 100)}%</b>${ms.map((m) => Icons.svg(this.methodIcon(m), 13)).join('')}${ann}</span>`; }).join('');
    const take = '';
    el.innerHTML = `<span class="swatch" style="background:${this.P.color}"></span><b>${U.num(ws ? ws.mine : this.P.troops)}</b>
      <div class="wb-bar"><i style="width:${(p * 100).toFixed(1)}%"></i></div><b>${U.num(ws ? ws.theirs : 0)}</b>${dots}${take}`;
    el.className = p >= 0.5 ? 'winning' : 'losing';
  },

  // ---------------------------------------------------------------- AI offers: bubbles above the country, check or X
  renderBubbles() {
    const S = this.S, box = U.byId('bubbles');
    const vis = S.proposals.slice(0, CONFIG.diplomacy.maxVisibleProposals);
    for (const p of vis) if (p.shown < 0) p.shown = S.time;
    const key = vis.map((p) => p.id).join(',');
    const icon = { ally: 'handshake', trade: 'coin', peace: 'whiteflag' }, cls = { ally: 'good', trade: 'gold', peace: 'good' };
    const tip = { ally: 'Alliance offer', trade: 'Trade offer', peace: 'Peace offer' };
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.innerHTML = vis.map((p) => `<div class="bubble" data-id="${p.id}" data-from="${p.from}">
        <span class="bi ${cls[p.kind]}" data-tip="${tip[p.kind]}">${Icons.svg(icon[p.kind], 20)}</span>
        <button class="yes" data-act="offerYes" data-arg="${p.id}" data-tip="Accept">${Icons.svg('check', 18)}</button>
        <button class="no" data-act="offerNo" data-arg="${p.id}" data-tip="Decline">${Icons.svg('close', 16)}</button>
        <i class="bt"></i></div>`).join('');
    }
    for (const p of vis) {
      const el = box.querySelector(`[data-id="${p.id}"] .bt`);
      if (el) el.style.width = Math.max(0, 100 - (S.time - p.shown) / CONFIG.diplomacy.proposalSeconds * 100) + '%';
    }
    this.follow();
  },
  // Keep everything anchored to the map in place as it pans and zooms (called after every map draw).
  follow() {
    const S = this.S; if (!S) return;
    const place = (el, cell, dx, dy) => { const [x, y] = MapView.cellScreen(cell); el.style.transform = `translate(${Math.round(x + dx)}px, ${Math.round(y + dy)}px)`; };
    for (const el of U.byId('bubbles').children) { const c = S.C[+el.dataset.from]; if (c) place(el, c.label.c, -el.offsetWidth / 2, -80); }
    if (this.tagFor && this.tagCell >= 0) place(U.byId('tag'), this.tagCell, 14, 10);
    if (this.menu && this.menuCell >= 0) place(U.byId('radial'), this.menuCell, 0, 0);
  },

  // ---------------------------------------------------------------- tap / menu gestures (hit = MapView.hitTest result)
  tapHit(hit, x, y) {
    this.closeRadial(); this.closePop();
    if (this.placing) { this.place(hit, x, y); return; }
    const sel = this.selShip && !this.selShip.dead && this.selShip.owner === this.S.player ? this.selShip : null;
    if (hit.ship && hit.ship.kind === 'war' && hit.ship.owner === this.S.player) { this.selShip = hit.ship; this.showSTag(hit.ship); return; }
    if (sel && hit.kind === 'water') { if (!G.orderShip(sel, hit.cell)) this.ping(x, y, 'ship'); return; }
    this.selShip = null;
    if (hit.building) { this.showBTag(hit.building); return; }
    if (hit.kind === 'water' || hit.cell < 0) { this.hideTag(); return; }
    this.tap(hit.cell, x, y);
  },
  // Build toolbar placement: tap a building icon, then tap your land.
  place(hit, x, y) {
    const type = this.placing, P = this.S.player, cell = hit.ground != null ? hit.ground : hit.cell;
    if (cell < 0) return;
    const r = type === 'warship' ? G.placeWarship(P, cell) : G.build(P, type, cell);
    if (r.ok) { this.setPlacing(null); if (r.ship) this.selShip = r.ship; this.update(); return; }
    this.ping(x, y, { own: 'flag', sea: 'anchor', near: type === 'warship' ? 'ship' : type, gold: 'coin', port: 'anchor', water: 'anchor', max: 'ship' }[r.code] || 'close');
  },
  setPlacing(type) {
    this.placing = type;
    U.byId('map').style.cursor = type ? 'crosshair' : '';
    U.byId('buildbar').dataset.k = ''; if (this.panels.build) this.renderBuild();
  },
  menuHit(hit, x, y) {
    if (hit.cell < 0) return;
    this.hideTag();
    if (hit.building && hit.building.owner === this.S.player) { this.openRadial({ type: 'building', b: hit.building, cell: hit.building.cell }); return; }
    const S = this.S, o = hit.kind === 'water' ? -1 : S.owner[hit.cell];
    if (hit.kind === 'water') this.openRadial({ type: 'water', cell: hit.cell });
    else if (o === S.player) this.openRadial({ type: 'own', cell: hit.cell });
    else if (o === 0) this.openRadial({ type: 'empty', cell: hit.cell });
    else this.openRadial({ type: 'country', o, cell: hit.cell });
  },
  tap(cell, x, y) {
    const S = this.S, o = S.owner[cell];
    if (o === 0) { this.hideTag(); this.attack(cell, x, y); return; }
    this.showTag(o, cell);
    if (o !== S.player && G.rel(S.player, o).war) this.attack(cell, x, y);
  },
  doubleTap(cell, x, y) { this.menuHit(MapView.hitTest(...MapView.cellScreen(cell)), x, y); },
  // Tap feedback: a ripple where the game registered the gesture (double ring for double tap).
  ripple(x, y, kind) {
    const box = U.byId('pings'); if (!box) return;
    const el = document.createElement('div');
    el.className = 'ripple ' + kind; el.style.left = x + 'px'; el.style.top = y + 'px';
    box.appendChild(el);
    setTimeout(() => el.remove(), 700);
  },
  closeAll() { this.closeRadial(); this.closePop(); this.hideTag(); },
  // Escape: close the round menu, tag and gear menu first; if none was open, close the panels.
  escape() {
    if (this.placing) { this.setPlacing(null); return; }
    if (this.selShip) { this.selShip = null; this.hideTag(); return; }
    const transient = this.menu || this.pop || this.tagFor;
    this.closeAll();
    if (!transient) { this.setPanel('build', false); this.setPanel('tech', false); this.setPanel('army', false); }
  },

  // ---------------------------------------------------------------- toggle panels (build toolbar, tech), state remembered
  loadPanels() { try { Object.assign(this.panels, JSON.parse(localStorage.getItem('dominion.panels') || '{}')); } catch (e) { /* ignore */ } },
  setPanel(id, open) {
    this.panels[id] = !!open;
    try { localStorage.setItem('dominion.panels', JSON.stringify(this.panels)); } catch (e) { /* private mode */ }
    this.applyPanels();
  },
  applyPanels() {
    for (const id of ['build', 'tech', 'army']) {
      const el = U.byId({ build: 'buildbar', tech: 'techpanel', army: 'armypanel' }[id]), on = this.panels[id];
      U.vis(el, on);
      const t = U.byId('tg-' + id); if (t) t.classList.toggle('on', on);
    }
    if (this.panels.build) this.renderBuild();
    if (this.panels.tech) this.renderTech();
    if (this.panels.army) this.renderArmy();
  },
  renderBuild() {
    const P = this.P, el = U.byId('buildbar'), wcost = G.warshipCost(P);
    const icon = { city: 'city', factory: 'factory', port: 'anchor', airbase: 'plane', defense: 'shield' };
    const costs = G.BTYPES.map((t) => G.bCost(P.i, t));
    const k = [this.placing, P.warships, wcost, Math.floor(P.gold / 500), costs.join()].join();
    if (el.dataset.k === k) return;
    el.dataset.k = k;
    el.innerHTML = G.BTYPES.map((t, n) => `<button class="ibtn wide bt ${this.placing === t ? 'on' : ''} ${P.gold < costs[n] ? 'poor' : ''}" data-act="place" data-arg="${t}" data-tip="${U.esc(G.bName(t))}">${Icons.svg(icon[t], 22)}<small>${U.num(costs[n])}</small></button>`).join('') +
      `<span class="sep"></span><button class="ibtn wide bt ${this.placing === 'warship' ? 'on' : ''} ${P.gold < wcost ? 'poor' : ''}" data-act="place" data-arg="warship" ${P.warships >= CONFIG.warships.max ? 'disabled' : ''} data-tip="${U.esc(G.E.ships.war)}">${Icons.svg('ship', 22)}<small>${U.num(wcost)}</small></button>
      <button class="ibtn close" data-act="panel" data-arg="build" data-tip="Close">${Icons.svg('close', 16)}</button>`;
  },
  // Tech tree: one row per branch, tier 1 then tier 2 (needs tier 1). Each node shows its effect as a number.
  renderTech() {
    this.techDirty = false;
    const P = this.P, el = U.byId('techpanel');
    const FX = { strength: ['swords', 'Attack'], speed: ['bolt', 'Speed'], gold: ['coin', 'Gold'], navy: ['ship', 'Navy'], growth: ['arrowup', 'Regrowth'], trade: ['trade', 'Trade'] };
    const BR = [['army', 'swords'], ['move', 'bolt'], ['econ', 'coin'], ['people', 'users'], ['navy', 'ship']];
    const totals = {}; CONFIG.tech.forEach((t, i) => { if (P.techs[i]) totals[t.fx] = (totals[t.fx] || 0) + t.v; });
    const node = (i) => {
      const t = CONFIG.tech[i], own = P.techs[i], cost = G.techCost(P, i), locked = t.req != null && !P.techs[t.req];
      const [ic] = FX[t.fx];
      const btn = own ? `<span class="done">${Icons.svg('check', 16)}</span>`
        : locked ? `<span class="tlock" data-tip="Needs ${U.esc(G.E.tech[t.req])}">${Icons.svg('lock', 14)}</span>`
        : `<button class="buy ${P.gold < cost ? 'poor' : ''}" data-act="buyTech" data-arg="${i}">${Icons.svg('coin', 13)}${U.num(cost)}</button>`;
      return `<div class="tnode ${own ? 'owned' : locked ? 'locked' : 'open'}" data-tip="${U.esc(t.text)}"><div class="tn-h"><span class="tn-i">${Icons.svg(ic, 15)}</span><b>${U.esc(G.E.tech[i])}</b></div><div class="tn-f"><span class="chip-fx">+${Math.round(t.v * 100)}%</span>${btn}</div></div>`;
    };
    const rows = BR.map(([b, ic]) => {
      const ids = CONFIG.tech.map((t, i) => (t.branch === b ? i : -1)).filter((i) => i >= 0).sort((a, c) => (CONFIG.tech[a].req != null) - (CONFIG.tech[c].req != null));
      return `<div class="trow"><span class="tbr">${Icons.svg(ic, 16)}</span>${ids.map(node).join('<i class="tlink"></i>')}</div>`;
    }).join('');
    const sum = Object.keys(FX).map((k) => `<span class="tsum ${totals[k] ? 'on' : ''}" data-tip="${FX[k][1]}">${Icons.svg(FX[k][0], 14)}<b>+${Math.round((totals[k] || 0) * 100)}%</b></span>`).join('');
    const html = `<div class="ph">${Icons.svg('flask', 20)}<span class="tsums">${sum}</span><button class="x" data-act="panel" data-arg="tech" data-tip="Close">${Icons.svg('close', 16)}</button></div>
      <div class="pb"><div class="tree">${rows}</div>` + `<div class="tsec">${Icons.svg('swords', 16)}</div>` + ['air', 'drones', 'cyber', 'naval'].map((k) => {
        const own = G.warTech(P, k), cost = G.warTechCost(P, k), [name, icon] = G.E.wartech[k];
        const text = { air: 'Bombing sorties from your airbases.', drones: 'Cheap strikes, deadly vs low tech.', cyber: 'Shut down their buildings, trade, growth.', naval: 'Naval assaults hit twice as hard.' }[k];
        return `<div class="tech ${own ? 'owned' : ''}"><span class="ticon">${Icons.svg(icon, 20)}</span><div class="tt"><b>${U.esc(name)}</b><small>${text}</small></div>
          ${own ? `<span class="done">${Icons.svg('check', 18)}</span>` : `<button class="buy ${P.gold < cost ? 'poor' : ''}" data-act="buyWarTech" data-arg="${k}">${Icons.svg('coin', 14)}${U.num(cost)}</button>`}</div>`;
      }).join('') + '</div>';
    if (el.dataset.html !== html) { const pb = el.querySelector('.pb'), top = pb ? pb.scrollTop : 0; el.innerHTML = html; el.dataset.html = html; const nb = el.querySelector('.pb'); if (nb) nb.scrollTop = top; } // only when something changed, keeping the scroll
  },
  // Army panel: home troops and regrowth, stance, how much stays home, and every front with reinforce and recall.
  renderArmy() {
    this.armyDirty = false;
    const S = this.S, P = this.P, el = U.byId('armypanel'), E = G.E, max = G.maxTroops(P);
    const mine = S.attacks.filter((a) => a.from === P.i && !a.dead && a.troops >= 1);
    const boats = S.ships.filter((s) => s.kind === 'boat' && s.owner === P.i && !s.dead);
    const away = mine.reduce((t, a) => t + a.troops, 0) + boats.reduce((t, b) => t + b.troops, 0);
    const regrow = (() => { const T = CONFIG.troops, f = G.bfx(P), B = CONFIG.buildings, total = P.troops + P.away;
      return total >= max ? 0 : T.growth * (1 + P.fx.growth) * (1 + Math.min(B.cap, B.city.growth * f.city + B.factory.growth * f.factory)) * S.D.playerGrowth * max * Math.max(0.04, 1 - total / max); })();
    const st = S.stance || 'balanced', SD = CONFIG.stances;
    const stance = [['defend', 'shield', `Defend: defence +${Math.round((SD.defend.def - 1) * 100)}%, attack ${Math.round((SD.defend.atk - 1) * 100)}%`], ['balanced', 'scale', 'Balanced'], ['attack', 'swords', `Attack: attack +${Math.round((SD.attack.atk - 1) * 100)}%, defence ${Math.round((SD.attack.def - 1) * 100)}%`]]
      .map(([k, ic, tip]) => `<button class="seg ${st === k ? 'on' : ''}" data-act="stance" data-arg="${k}" data-tip="${tip}">${Icons.svg(ic, 18)}</button>`).join('');
    const rows = mine.sort((a, b) => b.troops - a.troops).map((a) => {
      const T = a.to > 0 ? S.C[a.to] : null, sea = a.landing >= 0;
      return `<div class="front"><span class="swatch" style="background:${T ? T.color : '#c9c2b2'}"></span><span class="fn">${T ? U.esc(T.name) : Icons.svg('flag', 14)}</span>${sea ? `<span class="dim" data-tip="Beachhead">${Icons.svg('anchor', 13)}</span>` : ''}
        <b class="ft">${U.num(a.troops)}</b>
        <button class="ibtn sm" data-act="atk-more" data-arg="${a.id}" data-tip="Send ${Math.round(S.share * 100)}% more">${Icons.svg('plus', 16)}</button>
        <button class="ibtn sm" data-act="atk-recall" data-arg="${a.id}" data-tip="Recall (${Math.round(CONFIG.recallShare * 100)}% come home)">${Icons.svg('home', 16)}</button></div>`;
    }).join('') + boats.map((b) => `<div class="front"><span class="dim">${Icons.svg('ship', 15)}</span><span class="fn">${b.to > 0 && S.C[b.to] ? U.esc(S.C[b.to].name) : ''}</span><b class="ft">${U.num(b.troops)}</b></div>`).join('');
    const html = `<div class="ph">${Icons.svg('users', 20)}<span></span><button class="x" data-act="panel" data-arg="army" data-tip="Close">${Icons.svg('close', 16)}</button></div>
      <div class="pb">
        <div class="astat"><div data-tip="At home"><span class="dim">${Icons.svg(E.unitArt, 16)}</span><b>${U.num(P.troops)}</b><small>/ ${U.num(max)}</small></div>
          <div data-tip="Regrowth per second"><span class="dim">${Icons.svg('arrowup', 16)}</span><b>+${U.num(regrow)}</b><small>/s</small></div>
          <div data-tip="Out on attacks and boats"><span class="dim">${Icons.svg('swords', 16)}</span><b>${U.num(away)}</b></div></div>
        <div class="abar"><i style="width:${(P.troops / Math.max(1, max) * 100).toFixed(1)}%"></i><em style="left:${((S.reserve || 0) * 100).toFixed(1)}%" data-tip="Reserve line"></em></div>
        <div class="arow"><span class="dim" data-tip="Stance">${Icons.svg('flag', 16)}</span><div class="segs">${stance}</div></div>
        <div class="arow" data-tip="Keep at home: auto attack and the ground push never send these"><span class="dim">${Icons.svg('home', 16)}</span><input type="range" id="reserve" min="0" max="80" step="5" value="${Math.round((S.reserve || 0) * 100)}" style="--fill:${((S.reserve || 0) / 0.8 * 100).toFixed(1)}%"><b>${Math.round((S.reserve || 0) * 100)}%</b></div>
        <div class="fronts">${rows || `<div class="sv-empty">${Icons.svg('swords', 22)}</div>`}</div>
        ${mine.length > 1 ? `<button class="big-btn load" data-act="atk-recall-all">${Icons.svg('home', 16)} ${Icons.svg('swords', 14)}</button>` : ''}
      </div>`;
    if (el.dataset.html !== html) {
      const focus = document.activeElement && document.activeElement.id === 'reserve'; // don't rebuild under a dragging slider
      if (!focus) { el.innerHTML = html; el.dataset.html = html; }
    }
  },
  attack(cell, x, y) {
    const S = this.S, P = S.player;
    const r = G.attack(P, cell, G.sendTroops(P, S.share));
    if (!r.ok) this.ping(x, y, { troops: G.E.unitArt, sea: 'anchor', boats: 'ship', ally: 'handshake', water: 'anchor' }[r.code] || 'close');
  },
  // Wordless failure feedback where you tapped.
  ping(x, y, icon) {
    const el = document.createElement('div');
    el.className = 'ping'; el.innerHTML = Icons.svg(icon, 18) + '<i>' + Icons.svg('close', 12) + '</i>';
    el.style.left = x + 'px'; el.style.top = y + 'px';
    U.byId('pings').appendChild(el);
    setTimeout(() => el.remove(), 900);
  },
  pingAt(o, icon) { const [x, y] = MapView.cellScreen(this.S.C[o].label.c); this.ping(x, y, icon); },

  // tiny tag: flag, name, troops, gold, relation dot
  showTag(o, cell) { this.tagFor = o; this.tagCell = cell; this.renderTag(); U.vis(U.byId('tag'), true); this.follow(); },
  hideTag() { this.tagFor = 0; this.tagB = null; this.tagS = null; U.vis(U.byId('tag'), false); },
  // Building tag: type, owner, level and what it does, as icons and numbers.
  showSTag(s) { this.tagB = null; this.tagS = s; this.tagFor = s.owner; this.tagCell = G.shipCell(s); this.renderTag(); U.vis(U.byId('tag'), true); this.follow(); },
  showBTag(b) { this.tagB = b; this.tagFor = b.owner; this.tagCell = b.cell; this.renderTag(); U.vis(U.byId('tag'), true); this.follow(); },
  bEffects(b) {
    const B = CONFIG.buildings, L = b.level, pct = (v) => '+' + Math.round(v * 100) + '%', ic = (n) => Icons.svg(n, 15);
    if (b.type === 'city') return `${ic(G.E.unitArt)}<b>${pct(B.city.troops * L)}</b>${ic('coin')}<b>${pct(B.city.gold * L)}</b>${ic('arrowup')}<b>${pct(B.city.growth * L)}</b>`;
    if (b.type === 'factory') return `${ic('arrowup')}<b>${pct(B.factory.growth * L)}</b>${ic('train')}<b>${(B.factory.trainEvery / L).toFixed(1)}s</b>`;
    if (b.type === 'port') return `${ic('ship')}${ic(b.blockaded ? 'noentry' : 'check')}${ic('coin')}<b>${G.S.routes.filter((r) => r.kind === 'sea' && (r.a === b.owner || r.b === b.owner)).length}</b>`;
    if (b.type === 'airbase') return `${ic('plane')}<b>${B.airbase.planes * L}</b>`;
    return `${ic('shield')}<b>×${(B.defense.mult + B.defense.perLevel * (L - 1)).toFixed(2)}</b>${ic('target')}<b>${B.defense.radius}</b>`;
  },
  relDot(o) {
    if (o === this.S.player) return '<span class="dot you" data-tip="You"></span>';
    const r = G.rel(this.S.player, o);
    return r.war ? '<span class="dot war" data-tip="Enemy"></span>' : r.ally ? '<span class="dot ally" data-tip="Ally"></span>' : '<span class="dot neutral" data-tip="Neutral"></span>';
  },
  renderTag() {
    const c = this.S.C[this.tagFor];
    if (!c || !c.alive) { this.hideTag(); return; }
    if (this.tagS) {
      const s = this.tagS; if (s.dead) { this.hideTag(); return; }
      this.tagCell = G.shipCell(s);
      U.byId('tag').innerHTML = `<div class="tag-h"><span class="bicon" style="background:${c.color}">${Icons.svg('ship', 16)}</span><b>${U.esc(G.E.ships.war)}</b></div>
        <div class="tag-s">${Icons.svg('heart', 15)}<b>${Math.max(0, Math.round(s.hp))}</b>${Icons.svg(s.order ? 'target' : s.hold != null ? 'anchor' : 'ship', 15)}${this.relDot(c.i)}</div>`;
      return;
    }
    if (this.tagB) {
      const b = this.tagB, icon = { city: 'city', factory: 'factory', port: 'anchor', airbase: 'plane', defense: 'shield' }[b.type];
      U.byId('tag').innerHTML = `<div class="tag-h"><span class="bicon" style="background:${c.color}">${Icons.svg(icon, 16)}</span><b>${U.esc(G.bName(b.type))}</b><span class="lvl">L${b.level}</span>${b.capital ? Icons.svg('star', 14, 'gold') : ''}</div>
        <div class="tag-s">${this.bEffects(b)}${this.relDot(c.i)}</div>`;
      return;
    }
    U.byId('tag').innerHTML = `<div class="tag-h"><span class="flag" style="color:${c.color}">${Icons.svg('flag', 18)}</span><b>${U.esc(c.name)}</b></div>
      <div class="tag-s">${Icons.svg(G.E.unitArt, 15)}<b>${U.num(c.troops)}</b>${Icons.svg('coin', 15, 'gold')}<b>${U.num(c.gold)}</b>${this.relDot(c.i)}</div>`;
  },

  // ---------------------------------------------------------------- round double-tap menu
  radialButtons(t) {
    const S = this.S, out = [];
    const b = (act, icon, tip, cls, arg) => out.push({ act, icon, tip, cls, arg });
    if (t.type === 'water') { b('r-shiphere', 'ship', 'Warship here', 'gold'); return out; }
    if (t.type === 'building') {
      if (t.b.level < CONFIG.buildings.maxLevel) b('r-upgrade', 'arrowup', 'Upgrade ' + U.num(G.upgradeCost(t.b)), this.P.gold >= G.upgradeCost(t.b) ? 'gold' : 'gold dim', t.b.id);
      b('r-binfo', t.b.type === 'port' ? 'anchor' : t.b.type === 'airbase' ? 'plane' : t.b.type === 'defense' ? 'shield' : t.b.type, 'Info', 'good', t.b.id);
      return out;
    }
    if (t.type === 'empty') { b('r-claim', G.E.unitArt, 'Claim', 'good'); return out; }
    if (t.type === 'own') { b('r-build', 'hammer', 'Build', 'gold'); b('r-auto', 'bolt', 'Auto attack', this.P.autoAttack ? 'good active' : 'good'); b('r-tech', 'flask', 'Tech', 'gold'); return out; }
    const o = t.o, r = G.rel(S.player, o);
    if (r.war) {
      const cv = G.control(o), full = G.canAnnex(S.player, o);
      b('r-methods', 'swords', 'Attack methods', t.sub === 'methods' ? 'bad active' : 'bad');
      b('r-annex', 'crown', full ? 'Annex' : 'Annex · ' + Math.floor(cv * 100) + '%', full ? 'gold ready' : 'gold locked', o);
      out[out.length - 1].extra = `<svg class="ring" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" pathLength="100" stroke-dasharray="${(cv * 100).toFixed(1)} 100"/></svg>` + (full ? '' : `<i class="lk">${Icons.svg('lock', 11)}</i>`);
      b('r-peace', 'whiteflag', 'Ask for peace', 'good');
      return out;
    }
    if (r.ally) {
      b('r-unally', 'unally', 'Cancel alliance', 'bad');
      r.route ? b('r-untrade', 'coinx', 'Cancel trade', 'gold') : b('r-trade', 'coin', 'Trade', 'gold');
      this.confirmFor === o ? b('r-warok', 'check', 'Confirm war on ally', 'bad active') : b('r-war', 'swords', 'Declare war', 'bad');
      return out;
    }
    b('r-ally', 'handshake', 'Ally', 'good');
    r.route ? b('r-untrade', 'coinx', 'Cancel trade', 'gold') : b('r-trade', 'coin', 'Trade', 'gold');
    b('r-war', 'swords', 'Declare war', 'bad');
    return out;
  },
  openRadial(t) {
    this.menu = t; this.menuFor = t.type === 'country' ? t.o : 0; this.menuCell = t.cell; this.radialAt = performance.now();
    this.renderRadial();
    U.vis(U.byId('radial'), true);
    this.follow();
  },
  renderRadial() {
    const t = this.menu; if (!t) return;
    if (t.type === 'country' && !(this.S.C[t.o] && this.S.C[t.o].alive)) { this.closeRadial(); return; }
    const btns = this.radialButtons(t), n = btns.length, R = n <= 1 ? 54 : n <= 3 ? 58 : 66, arg = t.type === 'country' ? t.o : t.cell;
    const center = t.type === 'country' ? `style="background:${this.S.C[t.o].color}"` : '';
    const html = `<button class="center" ${center} data-act="r-close" data-tip="Close">${Icons.svg('close', 14)}</button>` + btns.map((b, k) => {
      const a = -Math.PI / 2 + (k * 2 * Math.PI) / n;
      return `<button class="rb ${b.cls}" style="left:${Math.round(Math.cos(a) * R)}px;top:${Math.round(Math.sin(a) * R)}px" data-act="${b.act}" data-arg="${b.arg != null ? b.arg : arg}" data-tip="${b.tip}">${Icons.svg(b.icon, 26)}${b.extra || ''}</button>`;
    }).join('') + (t.type === 'country' && t.sub === 'methods' ? this.methodRow(t.o, R) : '');
    const el = U.byId('radial'); if (el.innerHTML !== html && el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; } // unchanged refreshes keep the buttons still
  },
  // Second icon row: the attack methods. Active = gold ring, locked = grey with a lock, cyber shows its cooldown.
  methodIcon(m) { const w = G.E.wartech; return m === 'ground' ? G.E.unitArt : m === 'naval' ? 'ship' : w[m][1]; },
  methodName(m) { return m === 'ground' ? 'Ground push' : G.E.wartech[m][0]; },
  methodRow(o, R) {
    const P = this.S.player, n = G.METHODS.length, gap = 62;
    return `<div class="mrow" style="top:${-R - 92}px;left:${-((n - 1) * gap) / 2 - 27}px">` + G.METHODS.map((m) => {
      const ready = G.methodReady(P, m), on = G.methodOn(o, m);
      const need = { tech: 'Unlock in Tech', airbase: 'Needs an airbase', port: 'Needs a port', warship: 'Needs a warship', cooldown: 'Recharging' }[ready.need] || '';
      const cd = m === 'cyber' && ready.need === 'cooldown' ? Math.ceil((this.S.C[P].cyberReady || 0) - this.S.time) + 's' : '';
      return `<button class="mb ${on ? 'on' : ''} ${ready.ok ? '' : 'locked'}" data-act="r-method" data-arg="${o}:${m}" data-tip="${U.esc(this.methodName(m))}${need ? ' · ' + need : ''}">${Icons.svg(this.methodIcon(m), 24)}${!ready.ok && ready.need !== 'cooldown' ? `<i class="lk">${Icons.svg('lock', 11)}</i>` : ''}${cd ? `<i class="cd">${cd}</i>` : ''}</button>`;
    }).join('') + '</div>';
  },
  closeRadial() { this.menu = null; this.menuFor = 0; this.confirmFor = 0; const el = U.byId('radial'); U.vis(el, false); el.dataset.html = ''; },
  canAsk(o, kind) {
    const k = o + ':' + kind, t = this.askCd[k] || 0;
    if (this.S.time < t) return false;
    this.askCd[k] = this.S.time + 15;
    return true;
  },

  bindActions() {
    const P = () => this.S.player;
    const done = () => { this.closeRadial(); this.popDirty = true; this.update(); };
    const no = (o) => G.event('no', o);
    this.on('pop', (id) => this.openPop(this.pop === id ? null : id));
    this.on('panel', (id) => this.setPanel(id, !this.panels[id]));
    this.on('pause', () => { this.S.paused = !this.S.paused; this.popDirty = true; this.update(); });
    this.on('speed', (s) => { this.S.speed = +s; this.S.paused = false; this.update(); });
    this.on('auto', () => { const p = this.P; p.autoAttack = !p.autoAttack; this.update(); });
    this.on('warship', () => { const r = G.buildWarship(P()); if (!r.ok) { const el = document.querySelector('#buildbar [data-act=warship]'); if (el) { const b = el.getBoundingClientRect(); this.ping(b.left + b.width / 2, b.top, 'coin'); } } this.update(); });
    this.on('buyTech', (t) => { const r = G.buyTech(P(), +t); if (r.ok) Sound.play('capture'); this.techDirty = true; this.update(); });
    this.on('offerYes', (id) => { G.answer(+id, true); this.update(); });
    this.on('offerNo', (id) => { G.answer(+id, false); this.update(); });
    // round menu
    this.on('r-ally', (o) => { o = +o; if (this.canAsk(o, 'ally') && AI.decide(o, P(), 'ally')) G.ally(P(), o); else no(o); done(); });
    this.on('r-trade', (o) => {
      o = +o;
      if (this.canAsk(o, 'trade') && AI.decide(o, P(), 'trade') && G.startTrade(P(), o)) { /* the map shows it */ } else no(o);
      done();
    });
    this.on('r-war', (o) => {
      o = +o;
      if (G.rel(P(), o).ally) { this.confirmFor = o; this.renderRadial(); return; }
      G.declareWar(P(), o);
      if (G.rel(P(), o).war && this.menu) { this.menu.sub = 'methods'; this.radialAt = 0; this.renderRadial(); } else done();
    });
    this.on('r-warok', (o) => { o = +o; G.cancelAlliance(P(), o); G.declareWar(P(), o); this.confirmFor = 0; if (this.menu) { this.menu.sub = 'methods'; this.radialAt = 0; this.renderRadial(); } });
    this.on('r-unally', (o) => { G.cancelAlliance(P(), +o); done(); });
    this.on('r-untrade', (o) => { G.cancelTrade(P(), +o); done(); });
    this.on('r-annex', (o) => {
      o = +o;
      if (!G.canAnnex(P(), o)) { const el = document.querySelector('#radial [data-act=r-annex]'), bb = el && el.getBoundingClientRect(); if (bb) this.ping(bb.left + bb.width / 2, bb.top, 'lock'); return; }
      G.annexWar(P(), o); Sound.play('capture'); this.closeRadial(); this.update();
    });
    this.on('wb-annex', (o) => { if (G.annexWar(P(), +o).ok) Sound.play('capture'); this.update(); });
    this.on('r-methods', (o) => { if (!this.menu) return; this.menu.sub = this.menu.sub === 'methods' ? null : 'methods'; this.renderRadial(); });
    this.on('r-method', (arg) => {
      const [o, m] = arg.split(':'), oi = +o, on = G.methodOn(oi, m);
      const r = G.setMethod(P(), oi, m, !on, this.menuCell);
      if (!r.ok) { const el = document.querySelector(`#radial [data-arg="${arg}"]`); const bb = el && el.getBoundingClientRect(); if (bb) this.ping(bb.left + bb.width / 2, bb.top, { tech: 'flask', airbase: 'plane', port: 'anchor', warship: 'ship', gold: 'coin', cooldown: 'clock' }[r.need] || 'close'); }
      this.radialAt = 0; this.renderRadial(); this.update();
    });
    this.on('stance', (k) => { this.S.stance = k; Sound.play('click'); this.armyDirty = true; this.renderArmy(); });
    this.on('atk-recall', (id) => { if (G.recall(P(), +id)) Sound.play('click'); this.armyDirty = true; this.renderArmy(); this.update(); });
    this.on('atk-recall-all', () => { for (const a of this.S.attacks.filter((x) => x.from === P() && !x.dead)) G.recall(P(), a.id); this.armyDirty = true; this.renderArmy(); this.update(); });
    this.on('atk-more', (id) => { const ok = G.reinforce(P(), +id, G.sendTroops(P(), this.S.share)); if (ok) Sound.play('attack'); this.armyDirty = true; this.renderArmy(); this.update(); });
    this.on('buyWarTech', (k) => { const r = G.buyWarTech(P(), k); if (r.ok) Sound.play('capture'); this.techDirty = true; this.update(); });
    this.on('r-close', () => this.closeRadial());
    this.on('place', (type) => this.setPlacing(this.placing === type ? null : type));
    this.on('r-build', () => { this.closeRadial(); this.setPanel('build', true); });
    this.on('r-upgrade', (id) => { const b = this.S.buildings.find((x) => x.id === +id); const r = G.upgrade(this.S.player, b); if (!r.ok && b) this.ping(...MapView.cellScreen(b.cell), r.code === 'gold' ? 'coin' : 'close'); done(); if (b) this.showBTag(b); });
    this.on('r-binfo', (id) => { const b = this.S.buildings.find((x) => x.id === +id); this.closeRadial(); if (b) this.showBTag(b); });
    this.on('r-claim', (cell) => { const [x, y] = MapView.cellScreen(+cell); this.closeRadial(); this.attack(+cell, x, y); });
    this.on('r-auto', () => { this.P.autoAttack = !this.P.autoAttack; done(); });
    this.on('r-tech', () => { this.closeRadial(); this.setPanel('tech', true); });
    this.on('r-shiphere', () => { const cell = this.menuCell, r = G.placeWarship(P(), cell); if (!r.ok) this.ping(...MapView.cellScreen(cell), r.code === 'port' ? 'anchor' : 'coin'); else this.selShip = r.ship; done(); });
    this.on('r-peace', (o) => {
      o = +o; const r = G.rel(P(), o);
      if (this.S.time >= r.peaceAsk) { r.peaceAsk = this.S.time + CONFIG.diplomacy.peaceAskCooldown; if (AI.decide(o, P(), 'peace')) G.makePeace(P(), o); else no(o); } else no(o);
      done();
    });
    this.on('sound', () => { Sound.set(!Sound.on); this.popDirty = true; this.update(); });
    this.on('restart', () => Main.restart());
    // ---- saves
    this.on('saves', () => this.openSaves());
    this.on('sv-close', () => this.closeSaves());
    this.on('sv-new', async () => { await Save.save(null); this.renderSaves(); this.savedFlash(); });
    this.on('sv-load', async (id) => { this.closeSaves(true); const ok = await Save.load(id); if (!ok) this.ping(innerWidth / 2, innerHeight / 2, 'folder'); });
    this.on('sv-del', async (id) => { if (this.svConfirm !== id) { this.svConfirm = id; this.renderSaves(); return; } this.svConfirm = null; await Save.del(id); this.renderSaves(); });
    this.on('sv-ren', (id) => { this.svEdit = id; this.renderSaves(); const i = U.byId('sv-name'); if (i) { i.focus(); i.select(); } });
    this.on('sv-exp', (id) => Save.exportFile(id));
    this.on('sv-imp', () => U.byId('importfile').click());
    this.on('quit', () => Main.mainMenu());
    this.on('overWatch', () => { this.closeModal(); this.S.gameOver.watch = true; this.S.paused = false; });
    this.on('overNew', () => { this.closeModal(); Main.newGameScreen(); });
    this.on('overMenu', () => { this.closeModal(); Main.mainMenu(); });
  },

  // ---------------------------------------------------------------- Tech + Menu dropdowns
  openPop(id) {
    this.pop = id;
    this.closeRadial();
    document.querySelectorAll('.tb-tools button').forEach((b) => b.classList.toggle('on', b.dataset.arg === id));
    const el = U.byId('pop');
    if (!id) { U.vis(el, false); return; }
    U.vis(el, true);
    this.renderPop();
  },
  closePop() { if (this.pop) this.openPop(null); },
  renderPop() {
    this.popDirty = false;
    const el = U.byId('pop'), S = this.S, P = this.P;
    el.className = this.pop;
    if (this.pop === 'menu') {
      el.innerHTML = `<button class="ibtn" data-act="pause" data-tip="${S.paused ? 'Resume' : 'Pause'}">${Icons.svg(S.paused ? 'play' : 'pause', 22)}</button>
        <button class="ibtn" data-act="sound" data-tip="Sound">${Icons.svg(Sound.on ? 'sound' : 'mute', 22)}</button>
        <button class="ibtn" data-act="restart" data-tip="Restart">${Icons.svg('restart', 22)}</button>
        <button class="ibtn" data-act="quit" data-tip="Main menu">${Icons.svg('home', 22)}</button>`;
    }
  },

  // ---------------------------------------------------------------- saves list (top bar disk, main menu Load)
  openSaves() {
    this.closeAll();
    this.svPrevPaused = G.S ? G.S.paused : null;
    if (G.S && Main.mode === 'game') G.S.paused = true;
    this.svConfirm = null; this.svEdit = null; this.svOpen = true;
    this.renderSaves();
  },
  closeSaves(keepPaused) {
    if (!this.svOpen) return;
    this.svOpen = false; this.closeModal();
    if (G.S && Main.mode === 'game' && !keepPaused && this.svPrevPaused !== null) G.S.paused = this.svPrevPaused;
  },
  renderSaves() {
    const list = Save.list(), inGame = Main.mode === 'game';
    const when = (t) => { const d = new Date(t); return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }); };
    const rows = list.map((m) => `<div class="sv-row ${m.id === Save.AUTO ? 'auto' : ''}">
        <span class="swatch" style="background:${m.color}"></span>
        <div class="sv-main">${this.svEdit === m.id ? `<input id="sv-name" data-id="${m.id}" value="${U.esc(m.name)}" maxlength="40">` : `<b>${U.esc(m.name)}</b>`}
          <small>${m.id === Save.AUTO ? Icons.svg('restart', 12) + ' ' : ''}${U.esc(m.eraName)} · ${U.esc(m.country)} · ${when(m.savedAt)}</small></div>
        <span class="sv-world" data-tip="World control">${Icons.svg('globe', 15)}${m.world}%</span>
        <button class="ibtn sm good" data-act="sv-load" data-arg="${m.id}" data-tip="Load">${Icons.svg('play', 18)}</button>
        <button class="ibtn sm" data-act="sv-ren" data-arg="${m.id}" data-tip="Rename">${Icons.svg('pencil', 17)}</button>
        <button class="ibtn sm" data-act="sv-exp" data-arg="${m.id}" data-tip="Export">${Icons.svg('download', 17)}</button>
        <button class="ibtn sm ${this.svConfirm === m.id ? 'bad' : ''}" data-act="sv-del" data-arg="${m.id}" data-tip="${this.svConfirm === m.id ? 'Tap again to delete' : 'Delete'}">${Icons.svg(this.svConfirm === m.id ? 'check' : 'trash', 17)}</button>
      </div>`).join('');
    this.modal(`<div class="saves"><div class="sv-h">${Icons.svg('folder', 22)}<span></span>
        ${inGame ? `<button class="ibtn sm good" data-act="sv-new" data-tip="Save now">${Icons.svg('save', 18)}</button>` : ''}
        <button class="ibtn sm" data-act="sv-imp" data-tip="Import">${Icons.svg('upload', 18)}</button>
        <button class="ibtn sm" data-act="sv-close" data-tip="Close">${Icons.svg('close', 16)}</button></div>
      <div class="sv-list">${rows || `<div class="sv-empty">${Icons.svg('folder', 28)}</div>`}</div></div>`);
    const inp = U.byId('sv-name');
    if (inp) {
      const done = () => { if (!this.svEdit) return; Save.rename(inp.dataset.id, inp.value || 'Save'); this.svEdit = null; this.renderSaves(); };
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(); if (e.key === 'Escape') { this.svEdit = null; this.renderSaves(); } e.stopPropagation(); });
      inp.addEventListener('blur', done);
    }
  },
  savedFlash() { const b = U.byId('tg-saves'); if (!b) return; b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); },

  // ---------------------------------------------------------------- victory / defeat
  showGameOver() {
    const S = this.S, o = S.gameOver; this.overShown = true; S.paused = true;
    this.closeAll();
    Sound.play(o.won ? 'capture' : 'war');
    this.modal(`<div class="over ${o.won ? 'won' : 'lost'}">
      <div class="big-icon">${Icons.svg(o.won ? 'crown' : 'brokenflag', 84)}${o.won ? '<i class="spark s1"></i><i class="spark s2"></i><i class="spark s3"></i><i class="spark s4"></i>' : ''}</div>
      <div class="over-s">
        <div data-tip="Time played">${Icons.svg('clock', 22)}<b>${U.time(S.time)}</b></div>
        <div data-tip="Countries conquered">${Icons.svg('flag', 22)}<b>${S.conquered}</b></div>
        <div data-tip="World control">${Icons.svg('globe', 22)}<b>${Math.round(G.worldShare(S.player) * 100)}%</b></div>
      </div>
      <div class="over-b"><button class="big-btn primary" data-act="overNew">${Icons.svg('play', 20)}New Game</button>
        <button class="ibtn" data-act="overWatch" data-tip="Keep watching">${Icons.svg('eye', 22)}</button>
        <button class="ibtn" data-act="overMenu" data-tip="Main menu">${Icons.svg('home', 22)}</button></div></div>`);
  },
  modal(html) { const m = U.byId('modal'); m.innerHTML = `<div class="modal-card">${html}</div>`; U.vis(m, true); },
  closeModal() { this.svOpen = false; const m = U.byId('modal'); m.classList.add('hidden'); m.innerHTML = ''; },
};

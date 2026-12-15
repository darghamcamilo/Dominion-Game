// In-game UI (desktop): top bar with Tech + Menu dropdowns, war bar, hover tooltip, right-click menu,
// AI offers, toasts, and the bottom bar (troop slider, auto attack, warship).
const UI = {
  actions: {}, pop: null, menuFor: 0, overShown: false, askCd: {},
  on(name, fn) { this.actions[name] = fn; },
  act(name, arg) { const f = this.actions[name]; if (f) f(arg); },
  get S() { return G.S; },
  get P() { return G.S.C[G.S.player]; },

  init() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (!el) { if (!e.target.closest('#pop, #ctx, #topbar')) { this.closePop(); this.closeMenu(); } return; }
      if (el.disabled) return;
      e.preventDefault();
      Sound.play('click');
      this.act(el.dataset.act, el.dataset.arg);
    });
    document.addEventListener('input', (e) => { if (e.target.id === 'share') this.setShare(+e.target.value); });
    document.addEventListener('keydown', (e) => {
      if (e.target.matches('input')) return;
      if (!G.S || Main.mode !== 'game') return;
      if (e.code === 'Space') { e.preventDefault(); this.act('pause'); }
      if (e.key === '1' || e.key === '2' || e.key === '3') this.act('speed', [1, 2, 4][+e.key - 1]);
      if (e.key === 'Escape') { this.closeMenu(); this.closePop(); }
    });
    this.bindActions();
  },

  // ---------------------------------------------------------------- HUD
  startGame() {
    const S = this.S, P = this.P, E = G.E;
    this.overShown = false; this.pop = null; this.askCd = {};
    U.byId('hud').classList.remove('hidden');
    U.byId('topbar').innerHTML = `
      <div class="tb-name"><span class="swatch" style="background:${P.color}"></span><b>${U.esc(P.name)}</b></div>
      <div class="tb-stat" id="tb-troops-box">${Icons.svg(E.unitArt, 22)}<div><b id="tb-troops">0</b><div class="fill"><i id="tb-fill"></i></div></div></div>
      <div class="tb-stat" id="tb-gold-box">${Icons.svg('coin', 22)}<b id="tb-gold">0</b></div>
      <div class="tb-speed" id="tb-speed"></div>
      <div class="tb-tools">
        <button data-act="pop" data-arg="tech" id="btn-tech">${Icons.svg('flask', 18)}Tech</button>
        <button data-act="pop" data-arg="menu" id="btn-menu" title="Menu">${Icons.svg('gear', 18)}</button>
      </div>`;
    U.byId('bottom').innerHTML = `
      <div class="slider"><div class="sl-top"><span>Attack with <b id="sl-pct"></b></span><small id="sl-n"></small></div>
        <input type="range" id="share" min="10" max="100" step="5" value="${Math.round(S.share * 100)}"></div>
      <button class="big-btn toggle" data-act="auto" id="btn-auto">${Icons.svg('bolt', 20)}<span>Auto attack<small id="auto-state">Off</small></span></button>
      <button class="big-btn" data-act="warship" id="btn-ship">${Icons.svg('ship', 20)}<span>${U.esc(E.ships.war)}<small id="ship-cost"></small></span></button>`;
    this.closeMenu(); this.closePop(); this.hover(-1);
    U.byId('props').innerHTML = ''; U.byId('toasts').innerHTML = '';
    this.setShare(S.share * 100);
    this.update();
  },
  setShare(v) {
    this.S.share = U.clamp(v, 10, 100) / 100;
    const el = U.byId('sl-pct'); if (el) el.textContent = Math.round(this.S.share * 100) + '%';
    this.updateShare();
  },
  updateShare() { const n = U.byId('sl-n'); if (n) n.textContent = U.num(this.P.troops * this.S.share) + ' ' + G.E.troops.toLowerCase(); },

  update() {
    const S = this.S; if (!S || Main.mode !== 'game') return;
    const P = this.P, max = G.maxTroops(P);
    U.byId('tb-troops').textContent = U.num(P.troops);
    U.byId('tb-fill').style.width = U.clamp(P.troops / max * 100, 0, 100) + '%';
    U.byId('tb-gold').textContent = U.num(P.gold);
    U.byId('tb-troops-box').title = `${G.E.troops}: ${U.num(P.troops)} of ${U.num(max)} max`;
    U.byId('tb-gold-box').title = `Gold: +${U.num(P.goldRate)} per second plus trade`;
    U.byId('tb-speed').innerHTML = `<button data-act="pause" class="${S.paused ? 'on' : ''}" title="Pause (Space)">${Icons.svg(S.paused ? 'play' : 'pause', 18)}</button>` +
      CONFIG.speeds.map((s) => `<button data-act="speed" data-arg="${s}" class="${!S.paused && S.speed === s ? 'on' : ''}">${s}x</button>`).join('');
    this.updateShare();
    U.byId('auto-state').textContent = P.autoAttack ? 'On' : 'Off';
    U.byId('btn-auto').classList.toggle('on', !!P.autoAttack);
    const sb = U.byId('btn-ship');
    sb.disabled = !P.coast.size || P.warships >= CONFIG.warships.max;
    U.byId('ship-cost').textContent = P.coast.size ? U.num(G.warshipCost(P)) + ' gold' : 'no coast';
    sb.classList.toggle('poor', P.gold < G.warshipCost(P));
    this.renderWar();
    this.renderProps();
    if (this.pop && (S.ticks % 5 === 0 || this.popDirty)) this.renderPop();
    if (this.tipCell >= 0) this.hover(this.tipCell, this.tipX, this.tipY);
    if (S.gameOver && !this.overShown) this.showGameOver();
  },
  renderWar() {
    const ws = G.warStatus(this.S.player), el = U.byId('warbar');
    if (!ws) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    const p = ws.mine / Math.max(1, ws.mine + ws.theirs);
    const names = ws.enemies.map((e) => G.name(e));
    el.innerHTML = `<div class="wb-side me">You <b>${U.num(ws.mine)}</b></div>
      <div class="wb-bar"><i style="width:${(p * 100).toFixed(1)}%"></i></div>
      <div class="wb-side them"><b>${U.num(ws.theirs)}</b> ${U.esc(names.length > 2 ? names.length + ' enemies' : names.join(' + '))}</div>`;
    el.className = p >= 0.5 ? 'winning' : 'losing';
  },

  // ---------------------------------------------------------------- toasts + AI offers
  toast(text, kind) {
    const box = U.byId('toasts'); if (!box) return;
    const t = document.createElement('div');
    t.className = 'toast ' + (kind || 'info'); t.textContent = text;
    box.appendChild(t);
    while (box.children.length > 3) box.firstChild.remove();
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3000);
  },
  renderProps() {
    const S = this.S, box = U.byId('props');
    const vis = S.proposals.slice(0, CONFIG.diplomacy.maxVisibleProposals);
    for (const p of vis) if (p.shown < 0) p.shown = S.time;
    const key = vis.map((p) => p.id).join(',');
    const text = { ally: 'offers an alliance', trade: 'wants to trade', peace: 'asks for peace' };
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.innerHTML = vis.map((p) => `<div class="prop" data-id="${p.id}">
        <span class="swatch" style="background:${S.C[p.from].color}"></span><span class="pt"><b>${U.esc(G.name(p.from))}</b> ${text[p.kind]}</span>
        <button class="yes" data-act="propYes" data-arg="${p.id}" title="Accept">${Icons.svg('plus', 16)}</button><button class="no" data-act="propNo" data-arg="${p.id}" title="Decline">${Icons.svg('close', 16)}</button>
        <i class="pbar"></i></div>`).join('');
    }
    for (const p of vis) {
      const el = box.querySelector(`[data-id="${p.id}"] .pbar`);
      if (el) el.style.width = Math.max(0, 100 - (S.time - p.shown) / CONFIG.diplomacy.proposalSeconds * 100) + '%';
    }
  },

  // ---------------------------------------------------------------- mouse on the map
  relText(o) {
    const S = this.S, P = S.player;
    if (o === P) return '<span class="tag you">You</span>';
    const r = G.rel(P, o), out = [];
    out.push(r.war ? '<span class="tag war">At war</span>' : r.ally ? '<span class="tag ally">Ally</span>' : '<span class="tag neutral">Neutral</span>');
    if (r.route) out.push('<span class="tag trade">Trading</span>');
    return out.join('');
  },
  hover(cell, x, y) {
    const el = U.byId('tip');
    this.tipCell = cell; this.tipX = x; this.tipY = y;
    if (cell == null || cell < 0 || this.menuFor) { el.classList.add('hidden'); return; }
    const S = this.S, o = S.owner[cell], P = S.player;
    let html;
    if (o === 0) html = `<b>Empty land</b><small>Click to claim it</small>`;
    else {
      const c = S.C[o];
      const hint = o === P ? 'Your land' : G.rel(P, o).ally ? 'Right-click for options' : 'Click to attack · right-click for options';
      html = `<div class="tip-h"><span class="swatch" style="background:${c.color}"></span><b>${U.esc(c.name)}</b>${this.relText(o)}</div>
        <div class="tip-s">${Icons.svg(G.E.unitArt, 15)}${U.num(c.troops)}<span class="sep"></span>${Icons.svg('coin', 15)}${U.num(c.gold)}</div><small>${hint}</small>`;
    }
    el.innerHTML = html;
    el.classList.remove('hidden');
    const W = window.innerWidth, H = window.innerHeight, w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.min(x + 18, W - w - 8) + 'px';
    el.style.top = Math.min(y + 18, H - h - 8) + 'px';
  },
  click(cell) {
    this.closeMenu(); this.closePop();
    if (cell < 0) return;
    const S = this.S, o = S.owner[cell];
    if (o === S.player) return;
    if (o > 0 && G.rel(S.player, o).ally) { this.toast(`${G.name(o)} is your ally. Right-click to cancel the alliance first.`, 'warn'); return; }
    this.attack(cell);
  },
  rightClick(cell, x, y) {
    this.closePop();
    if (cell < 0) { this.closeMenu(); return; }
    const o = this.S.owner[cell];
    if (o > 0 && o !== this.S.player) this.openMenu(o, x, y); else this.closeMenu();
  },
  attack(cell) {
    const S = this.S, P = S.player;
    const troops = G.sendTroops(P, S.share);
    const r = G.attack(P, cell, troops);
    if (!r.ok) { this.toast(r.why, 'warn'); return; }
    if (r.mode === 'boat') this.toast(`${G.E.ships.boat} sails with ${U.num(troops)} ${G.E.troops.toLowerCase()}.`, 'info');
  },

  // ---------------------------------------------------------------- right-click menu
  menuButtons(o) {
    const r = G.rel(this.S.player, o), out = [];
    const b = (act, icon, label) => out.push(`<button class="mbtn" data-act="${act}" data-arg="${o}">${Icons.svg(icon, 18)}<span>${label}</span></button>`);
    if (r.war) b('m-peace', 'dove', 'Ask for peace');
    else r.ally ? b('m-unally', 'close', 'Cancel alliance') : b('m-ally', 'handshake', 'Ally');
    if (!r.war) r.route ? b('m-untrade', 'trade', 'Cancel trade') : b('m-trade', 'trade', 'Trade');
    return out;
  },
  openMenu(o, x, y) {
    this.menuFor = o;
    const c = this.S.C[o], el = U.byId('ctx');
    el.innerHTML = `<div class="ctx-h"><span class="swatch" style="background:${c.color}"></span><b>${U.esc(c.name)}</b>${this.relText(o)}</div>
      ${this.menuButtons(o).join('')}`;
    el.classList.remove('hidden');
    U.byId('tip').classList.add('hidden');
    const W = window.innerWidth, H = window.innerHeight, w = el.offsetWidth, h = el.offsetHeight;
    el.style.left = Math.min(x + 6, W - w - 8) + 'px';
    el.style.top = Math.min(y + 6, H - h - 8) + 'px';
  },
  closeMenu() { this.menuFor = 0; U.byId('ctx').classList.add('hidden'); },
  canAsk(o, kind) {
    const k = o + ':' + kind, t = this.askCd[k] || 0;
    if (this.S.time < t) { this.toast(`${G.name(o)} needs time to think. Try again in ${Math.ceil(t - this.S.time)}s.`, 'warn'); return false; }
    this.askCd[k] = this.S.time + 15;
    return true;
  },

  bindActions() {
    const done = () => { this.closeMenu(); this.popDirty = true; this.update(); };
    const P = () => this.S.player;
    this.on('pop', (id) => this.openPop(this.pop === id ? null : id));
    this.on('pause', () => { this.S.paused = !this.S.paused; this.popDirty = true; this.update(); });
    this.on('speed', (s) => { this.S.speed = +s; this.S.paused = false; this.update(); });
    this.on('auto', () => { const p = this.P; p.autoAttack = !p.autoAttack; this.toast(p.autoAttack ? 'Auto attack on: your army expands on its own.' : 'Auto attack off.', 'info'); this.update(); });
    this.on('warship', () => {
      const r = G.buildWarship(P());
      this.toast(r.ok ? `${G.E.ships.war} launched.` : r.why, r.ok ? 'good' : 'warn'); this.update();
    });
    this.on('buyTech', (t) => {
      const r = G.buyTech(P(), +t);
      this.toast(r.ok ? `${G.E.tech[+t]}: ${CONFIG.tech[+t].text}` : r.why, r.ok ? 'good' : 'warn');
      this.popDirty = true; this.update();
    });
    this.on('propYes', (id) => { G.answer(+id, true); this.update(); });
    this.on('propNo', (id) => { G.answer(+id, false); this.update(); });
    this.on('m-ally', (o) => {
      o = +o; if (!this.canAsk(o, 'ally')) return done();
      if (AI.decide(o, P(), 'ally')) G.ally(P(), o); else this.toast(`${G.name(o)} declines the alliance.`, 'warn');
      done();
    });
    this.on('m-trade', (o) => {
      o = +o; if (!this.canAsk(o, 'trade')) return done();
      if (G.routesOf(P()) >= CONFIG.trade.maxRoutes) this.toast(`You already have ${CONFIG.trade.maxRoutes} trade routes.`, 'warn');
      else if (AI.decide(o, P(), 'trade')) G.startTrade(P(), o); else this.toast(`${G.name(o)} declines to trade.`, 'warn');
      done();
    });
    this.on('m-unally', (o) => { G.cancelAlliance(P(), +o); done(); });
    this.on('m-untrade', (o) => { G.cancelTrade(P(), +o); done(); });
    this.on('m-peace', (o) => {
      o = +o; const r = G.rel(P(), o);
      if (this.S.time < r.peaceAsk) { this.toast(`${G.name(o)} won't talk yet. Try in ${Math.ceil(r.peaceAsk - this.S.time)}s.`, 'warn'); return done(); }
      r.peaceAsk = this.S.time + CONFIG.diplomacy.peaceAskCooldown;
      if (AI.decide(o, P(), 'peace')) G.makePeace(P(), o); else this.toast(`${G.name(o)} refuses peace.`, 'bad');
      done();
    });
    this.on('sound', () => { Sound.set(!Sound.on); this.popDirty = true; this.update(); });
    this.on('restart', () => Main.restart());
    this.on('quit', () => Main.mainMenu());
    this.on('overWatch', () => { this.closeModal(); this.S.gameOver.watch = true; this.S.paused = false; });
    this.on('overNew', () => { this.closeModal(); Main.newGameScreen(); });
  },

  // ---------------------------------------------------------------- Tech + Menu dropdowns
  openPop(id) {
    this.pop = id;
    this.closeMenu();
    document.querySelectorAll('.tb-tools button').forEach((b) => b.classList.toggle('on', b.dataset.arg === id));
    const el = U.byId('pop');
    if (!id) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    this.renderPop();
  },
  closePop() { if (this.pop) this.openPop(null); },
  renderPop() {
    this.popDirty = false;
    const el = U.byId('pop'), S = this.S, P = this.P;
    if (this.pop === 'tech') {
      el.innerHTML = CONFIG.tech.map((t, i) => {
        const own = P.techs[i], cost = G.techCost(P, i);
        return `<div class="tech ${own ? 'owned' : ''} ${i >= 6 ? 'top' : ''}"><div class="tt"><b>${U.esc(G.E.tech[i])}</b><small>${t.text}</small></div>
          ${own ? `<span class="done">${Icons.svg('star', 15)}</span>` : `<button class="buy ${P.gold < cost ? 'poor' : ''}" data-act="buyTech" data-arg="${i}">${Icons.svg('coin', 14)}${U.num(cost)}</button>`}</div>`;
      }).join('');
    } else if (this.pop === 'menu') {
      el.innerHTML = `<p class="goal">Goal: hold ${Math.round(CONFIG.victory.landShare * 100)}% of the land (you have ${(P.tiles / G.landTotal * 100).toFixed(1)}%) or outlast the big ${S.majors.length}.</p>
        <button class="set-row" data-act="pause">${Icons.svg(S.paused ? 'play' : 'pause', 18)}${S.paused ? 'Resume' : 'Pause'}</button>
        <button class="set-row" data-act="sound">${Icons.svg(Sound.on ? 'sound' : 'mute', 18)}Sound: ${Sound.on ? 'on' : 'off'}</button>
        <button class="set-row" data-act="restart">${Icons.svg('restart', 18)}Restart</button>
        <button class="set-row" data-act="quit">${Icons.svg('home', 18)}Main menu</button>
        <p class="howto"><b>Click</b> land to take it. <b>Right-click</b> a country to ally, trade or make peace. <b>Drag</b> to pan, <b>scroll</b> to zoom. Space pauses.</p>`;
    }
  },

  // ---------------------------------------------------------------- game over
  showGameOver() {
    const S = this.S, o = S.gameOver; this.overShown = true; S.paused = true;
    const P = this.P;
    Sound.play(o.won ? 'capture' : 'war');
    this.modal(`<div class="over ${o.won ? 'won' : 'lost'}"><div class="crest">${Icons.svg(o.won ? 'crown' : 'flag', 40)}</div>
      <h2>${o.won ? 'Victory' : 'Defeat'}</h2><p>${U.esc(o.text)}</p>
      <div class="over-s"><div><b>${U.time(S.time)}</b><small>played</small></div><div><b>${(P.tiles / G.landTotal * 100).toFixed(1)}%</b><small>of the land</small></div><div><b>${S.conquered}</b><small>countries taken</small></div></div>
      <div class="over-b"><button class="big-btn primary" data-act="overNew">New Game</button><button class="big-btn" data-act="overWatch">Keep watching</button></div></div>`);
  },
  modal(html) { const m = U.byId('modal'); m.innerHTML = `<div class="modal-card">${html}</div>`; m.classList.remove('hidden'); },
  closeModal() { const m = U.byId('modal'); m.classList.add('hidden'); m.innerHTML = ''; },
};

// In-game UI: top bar, war bar, 3-button sidebar + panel, info card, double-tap menu, proposals, toasts, troop slider.
const UI = {
  actions: {}, panel: null, cardFor: 0, menuFor: 0, menuCell: -1, overShown: false, askCd: {},
  on(name, fn) { this.actions[name] = fn; },
  act(name, arg) { const f = this.actions[name]; if (f) f(arg); },
  get S() { return G.S; },
  get P() { return G.S.C[G.S.player]; },

  init() {
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-act]');
      if (!el || el.disabled) return;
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
      if (e.key === 'Escape') { this.closeMenu(); this.hideCard(); this.openPanel(null); }
    });
    this.bindActions();
  },

  // ---------------------------------------------------------------- HUD
  startGame() {
    const S = this.S, P = this.P, E = G.E;
    this.overShown = false; this.panel = null; this.askCd = {};
    U.byId('hud').classList.remove('hidden');
    U.byId('topbar').innerHTML = `
      <div class="tb-name"><span class="swatch" style="background:${P.color}"></span><b>${U.esc(P.name)}</b></div>
      <div class="tb-stat" id="tb-troops-box" title="${E.troops}">${Icons.svg(E.unitArt, 22)}<div><b id="tb-troops">0</b><div class="fill"><i id="tb-fill"></i></div></div></div>
      <div class="tb-stat" id="tb-gold-box" title="Gold">${Icons.svg('coin', 22)}<div><b id="tb-gold">0</b></div></div>
      <div class="tb-speed" id="tb-speed"></div>`;
    U.byId('side').innerHTML = [['dip', 'users', 'Diplomacy'], ['tech', 'flask', 'Tech'], ['settings', 'gear', 'Settings']]
      .map(([id, ic, lab]) => `<button class="side-btn" data-act="side" data-arg="${id}" id="side-${id}" title="${lab}">${Icons.svg(ic, 26)}<span>${lab}</span></button>`).join('');
    U.byId('bottom').innerHTML = `
      <div class="slider"><div class="sl-top"><span>${Icons.svg(E.unitArt, 16)} Send <b id="sl-pct"></b></span><small id="sl-n"></small></div>
        <input type="range" id="share" min="10" max="100" step="5" value="${Math.round(S.share * 100)}"></div>
      <button class="big-btn toggle" data-act="auto" id="btn-auto">${Icons.svg('bolt', 20)}<span>Auto attack<small id="auto-state">Off</small></span></button>
      <button class="big-btn" data-act="warship" id="btn-ship">${Icons.svg('ship', 20)}<span>${U.esc(E.ships.war)}<small id="ship-cost"></small></span></button>`;
    this.hideCard(); this.closeMenu(); this.openPanel(null);
    U.byId('props').innerHTML = ''; U.byId('toasts').innerHTML = '';
    this.setShare(S.share * 100);
    this.update();
  },
  setShare(v) {
    this.S.share = U.clamp(v, 10, 100) / 100;
    const el = U.byId('sl-pct'); if (el) el.textContent = Math.round(this.S.share * 100) + '%';
    this.updateShare();
  },
  updateShare() { const n = U.byId('sl-n'); if (n) n.textContent = '= ' + U.num(this.P.troops * this.S.share); },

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
    if (this.cardFor) this.renderCard();
    if (this.panel && (S.ticks % 5 === 0 || this.panelDirty)) this.renderPanel();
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

  // ---------------------------------------------------------------- toasts + proposals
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
    const text = { ally: 'offers an alliance', trade: 'offers a trade route', peace: 'asks for peace' };
    const icon = { ally: 'handshake', trade: 'trade', peace: 'dove' };
    if (box.dataset.key !== key) {
      box.dataset.key = key;
      box.innerHTML = vis.map((p) => `<div class="prop" data-id="${p.id}">
        <div class="prop-h">${Icons.svg(icon[p.kind], 18)}<span><b>${U.esc(G.name(p.from))}</b> ${text[p.kind]}</span></div>
        <div class="prop-b"><button class="yes" data-act="propYes" data-arg="${p.id}">Accept</button><button class="no" data-act="propNo" data-arg="${p.id}">Decline</button></div>
        <div class="prop-t"><i></i></div></div>`).join('');
    }
    for (const p of vis) {
      const el = box.querySelector(`[data-id="${p.id}"] .prop-t i`);
      if (el) el.style.width = (100 - (S.time - p.shown) / CONFIG.diplomacy.proposalSeconds * 100) + '%';
    }
  },

  // ---------------------------------------------------------------- tap handling
  tap(cell, x, y) {
    if (cell < 0) { this.hideCard(); this.closeMenu(); return; }
    const S = this.S, P = S.player, o = S.owner[cell];
    if (this.menuFor) this.closeMenu();
    if (o === 0) {
      this.hideCard();
      this.attack(cell);
      return;
    }
    this.showCard(o, x, y);
    if (o !== P && G.rel(P, o).war) this.attack(cell);
  },
  doubleTap(cell, x, y) {
    if (cell < 0) return;
    const o = this.S.owner[cell];
    if (o > 0 && o !== this.S.player) { this.hideCard(); this.openMenu(o, x, y, cell); }
  },
  attack(cell) {
    const S = this.S, P = S.player;
    const troops = G.sendTroops(P, S.share);
    const r = G.attack(P, cell, troops);
    if (!r.ok) { this.toast(r.why, 'warn'); return; }
    if (r.mode === 'boat') this.toast(`${G.E.ships.boat} sails with ${U.num(troops)} troops.`, 'info');
  },

  // ---------------------------------------------------------------- info card
  relTags(o) {
    const S = this.S, P = S.player;
    if (o === P) return '<span class="tag you">You</span>';
    const r = G.rel(P, o), out = [];
    out.push(r.war ? '<span class="tag war">At war</span>' : r.ally ? '<span class="tag ally">Ally</span>' : '<span class="tag neutral">Neutral</span>');
    if (r.route) out.push('<span class="tag trade">Trading</span>');
    if (!r.war && S.time < r.truce) out.push(`<span class="tag truce">Truce ${U.time(r.truce - S.time)}</span>`);
    return out.join('');
  },
  showCard(o, x, y) { this.cardFor = o; this.cardPos = [x, y]; this.renderCard(); },
  renderCard() {
    const o = this.cardFor, c = this.S.C[o], el = U.byId('card');
    if (!c || !c.alive) { this.hideCard(); return; }
    el.innerHTML = `<div class="card-h"><span class="swatch" style="background:${c.color}"></span><div><b>${U.esc(c.name)}</b><small>${CONFIG.governments[c.gov].name}</small></div></div>
      <div class="tags">${this.relTags(o)}</div>
      <div class="card-s"><div>${Icons.svg(G.E.unitArt, 16)}<b>${U.num(c.troops)}</b></div><div>${Icons.svg('coin', 16)}<b>${U.num(c.gold)}</b></div></div>
      ${o !== this.S.player ? '<small class="hint">Double tap for actions</small>' : ''}`;
    el.classList.remove('hidden');
    this.place(el, this.cardPos[0], this.cardPos[1]);
  },
  hideCard() { this.cardFor = 0; U.byId('card').classList.add('hidden'); },
  place(el, x, y) {
    if (window.innerWidth <= 760) { el.style.left = '6px'; el.style.right = '6px'; el.style.top = 'auto'; return; }
    el.style.right = 'auto';
    const w = el.offsetWidth, h = el.offsetHeight, W = window.innerWidth, H = window.innerHeight;
    let left = x + 16, top = y + 12;
    if (left + w > W - 8) left = x - w - 16;
    if (top + h > H - 96) top = H - 96 - h;
    el.style.left = U.clamp(left, 8, W - w - 8) + 'px';
    el.style.top = U.clamp(top, 70, H - h - 8) + 'px';
  },

  // ---------------------------------------------------------------- double-tap menu
  menuButtons(o) {
    const S = this.S, P = S.player, r = G.rel(P, o), out = [];
    const b = (act, icon, label, cls) => out.push(`<button class="mbtn ${cls || ''}" data-act="${act}" data-arg="${o}">${Icons.svg(icon, 20)}<span>${label}</span></button>`);
    if (r.war) { b('m-attack', 'sword', 'Attack', 'danger'); b('m-peace', 'dove', 'Ask for Peace'); return out; }
    if (r.ally) {
      b('m-unally', 'close', 'Cancel Alliance');
      r.route ? b('m-untrade', 'trade', 'Cancel Trade') : b('m-trade', 'trade', 'Trade');
      b('m-send', G.E.unitArt, 'Send Troops');
      return out;
    }
    b('m-ally', 'handshake', 'Ally');
    if (r.route) { b('m-untrade', 'trade', 'Cancel Trade'); b('m-embargo', 'shield', 'Embargo'); }
    else if (S.time >= r.embargo) b('m-trade', 'trade', 'Trade');
    if (S.time >= r.truce) b('m-war', 'swords', 'Declare War', 'danger');
    b('m-gift', 'gift', 'Gift Gold');
    return out;
  },
  openMenu(o, x, y, cell) {
    this.menuFor = o; this.menuCell = cell;
    const c = this.S.C[o], el = U.byId('ctx');
    el.innerHTML = `<div class="ctx-h"><span class="swatch" style="background:${c.color}"></span><b>${U.esc(c.name)}</b>${this.relTags(o)}</div>
      <div class="ctx-b">${this.menuButtons(o).join('')}</div>`;
    el.classList.remove('hidden');
    this.place(el, x, y);
  },
  closeMenu() { this.menuFor = 0; U.byId('ctx').classList.add('hidden'); },
  canAsk(o, kind) {
    const k = o + ':' + kind, t = this.askCd[k] || 0;
    if (this.S.time < t) { this.toast(`${G.name(o)} needs time to think. Try again in ${Math.ceil(t - this.S.time)}s.`, 'warn'); return false; }
    this.askCd[k] = this.S.time + 15;
    return true;
  },

  bindActions() {
    const done = () => { this.closeMenu(); this.panelDirty = true; this.update(); };
    this.on('side', (id) => this.openPanel(this.panel === id ? null : id));
    this.on('pause', () => { this.S.paused = !this.S.paused; this.update(); });
    this.on('speed', (s) => { this.S.speed = +s; this.S.paused = false; this.update(); });
    this.on('auto', () => { const P = this.P; P.autoAttack = !P.autoAttack; this.toast(P.autoAttack ? 'Auto attack on: your army expands on its own.' : 'Auto attack off.', 'info'); this.update(); });
    this.on('warship', () => {
      const r = G.buildWarship(this.S.player);
      this.toast(r.ok ? `${G.E.ships.war} launched.` : r.why, r.ok ? 'good' : 'warn'); this.update();
    });
    this.on('buyTech', (t) => {
      const r = G.buyTech(this.S.player, +t);
      this.toast(r.ok ? `${G.E.tech[+t]}: ${CONFIG.tech[+t].text}` : r.why, r.ok ? 'good' : 'warn');
      this.panelDirty = true; this.update();
    });
    this.on('propYes', (id) => { G.answer(+id, true); this.update(); });
    this.on('propNo', (id) => { G.answer(+id, false); this.update(); });
    this.on('dip', (o) => {
      o = +o; const c = this.S.C[o];
      MapView.centerOnCell(c.label.c);
      if (o === this.S.player) { this.showCard(o, window.innerWidth / 2, window.innerHeight / 2); return; }
      this.openMenu(o, window.innerWidth / 2, window.innerHeight / 2, c.capital);
    });
    // menu actions
    const P = () => this.S.player;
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
    this.on('m-war', (o) => { o = +o; if (G.declareWar(P(), o)) this.toast('Tap their land to attack.', 'info'); done(); });
    this.on('m-gift', (o) => {
      o = +o; const me = this.P, them = this.S.C[o], amt = Math.floor(me.gold * CONFIG.diplomacy.giftShare);
      if (amt < 1) { this.toast('No gold to give.', 'warn'); return done(); }
      me.gold -= amt; them.gold += amt; them.opinion = Math.min(1, them.opinion + Math.min(0.5, amt / (them.goldRate * 60 + 1)));
      this.toast(`Sent ${U.num(amt)} gold to ${them.name}. They like you more.`, 'good'); done();
    });
    this.on('m-unally', (o) => { G.cancelAlliance(P(), +o); done(); });
    this.on('m-send', (o) => {
      o = +o; const amt = Math.floor(this.P.troops * this.S.share);
      this.P.troops -= amt; this.S.C[o].troops += amt;
      this.toast(`Sent ${U.num(amt)} troops to ${G.name(o)}.`, 'good'); done();
    });
    this.on('m-untrade', (o) => { G.cancelTrade(P(), +o); done(); });
    this.on('m-embargo', (o) => { G.embargo(P(), +o); done(); });
    this.on('m-attack', (o) => {
      o = +o; let cell = this.menuCell;
      if (cell < 0 || this.S.owner[cell] !== o) cell = this.S.C[o].capital;
      this.closeMenu(); this.attack(cell); this.update();
    });
    this.on('m-peace', (o) => {
      o = +o; const r = G.rel(P(), o);
      if (this.S.time < r.peaceAsk) { this.toast(`${G.name(o)} won't talk yet. Try in ${Math.ceil(r.peaceAsk - this.S.time)}s.`, 'warn'); return done(); }
      r.peaceAsk = this.S.time + CONFIG.diplomacy.peaceAskCooldown;
      if (AI.decide(o, P(), 'peace')) G.makePeace(P(), o); else this.toast(`${G.name(o)} refuses peace.`, 'bad');
      done();
    });
    // settings
    this.on('sound', () => { Sound.set(!Sound.on); this.panelDirty = true; this.update(); });
    this.on('restart', () => Main.restart());
    this.on('quit', () => Main.mainMenu());
    this.on('overWatch', () => { this.closeModal(); this.S.gameOver.watch = true; this.S.paused = false; });
    this.on('overNew', () => { this.closeModal(); Main.newGameScreen(); });
  },

  // ---------------------------------------------------------------- side panel
  openPanel(id) {
    this.panel = id;
    document.querySelectorAll('.side-btn').forEach((b) => b.classList.toggle('on', b.dataset.arg === id));
    const el = U.byId('panel');
    if (!id) { el.classList.add('hidden'); return; }
    el.classList.remove('hidden');
    this.closeMenu();
    this.renderPanel();
  },
  renderPanel() {
    this.panelDirty = false;
    const el = U.byId('panel'), id = this.panel;
    const scroll = el.querySelector('.pbody') ? el.querySelector('.pbody').scrollTop : 0;
    const head = (t) => `<div class="phead"><h3>${t}</h3><button class="x" data-act="side" data-arg="${id}">${Icons.svg('close', 18)}</button></div>`;
    if (id === 'dip') el.innerHTML = head('Diplomacy') + `<div class="pbody">${this.dipList()}</div>`;
    else if (id === 'tech') el.innerHTML = head('Tech') + `<div class="pbody">${this.techList()}</div>`;
    else if (id === 'settings') el.innerHTML = head('Settings') + `<div class="pbody">${this.settings()}</div>`;
    const b = el.querySelector('.pbody'); if (b) b.scrollTop = scroll;
  },
  dipList() {
    const S = this.S, P = S.player;
    const list = S.C.filter((c) => c && c.alive).sort((a, b) => (a.i === P ? -1 : b.i === P ? 1 : b.tiles - a.tiles));
    return `<p class="goal">Win: hold ${Math.round(CONFIG.victory.landShare * 100)}% of the land (you: ${(this.P.tiles / G.landTotal * 100).toFixed(1)}%) or outlast the big ${S.majors.length}.</p>` +
      list.map((c) => `<button class="dip-row" data-act="dip" data-arg="${c.i}"><span class="swatch" style="background:${c.color}"></span>
        <span class="dn">${U.esc(c.name)}${S.majors.includes(c.i) ? ' ' + Icons.svg('crown', 13, 'major') : ''}</span>
        <span class="tags">${this.relTags(c.i)}</span><span class="dt">${U.num(c.troops)}</span></button>`).join('');
  },
  techList() {
    const P = this.P;
    return `<p class="goal">Buy upgrades with gold. Each one is permanent. Prices rise as your income grows.</p>` + CONFIG.tech.map((t, i) => {
      const own = P.techs[i], cost = G.techCost(P, i), top = i >= 6;
      return `<div class="tech ${own ? 'owned' : ''} ${top ? 'top' : ''}"><div class="tt"><b>${U.esc(G.E.tech[i])}</b><small>${t.text}</small></div>
        ${own ? `<span class="done">${Icons.svg('star', 16)} Owned</span>` : `<button class="buy ${P.gold < cost ? 'poor' : ''}" data-act="buyTech" data-arg="${i}">${Icons.svg('coin', 15)}${U.num(cost)}</button>`}</div>`;
    }).join('');
  },
  settings() {
    const S = this.S;
    return `<button class="set-row" data-act="pause">${Icons.svg(S.paused ? 'play' : 'pause', 20)}${S.paused ? 'Resume' : 'Pause'}</button>
      <button class="set-row" data-act="sound">${Icons.svg(Sound.on ? 'sound' : 'mute', 20)}Sound: ${Sound.on ? 'On' : 'Off'}</button>
      <button class="set-row" data-act="restart">${Icons.svg('restart', 20)}Restart this game</button>
      <button class="set-row" data-act="quit">${Icons.svg('home', 20)}Main menu</button>
      <div class="howto"><h4>How to play</h4>
        <p><b>Tap empty land</b> next to you to grab it. <b>Tap enemy land</b> to attack.</p>
        <p><b>Double tap</b> any country for ally, trade, war and peace.</p>
        <p>The <b>slider</b> sets how many troops each attack uses. Across water, a boat goes automatically.</p>
        <p>Space pauses. Keys 1, 2, 3 change speed.</p>
        <p class="dim">${G.E.name}, ${S.D.name}, ${S.C.filter((c) => c && c.ai).length} AI countries.</p></div>`;
  },

  // ---------------------------------------------------------------- modal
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

// Boot, start screens (era -> country), era map loading and the real-time loop.
const Main = {
  loaded: {},
  loadEra(id, cb) {
    if (window.ERA_MAPS && window.ERA_MAPS[id]) return cb();
    const s = document.createElement('script');
    s.src = 'data/eras/' + id + '.js';
    s.onload = cb;
    s.onerror = () => alert('Could not load map data for ' + id);
    document.head.appendChild(s);
  },

  boot() {
    MapView.init(U.byId('map'));
    UI.init();
    MapView.onHover = (rid, e) => UI.tooltip(rid, e);
    MapView.onClick = (rid, e, zone) => {
      if (this.picking) { if (rid && G.S.regions[rid].owner) this.pickCountry(G.S.regions[rid].owner); return; }
      if (UI.mapClickOverride && UI.mapClickOverride(rid, zone)) return;
      if (rid) UI.select(rid);
    };
    MapView.onFleet = (f) => { if (UI.fleetClick) UI.fleetClick(f); };
    UI.on('openEra', (id) => this.openEra(id));
    UI.on('pickCountry', (id) => this.pickCountry(id));
    UI.on('startGame', () => this.startGame());
    UI.on('backToEras', () => this.titleScreen());
    UI.on('pickSearch', (q) => { this.search = q; this.renderPicker(); });
    UI.on('pickMode', (m) => { this.mode = m; this.renderPicker(); });
    this.titleScreen();
    let last = performance.now(), acc = 0, uiT = 0, panelT = 0;
    const frame = (now) => {
      const dt = Math.min(250, now - last); last = now;
      if (G.S && !G.S.paused && !this.picking && !G.S.gameOver) {
        acc += dt;
        const per = CONFIG.time.msPerDayAt1x / G.S.speed;
        let n = 0;
        while (acc >= per && n < CONFIG.time.maxDaysPerFrame) { G.tick(); acc -= per; n++; MapView.dirty = true; }
        if (n >= CONFIG.time.maxDaysPerFrame) acc = 0;
      }
      if (MapView.dirty) MapView.draw();
      uiT += dt; panelT += dt;
      if (G.S && !this.picking && uiT > 250) { uiT = 0; UI.renderTop(); UI.renderLog(); if (UI.afterTick) UI.afterTick(); }
      if (G.S && !this.picking && panelT > 700) { panelT = 0; UI.renderPanel(false); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  },

  // ---------------------------------------------------------------- title: choose an era
  titleScreen() {
    this.picking = false;
    U.byId('app').classList.add('hidden');
    const start = U.byId('start');
    start.classList.remove('hidden');
    const saves = window.Save ? Save.list() : [];
    start.innerHTML = `<div class="title-wrap">
      <header class="title"><div class="crest big">${Icons.svg('crown', 34)}</div><h1>DOMINION</h1><p>Rule a nation through the ages. Trade, ally, conquer.</p></header>
      ${saves.length ? `<div class="continue">${saves.slice(0, 3).map((s) => `<button class="btn" data-act="loadSave" data-arg="${s.slot}">${Icons.svg('save', 16)}Continue: ${U.esc(s.name)} <small>${U.esc(s.when)}</small></button>`).join('')}</div>` : ''}
      <h2 class="pick-h">Choose an era</h2>
      <div class="eras">${ERA_ORDER.map((id) => { const e = ERAS[id]; return `
        <button class="era-card theme-${e.theme}" data-act="openEra" data-arg="${id}">
          <span class="era-year">${e.year}</span><b>${U.esc(e.name)}</b><p>${U.esc(e.blurb)}</p>
          <span class="era-go">Play ${Icons.svg('chevron', 14)}</span></button>`; }).join('')}</div>
      <footer class="credits">Maps: Natural Earth (public domain) · historical borders: historical-basemaps (GPL-3.0). All statistics are rounded estimates.</footer>
    </div>`;
  },

  // ---------------------------------------------------------------- choose a country
  openEra(id) {
    U.byId('start').innerHTML = `<div class="loading">${Icons.svg('globe', 40)}<p>Unrolling the map of ${U.esc(ERAS[id].name)}…</p></div>`;
    this.loadEra(id, () => {
      this.era = id; this.mode = 'conquest'; this.search = '';
      G.newGame(id, ERAS[id].defaultPlayer, { seed: 12345 });
      MapView.build();
      document.body.dataset.theme = G.E.theme;
      this.picking = true;
      this.choice = ERAS[id].defaultPlayer;
      U.byId('start').classList.add('hidden');
      U.byId('app').classList.remove('hidden');
      U.byId('app').classList.add('picking');
      MapView.resize(); MapView.selected = this.choice; MapView.dirty = true;
      this.renderPicker();
      UI.focusCountry(this.choice);
    });
  },
  pickCountry(id) {
    this.choice = id; MapView.selected = (G.owned[id] || [id])[0]; MapView.dirty = true;
    this.renderPicker();
  },
  renderPicker() {
    const E = G.E, all = G.alive().slice().sort((a, b) => b.gdp - a.gdp);
    const rank = {}; all.forEach((c, i) => { rank[c.id] = i; });
    const diff = (c) => { const r = rank[c.id]; return r < 5 ? ['Easy', 'd1'] : r < 15 ? ['Normal', 'd2'] : r < 40 ? ['Hard', 'd3'] : ['Very hard', 'd4']; };
    const card = (c) => { const [dl, dc] = diff(c); return `<button class="pick ${this.choice === c.id ? 'on' : ''}" data-act="pickCountry" data-arg="${c.id}">
      <i class="swatch" style="background:${c.color}"></i><div><b>${U.esc(c.name)}</b><small>${U.esc(G.govName(c.gov))} · GDP ${U.money(c.gdp)} · ${U.troops(c.troops)} ${E.troops}</small></div><em class="${dc}">${dl}</em></button>`; };
    const feat = (E.featured || []).map((id) => G.c(id)).filter(Boolean);
    const q = (this.search || '').toLowerCase();
    const rest = all.filter((c) => !feat.includes(c) && (!q || c.name.toLowerCase().includes(q))).slice(0, q ? 60 : 40);
    const c = G.c(this.choice);
    const ships = c ? U.sum(Object.values(G.shipsOf(c.id))) : 0;
    U.byId('panel').innerHTML = `<div class="panel-head">${Icons.svg('flag', 20)}<h2>${U.esc(E.name)} · ${E.year}</h2></div>
      <div class="panel-body picker">
        <p class="sub">${U.esc(E.blurb)}</p>
        ${c ? UI.section('Your choice', `<div class="country-head"><i class="swatch" style="background:${c.color}"></i><div><b>${U.esc(c.name)}</b><small>${U.esc(G.govName(c.gov))}</small></div></div>` +
          UI.kv([['Population', U.pop(c.pop)], ['GDP', U.money(c.gdp) + '/yr'], [E.troops[0].toUpperCase() + E.troops.slice(1), U.troops(c.troops)], ['Fleet', c.coastal ? Math.round(ships) + ' ships' : 'Landlocked'], ['Difficulty', diff(c)[0]]]) +
          `<div class="seg mode"><button class="${this.mode === 'conquest' ? 'on' : ''}" data-act="pickMode" data-arg="conquest">Victory goals</button><button class="${this.mode === 'sandbox' ? 'on' : ''}" data-act="pickMode" data-arg="sandbox">Sandbox</button></div>` +
          UI.btn('Begin as ' + U.esc(c.name), 'startGame', null, { cls: 'primary wide', icon: 'crown' }), 'crown') : ''}
        <h4 class="list-h">Great powers</h4><div class="picks">${feat.map(card).join('')}</div>
        <h4 class="list-h">All nations <input class="search" placeholder="Search…" value="${U.esc(this.search || '')}" data-change="pickSearch"></h4>
        <div class="picks">${rest.map(card).join('')}</div>
        ${UI.btn('Back to eras', 'backToEras', null, { cls: 'ghost wide', icon: 'chevron' })}
      </div>`;
    U.byId('topbar').innerHTML = `<div class="brand"><span class="crest">${Icons.svg('crown', 20)}</span><div><b>DOMINION</b><small>Choose your nation. Click the map or the list.</small></div></div>`;
    U.byId('dock').innerHTML = ''; U.byId('logpanel').innerHTML = '';
    UI.renderMapCtl();
  },
  startGame() {
    const id = this.choice;
    this.picking = false;
    U.byId('app').classList.remove('picking');
    G.newGame(this.era, id, { mode: this.mode });
    MapView.selected = null; MapView.dirty = true; UI.selected = null; UI.active = 'realm';
    UI.buildShell();
    UI.select(id);
    UI.focusCountry(id);
    if (UI.onStart) UI.onStart();
  },
};
window.addEventListener('DOMContentLoaded', () => Main.boot());

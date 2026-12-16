// Boot, main menu, New Game screen (era, country, AIs, difficulty, government) and the real-time loop.
const Main = {
  mode: 'menu',
  ng: { era: 'ww2', k: -1, gov: null, aiCount: CONFIG.defaultAiCount, difficulty: 'easy', search: '' },

  loadEra(id, cb) {
    if (window.ERA_MAPS && window.ERA_MAPS[id]) return cb();
    const s = document.createElement('script');
    s.src = 'data/eras/' + id + '.js';
    s.onload = cb;
    s.onerror = () => console.error('Could not load the ' + id + ' map.');
    document.head.appendChild(s);
  },

  boot() {
    MapView.init(U.byId('map'));
    UI.init();
    // tap acts; double tap, long press and right click all open the same round menu
    MapView.onGesture = (kind, hit, x, y) => {
      if (this.mode === 'game') { if (kind === 'tap') UI.tapHit(hit, x, y); else UI.menuHit(hit, x, y); return; }
      if (this.mode === 'setup' && kind === 'tap' && hit.kind !== 'water' && hit.cell >= 0) { const k = G.g.cc[hit.cell]; if (k >= 0 && G.cat[k].cells) this.pick(k, false); }
    };
    MapView.onPan = () => { if (this.mode === 'game') UI.closeAll(); };
    UI.on('newGame', () => this.newGameScreen());
    UI.on('menu', () => this.mainMenu());
    UI.on('era', (id) => { this.ng.era = id; this.ng.k = -1; this.ng.search = ''; this.setEra(id); });
    UI.on('pick', (k) => this.pick(+k, true));
    UI.on('gov', (g) => { this.ng.gov = g; this.renderSetup(); });
    UI.on('ais', (n) => { this.ng.aiCount = +n; this.preview(); this.renderSetup(); });
    UI.on('diff', (d) => { this.ng.difficulty = d; this.renderSetup(); });
    UI.on('start', () => this.start());
    document.addEventListener('input', (e) => { if (e.target.id === 'search') { this.ng.search = e.target.value; this.renderList(); } });
    this.mainMenu();
    let last = performance.now(), acc = 0, uiT = 0;
    const frame = (now) => {
      const dt = Math.min(250, now - last); last = now;
      const S = G.S;
      if (S && this.mode === 'game' && !S.paused) {
        acc += dt * S.speed;
        let n = 0;
        while (acc >= CONFIG.tickMs && n < CONFIG.maxTicksPerFrame) { G.tick(); acc -= CONFIG.tickMs; n++; }
        if (n >= CONFIG.maxTicksPerFrame) acc = 0;
        if (n) MapView.dirty = true;
      }
      if (MapView.dirty || MapView.goal || MapView.fling) MapView.draw();
      uiT += dt;
      // autosave every 60 seconds of real play time
      if (S && this.mode === 'game' && !S.paused && !S.gameOver) {
        this.autoT = (this.autoT || 0) + dt;
        if (this.autoT >= CONFIG.autosaveMs && !this.saving) { this.autoT = 0; this.saving = true; Save.save(Save.AUTO).catch(() => {}).finally(() => { this.saving = false; UI.savedFlash(); }); }
      }
      if (uiT > 250 && this.mode === 'game') { uiT = 0; UI.update(); }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  },

  // ---------------------------------------------------------------- screens
  show(html, cls) {
    const el = U.byId('screen');
    el.className = cls; el.innerHTML = html; el.classList.remove('hidden');
  },
  mainMenu() {
    this.mode = 'menu';
    UI.closeModal();
    U.byId('hud').classList.add('hidden');
    this.show(`<div class="menu-card">
        <div class="crest big">${Icons.svg('crown', 40)}</div>
        <h1>DOMINION</h1>
        <p>Grab land. Make friends. Crush rivals.</p>
        <button class="big-btn primary huge" data-act="newGame">${Icons.svg('play', 22)}New Game</button>
        ${Save.list().length ? `<button class="big-btn huge load" data-act="saves">${Icons.svg('folder', 22)}Load</button>` : ''}
        <small>Six eras, from Rome to today.</small>
      </div>`, 'menu');
    if (!G.S || G.eraId !== this.ng.era) this.setEra(this.ng.era, true);
  },
  newGameScreen() {
    this.mode = 'setup';
    UI.closeModal();
    U.byId('hud').classList.add('hidden');
    this.show('<div class="setup" id="setup"></div>', 'setup-wrap');
    if (G.eraId !== this.ng.era || !G.S) this.setEra(this.ng.era);
    else { this.preview(); this.renderSetup(); MapView.home(); }
  },
  setEra(id, quiet) {
    this.loadEra(id, () => {
      G.prepareEra(id);
      document.body.dataset.theme = G.E.theme;
      MapView.build();
      const ng = this.ng;
      if (ng.k < 0 || !G.cat[ng.k] || !G.cat[ng.k].cells) ng.k = (G.cat.find((x) => x.id === G.E.defaultPlayer) || G.cat[0]).k;
      ng.gov = G.cat[ng.k].gov;
      this.preview();
      MapView.home();
      if (!quiet) this.renderSetup();
    });
  },
  preview() {
    const ng = this.ng;
    G.newGame({ player: ng.k, aiCount: ng.aiCount, difficulty: ng.difficulty, gov: ng.gov });
    G.S.paused = true;
    MapView.repaint();
  },
  pick(k, center) {
    const ng = this.ng;
    ng.k = k; ng.gov = G.cat[k].gov;
    this.preview();
    if (center) MapView.centerOnCell(G.cat[k].capital, this.zoomFor(G.cat[k].cells));
    this.renderSetup();
  },
  zoomFor(tiles) { return U.clamp(55 / Math.sqrt(Math.max(1, tiles)), 1.5, 12); },

  renderSetup() {
    const el = U.byId('setup'); if (!el || !G.cat) return;
    const ng = this.ng, E = G.E, x = G.cat[ng.k];
    const chip = (act, arg, label, on, sub) => `<button class="chip ${on ? 'on' : ''}" data-act="${act}" data-arg="${arg}">${label}${sub ? `<small>${sub}</small>` : ''}</button>`;
    const size = (t) => (t > 4000 ? 'Huge' : t > 1500 ? 'Large' : t > 400 ? 'Medium' : 'Small');
    el.innerHTML = `
      <div class="setup-h"><button class="x" data-act="menu" title="Back">${Icons.svg('chevron', 18, 'flip')}</button><h2>New Game</h2></div>
      <div class="setup-b">
        <h4>Era</h4>
        <div class="chips eras">${ERA_ORDER.map((id) => chip('era', id, ERAS[id].name, id === ng.era, ERAS[id].yearLabel)).join('')}</div>
        <p class="blurb">${U.esc(E.blurb)}</p>
        <h4>Your country <small>pick from the list or click the map</small></h4>
        <div class="picked"><span class="swatch" style="background:${x.color}"></span><b>${U.esc(x.name)}</b><small>${size(x.cells)}</small></div>
        <input id="search" type="search" placeholder="Search countries" value="${U.esc(ng.search)}" autocomplete="off">
        <div class="clist" id="clist"></div>
        <h4>Government <small>a small bonus</small></h4>
        <div class="chips">${E.govs.map((gv) => chip('gov', gv, CONFIG.governments[gv].name, gv === ng.gov, CONFIG.governments[gv].text)).join('')}</div>
        <h4>AI countries</h4>
        <div class="chips">${CONFIG.aiCountOptions.map((n) => chip('ais', n, n ? String(n) : 'All', n === ng.aiCount)).join('')}</div>
        <h4>Difficulty</h4>
        <div class="chips">${['easy', 'normal', 'hard'].map((d) => chip('diff', d, CONFIG.difficulty[d].name, d === ng.difficulty)).join('')}</div>
      </div>
      <div class="setup-f"><button class="big-btn primary huge" data-act="start">${Icons.svg('play', 22)}Start as ${U.esc(x.name)}</button></div>`;
    this.renderList();
  },
  renderList() {
    const el = U.byId('clist'); if (!el) return;
    const ng = this.ng, q = ng.search.trim().toLowerCase(), E = G.E;
    let list = G.cat.filter((x) => x.cells > 0);
    if (q) list = list.filter((x) => x.name.toLowerCase().includes(q));
    const feat = E.featured || [];
    list.sort((a, b) => {
      const fa = feat.indexOf(a.id), fb = feat.indexOf(b.id);
      if ((fa >= 0) !== (fb >= 0)) return fa >= 0 ? -1 : 1;
      if (fa >= 0) return fa - fb;
      return b.weight - a.weight;
    });
    el.innerHTML = list.slice(0, 80).map((x) => `<button class="crow ${x.k === ng.k ? 'on' : ''}" data-act="pick" data-arg="${x.k}"><span class="swatch" style="background:${x.color}"></span>${U.esc(x.name)}${feat.includes(x.id) ? Icons.svg('star', 13, 'feat') : ''}</button>`).join('') ||
      '<p class="dim">No match.</p>';
  },

  // Enter the game screen for the state already in G.S (used after loading a save).
  resume() {
    this.mode = 'game';
    UI.closeModal();
    U.byId('screen').classList.add('hidden');
    document.body.dataset.theme = G.E.theme;
    this.ng.era = G.eraId; this.ng.k = G.S.C[G.S.player].k;
    MapView.build(); MapView.repaint(); MapView.fx = [];
    UI.startGame();
    G.S.paused = false;
    const P = G.S.C[G.S.player];
    MapView.centerOnCell(P.capital, this.zoomFor(P.tiles));
  },
  start() {
    this.preview();
    MapView.fx = [];
    this.mode = 'game';
    U.byId('screen').classList.add('hidden');
    UI.startGame();
    G.S.paused = false;
    const P = G.S.C[G.S.player];
    MapView.centerOnCell(P.capital, this.zoomFor(P.tiles));
    Sound.play('ally');
  },
  restart() {
    G.newGame(G.S.startOpts);
    MapView.repaint();
    this.mode = 'game';
    UI.startGame();
    const P = G.S.C[G.S.player];
    MapView.centerOnCell(P.capital, this.zoomFor(P.tiles));
  },
};
window.addEventListener('DOMContentLoaded', () => Main.boot());

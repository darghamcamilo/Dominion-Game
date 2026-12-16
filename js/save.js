// Save/load (localStorage: three slots plus an autosave), the game menu, victory goals and game over.
(function () {
  const V = () => CONFIG.victory;
  const PREFIX = 'dominion.save.', META = 'dominion.meta.';
  const SLOTS = ['1', '2', '3'];

  window.Save = {
    list() {
      const out = [];
      for (const slot of ['auto', ...SLOTS]) {
        try { const m = JSON.parse(localStorage.getItem(META + slot) || 'null'); if (m) out.push(Object.assign({ slot }, m)); } catch (e) { /* ignore broken meta */ }
      }
      return out.sort((a, b) => b.real - a.real);
    },
    meta(slot) { try { return JSON.parse(localStorage.getItem(META + slot) || 'null'); } catch (e) { return null; } },
    save(slot, quiet) {
      if (!G.S) return false;
      try {
        localStorage.setItem(PREFIX + slot, JSON.stringify(G.S));
        localStorage.setItem(META + slot, JSON.stringify({ name: `${G.P.name} · ${G.E.name}`, when: U.date(G.S.day), real: Date.now(), era: G.S.era }));
        if (!quiet) UI.toast(slot === 'auto' ? 'Autosaved.' : `Saved to slot ${slot}.`, 'good');
        return true;
      } catch (e) {
        if (!quiet) UI.toast('Could not save: browser storage is full or blocked.', 'bad');
        return false;
      }
    },
    load(slot) {
      let S;
      try { S = JSON.parse(localStorage.getItem(PREFIX + slot)); } catch (e) { S = null; }
      if (!S || !S.era || !ERAS[S.era]) { UI.toast('That save is empty or damaged.', 'bad'); return; }
      UI.closeModal();
      const start = U.byId('start');
      start.classList.remove('hidden');
      start.innerHTML = `<div class="loading">${Icons.svg('globe', 40)}<p>Restoring ${U.esc(ERAS[S.era].name)}…</p></div>`;
      Main.loadEra(S.era, () => {
        G.loadGame(S);
        MapView.build();
        document.body.dataset.theme = G.E.theme;
        Main.picking = false; Main.era = S.era;
        start.classList.add('hidden');
        U.byId('app').classList.remove('hidden', 'picking');
        MapView.resize();
        MapView.selected = null; MapView.selectedFleet = null; UI.selected = null; UI.active = 'realm'; UI._sugCache = null;
        G.S.paused = true;
        UI.buildShell();
        UI.select(S.player);
        UI.focusCountry(S.player);
        UI.toast(`Loaded: ${G.P.name}, ${U.date(G.S.day)}.`, 'good');
      });
    },
    remove(slot) { localStorage.removeItem(PREFIX + slot); localStorage.removeItem(META + slot); },
  };

  Object.assign(G, {
    // rebuild everything derived from a saved state (era data, indexes, blocs) without re-running new-game setup
    loadGame(S) {
      const E = ERAS[S.era], M = ERA_MAPS[S.era];
      this.E = E; this.M = M; this.R = {}; this._relBase = {};
      for (const r of M.regions) this.R[r.id] = r;
      this.S = S;
      this.reindex();
      const pacts = S.pacts, cbs = S.cbs;
      this.setupBlocs();
      S.pacts = pacts; S.cbs = cbs;
      S.flags = S.flags || {}; S.pendingEvents = S.pendingEvents || []; S.navalBattles = S.navalBattles || {};
      for (const c of Object.values(S.countries)) { c.fx = this.techFx(c); c.shipQueue = c.shipQueue || []; c.mods = c.mods || []; }
      this.hook('load', S);
      this.emit();
    },
    landTotal() { return this._land || (this._land = U.sum(this.M.regions, (r) => r.area)); },
    shares(id) {
      const C = this.c(id);
      return { gdp: C.gdp / Math.max(1e-9, this.S.worldGdp), land: C.area / this.landTotal() };
    },
  });

  G.register({
    init(S) {
      G._land = null;
      S.pendingEvents = [];
      const sh = G.shares(S.player), v = V();
      S.victory = { gdp: Math.min(0.9, Math.max(v.gdpShare, sh.gdp + v.minGain)), land: Math.min(0.9, Math.max(v.landShare, sh.land + v.minGain)), hold: 0 };
    },
    load() { G._land = null; },
    daily(S) {
      if (S.day % V().autosaveDays === 0 && window.Save) Save.save('auto', true);
    },
    monthly(S) {
      if (S.mode !== 'conquest' || S.gameOver || !S.victory) return;
      const sh = G.shares(S.player);
      if (sh.gdp >= S.victory.gdp || sh.land >= S.victory.land) {
        S.victory.hold += 30;
        if (S.victory.hold === 30) G.log(`You have reached a victory goal. Hold it for ${Math.round(V().holdDays / 30)} months to win.`, 'good', [S.player]);
        if (S.victory.hold >= V().holdDays) {
          S.gameOver = { won: true, text: sh.gdp >= S.victory.gdp ? `${G.P.name} controls ${U.pct(sh.gdp)} of the world economy.` : `${G.P.name} rules ${U.pct(sh.land)} of the world's land.` };
        }
      } else S.victory.hold = 0;
    },
  });

  // ------------------------------------------------------------------ UI: victory progress on your own country
  UI.extras.push((c) => {
    if (c.id !== G.S.player || G.S.mode !== 'conquest' || !G.S.victory) return '';
    const sh = G.shares(c.id), v = G.S.victory;
    const row = (label, cur, goal) => `<div class="res"><span>${label}</span>${UI.bar(cur, goal, cur >= goal ? 'good' : '')}<b>${U.pct(cur, 1)} / ${U.pct(goal)}</b></div>`;
    return UI.section('Victory', row('World GDP', sh.gdp, v.gdp) + row('World land', sh.land, v.land) +
      (v.hold ? `<p class="hint pos">Goal reached: hold it ${Math.max(0, Math.round((V().holdDays - v.hold) / 30))} more months.</p>` : '<p class="hint">Reach either goal and hold it for six months.</p>'), 'crown');
  });

  // ------------------------------------------------------------------ UI: menu
  UI.on('openMenu', () => {
    if (!G.S) return;
    const slotRow = (slot) => {
      const m = Save.meta(slot);
      return `<div class="row slot"><b>${slot === 'auto' ? 'Autosave' : 'Slot ' + slot}</b><small>${m ? U.esc(m.name) + ' · ' + U.esc(m.when) : '<span class="dim">empty</span>'}</small>
        ${slot === 'auto' ? '' : UI.btn('Save', 'saveSlot', slot, { cls: 'sm' })}${m ? UI.btn('Load', 'loadSave', slot, { cls: 'sm ghost' }) : ''}</div>`;
    };
    const v = G.S.victory, sh = G.shares(G.S.player);
    UI.modal(`<h2>Game</h2><p class="sub">${U.esc(G.P.name)} · ${U.esc(G.E.name)} · ${U.date(G.S.day)}</p>
      ${UI.section('Save & load', ['auto', ...SLOTS].map(slotRow).join('') + `<p class="hint">Saved in this browser. The game autosaves every ${Math.round(V().autosaveDays / 30)} months.</p>`, 'save')}
      ${UI.section('Goal', G.S.mode === 'conquest' && v ? `<p>Control <b>${U.pct(v.gdp)}</b> of world GDP (now ${U.pct(sh.gdp, 1)}) or <b>${U.pct(v.land)}</b> of all land (now ${U.pct(sh.land, 1)}) and hold it for six months.</p>` : '<p>Sandbox: no victory conditions. Play as long as you like.</p>', 'crown')}
      ${UI.section('Controls', '<p class="hint">Space: pause · 1, 2, 3: speed · Esc: close · drag to pan, wheel to zoom · click a country for its panel · in the Naval map, click a fleet then a sea zone to move it.</p>', 'book')}
      <div class="btnrow">${UI.btn('Resume', 'closeModal', null, { cls: 'primary' })}${UI.btn('Quit to title', 'quitToTitle', null, { cls: 'ghost' })}</div>`, { pause: true });
  });
  UI.on('saveSlot', (slot) => { Save.save(slot); UI.act('openMenu'); });
  UI.on('loadSave', (slot) => Save.load(slot));
  UI.on('quitToTitle', () => { UI.closeModal(); G.S = null; Main.titleScreen(); });

  // ------------------------------------------------------------------ UI: game over
  let shown = null;
  function gameOverModal() {
    const go = G.S && G.S.gameOver;
    if (!go || shown === go || U.byId('modal-root').classList.contains('open')) return;
    shown = go;
    UI.modal(`<div class="gameover ${go.won ? 'won' : 'lost'}">${Icons.svg(go.won ? 'crown' : 'flag', 44)}<h2>${go.won ? 'Victory' : 'Defeat'}</h2><p>${U.esc(go.text)}</p>
      <p class="sub">${U.date(G.S.day)} · ${Math.floor(G.S.day / 365)} years of rule</p></div>
      <div class="btnrow">${go.won ? UI.btn('Keep playing', 'keepPlaying', null, { cls: 'primary' }) : ''}${UI.btn('Load a save', 'openLoadOnly', null, { cls: 'ghost' })}${UI.btn('Title screen', 'quitToTitle', null, { cls: go.won ? 'ghost' : 'primary' })}</div>`, { noClose: true, cls: 'event' });
  }
  UI.on('keepPlaying', () => { G.S.gameOver = null; G.S.mode = 'sandbox'; shown = null; UI.closeModal(); UI.toast('Sandbox: the world goes on.', 'info'); });
  UI.on('openLoadOnly', () => {
    const list = Save.list();
    UI.modal(`<h2>Load</h2>${list.length ? list.map((s) => `<div class="row"><b>${s.slot === 'auto' ? 'Autosave' : 'Slot ' + s.slot}</b><small>${U.esc(s.name)} · ${U.esc(s.when)}</small>${UI.btn('Load', 'loadSave', s.slot, { cls: 'sm' })}</div>`).join('') : '<p class="hint">No saves yet.</p>'}
      <div class="btnrow">${UI.btn('Title screen', 'quitToTitle', null, { cls: 'ghost' })}</div>`, { noClose: true });
  });

  const prev = UI.afterTick;
  UI.afterTick = function () {
    if (prev) prev();
    if (!G.S) return;
    gameOverModal();
    if (UI.showEvent && !G.S.gameOver) UI.showEvent();
  };
})();

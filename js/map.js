// Map: baked terrain and sea (Terrain), a vector coastline, a semi-transparent owner overlay with thin borders,
// top-down sprites for buildings, ships and trains, labels that scale and fade, event animations. Smooth zoom/pan, mouse and touch input.
const MapView = {
  canvas: null, ctx: null, dpr: 1, w: 0, h: 0, fit: 1,
  view: { scale: 1, ox: 0, oy: 0 }, goal: null, dirty: true,
  onGesture: null, onPan: null,
  // Map colours per era theme. Defaults here; css/theme.css can override any of them with --map-<name> tokens.
  THEMES: {
    parchment: { bg: '#241c14', rim: 'rgba(60,44,28,.55)', coast: 'rgba(58,44,30,.62)', label: '#3a2c1d', halo: 'rgba(246,238,218,.78)', labelFont: 'Cinzel' },
    sepia: { bg: '#1f1c18', rim: 'rgba(40,36,30,.5)', coast: 'rgba(40,40,38,.55)', label: '#26221c', halo: 'rgba(246,242,232,.78)', labelFont: 'Cinzel' },
    cold: { bg: '#151b22', rim: 'rgba(20,32,44,.55)', coast: 'rgba(24,34,44,.55)', label: '#1b2530', halo: 'rgba(244,248,251,.8)', labelFont: 'Inter' },
    modern: { bg: '#121a23', rim: 'rgba(12,26,40,.6)', coast: 'rgba(18,30,42,.55)', label: '#16202b', halo: 'rgba(255,255,255,.8)', labelFont: 'Inter' },
  },
  get T() {
    const id = (G.E && G.E.theme) || 'modern';
    if (this._T && this._Tid === id) return this._T;
    const T = { ...this.THEMES[id] };
    try { // design tokens from css/theme.css win over the defaults
      const cs = getComputedStyle(document.body);
      for (const k of Object.keys(T)) { const v = cs.getPropertyValue('--map-' + k).trim(); if (v) T[k] = v.replace(/^["']|["']$/g, ''); }
    } catch (e) { /* no styles (tests) */ }
    this._Tid = id; return (this._T = T);
  },

  init(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.resize();
    window.addEventListener('resize', () => { this.resize(); this.dirty = true; });
    this.bindInput();
  },
  resize() {
    const r = this.canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    if (this._inited && r.width === this.w && r.height === this.h && dpr === this.dpr) return;
    this.dpr = dpr;
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr); this.canvas.height = Math.round(r.height * this.dpr);
    const fit = Math.min(this.w / 5.6, this.h / 2.95);
    if (!this._inited) { this.view = { scale: fit, ox: this.w / 2, oy: this.h / 2 }; this._inited = true; }
    else { this.view.scale *= fit / this.fit; if (this.goal) this.goal.scale *= fit / this.fit; }
    this.fit = fit;
    this.clamp(this.view);
  },

  // Build vector paths, the terrain texture and the territory rasters for the current era.
  build() {
    const g = G.g;
    const land = new Path2D();
    for (const polys of g.proj) for (const poly of polys) for (const ring of poly) this.smoothRing(land, ring);
    this.land = land;
    const s = new Path2D(), pts = [];
    for (let lat = -90; lat <= 90; lat += 3) pts.push(U.proj(180, lat));
    for (let lat = 90; lat >= -90; lat -= 3) pts.push(U.proj(-180, lat));
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); s.closePath();
    this.sphere = s;
    this._T = null;
    this.terrain = Terrain.bake(land, (G.E && G.E.theme) || 'modern');
    // territory: one pixel per tile for far zoom, and a 3x upscaled copy (Scale3x, so edges run diagonally) for near zoom
    const up = CONFIG.map.up;
    this.terr = document.createElement('canvas'); this.terr.width = g.cols; this.terr.height = g.rows;
    this.tctx = this.terr.getContext('2d');
    this.img = this.tctx.createImageData(g.cols, g.rows);
    this.hterr = document.createElement('canvas'); this.hterr.width = g.cols * up; this.hterr.height = g.rows * up;
    this.htctx = this.hterr.getContext('2d');
    this.himg = this.htctx.createImageData(g.cols * up, g.rows * up);
    this.hown = new Int16Array(g.cols * up * g.rows * up).fill(-1);
    this.box = null; this.hbox = null; this.baseKey = null; this.terrVer = 0; this.borderKey = null;
    this.dirty = true;
  },
  smoothRing(p, pts) {
    const n = pts.length; if (n < 3) return;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]); p.moveTo(m[0], m[1]);
    for (let i = 0; i < n; i++) { const a = pts[i], mm = mid(a, pts[(i + 1) % n]); p.quadraticCurveTo(a[0], a[1], mm[0], mm[1]); }
    p.closePath();
  },

  // ---------------------------------------------------------------- territory rasters
  // Owner used for drawing: water tiles next to land take a land neighbour's owner, so colour reaches the vector coastline.
  eff(c) {
    const S = G.S, g = G.g, o = S.owner[c];
    if (g.region[c] >= 0) return o;
    const cols = g.cols, i = c % cols;
    let best = -1;
    if (i > 0 && g.region[c - 1] >= 0) best = Math.max(best, S.owner[c - 1]);
    if (i < cols - 1 && g.region[c + 1] >= 0) best = Math.max(best, S.owner[c + 1]);
    if (c >= cols && g.region[c - cols] >= 0) best = Math.max(best, S.owner[c - cols]);
    if (c < g.N - cols && g.region[c + cols] >= 0) best = Math.max(best, S.owner[c + cols]);
    return best;
  },
  edgeColor(o, x, d, k, a) {
    const S = G.S;
    if (o === S.player || x === S.player) { d[k] = 255; d[k + 1] = 204; d[k + 2] = 64; d[k + 3] = a; return; }
    if (x > 0 && G.rel(o, x).war) { d[k] = 214; d[k + 1] = 54; d[k + 2] = 40; d[k + 3] = a; return; }
    const col = S.C[o].rgb; d[k] = col[0] * 0.42; d[k + 1] = col[1] * 0.42; d[k + 2] = col[2] * 0.42; d[k + 3] = a * 0.78;
  },
  // Far-zoom raster: fill at the overlay strength, a one-tile border line where the owner changes.
  paintCell(c) {
    const S = G.S, d = this.img.data, k = c * 4, g = G.g, o = this.eff(c);
    if (o <= 0) { d[k + 3] = 0; return; }
    const cols = g.cols, i = c % cols, own = S.owner;
    let other = -2;
    const chk = (n) => { if (g.region[n] < 0) return; const x = own[n]; if (x !== o && (other === -2 || x > other)) other = x; };
    if (g.region[c] >= 0) { if (i > 0) chk(c - 1); if (i < cols - 1) chk(c + 1); if (c >= cols) chk(c - cols); if (c < g.N - cols) chk(c + cols); }
    if (other >= 0 && (o > other || o === S.player) && other !== S.player) { this.edgeColor(o, other, d, k, 235); return; }
    const col = S.C[o].rgb, a = Math.round(CONFIG.map.ownerAlpha * 255);
    d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = a;
  },
  // Near-zoom raster: Scale3x on the owner grid, then fill and a one-subpixel border.
  subBlock(c) {
    const g = G.g, cols = g.cols, rows = g.rows, i = c % cols, j = (c / cols) | 0, up = 3, HW = cols * up;
    const at = (di, dj) => { const ii = i + di, jj = j + dj; return ii < 0 || jj < 0 || ii >= cols || jj >= rows ? -1 : this.eff(jj * cols + ii); };
    const A = at(-1, -1), B = at(0, -1), C = at(1, -1), D = at(-1, 0), E = at(0, 0), F = at(1, 0), Gg = at(-1, 1), H = at(0, 1), I = at(1, 1);
    let e0 = E, e1 = E, e2 = E, e3 = E, e5 = E, e6 = E, e7 = E, e8 = E;
    if (B !== H && D !== F) {
      e0 = D === B ? D : E;
      e1 = (D === B && E !== C) || (B === F && E !== A) ? B : E;
      e2 = B === F ? F : E;
      e3 = (D === B && E !== Gg) || (D === H && E !== A) ? D : E;
      e5 = (B === F && E !== I) || (H === F && E !== C) ? F : E;
      e6 = D === H ? D : E;
      e7 = (D === H && E !== I) || (H === F && E !== Gg) ? H : E;
      e8 = H === F ? F : E;
    }
    const h = this.hown, r0 = (j * up) * HW + i * up;
    h[r0] = e0; h[r0 + 1] = e1; h[r0 + 2] = e2;
    h[r0 + HW] = e3; h[r0 + HW + 1] = E; h[r0 + HW + 2] = e5;
    h[r0 + 2 * HW] = e6; h[r0 + 2 * HW + 1] = e7; h[r0 + 2 * HW + 2] = e8;
  },
  colorBlock(c) { // fill only: borders close in are drawn as vector lines (drawBorders)
    const g = G.g, cols = g.cols, up = 3, HW = cols * up, i = c % cols, j = (c / cols) | 0;
    const h = this.hown, d = this.himg.data, S = G.S, a = Math.round(CONFIG.map.ownerAlpha * 255);
    for (let y = j * up; y < j * up + up; y++) for (let x = i * up; x < i * up + up; x++) {
      const p = y * HW + x, k = p * 4, o = h[p];
      if (o <= 0) { d[k + 3] = 0; continue; }
      const col = S.C[o].rgb; d[k] = col[0]; d[k + 1] = col[1]; d[k + 2] = col[2]; d[k + 3] = a;
    }
  },
  repaint() {
    if (!this.img || !G.S) return;
    const g = G.g;
    for (let c = 0; c < g.N; c++) { this.paintCell(c); this.subBlock(c); }
    for (let c = 0; c < g.N; c++) this.colorBlock(c);
    this.box = [0, 0, g.cols - 1, g.rows - 1]; this.hbox = [0, 0, g.cols - 1, g.rows - 1];
    this.terrVer++; this.dirty = true;
  },
  touch(c) {
    if (!this.img) return;
    const g = G.g, cols = g.cols, i = c % cols, j = (c / cols) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= cols || jj >= g.rows) continue;
      const n = jj * cols + ii; this.paintCell(n); this.subBlock(n);
    }
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= cols || jj >= g.rows) continue;
      this.colorBlock(jj * cols + ii);
    }
    const grow = (b, r) => (b ? [Math.min(b[0], i - r), Math.min(b[1], j - r), Math.max(b[2], i + r), Math.max(b[3], j + r)] : [i - r, j - r, i + r, j + r]);
    this.box = grow(this.box, 1); this.hbox = grow(this.hbox, 1);
    this.terrVer++; this.dirty = true;
  },
  flush() {
    const g = G.g, up = 3;
    let b = this.box;
    if (b) {
      const x = Math.max(0, b[0]), y = Math.max(0, b[1]);
      this.tctx.putImageData(this.img, 0, 0, x, y, Math.min(g.cols - 1, b[2]) - x + 1, Math.min(g.rows - 1, b[3]) - y + 1);
      this.box = null;
    }
    b = this.hbox;
    if (b) {
      const x = Math.max(0, b[0]), y = Math.max(0, b[1]);
      this.htctx.putImageData(this.himg, 0, 0, x * up, y * up, (Math.min(g.cols - 1, b[2]) - x + 1) * up, (Math.min(g.rows - 1, b[3]) - y + 1) * up);
      this.hbox = null;
    }
  },

  // ---------------------------------------------------------------- view
  toWorld(sx, sy) { return [(sx - this.view.ox) / this.view.scale, (sy - this.view.oy) / this.view.scale]; },
  toScreen(wx, wy) { return [wx * this.view.scale + this.view.ox, wy * this.view.scale + this.view.oy]; },
  cellScreen(c) { const g = G.g; return this.toScreen(Grid.wx(g, c), Grid.wy(g, c)); },
  gridScreen(gx, gy) { const g = G.g; return this.toScreen(g.x0 + gx * g.cs, g.y0 + gy * g.cs); },
  clamp(v) {
    v.scale = U.clamp(v.scale, this.fit * 0.5, this.fit * 40);
    const hw = 2.74 * v.scale, hh = 1.43 * v.scale;
    const mx = Math.max(0, hw - this.w / 2 + 60) + (Main.mode === 'setup' ? 420 : 0), my = Math.max(0, hh - this.h / 2 + 60) + 0;
    v.ox = U.clamp(v.ox, this.w / 2 - mx, this.w / 2 + mx);
    v.oy = U.clamp(v.oy, this.h / 2 - my, this.h / 2 + my);
  },
  zoomAt(sx, sy, f, smooth) {
    const base = smooth && this.goal ? this.goal : this.view;
    const [wx, wy] = [(sx - base.ox) / base.scale, (sy - base.oy) / base.scale];
    const t = { scale: base.scale * f };
    t.scale = U.clamp(t.scale, this.fit * 0.5, this.fit * 40);
    t.ox = sx - wx * t.scale; t.oy = sy - wy * t.scale;
    this.clamp(t);
    if (smooth) this.goal = t; else { this.view = t; this.goal = null; }
    this.dirty = true;
  },
  // Screen point the camera aims at; the setup panel covers part of the screen.
  focus() {
    if (Main.mode === 'setup') return [(444 + this.w) / 2, this.h / 2];
    return [this.w / 2, this.h / 2];
  },
  home() {
    const [fx, fy] = this.focus();
    const scale = Main.mode === 'setup' ? Math.min((this.w - 444) / 5.6, this.h / 2.95) : this.fit;
    this.view = { scale, ox: fx, oy: fy }; this.goal = null; this.dirty = true;
  },
  centerOnCell(c, zoom) {
    const g = G.g, t = { scale: zoom ? this.fit * zoom : Math.max(this.view.scale, this.fit * 2.5) }, [fx, fy] = this.focus();
    t.ox = fx - Grid.wx(g, c) * t.scale; t.oy = fy - Grid.wy(g, c) * t.scale;
    this.clamp(t); this.goal = t; this.dirty = true;
  },
  animate() {
    if (!this.goal) return;
    const v = this.view, t = this.goal, k = 0.28;
    v.scale += (t.scale - v.scale) * k; v.ox += (t.ox - v.ox) * k; v.oy += (t.oy - v.oy) * k;
    if (Math.abs(t.scale - v.scale) < t.scale * 0.002 && Math.abs(t.ox - v.ox) < 0.5 && Math.abs(t.oy - v.oy) < 0.5) { this.view = { ...t }; this.goal = null; }
    this.dirty = true;
  },
  cellAtScreen(sx, sy) {
    const [wx, wy] = this.toWorld(sx, sy), g = G.g;
    const c = Grid.cellAt(g, wx, wy);
    if (c < 0) return -1;
    if (g.region[c] >= 0) return c;
    return G.nearestCell(c, (n) => g.region[n] >= 0, 1);
  },

  // Custom gestures on pointer events (mouse and touch), no reliance on the browser's dblclick:
  //   tap       = press and release without moving past the pan threshold
  //   double    = two taps within CONFIG.input.doubleMs and doublePx
  //   long      = press held CONFIG.input.longMs without moving (backup way to open the menu)
  //   right     = right mouse button (backup way to open the menu)
  // Each gesture is hit-tested (country, building, ship or water), shown as a ripple and logged for the D-key debug overlay.
  bindInput() {
    const c = this.canvas, I = CONFIG.input, active = new Set();
    let press = null, last = null;
    const pos = (e) => { const r = c.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    c.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = pos(e); this.zoomAt(x, y, Math.exp(-e.deltaY * 0.0022), true); }, { passive: false });
    c.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      try { c.setPointerCapture(e.pointerId); } catch (err) { /* synthetic or already released pointer */ }
      active.add(e.pointerId);
      if (active.size > 1) { if (press) clearTimeout(press.timer); press = null; return; } // second finger: not a tap
      const [x, y] = pos(e);
      press = { id: e.pointerId, x, y, ox: this.view.ox, oy: this.view.oy, moved: false, long: false, touch: e.pointerType !== 'mouse' };
      press.timer = setTimeout(() => { if (press && !press.moved) { press.long = true; this.gesture('long', press.x, press.y); } }, I.longMs);
    });
    c.addEventListener('pointermove', (e) => {
      if (!press || press.id !== e.pointerId) return;
      const [x, y] = pos(e), dx = x - press.x, dy = y - press.y;
      if (!press.moved && Math.hypot(dx, dy) > (press.touch ? I.touchSlop : I.mouseSlop)) {
        press.moved = true; clearTimeout(press.timer); last = null;
        if (this.onPan) this.onPan();
      }
      if (press.moved) { this.view.ox = press.ox + dx; this.view.oy = press.oy + dy; this.clamp(this.view); this.goal = null; this.dirty = true; c.style.cursor = 'grabbing'; }
    });
    const up = (e, cancelled) => {
      active.delete(e.pointerId);
      if (!press || press.id !== e.pointerId) return;
      const p = press; press = null; clearTimeout(p.timer); c.style.cursor = '';
      if (cancelled || p.moved || p.long) return;
      const now = performance.now();
      if (last && now - last.t <= I.doubleMs && Math.hypot(p.x - last.x, p.y - last.y) <= I.doublePx) { last = null; this.gesture('double', p.x, p.y); }
      else { last = { t: now, x: p.x, y: p.y }; this.gesture('tap', p.x, p.y); }
    };
    c.addEventListener('pointerup', (e) => up(e, false));
    c.addEventListener('pointercancel', (e) => up(e, true));
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); const [x, y] = pos(e); this.gesture('right', x, y); });
    // Touch: stop the browser's compatibility mouse events ("ghost clicks"), which would land on a menu that just opened under the finger.
    for (const t of ['touchstart', 'touchend']) c.addEventListener(t, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
  },
  gesture(kind, x, y) {
    const hit = this.hitTest(x, y);
    if (typeof UI !== 'undefined') UI.ripple(x, y, kind);
    if (typeof Debug !== 'undefined') Debug.log(kind, x, y, hit);
    if (this.onGesture) this.onGesture(kind, hit, x, y);
  },
  // What is under a screen point: a ship, a building, land (with owner) or water.
  hitTest(x, y) {
    const hit = { x, y, cell: -1, kind: 'none', owner: -1, building: null, ship: null };
    if (!G.g || !G.S) return hit;
    const [wx, wy] = this.toWorld(x, y), g = G.g, raw = Grid.cellAt(g, wx, wy);
    if (raw < 0) return hit;
    const S = G.S, r2 = 16 * 16;
    let best = r2;
    for (const s of S.ships) {
      if (s.dead) continue;
      const [gx, gy] = G.shipPos(s), [sx, sy] = this.gridScreen(gx, gy), d = (sx - x) ** 2 + (sy - y) ** 2;
      if (d < best) { best = d; hit.ship = s; }
    }
    best = r2;
    for (const b of S.buildings || []) {
      const [bx, by] = this.cellScreen(b.cell), d = (bx - x) ** 2 + (by - y) ** 2;
      if (d < best) { best = d; hit.building = b; }
    }
    if (g.region[raw] >= 0) { hit.cell = raw; hit.kind = 'land'; }
    else {
      const near = this.view.scale / this.fit < 3 ? G.nearestCell(raw, (n) => g.region[n] >= 0, 1) : -1;
      if (near >= 0) { hit.cell = near; hit.kind = 'land'; } else { hit.cell = raw; hit.kind = 'water'; }
    }
    if (hit.kind === 'land') hit.owner = S.owner[hit.cell];
    hit.ground = hit.cell; hit.groundKind = hit.kind; // the tile under the pointer, before snapping to a building or ship (used when placing)
    if (hit.building) { hit.kind = 'building'; hit.cell = hit.building.cell; hit.owner = S.owner[hit.cell]; }
    if (hit.ship) hit.kind = 'ship';
    return hit;
  },

  // ---------------------------------------------------------------- map animations (events are shown, not written)
  fx: [],
  effect(kind, at, data) {
    let cell = data.cell != null ? data.cell : -1;
    if (cell < 0 && at > 0 && G.S && G.S.C[at]) cell = G.S.C[at].label.c;
    const dur = { flip: 2000, war: 1700, peace: 1700, ally: 1500, unally: 1400, gold: 1800, sink: 1100 }[kind] || 1300;
    this.fx.push({ kind, cell, data, t0: performance.now(), dur, color: at > 0 && G.S && G.S.C[at] ? G.S.C[at].color : '#888' });
    this.dirty = true;
  },
  drawEffects(ctx) {
    if (!this.fx.length) return;
    const now = performance.now(), g = G.g;
    this.fx = this.fx.filter((f) => now - f.t0 < f.dur);
    for (const f of this.fx) {
      const p = (now - f.t0) / f.dur;
      let x, y;
      if (f.data.gx != null) [x, y] = this.gridScreen(f.data.gx, f.data.gy);
      else if (f.cell >= 0) [x, y] = this.cellScreen(f.cell);
      else continue;
      const fade = p < 0.8 ? 1 : (1 - p) / 0.2, rise = -18 * Math.min(1, p * 2);
      ctx.save(); ctx.globalAlpha = Math.max(0, fade);
      const pop = Math.min(1, p * 6) * (1 + 0.15 * Math.sin(Math.min(1, p * 6) * Math.PI));
      switch (f.kind) {
        case 'flip': {
          // expanding ring in the winner's colour, then the flag flips from loser to winner
          ctx.lineWidth = 4; ctx.strokeStyle = f.data.to; ctx.globalAlpha = Math.max(0, 1 - p) * 0.9;
          ctx.beginPath(); ctx.arc(x, y, 10 + p * 70, 0, 7); ctx.stroke(); ctx.globalAlpha = Math.max(0, fade);
          const flip = Math.cos(Math.min(1, p * 3.5) * Math.PI);
          Draw.flag(ctx, x, y + rise, 32 * pop, flip >= 0 ? f.data.from : f.data.to, Math.abs(flip), now);
          if (f.data.mine) Draw.coins(ctx, x, y + rise, p);
          break;
        }
        case 'war': Draw.flag(ctx, x, y + rise, 24 * pop, '#d2402f', 1, now); Draw.swords(ctx, x + 16, y + rise - 30, 11 * pop); break;
        case 'peace': Draw.flag(ctx, x, y + rise, 24 * pop, '#ffffff', 1, now); break;
        case 'ally': Draw.flag(ctx, x, y + rise, 22 * pop, '#3c9a58', 1, now); Draw.badge(ctx, x + 16, y + rise - 30, 10 * pop, '#3c9a58', 'plus'); break;
        case 'unally': Draw.flag(ctx, x, y + rise, 22 * pop, '#8b919a', 1, now); Draw.badge(ctx, x + 16, y + rise - 30, 10 * pop, '#cf4538', 'x'); break;
        case 'trade': Draw.coin(ctx, x, y + rise * 1.5, 13 * pop); break;
        case 'untrade': Draw.coin(ctx, x, y + rise, 13 * pop); Draw.badge(ctx, x + 11, y + rise - 11, 8 * pop, '#cf4538', 'x'); break;
        case 'troops': Draw.badge(ctx, x, y + rise, 13 * pop, '#3c9a58', 'arrow'); break;
        case 'no': Draw.badge(ctx, x, y + rise, 12 * pop, '#8b919a', 'x'); break;
        case 'gold': Draw.coin(ctx, x, y - 30 + rise * 2, 14 * pop); MapView.text(ctx, '+' + U.num(f.data.amount), x, y - 52 + rise * 2, 15, '#7a5600', 'rgba(255,248,220,.95)', 700); break;
        case 'capture': Draw.coin(ctx, x, y - 14 + rise, 10 * pop); if (f.data.amount) MapView.text(ctx, '+' + U.num(f.data.amount), x, y - 34 + rise, 13, f.data.good ? '#1f6c38' : '#9c2a1f', 'rgba(255,255,255,.95)', 700); break;
        case 'shell': {
          const [tx, ty] = this.cellScreen(f.data.cell), q = Math.min(1, p * 2.2), hx = x + (tx - x) * q, hy = y + (ty - y) * q - Math.sin(q * Math.PI) * 30;
          ctx.fillStyle = '#2b2722'; ctx.beginPath(); ctx.arc(hx, hy, 2.5, 0, 7); ctx.fill();
          if (q >= 1) { ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.arc(tx, ty, 5 + (p - 0.45) * 30, 0, 7); ctx.fill(); }
          break;
        }
        case 'boom': { ctx.fillStyle = '#ff9a3c'; ctx.beginPath(); ctx.arc(x, y, 6 + p * 22, 0, 7); ctx.fill(); ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(x, y, 3 + p * 10, 0, 7); ctx.fill(); break; }
        case 'build': { ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 8 + p * 26, 0, 7); ctx.stroke(); break; }
        case 'sink': {
          ctx.strokeStyle = f.data.good ? '#ffffff' : '#cf4538'; ctx.lineWidth = 2.5;
          for (let k = 0; k < 2; k++) { ctx.beginPath(); ctx.arc(x, y, 4 + (p + k * 0.3) * 22, 0, 7); ctx.stroke(); }
          break;
        }
      }
      ctx.restore();
    }
    this.dirty = true;
  },

  // ---------------------------------------------------------------- drawing
  draw() {
    if (!G.S || !this.land) return;
    this.animate();
    this.flush();
    const ctx = this.ctx, v = this.view, d = this.dpr, s = v.scale, g = G.g, z = s / this.fit;
    const key = [s, v.ox, v.oy, this.w, this.h, d, G.eraId].join();
    if (key !== this.baseKey) { this.renderBase(); this.baseKey = key; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.base, 0, 0);
    this.drawWater(ctx);
    // owner overlay, cut to the coastline with the cached land mask
    const tc = this.tlayer.getContext('2d'), near = z >= CONFIG.map.nearZoom;
    tc.globalCompositeOperation = 'source-over';
    tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, this.tlayer.width, this.tlayer.height);
    tc.setTransform(d * s, 0, 0, d * s, d * v.ox, d * v.oy);
    tc.imageSmoothingEnabled = true;
    tc.drawImage(near ? this.hterr : this.terr, g.x0, g.y0, g.cols * g.cs, g.rows * g.cs);
    tc.setTransform(1, 0, 0, 1, 0, 0);
    tc.globalCompositeOperation = 'destination-in';
    tc.drawImage(this.mask, 0, 0);
    ctx.drawImage(this.tlayer, 0, 0);
    if (near) this.drawBorders(ctx);
    ctx.drawImage(this.coast, 0, 0);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    this.drawRoutes(ctx);
    this.drawWarfare(ctx);
    this.drawBuildings(ctx);
    this.drawShips(ctx);
    this.drawStrikes(ctx);
    this.drawLabels(ctx);
    this.dirty = false;
    this.drawEffects(ctx);
    if (CONFIG.map.water && !this.still) this.dirty = true; // the sea keeps moving
    if (typeof UI !== 'undefined' && Main.mode === 'game') UI.follow();
  },
  // Borders close in: marching squares over the tile centres in view, so lines run between tiles and cut corners diagonally.
  // Cached in a layer until the view or the territory changes (at most every 120 ms while borders move).
  drawBorders(ctx) {
    const v = this.view, d = this.dpr, W = this.canvas.width, H = this.canvas.height, now = performance.now();
    if (!this.blayer) this.blayer = document.createElement('canvas');
    if (this.blayer.width !== W || this.blayer.height !== H) { this.blayer.width = W; this.blayer.height = H; this.borderKey = null; }
    const vkey = [v.scale, v.ox, v.oy, W, H].join();
    const stale = this.borderKey !== vkey + '|' + this.terrVer;
    if (stale && (this.borderKey == null || !this.borderKey.startsWith(vkey) || now - (this._bT || 0) > 120)) {
      this._bT = now; this.borderKey = vkey + '|' + this.terrVer;
      const g = G.g, S = G.S, cols = g.cols, rows = g.rows, cs = g.cs, s = v.scale;
      const [wx0, wy0] = this.toWorld(0, 0), [wx1, wy1] = this.toWorld(this.w, this.h);
      const i0 = Math.max(0, Math.floor((wx0 - g.x0) / cs) - 1), i1 = Math.min(cols - 2, Math.ceil((wx1 - g.x0) / cs) + 1);
      const j0 = Math.max(0, Math.floor((wy0 - g.y0) / cs) - 1), j1 = Math.min(rows - 2, Math.ceil((wy1 - g.y0) / cs) + 1);
      const P = S.player, paths = [new Path2D(), new Path2D(), new Path2D()]; // dark, war, yours
      const kind = (a, b) => (a === P || b === P ? 2 : a > 0 && b > 0 && G.rel(a, b).war ? 1 : 0);
      const diff = (a, b) => a !== b && a >= 0 && b >= 0 && (a > 0 || b > 0);
      const effRow = new Int16Array((i1 - i0 + 2) * 2);
      let prev = null;
      const rowOf = (j) => { const r = new Int16Array(i1 - i0 + 2); for (let i = i0; i <= i1 + 1; i++) r[i - i0] = this.eff(j * cols + i); return r; };
      prev = rowOf(j0);
      const sx = (i) => (g.x0 + (i + 0.5) * cs) * s + v.ox, sy = (j) => (g.y0 + (j + 0.5) * cs) * s + v.oy;
      for (let j = j0; j <= j1; j++) {
        const next = rowOf(j + 1);
        for (let i = i0; i <= i1; i++) {
          const a = prev[i - i0], b = prev[i - i0 + 1], c = next[i - i0], e = next[i - i0 + 1]; // a b / c e
          const top = diff(a, b), bot = diff(c, e), lef = diff(a, c), rig = diff(b, e);
          const n = top + bot + lef + rig; if (n < 2) continue;
          const x0 = sx(i), y0 = sy(j), x1 = x0 + cs * s, y1 = y0 + cs * s, mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
          const pts = [];
          if (top) pts.push([mx, y0, kind(a, b)]); if (rig) pts.push([x1, my, kind(b, e)]);
          if (bot) pts.push([mx, y1, kind(c, e)]); if (lef) pts.push([x0, my, kind(a, c)]);
          if (n === 2) { const k = Math.max(pts[0][2], pts[1][2]); paths[k].moveTo(pts[0][0], pts[0][1]); paths[k].lineTo(pts[1][0], pts[1][1]); }
          else for (const [px, py, k] of pts) { paths[k].moveTo(px, py); paths[k].lineTo(mx, my); }
        }
        prev = next;
      }
      const bc = this.blayer.getContext('2d');
      bc.setTransform(1, 0, 0, 1, 0, 0); bc.clearRect(0, 0, W, H); bc.setTransform(d, 0, 0, d, 0, 0);
      bc.lineCap = 'round'; bc.lineJoin = 'round';
      const z = s / this.fit, lw = U.clamp(0.8 + z * 0.03, 0.9, 1.6);
      bc.strokeStyle = 'rgba(28,24,20,.55)'; bc.lineWidth = lw; bc.stroke(paths[0]);
      bc.strokeStyle = 'rgba(210,50,38,.95)'; bc.lineWidth = lw * 1.5; bc.stroke(paths[1]);
      bc.strokeStyle = 'rgba(60,40,0,.35)'; bc.lineWidth = lw * 2.6; bc.stroke(paths[2]);
      bc.strokeStyle = '#ffcc40'; bc.lineWidth = lw * 1.5; bc.stroke(paths[2]);
      // keep lines on land
      bc.setTransform(1, 0, 0, 1, 0, 0); bc.globalCompositeOperation = 'destination-in'; bc.drawImage(this.mask, 0, 0); bc.globalCompositeOperation = 'source-over';
    }
    ctx.drawImage(this.blayer, 0, 0);
  },
  get still() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } },
  // Light moving over the sea: two drifting layers of soft highlights, masked to open water.
  drawWater(ctx) {
    if (!CONFIG.map.water) return;
    const d = this.dpr, v = this.view, s = v.scale, t = performance.now() / 1000, wc = this.wlayer.getContext('2d');
    const tex = Terrain.water(), z = s / this.fit;
    if (!this._wpat || this._wctx !== wc) { this._wpat = wc.createPattern(tex, 'repeat'); this._wctx = wc; }
    wc.globalCompositeOperation = 'source-over';
    wc.setTransform(1, 0, 0, 1, 0, 0); wc.clearRect(0, 0, this.wlayer.width, this.wlayer.height);
    // pattern scale follows zoom in steps of two, cross-faded, so ripples keep a steady screen size
    const lv = Math.log2(Math.max(1, z)), l0 = Math.floor(lv), f = lv - l0;
    for (const [lvl, a] of [[l0, 1 - f], [l0 + 1, f]]) {
      if (a < 0.02) continue;
      const k = s / Math.pow(2, lvl) / 260, ph = (t * 0.018) % 1;
      for (const [dx, dy, al] of [[ph, ph * 0.6, 0.55], [-ph * 0.8, ph * 0.35, 0.45]]) {
        this._wpat.setTransform(new DOMMatrix().translate(d * v.ox, d * v.oy).scale(d * k * 256).translate(dx, dy).scale(1 / 256));
        wc.globalAlpha = a * al; wc.fillStyle = this._wpat; wc.fillRect(0, 0, this.wlayer.width, this.wlayer.height);
      }
    }
    wc.globalAlpha = 1; wc.globalCompositeOperation = 'destination-in'; wc.drawImage(this.wmask, 0, 0);
    ctx.save(); ctx.globalAlpha = 0.5; ctx.drawImage(this.wlayer, 0, 0); ctx.restore();
  },
  // Sea, terrain, land shadow: only redrawn when the view moves. Also builds the land mask, the open-water mask and the coastline layer.
  renderBase() {
    const W = this.canvas.width, H = this.canvas.height;
    for (const k of ['base', 'mask', 'tlayer', 'wlayer', 'wmask', 'coast']) {
      if (!this[k]) this[k] = document.createElement('canvas');
      if (this[k].width !== W || this[k].height !== H) { this[k].width = W; this[k].height = H; }
    }
    const ctx = this.base.getContext('2d'), T = this.T, v = this.view, d = this.dpr, s = v.scale, tx = this.terrain, z = s / this.fit;
    const Wt = (c) => c.setTransform(d * s, 0, 0, d * s, d * v.ox, d * v.oy);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = T.bg; ctx.fillRect(0, 0, W, H);
    Wt(ctx);
    // the globe drops a soft shadow on the backdrop
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.5)'; ctx.shadowBlur = 36 * d; ctx.shadowOffsetY = 10 * d; ctx.fillStyle = '#2a3a48'; ctx.fill(this.sphere); ctx.restore();
    ctx.save(); ctx.clip(this.sphere);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(tx.img, tx.x0, tx.y0, tx.w, tx.h);
    // close in, a fine grain keeps the land from looking smeared (two scales cross-faded with zoom)
    if (z > 1.6) {
      const gp = ctx.createPattern(Terrain.grain(), 'repeat'), lv = Math.log2(z), l0 = Math.floor(lv), f = lv - l0;
      ctx.save(); ctx.clip(this.land); ctx.globalCompositeOperation = 'overlay';
      for (const [lvl, a] of [[l0, 1 - f], [l0 + 1, f]]) {
        const k = 0.012 / Math.pow(2, lvl - 1);
        gp.setTransform(new DOMMatrix().scale(k / 128 * 2));
        ctx.globalAlpha = a * U.clamp((z - 1.6) / 2, 0, 1) * 0.55; ctx.fillStyle = gp; ctx.fillRect(tx.x0, tx.y0, tx.w, tx.h);
      }
      ctx.restore();
    }
    ctx.restore();
    // globe rim
    Wt(ctx); ctx.strokeStyle = T.rim; ctx.lineWidth = 1.5 / s; ctx.stroke(this.sphere);
    ctx.save(); ctx.clip(this.sphere); ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 6 / s; ctx.stroke(this.sphere); ctx.restore();
    // masks: land (for the owner overlay) and open water (for the moving light)
    const m = this.mask.getContext('2d');
    m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, W, H);
    Wt(m); m.fillStyle = '#fff'; m.fill(this.land);
    const wm = this.wmask.getContext('2d');
    wm.globalCompositeOperation = 'source-over';
    wm.setTransform(1, 0, 0, 1, 0, 0); wm.clearRect(0, 0, W, H);
    Wt(wm); wm.fillStyle = '#fff'; wm.fill(this.sphere);
    wm.setTransform(1, 0, 0, 1, 0, 0); wm.globalCompositeOperation = 'destination-out'; wm.drawImage(this.mask, 0, 0);
    // coastline: thin and crisp, a hair thicker close in, with a faint light edge on the water side
    const cc = this.coast.getContext('2d');
    cc.setTransform(1, 0, 0, 1, 0, 0); cc.clearRect(0, 0, W, H);
    Wt(cc); cc.lineJoin = 'round';
    cc.strokeStyle = 'rgba(255,255,255,.32)'; cc.lineWidth = U.clamp(0.9 + z * 0.08, 1, 2.4) * 2.4 / s; cc.stroke(this.land);
    cc.globalCompositeOperation = 'destination-out'; cc.fillStyle = '#000'; cc.fill(this.land); cc.globalCompositeOperation = 'source-over';
    cc.strokeStyle = T.coast; cc.lineWidth = U.clamp(0.7 + z * 0.05, 0.8, 1.6) / s; cc.stroke(this.land);
  },
  // Rail lines and the player's sea lanes, cached in their own layer until the view or the routes change.
  drawRoutes(ctx) {
    const S = G.S, v = this.view, d = this.dpr;
    const key = [v.scale, v.ox, v.oy, this.w, this.h, S.routesVer || 0, (S.lines || []).length, S.routes.length].join();
    if (!this.rails || this.rails.width !== this.canvas.width || this.rails.height !== this.canvas.height) {
      this.rails = this.rails || document.createElement('canvas'); this.rails.width = this.canvas.width; this.rails.height = this.canvas.height; this.railKey = null;
    }
    if (key !== this.railKey) {
      this.railKey = key;
      const rc = this.rails.getContext('2d'), z = v.scale / this.fit, P = S.player;
      rc.setTransform(1, 0, 0, 1, 0, 0); rc.clearRect(0, 0, this.rails.width, this.rails.height);
      rc.setTransform(d, 0, 0, d, 0, 0); rc.lineJoin = 'round'; rc.lineCap = 'round';
      const step = z < 1.5 ? 4 : z < 4 ? 2 : 1;
      const line = (path) => { rc.beginPath(); for (let k = 0; k < path.length; k += step) { const [x, y] = this.cellScreen(path[k]); k ? rc.lineTo(x, y) : rc.moveTo(x, y); } const [x, y] = this.cellScreen(path[path.length - 1]); rc.lineTo(x, y); };
      const rails = S.routes.filter((r) => r.rail).map((r) => r.rail).concat((S.lines || []).map((l) => l.rail));
      if (z >= 3) { // ties close in
        rc.setLineDash([0.9, 2.6]); rc.lineWidth = Math.min(5, 1.5 + z * 0.3); rc.strokeStyle = 'rgba(60,46,34,.28)';
        for (const p of rails) { line(p); rc.stroke(); }
        rc.setLineDash([]);
      }
      rc.lineWidth = z < 1.5 ? 0.6 : z < 4 ? 0.9 : 1.2; rc.strokeStyle = z < 1.5 ? 'rgba(48,40,32,.22)' : 'rgba(48,40,32,.5)';
      for (const p of rails) { line(p); rc.stroke(); }
      rc.setLineDash([2, 6]); rc.lineWidth = 1; rc.strokeStyle = 'rgba(255,255,255,.38)';
      for (const r of S.routes) { if (!r.path || (r.a !== P && r.b !== P)) continue; line(r.path); rc.stroke(); }
      rc.setLineDash([]);
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this.rails, 0, 0); ctx.restore();
  },
  // Ships and trains. Zoomed out, trade boats and trains are drawn as batched dots (and thinned if there are very many);
  // the number of routes is never limited.
  drawShips(ctx) {
    const S = G.S, z = this.view.scale / this.fit, art = G.E.shipArt, far = z < 1.8, t = performance.now();
    const traffic = [], navy = [];
    for (const sh of S.ships) (sh.kind === 'trade' || sh.kind === 'train' ? traffic : navy).push(sh);
    const pos = (sh) => { const [gx, gy] = G.shipPos(sh); return this.gridScreen(gx, gy); };
    const on = (x, y) => x > -30 && y > -30 && x < this.w + 30 && y < this.h + 30;
    const heading = (sh, x, y) => {
      if (sh.kind === 'war') return sh.dir || 0;
      const [gx2, gy2] = G.shipPos({ ...sh, pos: sh.pos + 1 }), [x2, y2] = this.gridScreen(gx2, gy2);
      const a = Math.atan2(y2 - y, x2 - x);
      // ease the heading so ships turn instead of snapping
      if (sh._a == null || !isFinite(sh._a)) sh._a = a;
      let da = a - sh._a; da = Math.atan2(Math.sin(da), Math.cos(da)); sh._a += da * 0.2;
      return sh._a;
    };
    if (far) {
      const stride = Math.max(1, Math.ceil(traffic.length / 900)), byColor = new Map();
      for (let k = 0; k < traffic.length; k += stride) {
        const sh = traffic[k], [x, y] = pos(sh); if (!on(x, y)) continue;
        const c = S.C[sh.owner].color; if (!byColor.has(c)) byColor.set(c, []); byColor.get(c).push(x, y);
      }
      for (const [c, a] of byColor) {
        ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath();
        for (let k = 0; k < a.length; k += 2) { ctx.moveTo(a[k] + 1.9, a[k + 1]); ctx.arc(a[k], a[k + 1], 1.9, 0, 7); }
        ctx.fill();
        ctx.fillStyle = c; ctx.beginPath();
        for (let k = 0; k < a.length; k += 2) { ctx.moveTo(a[k] + 1.2, a[k + 1]); ctx.arc(a[k], a[k + 1], 1.2, 0, 7); }
        ctx.fill();
      }
    } else {
      const size = U.clamp(0.7 + z * 0.09, 0.75, 2.4);
      for (const sh of traffic) {
        const [x, y] = pos(sh); if (!on(x, y)) continue;
        const a = heading(sh, x, y);
        if (sh.kind === 'train') Trains.draw(ctx, x, y, a, 2.6 * size, S.C[sh.owner].color);
        else Ships.draw(ctx, x, y, 5 * size, a, 'trade', art, S.C[sh.owner].color, false, t);
      }
    }
    const sel = typeof UI !== 'undefined' ? UI.selShip : null;
    if (sel && !sel.dead && sel.order) { // planned course of the selected warship
      ctx.save(); ctx.setLineDash([4, 6]); ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(255,214,96,.95)'; ctx.lineWidth = 2; ctx.beginPath();
      const [sx, sy] = pos(sel); ctx.moveTo(sx, sy);
      for (let k = sel.order.k; k < sel.order.path.length; k += 2) { const [px, py] = this.cellScreen(sel.order.path[k]); ctx.lineTo(px, py); }
      ctx.stroke(); ctx.restore();
    }
    for (const sh of navy) {
      const [x, y] = pos(sh); if (!on(x, y)) continue;
      const size = (sh.kind === 'war' ? 7.5 : 6) * U.clamp(0.75 + z * 0.09, 0.75, 2.4);
      if (sh === sel && !sh.dead) {
        ctx.save(); ctx.strokeStyle = 'rgba(255,214,96,.95)'; ctx.lineWidth = 2; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.arc(x, y, size * 2.1, 0, 7); ctx.stroke(); ctx.restore();
      }
      Ships.draw(ctx, x, y, size, heading(sh, x, y), sh.kind, art, S.C[sh.owner].color, sh.firing, t);
      if (sh.kind === 'boat' && z > 2.5) this.pill(ctx, U.num(sh.troops), x, y - size * 1.9, 10);
    }
  },
  // Buildings: top-down sprites in the owner's colour, sized with zoom; clean markers when far out.
  drawBuildings(ctx) {
    const S = G.S; if (!S.buildings) return;
    const z = this.view.scale / this.fit, g = G.g, d = this.dpr, now = S.time, t = performance.now();
    const art = (G.E.year || 2000) < 1900 ? 'camp' : 'jets';
    if (z > 2.5) {
      ctx.save(); ctx.setLineDash([3, 5]); ctx.lineWidth = 1;
      for (const b of S.buildings) {
        if (b.type !== 'defense') continue;
        const [x, y] = this.cellScreen(b.cell); const rr = CONFIG.buildings.defense.radius * g.cs * this.view.scale;
        if (x < -rr || y < -rr || x > this.w + rr || y > this.h + rr) continue;
        ctx.strokeStyle = S.C[b.owner].color; ctx.globalAlpha = 0.7; ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.stroke();
      }
      ctx.restore();
    }
    const far = z < 1.6, size = U.clamp(4 + z * 3.4, 12, 60);
    for (const b of S.buildings) {
      const [x, y] = this.cellScreen(b.cell);
      if (x < -size || y < -size || x > this.w + size || y > this.h + size) continue;
      const color = S.C[b.owner].color;
      if (far) { if (b.type === 'city' || b.capital) Sprites.marker(ctx, x, y, b.capital ? 2.6 : 1.8, color, b.capital); continue; }
      const sz = size * (b.type === 'city' ? 1 + 0.08 * (b.level - 1) : 0.92) * (b.capital ? 1.15 : 1);
      const sp = Sprites.building(b, color, sz, d, art), W = sp.width / d;
      ctx.drawImage(sp, x - W / 2, y - W / 2, W, W);
      if (b.type === 'factory' && z > 2.4 && !this.still) Sprites.smoke(ctx, x, y, Math.max(8, Math.round(sz / 2 / 2) * 2) , b.level, t, b.id);
      if (z > 2.2 && b.level > 1) this.pill(ctx, b.level, x + sz * 0.45, y + sz * 0.42, 9);
      if (b.hp < CONFIG.buildings.hp && z > 2) {
        const w = sz * 0.8, f = Math.max(0, b.hp) / CONFIG.buildings.hp;
        ctx.fillStyle = 'rgba(20,20,20,.45)'; ctx.fillRect(x - w / 2, y + sz * 0.6, w, 3);
        ctx.fillStyle = f > 0.5 ? '#e0a100' : '#cf4538'; ctx.fillRect(x - w / 2, y + sz * 0.6, w * f, 3);
      }
      if (b.off > now) { ctx.save(); ctx.globalAlpha = 0.65; ctx.fillStyle = '#39ff88'; for (let s = 0; s < 4; s++) ctx.fillRect(x - sz / 2 + Math.random() * sz, y - sz / 2 + Math.random() * sz, sz * 0.35, 2); ctx.restore(); }
      if (b.blockaded) { ctx.save(); ctx.strokeStyle = '#cf4538'; ctx.lineWidth = 2; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(x, y, sz * 0.62, 0, 7); ctx.stroke(); ctx.restore(); }
    }
  },
  // Under the units: softened (bombed) zones and the cyber glitch over a hacked country.
  drawWarfare(ctx) {
    const S = G.S, g = G.g, now = S.time;
    if (S.soft && S.soft.length) {
      ctx.save(); ctx.setLineDash([6, 5]); ctx.lineWidth = 2;
      for (const z of S.soft) {
        if (z.until <= now) continue;
        const [x, y] = this.cellScreen(z.cell), r = z.r * g.cs * this.view.scale;
        ctx.strokeStyle = 'rgba(207,69,56,.85)'; ctx.fillStyle = 'rgba(207,69,56,.10)';
        ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.stroke();
      }
      ctx.restore();
    }
    for (const c of S.C) {
      if (!c || !c.alive || !(c.cyberUntil > now)) continue;
      if (!c._gl || c._glT < performance.now() - 1000) { c._gl = [...c.border]; c._glT = performance.now(); }
      const cells = c._gl, n = Math.min(90, cells.length);
      for (let k = 0; k < n; k++) {
        const cell = cells[(Math.random() * cells.length) | 0], [x, y] = this.cellScreen(cell);
        if (x < 0 || y < 0 || x > this.w || y > this.h) continue;
        ctx.fillStyle = Math.random() < 0.5 ? 'rgba(57,255,136,.75)' : 'rgba(255,60,200,.65)';
        ctx.fillRect(x - 6 + Math.random() * 6, y, 4 + Math.random() * 14, 2 + Math.random() * 3);
      }
      const [lx, ly] = this.cellScreen(c.label.c);
      ctx.save(); ctx.globalAlpha = 0.85; ctx.fillStyle = '#39ff88';
      for (let k = 0; k < 6; k++) ctx.fillRect(lx - 60 + Math.random() * 120, ly - 20 + Math.random() * 40, 10 + Math.random() * 40, 2);
      ctx.restore();
    }
  },
  // Strikes in flight (era art: stones, rockets or planes; arrows, missiles or drones) and their blasts.
  drawStrikes(ctx) {
    const S = G.S; if (!S.strikes || !S.strikes.length) return;
    const z = this.view.scale / this.fit, sz = U.clamp(5 + z * 1.2, 6, 14);
    for (const s of S.strikes) {
      const [fx, fy] = this.cellScreen(s.from), [tx, ty] = this.cellScreen(s.cell), ang = Math.atan2(ty - fy, tx - fx);
      const art = G.E.wartech[s.kind][1], color = S.C[s.owner].color;
      if (!s.hit) {
        const p = Math.min(1, s.t / s.dur), n = Math.min(s.n, s.kind === 'air' ? 6 : 12);
        for (let k = 0; k < n; k++) {
          const pk = U.clamp(p - k * 0.025, 0, 1), side = (k - (n - 1) / 2) * (s.kind === 'air' ? sz * 1.6 : sz * 0.8);
          let x = fx + (tx - fx) * pk - Math.sin(ang) * side * (1 - pk * 0.6), y = fy + (ty - fy) * pk + Math.cos(ang) * side * (1 - pk * 0.6);
          if (art === 'stone' || art === 'arrow') y -= Math.sin(pk * Math.PI) * 40; // ballistic arc
          if (art === 'drone') { x += Math.sin(performance.now() / 90 + k) * 3; y += Math.cos(performance.now() / 110 + k) * 3; }
          Draw.strike(ctx, x, y, ang, s.kind === 'air' ? sz : sz * 0.6, art, color);
        }
      } else {
        const q = (s.t - s.dur) / 8, r = (8 + q * 26) * (s.kind === 'air' ? 1.4 : 1);
        ctx.save(); ctx.globalAlpha = Math.max(0, 1 - q);
        ctx.fillStyle = '#ff7a2f'; ctx.beginPath(); ctx.arc(tx, ty, r, 0, 7); ctx.fill();
        ctx.fillStyle = '#ffd34d'; ctx.beginPath(); ctx.arc(tx, ty, r * 0.5, 0, 7); ctx.fill();
        if (s.killed > 0) this.text(ctx, '−' + U.num(s.killed), tx, ty - r - 8, 14, '#9c2a1f', 'rgba(255,255,255,.95)', 700);
        ctx.restore();
      }
    }
    this.dirty = true;
  },
  // Country names: uppercase, letter-spaced, sized by the country's extent, fading in and out with zoom.
  // Bigger labels win: a label that would overlap one already placed fades out instead of piling up.
  drawLabels(ctx) {
    const S = G.S, T = this.T, g = G.g, px = g.cs * this.view.scale;
    const list = [];
    for (const c of S.C) {
      if (!c || !c.alive || !c.tiles) continue;
      const fs = U.clamp(c.label.size * px * 0.105, 0, 30);
      list.push([c, fs]);
    }
    list.sort((a, b) => (b[0].i === S.player) - (a[0].i === S.player) || b[1] - a[1]);
    const placed = [];
    for (const [c, fs] of list) {
      const [x, y0] = this.cellScreen(c.label.c), [cx, cy] = this.cellScreen(c.capital);
      const k = S.ctrl && S.ctrl[c.i];
      // capital marker
      if (fs >= 5 || c.i === S.player) this.star(ctx, cx, cy, c.i === S.player ? 5.5 : 3.6, c.i === S.player ? '#ffcd3c' : '#fff', 'rgba(30,30,30,.75)');
      const alpha = U.clamp((fs - 7) / 4, 0, 1);
      if (alpha <= 0 || x < -200 || x > this.w + 200 || y0 < -60 || y0 > this.h + 60) { if (k && k.v > 0.001) this.ctrlRing(ctx, x, y0, k.v, k.live); continue; }
      const font = `${c.i === S.player ? 700 : 600} ${fs.toFixed(1)}px ${T.labelFont}, Inter, system-ui, sans-serif`;
      const name = c.name.toUpperCase(), sp = fs * 0.16;
      ctx.font = font;
      const tw = this.spacedWidth(ctx, name, sp), th = fs * 1.85;
      let y = y0;
      // slide the label off its own capital
      if (Math.abs(cx - x) < tw / 2 + 6 && Math.abs(cy - y) < fs * 0.9) y = cy + (cy <= y ? fs * 1.15 : -fs * 1.15);
      const r = [x - tw / 2 - 3, y - fs * 0.7, x + tw / 2 + 3, y - fs * 0.7 + th];
      const hit = placed.some((q) => r[0] < q[2] && r[2] > q[0] && r[1] < q[3] && r[3] > q[1]);
      if (hit && c.i !== S.player) { if (k && k.v > 0.001) this.ctrlRing(ctx, x, y, k.v, k.live); continue; }
      placed.push(r);
      ctx.save(); ctx.globalAlpha = alpha;
      this.spaced(ctx, name, x, y, sp, T.label, T.halo, fs);
      const ts = Math.max(9, fs * 0.55);
      ctx.font = `500 ${ts.toFixed(1)}px Inter, system-ui, sans-serif`;
      this.spaced(ctx, U.num(c.troops), x, y + fs * 0.95, ts * 0.06, T.label, T.halo, ts, 0.75);
      ctx.restore();
      if (k && k.v > 0.001) this.ctrlRing(ctx, x, y - fs * 1.05 - 10, k.v, k.live);
    }
  },
  spacedWidth(ctx, s, sp) {
    const key = ctx.font + '|' + s + '|' + sp.toFixed(1); this._mw = this._mw || new Map();
    let w = this._mw.get(key); if (w != null) return w;
    w = 0; for (const ch of s) w += ctx.measureText(ch).width + sp; w -= sp;
    if (this._mw.size > 4000) this._mw.clear(); this._mw.set(key, w); return w;
  },
  // Letter-spaced text with a soft halo (drawn per letter, since canvas letterSpacing is not everywhere).
  spaced(ctx, s, x, y, sp, fill, halo, fs, inkAlpha) {
    const w = this.spacedWidth(ctx, s, sp);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2, fs * 0.24); ctx.strokeStyle = halo;
    let cx = x - w / 2; const xs = [];
    for (const ch of s) { xs.push(cx); cx += ctx.measureText(ch).width + sp; }
    let k = 0; for (const ch of s) ctx.strokeText(ch, xs[k++], y);
    ctx.fillStyle = fill; if (inkAlpha) ctx.globalAlpha *= inkAlpha;
    k = 0; for (const ch of s) ctx.fillText(ch, xs[k++], y);
    if (inkAlpha) ctx.globalAlpha /= inkAlpha;
  },
  // Small dark pill with a number (troops on a boat, building level).
  pill(ctx, s, x, y, size) {
    s = String(s); ctx.font = `600 ${size}px Inter, system-ui, sans-serif`;
    const w = ctx.measureText(s).width + size * 0.9, h = size * 1.45;
    ctx.fillStyle = 'rgba(22,26,32,.82)'; ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); else ctx.rect(x - w / 2, y - h / 2, w, h);
    ctx.fill(); ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(s, x, y + 0.5);
  },
  // Control % ring above an enemy: gold arc, full and pulsing at 100% (Annex ready); grey while it fades after peace.
  ctrlRing(ctx, x, y, v, live) {
    const r = 11, full = live && v >= 0.999, t = performance.now() / 1000;
    ctx.save();
    ctx.lineWidth = 7; ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(30,34,40,.35)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
    ctx.strokeStyle = !live ? '#8b919a' : '#e0a100'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + v * Math.PI * 2); ctx.stroke();
    if (full) {
      ctx.fillStyle = '#e0a100'; ctx.beginPath(); ctx.arc(x, y, r - 3 + Math.sin(t * 6) * 1.2, 0, 7); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); // tiny crown
      ctx.moveTo(x - 5, y + 3); ctx.lineTo(x - 5, y - 3); ctx.lineTo(x - 2.5, y); ctx.lineTo(x, y - 4); ctx.lineTo(x + 2.5, y); ctx.lineTo(x + 5, y - 3); ctx.lineTo(x + 5, y + 3); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  },
  text(ctx, s, x, y, size, fill, halo, weight) {
    ctx.font = `${weight || 600} ${size}px Inter, system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(2.5, size * 0.22); ctx.strokeStyle = halo; ctx.strokeText(s, x, y);
    ctx.fillStyle = fill; ctx.fillText(s, x, y);
  },
  star(ctx, x, y, r, fill, stroke) {
    ctx.beginPath();
    for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? r * 0.45 : r; ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); }
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = stroke; ctx.stroke();
  },
};

// Small canvas drawings for map animations and buildings.
const Draw = {
  strike(ctx, x, y, ang, s, art, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(20,20,20,.85)'; ctx.lineWidth = Math.max(1, s * 0.15); ctx.fillStyle = color;
    ctx.beginPath();
    if (art === 'plane') { ctx.moveTo(s, 0); ctx.lineTo(-s * 0.6, -s * 0.15); ctx.lineTo(-s * 0.2, -s * 0.9); ctx.lineTo(-s * 0.45, -s * 0.9); ctx.lineTo(-s * 0.8, -s * 0.15); ctx.lineTo(-s, -s * 0.15); ctx.lineTo(-s * 1.1, -s * 0.45); ctx.lineTo(-s * 1.2, 0); ctx.lineTo(-s * 1.1, s * 0.45); ctx.lineTo(-s, s * 0.15); ctx.lineTo(-s * 0.8, s * 0.15); ctx.lineTo(-s * 0.45, s * 0.9); ctx.lineTo(-s * 0.2, s * 0.9); ctx.lineTo(-s * 0.6, s * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else if (art === 'stone') { ctx.fillStyle = '#ff9a3c'; ctx.moveTo(-s * 1.6, 0); ctx.lineTo(-s * 0.3, -s * 0.35); ctx.lineTo(-s * 0.3, s * 0.35); ctx.fill(); ctx.beginPath(); ctx.fillStyle = '#5a4a3a'; ctx.arc(0, 0, s * 0.45, 0, 7); ctx.fill(); ctx.stroke(); }
    else if (art === 'rocket') { ctx.fillStyle = '#ffcf4a'; ctx.moveTo(-s * 1.8, 0); ctx.lineTo(-s * 0.6, -s * 0.25); ctx.lineTo(-s * 0.6, s * 0.25); ctx.fill(); ctx.beginPath(); ctx.fillStyle = color; ctx.rect(-s * 0.6, -s * 0.18, s * 1.3, s * 0.36); ctx.fill(); ctx.stroke(); }
    else if (art === 'arrow') { ctx.moveTo(-s, 0); ctx.lineTo(s, 0); ctx.moveTo(s * 0.5, -s * 0.35); ctx.lineTo(s, 0); ctx.lineTo(s * 0.5, s * 0.35); ctx.strokeStyle = '#3b2f22'; ctx.lineWidth = Math.max(1.2, s * 0.2); ctx.stroke(); }
    else if (art === 'missile') { ctx.fillStyle = '#ff9a3c'; ctx.moveTo(-s * 1.5, 0); ctx.lineTo(-s * 0.7, -s * 0.2); ctx.lineTo(-s * 0.7, s * 0.2); ctx.fill(); ctx.beginPath(); ctx.fillStyle = '#d9dde2'; ctx.moveTo(s, 0); ctx.lineTo(s * 0.5, -s * 0.2); ctx.lineTo(-s * 0.7, -s * 0.2); ctx.lineTo(-s * 0.7, s * 0.2); ctx.lineTo(s * 0.5, s * 0.2); ctx.closePath(); ctx.fill(); ctx.stroke(); }
    else { ctx.rotate(-ang); ctx.moveTo(-s, -s); ctx.lineTo(s, s); ctx.moveTo(s, -s); ctx.lineTo(-s, s); ctx.stroke(); ctx.fillStyle = color; for (const [a, b] of [[-s, -s], [s, s], [s, -s], [-s, s]]) { ctx.beginPath(); ctx.arc(a, b, s * 0.4, 0, 7); ctx.fill(); ctx.stroke(); } }
    ctx.restore();
  },
  flag(ctx, x, y, s, color, width, t) {
    const w = s * Math.max(0.08, width), h = s * 0.62, wave = Math.sin(t / 120) * s * 0.06;
    ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, s * 0.09); ctx.strokeStyle = '#3b2f22';
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - s * 1.25); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y - s * 1.2);
    ctx.quadraticCurveTo(x + w * 0.5, y - s * 1.2 - wave, x + w, y - s * 1.2 + wave * 0.5);
    ctx.lineTo(x + w, y - s * 1.2 + h + wave * 0.5);
    ctx.quadraticCurveTo(x + w * 0.5, y - s * 1.2 + h - wave, x, y - s * 1.2 + h);
    ctx.closePath();
    ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = Math.max(1.5, s * 0.06); ctx.strokeStyle = 'rgba(30,25,20,.75)'; ctx.stroke();
  },
  coin(ctx, x, y, r) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = '#f2c230'; ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.16); ctx.strokeStyle = '#9a6b00'; ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r * 0.6, 0, 7); ctx.strokeStyle = 'rgba(154,107,0,.6)'; ctx.lineWidth = Math.max(1, r * 0.1); ctx.stroke();
  },
  coins(ctx, x, y, p) {
    for (let k = 0; k < 6; k++) {
      const a = -Math.PI / 2 + (k - 2.5) * 0.45, d = 20 + p * 46;
      this.coin(ctx, x + Math.cos(a) * d, y - 20 + Math.sin(a) * d + p * p * 40, 6);
    }
  },
  swords(ctx, x, y, s) {
    ctx.lineCap = 'round'; ctx.strokeStyle = '#2b2722'; ctx.lineWidth = Math.max(2, s * 0.22);
    ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke();
  },
  badge(ctx, x, y, r, color, mark) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineCap = 'round'; ctx.lineWidth = Math.max(2, r * 0.22);
    const k = r * 0.45;
    ctx.beginPath();
    if (mark === 'x') { ctx.moveTo(x - k, y - k); ctx.lineTo(x + k, y + k); ctx.moveTo(x + k, y - k); ctx.lineTo(x - k, y + k); }
    else if (mark === 'plus') { ctx.moveTo(x - k, y); ctx.lineTo(x + k, y); ctx.moveTo(x, y - k); ctx.lineTo(x, y + k); }
    else if (mark === 'minus') { ctx.moveTo(x - k * 1.3, y); ctx.lineTo(x + k * 1.3, y); }
    else if (mark === 'arrow') { ctx.moveTo(x - k, y); ctx.lineTo(x + k, y); ctx.moveTo(x + k * 0.2, y - k * 0.8); ctx.lineTo(x + k, y); ctx.lineTo(x + k * 0.2, y + k * 0.8); }
    ctx.stroke();
  },
};


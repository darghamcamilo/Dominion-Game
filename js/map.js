// Map: vector coastlines + a territory raster (one pixel per tile), ships, labels, event animations. Smooth zoom/pan, mouse and touch input.
const MapView = {
  canvas: null, ctx: null, dpr: 1, w: 0, h: 0, fit: 1,
  view: { scale: 1, ox: 0, oy: 0 }, goal: null, dirty: true,
  onGesture: null, onPan: null,
  THEMES: {
    parchment: { bg: '#2a2219', oceanA: '#c4d6c8', oceanB: '#9ebfb2', wave: 'rgba(70,100,90,.16)', rim: '#4b3c2b', outline: '#4a3a29',
      shadow: 'rgba(58,40,20,.35)', label: '#2f2418', halo: 'rgba(250,242,222,.92)', grat: 'rgba(80,90,70,.16)', land: '#eee3c8', dot: 'rgba(120,100,70,.28)' },
    sepia: { bg: '#23201c', oceanA: '#bfd1d4', oceanB: '#8fb0b9', wave: 'rgba(50,80,90,.15)', rim: '#3c3833', outline: '#36322c',
      shadow: 'rgba(30,25,20,.35)', label: '#25211c', halo: 'rgba(248,244,236,.92)', grat: 'rgba(60,70,75,.15)', land: '#e9e2d2', dot: 'rgba(90,80,60,.25)' },
    cold: { bg: '#1b2129', oceanA: '#9cc3dc', oceanB: '#6797bb', wave: 'rgba(30,60,90,.15)', rim: '#24303c', outline: '#26313c',
      shadow: 'rgba(15,25,35,.4)', label: '#1b2530', halo: 'rgba(245,249,252,.92)', grat: 'rgba(40,70,100,.14)', land: '#e6e6df', dot: 'rgba(70,70,70,.25)' },
    modern: { bg: '#18202a', oceanA: '#8cc4e8', oceanB: '#4f8fc6', wave: 'rgba(20,60,110,.14)', rim: '#1d2a38', outline: '#1f2b37',
      shadow: 'rgba(10,25,45,.4)', label: '#18212b', halo: 'rgba(255,255,255,.94)', grat: 'rgba(30,70,120,.13)', land: '#ebe8e0', dot: 'rgba(70,70,70,.25)' },
  },
  get T() { return this.css || this.THEMES[(G.E && G.E.theme) || 'modern']; },
  // Map colours come from css/theme.css (the design system); the THEMES table above is only the fallback.
  readTheme() {
    const cs = getComputedStyle(document.body), v = (k) => cs.getPropertyValue(k).trim();
    if (!v('--map-deep')) { this.css = null; return; }
    const rgb = (s) => { const c = document.createElement('canvas').getContext('2d'); c.fillStyle = s; const h = c.fillStyle; if (h[0] === '#') return [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255); const m = h.match(/[\d.]+/g); return m.slice(0, 3).map((x) => +x / 255); };
    const base = this.THEMES[(G.E && G.E.theme) || 'modern'];
    this.css = { ...base, bg: v('--map-bg'), outline: v('--map-coast'), label: v('--map-label'), halo: v('--map-halo'), grat: v('--map-grat'), rim: v('--map-rim'), font: v('--map-font') };
    this.gl = { bg: rgb(v('--map-bg')), deep: rgb(v('--map-deep')), mid: rgb(v('--map-mid')), shallow: rgb(v('--map-shallow')), ink: rgb(v('--map-ink')),
      overlay: parseFloat(v('--map-overlay')) || 0.42, sepia: parseFloat(v('--map-sepia')) || 0 };
  },

  init(canvas) {
    this.canvas = canvas; this.ctx = canvas.getContext('2d');
    if (typeof MapGL !== 'undefined' && !/[?&]nogl\b/.test(location.search)) MapGL.init();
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

  // Build vector paths and the territory raster for the current era.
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
    const gr = new Path2D();
    for (let lon = -150; lon <= 150; lon += 30) for (let lat = -80; lat <= 80; lat += 2) { const [x, y] = U.proj(lon, lat); lat === -80 ? gr.moveTo(x, y) : gr.lineTo(x, y); }
    for (let lat = -60; lat <= 60; lat += 30) for (let lon = -180; lon <= 180; lon += 3) { const [x, y] = U.proj(lon, lat); lon === -180 ? gr.moveTo(x, y) : gr.lineTo(x, y); }
    this.grat = gr;
    this.terr = document.createElement('canvas'); this.terr.width = g.cols; this.terr.height = g.rows;
    this.tctx = this.terr.getContext('2d');
    this.img = this.tctx.createImageData(g.cols, g.rows);
    this.wave = null; this.dots = null; this.baseKey = null;
    this.readTheme();
    if (typeof MapGL !== 'undefined' && MapGL.ok) MapGL.build(g);
    this.dirty = true;
  },
  smoothRing(p, pts) {
    const n = pts.length; if (n < 3) return;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]); p.moveTo(m[0], m[1]);
    for (let i = 0; i < n; i++) { const a = pts[i], mm = mid(a, pts[(i + 1) % n]); p.quadraticCurveTo(a[0], a[1], mm[0], mm[1]); }
    p.closePath();
  },

  // ---------------------------------------------------------------- territory raster
  paintCell(c) {
    const S = G.S, own = S.owner, o = own[c], d = this.img.data, k = c * 4, g = G.g;
    if (o <= 0) { d[k + 3] = 0; return; }
    const col = S.C[o].rgb;
    let edge = false, other = 0;
    const cols = g.cols, i = c % cols;
    const chk = (n) => { const x = own[n]; if (x >= 0 && x !== o) { edge = true; other = x; } };
    if (i > 0) chk(c - 1); if (i < cols - 1) chk(c + 1); if (c >= cols) chk(c - cols); if (c < g.N - cols) chk(c + cols);
    if (edge && o === S.player) { d[k] = 255; d[k + 1] = 205; d[k + 2] = 60; d[k + 3] = 255; return; }
    const f = edge ? (other > 0 && G.rel(o, other).war ? 0.5 : 0.68) : 1;
    d[k] = col[0] * f; d[k + 1] = col[1] * f; d[k + 2] = col[2] * f; d[k + 3] = 255;
  },
  repaint() {
    if (!this.img || !G.S) return;
    for (let c = 0; c < G.g.N; c++) this.paintCell(c);
    this.box = [0, 0, G.g.cols - 1, G.g.rows - 1];
    if (typeof MapGL !== 'undefined' && MapGL.ok) MapGL.repaint();
    this.dirty = true;
  },
  touch(c) {
    if (!this.img) return;
    const g = G.g;
    if (typeof MapGL !== 'undefined' && MapGL.ok) { MapGL.touch(c); this.dirty = true; return; }
    this.paintCell(c);
    Grid.each4(g, c, (n) => this.paintCell(n));
    const i = c % g.cols, j = (c / g.cols) | 0, b = this.box;
    if (!b) this.box = [i - 1, j - 1, i + 1, j + 1];
    else { b[0] = Math.min(b[0], i - 1); b[1] = Math.min(b[1], j - 1); b[2] = Math.max(b[2], i + 1); b[3] = Math.max(b[3], j + 1); }
    this.dirty = true;
  },
  flush() {
    const b = this.box; if (!b) return;
    const g = G.g, x = Math.max(0, b[0]), y = Math.max(0, b[1]);
    this.tctx.putImageData(this.img, 0, 0, x, y, Math.min(g.cols - 1, b[2]) - x + 1, Math.min(g.rows - 1, b[3]) - y + 1);
    this.box = null;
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
  // Camera motion is time based (same feel at 30 or 144 fps): exponential ease toward the goal, and a fling after a fast drag.
  animate() {
    const now = performance.now(), dt = Math.min(34, now - (this.lastAnim || now)); this.lastAnim = now;
    const f = this.fling;
    if (f) {
      const decay = Math.exp(-dt / 260);
      this.view.ox += f.vx * dt; this.view.oy += f.vy * dt; this.clamp(this.view);
      f.vx *= decay; f.vy *= decay; this.dirty = true;
      if (Math.hypot(f.vx, f.vy) < 0.02) this.fling = null;
    }
    if (!this.goal) return;
    const v = this.view, t = this.goal, k = 1 - Math.exp(-dt / 85);
    v.scale += (t.scale - v.scale) * k; v.ox += (t.ox - v.ox) * k; v.oy += (t.oy - v.oy) * k;
    if (Math.abs(t.scale - v.scale) < t.scale * 0.001 && Math.abs(t.ox - v.ox) < 0.4 && Math.abs(t.oy - v.oy) < 0.4) { this.view = { ...t }; this.goal = null; }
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
      this.fling = null;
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
      if (press.moved) {
        this.view.ox = press.ox + dx; this.view.oy = press.oy + dy; this.clamp(this.view); this.goal = null; this.fling = null; this.dirty = true; c.style.cursor = 'grabbing';
        const t = performance.now(); press.trail = (press.trail || []).filter((q) => t - q[2] < 120); press.trail.push([x, y, t]);
      }
    });
    const up = (e, cancelled) => {
      active.delete(e.pointerId);
      if (!press || press.id !== e.pointerId) return;
      const p = press; press = null; clearTimeout(p.timer); c.style.cursor = '';
      if (p.moved && !cancelled && p.trail && p.trail.length > 1) { // let the map glide on after a quick drag
        const a = p.trail[0], b = p.trail[p.trail.length - 1], dt = b[2] - a[2];
        if (dt > 8 && performance.now() - b[2] < 120) { const vx = (b[0] - a[0]) / dt, vy = (b[1] - a[1]) / dt; if (Math.hypot(vx, vy) > 0.25) { this.fling = { vx, vy }; this.lastAnim = performance.now(); } }
      }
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
  getWave(cx) {
    if (this.wave) return this.wave;
    const T = this.T, p = document.createElement('canvas'); p.width = 64; p.height = 36;
    const x = p.getContext('2d'); x.strokeStyle = T.wave; x.lineWidth = 1.4; x.lineCap = 'round';
    for (const [ox, oy] of [[6, 10], [38, 28]]) { x.beginPath(); x.moveTo(ox, oy); x.quadraticCurveTo(ox + 5, oy - 4, ox + 10, oy); x.quadraticCurveTo(ox + 15, oy + 4, ox + 20, oy); x.stroke(); }
    return (this.wave = cx.createPattern(p, 'repeat'));
  },
  getDots(cx) {
    if (this.dots) return this.dots;
    const p = document.createElement('canvas'); p.width = 10; p.height = 10;
    const x = p.getContext('2d'); x.fillStyle = this.T.dot; x.beginPath(); x.arc(3, 3, 1, 0, 7); x.arc(8, 8, 1, 0, 7); x.fill();
    return (this.dots = cx.createPattern(p, 'repeat'));
  },
  draw() {
    if (!G.S || !this.land) return;
    this.animate();
    this.flush();
    const ctx = this.ctx, v = this.view, d = this.dpr, s = v.scale, g = G.g;
    const key = [s, v.ox, v.oy, this.w, this.h, d, G.eraId].join();
    const gl = typeof MapGL !== 'undefined' && MapGL.ok;
    if (gl) {
      // WebGL draws ocean, terrain and territory underneath; this canvas only adds coastline, grid lines and everything on top
      MapGL.render(v, this.w, this.h, d, this.gl, performance.now() / 1000);
      if (key !== this.baseKey) { this.renderOverlay(); this.baseKey = key; }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      ctx.drawImage(this.base, 0, 0);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      this.drawLayers(ctx);
      this.dirty = true; // water moves every frame
      return;
    }
    if (key !== this.baseKey) { this.renderBase(); this.baseKey = key; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.base, 0, 0);
    // territory raster, cut to the coastline with the cached land mask
    const tc = this.tlayer.getContext('2d');
    tc.globalCompositeOperation = 'source-over';
    tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, this.tlayer.width, this.tlayer.height);
    tc.setTransform(d * s, 0, 0, d * s, d * v.ox, d * v.oy);
    tc.imageSmoothingEnabled = s / this.fit < 6;
    tc.drawImage(this.terr, g.x0, g.y0, g.cols * g.cs, g.rows * g.cs);
    tc.setTransform(1, 0, 0, 1, 0, 0);
    tc.globalCompositeOperation = 'destination-in';
    tc.drawImage(this.mask, 0, 0);
    ctx.drawImage(this.tlayer, 0, 0);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    this.drawLayers(ctx);
    this.dirty = false;
  },
  drawLayers(ctx) {
    this.drawRoutes(ctx);
    this.drawWarfare(ctx);
    this.drawBuildings(ctx);
    this.drawShips(ctx);
    this.drawStrikes(ctx);
    this.drawLabels(ctx);
    this.drawEffects(ctx);
    if (typeof UI !== 'undefined' && Main.mode === 'game') UI.follow();
  },
  // Vehicles turn smoothly toward their heading instead of snapping (about a quarter of the way each frame).
  turn(sh, ang) {
    if (sh._a == null) { sh._a = ang; return ang; }
    let d = ang - sh._a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    sh._a += d * 0.18; return sh._a;
  },
  // Angle that turns a port sprite's docks toward the nearest water.
  seaAngle(cell) {
    const g = G.g, ci = cell % g.cols, cj = (cell / g.cols) | 0; let sx = 0, sy = 0;
    for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) { const c = (cj + dj) * g.cols + ci + di; if (c >= 0 && c < g.N && g.region[c] < 0) { sx += di; sy += dj; } }
    return sx || sy ? Math.atan2(sy, sx) - Math.PI / 2 : 0;
  },
  // WebGL mode: transparent layer with the crisp coastline, faint graticule and the globe rim, cached per view.
  renderOverlay() {
    const W = this.canvas.width, H = this.canvas.height;
    if (!this.base) this.base = document.createElement('canvas');
    if (this.base.width !== W || this.base.height !== H) { this.base.width = W; this.base.height = H; }
    const ctx = this.base.getContext('2d'), T = this.T, v = this.view, d = this.dpr, s = v.scale, z = s / this.fit;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.setTransform(d * s, 0, 0, d * s, d * v.ox, d * v.oy);
    ctx.save(); ctx.clip(this.sphere);
    ctx.strokeStyle = T.grat; ctx.lineWidth = 1 / s; ctx.stroke(this.grat);
    ctx.restore();
    // coastline: stroke twice as wide, then cut the land out, so only the seaward half stays (no internal region lines)
    ctx.lineJoin = 'round';
    ctx.strokeStyle = T.outline; ctx.lineWidth = 2 * U.clamp(0.6 + z * 0.1, 0.7, 1.4) / s; ctx.stroke(this.land);
    ctx.globalCompositeOperation = 'destination-out'; ctx.fill(this.land); ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = T.rim; ctx.lineWidth = 1.5 / s; ctx.stroke(this.sphere);
  },
  // Ocean, coasts and empty land: only redrawn when the view moves.
  renderBase() {
    const W = this.canvas.width, H = this.canvas.height;
    for (const k of ['base', 'mask', 'tlayer']) {
      if (!this[k]) this[k] = document.createElement('canvas');
      if (this[k].width !== W || this[k].height !== H) { this[k].width = W; this[k].height = H; }
    }
    const ctx = this.base.getContext('2d'), T = this.T, v = this.view, d = this.dpr, s = v.scale;
    const Wt = () => ctx.setTransform(d * s, 0, 0, d * s, d * v.ox, d * v.oy);
    const Sx = () => ctx.setTransform(d, 0, 0, d, 0, 0);
    Sx(); ctx.fillStyle = T.bg; ctx.fillRect(0, 0, this.w, this.h);
    Wt();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 30 * d; ctx.shadowOffsetY = 8 * d;
    const grad = ctx.createLinearGradient(0, -1.4, 0, 1.4); grad.addColorStop(0, T.oceanA); grad.addColorStop(1, T.oceanB);
    ctx.fillStyle = grad; ctx.fill(this.sphere);
    ctx.restore();
    ctx.save(); ctx.clip(this.sphere);
    Sx(); ctx.fillStyle = this.getWave(ctx); ctx.fillRect(0, 0, this.w, this.h); Wt();
    ctx.strokeStyle = T.grat; ctx.lineWidth = 1 / s; ctx.stroke(this.grat);
    ctx.save(); ctx.translate(0, 3 / s); ctx.fillStyle = T.shadow; ctx.fill(this.land); ctx.restore();
    ctx.strokeStyle = T.outline; ctx.lineWidth = 2.6 / s; ctx.lineJoin = 'round'; ctx.stroke(this.land);
    ctx.fillStyle = T.land; ctx.fill(this.land);
    const pat = this.getDots(ctx); pat.setTransform(new DOMMatrix().scale(1 / s)); ctx.fillStyle = pat; ctx.fill(this.land);
    ctx.restore();
    Wt(); ctx.strokeStyle = T.rim; ctx.lineWidth = 2.5 / s; ctx.stroke(this.sphere);
    const m = this.mask.getContext('2d');
    m.setTransform(1, 0, 0, 1, 0, 0); m.clearRect(0, 0, this.mask.width, this.mask.height);
    m.setTransform(d * s, 0, 0, d * s, d * v.ox, d * v.oy); m.fillStyle = '#fff'; m.fill(this.land);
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
      // track: faint hairline when far, a dark rail with light sleepers when close
      if (z >= 2) {
        rc.lineWidth = Math.min(7, 2.5 + z * 0.5); rc.strokeStyle = 'rgba(40,30,20,.28)';
        for (const p of rails) { line(p); rc.stroke(); }
        rc.setLineDash([1, 3]); rc.lineWidth = Math.min(6, 2 + z * 0.45); rc.strokeStyle = 'rgba(235,225,205,.5)';
        for (const p of rails) { line(p); rc.stroke(); }
        rc.setLineDash([]);
      }
      rc.lineWidth = z < 2 ? 0.7 : 1.1; rc.strokeStyle = z < 2 ? 'rgba(40,30,20,.22)' : 'rgba(45,35,25,.75)';
      for (const p of rails) { line(p); rc.stroke(); }
      rc.setLineDash([3, 5]); rc.lineWidth = 1.2; rc.strokeStyle = 'rgba(255,255,255,.45)';
      for (const r of S.routes) { if (!r.path || (r.a !== P && r.b !== P)) continue; line(r.path); rc.stroke(); }
      rc.setLineDash([]);
    }
    ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(this.rails, 0, 0); ctx.restore();
  },
  // Ships and trains. Zoomed out, trade boats and trains are drawn as batched dots (and thinned if there are very many);
  // the number of routes is never limited.
  drawShips(ctx) {
    const S = G.S, z = this.view.scale / this.fit, art = G.E.shipArt, far = z < 1.8;
    const traffic = [], navy = [];
    for (const sh of S.ships) (sh.kind === 'trade' || sh.kind === 'train' ? traffic : navy).push(sh);
    const pos = (sh) => { const [gx, gy] = G.shipPos(sh); return this.gridScreen(gx, gy); };
    const on = (x, y) => x > -20 && y > -20 && x < this.w + 20 && y < this.h + 20;
    if (far) {
      const stride = Math.max(1, Math.ceil(traffic.length / 900)), byColor = new Map();
      for (let k = 0; k < traffic.length; k += stride) {
        const sh = traffic[k], [x, y] = pos(sh); if (!on(x, y)) continue;
        const c = S.C[sh.owner].color; if (!byColor.has(c)) byColor.set(c, []); byColor.get(c).push(x, y, sh.kind === 'train');
      }
      ctx.lineWidth = 0.8; ctx.strokeStyle = 'rgba(20,20,20,.7)';
      for (const [c, a] of byColor) {
        ctx.fillStyle = c; ctx.beginPath();
        for (let k = 0; k < a.length; k += 3) a[k + 2] ? ctx.rect(a[k] - 2.2, a[k + 1] - 1.3, 4.4, 2.6) : ctx.rect(a[k] - 1.6, a[k + 1] - 1.6, 3.2, 3.2);
        ctx.fill(); ctx.stroke();
      }
    } else {
      for (const sh of traffic) {
        const [x, y] = pos(sh); if (!on(x, y)) continue;
        const [gx2, gy2] = G.shipPos({ ...sh, pos: sh.pos + 1 }), [x2, y2] = this.gridScreen(gx2, gy2);
        const size = U.clamp(0.75 + z * 0.08, 0.75, 2.2);
        const ang = this.turn(sh, Math.atan2(y2 - y, x2 - x));
        if (sh.kind === 'train') Sprites.train(ctx, x, y, ang, 3.6 * size, S.C[sh.owner].color);
        else Sprites.ship(ctx, x, y, ang, 5.5 * size, 'trade', art, S.C[sh.owner].color, false);
      }
    }
    const sel = typeof UI !== 'undefined' ? UI.selShip : null;
    if (sel && !sel.dead && sel.order) { // planned course of the selected warship
      ctx.save(); ctx.setLineDash([5, 5]); ctx.strokeStyle = 'rgba(255,211,77,.9)'; ctx.lineWidth = 2; ctx.beginPath();
      const [sx, sy] = pos(sel); ctx.moveTo(sx, sy);
      for (let k = sel.order.k; k < sel.order.path.length; k += 2) { const [px, py] = this.cellScreen(sel.order.path[k]); ctx.lineTo(px, py); }
      ctx.stroke(); ctx.restore();
    }
    for (const sh of navy) {
      const [x, y] = pos(sh); if (!on(x, y)) continue;
      if (sh === sel && !sh.dead) { ctx.save(); ctx.strokeStyle = '#ffd34d'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(x, y, 16, 0, 7); ctx.stroke(); ctx.restore(); }
      let ang = 0;
      if (sh.kind === 'war') ang = sh.dir || 0;
      else { const [gx, gy] = G.shipPos(sh), [nx, ny] = G.shipPos({ ...sh, pos: sh.pos + 1 }); ang = Math.atan2(ny - gy, nx - gx); }
      ang = this.turn(sh, ang);
      const size = (sh.kind === 'war' ? 8 : 7) * U.clamp(0.75 + z * 0.08, 0.75, 2.2);
      const bob = Math.sin(performance.now() / 700 + (sh.id || sh.x || 0) * 3.1) * 0.06; // ships roll a little at sea
      Sprites.ship(ctx, x, y, ang + bob * 0.5, size, sh.kind, art, S.C[sh.owner].color, sh.firing, 0, sh.kind !== 'war' || !!sh.order || sh.hold == null);
      if (sh.kind === 'boat' && z > 2.5) this.text(ctx, U.num(sh.troops), x, y - size * 1.3, 10, '#fff', 'rgba(0,0,0,.6)', 600);
    }
  },
  // Buildings: round icons in the owner's colour, sized with zoom; level badge and defence radius when zoomed in.
  drawBuildings(ctx) {
    const S = G.S; if (!S.buildings) return;
    const z = this.view.scale / this.fit, r = U.clamp(3.2 + z * 1.5, 4.5, 13), g = G.g;
    if (z > 2.5) {
      ctx.save(); ctx.setLineDash([4, 4]); ctx.lineWidth = 1.2;
      for (const b of S.buildings) {
        if (b.type !== 'defense') continue;
        const [x, y] = this.cellScreen(b.cell); const rr = CONFIG.buildings.defense.radius * g.cs * this.view.scale;
        if (x < -rr || y < -rr || x > this.w + rr || y > this.h + rr) continue;
        ctx.strokeStyle = S.C[b.owner].color; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(x, y, rr, 0, 7); ctx.stroke();
      }
      ctx.restore();
    }
    const now = S.time, t = performance.now() / 1000, d = U.clamp(9 + z * 3.6, 13, 84);
    for (const b of S.buildings) {
      const [x, y] = this.cellScreen(b.cell);
      if (x < -d || y < -d || x > this.w + d || y > this.h + d) continue;
      // far out only capitals, then cities and ports; every building once you zoom in (keeps the world view readable)
      if (z < 1.35 ? !b.capital : z < 2.1 ? b.type !== 'city' && b.type !== 'port' : false) continue;
      if (b.type === 'port' && b.ang == null) b.ang = this.seaAngle(b.cell);
      const dd = d * (b.type === 'city' ? 1 + Math.min(b.level, 5) * 0.06 : 1) * (b.capital ? 1.12 : 1);
      if (dd < 21) { // far out a detailed sprite is just a speck: a clean owner-coloured marker reads better
        const r = dd * (b.type === 'city' ? 0.3 : 0.24);
        ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.arc(x + 0.6, y + 1.1, r + 1.2, 0, 7); ctx.fill();
        ctx.fillStyle = S.C[b.owner].color; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
        ctx.lineWidth = 1.3; ctx.strokeStyle = 'rgba(255,255,255,.95)'; ctx.stroke();
        if (b.capital) { ctx.fillStyle = '#f2c94c'; ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, 7); ctx.fill(); }
        continue;
      }
      Sprites.building(ctx, x, y, dd, { ...b, off: b.off > now }, S.C[b.owner].color, t, z);
      if (b.level > 1 && z > 2.2) { // level pip
        const px = x + dd * 0.42, py = y + dd * 0.42, pr = Math.max(6, dd * 0.13);
        ctx.fillStyle = '#1d232b'; ctx.beginPath(); ctx.arc(px, py, pr, 0, 7); ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.font = `700 ${pr * 1.15}px ${this.T.font || 'Inter, sans-serif'}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(b.level, px, py + 0.5);
      }
      if (b.off > now) { ctx.save(); ctx.globalAlpha = 0.7; ctx.fillStyle = '#39ff88'; for (let k = 0; k < 4; k++) ctx.fillRect(x - dd / 2 + Math.random() * dd, y - dd / 2 + Math.random() * dd, dd * 0.35, 2); ctx.restore(); }
      if (b.blockaded) { ctx.save(); ctx.strokeStyle = '#c8412f'; ctx.lineWidth = 2.5; ctx.setLineDash([4, 3]); ctx.beginPath(); ctx.arc(x, y, dd * 0.68, 0, 7); ctx.stroke(); ctx.restore(); }
      if (b.hp < CONFIG.buildings.hp && z > 2) {
        const bw = dd * 0.8; ctx.fillStyle = 'rgba(20,20,20,.55)'; ctx.fillRect(x - bw / 2, y + dd * 0.66, bw, 4);
        ctx.fillStyle = b.hp > 50 ? '#2f8f53' : '#c8412f'; ctx.fillRect(x - bw / 2, y + dd * 0.66, bw * Math.max(0, b.hp) / CONFIG.buildings.hp, 4);
      }
    }
    if (typeof UI !== 'undefined' && UI.placing && UI.placing !== 'warship') {
      // placement hint: highlight your own spots that are free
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
  // Country names: size follows the country's on-screen size smoothly, fades in and out, and a smaller label that
  // would overlap a bigger one is hidden (with a short fade, so nothing pops). The player's own label always wins.
  drawLabels(ctx) {
    const S = G.S, T = this.T, g = G.g, px = g.cs * this.view.scale, font = T.font || 'Inter, system-ui, sans-serif';
    const list = [];
    for (const c of S.C) {
      if (!c || !c.alive || !c.tiles) continue;
      const [x, y] = this.cellScreen(c.label.c);
      const fs = Math.min(30, c.label.size * px * 0.13);
      const k = S.ctrl && S.ctrl[c.i];
      if (k && k.v > 0.001) this.ctrlRing(ctx, x, y - (fs >= 9 ? fs * 0.9 + 16 : 0), k.v, k.live);
      if (fs < 7 || x < -200 || x > this.w + 200 || y < -60 || y > this.h + 60) { c.labA = 0; continue; }
      list.push({ c, x, y, fs, pri: (c.i === S.player ? 1e9 : 0) + fs });
    }
    list.sort((a, b) => b.pri - a.pri);
    const placed = [], z = this.view.scale / this.fit;
    if (z > 1.6 && S.buildings) { // building sprites are obstacles too: a label slides off a city instead of covering it
      const d = U.clamp(9 + z * 3.6, 13, 84) * 0.45;
      for (const b of S.buildings) { if (b.type !== 'city') continue; const [bx, by] = this.cellScreen(b.cell); if (bx > -d && by > -d && bx < this.w + d && by < this.h + d) placed.push([bx - d, by - d, bx + d, by + d, 1]); }
    }
    ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const L of list) {
      const { c, x, y, fs } = L, name = c.name.toUpperCase(), sp = fs * 0.1;
      ctx.font = `700 ${fs}px ${font}`;
      if ('letterSpacing' in ctx) ctx.letterSpacing = sp + 'px';
      const w = ctx.measureText(name).width;
      const boxAt = (dy) => [x - w / 2 - 4, y + dy - fs * 0.75, x + w / 2 + 4, y + dy + fs * 1.25];
      const over = (box, all) => placed.some((b) => (all || !b[4]) && box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
      // try the label's own spot, then just below or above a city in the way; only other labels hide it
      let dy = 0;
      for (const t of [0, fs * 1.6, -fs * 1.6, fs * 2.6]) if (!over(boxAt(t), true)) { dy = t; break; }
      L.y = y + dy; const box = boxAt(dy), hit = over(box, false);
      const target = hit ? 0 : U.clamp((fs - 7) / 4, 0, 1);
      c.labA = (c.labA || 0) + (target - (c.labA || 0)) * 0.2;
      if (!hit) placed.push(box);
      if (c.labA < 0.02) continue;
      ctx.globalAlpha = c.labA;
      const ly = L.y;
      ctx.lineWidth = Math.max(2.2, fs * 0.17); ctx.strokeStyle = T.halo; ctx.strokeText(name, x, ly - fs * 0.1);
      ctx.fillStyle = c.i === S.player ? '#5a3d00' : T.label; ctx.fillText(name, x, ly - fs * 0.1);
      const ts = Math.max(9, fs * 0.55);
      if (ts >= 9) {
        ctx.font = `600 ${ts}px ${font}`; if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
        const num = U.num(c.troops); ctx.globalAlpha = c.labA * 0.9;
        ctx.lineWidth = Math.max(2.2, ts * 0.24); ctx.strokeText(num, x, ly + fs * 0.72); ctx.fillStyle = T.label; ctx.fillText(num, x, ly + fs * 0.72);
      }
    }
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    ctx.restore();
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
    ctx.font = `${weight || 600} ${size}px Fredoka, system-ui, sans-serif`;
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

// Cartoon ship sprites per era. dir = 1 faces right, -1 left.
const Ships = {
  draw(ctx, x, y, s, dir, kind, art, color, firing) {
    ctx.save(); ctx.translate(x, y); ctx.scale(dir, 1);
    ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(1, s * 0.13); ctx.strokeStyle = 'rgba(20,25,30,.85)';
    // wake
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.beginPath(); ctx.ellipse(-s * 1.1, s * 0.35, s * 0.9, s * 0.18, 0, 0, 7); ctx.fill();
    const hullCol = color; // every vessel shows its owner's colour
    const hull = (len, h, bow) => { ctx.beginPath(); ctx.moveTo(-len, -h * 0.2); ctx.lineTo(len * bow, -h * 0.2); ctx.lineTo(len * 0.7, h * 0.6); ctx.lineTo(-len * 0.85, h * 0.6); ctx.closePath(); ctx.fillStyle = hullCol; ctx.fill(); ctx.stroke(); };
    if (art === 'galley') {
      hull(s * 1.2, s, 1.25);
      ctx.beginPath(); for (let k = -2; k <= 2; k++) { ctx.moveTo(k * s * 0.35, s * 0.4); ctx.lineTo(k * s * 0.35 - s * 0.2, s * 0.95); } ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -s * 0.2); ctx.lineTo(0, -s * 1.3); ctx.stroke();
      ctx.fillStyle = kind === 'trade' ? '#e9d9b0' : '#f6efe0'; ctx.fillRect(-s * 0.45, -s * 1.2, s * 0.9, s * 0.75); ctx.strokeRect(-s * 0.45, -s * 1.2, s * 0.9, s * 0.75);
      if (kind !== 'trade') { ctx.fillStyle = color; ctx.fillRect(-s * 0.45, -s * 0.95, s * 0.9, s * 0.2); }
    } else if (art === 'sail') {
      hull(s * 1.2, s, 1.15);
      const masts = kind === 'war' ? [-0.5, 0.1, 0.7] : kind === 'boat' ? [0] : [-0.3, 0.4];
      for (const m of masts) {
        ctx.beginPath(); ctx.moveTo(m * s, -s * 0.2); ctx.lineTo(m * s, -s * 1.45); ctx.stroke();
        ctx.fillStyle = '#fbf7ec'; ctx.beginPath(); ctx.moveTo(m * s - s * 0.32, -s * 1.3); ctx.quadraticCurveTo(m * s + s * 0.1, -s * 0.85, m * s - s * 0.32, -s * 0.4); ctx.lineTo(m * s + s * 0.3, -s * 0.45); ctx.quadraticCurveTo(m * s + s * 0.55, -s * 0.9, m * s + s * 0.3, -s * 1.3); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      if (kind === 'war') { ctx.fillStyle = color; ctx.fillRect(s * 0.62, -s * 1.75, s * 0.4, s * 0.25); }
    } else if (art === 'steam') {
      hull(s * 1.35, s * 0.9, 1.2);
      ctx.fillStyle = kind === 'trade' ? '#d9cdb4' : '#cfd5da';
      ctx.fillRect(-s * 0.5, -s * 0.75, s * 0.9, s * 0.55); ctx.strokeRect(-s * 0.5, -s * 0.75, s * 0.9, s * 0.55);
      ctx.fillStyle = kind === 'war' ? color : '#3b3f45';
      ctx.fillRect(-s * 0.2, -s * 1.2, s * 0.28, s * 0.45); ctx.strokeRect(-s * 0.2, -s * 1.2, s * 0.28, s * 0.45);
      if (kind === 'war') { ctx.beginPath(); ctx.moveTo(s * 0.5, -s * 0.45); ctx.lineTo(s * 1.15, -s * 0.6); ctx.stroke(); }
      ctx.fillStyle = 'rgba(80,80,80,.35)'; ctx.beginPath(); ctx.arc(-s * 0.35, -s * 1.45, s * 0.22, 0, 7); ctx.fill();
    } else {
      ctx.beginPath(); ctx.moveTo(-s * 1.35, -s * 0.15); ctx.lineTo(s * 1.5, -s * 0.15); ctx.lineTo(s * 0.9, s * 0.55); ctx.lineTo(-s * 1.2, s * 0.55); ctx.closePath();
      ctx.fillStyle = hullCol; ctx.fill(); ctx.stroke();
      if (kind === 'trade') {
        const cols = ['#d9574a', '#3f7cc2', '#e0a63a', '#4b9b62'];
        for (let k = 0; k < 4; k++) { ctx.fillStyle = cols[k]; ctx.fillRect(-s * 0.95 + k * s * 0.45, -s * 0.6, s * 0.4, s * 0.45); }
      } else {
        ctx.fillStyle = '#c6ccd2';
        ctx.beginPath(); ctx.moveTo(-s * 0.6, -s * 0.15); ctx.lineTo(-s * 0.4, -s * 0.85); ctx.lineTo(s * 0.3, -s * 0.85); ctx.lineTo(s * 0.55, -s * 0.15); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-s * 0.05, -s * 0.85); ctx.lineTo(-s * 0.05, -s * 1.35); ctx.stroke();
        ctx.fillStyle = color; ctx.fillRect(-s * 1.2, -s * 0.05, s * 2.3, s * 0.22);
      }
    }
    if (firing) { ctx.fillStyle = '#ffcf4a'; ctx.beginPath(); ctx.arc(s * 1.5, -s * 0.4, s * 0.35, 0, 7); ctx.fill(); }
    ctx.restore();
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
  building(ctx, x, y, r, type, color, level, capital, off, blockaded) {
    ctx.save();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = color; ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.22); ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(20,20,20,.65)'; ctx.beginPath(); ctx.arc(x, y, r + ctx.lineWidth, 0, 7); ctx.stroke();
    const k = r * 0.55; ctx.strokeStyle = '#fff'; ctx.fillStyle = '#fff'; ctx.lineWidth = Math.max(1.1, r * 0.17); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    ctx.beginPath();
    if (type === 'city') { ctx.rect(x - k, y - k * 0.1, k * 0.6, k); ctx.rect(x - k * 0.3, y - k * 0.9, k * 0.6, k * 1.8); ctx.rect(x + k * 0.4, y - k * 0.4, k * 0.6, k * 1.3); }
    else if (type === 'factory') { ctx.moveTo(x - k, y + k * 0.8); ctx.lineTo(x - k, y - k * 0.1); ctx.lineTo(x - k * 0.3, y + k * 0.3); ctx.lineTo(x - k * 0.3, y - k * 0.1); ctx.lineTo(x + k * 0.4, y + k * 0.3); ctx.lineTo(x + k * 0.4, y - k * 0.9); ctx.lineTo(x + k, y - k * 0.9); ctx.lineTo(x + k, y + k * 0.8); ctx.closePath(); }
    else if (type === 'port') { ctx.arc(x, y - k * 0.65, k * 0.25, 0, 7); ctx.moveTo(x, y - k * 0.4); ctx.lineTo(x, y + k * 0.9); ctx.moveTo(x - k * 0.5, y - k * 0.1); ctx.lineTo(x + k * 0.5, y - k * 0.1); ctx.moveTo(x - k * 0.85, y + k * 0.25); ctx.quadraticCurveTo(x - k * 0.6, y + k * 0.95, x, y + k * 0.9); ctx.quadraticCurveTo(x + k * 0.6, y + k * 0.95, x + k * 0.85, y + k * 0.25); }
    else if (type === 'airbase') { ctx.moveTo(x, y - k); ctx.lineTo(x, y + k); ctx.moveTo(x - k, y + k * 0.1); ctx.lineTo(x, y - k * 0.25); ctx.lineTo(x + k, y + k * 0.1); ctx.moveTo(x - k * 0.45, y + k * 0.9); ctx.lineTo(x, y + k * 0.65); ctx.lineTo(x + k * 0.45, y + k * 0.9); }
    else if (type === 'defense') { ctx.moveTo(x, y - k); ctx.lineTo(x + k * 0.85, y - k * 0.6); ctx.lineTo(x + k * 0.75, y + k * 0.3); ctx.quadraticCurveTo(x + k * 0.4, y + k * 0.85, x, y + k); ctx.quadraticCurveTo(x - k * 0.4, y + k * 0.85, x - k * 0.75, y + k * 0.3); ctx.lineTo(x - k * 0.85, y - k * 0.6); ctx.closePath(); }
    (type === 'city' || type === 'factory') ? ctx.fill() : ctx.stroke();
    if (capital) { MapView.star(ctx, x + r * 0.85, y - r * 0.85, Math.max(3.5, r * 0.5), '#ffcd3c', '#5a4300'); }
    if (level > 1) {
      ctx.beginPath(); ctx.arc(x + r * 0.85, y + r * 0.85, Math.max(5, r * 0.45), 0, 7); ctx.fillStyle = '#22262b'; ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = `700 ${Math.max(7, r * 0.6)}px Fredoka, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(level, x + r * 0.85, y + r * 0.88);
    }
    if (off) { ctx.globalAlpha = 0.65; ctx.fillStyle = '#39ff88'; for (let s = 0; s < 4; s++) ctx.fillRect(x - r + Math.random() * 2 * r, y - r + Math.random() * 2 * r, r * 0.7, 2); }
    if (blockaded) { ctx.globalAlpha = 1; ctx.strokeStyle = '#cf4538'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(x, y, r + 4, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x - r - 3, y - r - 3); ctx.lineTo(x + r + 3, y + r + 3); ctx.stroke(); }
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

// Little trains: an engine and two wagons in the owner's colour, pointing along the track.
const Trains = {
  draw(ctx, x, y, ang, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    ctx.lineWidth = Math.max(0.8, s * 0.18); ctx.strokeStyle = 'rgba(25,20,15,.9)'; ctx.lineJoin = 'round';
    for (let k = 2; k >= 1; k--) { ctx.fillStyle = k === 2 ? '#e9dcc0' : color; ctx.beginPath(); ctx.rect(-s * (1.2 + k * 1.25), -s * 0.45, s * 1.1, s * 0.9); ctx.fill(); ctx.stroke(); }
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(-s * 1.1, -s * 0.55); ctx.lineTo(s * 0.6, -s * 0.55); ctx.lineTo(s * 1.05, 0); ctx.lineTo(s * 0.6, s * 0.55); ctx.lineTo(-s * 1.1, s * 0.55); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#2b2722'; ctx.fillRect(-s * 0.2, -s * 0.25, s * 0.35, s * 0.5);
    ctx.restore();
  },
};

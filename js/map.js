// Map renderer: Natural Earth projection on canvas, smoothed shapes, zoom/pan, picking, map modes.
const MapView = {
  canvas: null, ctx: null, dpr: 1, w: 0, h: 0,
  view: { scale: 1, ox: 0, oy: 0 }, fit: 1,
  paths: {}, rings: {}, bbox: {}, zonePaths: {}, sphere: null, grat: null,
  mode: 'political', hover: null, selected: null, selectedFleet: null, dirty: true,
  fleetHits: [], chokeHits: [], onClick: null, onHover: null, onFleet: null,
  THEMES: {
    parchment: { bg: '#2a2219', oceanA: '#c4d6c8', oceanB: '#9ebfb2', wave: 'rgba(70,100,90,.18)', rim: '#4b3c2b', outline: '#4a3a29',
      shadow: 'rgba(58,40,20,.35)', border: 'rgba(74,58,41,.55)', label: '#3a2d1f', halo: 'rgba(250,242,222,.9)', grat: 'rgba(80,90,70,.18)', unclaimed: '#eadfc6', unclaimedDot: 'rgba(120,100,70,.35)' },
    sepia: { bg: '#23201c', oceanA: '#bfd1d4', oceanB: '#8fb0b9', wave: 'rgba(50,80,90,.16)', rim: '#3c3833', outline: '#36322c',
      shadow: 'rgba(30,25,20,.35)', border: 'rgba(54,50,44,.5)', label: '#2b2621', halo: 'rgba(248,244,236,.9)', grat: 'rgba(60,70,75,.16)', unclaimed: '#e5ddcc', unclaimedDot: 'rgba(90,80,60,.3)' },
    cold: { bg: '#1b2129', oceanA: '#9cc3dc', oceanB: '#6797bb', wave: 'rgba(30,60,90,.16)', rim: '#24303c', outline: '#26313c',
      shadow: 'rgba(15,25,35,.4)', border: 'rgba(38,49,60,.5)', label: '#1f2a35', halo: 'rgba(245,249,252,.9)', grat: 'rgba(40,70,100,.15)', unclaimed: '#e2e2da', unclaimedDot: 'rgba(70,70,70,.3)' },
    modern: { bg: '#18202a', oceanA: '#8cc4e8', oceanB: '#4f8fc6', wave: 'rgba(20,60,110,.15)', rim: '#1d2a38', outline: '#1f2b37',
      shadow: 'rgba(10,25,45,.4)', border: 'rgba(31,43,55,.45)', label: '#1b2531', halo: 'rgba(255,255,255,.92)', grat: 'rgba(30,70,120,.14)', unclaimed: '#e6e3da', unclaimedDot: 'rgba(70,70,70,.3)' },
  },
  get T() { return this.css || this.THEMES[(G.E && G.E.theme) || 'modern']; },
  // Map colours come from css/theme.css (the design system); the THEMES table above is the fallback and the 2D-only palette.
  readTheme() {
    const cs = getComputedStyle(document.body), v = (k) => cs.getPropertyValue(k).trim();
    if (!v('--map-deep')) { this.css = null; this.glTheme = null; return; }
    const probe = document.createElement('canvas').getContext('2d');
    const rgb = (str) => { probe.fillStyle = '#000'; probe.fillStyle = str; const h = probe.fillStyle; if (h[0] === '#') return [1, 3, 5].map((k) => parseInt(h.slice(k, k + 2), 16) / 255); const m = h.match(/[\d.]+/g); return m.slice(0, 3).map((x) => +x / 255); };
    const base = this.THEMES[(G.E && G.E.theme) || 'modern'];
    this.css = { ...base, bg: v('--map-bg'), outline: v('--map-coast'), label: v('--map-label'), halo: v('--map-halo'), grat: v('--map-grat'), rim: v('--map-rim'), font: v('--map-font'), border: v('--map-border') || base.border };
    this.glTheme = { bg: rgb(v('--map-bg')), deep: rgb(v('--map-deep')), mid: rgb(v('--map-mid')), shallow: rgb(v('--map-shallow')), ink: rgb(v('--map-ink')),
      overlay: parseFloat(v('--map-overlay')) || 0.5, sepia: parseFloat(v('--map-sepia')) || 0, desat: 0.6 };
  },
  glScale() { const r = window.devicePixelRatio || 1; return U.clamp(r * (CONFIG.map.glScale || 0.6), 0.6, 1.1); },
  get gl() { return typeof MapGL !== 'undefined' && MapGL.ok && !!MapGL.landBuf; },

  init(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    if (typeof MapGL !== 'undefined' && !/[?&]nogl\b/.test(location.search)) MapGL.init();
    this.resize();
    window.addEventListener('resize', () => { this.resize(); this.dirty = true; });
    this.bindInput();
  },
  resize() {
    const r = this.canvas.getBoundingClientRect();
    // Retina screens: 1.5x is sharp enough for the map and draws ~45% fewer pixels than 2x every frame.
    this.dpr = Math.min(CONFIG.map.maxDpr || 1.5, window.devicePixelRatio || 1);
    this.w = r.width; this.h = r.height;
    this.canvas.width = Math.round(r.width * this.dpr);
    this.canvas.height = Math.round(r.height * this.dpr);
    const fit = Math.min(this.w / 5.6, this.h / 2.95);
    if (!this.fit || Math.abs(this.fit - fit) > 0.5) {
      const ratio = this.view.scale / (this.fit || fit);
      this.fit = fit;
      this.view.scale = fit * (ratio || 1);
      if (!this._inited) { this.view.scale = fit; this.view.ox = this.w / 2; this.view.oy = this.h / 2; this._inited = true; }
    }
    this.clampView();
  },

  // Multi-part regions (Denmark + Greenland, Norway + Svalbard): put the name on the part people live in.
  habitableLabel(r) {
    const polyArea = (ring) => { let a = 0; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) a += (ring[j][0] + ring[i][0]) * (ring[j][1] - ring[i][1]); return Math.abs(a / 2); };
    let best = null, bw = -1, biggest = null, ba = -1;
    for (const poly of r.polys) {
      const ring = poly[0]; let lat = 0; for (const p of ring) lat += p[1]; lat /= ring.length;
      const a = polyArea(ring) * Math.cos(lat * Math.PI / 180);
      const w = a * (Math.abs(lat) > 62 ? 0.004 : 1);
      if (w > bw) { bw = w; best = ring; }
      if (a > ba) { ba = a; biggest = ring; }
    }
    if (!best || best === biggest) return null;
    let all = 0, part = 0; for (const poly of r.polys) { const ring = poly[0]; let lat = 0; for (const p of ring) lat += p[1]; lat /= ring.length; const a = polyArea(ring) * Math.cos(lat * Math.PI / 180); all += a; if (ring === best) part = a; }
    // centroid of that ring, nudged onto land if it falls outside
    let cx = 0, cy = 0; for (const p of best) { cx += p[0]; cy += p[1]; } cx /= best.length; cy /= best.length;
    const inside = (x, y) => { let c = false; for (let i = 0, j = best.length - 1; i < best.length; j = i++) { const [xi, yi] = best[i], [xj, yj] = best[j]; if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) c = !c; } return c; };
    if (!inside(cx, cy)) { let bd = Infinity, bp = best[0]; for (const p of best) { const d = Math.hypot(p[0] - cx, p[1] - cy); if (d < bd) { bd = d; bp = p; } } cx = (bp[0] * 3 + cx) / 4; cy = (bp[1] * 3 + cy) / 4; }
    return { pt: U.proj(cx, cy), share: all > 0 ? part / all : 1 };
  },

  // Build projected, smoothed paths for the current era map.
  build() {
    this.paths = {}; this.rings = {}; this.bbox = {}; this.labelPt = {}; this.labelArea = {};
    for (const r of G.M.regions) {
      const p = new Path2D(); const rings = []; let bb = [Infinity, Infinity, -Infinity, -Infinity];
      for (const poly of r.polys) for (const ring of poly) {
        const pr = ring.map(([x, y]) => U.proj(x, y));
        rings.push(pr);
        for (const [x, y] of pr) { if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y; }
        this.smoothRing(p, pr);
      }
      this.paths[r.id] = p; this.rings[r.id] = rings; this.bbox[r.id] = bb;
      this.labelPt[r.id] = U.proj(r.label[0], r.label[1]);
      this.labelArea[r.id] = r.area;
      if (r.polys.length > 1) { const alt = this.habitableLabel(r); if (alt) { this.labelPt[r.id] = alt.pt; this.labelArea[r.id] = r.area * alt.share; } }
    }
    // sphere outline
    const s = new Path2D(); const pts = [];
    for (let lat = -90; lat <= 90; lat += 2) pts.push(U.proj(180, lat));
    for (let lat = 90; lat >= -90; lat -= 2) pts.push(U.proj(-180, lat));
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath(); this.sphere = s;
    const g = new Path2D();
    for (let lon = -150; lon <= 150; lon += 30) { for (let lat = -85; lat <= 85; lat += 5) { const [x, y] = U.proj(lon, lat); lat === -85 ? g.moveTo(x, y) : g.lineTo(x, y); } }
    for (let lat = -60; lat <= 60; lat += 30) { for (let lon = -180; lon <= 180; lon += 5) { const [x, y] = U.proj(lon, lat); lon === -180 ? g.moveTo(x, y) : g.lineTo(x, y); } }
    this.grat = g;
    this.zonePaths = {};
    for (const z of SEA_ZONES.zones) {
      const zp = new Path2D();
      for (const poly of z.polys) {
        // densify edges so zones follow the projection's curves
        const pts2 = [];
        for (let i = 0; i < poly.length; i++) {
          const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % poly.length];
          const n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 4));
          for (let k = 0; k < n; k++) pts2.push(U.proj(x1 + (x2 - x1) * k / n, y1 + (y2 - y1) * k / n));
        }
        this.smoothRing(zp, pts2);
      }
      this.zonePaths[z.id] = zp;
    }
    this.wavePattern = null; this._dots = null;
    this.readTheme();
    if (typeof MapGL !== 'undefined' && MapGL.ok) MapGL.build(G.M);
    this.dirty = true;
  },
  smoothRing(p, pts) {
    const n = pts.length;
    if (n < 3) return;
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    let m = mid(pts[n - 1], pts[0]);
    p.moveTo(m[0], m[1]);
    for (let i = 0; i < n; i++) {
      const a = pts[i], b = pts[(i + 1) % n];
      const mm = mid(a, b);
      p.quadraticCurveTo(a[0], a[1], mm[0], mm[1]);
    }
    p.closePath();
  },

  // ---------------------------------------------------------------- view
  toWorld(sx, sy) { return [(sx - this.view.ox) / this.view.scale, (sy - this.view.oy) / this.view.scale]; },
  toScreen(wx, wy) { return [wx * this.view.scale + this.view.ox, wy * this.view.scale + this.view.oy]; },
  clampView(target) {
    const v = target || this.view;
    v.scale = U.clamp(v.scale, this.fit * CONFIG.map.minZoom, this.fit * CONFIG.map.maxZoom);
    const hw = 2.74 * v.scale, hh = 1.43 * v.scale;
    const mx = Math.max(0, hw - this.w / 2 + 40), my = Math.max(0, hh - this.h / 2 + 40);
    v.ox = U.clamp(v.ox, this.w / 2 - mx, this.w / 2 + mx);
    v.oy = U.clamp(v.oy, this.h / 2 - my, this.h / 2 + my);
  },
  // Wheel zoom eases toward a goal around the pointer; the goal accumulates, so fast scrolling stays smooth.
  zoomAt(sx, sy, f, instant) {
    const base = this.goal || this.view;
    const wx = (sx - base.ox) / base.scale, wy = (sy - base.oy) / base.scale;
    const t = { scale: U.clamp(base.scale * f, this.fit * CONFIG.map.minZoom, this.fit * CONFIG.map.maxZoom) };
    t.ox = sx - wx * t.scale; t.oy = sy - wy * t.scale;
    this.clampView(t);
    if (instant) { this.view = t; this.goal = null; } else this.goal = t;
    this.dirty = true;
  },
  // Camera motion is time based (the same feel at 30 or 144 fps): exponential ease toward the goal, plus a glide after a fast drag.
  animate(now) {
    const dt = Math.min(34, now - (this.lastAnim || now)); this.lastAnim = now;
    let moved = false;
    const f = this.fling;
    if (f) {
      this.view.ox += f.vx * dt; this.view.oy += f.vy * dt; this.clampView();
      const decay = Math.exp(-dt / 260); f.vx *= decay; f.vy *= decay; moved = true;
      if (Math.hypot(f.vx, f.vy) < 0.02) this.fling = null;
    }
    const t = this.goal;
    if (t) {
      const v = this.view, k = 1 - Math.exp(-dt / 85);
      v.scale += (t.scale - v.scale) * k; v.ox += (t.ox - v.ox) * k; v.oy += (t.oy - v.oy) * k; moved = true;
      if (Math.abs(t.scale - v.scale) < t.scale * 0.001 && Math.abs(t.ox - v.ox) < 0.4 && Math.abs(t.oy - v.oy) < 0.4) { this.view = { ...t }; this.goal = null; }
    }
    if (moved) this.dirty = true;
  },
  // Center a point in the part of the map not covered by floating panels.
  visibleCenterX() {
    const pan = document.getElementById('panel'), log = document.getElementById('logpanel');
    const l = pan && pan.offsetParent ? pan.getBoundingClientRect().right : 0;
    const r = log && log.offsetParent && log.offsetHeight > 40 ? log.getBoundingClientRect().left : this.w;
    return r > l + 200 ? (l + r) / 2 : this.w / 2;
  },
  centerOn(lon, lat, zoom) {
    const [x, y] = U.proj(lon, lat);
    const t = { scale: zoom ? this.fit * zoom : (this.goal || this.view).scale };
    t.ox = this.visibleCenterX() - x * t.scale;
    t.oy = this.h / 2 - y * t.scale;
    this.clampView(t); this.goal = t; this.fling = null; this.dirty = true; // glides there instead of jumping
  },
  bindInput() {
    const c = this.canvas; let drag = null, moved = false, lastTap = null, press = null;
    const fire = (e, x, y) => { // the round command menu: double click, right click or long press
      if (!this.onDouble) return;
      this.onDouble(this.pick(x, y), { clientX: e.clientX, clientY: e.clientY, x, y }, this.zoneAt(x, y));
    };
    c.addEventListener('wheel', (e) => { e.preventDefault(); this.fling = null; this.zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    c.addEventListener('contextmenu', (e) => { e.preventDefault(); fire(e, e.offsetX, e.offsetY); });
    c.addEventListener('dblclick', (e) => e.preventDefault());
    c.addEventListener('pointerdown', (e) => {
      if (e.button === 2) return;
      this.fling = null; this.goal = null;
      drag = { x: e.clientX, y: e.clientY, ox: this.view.ox, oy: this.view.oy, trail: [] }; moved = false; try { c.setPointerCapture(e.pointerId); } catch (err) { /* synthetic pointer */ }
      clearTimeout(press);
      const ox = e.offsetX, oy = e.offsetY, ev = { clientX: e.clientX, clientY: e.clientY };
      press = setTimeout(() => { if (drag && !moved) { drag.long = true; fire(ev, ox, oy); } }, 550);
    });
    c.addEventListener('pointermove', (e) => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) { moved = true; clearTimeout(press); }
        if (moved) {
          this.view.ox = drag.ox + dx; this.view.oy = drag.oy + dy; this.clampView(); this.dirty = true; c.style.cursor = 'grabbing';
          const t = performance.now(); drag.trail = drag.trail.filter((q) => t - q[2] < 120); drag.trail.push([e.clientX, e.clientY, t]);
        }
        return;
      }
      const hit = this.pick(e.offsetX, e.offsetY);
      if (hit !== this.hover) { this.hover = hit; this.dirty = true; }
      if (this.onHover) this.onHover(hit, e);
      c.style.cursor = (hit || this.fleetAt(e.offsetX, e.offsetY)) ? 'pointer' : 'default';
    });
    c.addEventListener('pointerup', (e) => {
      c.style.cursor = 'default'; clearTimeout(press);
      if (drag && moved && drag.trail.length > 1) { // let the map glide on after a quick drag
        const a = drag.trail[0], b = drag.trail[drag.trail.length - 1], dt = b[2] - a[2];
        if (dt > 8 && performance.now() - b[2] < 120) { const vx = (b[0] - a[0]) / dt, vy = (b[1] - a[1]) / dt; if (Math.hypot(vx, vy) > 0.25) { this.fling = { vx, vy }; this.lastAnim = performance.now(); } }
      }
      if (drag && !moved && !drag.long && e.button !== 2) {
        const now = performance.now();
        // two taps within 320 ms and 22 px count as a double click (works for mouse, pen and touch)
        if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 22) {
          lastTap = null; fire(e, e.offsetX, e.offsetY);
        } else {
          lastTap = { t: now, x: e.clientX, y: e.clientY };
          const f = this.fleetAt(e.offsetX, e.offsetY);
          if (f && this.onFleet) this.onFleet(f, e);
          else if (this.onClick) this.onClick(this.pick(e.offsetX, e.offsetY), e, this.zoneAt(e.offsetX, e.offsetY));
        }
      }
      drag = null;
    });
    c.addEventListener('pointercancel', () => { drag = null; clearTimeout(press); });
    c.addEventListener('pointerleave', () => { if (this.hover) { this.hover = null; this.dirty = true; } if (this.onHover) this.onHover(null); });
  },
  pick(sx, sy) { return this.regionAtWorld(...this.toWorld(sx, sy)); },
  regionAtWorld(x, y) {
    for (const r of G.M.regions) {
      const b = this.bbox[r.id];
      if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
      let inside = false;
      for (const ring of this.rings[r.id]) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
          if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
        }
      }
      if (inside) return r.id;
    }
    return null;
  },
  zoneAt(sx, sy) {
    const ctx = this.ctx;
    ctx.setTransform(this.view.scale, 0, 0, this.view.scale, this.view.ox, this.view.oy);
    for (const z of SEA_ZONES.zones) if (ctx.isPointInPath(this.zonePaths[z.id], sx, sy)) { ctx.setTransform(1, 0, 0, 1, 0, 0); return z.id; }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    return null;
  },
  fleetAt(sx, sy) {
    for (const h of this.fleetHits) if (sx >= h.x && sx <= h.x + h.w && sy >= h.y && sy <= h.y + h.h) return h.fleet;
    return null;
  },

  // ---------------------------------------------------------------- colours
  fillFor(rid) {
    const S = G.S, reg = S.regions[rid], T = this.T;
    const owner = reg.owner, c = owner && G.c(owner);
    if (!c) return T.unclaimed;
    const P = S.player;
    switch (this.mode) {
      case 'diplomacy': {
        if (owner === P) return '#f2c14e';
        if (G.atWarWith && G.atWarWith(P, owner)) return '#d9534f';
        const pact = S.pacts[U.key(P, owner)];
        if (pact && pact.type === 'alliance') return '#4f7fd1';
        if (pact && pact.type === 'defensive') return '#5fa8c4';
        if (c.overlord === P) return '#9b7fd1';
        const rel = G.rel(P, owner);
        return rel >= 0 ? this.mix('#e8e4d8', '#6fbf73', rel / 100) : this.mix('#e8e4d8', '#e07a5f', -rel / 100);
      }
      case 'trade': {
        if (owner === P) return '#f2c14e';
        if (S.embargoes[P + '>' + owner] || S.embargoes[owner + '>' + P]) return '#9a8c98';
        const t = S.trades.find((d) => (d.a === P && d.b === owner) || (d.b === P && d.a === owner));
        if (t) return t.blocked ? '#e9a16b' : '#7cc08a';
        return this.mix('#e8e4d8', c.color, 0.25);
      }
      case 'naval': return this.mix('#ece7da', c.color, owner === P ? 0.9 : 0.35);
      case 'war': {
        if (owner === P) return '#f2c14e';
        if (G.atWarWith && G.atWarWith(P, owner)) return '#e07a5f';
        if (G.warAllyOf && G.warAllyOf(P, owner)) return '#7aa5e0';
        if (G.atWar && G.atWar(owner)) return this.mix('#e8e4d8', '#c98b6b', 0.45);
        return '#ece7da';
      }
      default: return owner === P ? this.mix(c.color, '#ffd25a', 0.25) : c.color;
    }
  },
  mix(a, b, t) {
    const pa = parseInt(a.slice(1), 16), pb = parseInt(b.slice(1), 16);
    const ch = (s) => [(s >> 16) & 255, (s >> 8) & 255, s & 255];
    const [r1, g1, b1] = ch(pa), [r2, g2, b2] = ch(pb);
    const r = Math.round(r1 + (r2 - r1) * t), g = Math.round(g1 + (g2 - g1) * t), bb = Math.round(b1 + (b2 - b1) * t);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + bb).toString(16).slice(1);
  },
  darken(hex, f) { return this.mix(hex, '#000000', f); },

  // ---------------------------------------------------------------- draw
  getWave() {
    if (this.wavePattern) return this.wavePattern;
    const pc = document.createElement('canvas'); pc.width = 64; pc.height = 40;
    const x = pc.getContext('2d');
    x.strokeStyle = this.T.wave; x.lineWidth = 1.4; x.lineCap = 'round';
    const arc = (cx, cy) => { x.beginPath(); x.arc(cx, cy, 5, Math.PI * 1.15, Math.PI * 1.85); x.stroke(); };
    arc(14, 14); arc(46, 32);
    this.wavePattern = this.ctx.createPattern(pc, 'repeat');
    return this.wavePattern;
  },
  getHatch(color) {
    this._hatch = this._hatch || {};
    if (this._hatch[color]) return this._hatch[color];
    const pc = document.createElement('canvas'); pc.width = 10; pc.height = 10;
    const x = pc.getContext('2d'); x.strokeStyle = color; x.lineWidth = 2.2;
    x.beginPath(); x.moveTo(-2, 12); x.lineTo(12, -2); x.moveTo(8, 12); x.lineTo(12, 8); x.moveTo(-2, 2); x.lineTo(2, -2); x.stroke();
    return (this._hatch[color] = this.ctx.createPattern(pc, 'repeat'));
  },
  getDots() {
    if (this._dots) return this._dots;
    const pc = document.createElement('canvas'); pc.width = 12; pc.height = 12;
    const x = pc.getContext('2d'); x.fillStyle = this.T.unclaimedDot;
    x.beginPath(); x.arc(3, 3, 1.2, 0, 7); x.arc(9, 9, 1.2, 0, 7); x.fill();
    return (this._dots = this.ctx.createPattern(pc, 'repeat'));
  },

  // Static layers (map, cities, rails, labels) are redrawn only when something changes; ships, trains,
  // smoke and fleets are drawn on top every frame.
  layer(name) {
    let c = this[name];
    if (!c) {
      c = this[name] = document.createElement('canvas');
      // the static map is its own on-screen canvas under the live one, so the browser stacks them for free
      // instead of the game copying a full-screen image every frame
      if (name === '_base') { c.id = 'mapbase'; this.canvas.parentNode.insertBefore(c, this.canvas); }
    }
    if (c.width !== this.canvas.width || c.height !== this.canvas.height) { c.width = this.canvas.width; c.height = this.canvas.height; }
    return c;
  },
  // Static layer (terrain tint, borders, cities, rails, names): redrawn only when something changed.
  draw() {
    if (!G.S || !this.sphere) return;
    const main = this.ctx, base = this.layer('_base');
    this.ctx = base.getContext('2d');
    this.drawBase();
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.drawChokepoints(this.ctx);
    if (typeof World !== 'undefined') World.drawCityLabels(this.ctx, this); // first, so country names can avoid them
    this.drawLabels(this.ctx);
    this.ctx = main;
    this.dirty = false;
  },
  // Every frame: only the moving things (ships, trains, smoke, fleets) on the live canvas.
  frame(now) {
    if (!G.S || !this.sphere) return;
    now = now || performance.now();
    this.animate(now);
    if (this.dirty || !this._base) this.draw();
    const ctx = this.ctx, d = this.dpr;
    if (this.gl) {
      // the ground and the sea are soft, so WebGL renders them at reduced resolution; water only needs ~30 fps,
      // but any camera movement redraws at once so the ground never lags behind the countries
      const key = this.view.scale + ',' + this.view.ox + ',' + this.view.oy, moving = this.goal || this.fling || this._lastV !== key;
      this._lastV = key;
      if (moving || !this._glT || now - this._glT > 32) { this._glT = now; MapGL.render(this.view, this.w, this.h, this.glScale(), this.glTheme, performance.now() / 1000, !!moving); }
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    if (typeof World !== 'undefined') {
      World.drawDynamic(ctx, this, now);
      this.fleetHits = World.drawFleets(ctx, this); World.drawCourse(ctx, this, this.selectedFleet);
    } else this.drawFleets(ctx);
  },
  drawBase() {
    const ctx = this.ctx, T = this.T, v = this.view, d = this.dpr, s = v.scale;
    const W = (m) => ctx.setTransform(d * s, 0, 0, d * s, d * v.ox, d * v.oy);
    const Sx = () => ctx.setTransform(d, 0, 0, d, 0, 0);
    Sx();
    if (this.gl) { this.drawBaseGL(); return; }
    ctx.fillStyle = T.bg; ctx.fillRect(0, 0, this.w, this.h);
    // vignette glow behind globe
    W();
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 30 * d; ctx.shadowOffsetY = 8 * d;
    const grad = ctx.createLinearGradient(0, -1.4, 0, 1.4);
    grad.addColorStop(0, T.oceanA); grad.addColorStop(1, T.oceanB);
    ctx.fillStyle = grad; ctx.fill(this.sphere);
    ctx.restore();
    ctx.save(); ctx.clip(this.sphere);
    // wave texture in screen space
    Sx(); ctx.fillStyle = this.getWave(); ctx.globalAlpha = 0.9; ctx.fillRect(0, 0, this.w, this.h); ctx.globalAlpha = 1; W();
    ctx.strokeStyle = T.grat; ctx.lineWidth = 1 / s; ctx.stroke(this.grat);
    if (this.mode === 'naval') this.drawZones(ctx, s);
    // land shadow
    ctx.save(); ctx.translate(0, 3 / s); ctx.fillStyle = T.shadow;
    for (const r of G.M.regions) ctx.fill(this.paths[r.id]);
    ctx.restore();
    // coast outline (outer half survives the fill)
    ctx.strokeStyle = T.outline; ctx.lineWidth = 2.6 / s; ctx.lineJoin = 'round';
    for (const r of G.M.regions) ctx.stroke(this.paths[r.id]);
    // fills
    for (const r of G.M.regions) {
      const reg = G.S.regions[r.id];
      ctx.fillStyle = this.fillFor(r.id);
      ctx.fill(this.paths[r.id]);
      if (!reg.owner) { const pat = this.getDots(); pat.setTransform(new DOMMatrix().scale(1 / s)); ctx.fillStyle = pat; ctx.fill(this.paths[r.id]); }
      else if (reg.occ && reg.occ.pct > 0) {
        ctx.save(); ctx.globalAlpha = Math.min(0.85, 0.25 + reg.occ.pct / 120);
        const oc = G.c(reg.occ.by); const pat = this.getHatch(oc ? this.darken(oc.color, 0.35) : '#555');
        pat.setTransform(new DOMMatrix().scale(1 / s)); ctx.fillStyle = pat;
        ctx.fill(this.paths[r.id]); ctx.restore();
      }
    }
    // internal borders: same owner faint, different owners stronger
    ctx.lineWidth = 0.9 / s;
    for (const r of G.M.regions) { ctx.strokeStyle = T.border; ctx.stroke(this.paths[r.id]); }
    // player realm glow
    const P = G.S.player;
    ctx.save(); ctx.strokeStyle = 'rgba(255,214,90,.95)'; ctx.lineWidth = 2.2 / s;
    for (const id of G.owned[P] || []) ctx.stroke(this.paths[id]);
    ctx.restore();
    // selection + hover
    const selOwner = this.selected && G.S.regions[this.selected] ? (G.S.regions[this.selected].owner || null) : null;
    const selIds = selOwner ? G.owned[selOwner] : (this.selected ? [this.selected] : []);
    if (selIds && selIds.length) {
      ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 3.2 / s; ctx.shadowColor = 'rgba(255,255,255,.8)'; ctx.shadowBlur = 8 * d;
      for (const id of selIds) ctx.stroke(this.paths[id]);
      ctx.restore();
    }
    if (this.hover) {
      ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.18)';
      const ho = G.S.regions[this.hover].owner;
      for (const id of (ho ? G.owned[ho] : [this.hover])) ctx.fill(this.paths[id]);
      ctx.restore();
    }
    ctx.restore(); // sphere clip
    // rim
    W(); ctx.strokeStyle = T.rim; ctx.lineWidth = 2.5 / s; ctx.stroke(this.sphere);
    Sx();
    if (typeof World !== 'undefined') World.drawStatic(ctx, this);
    if (this.mode === 'trade') this.drawTrade(ctx);
    if (this.mode === 'war' || this.mode === 'political') this.drawFronts(ctx);
  },

  // WebGL mode: ocean and terrain are drawn underneath; this layer adds a see-through country tint (painted opaque on its
  // own layer, then laid on at --map-overlay so shared borders don't double up), the coastline, borders and highlights.
  drawBaseGL() {
    const ctx = this.ctx, T = this.T, v = this.view, d = this.dpr, s = v.scale;
    const W = () => ctx.setTransform(d * s, 0, 0, d * s, d * v.ox, d * v.oy);
    const Sx = () => ctx.setTransform(d, 0, 0, d, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    W();
    ctx.save(); ctx.clip(this.sphere);
    ctx.strokeStyle = T.grat; ctx.lineWidth = 1 / s; ctx.stroke(this.grat);
    if (this.mode === 'naval') this.drawZones(ctx, s);
    // coastline: stroke twice as wide, then cut the land out, so only the seaward half stays
    ctx.strokeStyle = T.outline; ctx.lineWidth = 2 * U.clamp(0.6 + (s / this.fit) * 0.1, 0.7, 1.4) / s; ctx.lineJoin = 'round';
    for (const r of G.M.regions) ctx.stroke(this.paths[r.id]);
    ctx.globalCompositeOperation = 'destination-out';
    for (const r of G.M.regions) ctx.fill(this.paths[r.id]);
    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
    // country tint
    const tint = this.layer('_tint'), tc = tint.getContext('2d');
    tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, tint.width, tint.height);
    tc.setTransform(d * s, 0, 0, d * s, d * v.ox, d * v.oy);
    for (const r of G.M.regions) { if (!G.S.regions[r.id].owner) continue; tc.fillStyle = this.fillFor(r.id); tc.fill(this.paths[r.id]); }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = this.mode === 'political' ? (this.glTheme ? this.glTheme.overlay : 0.5) : 0.72; // map modes keep their colour codes readable
    ctx.drawImage(tint, 0, 0); ctx.globalAlpha = 1;
    W();
    for (const r of G.M.regions) {
      const reg = G.S.regions[r.id];
      if (reg.owner && reg.occ && reg.occ.pct > 0) {
        ctx.save(); ctx.globalAlpha = Math.min(0.85, 0.25 + reg.occ.pct / 120);
        const oc = G.c(reg.occ.by); const pat = this.getHatch(oc ? this.darken(oc.color, 0.35) : '#555');
        pat.setTransform(new DOMMatrix().scale(1 / s)); ctx.fillStyle = pat;
        ctx.fill(this.paths[r.id]); ctx.restore();
      }
    }
    // borders: thin and dark between regions, stronger where the owner changes
    ctx.lineJoin = 'round';
    ctx.lineWidth = 0.7 / s; ctx.strokeStyle = T.border;
    for (const r of G.M.regions) ctx.stroke(this.paths[r.id]);
    const P = G.S.player;
    ctx.save(); ctx.strokeStyle = 'rgba(255,214,90,.95)'; ctx.lineWidth = 2 / s;
    for (const id of G.owned[P] || []) ctx.stroke(this.paths[id]);
    ctx.restore();
    const selOwner = this.selected && G.S.regions[this.selected] ? (G.S.regions[this.selected].owner || null) : null;
    const selIds = selOwner ? G.owned[selOwner] : (this.selected ? [this.selected] : []);
    if (selIds && selIds.length) {
      ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.8 / s; ctx.shadowColor = 'rgba(255,255,255,.8)'; ctx.shadowBlur = 8 * d;
      for (const id of selIds) ctx.stroke(this.paths[id]);
      ctx.restore();
    }
    if (this.hover) {
      ctx.save(); ctx.fillStyle = 'rgba(255,255,255,.16)';
      const ho = G.S.regions[this.hover].owner;
      for (const id of (ho ? G.owned[ho] : [this.hover])) ctx.fill(this.paths[id]);
      ctx.restore();
    }
    W(); ctx.strokeStyle = T.rim; ctx.lineWidth = 1.5 / s; ctx.stroke(this.sphere);
    Sx();
    if (typeof World !== 'undefined') World.drawStatic(ctx, this);
    if (this.mode === 'trade') this.drawTrade(ctx);
    if (this.mode === 'war' || this.mode === 'political') this.drawFronts(ctx);
  },
  drawZones(ctx, s) {
    for (const z of SEA_ZONES.zones) {
      const ctl = G.zoneControl ? G.zoneControl(z.id) : null;
      let col = 'rgba(255,255,255,.08)';
      if (ctl && ctl.owner) {
        const P = G.S.player;
        if (ctl.owner === P || (G.isFriend && G.isFriend(P, ctl.owner))) col = 'rgba(80,140,230,.35)';
        else if (G.atWarWith && G.atWarWith(P, ctl.owner)) col = 'rgba(220,80,70,.38)';
        else col = 'rgba(200,190,150,.28)';
      } else if (ctl && ctl.contested) col = 'rgba(240,170,60,.35)';
      ctx.fillStyle = col; ctx.fill(this.zonePaths[z.id]);
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.setLineDash([6 / s, 5 / s]); ctx.lineWidth = 1.2 / s; ctx.stroke(this.zonePaths[z.id]); ctx.setLineDash([]);
    }
  },

  drawLabels(ctx) {
    const T = this.T, s = this.view.scale / this.fit;
    const boxes = [];
    const countries = G.alive().slice().sort((a, b) => (this.labelArea[this.anchorRegion(b.id)] || 0) - (this.labelArea[this.anchorRegion(a.id)] || 0));
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const fam = G.E.theme === 'parchment' ? "'Cinzel', 'Palatino Linotype', Georgia, serif" : "'Inter', 'Segoe UI', system-ui, sans-serif";
    for (const c of countries) {
      // anchor: the largest owned region (prefers the country's own core)
      const ids = G.owned[c.id] || [];
      const rid = this.anchorRegion(c.id); if (!rid) continue;
      const lp = this.labelPt[rid]; if (!lp) continue;
      const area = this.labelArea[rid] || G.R[rid].area;
      let px = Math.sqrt(area) / 95 * s * (ids.length > 3 ? 1.25 : 1);
      if (px < CONFIG.map.labelMinPx) continue;
      px = Math.min(px, 26);
      const [x, y] = this.toScreen(lp[0], lp[1]);
      if (x < -50 || y < -20 || x > this.w + 50 || y > this.h + 20) continue;
      const txt = G.E.theme === 'parchment' ? c.name : c.name.toUpperCase();
      ctx.font = `${G.E.theme === 'parchment' ? 600 : 600} ${px.toFixed(1)}px ${fam}`;
      const tw = ctx.measureText(txt).width * (G.E.theme === 'parchment' ? 1 : 1.08);
      const boxAt = (dy) => [x - tw / 2, y + dy - px / 2, x + tw / 2, y + dy + px / 2];
      if (boxes.some((b) => { const q = boxAt(0); return !(q[2] < b[0] || q[0] > b[2] || q[3] < b[1] || q[1] > b[3]); })) continue;
      // slide above or below a city in the way (least overlap wins); other country names still hide smaller ones
      const cities = (typeof World !== 'undefined' && World.cityBoxes) || [];
      const overlap = (q) => cities.reduce((t, b) => t + Math.max(0, Math.min(q[2], b[2]) - Math.max(q[0], b[0])) * Math.max(0, Math.min(q[3], b[3]) - Math.max(q[1], b[1])), 0);
      let dy = 0, best = Infinity;
      for (const t of [0, px * 1.15, -px * 1.15, px * 2.1, -px * 2.1]) { const o = overlap(boxAt(t)) + Math.abs(t) * 0.5; if (o < best - 1e-6) { best = o; dy = t; } if (o === 0) break; }
      const box = boxAt(dy);
      if (boxes.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
      boxes.push(box);
      if (G.E.theme !== 'parchment' && ctx.letterSpacing !== undefined) ctx.letterSpacing = (px * 0.08).toFixed(1) + 'px';
      ctx.lineWidth = Math.max(2.5, px / 4.5); ctx.strokeStyle = T.halo; ctx.lineJoin = 'round';
      ctx.strokeText(txt, x, y + dy);
      ctx.fillStyle = c.id === G.S.player ? '#5a3c00' : T.label;
      ctx.fillText(txt, x, y + dy);
      if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0px';
    }
    // secondary labels: big detached territories (Greenland, Alaska, colonies) get their own small italic name
    for (const r of G.M.regions) {
      const reg = G.S.regions[r.id]; if (!reg.owner) continue;
      if (this.anchorRegion(reg.owner) === r.id || r.name === G.c(reg.owner).name) continue;
      let px = Math.sqrt(this.labelArea[r.id] || r.area) / 95 * s * 0.62;
      if (px < CONFIG.map.labelMinPx * 1.15) continue;
      px = Math.min(px, 15);
      const lp = this.labelPt[r.id]; if (!lp) continue;
      const [x, y] = this.toScreen(lp[0], lp[1]);
      if (x < -50 || y < -20 || x > this.w + 50 || y > this.h + 20) continue;
      ctx.font = `italic 500 ${px.toFixed(1)}px ${fam}`;
      const tw = ctx.measureText(r.name).width;
      const box = [x - tw / 2, y - px / 2, x + tw / 2, y + px / 2];
      if (boxes.some((b) => !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
      boxes.push(box);
      ctx.lineWidth = Math.max(2, px / 4.5); ctx.strokeStyle = T.halo;
      ctx.strokeText(r.name, x, y);
      ctx.fillStyle = T.label; ctx.globalAlpha = 0.75; ctx.fillText(r.name, x, y); ctx.globalAlpha = 1;
    }
  },
  // The region a country's name sits on: its heartland (most people, weighted a little by size), not its emptiest colony.
  // Colonial empires keep their name on the homeland; colonies get their own italic names.
  anchorRegion(cid) {
    const ids = G.owned[cid] || [];
    const c = G.c(cid);
    if (c && c.home && ids.includes(c.home)) return c.home;
    let best = null, bv = -1;
    for (const id of ids) {
      const r = G.S.regions[id], v = (r.gdp + 0.001) * Math.pow(G.R[id].area, 0.25) * (r.core === cid ? 1.5 : 1);
      if (v > bv) { bv = v; best = id; }
    }
    return best;
  },

  drawChokepoints(ctx) {
    this.chokeHits = [];
    if (!G.chokepoints) return;
    for (const cp of G.chokepoints()) {
      const [wx, wy] = U.proj(cp.pos[0], cp.pos[1]);
      const [x, y] = this.toScreen(wx, wy);
      const closed = G.chokeClosedFor && G.chokeClosedFor(cp.id, G.S.player);
      ctx.save();
      ctx.beginPath(); ctx.arc(x, y, 7, 0, 7);
      ctx.fillStyle = closed ? '#d9534f' : '#fdf6e3'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = '#2b2b2b'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x - 3, y - 3); ctx.lineTo(x + 3, y + 3); ctx.moveTo(x + 3, y - 3); ctx.lineTo(x - 3, y + 3);
      if (closed) { ctx.strokeStyle = '#fff'; ctx.stroke(); }
      else { ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 7); ctx.fillStyle = '#2b2b2b'; ctx.fill(); }
      ctx.restore();
      this.chokeHits.push({ x: x - 8, y: y - 8, w: 16, h: 16, cp });
    }
  },

  drawTrade(ctx) {
    if (!G.tradeRoutesForMap) return;
    for (const rt of G.tradeRoutesForMap()) {
      let pts;
      if (typeof World !== 'undefined' && World.land) { // follow the same lanes the ships and trains use
        const tr = rt.sea ? World.seaRouteTrack(rt.points) : World.landRouteTrack(rt.points);
        pts = []; tr.pts.forEach((p, i) => { if (i && Math.abs(tr.lonlat[i][0] - tr.lonlat[i - 1][0]) > 180) pts.push(null); pts.push(this.toScreen(p[0], p[1])); });
        ctx.save(); ctx.lineWidth = rt.mine ? 3 : 1.4; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
        ctx.strokeStyle = rt.blocked ? 'rgba(217,83,79,.9)' : rt.mine ? 'rgba(255,214,90,.95)' : 'rgba(255,255,255,.45)';
        ctx.setLineDash(rt.sea ? [10, 6] : [2, 6]);
        ctx.beginPath(); let pen = false;
        for (const p of pts) { if (!p) { pen = false; continue; } pen ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]); pen = true; }
        if (rt.mine) { ctx.save(); ctx.setLineDash([]); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(60,40,0,.18)'; ctx.stroke(); ctx.restore(); }
        ctx.stroke(); ctx.restore();
        continue;
      }
      pts = rt.points.map(([lon, lat]) => { const [wx, wy] = U.proj(lon, lat); return this.toScreen(wx, wy); });
      if (pts.length < 2) continue;
      ctx.save();
      ctx.lineWidth = rt.mine ? 3 : 1.4; ctx.lineCap = 'round';
      ctx.strokeStyle = rt.blocked ? 'rgba(217,83,79,.9)' : rt.mine ? 'rgba(255,214,90,.95)' : 'rgba(255,255,255,.45)';
      ctx.setLineDash(rt.sea ? [10, 6] : [2, 6]);
      // smooth spline through the waypoints (midpoint quadratic), with a gentle arc for two-point routes
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      if (pts.length === 2) {
        const [x0, y0] = pts[0], [x1, y1] = pts[1];
        ctx.quadraticCurveTo((x0 + x1) / 2, (y0 + y1) / 2 - Math.hypot(x1 - x0, y1 - y0) * 0.12, x1, y1);
      } else {
        for (let i = 1; i < pts.length - 1; i++) {
          const [x1, y1] = pts[i], [x2, y2] = pts[i + 1];
          ctx.quadraticCurveTo(x1, y1, i === pts.length - 2 ? x2 : (x1 + x2) / 2, i === pts.length - 2 ? y2 : (y1 + y2) / 2);
        }
      }
      if (rt.mine) { ctx.save(); ctx.setLineDash([]); ctx.lineWidth = 6; ctx.strokeStyle = 'rgba(60,40,0,.18)'; ctx.stroke(); ctx.restore(); }
      ctx.stroke(); ctx.restore();
    }
  },

  drawFronts(ctx) {
    if (!G.frontsForMap) return;
    for (const f of G.frontsForMap()) {
      const [ax, ay] = this.toScreen(...U.proj(f.a[0], f.a[1]));
      const [bx, by] = this.toScreen(...U.proj(f.b[0], f.b[1]));
      const t = 0.5 + f.progress / 220;
      const x = ax + (bx - ax) * t, y = ay + (by - ay) * t;
      ctx.save();
      ctx.strokeStyle = f.mine ? 'rgba(200,40,40,.85)' : 'rgba(120,40,40,.45)';
      ctx.lineWidth = f.mine ? 3 : 1.5; ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); ctx.setLineDash([]);
      if (f.mine || this.view.scale > this.fit * 2) this.drawSwords(ctx, x, y, f.mine ? 1 : 0.7);
      ctx.restore();
    }
  },
  drawSwords(ctx, x, y, k) {
    ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
    ctx.beginPath(); ctx.arc(0, 0, 10, 0, 7); ctx.fillStyle = '#b3261e'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-5, -5); ctx.lineTo(5, 5); ctx.moveTo(5, -5); ctx.lineTo(-5, 5); ctx.stroke();
    ctx.restore();
  },

  drawFleets(ctx) {
    this.fleetHits = [];
    const P = G.S.player;
    const byZone = {};
    for (const f of G.S.fleets) {
      const show = f.owner === P || this.mode === 'naval' || (G.atWarWith && G.atWarWith(P, f.owner));
      if (!show) continue;
      (byZone[f.zone] = byZone[f.zone] || []).push(f);
    }
    for (const zid in byZone) {
      const z = SEA_ZONES.zones.find((q) => q.id === zid); if (!z) continue;
      const [wx, wy] = U.proj(z.anchor[0], z.anchor[1]);
      const [x, y] = this.toScreen(wx, wy);
      // own fleets one by one (they take orders); other navies summed per country
      const own = byZone[zid].filter((f) => f.owner === P).map((f) => ({ f, owner: P, n: G.fleetSize(f), port: f.port }));
      const other = {};
      for (const f of byZone[zid]) {
        if (f.owner === P) continue;
        const o = other[f.owner] = other[f.owner] || { f, owner: f.owner, n: 0, port: true };
        o.n += G.fleetSize(f); o.port = o.port && !!f.port;
      }
      let items = own.concat(Object.values(other).sort((a, b) => (G.atWarWith(P, b.owner) - G.atWarWith(P, a.owner)) || b.n - a.n));
      const max = this.mode === 'naval' ? 5 : 3;
      let more = 0;
      if (items.length > max) { more = items.length - (max - 1); items = items.slice(0, max - 1); }
      const rows = items.length + (more ? 1 : 0), gap = 23;
      const y0 = y - (rows - 1) * gap / 2;
      const K = 0.72, hit0 = this.fleetHits.length; // badges drawn smaller, around the zone anchor
      ctx.save(); ctx.translate(x, y); ctx.scale(K, K); ctx.translate(-x, -y);
      ctx.font = "600 11px 'Inter', system-ui, sans-serif";
      items.forEach((it, i) => {
        const f = it.f, c = G.c(it.owner); if (!c) return;
        const label = (it.owner === P ? '' : c.name.slice(0, 3).toUpperCase() + ' ') + Math.round(it.n);
        const w = ctx.measureText(label).width + 30, h = 20;
        const bx = x - w / 2, by = y0 + i * gap - h / 2;
        const enemy = G.atWarWith && G.atWarWith(P, it.owner);
        ctx.save();
        if (it.port) ctx.globalAlpha = 0.6;
        ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 4; ctx.shadowOffsetY = 2;
        this.roundRect(ctx, bx, by, w, h, 10);
        ctx.fillStyle = it.owner === P ? '#fdf3d0' : (enemy ? '#f6d2cd' : '#f3f1ea'); ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.lineWidth = f === this.selectedFleet ? 3 : 1.5;
        ctx.strokeStyle = f === this.selectedFleet ? '#e0a100' : this.darken(c.color, 0.45);
        if (it.port) ctx.setLineDash([3, 2]);
        ctx.stroke(); ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(bx + 11, by + 10, 6, 0, 7); ctx.fillStyle = c.color; ctx.fill(); ctx.strokeStyle = this.darken(c.color, 0.5); ctx.lineWidth = 1; ctx.stroke();
        Icons.drawAnchor(ctx, bx + 11, by + 10, 4.5, this.darken(c.color, 0.7));
        ctx.fillStyle = '#2b2b2b'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label, bx + 21, by + 10.5);
        if (f.move && it.owner === P) { ctx.fillStyle = '#2b6cb0'; ctx.beginPath(); ctx.moveTo(bx + w - 2, by + 10); ctx.lineTo(bx + w + 6, by + 10); ctx.lineTo(bx + w + 2, by + 6); ctx.fill(); }
        if (G.S.navalBattles && G.S.navalBattles[zid] && G.S.navalBattles[zid].owners.includes(it.owner)) this.drawSwords(ctx, bx + w + 4, by + 2, 0.55);
        ctx.restore();
        this.fleetHits.push({ x: bx, y: by, w, h, fleet: f });
      });
      if (more) {
        const label = `+${more} more`, w = ctx.measureText(label).width + 16, by = y0 + items.length * gap - 9;
        ctx.save(); this.roundRect(ctx, x - w / 2, by, w, 18, 9); ctx.fillStyle = 'rgba(253,246,227,.9)'; ctx.fill();
        ctx.strokeStyle = 'rgba(60,50,30,.4)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#4a4030'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, by + 9.5); ctx.restore();
      }
      ctx.restore();
      for (let i = hit0; i < this.fleetHits.length; i++) { const h = this.fleetHits[i]; h.x = x + (h.x - x) * K; h.y = y + (h.y - y) * K; h.w *= K; h.h *= K; }
    }
    // movement arrow of selected fleet
    const sf = this.selectedFleet;
    if (sf && sf.move && sf.move.path) {
      ctx.save(); ctx.strokeStyle = 'rgba(224,161,0,.9)'; ctx.lineWidth = 2.5; ctx.setLineDash([6, 5]);
      ctx.beginPath();
      [sf.zone].concat(sf.move.path).forEach((zid, i) => {
        const z = SEA_ZONES.zones.find((q) => q.id === zid); const [sx, sy] = this.toScreen(...U.proj(z.anchor[0], z.anchor[1]));
        i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy);
      });
      ctx.stroke(); ctx.restore();
    }
  },
  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
  },
};

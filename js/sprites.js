// Top-down sprites: buildings (cached per owner colour, size and level), ships with wakes and trains with shadows.
// Buildings far out become clean round markers.
const Sprites = {
  cache: new Map(),
  rgb(hex) { return U.hexToRgb(hex); },
  css(c, a) { return a == null ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`; },
  mix(a, b, t) { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; },
  shade(c, f) { return f >= 1 ? this.mix(c, [255, 255, 255], f - 1) : [c[0] * f, c[1] * f, c[2] * f]; },
  // tiny seeded random for stable layouts
  rng(seed) { let s = (seed * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 10000) / 10000; }; },

  // Direction from a coastal cell toward the sea (radians), cached on the building.
  seaAngle(b) {
    if (b._sea != null) return b._sea;
    const g = G.g, cols = g.cols, i0 = b.cell % cols, j0 = (b.cell / cols) | 0;
    let sx = 0, sy = 0;
    for (let dj = -4; dj <= 4; dj++) for (let di = -4; di <= 4; di++) {
      const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= cols || j >= g.rows) continue;
      if (g.region[j * cols + i] < 0) { const d = Math.hypot(di, dj) || 1; sx += di / d; sy += dj / d; }
    }
    return (b._sea = sx || sy ? Math.atan2(sy, sx) : Math.PI / 2);
  },

  // One building sprite as a cached canvas. size = footprint in CSS px.
  building(b, color, size, dpr, art) {
    const sz = Math.max(8, Math.round(size / 2) * 2), lvl = Math.min(5, b.level || 1);
    const ang = b.type === 'port' ? Math.round(this.seaAngle(b) / (Math.PI / 8)) : 0;
    const key = [b.type, color, sz, lvl, b.capital ? 1 : 0, ang, dpr, art, b.type === 'city' ? b.id % 7 : 0].join('|');
    let c = this.cache.get(key);
    if (c) return c;
    if (this.cache.size > 900) this.cache.clear();
    const pad = 1.7, W = Math.ceil(sz * pad * dpr);
    c = document.createElement('canvas'); c.width = c.height = W;
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, W / 2, W / 2);
    const col = this.rgb(color), s = sz / 2;
    // soft contact shadow, then the sprite with its own drop shadow
    x.save(); x.shadowColor = 'rgba(10,14,20,.38)'; x.shadowBlur = Math.max(2, s * 0.35) * dpr; x.shadowOffsetX = s * 0.08 * dpr; x.shadowOffsetY = s * 0.14 * dpr;
    this['draw_' + b.type](x, s, col, lvl, b, ang * Math.PI / 8, art);
    x.restore();
    this.cache.set(key, c);
    return c;
  },
  roof(x, cx, cy, w, h, rot, base) {
    x.save(); x.translate(cx, cy); x.rotate(rot);
    x.fillStyle = this.css(base); x.fillRect(-w / 2, -h / 2, w, h);
    x.shadowColor = 'transparent';
    x.fillStyle = this.css(this.shade(base, 0.78)); x.fillRect(-w / 2, 0, w, h / 2); // gable: lit and shaded halves
    x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(-w / 2, -h / 2, w, Math.max(0.6, h * 0.12));
    x.restore();
  },
  draw_city(x, s, col, lvl, b) {
    const r = this.rng(b.id * 7 + 3), n = 7 + lvl * 3 + (b.capital ? 4 : 0), R = s * (0.62 + lvl * 0.06);
    const terr = [196, 112, 84], slate = [118, 124, 134], warm = [214, 196, 166];
    // ground: a soft paved disc so the cluster reads as one place
    x.fillStyle = 'rgba(232,226,212,.55)'; x.beginPath(); x.ellipse(0, 0, R * 1.08, R * 0.98, 0, 0, 7); x.fill();
    x.shadowColor = 'transparent';
    x.strokeStyle = 'rgba(120,110,96,.45)'; x.lineWidth = Math.max(0.6, s * 0.05);
    x.beginPath(); x.moveTo(-R, R * 0.12); x.lineTo(R, -R * 0.1); x.moveTo(-R * 0.1, -R); x.lineTo(R * 0.08, R); x.stroke();
    x.shadowColor = 'rgba(10,14,20,.35)';
    const placed = [];
    for (let k = 0; k < n * 3 && placed.length < n; k++) {
      const a = r() * Math.PI * 2, d = Math.sqrt(r()) * R * 0.92, cx = Math.cos(a) * d, cy = Math.sin(a) * d;
      const w = s * (0.18 + r() * 0.16), h = s * (0.13 + r() * 0.12);
      if (Math.abs(cy - (R * 0.12 - (cx + R) * 0.11)) < s * 0.08 || Math.abs(cx) < s * 0.07) continue; // keep streets clear
      if (placed.some(([px, py]) => Math.hypot(px - cx, py - cy) < s * 0.2)) continue;
      placed.push([cx, cy]);
      const pick = r(), base = pick < 0.45 ? this.mix(col, terr, 0.35) : pick < 0.7 ? this.mix(col, slate, 0.5) : pick < 0.88 ? terr : warm;
      this.roof(x, cx, cy, w, h, (r() - 0.5) * 0.5, base);
    }
    if (b.capital) { // domed palace on a square
      x.fillStyle = 'rgba(240,234,220,.95)'; x.fillRect(-s * 0.26, -s * 0.26, s * 0.52, s * 0.52);
      const g = x.createRadialGradient(-s * 0.06, -s * 0.08, s * 0.02, 0, 0, s * 0.2);
      g.addColorStop(0, this.css(this.shade(col, 1.5))); g.addColorStop(1, this.css(this.shade(col, 0.7)));
      x.fillStyle = g; x.beginPath(); x.arc(0, 0, s * 0.19, 0, 7); x.fill();
      x.shadowColor = 'transparent'; x.fillStyle = '#f3c94a'; x.beginPath(); x.arc(0, 0, s * 0.05, 0, 7); x.fill();
    }
  },
  draw_factory(x, s, col, lvl, b, ang, art) {
    x.fillStyle = 'rgba(176,172,164,.9)'; x.fillRect(-s * 0.85, -s * 0.6, s * 1.7, s * 1.2); // concrete yard
    x.shadowColor = 'transparent';
    const halls = Math.min(3, 1 + Math.ceil(lvl / 2));
    for (let k = 0; k < halls; k++) {
      const y0 = -s * 0.5 + k * s * 0.36, w = s * 1.1, h = s * 0.3;
      x.shadowColor = 'rgba(10,14,20,.35)';
      x.fillStyle = this.css(this.mix(col, [120, 124, 130], 0.45)); x.fillRect(-s * 0.75, y0, w, h);
      x.shadowColor = 'transparent';
      x.fillStyle = 'rgba(255,255,255,.22)'; // saw-tooth roof lights
      for (let t = 0; t < 6; t++) x.fillRect(-s * 0.75 + t * w / 6, y0, w / 12, h);
    }
    x.shadowColor = 'rgba(10,14,20,.4)';
    for (const [cx, cy] of this.chimneys(s, lvl)) {
      x.fillStyle = '#5b4f48'; x.beginPath(); x.arc(cx, cy, s * 0.1, 0, 7); x.fill();
      x.shadowColor = 'transparent'; x.fillStyle = '#2b2522'; x.beginPath(); x.arc(cx, cy, s * 0.055, 0, 7); x.fill();
    }
  },
  chimneys(s, lvl) { const n = Math.min(3, 1 + (lvl > 1) + (lvl > 3)); return [[s * 0.58, -s * 0.42], [s * 0.6, -s * 0.05], [s * 0.6, s * 0.32]].slice(0, n); },
  draw_port(x, s, col, lvl, b, ang) {
    x.rotate(ang); // +x points to the sea
    x.fillStyle = '#a9a396'; x.fillRect(-s * 0.85, -s * 0.8, s * 0.75, s * 1.6); // quay
    x.shadowColor = 'transparent';
    x.fillStyle = '#8a8478'; x.fillRect(-s * 0.12, -s * 0.8, s * 0.06, s * 1.6);
    x.shadowColor = 'rgba(10,14,20,.3)';
    x.fillStyle = '#8b6a48'; // timber piers out over the water
    const piers = 2 + Math.min(2, lvl >> 1);
    for (let k = 0; k < piers; k++) x.fillRect(-s * 0.1, -s * 0.62 + k * (1.24 * s / (piers - 1 || 1)) - s * 0.05, s * 0.85, s * 0.1);
    x.shadowColor = 'transparent';
    const boxes = [this.shade(col, 0.85), [196, 92, 70], [70, 120, 160], [214, 170, 70], this.shade(col, 1.25)];
    for (let k = 0; k < 8; k++) { x.fillStyle = this.css(boxes[k % boxes.length]); x.fillRect(-s * 0.78 + (k % 2) * s * 0.2, -s * 0.66 + (k >> 1) * s * 0.3, s * 0.17, s * 0.24); }
    // cranes: base, cab and jib over the piers
    x.shadowColor = 'rgba(10,14,20,.4)';
    for (const cy of [-s * 0.35, s * 0.35]) {
      x.fillStyle = this.css(this.shade(col, 0.9)); x.fillRect(-s * 0.24, cy - s * 0.1, s * 0.2, s * 0.2);
      x.strokeStyle = '#e2b23a'; x.lineWidth = Math.max(1, s * 0.07); x.beginPath(); x.moveTo(-s * 0.14, cy); x.lineTo(s * 0.62, cy - s * 0.12); x.stroke();
    }
  },
  draw_airbase(x, s, col, lvl, b, ang, art) {
    if (art === 'camp') return this.draw_camp(x, s, col, lvl);
    x.rotate(-0.5);
    x.fillStyle = 'rgba(150,162,120,.6)'; x.fillRect(-s * 1.0, -s * 0.55, s * 2.0, s * 1.1); // grass field
    x.shadowColor = 'transparent';
    x.fillStyle = '#4c5056'; x.fillRect(-s * 0.95, -s * 0.13, s * 1.9, s * 0.26); // runway
    x.fillStyle = 'rgba(255,255,255,.9)';
    for (let k = -4; k <= 4; k++) x.fillRect(k * s * 0.2 - s * 0.05, -s * 0.012, s * 0.1, s * 0.024);
    for (const e of [-1, 1]) for (let k = -2; k <= 2; k++) x.fillRect(e * s * 0.86 - s * 0.02, k * s * 0.045 - s * 0.012, s * 0.06, s * 0.024);
    x.fillStyle = '#6b6f75'; x.fillRect(-s * 0.7, s * 0.2, s * 1.4, s * 0.06); // taxiway
    x.shadowColor = 'rgba(10,14,20,.35)';
    x.fillStyle = this.css(this.mix(col, [190, 190, 186], 0.35)); x.fillRect(-s * 0.5, s * 0.28, s * 1.0, s * 0.22); // apron
    x.fillStyle = '#9aa1a8';
    for (let k = 0; k < Math.min(3, 1 + (lvl >> 1)); k++) { x.fillRect(-s * 0.45 + k * s * 0.34, s * 0.31, s * 0.26, s * 0.16); }
  },
  draw_camp(x, s, col, lvl) { // pre-1900 "air" building: a palisaded siege camp with tents
    x.strokeStyle = '#7a5a3a'; x.lineWidth = Math.max(1, s * 0.08); x.beginPath(); x.arc(0, 0, s * 0.8, 0, 7); x.stroke();
    x.shadowColor = 'transparent';
    x.fillStyle = 'rgba(190,170,120,.6)'; x.beginPath(); x.arc(0, 0, s * 0.74, 0, 7); x.fill();
    x.shadowColor = 'rgba(10,14,20,.35)';
    for (let k = 0; k < 6 + lvl; k++) {
      const a = k * 2.4, d = s * (0.22 + (k % 3) * 0.17), cx = Math.cos(a) * d, cy = Math.sin(a) * d;
      x.fillStyle = k % 2 ? '#efe6d2' : this.css(this.mix(col, [240, 230, 210], 0.4));
      x.beginPath(); x.moveTo(cx, cy - s * 0.13); x.lineTo(cx + s * 0.12, cy + s * 0.08); x.lineTo(cx - s * 0.12, cy + s * 0.08); x.closePath(); x.fill();
    }
  },
  draw_defense(x, s, col) {
    const pts = [], n = 5;
    for (let k = 0; k < n * 2; k++) { const a = -Math.PI / 2 + k * Math.PI / n, r = k % 2 ? s * 0.55 : s * 0.9; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
    const path = () => { x.beginPath(); pts.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py))); x.closePath(); };
    x.strokeStyle = 'rgba(80,120,140,.5)'; x.lineWidth = Math.max(1, s * 0.1); x.beginPath(); x.arc(0, 0, s * 0.98, 0, 7); x.stroke(); // moat
    x.fillStyle = '#9c9380'; path(); x.fill();
    x.shadowColor = 'transparent';
    x.strokeStyle = '#5e574b'; x.lineWidth = Math.max(0.8, s * 0.06); path(); x.stroke();
    x.fillStyle = this.css(this.mix(col, [220, 214, 200], 0.25));
    x.beginPath(); x.arc(0, 0, s * 0.38, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,.25)'; x.beginPath(); x.arc(-s * 0.08, -s * 0.1, s * 0.18, 0, 7); x.fill();
  },

  // Live smoke over factories (not cached).
  smoke(ctx, x, y, s, lvl, t, seed) {
    ctx.save();
    for (const [cx, cy] of this.chimneys(s, lvl)) for (let k = 0; k < 4; k++) {
      const p = ((t / 2600 + k / 4 + seed * 0.37) % 1), r = s * (0.08 + p * 0.22);
      ctx.globalAlpha = 0.42 * (1 - p);
      ctx.fillStyle = '#e9e6e2';
      ctx.beginPath(); ctx.arc(x + cx + p * s * 0.55 + Math.sin(p * 6 + k) * s * 0.05, y + cy - p * s * 0.6, r, 0, 7); ctx.fill();
    }
    ctx.restore();
  },
  // Small round marker for far zoom.
  marker(ctx, x, y, r, color, capital) {
    ctx.beginPath(); ctx.arc(x, y + 0.6, r + 1.2, 0, 7); ctx.fillStyle = 'rgba(10,14,20,.28)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r + 0.9, 0, 7); ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fill();
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = color; ctx.fill();
    if (capital) { ctx.beginPath(); ctx.arc(x, y, r * 0.45, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); }
  },
};

// Ships seen from above, pointing along their heading, with a wake. kind: boat, trade, war. art: galley, sail, steam, modern.
const Ships = {
  draw(ctx, x, y, s, ang, kind, art, color, firing, t) {
    const L = s * (kind === 'war' ? 1.5 : kind === 'boat' ? 0.95 : 1.25), B = s * (kind === 'war' ? 0.42 : 0.4) * (art === 'galley' ? 0.8 : 1);
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    // wake: two fading lines from the stern and a little foam at the bow
    const wl = L * 2.4;
    const gw = ctx.createLinearGradient(-L, 0, -L - wl, 0); gw.addColorStop(0, 'rgba(255,255,255,.6)'); gw.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = gw; ctx.lineWidth = Math.max(0.8, s * 0.12); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-L * 0.8, -B * 0.6); ctx.lineTo(-L - wl, -B * 2.4); ctx.moveTo(-L * 0.8, B * 0.6); ctx.lineTo(-L - wl, B * 2.4); ctx.stroke();
    ctx.fillStyle = gw; ctx.beginPath(); ctx.moveTo(-L * 0.7, -B * 0.5); ctx.lineTo(-L - wl * 0.7, -B * 0.25); ctx.lineTo(-L - wl * 0.7, B * 0.25); ctx.lineTo(-L * 0.7, B * 0.5); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(L * 0.95, 0, s * 0.18, B * 0.9, 0, 0, 7); ctx.fill();
    const hull = () => { ctx.beginPath(); ctx.moveTo(L, 0); ctx.quadraticCurveTo(L * 0.55, -B, 0, -B); ctx.lineTo(-L * 0.85, -B * 0.92); ctx.quadraticCurveTo(-L, -B * 0.6, -L, 0); ctx.quadraticCurveTo(-L, B * 0.6, -L * 0.85, B * 0.92); ctx.lineTo(0, B); ctx.quadraticCurveTo(L * 0.55, B, L, 0); ctx.closePath(); };
    // shadow on the water
    ctx.save(); ctx.translate(s * 0.12, s * 0.2); hull(); ctx.fillStyle = 'rgba(8,20,34,.28)'; ctx.fill(); ctx.restore();
    const wood = [126, 88, 56], steel = kind === 'war' ? [112, 120, 130] : [70, 78, 90], own = Sprites.rgb(color);
    const hc = art === 'galley' || art === 'sail' ? wood : kind === 'boat' ? Sprites.shade(own, 0.85) : steel;
    hull(); ctx.fillStyle = Sprites.css(hc); ctx.fill();
    ctx.lineWidth = Math.max(0.6, s * 0.06); ctx.strokeStyle = 'rgba(20,24,30,.55)'; ctx.stroke();
    // deck
    ctx.save(); ctx.scale(0.8, 0.7); hull(); ctx.restore();
    ctx.fillStyle = Sprites.css(art === 'galley' || art === 'sail' ? [176, 140, 98] : Sprites.shade(hc, 1.18)); ctx.fill();
    ctx.lineCap = 'round';
    if (art === 'galley') {
      ctx.strokeStyle = 'rgba(90,60,35,.9)'; ctx.lineWidth = Math.max(0.6, s * 0.06);
      const sw = Math.sin((t || 0) / 260) * 0.25;
      ctx.beginPath(); for (let k = -3; k <= 3; k++) { const ox = k * L * 0.2; ctx.moveTo(ox, -B); ctx.lineTo(ox - L * (0.12 + sw * 0.1), -B * 2); ctx.moveTo(ox, B); ctx.lineTo(ox - L * (0.12 + sw * 0.1), B * 2); } ctx.stroke();
      ctx.fillStyle = kind === 'trade' ? '#efe3c2' : Sprites.css(Sprites.mix(own, [250, 245, 230], 0.25));
      ctx.fillRect(-L * 0.08, -B * 1.5, L * 0.16, B * 3);
    } else if (art === 'sail') {
      const masts = kind === 'war' ? [-0.45, 0.05, 0.5] : kind === 'boat' ? [0] : [-0.3, 0.35];
      for (const m of masts) {
        ctx.fillStyle = kind === 'war' && m === masts[0] ? Sprites.css(Sprites.mix(own, [250, 245, 230], 0.3)) : '#f6f1e4';
        ctx.beginPath(); ctx.ellipse(m * L, 0, L * 0.09, B * 1.55, 0, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(80,60,40,.5)'; ctx.lineWidth = Math.max(0.5, s * 0.04); ctx.stroke();
      }
    } else if (kind === 'trade') {
      const cols = [own, [196, 92, 70], [70, 120, 160], [214, 170, 70]];
      for (let k = 0; k < 5; k++) { ctx.fillStyle = Sprites.css(cols[k % 4]); ctx.fillRect(-L * 0.62 + k * L * 0.26, -B * 0.55, L * 0.22, B * 1.1); }
      ctx.fillStyle = '#e8e6e0'; ctx.fillRect(-L * 0.86, -B * 0.5, L * 0.18, B);
      if (art === 'steam') { ctx.fillStyle = '#2f2f33'; ctx.beginPath(); ctx.arc(-L * 0.77, 0, B * 0.3, 0, 7); ctx.fill(); }
    } else if (kind === 'war') {
      ctx.fillStyle = Sprites.css(Sprites.shade(steel, 1.3)); ctx.fillRect(-L * 0.3, -B * 0.42, L * 0.45, B * 0.84); // superstructure
      ctx.fillStyle = Sprites.css(own); ctx.fillRect(-L * 0.92, -B * 0.55, L * 0.12, B * 1.1); // owner band at the stern
      ctx.strokeStyle = '#30353c'; ctx.lineWidth = Math.max(0.7, s * 0.09);
      for (const tx of [L * 0.5, L * 0.28, -L * 0.55]) { // turrets with guns
        const dir = tx < 0 ? Math.PI : 0;
        ctx.fillStyle = '#5d646d'; ctx.beginPath(); ctx.arc(tx, 0, B * 0.36, 0, 7); ctx.fill();
        ctx.beginPath(); ctx.moveTo(tx, 0); ctx.lineTo(tx + Math.cos(dir) * L * 0.25, 0); ctx.stroke();
      }
      if (art === 'steam') { ctx.fillStyle = '#2f2f33'; ctx.beginPath(); ctx.arc(-L * 0.05, 0, B * 0.28, 0, 7); ctx.fill(); }
    } else { // troop boat: owner hull, men on deck
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      for (let k = 0; k < 4; k++) for (const e of [-1, 1]) { ctx.beginPath(); ctx.arc(-L * 0.45 + k * L * 0.28, e * B * 0.35, s * 0.07, 0, 7); ctx.fill(); }
    }
    if (firing) { ctx.fillStyle = '#ffd56a'; ctx.beginPath(); ctx.arc(L * 1.1, 0, s * 0.32, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.arc(L * 1.3, 0, s * 0.45, 0, 7); ctx.fill(); }
    ctx.restore();
  },
};

// Trains seen from above: an engine in the owner's colour and two wagons, with a soft shadow.
const Trains = {
  draw(ctx, x, y, ang, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    const car = (x0, w, fill) => {
      ctx.fillStyle = 'rgba(10,14,20,.28)'; ctx.fillRect(x0 + s * 0.12, -s * 0.38 + s * 0.2, w, s * 0.76);
      ctx.fillStyle = fill; ctx.fillRect(x0, -s * 0.38, w, s * 0.76);
      ctx.fillStyle = 'rgba(255,255,255,.22)'; ctx.fillRect(x0, -s * 0.38, w, s * 0.16);
    };
    car(-s * 3.5, s * 1.05, '#a29a8a'); car(-s * 2.35, s * 1.05, '#b8ad96');
    car(-s * 1.2, s * 1.9, color);
    ctx.fillStyle = '#2e2b28'; ctx.beginPath(); ctx.arc(s * 0.35, 0, s * 0.18, 0, 7); ctx.fill();
    ctx.restore();
  },
};

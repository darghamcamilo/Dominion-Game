// Top-down sprites for ships, trains, caravans and city buildings, drawn once into offscreen canvases and reused.
// Every sprite points along +x (bow or engine front to the right). Light comes from the upper left.
const Sprites = {
  cache: new Map(),
  // Era families: khans (junks and galleys), sail (age of sail), steam (1900 to 1945), modern.
  tierOf(eraId) {
    return { khans: 'khans', conquest: 'sail', napoleon: 'sail', greatwar: 'steam', ww2: 'steam', coldwar: 'modern', modern: 'modern' }[eraId] || 'modern';
  },

  canvas(w, h) { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; },

  // Smaller copies by repeated halving, so tiny ships stay crisp instead of shimmering.
  mips(base) {
    const out = [base];
    let cur = base;
    while (cur.width > 24) {
      const n = this.canvas(cur.width / 2, cur.height / 2), x = n.getContext('2d');
      x.imageSmoothingEnabled = true; if ('imageSmoothingQuality' in x) x.imageSmoothingQuality = 'high';
      x.drawImage(cur, 0, 0, n.width, n.height);
      out.push(n); cur = n;
    }
    return out;
  },
  pickMip(sp, px) { // the smallest copy that is still at least as wide as it will be drawn
    let best = sp.mips[0];
    for (const m of sp.mips) if (m.width >= px * 1.1) best = m;
    return best;
  },
  // Draw a sprite centred at (x, y), rotated by a, `len` screen pixels long. Shadow first, offset down-right.
  draw(ctx, sp, x, y, a, len, alpha) {
    const k = len / sp.L, w = sp.cw * k, h = sp.ch * k, img = this.pickMip(sp, w * (ctx.__dpr || 1));
    ctx.save();
    if (alpha != null) ctx.globalAlpha = alpha;
    if (sp.shadow) {
      const sh = this.pickMip(sp.shadow, w * (ctx.__dpr || 1));
      const o = Math.max(1, len * 0.045);
      ctx.save(); ctx.translate(x + o * 0.7, y + o); ctx.rotate(a); ctx.globalAlpha *= 0.55;
      ctx.drawImage(sh, -w / 2, -h / 2, w, h); ctx.restore();
    }
    ctx.translate(x, y); ctx.rotate(a);
    ctx.drawImage(img, -w / 2, -h / 2, w, h);
    ctx.restore();
  },
  // Wrap a drawing function into a cached sprite. f(ctx, L, W) draws centred at the origin, bow to +x.
  make(key, L, W, f, extra) {
    if (this.cache.has(key)) return this.cache.get(key);
    const pad = Math.ceil(Math.max(L, W) * 0.08) + 4, cw = L + pad * 2, ch = W + pad * 2;
    const c = this.canvas(cw, ch), x = c.getContext('2d');
    x.translate(cw / 2, ch / 2); x.lineJoin = 'round'; x.lineCap = 'round';
    const info = f(x, L, W) || {};
    // a soft silhouette for the shadow
    const s = this.canvas(cw, ch), sx = s.getContext('2d');
    sx.filter = 'blur(' + Math.max(1, L * 0.012).toFixed(1) + 'px)';
    sx.drawImage(c, 0, 0);
    sx.filter = 'none';
    sx.globalCompositeOperation = 'source-in'; sx.fillStyle = 'rgba(8,18,28,1)'; sx.fillRect(0, 0, cw, ch);
    const sp = Object.assign({ L, W, cw, ch, scale: 1, mips: this.mips(c), shadow: { L, mips: this.mips(s), scale: 1 } }, info, extra || {});
    this.cache.set(key, sp);
    return sp;
  },

  // ------------------------------------------------------------------ painting helpers
  shade(hex, f) { // f > 0 lightens toward white, f < 0 darkens toward black
    const n = parseInt(hex.slice(1), 16); let r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const t = f > 0 ? 255 : 0, k = Math.abs(f);
    r = Math.round(r + (t - r) * k); g = Math.round(g + (t - g) * k); b = Math.round(b + (t - b) * k);
    return '#' + ((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1);
  },
  beamGrad(x, W, col, hi, lo) { // across the beam: lit upper side, shaded lower side
    const g = x.createLinearGradient(0, -W / 2, 0, W / 2);
    g.addColorStop(0, this.shade(col, hi == null ? 0.28 : hi)); g.addColorStop(0.45, col); g.addColorStop(1, this.shade(col, lo == null ? -0.35 : lo));
    return g;
  },
  // Hull outline. bow: 0 blunt .. 1 sharp. stern: 'round' | 'square' | 'point'.
  hull(x, L, W, bow, stern) {
    const h = L / 2, b = W / 2, bx = h - L * (0.18 + 0.22 * bow);
    x.beginPath();
    x.moveTo(h, 0);
    x.bezierCurveTo(h - L * 0.05 * (1 - bow) - L * 0.02, b * (0.55 - 0.35 * bow), bx + L * 0.06, b, bx, b);
    if (stern === 'point') { x.lineTo(-h * 0.55, b); x.bezierCurveTo(-h * 0.85, b, -h, b * 0.35, -h, 0); x.bezierCurveTo(-h, -b * 0.35, -h * 0.85, -b, -h * 0.55, -b); }
    else if (stern === 'square') { x.lineTo(-h + L * 0.02, b * 0.96); x.lineTo(-h, b * 0.86); x.lineTo(-h, -b * 0.86); x.lineTo(-h + L * 0.02, -b * 0.96); }
    else { x.lineTo(-h * 0.72, b); x.bezierCurveTo(-h * 0.97, b * 0.98, -h, b * 0.6, -h, 0); x.bezierCurveTo(-h, -b * 0.6, -h * 0.97, -b * 0.98, -h * 0.72, -b); }
    x.lineTo(bx, -b);
    x.bezierCurveTo(bx + L * 0.06, -b, h - L * 0.05 * (1 - bow) - L * 0.02, -b * (0.55 - 0.35 * bow), h, 0);
    x.closePath();
  },
  // Fill + inner deck + crisp outline.
  hullBody(x, L, W, o) {
    x.save();
    this.hull(x, L, W, o.bow, o.stern);
    x.fillStyle = this.beamGrad(x, W, o.hull); x.fill();
    x.lineWidth = Math.max(1, L * 0.008); x.strokeStyle = this.shade(o.hull, -0.6); x.stroke();
    // deck
    const k = o.deckInset == null ? 0.84 : o.deckInset;
    x.save(); x.scale(1 - (1 - k) * 0.6, k);
    this.hull(x, L * 0.985, W, o.bow, o.stern);
    x.restore();
    x.fillStyle = this.beamGrad(x, W * k, o.deck, 0.18, -0.22); x.fill();
    if (o.planks) { // wooden deck planking along the length
      x.save(); x.clip();
      x.strokeStyle = 'rgba(60,35,15,.22)'; x.lineWidth = Math.max(0.6, W * 0.012);
      for (let y = -W / 2; y < W / 2; y += Math.max(2, W * 0.07)) { x.beginPath(); x.moveTo(-L / 2, y); x.lineTo(L / 2, y); x.stroke(); }
      x.restore();
    }
    x.restore();
  },
  box(x, cx, cy, w, h, col, r, edge) { // a lit box seen from above, with a thin bevel
    r = r == null ? Math.min(w, h) * 0.15 : r;
    x.beginPath(); x.roundRect ? x.roundRect(cx - w / 2, cy - h / 2, w, h, r) : x.rect(cx - w / 2, cy - h / 2, w, h);
    const g = x.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2);
    g.addColorStop(0, this.shade(col, 0.25)); g.addColorStop(1, this.shade(col, -0.25));
    x.fillStyle = g; x.fill();
    x.lineWidth = Math.max(0.6, Math.min(w, h) * 0.06); x.strokeStyle = edge || this.shade(col, -0.55); x.stroke();
  },
  disc(x, cx, cy, r, col, edge) {
    const g = x.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
    g.addColorStop(0, this.shade(col, 0.35)); g.addColorStop(1, this.shade(col, -0.3));
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fillStyle = g; x.fill();
    if (edge !== false) { x.lineWidth = Math.max(0.6, r * 0.18); x.strokeStyle = edge || this.shade(col, -0.6); x.stroke(); }
  },
  turret(x, cx, cy, r, dir, barrels, col, len) { // gun turret: armoured disc with barrels pointing along dir (+1 fore, -1 aft)
    x.save(); x.translate(cx, cy);
    x.strokeStyle = this.shade(col, -0.65); x.lineCap = 'round';
    const bl = len || r * 2.1;
    for (let i = 0; i < barrels; i++) {
      const off = (i - (barrels - 1) / 2) * r * 0.42;
      x.lineWidth = r * 0.26; x.beginPath(); x.moveTo(0, off); x.lineTo(dir * bl, off); x.stroke();
    }
    x.beginPath();
    x.moveTo(dir * r * 1.05, -r * 0.8); x.lineTo(dir * r * 1.05, r * 0.8);
    x.quadraticCurveTo(-dir * r * 1.3, r * 1.05, -dir * r * 1.3, 0); x.quadraticCurveTo(-dir * r * 1.3, -r * 1.05, dir * r * 1.05, -r * 0.8);
    x.closePath();
    const g = x.createLinearGradient(0, -r, 0, r); g.addColorStop(0, this.shade(col, 0.3)); g.addColorStop(1, this.shade(col, -0.3));
    x.fillStyle = g; x.fill(); x.lineWidth = r * 0.12; x.stroke();
    x.restore();
  },
  funnel(x, cx, cy, rx, ry, col, band) {
    x.save();
    x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    const g = x.createLinearGradient(cx, cy - ry, cx, cy + ry); g.addColorStop(0, this.shade(col, 0.3)); g.addColorStop(1, this.shade(col, -0.35));
    x.fillStyle = g; x.fill(); x.lineWidth = Math.max(0.6, ry * 0.2); x.strokeStyle = this.shade(col, -0.6); x.stroke();
    if (band) { x.beginPath(); x.ellipse(cx, cy, rx * 0.8, ry * 0.8, 0, 0, Math.PI * 2); x.lineWidth = ry * 0.28; x.strokeStyle = band; x.stroke(); }
    x.beginPath(); x.ellipse(cx, cy, rx * 0.55, ry * 0.5, 0, 0, Math.PI * 2); x.fillStyle = '#141414'; x.fill();
    x.restore();
  },
  // Square sail seen from above: a yard across the beam with the cloth bellied toward the bow.
  squareSail(x, mx, span, belly, col, thick) {
    x.save();
    x.beginPath();
    x.moveTo(mx, -span / 2); x.quadraticCurveTo(mx + belly * 2.1, 0, mx, span / 2);
    x.lineTo(mx - thick, span / 2 * 0.94); x.quadraticCurveTo(mx + belly * 1.4 - thick, 0, mx - thick, -span / 2 * 0.94);
    x.closePath();
    const g = x.createLinearGradient(mx - thick, 0, mx + belly * 2, 0);
    g.addColorStop(0, this.shade(col, -0.32)); g.addColorStop(0.6, col); g.addColorStop(1, this.shade(col, 0.25));
    x.fillStyle = g; x.fill();
    x.save(); x.clip(); x.strokeStyle = 'rgba(120,100,70,.25)'; x.lineWidth = Math.max(0.5, thick * 0.08);
    for (let i = -2; i <= 2; i++) { const yy = i * span / 6; x.beginPath(); x.moveTo(mx - thick, yy); x.lineTo(mx + belly * 2, yy); x.stroke(); }
    x.restore();
    x.lineWidth = Math.max(0.5, thick * 0.12); x.strokeStyle = this.shade(col, -0.5); x.stroke();
    // yard
    x.lineWidth = Math.max(0.8, thick * 0.12); x.strokeStyle = '#4a3220';
    x.beginPath(); x.moveTo(mx - thick * 0.15, -span / 2 * 1.02); x.lineTo(mx - thick * 0.15, span / 2 * 1.02); x.stroke();
    x.restore();
  },
  // Fore-and-aft sail along the centreline (lateen, gaff, jib), swung out a little to one side.
  foreAftSail(x, x0, x1, swing, col) {
    x.save();
    x.beginPath(); x.moveTo(x0, 0); x.quadraticCurveTo((x0 + x1) / 2, swing * 1.6, x1, swing * 0.5); x.lineTo(x0, swing * 0.2); x.closePath();
    const g = x.createLinearGradient(0, 0, 0, swing * 1.6); g.addColorStop(0, this.shade(col, -0.25)); g.addColorStop(1, this.shade(col, 0.2));
    x.fillStyle = g; x.fill(); x.lineWidth = Math.max(0.5, Math.abs(swing) * 0.06); x.strokeStyle = this.shade(col, -0.5); x.stroke();
    x.lineWidth = Math.max(0.7, Math.abs(swing) * 0.08); x.strokeStyle = '#4a3220'; x.beginPath(); x.moveTo(x0, 0); x.lineTo(x1, swing * 0.5); x.stroke();
    x.restore();
  },
  // Battened junk sail: a fan of cloth with ribs, set at an angle.
  junkSail(x, mx, span, col) {
    x.save(); x.translate(mx, 0); x.rotate(-0.32);
    const d = span * 0.5;
    x.beginPath(); x.moveTo(0, -span / 2); x.quadraticCurveTo(d, 0, 0, span / 2); x.lineTo(-d * 0.5, span / 2 * 0.92); x.quadraticCurveTo(d * 0.4, 0, -d * 0.5, -span / 2 * 0.92); x.closePath();
    const g = x.createLinearGradient(-d * 0.5, 0, d, 0); g.addColorStop(0, this.shade(col, -0.35)); g.addColorStop(1, this.shade(col, 0.18));
    x.fillStyle = g; x.fill(); x.lineWidth = Math.max(0.5, span * 0.02); x.strokeStyle = this.shade(col, -0.55); x.stroke();
    x.strokeStyle = 'rgba(40,25,10,.55)'; x.lineWidth = Math.max(0.5, span * 0.018);
    for (let i = -3; i <= 3; i++) { const y = i * span / 8; x.beginPath(); x.moveTo(-d * 0.45, y * 0.95); x.quadraticCurveTo(d * 0.5, y, d * 0.02 + Math.abs(i) * -d * 0.02, y * 1.02); x.stroke(); }
    x.restore();
  },
  rigging(x, pts, w) { x.save(); x.strokeStyle = 'rgba(40,25,15,.45)'; x.lineWidth = w; x.beginPath(); for (const [a, b, c, d] of pts) { x.moveTo(a, b); x.lineTo(c, d); } x.stroke(); x.restore(); },

  // ------------------------------------------------------------------ warships and merchants
  // type: transport | destroyer | cruiser | submarine | carrier | merchant (+ variant 0..2)
  ship(tier, type, variant) {
    variant = variant || 0;
    const key = 'ship:' + tier + ':' + type + ':' + variant;
    if (this.cache.has(key)) return this.cache.get(key);
    const S = 220; // sprite length in pixels before shrinking
    const f = this['ship_' + tier] || this.ship_modern;
    return f.call(this, key, S, type, variant);
  },

  ship_khans(key, S, type, v) {
    const self = this;
    if (type === 'destroyer') { // war galley: slim, long oar banks, one lateen sail
      return this.make(key, S, S * 0.2, (x, L, W) => {
        self.oars(x, L * 0.62, W * 0.5, 13, '#5a3a1e');
        self.hullBody(x, L, W, { hull: '#6b4423', deck: '#a77b4f', bow: 1, stern: 'point', planks: true });
        x.fillStyle = '#7a1f1f'; x.fillRect(-L * 0.42, -W * 0.22, L * 0.12, W * 0.44); // stern awning
        self.foreAftSail(x, L * 0.25, -L * 0.25, -W * 1.4, '#d9c49a');
        x.fillStyle = '#5a3a1e'; x.beginPath(); x.arc(L * 0.05, 0, W * 0.08, 0, 7); x.fill();
        return { flag: [-L * 0.47, 0] };
      });
    }
    if (type === 'submarine') { // raider: small fast ship, dark sail
      return this.make(key, S * 0.6, S * 0.6 * 0.24, (x, L, W) => {
        self.hullBody(x, L, W, { hull: '#3e2a1a', deck: '#7d5b3b', bow: 0.9, stern: 'round', planks: true });
        self.foreAftSail(x, L * 0.3, -L * 0.3, W * 1.3, '#5b4a3a');
        return { flag: [-L * 0.46, 0] };
      });
    }
    // junks: transport, merchant (cargo), cruiser (great junk), carrier (admiral flagship)
    const big = type === 'carrier' ? 1.25 : type === 'cruiser' ? 1.05 : 0.85;
    const masts = type === 'carrier' ? 5 : type === 'cruiser' ? 4 : 3;
    const sail = type === 'merchant' || type === 'transport' ? (v === 1 ? '#c9a46a' : '#b5754a') : '#9e3b2c';
    const L0 = S * big, W0 = L0 * 0.3;
    return this.make(key, L0, W0, (x, L, W) => {
      self.hullBody(x, L, W, { hull: '#5c3b22', deck: '#9a7048', bow: 0.15, stern: 'square', planks: true, deckInset: 0.86 });
      // raised poop deck and cabin
      self.box(x, -L * 0.36, 0, L * 0.18, W * 0.62, '#7a5434', W * 0.05);
      x.fillStyle = '#2d1d10'; x.fillRect(-L * 0.36 - L * 0.07, -W * 0.2, L * 0.03, W * 0.4);
      if (type !== 'merchant') { // shields along the rail
        x.fillStyle = '#c8a04a';
        for (let i = 0; i < 9; i++) { const px = -L * 0.25 + i * L * 0.07; x.beginPath(); x.arc(px, -W * 0.4, W * 0.045, 0, 7); x.arc(px, W * 0.4, W * 0.045, 0, 7); x.fill(); }
      } else { self.box(x, L * 0.05, 0, L * 0.18, W * 0.42, '#6e4c2c', W * 0.03); }
      for (let i = 0; i < masts; i++) {
        const mx = L * 0.32 - i * L * 0.64 / (masts - 1 || 1) * (masts > 1 ? 1 : 0);
        const span = W * (1.5 - Math.abs(i - (masts - 1) / 2) * 0.18);
        self.junkSail(x, mx, span, sail);
      }
      return { flag: [-L * 0.47, 0] };
    });
  },
  oars(x, len, reach, n, col) {
    x.save(); x.strokeStyle = col; x.lineWidth = Math.max(1, reach * 0.06);
    for (let i = 0; i < n; i++) {
      const px = -len / 2 + i * len / (n - 1);
      x.beginPath(); x.moveTo(px, -reach * 0.2); x.lineTo(px - reach * 0.35, -reach * 1.45); x.moveTo(px, reach * 0.2); x.lineTo(px - reach * 0.35, reach * 1.45); x.stroke();
    }
    x.restore();
  },

  ship_sail(key, S, type, v) {
    const self = this, napoleonic = G.E && G.E.year >= 1700;
    const spec = {
      merchant: { k: 0.72, r: 0.3, masts: 3, guns: 0, hull: v === 1 ? '#5b3a1f' : '#6b4526', sail: '#e9dfc5', castles: true },
      transport: { k: 0.82, r: 0.3, masts: 3, guns: 0, hull: '#5e3d22', sail: '#e6dcc2', castles: true },
      destroyer: { k: 0.78, r: 0.24, masts: napoleonic ? 3 : 2, guns: 8, hull: napoleonic ? '#2b2620' : '#6a4423', sail: '#f2ead6', band: napoleonic ? '#d9b74a' : null },
      submarine: { k: 0.55, r: 0.24, masts: 2, guns: 4, hull: '#2a2a2a', sail: '#cfc5ad', fa: true },
      cruiser: { k: 1.0, r: 0.27, masts: 3, guns: 13, hull: napoleonic ? '#2a2520' : '#6a4021', sail: '#f2ead6', band: napoleonic ? '#e0bd52' : '#b8902e', castles: !napoleonic },
      carrier: { k: 1.15, r: 0.28, masts: 3, guns: 16, hull: napoleonic ? '#252220' : '#5e3a1e', sail: '#f5eedc', band: '#e3c060', castles: !napoleonic, twoDecks: true },
    }[type] || { k: 0.8, r: 0.28, masts: 3, guns: 0, hull: '#6b4526', sail: '#e9dfc5' };
    const L0 = S * spec.k, W0 = L0 * spec.r;
    return this.make(key, L0, W0, (x, L, W) => {
      // bowsprit
      x.strokeStyle = '#3c2814'; x.lineWidth = W * 0.07; x.beginPath(); x.moveTo(L * 0.4, 0); x.lineTo(L * 0.62, 0); x.stroke();
      self.hullBody(x, L, W, { hull: spec.hull, deck: '#a98256', bow: 0.55, stern: 'round', planks: true });
      if (spec.band) { // painted gun stripe along the sides
        x.save(); self.hull(x, L * 0.97, W * 0.97, 0.55, 'round'); x.lineWidth = W * 0.05; x.strokeStyle = spec.band; x.stroke(); x.restore();
      }
      if (spec.guns) { // gunports: little dark muzzles along both sides
        x.fillStyle = '#151210';
        const rows = spec.twoDecks ? [0.43, 0.36] : [0.41];
        for (const ry of rows) for (let i = 0; i < spec.guns; i++) {
          const px = -L * 0.34 + i * (L * 0.66) / (spec.guns - 1 || 1);
          x.fillRect(px - W * 0.03, -W * ry - W * 0.03, W * 0.06, W * 0.06); x.fillRect(px - W * 0.03, W * ry - W * 0.03, W * 0.06, W * 0.06);
        }
      }
      if (spec.castles) { self.box(x, -L * 0.36, 0, L * 0.2, W * 0.72, self.shade(spec.hull, 0.15), W * 0.06); self.box(x, L * 0.3, 0, L * 0.12, W * 0.5, self.shade(spec.hull, 0.15), W * 0.06); }
      else { self.box(x, -L * 0.38, 0, L * 0.14, W * 0.6, '#8d6a44', W * 0.04); }
      // hatches and the ship's boat
      x.fillStyle = '#3d2a17'; x.fillRect(-L * 0.08, -W * 0.1, L * 0.06, W * 0.2); x.fillRect(L * 0.1, -W * 0.08, L * 0.05, W * 0.16);
      if (spec.fa) {
        self.foreAftSail(x, L * 0.18, -L * 0.38, W * 1.1, spec.sail);
        self.foreAftSail(x, L * 0.45, L * 0.15, W * 0.7, spec.sail);
        return { flag: [-L * 0.47, 0] };
      }
      const mxs = spec.masts === 3 ? [L * 0.22, -L * 0.02, -L * 0.25] : [L * 0.16, -L * 0.16];
      // rigging (shrouds) under the sails
      const rig = []; for (const mx of mxs) rig.push([mx, 0, mx - L * 0.04, -W * 0.5], [mx, 0, mx - L * 0.04, W * 0.5]);
      self.rigging(x, rig, Math.max(0.6, W * 0.015));
      // jib between foremast and bowsprit
      self.foreAftSail(x, L * 0.6, mxs[0] + L * 0.02, W * 0.18, spec.sail);
      mxs.forEach((mx, i) => {
        const last = i === mxs.length - 1 && spec.masts === 3;
        if (last && !napoleonic) { self.foreAftSail(x, mx, mx - L * 0.22, -W * 0.9, spec.sail); return; } // lateen mizzen
        const span = W * (i === 0 ? 1.55 : last ? 1.25 : 1.75);
        self.squareSail(x, mx, span, W * 0.16, spec.sail, W * 0.2);        // course
        self.squareSail(x, mx + W * 0.1, span * 0.8, W * 0.12, self.shade(spec.sail, 0.05), W * 0.15); // topsail
        if (napoleonic) self.squareSail(x, mx + W * 0.18, span * 0.58, W * 0.08, self.shade(spec.sail, 0.1), W * 0.1); // topgallant
        x.fillStyle = '#3c2814'; x.beginPath(); x.arc(mx + L * 0.02, 0, W * 0.05, 0, 7); x.fill();
      });
      if (napoleonic && spec.masts === 3) self.foreAftSail(x, mxs[2] - L * 0.01, -L * 0.48, -W * 0.25, spec.sail); // spanker
      return { flag: [-L * 0.5, 0] };
    });
  },

  ship_steam(key, S, type, v) {
    const self = this, ww2 = G.E && G.E.year >= 1930, grey = ww2 ? '#7f8a93' : '#8a8f8f', deckGrey = ww2 ? '#9aa4ac' : '#a3a6a2';
    if (type === 'merchant' || type === 'transport') {
      const tanker = type === 'merchant' && v === 2, k = tanker ? 0.95 : type === 'transport' ? 0.85 : 0.8;
      const hull = type === 'transport' ? (ww2 ? '#5f6b73' : '#2e3236') : (v === 1 ? '#2a2a2c' : '#3b2b26');
      return this.make(key, S * k, S * k * 0.19, (x, L, W) => {
        self.hullBody(x, L, W, { hull, deck: tanker ? '#7a3b2c' : '#8c5a3c', bow: 0.75, stern: 'round', deckInset: 0.86 });
        let funnels;
        if (tanker) {
          x.strokeStyle = '#2a1a14'; x.lineWidth = W * 0.05; x.beginPath(); x.moveTo(L * 0.4, 0); x.lineTo(-L * 0.28, 0); x.stroke();
          x.lineWidth = W * 0.025; for (let i = 0; i < 9; i++) { const px = L * 0.34 - i * L * 0.075; x.beginPath(); x.moveTo(px, -W * 0.3); x.lineTo(px, W * 0.3); x.stroke(); }
          self.box(x, -L * 0.36, 0, L * 0.14, W * 0.7, '#f1ece2', W * 0.05);
          self.funnel(x, -L * 0.42, 0, W * 0.16, W * 0.14, '#c9b48a', '#1d1d1d'); funnels = [[-L * 0.42, 0]];
        } else {
          for (const hx of [L * 0.3, L * 0.17, -L * 0.2, -L * 0.33]) self.box(x, hx, 0, L * 0.08, W * 0.52, '#4d3a2a', W * 0.03);
          self.box(x, 0, 0, L * 0.2, W * 0.74, '#efe9dd', W * 0.05);
          self.box(x, L * 0.02, 0, L * 0.1, W * 0.5, '#e2dacb', W * 0.04);
          const band = type === 'transport' ? (ww2 ? null : '#b23a2a') : (v === 1 ? '#c8a12a' : '#b23a2a');
          self.funnel(x, -L * 0.06, 0, W * 0.17, W * 0.15, type === 'transport' && ww2 ? '#6f7b83' : '#1f1f1f', band); funnels = [[-L * 0.06, 0]];
          // derricks and masts
          x.strokeStyle = '#2b2018'; x.lineWidth = W * 0.035;
          for (const mx of [L * 0.235, -L * 0.265]) { x.beginPath(); x.arc(mx, 0, W * 0.05, 0, 7); x.fillStyle = '#2b2018'; x.fill(); x.beginPath(); x.moveTo(mx, 0); x.lineTo(mx + L * 0.06, -W * 0.15); x.moveTo(mx, 0); x.lineTo(mx - L * 0.06, W * 0.15); x.stroke(); }
          if (type === 'transport') { x.fillStyle = '#d9d3c4'; for (let i = 0; i < 3; i++) { x.beginPath(); x.ellipse(-L * 0.1 + i * L * 0.08, -W * 0.36, L * 0.03, W * 0.06, 0, 0, 7); x.ellipse(-L * 0.1 + i * L * 0.08, W * 0.36, L * 0.03, W * 0.06, 0, 0, 7); x.fill(); } }
        }
        return { flag: [-L * 0.49, 0], funnels };
      });
    }
    if (type === 'submarine') {
      return this.make(key, S * 0.6, S * 0.6 * 0.14, (x, L, W) => {
        self.hull(x, L, W, 0.4, 'point');
        x.fillStyle = self.beamGrad(x, W, ww2 ? '#4a5258' : '#56584f', 0.25, -0.45); x.fill(); x.lineWidth = 1.2; x.strokeStyle = '#1c1f22'; x.stroke();
        x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(-L * 0.35, -W * 0.08, L * 0.65, W * 0.16);
        self.box(x, L * 0.02, 0, L * 0.16, W * 0.5, ww2 ? '#3d4449' : '#4a4c44', W * 0.2);
        x.strokeStyle = '#1b1e20'; x.lineWidth = W * 0.12; x.beginPath(); x.moveTo(L * 0.18, 0); x.lineTo(L * 0.26, 0); x.stroke(); // deck gun
        x.fillStyle = '#1b1e20'; x.beginPath(); x.arc(L * 0.17, 0, W * 0.12, 0, 7); x.fill();
        return { flag: [-L * 0.02, 0] };
      });
    }
    if (type === 'destroyer') {
      return this.make(key, S * 0.62, S * 0.62 * 0.19, (x, L, W) => {
        self.hullBody(x, L, W, { hull: grey, deck: deckGrey, bow: 1, stern: 'round', deckInset: 0.82 });
        self.turret(x, L * 0.3, 0, W * 0.22, 1, ww2 ? 2 : 1, grey);
        self.turret(x, -L * 0.36, 0, W * 0.22, -1, ww2 ? 2 : 1, grey);
        if (ww2) self.turret(x, L * 0.19, 0, W * 0.2, 1, 2, grey);
        self.box(x, L * 0.08, 0, L * 0.12, W * 0.58, self.shade(grey, 0.12), W * 0.06);
        self.box(x, L * 0.1, 0, L * 0.05, W * 0.36, self.shade(grey, 0.25), W * 0.04);
        const fx = ww2 ? [-L * 0.03, -L * 0.13] : [-L * 0.0, -L * 0.08, -L * 0.16, -L * 0.24];
        fx.forEach((f) => self.funnel(x, f, 0, W * 0.15, W * 0.17, self.shade(grey, -0.1), '#2a2a2a'));
        // torpedo tubes
        x.fillStyle = '#4d555b'; x.fillRect(-L * 0.25, -W * 0.06, L * 0.1, W * 0.12);
        return { flag: [-L * 0.48, 0], funnels: fx.map((f) => [f, 0]) };
      });
    }
    if (type === 'carrier') {
      return this.make(key, S * 1.2, S * 1.2 * 0.2, (x, L, W) => {
        x.save(); self.hull(x, L * 0.96, W * 0.82, 0.8, 'square'); x.fillStyle = self.beamGrad(x, W, grey); x.fill(); x.strokeStyle = '#2f3438'; x.lineWidth = 1.2; x.stroke(); x.restore();
        // flight deck
        x.beginPath(); x.moveTo(L * 0.44, -W * 0.3); x.lineTo(L * 0.47, 0); x.lineTo(L * 0.44, W * 0.3); x.lineTo(-L * 0.49, W * 0.36); x.lineTo(-L * 0.49, -W * 0.36); x.closePath();
        x.fillStyle = self.beamGrad(x, W, ww2 ? '#6b5a45' : '#7e7a6c', 0.12, -0.2); x.fill(); x.lineWidth = 1.3; x.strokeStyle = '#2b2a26'; x.stroke();
        x.save(); x.clip(); x.strokeStyle = 'rgba(30,20,10,.18)'; x.lineWidth = 0.8; for (let y = -W * 0.36; y < W * 0.36; y += W * 0.045) { x.beginPath(); x.moveTo(-L / 2, y); x.lineTo(L / 2, y); x.stroke(); } x.restore();
        x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = W * 0.02; x.setLineDash([L * 0.03, L * 0.02]); x.beginPath(); x.moveTo(L * 0.42, 0); x.lineTo(-L * 0.46, 0); x.stroke(); x.setLineDash([]);
        x.fillStyle = 'rgba(255,255,255,.7)'; x.fillRect(L * 0.06, -W * 0.18, L * 0.1, W * 0.36); x.fillStyle = 'rgba(70,60,45,.9)'; x.fillRect(L * 0.075, -W * 0.15, L * 0.07, W * 0.3); // elevator
        // island on the starboard side
        self.box(x, L * 0.02, W * 0.36, L * 0.18, W * 0.16, self.shade(grey, 0.1), W * 0.04);
        self.funnel(x, -L * 0.02, W * 0.37, W * 0.1, W * 0.07, '#3a3d40');
        // parked aircraft
        for (let i = 0; i < 6; i++) self.plane(x, -L * 0.38 + (i % 3) * L * 0.07, (i < 3 ? -1 : 1) * W * 0.14, W * 0.17, ww2 ? '#6b7d6a' : '#8b8f78');
        return { flag: [-L * 0.49, W * 0.3], funnels: [[-L * 0.02, W * 0.37]] };
      });
    }
    // cruiser: dreadnought / battleship
    return this.make(key, S * 0.95, S * 0.95 * 0.24, (x, L, W) => {
      self.hullBody(x, L, W, { hull: grey, deck: ww2 ? '#b69468' : deckGrey, bow: 0.85, stern: 'round', planks: ww2, deckInset: 0.84 });
      const tr = W * 0.2, bar = ww2 ? 3 : 2;
      self.turret(x, L * 0.32, 0, tr, 1, bar, grey, tr * 2.4); self.turret(x, L * 0.2, 0, tr, 1, bar, grey, tr * 2.4);
      self.turret(x, -L * 0.24, 0, tr, -1, bar, grey, tr * 2.4); self.turret(x, -L * 0.36, 0, tr, -1, bar, grey, tr * 2.4);
      // secondary guns
      for (const sx of [L * 0.08, -L * 0.02, -L * 0.12]) { self.turret(x, sx, -W * 0.3, W * 0.07, 1, 2, grey); self.turret(x, sx, W * 0.3, W * 0.07, 1, 2, grey); }
      self.box(x, L * 0.04, 0, L * 0.2, W * 0.52, self.shade(grey, 0.1), W * 0.05);
      self.box(x, L * 0.09, 0, L * 0.07, W * 0.34, self.shade(grey, 0.22), W * 0.04);
      const fx = ww2 ? [-L * 0.06] : [-L * 0.02, -L * 0.12];
      fx.forEach((f) => self.funnel(x, f, 0, W * 0.13, W * 0.12, self.shade(grey, -0.1), '#2a2a2a'));
      x.fillStyle = '#3d4549'; x.beginPath(); x.arc(-L * 0.15, 0, W * 0.05, 0, 7); x.fill(); // mainmast
      return { flag: [-L * 0.49, 0], funnels: fx.map((f) => [f, 0]) };
    });
  },
  plane(x, cx, cy, s, col) {
    x.save(); x.translate(cx, cy); x.fillStyle = col; x.strokeStyle = this.shade(col, -0.5); x.lineWidth = Math.max(0.5, s * 0.06);
    x.beginPath(); x.ellipse(0, 0, s * 0.5, s * 0.08, 0, 0, 7); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(s * 0.12, -s * 0.5); x.lineTo(s * 0.2, -s * 0.5); x.lineTo(s * 0.24, s * 0.5); x.lineTo(s * 0.12, s * 0.5); x.closePath(); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(-s * 0.38, -s * 0.18); x.lineTo(-s * 0.32, -s * 0.18); x.lineTo(-s * 0.32, s * 0.18); x.lineTo(-s * 0.38, s * 0.18); x.closePath(); x.fill();
    x.restore();
  },
  jet(x, cx, cy, s, col) {
    x.save(); x.translate(cx, cy); x.fillStyle = col; x.strokeStyle = this.shade(col, -0.5); x.lineWidth = Math.max(0.5, s * 0.05);
    x.beginPath(); x.moveTo(s * 0.5, 0); x.lineTo(s * 0.05, -s * 0.08); x.lineTo(-s * 0.1, -s * 0.42); x.lineTo(-s * 0.22, -s * 0.42); x.lineTo(-s * 0.2, -s * 0.1); x.lineTo(-s * 0.4, -s * 0.18); x.lineTo(-s * 0.48, -s * 0.18);
    x.lineTo(-s * 0.45, 0); x.lineTo(-s * 0.48, s * 0.18); x.lineTo(-s * 0.4, s * 0.18); x.lineTo(-s * 0.2, s * 0.1); x.lineTo(-s * 0.22, s * 0.42); x.lineTo(-s * 0.1, s * 0.42); x.lineTo(s * 0.05, s * 0.08); x.closePath();
    x.fill(); x.stroke(); x.restore();
  },

  ship_modern(key, S, type, v) {
    const self = this, grey = '#8e979e', deck = '#7c858b';
    if (type === 'merchant' || type === 'transport') {
      if (type === 'transport') { // amphibious assault ship: flat deck, island, landing spots
        return this.make(key, S * 0.95, S * 0.95 * 0.2, (x, L, W) => {
          self.hullBody(x, L, W, { hull: grey, deck: '#5d6469', bow: 0.5, stern: 'square', deckInset: 0.9 });
          x.strokeStyle = 'rgba(255,255,255,.7)'; x.lineWidth = W * 0.018;
          for (let i = 0; i < 5; i++) { const px = L * 0.3 - i * L * 0.16; x.beginPath(); x.arc(px, -W * 0.08, W * 0.12, 0, 7); x.stroke(); }
          self.box(x, -L * 0.02, W * 0.33, L * 0.2, W * 0.16, '#a0a8ae', W * 0.03);
          self.funnel(x, -L * 0.05, W * 0.34, W * 0.06, W * 0.05, '#2d3135');
          self.plane(x, L * 0.12, -W * 0.1, W * 0.3, '#5b6a52');
          return { flag: [-L * 0.48, W * 0.3] };
        });
      }
      if (v === 2) { // tanker
        return this.make(key, S * 1.05, S * 1.05 * 0.2, (x, L, W) => {
          self.hullBody(x, L, W, { hull: '#252a30', deck: '#9e3b2f', bow: 0.5, stern: 'square', deckInset: 0.9 });
          x.strokeStyle = '#d8d2c4'; x.lineWidth = W * 0.035; x.beginPath(); x.moveTo(L * 0.42, -W * 0.05); x.lineTo(-L * 0.3, -W * 0.05); x.moveTo(L * 0.42, W * 0.05); x.lineTo(-L * 0.3, W * 0.05); x.stroke();
          x.lineWidth = W * 0.02; for (let i = 0; i < 12; i++) { const px = L * 0.38 - i * L * 0.058; x.beginPath(); x.moveTo(px, -W * 0.34); x.lineTo(px, W * 0.34); x.stroke(); }
          x.fillStyle = '#e9e5dc'; x.fillRect(L * 0.02, -W * 0.38, L * 0.03, W * 0.76);
          self.box(x, -L * 0.39, 0, L * 0.12, W * 0.78, '#f2efe8', W * 0.04);
          self.funnel(x, -L * 0.45, 0, W * 0.09, W * 0.11, '#d8d2c4', '#2d4f8a');
          return { flag: [-L * 0.5, 0], funnels: [[-L * 0.45, 0]] };
        });
      }
      // container ship: rows of coloured box stacks, bridge near the stern
      return this.make(key, S * 1.05, S * 1.05 * 0.19, (x, L, W) => {
        self.hullBody(x, L, W, { hull: v === 1 ? '#1f3f66' : '#26292e', deck: '#4f555b', bow: 0.6, stern: 'square', deckInset: 0.92 });
        const cols = ['#c0392b', '#2e86c1', '#d68910', '#1e8449', '#7d3c98', '#cfd8dc', '#a04000', '#1abc9c', '#5d6d7e', '#f4d03f'];
        let seed = 7 + v * 31; const r = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 11; i++) {
          const bx = L * 0.36 - i * L * 0.066; if (i === 9) continue;
          for (let j = -3; j <= 3; j++) {
            if (r() < 0.08) continue;
            const c = cols[Math.floor(r() * cols.length)];
            self.box(x, bx, j * W * 0.1, L * 0.058, W * 0.092, c, 0.5, self.shade(c, -0.45));
          }
        }
        self.box(x, -L * 0.33, 0, L * 0.06, W * 0.98, '#f0ede6', W * 0.02);
        self.funnel(x, -L * 0.43, 0, W * 0.07, W * 0.1, '#e6e2d8', '#c0392b');
        return { flag: [-L * 0.5, 0], funnels: [[-L * 0.43, 0]] };
      });
    }
    if (type === 'submarine') {
      return this.make(key, S * 0.62, S * 0.62 * 0.14, (x, L, W) => {
        x.beginPath(); x.ellipse(0, 0, L / 2, W / 2, 0, 0, 7);
        x.fillStyle = self.beamGrad(x, W, '#2b3035', 0.22, -0.5); x.fill(); x.lineWidth = 1.2; x.strokeStyle = '#0f1214'; x.stroke();
        x.fillStyle = 'rgba(255,255,255,.07)'; x.beginPath(); x.ellipse(-L * 0.02, -W * 0.12, L * 0.38, W * 0.12, 0, 0, 7); x.fill();
        self.box(x, L * 0.15, 0, L * 0.12, W * 0.32, '#1e2226', W * 0.12);
        x.strokeStyle = '#1e2226'; x.lineWidth = W * 0.12; x.beginPath(); x.moveTo(L * 0.15, -W * 0.4); x.lineTo(L * 0.15, W * 0.4); x.stroke();
        x.beginPath(); x.moveTo(-L * 0.46, -W * 0.45); x.lineTo(-L * 0.46, W * 0.45); x.stroke();
        return { flag: [L * 0.1, 0] };
      });
    }
    if (type === 'carrier') {
      return this.make(key, S * 1.3, S * 1.3 * 0.24, (x, L, W) => {
        x.save(); self.hull(x, L * 0.9, W * 0.55, 0.7, 'square'); x.fillStyle = self.beamGrad(x, W, grey); x.fill(); x.restore();
        // angled flight deck
        x.beginPath();
        x.moveTo(L * 0.45, -W * 0.16); x.lineTo(L * 0.47, W * 0.08); x.lineTo(L * 0.1, W * 0.28); x.lineTo(-L * 0.42, W * 0.32); x.lineTo(-L * 0.49, W * 0.2);
        x.lineTo(-L * 0.49, -W * 0.18); x.lineTo(-L * 0.2, -W * 0.48); x.lineTo(-L * 0.02, -W * 0.48); x.lineTo(L * 0.2, -W * 0.24); x.closePath();
        x.fillStyle = self.beamGrad(x, W, '#5e656b', 0.1, -0.15); x.fill(); x.lineWidth = 1.4; x.strokeStyle = '#25292c'; x.stroke();
        x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = W * 0.012; x.setLineDash([L * 0.025, L * 0.018]);
        x.beginPath(); x.moveTo(-L * 0.47, W * 0.12); x.lineTo(-L * 0.05, -W * 0.42); x.stroke();
        x.beginPath(); x.moveTo(L * 0.44, -W * 0.06); x.lineTo(-L * 0.2, -W * 0.06); x.stroke(); x.setLineDash([]);
        x.strokeStyle = 'rgba(240,200,60,.8)'; x.beginPath(); x.moveTo(-L * 0.47, W * 0.1); x.lineTo(-L * 0.03, -W * 0.46); x.stroke();
        x.strokeStyle = 'rgba(30,30,30,.6)'; x.lineWidth = W * 0.01; x.beginPath(); x.moveTo(L * 0.42, -W * 0.12); x.lineTo(L * 0.18, -W * 0.12); x.moveTo(L * 0.42, W * 0.0); x.lineTo(L * 0.18, W * 0.0); x.stroke();
        // island
        self.box(x, L * 0.02, W * 0.24, L * 0.1, W * 0.1, '#a3abb1', W * 0.02);
        self.box(x, L * 0.035, W * 0.24, L * 0.04, W * 0.06, '#c3cacf', W * 0.01);
        for (let i = 0; i < 9; i++) self.jet(x, -L * 0.36 + (i % 5) * L * 0.07, W * (i < 5 ? 0.16 : 0.05) + (i % 2) * W * 0.02, W * 0.16, '#9aa2a8');
        for (let i = 0; i < 3; i++) self.jet(x, L * 0.3 - i * L * 0.06, -W * 0.12 - (i % 2) * W * 0.04, W * 0.16, '#9aa2a8');
        return { flag: [-L * 0.48, W * 0.25] };
      });
    }
    const big = type === 'cruiser';
    return this.make(key, S * (big ? 0.82 : 0.66), S * (big ? 0.82 : 0.66) * 0.18, (x, L, W) => {
      self.hullBody(x, L, W, { hull: grey, deck, bow: 0.9, stern: 'square', deckInset: 0.86 });
      x.save(); x.translate(L * 0.36, 0); x.fillStyle = '#5a6267'; x.beginPath(); x.arc(0, 0, W * 0.13, 0, 7); x.fill(); x.strokeStyle = '#3a4045'; x.lineWidth = W * 0.07; x.beginPath(); x.moveTo(0, 0); x.lineTo(L * 0.08, 0); x.stroke(); x.restore();
      const vls = (cx, n) => { x.fillStyle = '#4b5257'; x.fillRect(cx - n * W * 0.04, -W * 0.18, n * W * 0.08, W * 0.36); x.strokeStyle = 'rgba(20,20,20,.5)'; x.lineWidth = 0.6;
        for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(cx - n * W * 0.04 + i * W * 0.08, -W * 0.18); x.lineTo(cx - n * W * 0.04 + i * W * 0.08, W * 0.18); x.stroke(); }
        for (let j = 0; j <= 4; j++) { x.beginPath(); x.moveTo(cx - n * W * 0.04, -W * 0.18 + j * W * 0.09); x.lineTo(cx + n * W * 0.04, -W * 0.18 + j * W * 0.09); x.stroke(); } };
      vls(L * 0.22, big ? 6 : 4);
      if (big) vls(-L * 0.24, 6);
      // angular superstructure
      x.beginPath(); x.moveTo(L * 0.14, -W * 0.3); x.lineTo(L * 0.16, 0); x.lineTo(L * 0.14, W * 0.3); x.lineTo(-L * 0.12, W * 0.34); x.lineTo(-L * 0.12, -W * 0.34); x.closePath();
      x.fillStyle = self.beamGrad(x, W, '#a7afb5', 0.15, -0.3); x.fill(); x.lineWidth = 1; x.strokeStyle = '#4a5156'; x.stroke();
      x.beginPath(); x.moveTo(L * 0.08, -W * 0.16); x.lineTo(L * 0.1, 0); x.lineTo(L * 0.08, W * 0.16); x.lineTo(-L * 0.02, W * 0.18); x.lineTo(-L * 0.02, -W * 0.18); x.closePath();
      x.fillStyle = '#bdc4c9'; x.fill(); x.stroke();
      self.disc(x, L * 0.03, 0, W * 0.08, '#d9dde0');
      self.funnel(x, -L * 0.08, 0, W * 0.09, W * 0.12, '#6c7479');
      // helipad
      x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = W * 0.02; x.beginPath(); x.arc(-L * 0.38, 0, W * 0.24, 0, 7); x.stroke();
      x.lineWidth = W * 0.03; x.beginPath(); x.moveTo(-L * 0.41, -W * 0.1); x.lineTo(-L * 0.41, W * 0.1); x.moveTo(-L * 0.35, -W * 0.1); x.lineTo(-L * 0.35, W * 0.1); x.moveTo(-L * 0.41, 0); x.lineTo(-L * 0.35, 0); x.stroke();
      return { flag: [-L * 0.49, 0], funnels: [[-L * 0.08, 0]] };
    });
  },

  // ------------------------------------------------------------------ trains and caravans
  // Each car is its own sprite so a train can bend along the track. kind: loco | tender | box | tank | coal | coach | flat | hsr-nose | hsr-car
  car(tier, kind) {
    const key = 'car:' + tier + ':' + kind;
    if (this.cache.has(key)) return this.cache.get(key);
    const self = this, L = 120, W = 34;
    const draw = {
      loco: (x) => { // steam locomotive: boiler, smokebox, chimney, dome, cab
        x.fillStyle = '#26221f'; x.fillRect(-L / 2, -W / 2, L, W);
        const g = x.createLinearGradient(0, -W * 0.36, 0, W * 0.36); g.addColorStop(0, '#5a5550'); g.addColorStop(0.35, '#2b2724'); g.addColorStop(1, '#0d0b0a');
        x.fillStyle = g; x.beginPath(); x.roundRect(-L * 0.28, -W * 0.36, L * 0.74, W * 0.72, W * 0.36); x.fill();
        x.strokeStyle = '#c8a84a'; x.lineWidth = 2; for (const bx of [-L * 0.12, L * 0.08, L * 0.26]) { x.beginPath(); x.moveTo(bx, -W * 0.36); x.lineTo(bx, W * 0.36); x.stroke(); }
        self.disc(x, L * 0.36, 0, W * 0.15, '#1a1716', '#000'); self.disc(x, L * 0.12, 0, W * 0.16, '#c8a84a', '#6d5a22');
        x.fillStyle = '#b02a20'; x.fillRect(L * 0.46, -W * 0.5, L * 0.04, W);
        self.box(x, -L * 0.38, 0, L * 0.22, W * 0.98, '#3b2f2a', 3); x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(-L * 0.47, -W * 0.45, L * 0.2, W * 0.15);
        return { smoke: [[L * 0.36, 0]] };
      },
      tender: (x) => { self.box(x, 0, 0, L * 0.92, W, '#2a2522', 4); const g = x.createRadialGradient(0, 0, 2, 0, 0, L * 0.4); g.addColorStop(0, '#3a3a3a'); g.addColorStop(1, '#0c0c0c'); x.fillStyle = g; x.fillRect(-L * 0.38, -W * 0.36, L * 0.76, W * 0.72); },
      box: (x) => { self.box(x, 0, 0, L * 0.96, W, '#7b3b23', 3); x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = 1.5; for (let i = -5; i <= 5; i++) { x.beginPath(); x.moveTo(i * L * 0.08, -W / 2); x.lineTo(i * L * 0.08, W / 2); x.stroke(); } x.fillStyle = 'rgba(255,255,255,.15)'; x.fillRect(-L * 0.47, -W * 0.06, L * 0.94, W * 0.12); },
      tank: (x) => { self.box(x, 0, 0, L * 0.96, W * 0.6, '#2b2b2b', 2); const g = x.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, '#d0d3d4'); g.addColorStop(0.4, '#8f9597'); g.addColorStop(1, '#4b5052'); x.fillStyle = g; x.beginPath(); x.roundRect(-L * 0.45, -W * 0.46, L * 0.9, W * 0.92, W * 0.46); x.fill(); self.disc(x, 0, 0, W * 0.16, '#6f7577'); },
      coal: (x) => { self.box(x, 0, 0, L * 0.96, W, '#3a3330', 3); for (let i = 0; i < 40; i++) { const a = (i * 2.399), r = Math.sqrt(i / 40); x.fillStyle = i % 3 ? '#151515' : '#2e2e2e'; x.beginPath(); x.arc(Math.cos(a) * r * L * 0.42, Math.sin(a) * r * W * 0.36, W * 0.1, 0, 7); x.fill(); } },
      coach: (x) => { self.box(x, 0, 0, L * 0.98, W * 0.94, tier === 'modern' ? '#c7ccd0' : '#2f5b3a', W * 0.2); x.fillStyle = 'rgba(0,0,0,.22)'; for (let i = 0; i < 6; i++) x.fillRect(-L * 0.4 + i * L * 0.15, -W * 0.08, L * 0.05, W * 0.16); x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(-L * 0.47, -W * 0.4, L * 0.94, W * 0.12); },
      flat: (x) => { self.box(x, 0, 0, L * 0.98, W * 0.7, '#3a3d40', 2); const c = ['#c0392b', '#2e86c1', '#d68910', '#1e8449', '#7d3c98'], k = Math.floor((L * 7) % 5); self.box(x, -L * 0.24, 0, L * 0.45, W * 0.9, c[k], 2); self.box(x, L * 0.24, 0, L * 0.45, W * 0.9, c[(k + 2) % 5], 2); },
      diesel: (x) => { self.box(x, 0, 0, L * 0.98, W, '#1f4e8c', W * 0.2); x.fillStyle = '#f0c419'; x.beginPath(); x.moveTo(L * 0.49, -W * 0.5); x.lineTo(L * 0.49, W * 0.5); x.lineTo(L * 0.36, W * 0.5); x.lineTo(L * 0.42, -W * 0.5); x.fill(); for (let i = 0; i < 4; i++) self.disc(x, -L * 0.25 + i * L * 0.12, 0, W * 0.12, '#40464c'); x.fillStyle = '#9fd4ff'; x.fillRect(L * 0.3, -W * 0.3, L * 0.06, W * 0.6); return { smoke: [[-L * 0.1, 0]] }; },
      hsrnose: (x) => { x.beginPath(); x.moveTo(-L / 2, -W * 0.46); x.lineTo(L * 0.1, -W * 0.46); x.bezierCurveTo(L * 0.42, -W * 0.44, L * 0.5, -W * 0.1, L * 0.5, 0); x.bezierCurveTo(L * 0.5, W * 0.1, L * 0.42, W * 0.44, L * 0.1, W * 0.46); x.lineTo(-L / 2, W * 0.46); x.closePath();
        const g = x.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#b9bec3'); x.fillStyle = g; x.fill(); x.strokeStyle = '#6d7378'; x.lineWidth = 1.5; x.stroke();
        x.fillStyle = '#c0392b'; x.fillRect(-L / 2, -W * 0.06, L * 0.62, W * 0.12); x.fillStyle = '#1c2833'; x.beginPath(); x.ellipse(L * 0.3, 0, L * 0.08, W * 0.26, 0, 0, 7); x.fill(); },
      hsrcar: (x) => { self.box(x, 0, 0, L * 0.99, W * 0.92, '#eef1f3', W * 0.3, '#7b8187'); x.fillStyle = '#c0392b'; x.fillRect(-L / 2, -W * 0.06, L, W * 0.12); x.fillStyle = 'rgba(0,0,0,.15)'; x.fillRect(-L * 0.44, -W * 0.34, L * 0.88, W * 0.08); },
    };
    const f = draw[kind] || draw.box;
    return this.make(key, L, W, (x) => f(x) || {});
  },
  // Caravan animals and wagons (pre-railway eras).
  beast(kind) {
    const key = 'beast:' + kind;
    if (this.cache.has(key)) return this.cache.get(key);
    const self = this;
    if (kind === 'camel') return this.make(key, 90, 34, (x, L, W) => {
      x.fillStyle = '#8b6a40'; x.strokeStyle = '#4a3820'; x.lineWidth = 1.5;
      x.beginPath(); x.ellipse(-L * 0.05, 0, L * 0.32, W * 0.34, 0, 0, 7); x.fill(); x.stroke();
      x.beginPath(); x.moveTo(L * 0.22, 0); x.lineTo(L * 0.38, 0); x.lineWidth = W * 0.16; x.strokeStyle = '#8b6a40'; x.stroke();
      x.beginPath(); x.ellipse(L * 0.42, 0, L * 0.08, W * 0.12, 0, 0, 7); x.fillStyle = '#7d5f38'; x.fill();
      self.disc(x, -L * 0.05, 0, W * 0.24, '#a8844f', false);
      x.fillStyle = '#9e2f25'; x.fillRect(-L * 0.24, -W * 0.38, L * 0.12, W * 0.76); x.fillStyle = '#d9b45a'; x.fillRect(-L * 0.24, -W * 0.38, L * 0.12, W * 0.08); x.fillRect(-L * 0.24, W * 0.3, L * 0.12, W * 0.08);
      return {};
    });
    if (kind === 'horse') return this.make(key, 80, 26, (x, L, W) => {
      x.fillStyle = '#5b3a24'; x.strokeStyle = '#2b1a10'; x.lineWidth = 1.4;
      x.beginPath(); x.ellipse(-L * 0.05, 0, L * 0.3, W * 0.34, 0, 0, 7); x.fill(); x.stroke();
      x.beginPath(); x.ellipse(L * 0.32, 0, L * 0.14, W * 0.17, 0, 0, 7); x.fill(); x.stroke();
      x.strokeStyle = '#1e130b'; x.lineWidth = W * 0.12; x.beginPath(); x.moveTo(L * 0.2, 0); x.lineTo(L * 0.05, 0); x.stroke();
      x.lineWidth = W * 0.08; x.beginPath(); x.moveTo(-L * 0.34, 0); x.lineTo(-L * 0.46, 0); x.stroke();
      return {};
    });
    return this.make(key, 110, 46, (x, L, W) => { // covered wagon
      x.fillStyle = '#2b1c10'; for (const wx of [-L * 0.3, L * 0.25]) { x.fillRect(wx - L * 0.06, -W * 0.52, L * 0.12, W * 0.12); x.fillRect(wx - L * 0.06, W * 0.4, L * 0.12, W * 0.12); }
      self.box(x, 0, 0, L * 0.9, W * 0.8, '#7a5531', 3);
      const g = x.createLinearGradient(0, -W * 0.4, 0, W * 0.4); g.addColorStop(0, '#fbf6e8'); g.addColorStop(0.5, '#e6dcc4'); g.addColorStop(1, '#b4a888');
      x.fillStyle = g; x.beginPath(); x.roundRect(-L * 0.36, -W * 0.42, L * 0.68, W * 0.84, W * 0.2); x.fill(); x.strokeStyle = '#8a7d60'; x.lineWidth = 1.2; x.stroke();
      x.strokeStyle = 'rgba(110,95,70,.6)'; for (let i = 1; i < 5; i++) { x.beginPath(); x.moveTo(-L * 0.36 + i * L * 0.136, -W * 0.42); x.lineTo(-L * 0.36 + i * L * 0.136, W * 0.42); x.stroke(); }
      x.strokeStyle = '#3b2615'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(L * 0.45, 0); x.lineTo(L * 0.6, 0); x.stroke();
      return {};
    });
  },

  // A soft smoke puff, drawn as a radial gradient once.
  puff() {
    if (this._puff) return this._puff;
    const c = this.canvas(64, 64), x = c.getContext('2d');
    const g = x.createRadialGradient(28, 28, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(235,235,232,.95)'); g.addColorStop(0.5, 'rgba(200,200,196,.55)'); g.addColorStop(1, 'rgba(180,180,176,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (this._puff = c);
  },
  darkPuff() {
    if (this._dpuff) return this._dpuff;
    const c = this.canvas(64, 64), x = c.getContext('2d');
    const g = x.createRadialGradient(28, 28, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(70,68,66,.9)'); g.addColorStop(0.55, 'rgba(90,88,86,.5)'); g.addColorStop(1, 'rgba(110,108,106,0)');
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    return (this._dpuff = c);
  },
};

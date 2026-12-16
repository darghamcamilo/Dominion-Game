// Map sprites, drawn top-down with soft shadows and coloured by owner.
//   buildings: city blocks, factory with chimneys (live smoke), port with docks and cranes, airbase runway, star fort
//   ships: hulls seen from above with a wake, rotated to their heading; trains: engine and wagons
// Building art is painted once per (type, colour, level, capital) into a small cached canvas, then just scaled.
const Sprites = {
  cache: new Map(), RES: 128,

  rgb(hex) { const n = parseInt(hex.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; },
  shade(hex, f) { const c = this.rgb(hex).map((v) => Math.round(f >= 1 ? v + (255 - v) * (f - 1) : v * f)); return `rgb(${c[0]},${c[1]},${c[2]})`; },
  rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; },
  seedOf(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return h >>> 0; },

  // ---------------------------------------------------------------- buildings
  building(ctx, x, y, d, b, color, time, z) {
    const key = b.type + color + (b.type === 'city' ? b.level : Math.min(b.level, 3)) + (b.capital ? 'c' : '');
    let img = this.cache.get(key);
    if (!img) { img = this.paint(b.type, color, b.level, b.capital, key); this.cache.set(key, img); }
    ctx.save(); ctx.translate(x, y);
    if (b.type === 'port' && b.ang != null) ctx.rotate(b.ang);
    if (b.off) ctx.globalAlpha = 0.55;
    ctx.drawImage(img, -d * 0.62, -d * 0.62, d * 1.24, d * 1.24);
    ctx.restore();
    if (b.type === 'factory' && !b.off && d > 16) this.smoke(ctx, x, y, d, time, b.id || 0);
  },
  paint(type, color, level, capital, key) {
    const R = this.RES, art = document.createElement('canvas'); art.width = art.height = R;
    const c = art.getContext('2d'), rnd = this.rng(this.seedOf(key));
    c.translate(R / 2, R / 2); c.lineJoin = 'round'; c.lineCap = 'round';
    const line = 'rgba(25,22,18,.55)';
    const plate = (r) => { // owner-coloured base ring so ownership reads even when tiny
      c.beginPath(); c.arc(0, 0, r, 0, 7); c.fillStyle = 'rgba(232,226,212,.92)'; c.fill();
      c.lineWidth = 4.5; c.strokeStyle = color; c.stroke();
      c.lineWidth = 1.2; c.strokeStyle = 'rgba(20,20,20,.55)'; c.beginPath(); c.arc(0, 0, r + 2.6, 0, 7); c.stroke();
    };
    const roof = (x, y, w, h, col, rot) => {
      c.save(); c.translate(x, y); c.rotate(rot || 0);
      c.fillStyle = 'rgba(0,0,0,.22)'; c.fillRect(-w / 2 + 1.4, -h / 2 + 1.8, w, h);
      c.fillStyle = col; c.fillRect(-w / 2, -h / 2, w, h);
      c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(-w / 2, -h / 2, w, h / 2);  // lit half of a gabled roof
      c.strokeStyle = line; c.lineWidth = 0.8; c.strokeRect(-w / 2, -h / 2, w, h);
      c.restore();
    };
    if (type === 'city') {
      const r = 40 + Math.min(level, 5) * 2.2;
      // soft built-up ground instead of a hard plate, ringed thinly in the owner's colour
      const gg = c.createRadialGradient(0, 0, r * 0.2, 0, 0, r); gg.addColorStop(0, 'rgba(226,218,200,.95)'); gg.addColorStop(0.8, 'rgba(214,205,184,.8)'); gg.addColorStop(1, 'rgba(214,205,184,0)');
      c.fillStyle = gg; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
      c.lineWidth = 3; c.strokeStyle = color; c.globalAlpha = 0.95; c.beginPath(); c.arc(0, 0, r + 1, 0, 7); c.stroke();
      c.lineWidth = 1; c.strokeStyle = 'rgba(20,20,20,.45)'; c.beginPath(); c.arc(0, 0, r + 3, 0, 7); c.stroke(); c.globalAlpha = 1;
      c.save(); c.beginPath(); c.arc(0, 0, r - 2, 0, 7); c.clip();
      c.strokeStyle = '#f4efe3'; c.lineWidth = 5;
      c.beginPath(); c.moveTo(-r, 4); c.lineTo(r, -6); c.moveTo(-3, -r); c.lineTo(6, r); c.stroke();
      if (level >= 3) { c.lineWidth = 3.5; c.beginPath(); c.arc(0, 0, r * 0.6, 0, 7); c.stroke(); }
      const n = 12 + Math.min(level, 5) * 5, placed = [];
      for (let k = 0, tries = 0; k < n && tries < 600; tries++) {
        const a = rnd() * Math.PI * 2, dist = 10 + Math.sqrt(rnd()) * (r - 12);
        const hx = Math.cos(a) * dist, hy = Math.sin(a) * dist, w = 8 + rnd() * 8, h = 6 + rnd() * 6;
        if (placed.some(([px, py, pw]) => Math.abs(px - hx) < (pw + w) / 2 + 1.5 && Math.abs(py - hy) < 9)) continue;
        if (Math.abs(hy - 4 + hx * 0.12) < 4 || Math.abs(hx + 3 - hy * 0.12) < 4) continue; // keep the roads clear
        placed.push([hx, hy, w]); k++;
        roof(hx, hy, w, h, this.shade(color, 0.72 + rnd() * 0.42), (rnd() - 0.5) * 0.3);
      }
      for (let k = 0; k < 10; k++) { const a = rnd() * 7, dd = r - 5 - rnd() * 4; c.fillStyle = `rgba(${70 + rnd() * 30},${110 + rnd() * 30},${60},.9)`; c.beginPath(); c.arc(Math.cos(a) * dd, Math.sin(a) * dd, 2.4 + rnd() * 1.6, 0, 7); c.fill(); }
      c.restore();
      // town centre: plaza and hall, a domed palace for capitals
      c.fillStyle = '#efe7d4'; c.beginPath(); c.arc(1, -1, 12, 0, 7); c.fill();
      roof(1, -1, 16, 13, this.shade(color, 0.6));
      if (capital) {
        const g = c.createRadialGradient(-2, -4, 1, 1, -1, 8); g.addColorStop(0, '#fff3c0'); g.addColorStop(1, '#c79414');
        c.fillStyle = g; c.beginPath(); c.arc(1, -1, 7, 0, 7); c.fill(); c.strokeStyle = 'rgba(90,60,0,.7)'; c.lineWidth = 1; c.stroke();
        c.strokeStyle = '#3b2f22'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(1, -8); c.lineTo(1, -24); c.stroke();
        c.fillStyle = color; c.beginPath(); c.moveTo(1, -24); c.lineTo(14, -20); c.lineTo(1, -16); c.closePath(); c.fill(); c.strokeStyle = line; c.lineWidth = 0.8; c.stroke();
      }
    } else if (type === 'factory') {
      plate(44);
      c.fillStyle = '#bdb8ae'; this.rr(c, -34, -26, 68, 52, 5); c.fill();
      c.strokeStyle = 'rgba(80,72,60,.6)'; c.setLineDash([3, 3]); c.lineWidth = 2; c.beginPath(); c.moveTo(-34, 20); c.lineTo(34, 20); c.stroke(); c.setLineDash([]);
      // main hall with a sawtooth roof
      c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(-27, -17, 44, 28);
      for (let k = 0; k < 8; k++) { c.fillStyle = k % 2 ? this.shade(color, 0.62) : this.shade(color, 1.05); c.fillRect(-29 + k * 5.5, -19, 5.5, 28); }
      c.strokeStyle = line; c.lineWidth = 1; c.strokeRect(-29, -19, 44, 28);
      roof(24, 0, 14, 20, this.shade(color, 0.85));
      for (const [tx, ty] of [[-22, 16], [-10, 16]]) { c.fillStyle = '#d8d6d0'; c.beginPath(); c.arc(tx, ty, 5, 0, 7); c.fill(); c.strokeStyle = line; c.stroke(); c.fillStyle = 'rgba(255,255,255,.5)'; c.beginPath(); c.arc(tx - 1.5, ty - 1.5, 2, 0, 7); c.fill(); }
      for (const [cx, cy] of [[8, -24], [17, -24]]) { // chimneys
        c.fillStyle = 'rgba(0,0,0,.3)'; c.beginPath(); c.arc(cx + 2, cy + 2.5, 5, 0, 7); c.fill();
        c.fillStyle = '#6b625a'; c.beginPath(); c.arc(cx, cy, 4.6, 0, 7); c.fill(); c.strokeStyle = '#c84a32'; c.lineWidth = 1.6; c.stroke();
        c.fillStyle = '#1e1b18'; c.beginPath(); c.arc(cx, cy, 2.4, 0, 7); c.fill();
      }
    } else if (type === 'port') {
      // drawn with the sea toward +y; the map rotates it toward the nearest water
      plate(46);
      c.save(); c.beginPath(); c.arc(0, 0, 44, 0, 7); c.clip();
      c.fillStyle = '#6f9fb4'; c.fillRect(-46, 6, 92, 46);
      c.fillStyle = 'rgba(255,255,255,.18)'; for (let k = 0; k < 6; k++) c.fillRect(-40 + k * 15, 20 + (k % 2) * 9, 9, 1.5);
      c.restore();
      c.fillStyle = '#c9c4b8'; c.fillRect(-42, -2, 84, 9);                                  // quay
      c.fillStyle = '#a9a294'; for (const px of [-26, 0, 26]) { c.fillRect(px - 3.5, 6, 7, 26); c.strokeStyle = line; c.lineWidth = 0.8; c.strokeRect(px - 3.5, 6, 7, 26); }
      roof(-14, -16, 34, 13, this.shade(color, 0.85));
      const box = ['#c2493a', '#3f74b1', '#d9a03a', '#4b8f5b', color];
      for (let r = 0; r < 2; r++) for (let k = 0; k < 4; k++) { c.fillStyle = box[(r * 4 + k) % 5]; c.fillRect(10 + k * 7, -22 + r * 6.5, 6, 5); c.strokeStyle = line; c.lineWidth = 0.5; c.strokeRect(10 + k * 7, -22 + r * 6.5, 6, 5); }
      for (const cx of [-13, 13]) { // cranes
        c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(cx - 1, 2, 5, 24);
        c.fillStyle = '#3b3a38'; c.fillRect(cx - 4, -1, 8, 8);
        c.fillStyle = this.shade(color, 1.1); c.fillRect(cx - 1.8, -4, 3.6, 28); c.strokeStyle = line; c.lineWidth = 0.8; c.strokeRect(cx - 1.8, -4, 3.6, 28);
      }
      c.fillStyle = '#f2ede2'; this.boat(c, 26, 30, 0.9);
    } else if (type === 'airbase') {
      plate(46);
      c.save(); c.rotate(-0.5);
      c.fillStyle = '#9fa08f'; this.rr(c, -44, -16, 88, 34, 6); c.fill();
      c.fillStyle = '#3e4246'; c.fillRect(-44, -6, 88, 12);                                   // runway
      c.fillStyle = '#f4f2ea'; for (let k = -36; k < 36; k += 10) c.fillRect(k, -0.8, 5, 1.6);
      for (const e of [-42, 38]) for (let k = 0; k < 4; k++) c.fillRect(e, -5 + k * 2.8, 4, 1.4);
      c.fillStyle = '#6f7378'; c.fillRect(-30, 8, 60, 3);                                     // taxiway
      for (const hx of [-22, -4, 14]) { roof(hx, 14, 13, 8, this.shade(color, 0.9)); }
      c.restore();
      c.fillStyle = '#e8ebee'; this.plane(c, -6, -18, 1);
    } else { // defense: star fort with a moat and the owner's flag
      c.fillStyle = 'rgba(100,150,170,.85)'; c.beginPath(); c.arc(0, 0, 47, 0, 7); c.fill();
      c.lineWidth = 4.5; c.strokeStyle = color; c.stroke();
      const star = (ro, ri) => { c.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, rr = k % 2 ? ri : ro; c.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } c.closePath(); };
      c.fillStyle = 'rgba(0,0,0,.3)'; c.save(); c.translate(2, 3); star(42, 27); c.fill(); c.restore();
      star(42, 27); c.fillStyle = '#a99b7c'; c.fill(); c.strokeStyle = '#6d624c'; c.lineWidth = 1.4; c.stroke();
      star(33, 21); c.fillStyle = '#d8ceb4'; c.fill();
      roof(0, 2, 16, 13, this.shade(color, 0.8));
      c.strokeStyle = '#3b2f22'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(0, -4); c.lineTo(0, -20); c.stroke();
      c.fillStyle = color; c.beginPath(); c.moveTo(0, -20); c.lineTo(12, -16.5); c.lineTo(0, -13); c.closePath(); c.fill();
    }
    // soft drop shadow of the whole sprite
    const out = document.createElement('canvas'); out.width = out.height = R;
    const o = out.getContext('2d');
    o.shadowColor = 'rgba(10,15,20,.42)'; o.shadowBlur = 7; o.shadowOffsetX = 2; o.shadowOffsetY = 4;
    o.drawImage(art, 0, 0);
    return out;
  },
  rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); },
  boat(c, x, y, s) { c.beginPath(); c.moveTo(x - 8 * s, y - 2.5 * s); c.lineTo(x + 5 * s, y - 2.5 * s); c.lineTo(x + 9 * s, y); c.lineTo(x + 5 * s, y + 2.5 * s); c.lineTo(x - 8 * s, y + 2.5 * s); c.closePath(); c.fill(); c.strokeStyle = 'rgba(25,22,18,.55)'; c.lineWidth = 0.8; c.stroke(); },
  plane(c, x, y, s) {
    c.save(); c.translate(x, y); c.scale(s, s);
    c.beginPath(); c.moveTo(10, 0); c.lineTo(3, -1.6); c.lineTo(-1, -10); c.lineTo(-4, -10); c.lineTo(-2, -1.6); c.lineTo(-8, -1.4); c.lineTo(-10, -5); c.lineTo(-12, -5); c.lineTo(-11, 0);
    c.lineTo(-12, 5); c.lineTo(-10, 5); c.lineTo(-8, 1.4); c.lineTo(-2, 1.6); c.lineTo(-4, 10); c.lineTo(-1, 10); c.lineTo(3, 1.6); c.closePath();
    c.fill(); c.strokeStyle = 'rgba(25,22,18,.6)'; c.lineWidth = 0.8; c.stroke(); c.restore();
  },
  // chimney smoke: puffs that rise, drift and fade
  smoke(ctx, x, y, d, t, seed) {
    const k = d / 100;
    ctx.save();
    for (const [cx, cy] of [[8, -24], [17, -24]]) for (let i = 0; i < 4; i++) {
      const p = ((t * 0.45 + i / 4 + seed * 0.13 + cx * 0.01) % 1);
      const px = x + (cx + p * 22 + Math.sin(t + i) * 2) * k * 1.24, py = y + (cy - p * 26) * k * 1.24;
      ctx.globalAlpha = (1 - p) * 0.38; ctx.fillStyle = p < 0.15 ? '#8a8580' : '#d9d6d2';
      ctx.beginPath(); ctx.arc(px, py, (3 + p * 9) * k * 1.24, 0, 7); ctx.fill();
    }
    ctx.restore();
  },

  // ---------------------------------------------------------------- ships (bow along +x, rotated to heading)
  ship(ctx, x, y, ang, s, kind, art, color, firing, t, moving) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    const L = kind === 'war' ? 1.25 : kind === 'boat' ? 0.8 : 1.1;
    const len = s * 1.6 * L, w = s * (kind === 'boat' ? 0.62 : 0.48) * L;
    if (moving !== false) { // wake: two foam lines spreading behind
      ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = Math.max(0.8, s * 0.12);
      ctx.beginPath(); ctx.moveTo(-len * 0.5, -w * 0.4); ctx.lineTo(-len * 1.6, -w * 1.5); ctx.moveTo(-len * 0.5, w * 0.4); ctx.lineTo(-len * 1.6, w * 1.5); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.ellipse(-len * 0.9, 0, len * 0.6, w * 0.45, 0, 0, 7); ctx.fill();
    }
    ctx.fillStyle = 'rgba(0,0,0,.28)'; this.hull(ctx, len, w, 1.5, 2.2); ctx.fill();
    const wood = art === 'galley' || art === 'sail';
    ctx.fillStyle = kind === 'war' && !wood ? '#7d858c' : wood ? '#8a6a46' : this.shade(color, 0.7);
    this.hull(ctx, len, w, 0, 0); ctx.fill(); ctx.strokeStyle = 'rgba(20,20,20,.8)'; ctx.lineWidth = Math.max(0.7, s * 0.09); ctx.stroke();
    ctx.lineWidth = Math.max(0.5, s * 0.06);
    if (kind === 'trade') {
      if (wood) { ctx.fillStyle = '#d9c9a3'; ctx.fillRect(-len * 0.45, -w * 0.55, len * 0.8, w * 1.1); this.sails(ctx, len, w, [-0.15, 0.3], '#f6f0e1', color); }
      else {
        ctx.fillStyle = '#f2efe8'; ctx.fillRect(-len * 0.62, -w * 0.6, len * 0.2, w * 1.2); // bridge
        const box = ['#c2493a', '#3f74b1', '#d9a03a', color, '#4b8f5b'];
        for (let k = 0; k < 5; k++) for (let r = 0; r < 2; r++) { ctx.fillStyle = box[(k + r * 2) % 5]; ctx.fillRect(-len * 0.38 + k * len * 0.17, -w * 0.62 + r * w * 0.64, len * 0.15, w * 0.58); }
      }
    } else if (kind === 'war') {
      if (wood) { ctx.fillStyle = '#b89a6e'; ctx.fillRect(-len * 0.6, -w * 0.5, len * 1.1, w); this.sails(ctx, len, w, [-0.4, 0, 0.4], '#fbf7ec', color); if (art === 'galley') this.oars(ctx, len, w); }
      else {
        ctx.fillStyle = color; ctx.fillRect(-len * 0.75, -w * 0.18, len * 1.35, w * 0.36);        // owner stripe along the deck
        ctx.fillStyle = '#c9cfd4'; ctx.fillRect(-len * 0.25, -w * 0.5, len * 0.4, w);               // superstructure
        ctx.fillStyle = '#3a3e43'; ctx.beginPath(); ctx.arc(-len * 0.05, 0, w * 0.26, 0, 7); ctx.fill(); // funnel
        for (const tx of [0.45, -0.55]) { // turrets with barrels
          ctx.fillStyle = '#5d656c'; ctx.beginPath(); ctx.arc(len * tx, 0, w * 0.36, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(20,20,20,.8)'; ctx.stroke();
          ctx.strokeStyle = '#2f3438'; ctx.lineWidth = Math.max(0.8, w * 0.16); ctx.beginPath(); ctx.moveTo(len * tx, 0); ctx.lineTo(len * tx + (tx > 0 ? 1 : -1) * len * 0.3, 0); ctx.stroke();
        }
      }
    } else { // troop boat / landing craft
      ctx.fillStyle = wood ? '#c8ad84' : '#a3aaa4'; ctx.fillRect(-len * 0.5, -w * 0.62, len * 0.95, w * 1.24);
      ctx.fillStyle = color; for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.arc(-len * 0.38 + (k % 3) * len * 0.3, (k < 3 ? -1 : 1) * w * 0.3, w * 0.18, 0, 7); ctx.fill(); }
      if (wood) this.sails(ctx, len, w, [0.1], '#f6f0e1', color);
    }
    if (firing) { ctx.fillStyle = '#ffd25a'; ctx.globalAlpha = 0.9; ctx.beginPath(); ctx.arc(len * 1.05, 0, w * 0.7, 0, 7); ctx.fill(); ctx.fillStyle = 'rgba(200,200,200,.6)'; ctx.beginPath(); ctx.arc(len * 1.4, -w * 0.4, w * 0.9, 0, 7); ctx.fill(); }
    ctx.restore();
  },
  hull(ctx, len, w, ox, oy) {
    ctx.beginPath();
    ctx.moveTo(len + ox, oy);
    ctx.quadraticCurveTo(len * 0.55 + ox, -w + oy, len * 0.1 + ox, -w + oy);
    ctx.lineTo(-len * 0.85 + ox, -w * 0.92 + oy); ctx.quadraticCurveTo(-len + ox, oy, -len * 0.85 + ox, w * 0.92 + oy);
    ctx.lineTo(len * 0.1 + ox, w + oy); ctx.quadraticCurveTo(len * 0.55 + ox, w + oy, len + ox, oy);
    ctx.closePath();
  },
  sails(ctx, len, w, at, cloth, color) {
    for (const m of at) {
      ctx.fillStyle = cloth; ctx.beginPath(); ctx.ellipse(len * m, 0, len * 0.08, w * 1.25, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(40,30,20,.6)'; ctx.stroke();
    }
    ctx.fillStyle = color; ctx.fillRect(len * at[0] - len * 0.03, -w * 1.25, len * 0.06, w * 0.5);
  },
  oars(ctx, len, w) { ctx.strokeStyle = 'rgba(60,40,20,.8)'; ctx.beginPath(); for (let k = -3; k <= 3; k++) { ctx.moveTo(k * len * 0.18, -w); ctx.lineTo(k * len * 0.18 - len * 0.06, -w * 1.9); ctx.moveTo(k * len * 0.18, w); ctx.lineTo(k * len * 0.18 - len * 0.06, w * 1.9); } ctx.stroke(); },

  // ---------------------------------------------------------------- trains: engine plus wagons, with a soft shadow
  train(ctx, x, y, ang, s, color) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    const car = (cx, len, fill, roofLine) => {
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(cx - len / 2 + s * 0.2, -s * 0.42 + s * 0.3, len, s * 0.84);
      ctx.fillStyle = fill; ctx.fillRect(cx - len / 2, -s * 0.42, len, s * 0.84);
      ctx.strokeStyle = 'rgba(20,18,15,.75)'; ctx.lineWidth = Math.max(0.6, s * 0.1); ctx.strokeRect(cx - len / 2, -s * 0.42, len, s * 0.84);
      if (roofLine) { ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.beginPath(); ctx.moveTo(cx - len / 2 + s * 0.2, 0); ctx.lineTo(cx + len / 2 - s * 0.2, 0); ctx.stroke(); }
    };
    car(-s * 3.45, s * 1.15, '#d8cdb3', true);
    car(-s * 2.2, s * 1.15, this.shade(color, 0.85), true);
    car(-s * 0.55, s * 1.9, color, false);
    ctx.fillStyle = '#2b2722'; ctx.fillRect(s * 0.05, -s * 0.22, s * 0.45, s * 0.44);
    ctx.restore();
  },
};

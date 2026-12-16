// High-detail ships and trains for the steam (1900-1945) and modern eras.
// Drawn once at high resolution into cached canvases, like the rest of Sprites. Realism comes from:
//  - real hull plans (fine bow, parallel midbody, transom or cruiser stern) with the freeboard showing on the shaded side,
//  - height: every deck level casts a soft shadow down and to the right, so superstructures read as raised,
//  - thin outlines, many small parts (guns, boats, vents, masts, hatches) and a faint paint grain.
(function () {
  const S0 = Sprites;
  const sh = (c, f) => S0.shade(c, f);
  let seed = 1;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  // ------------------------------------------------------------------ hull
  // bow: 0 blunt .. 1 very fine. stern: 'transom' | 'cruiser' | 'round'
  function hullPath(x, L, W, bow, stern) {
    const h = L / 2, b = W / 2, fore = h - L * (0.2 + 0.2 * bow), aft = -h + L * (stern === 'transom' ? 0.05 : 0.14);
    x.beginPath();
    x.moveTo(h, 0);
    x.bezierCurveTo(h - L * 0.04, b * (0.3 - 0.2 * bow), fore + L * 0.1, b, fore, b);
    x.lineTo(aft, b);
    if (stern === 'transom') { x.quadraticCurveTo(-h + L * 0.008, b * 0.98, -h, b * 0.82); x.lineTo(-h, -b * 0.82); x.quadraticCurveTo(-h + L * 0.008, -b * 0.98, aft, -b); }
    else { x.bezierCurveTo(-h + L * 0.03, b * 0.98, -h, b * 0.55, -h, 0); x.bezierCurveTo(-h, -b * 0.55, -h + L * 0.03, -b * 0.98, aft, -b); }
    x.lineTo(fore, -b);
    x.bezierCurveTo(fore + L * 0.1, -b, h - L * 0.04, -b * (0.3 - 0.2 * bow), h, 0);
    x.closePath();
  }
  function grain(x, L, W, amt) { // faint paint and weathering texture, kept inside what is already drawn
    x.save(); x.globalCompositeOperation = 'source-atop';
    const n = Math.round(L * W * 0.012 * (amt || 1));
    for (let i = 0; i < n; i++) {
      x.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.06)';
      const w = 1 + rnd() * L * 0.02;
      x.fillRect((rnd() - 0.5) * L, (rnd() - 0.5) * W, w, Math.max(1, w * 0.3));
    }
    x.restore();
  }
  // hull side, boot topping, deck and deck edge
  function hullHQ(x, L, W, o) {
    hullPath(x, L, W, o.bow, o.stern);
    const g = x.createLinearGradient(0, -W / 2, 0, W / 2);
    g.addColorStop(0, sh(o.hull, 0.18)); g.addColorStop(0.5, o.hull); g.addColorStop(1, sh(o.hull, -0.45));
    x.fillStyle = g; x.fill();
    // boot topping: a thin band at the waterline on the shaded side
    if (o.boot) { x.save(); x.clip(); x.lineWidth = W * 0.07; x.strokeStyle = o.boot; hullPath(x, L * 1.0, W * 1.04, o.bow, o.stern); x.stroke(); x.restore(); }
    x.lineWidth = Math.max(0.8, L * 0.0035); x.strokeStyle = 'rgba(10,12,14,.75)'; hullPath(x, L, W, o.bow, o.stern); x.stroke();
    // deck: inset, nudged toward the lit side so more freeboard shows below
    x.save(); x.translate(L * 0.004, -W * 0.035);
    hullPath(x, L * 0.975, W * 0.84, o.bow, o.stern);
    const dg = x.createLinearGradient(0, -W / 2, 0, W / 2);
    dg.addColorStop(0, sh(o.deck, 0.1)); dg.addColorStop(1, sh(o.deck, -0.14));
    x.fillStyle = dg; x.fill();
    x.save(); x.clip();
    if (o.planks) { // teak planking
      const pw = Math.max(1.6, W * 0.035);
      for (let y = -W / 2; y < W / 2; y += pw) {
        x.fillStyle = `rgba(${rnd() < 0.5 ? '255,240,210' : '60,35,15'},${0.04 + rnd() * 0.07})`; x.fillRect(-L / 2, y, L, pw);
        x.fillStyle = 'rgba(50,30,12,.25)'; x.fillRect(-L / 2, y, L, Math.max(0.5, pw * 0.08));
        for (let k = 0; k < 6; k++) { const bx = (rnd() - 0.5) * L; x.fillRect(bx, y, Math.max(0.5, pw * 0.1), pw); }
      }
    } else if (o.plates) { // steel plates and non-skid
      x.strokeStyle = 'rgba(0,0,0,.12)'; x.lineWidth = Math.max(0.5, W * 0.006);
      for (let px = -L / 2; px < L / 2; px += L * 0.045) { x.beginPath(); x.moveTo(px, -W / 2); x.lineTo(px, W / 2); x.stroke(); }
      x.beginPath(); x.moveTo(-L / 2, 0); x.lineTo(L / 2, 0); x.stroke();
    }
    x.restore();
    // deck edge: a lit rail line
    x.lineWidth = Math.max(0.6, W * 0.012); x.strokeStyle = 'rgba(255,255,255,.35)'; hullPath(x, L * 0.975, W * 0.84, o.bow, o.stern); x.stroke();
    x.restore();
    grain(x, L, W, 0.8);
  }
  // A raised part: draw its shadow first (down-right by its height), then the part itself.
  function lift(x, h, path, fill, edge) {
    h = Math.min(h, 14); x.save(); x.translate(h * 0.45, h * 0.7); path(); x.fillStyle = 'rgba(0,0,0,.3)'; x.fill(); x.restore();
    path(); x.fillStyle = fill; x.fill();
    if (edge !== false) { x.lineWidth = Math.max(0.5, h * 0.12); x.strokeStyle = edge || 'rgba(0,0,0,.45)'; x.stroke(); }
  }
  function rect(x, cx, cy, w, h, r) { return () => { x.beginPath(); x.roundRect ? x.roundRect(cx - w / 2, cy - h / 2, w, h, r || 0) : x.rect(cx - w / 2, cy - h / 2, w, h); }; }
  function litGrad(x, cx, cy, w, h, col) { const g = x.createLinearGradient(cx - w / 2, cy - h / 2, cx + w / 4, cy + h / 2); g.addColorStop(0, sh(col, 0.22)); g.addColorStop(1, sh(col, -0.18)); return g; }
  // superstructure: stacked levels, each smaller and higher, with window rows on the forward face
  function tower(x, cx, cy, w, h, col, levels, H) {
    let lw = w, lh = h, ox = cx;
    for (let i = 0; i < levels; i++) {
      const hh = H * (0.6 + i * 0.35);
      lift(x, hh, rect(x, ox, cy, lw, lh, Math.min(lw, lh) * 0.12), litGrad(x, ox, cy, lw, lh, sh(col, i * 0.05)));
      // windows: a dark strip with glints along the front edge
      x.fillStyle = 'rgba(20,28,36,.75)'; x.fillRect(ox + lw / 2 - lw * 0.08, cy - lh * 0.4, lw * 0.05, lh * 0.8);
      x.fillStyle = 'rgba(200,225,240,.5)'; for (let k = -3; k <= 3; k++) x.fillRect(ox + lw / 2 - lw * 0.075, cy + k * lh * 0.11 - lh * 0.02, lw * 0.03, lh * 0.04);
      ox += lw * 0.08; lw *= 0.7; lh *= 0.78;
    }
  }
  function funnelHQ(x, cx, cy, rx, ry, col, band, H) {
    const p = () => { x.beginPath(); x.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); };
    lift(x, H, p, (() => { const g = x.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry); g.addColorStop(0, sh(col, 0.3)); g.addColorStop(1, sh(col, -0.35)); return g; })());
    if (band) { x.beginPath(); x.ellipse(cx, cy, rx * 0.86, ry * 0.86, 0, 0, Math.PI * 2); x.lineWidth = ry * 0.22; x.strokeStyle = band; x.stroke(); }
    x.beginPath(); x.ellipse(cx - rx * 0.05, cy, rx * 0.62, ry * 0.6, 0, 0, Math.PI * 2);
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, rx * 0.65); g.addColorStop(0, '#050505'); g.addColorStop(1, '#2a2522'); x.fillStyle = g; x.fill();
  }
  function bigTurret(x, cx, cy, r, dir, barrels, col, blen) {
    x.save(); x.translate(cx, cy); x.scale(dir, 1);
    const bl = blen || r * 2.6;
    // barrels (shadow, then steel with a lit top edge)
    for (let i = 0; i < barrels; i++) {
      const off = (i - (barrels - 1) / 2) * r * 0.36;
      x.lineCap = 'butt';
      x.strokeStyle = 'rgba(0,0,0,.3)'; x.lineWidth = r * 0.17; x.beginPath(); x.moveTo(r * 0.8 + r * 0.25, off + r * 0.3); x.lineTo(bl + r * 0.25, off + r * 0.3); x.stroke();
      x.strokeStyle = sh(col, -0.45); x.lineWidth = r * 0.17; x.beginPath(); x.moveTo(r * 0.8, off); x.lineTo(bl, off); x.stroke();
      x.strokeStyle = sh(col, 0.2); x.lineWidth = r * 0.05; x.beginPath(); x.moveTo(r * 0.9, off - r * 0.04); x.lineTo(bl, off - r * 0.04); x.stroke();
      x.fillStyle = sh(col, -0.6); x.fillRect(bl - r * 0.05, off - r * 0.1, r * 0.1, r * 0.2);
    }
    // gunhouse: flat sloped face, rounded back
    const p = () => { x.beginPath(); x.moveTo(r * 0.95, -r * 0.72); x.lineTo(r * 0.95, r * 0.72); x.lineTo(-r * 0.55, r * 0.95); x.quadraticCurveTo(-r * 1.25, r * 0.9, -r * 1.25, 0); x.quadraticCurveTo(-r * 1.25, -r * 0.9, -r * 0.55, -r * 0.95); x.closePath(); };
    lift(x, r * 0.5, p, (() => { const g = x.createLinearGradient(0, -r, 0, r); g.addColorStop(0, sh(col, 0.28)); g.addColorStop(1, sh(col, -0.25)); return g; })(), 'rgba(0,0,0,.5)');
    x.fillStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.moveTo(r * 0.95, -r * 0.72); x.lineTo(r * 0.6, -r * 0.6); x.lineTo(r * 0.6, r * 0.6); x.lineTo(r * 0.95, r * 0.72); x.fill();
    // roof hatches and rangefinder ears
    x.fillStyle = sh(col, -0.25); x.fillRect(-r * 0.7, -r * 0.25, r * 0.35, r * 0.18); x.fillRect(-r * 0.7, r * 0.08, r * 0.35, r * 0.18);
    x.fillStyle = sh(col, -0.1); x.fillRect(-r * 0.9, -r * 1.12, r * 0.28, r * 0.22); x.fillRect(-r * 0.9, r * 0.9, r * 0.28, r * 0.22);
    x.restore();
  }
  function aa(x, cx, cy, s, col) { // light anti-aircraft mount: a tub and small barrels
    x.save(); x.translate(cx, cy);
    x.fillStyle = 'rgba(0,0,0,.3)'; x.beginPath(); x.arc(s * 0.25, s * 0.35, s * 0.5, 0, 7); x.fill();
    x.fillStyle = sh(col, 0.1); x.beginPath(); x.arc(0, 0, s * 0.5, 0, 7); x.fill(); x.lineWidth = Math.max(0.5, s * 0.1); x.strokeStyle = 'rgba(0,0,0,.5)'; x.stroke();
    x.strokeStyle = '#2b2f33'; x.lineWidth = Math.max(0.5, s * 0.12); for (const o of [-0.15, 0.15]) { x.beginPath(); x.moveTo(0, o * s); x.lineTo(s * 0.9, o * s * 1.4); x.stroke(); }
    x.restore();
  }
  function lifeboat(x, cx, cy, l, w, col) {
    x.save(); x.translate(cx, cy);
    x.fillStyle = 'rgba(0,0,0,.28)'; x.beginPath(); x.ellipse(w * 0.3, w * 0.45, l / 2, w / 2, 0, 0, 7); x.fill();
    const g = x.createLinearGradient(0, -w / 2, 0, w / 2); g.addColorStop(0, '#ffffff'); g.addColorStop(1, sh(col || '#e9e4d8', -0.2));
    x.fillStyle = g; x.beginPath(); x.ellipse(0, 0, l / 2, w / 2, 0, 0, 7); x.fill(); x.lineWidth = Math.max(0.4, w * 0.08); x.strokeStyle = 'rgba(0,0,0,.4)'; x.stroke();
    x.fillStyle = col === '#ff7a1a' ? '#c4560c' : 'rgba(120,90,60,.5)'; x.beginPath(); x.ellipse(0, 0, l * 0.38, w * 0.28, 0, 0, 7); x.fill();
    x.restore();
  }
  function mast(x, cx, cy, span, w, H) { // a pole mast with a yard across the beam, shadow on the sea side
    x.lineCap = 'round';
    H = Math.min(H, 10); x.strokeStyle = 'rgba(0,0,0,.28)'; x.lineWidth = w; x.beginPath(); x.moveTo(cx + H * 0.45, cy - span / 2 + H * 0.7); x.lineTo(cx + H * 0.45, cy + span / 2 + H * 0.7); x.stroke();
    x.strokeStyle = '#30353a'; x.beginPath(); x.moveTo(cx, cy - span / 2); x.lineTo(cx, cy + span / 2); x.stroke();
    x.fillStyle = '#25292d'; x.beginPath(); x.arc(cx, cy, w * 1.4, 0, 7); x.fill();
  }
  function plane(x, cx, cy, s, col, jet, a) {
    x.save(); x.translate(cx, cy); x.rotate(a || 0);
    x.save(); x.translate(s * 0.08, s * 0.12); x.globalAlpha = 0.3; (jet ? S0.jet : S0.plane).call(S0, x, 0, 0, s, '#000'); x.restore();
    (jet ? S0.jet : S0.plane).call(S0, x, 0, 0, s, col);
    x.restore();
  }
  function vls(x, cx, cy, cols, rows, cell, col) {
    const w = cols * cell, h = rows * cell;
    x.fillStyle = sh(col, -0.25); x.fillRect(cx - w / 2, cy - h / 2, w, h);
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { x.fillStyle = (i + j) % 3 ? sh(col, -0.08) : sh(col, -0.15); x.fillRect(cx - w / 2 + i * cell + cell * 0.08, cy - h / 2 + j * cell + cell * 0.08, cell * 0.84, cell * 0.84); }
  }
  function hatch(x, cx, cy, w, h, col) { // cargo hatch with tarpaulin and battens
    lift(x, Math.min(w, h) * 0.12, rect(x, cx, cy, w, h, Math.min(w, h) * 0.06), litGrad(x, cx, cy, w, h, col));
    x.strokeStyle = 'rgba(0,0,0,.3)'; x.lineWidth = Math.max(0.5, h * 0.03);
    for (let k = 1; k < 5; k++) { const px = cx - w / 2 + k * w / 5; x.beginPath(); x.moveTo(px, cy - h / 2); x.lineTo(px, cy + h / 2); x.stroke(); }
  }
  function derrick(x, cx, cy, len, ang, w) { x.save(); x.translate(cx, cy); x.rotate(ang); x.strokeStyle = 'rgba(0,0,0,.25)'; x.lineWidth = w; x.beginPath(); x.moveTo(w, w * 1.5); x.lineTo(len + w, w * 1.5); x.stroke(); x.strokeStyle = '#3a2e24'; x.beginPath(); x.moveTo(0, 0); x.lineTo(len, 0); x.stroke(); x.restore(); }

  const SL = 380; // base sprite length in pixels: big enough to stay crisp at full zoom

  // ================================================================== steam era (1900-1945)
  S0.ship_steam = function (key, S, type, v) {
    seed = 11 + type.length * 7 + v * 13; S = SL;
    const ww2 = G.E && G.E.year >= 1930, grey = ww2 ? '#7d8890' : '#8c9190', dgrey = ww2 ? '#8f989f' : '#9a9d98';
    if (type === 'merchant' || type === 'transport') {
      const tanker = type === 'merchant' && v === 2, troop = type === 'transport';
      const L0 = S * (tanker ? 0.95 : troop ? 0.9 : 0.82), W0 = L0 * (tanker ? 0.14 : 0.15);
      const hullC = troop ? (ww2 ? '#5d6970' : '#2c3034') : v === 1 ? '#262729' : '#2f2724';
      return this.make(key, L0, W0, (x, L, W) => {
        hullHQ(x, L, W, { hull: hullC, boot: '#8f2a20', deck: tanker ? '#7b3a2c' : troop && ww2 ? '#8e979d' : '#8a6a4c', bow: 0.7, stern: 'cruiser', planks: !tanker && !(troop && ww2) });
        let funnels;
        if (tanker) {
          // catwalk and pipes along the length, expansion trunk, aft engine house
          x.strokeStyle = '#3a2219'; x.lineWidth = W * 0.06; x.beginPath(); x.moveTo(L * 0.4, -W * 0.03); x.lineTo(-L * 0.26, -W * 0.03); x.stroke();
          x.strokeStyle = '#d9cfbe'; x.lineWidth = W * 0.025; x.beginPath(); x.moveTo(L * 0.4, -W * 0.07); x.lineTo(-L * 0.26, -W * 0.07); x.stroke();
          for (let i = 0; i < 10; i++) { const px = L * 0.34 - i * L * 0.062; x.fillStyle = '#5a2c20'; x.beginPath(); x.arc(px, W * 0.14, W * 0.05, 0, 7); x.fill(); x.beginPath(); x.arc(px, -W * 0.18, W * 0.04, 0, 7); x.fill(); }
          tower(x, L * 0.06, 0, L * 0.07, W * 0.6, '#efe9dc', 2, W * 0.08);
          tower(x, -L * 0.36, 0, L * 0.12, W * 0.72, '#efe9dc', 2, W * 0.09);
          funnelHQ(x, -L * 0.42, 0, W * 0.13, W * 0.12, '#1d1d1d', '#c8a12a', W * 0.2); funnels = [[-L * 0.42, 0]];
          lifeboat(x, -L * 0.34, -W * 0.34, L * 0.05, W * 0.12); lifeboat(x, -L * 0.34, W * 0.3, L * 0.05, W * 0.12);
        } else {
          const tarp = troop && ww2 ? '#6c757b' : '#4d4a3c';
          for (const hx of [L * 0.31, L * 0.18]) hatch(x, hx, 0, L * 0.085, W * 0.5, tarp);
          for (const hx of [-L * 0.2, -L * 0.32]) hatch(x, hx, 0, L * 0.085, W * 0.5, tarp);
          for (const [mx, d] of [[L * 0.245, 1], [-L * 0.26, -1]]) { mast(x, mx, 0, W * 0.4, W * 0.04, W * 0.6); derrick(x, mx, 0, L * 0.06, d > 0 ? -0.5 : Math.PI + 0.5, W * 0.03); derrick(x, mx, 0, L * 0.06, d > 0 ? 0.5 : Math.PI - 0.5, W * 0.03); }
          tower(x, 0, 0, L * 0.2, W * 0.72, troop && ww2 ? '#a7afb4' : '#efe9dc', 3, W * 0.1);
          const band = troop ? (ww2 ? null : '#b23a2a') : v === 1 ? '#c8a12a' : '#b23a2a';
          funnelHQ(x, -L * 0.05, 0, W * 0.15, W * 0.13, troop && ww2 ? '#69757c' : '#1c1c1c', band, W * 0.28); funnels = [[-L * 0.05, 0]];
          for (const bx of [L * 0.04, -L * 0.03]) { lifeboat(x, bx, -W * 0.36, L * 0.045, W * 0.12); lifeboat(x, bx, W * 0.33, L * 0.045, W * 0.12); }
          if (troop) for (let i = 0; i < 4; i++) { lifeboat(x, -L * 0.13 + i * L * 0.05, -W * 0.37, L * 0.04, W * 0.1); lifeboat(x, -L * 0.13 + i * L * 0.05, W * 0.34, L * 0.04, W * 0.1); }
        }
        grain(x, L, W, 0.5);
        return { flag: [-L * 0.49, 0], funnels };
      });
    }
    if (type === 'submarine') {
      const L0 = S * 0.58, W0 = L0 * 0.1;
      return this.make(key, L0, W0, (x, L, W) => {
        const col = ww2 ? '#454d53' : '#525549';
        x.beginPath(); x.moveTo(L / 2, 0); x.bezierCurveTo(L * 0.42, -W * 0.5, L * 0.1, -W * 0.5, 0, -W * 0.5); x.lineTo(-L * 0.3, -W * 0.45); x.quadraticCurveTo(-L * 0.5, -W * 0.15, -L / 2, 0); x.quadraticCurveTo(-L * 0.5, W * 0.15, -L * 0.3, W * 0.45); x.lineTo(0, W * 0.5); x.bezierCurveTo(L * 0.1, W * 0.5, L * 0.42, W * 0.5, L / 2, 0); x.closePath();
        const g = x.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, sh(col, 0.25)); g.addColorStop(0.5, col); g.addColorStop(1, sh(col, -0.5)); x.fillStyle = g; x.fill(); x.lineWidth = 1; x.strokeStyle = 'rgba(0,0,0,.7)'; x.stroke();
        // casing deck, conning tower with shadow, deck gun
        x.fillStyle = sh(col, 0.12); x.fillRect(-L * 0.32, -W * 0.16, L * 0.7, W * 0.32);
        x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = 0.6; for (let px = -L * 0.32; px < L * 0.38; px += L * 0.02) { x.beginPath(); x.moveTo(px, -W * 0.16); x.lineTo(px, W * 0.16); x.stroke(); }
        lift(x, W * 0.5, () => { x.beginPath(); x.ellipse(L * 0.02, 0, L * 0.08, W * 0.26, 0, 0, 7); }, litGrad(x, 0, 0, L * 0.16, W * 0.5, sh(col, -0.05)));
        x.fillStyle = '#1b1f22'; x.beginPath(); x.ellipse(L * 0.04, 0, L * 0.025, W * 0.12, 0, 0, 7); x.fill();
        aa(x, L * 0.15, 0, W * 0.35, col);
        grain(x, L, W, 0.6);
        return { flag: [-L * 0.02, 0] };
      });
    }
    if (type === 'destroyer') {
      const L0 = S * 0.6, W0 = L0 * 0.1;
      return this.make(key, L0, W0, (x, L, W) => {
        hullHQ(x, L, W, { hull: grey, boot: '#3a2a26', deck: ww2 ? '#6e767c' : '#8a7458', bow: 1, stern: 'cruiser', plates: ww2, planks: !ww2 });
        bigTurret(x, L * 0.33, 0, W * 0.2, 1, ww2 ? 2 : 1, grey, W * 0.6);
        bigTurret(x, L * 0.22, -0, W * 0.18, 1, ww2 ? 2 : 1, grey, W * 0.55);
        bigTurret(x, -L * 0.36, 0, W * 0.2, -1, ww2 ? 2 : 1, grey, W * 0.6);
        tower(x, L * 0.1, 0, L * 0.12, W * 0.62, dgrey, 3, W * 0.12);
        mast(x, L * 0.06, 0, W * 0.5, W * 0.03, W * 1.2);
        const fx = ww2 ? [-L * 0.02, -L * 0.12] : [L * 0.0, -L * 0.07, -L * 0.14, -L * 0.21];
        fx.forEach((f) => funnelHQ(x, f, 0, W * (ww2 ? 0.17 : 0.13), W * 0.16, sh(grey, -0.08), '#222', W * 0.35));
        // torpedo tube mounts, depth charge racks, light guns
        for (const tx of [-L * 0.2, -L * 0.27]) { x.save(); x.translate(tx, 0); x.rotate(0.35); x.fillStyle = '#4e575d'; x.fillRect(-W * 0.3, -W * 0.12, W * 0.6, W * 0.24); x.fillStyle = '#2d3236'; for (let k = -1; k <= 1; k++) x.fillRect(-W * 0.3, k * W * 0.07 - W * 0.02, W * 0.62, W * 0.04); x.restore(); }
        for (const s of [-1, 1]) { aa(x, L * 0.02, s * W * 0.3, W * 0.15, grey); aa(x, -L * 0.3, s * W * 0.28, W * 0.14, grey); }
        x.fillStyle = '#3b4247'; x.fillRect(-L * 0.47, -W * 0.22, L * 0.04, W * 0.12); x.fillRect(-L * 0.47, W * 0.1, L * 0.04, W * 0.12);
        lifeboat(x, -L * 0.07, W * 0.33, L * 0.045, W * 0.15, '#c9c4b6');
        return { flag: [-L * 0.48, 0], funnels: fx.map((f) => [f, 0]) };
      });
    }
    if (type === 'carrier') {
      const L0 = S * 1.18, W0 = L0 * 0.14;
      return this.make(key, L0, W0, (x, L, W) => {
        hullHQ(x, L * 0.94, W * 0.7, { hull: grey, boot: '#3a2a26', deck: grey, bow: 0.85, stern: 'transom' });
        // overhanging wooden flight deck, raised: it casts a big shadow on the hull and sea
        const deck = () => { x.beginPath(); x.moveTo(L * 0.45, -W * 0.3); x.quadraticCurveTo(L * 0.49, 0, L * 0.45, W * 0.3); x.lineTo(-L * 0.49, W * 0.36); x.lineTo(-L * 0.49, -W * 0.36); x.closePath(); };
        lift(x, W * 0.28, deck, ww2 ? '#8a7255' : '#7f7869');
        x.save(); deck(); x.clip();
        const pw = W * 0.04; for (let y = -W / 2; y < W / 2; y += pw) { x.fillStyle = `rgba(${rnd() < 0.5 ? '255,240,210' : '50,30,12'},${0.05 + rnd() * 0.07})`; x.fillRect(-L / 2, y, L, pw); x.fillStyle = 'rgba(40,25,10,.22)'; x.fillRect(-L / 2, y, L, 0.7); }
        x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = W * 0.018; x.setLineDash([L * 0.03, L * 0.02]); x.beginPath(); x.moveTo(L * 0.43, 0); x.lineTo(-L * 0.47, 0); x.stroke(); x.setLineDash([]);
        x.lineWidth = W * 0.012; for (const y of [-W * 0.3, W * 0.3]) { x.beginPath(); x.moveTo(L * 0.42, y * 0.8); x.lineTo(-L * 0.48, y); x.stroke(); }
        for (const ex of [L * 0.28, L * 0.0, -L * 0.3]) { x.fillStyle = 'rgba(0,0,0,.28)'; x.fillRect(ex, -W * 0.17, L * 0.075, W * 0.34); x.strokeStyle = 'rgba(255,255,255,.5)'; x.strokeRect(ex, -W * 0.17, L * 0.075, W * 0.34); }
        x.restore();
        tower(x, L * 0.06, W * 0.38, L * 0.16, W * 0.15, dgrey, 3, W * 0.2);
        funnelHQ(x, -L * 0.03, W * 0.4, W * 0.09, W * 0.07, '#3a3d40', null, W * 0.5);
        mast(x, L * 0.1, W * 0.38, W * 0.18, W * 0.025, W);
        for (let i = 0; i < 12; i++) plane(x, -L * 0.42 + (i % 4) * L * 0.055, (Math.floor(i / 4) - 1) * W * 0.2, W * 0.22, ww2 ? '#5f7462' : '#87907a');
        for (const s of [-1, 1]) for (let k = 0; k < 4; k++) aa(x, L * 0.3 - k * L * 0.18, s * W * 0.36, W * 0.08, grey);
        return { flag: [-L * 0.49, W * 0.3], funnels: [[-L * 0.03, W * 0.4]] };
      });
    }
    // cruiser: dreadnought (1914) or fast battleship (1939)
    const L0 = S * 0.95, W0 = L0 * 0.135;
    return this.make(key, L0, W0, (x, L, W) => {
      hullHQ(x, L, W, { hull: grey, boot: '#5a2620', deck: ww2 ? '#a88660' : '#b09a78', bow: 0.9, stern: 'cruiser', planks: true });
      const tr = W * 0.17, bar = ww2 ? 3 : 2, bl = W * 0.75;
      bigTurret(x, L * 0.3, 0, tr, 1, bar, grey, bl); bigTurret(x, L * 0.19, 0, tr * 1.02, 1, bar, grey, bl);
      bigTurret(x, -L * 0.25, 0, tr * 1.02, -1, bar, grey, bl); bigTurret(x, -L * 0.36, 0, tr, -1, bar, grey, bl);
      // secondary battery and AA along both sides
      for (const s of [-1, 1]) {
        for (const sx of [L * 0.07, -L * 0.03, -L * 0.13]) bigTurret(x, sx, s * W * 0.3, W * 0.06, 1, 2, grey, W * 0.18);
        if (ww2) for (let k = 0; k < 6; k++) aa(x, L * 0.12 - k * L * 0.05, s * W * 0.4, W * 0.055, grey);
      }
      // armoured citadel, conning tower, bridge levels, funnel(s), masts, boats
      lift(x, W * 0.12, rect(x, -L * 0.03, 0, L * 0.32, W * 0.5, W * 0.05), litGrad(x, 0, 0, L * 0.32, W * 0.5, sh(grey, 0.06)));
      tower(x, L * 0.09, 0, L * 0.11, W * 0.42, dgrey, 4, W * 0.14);
      const fx = ww2 ? [-L * 0.05] : [-L * 0.02, -L * 0.11];
      fx.forEach((f) => funnelHQ(x, f, 0, W * (ww2 ? 0.16 : 0.12), W * (ww2 ? 0.14 : 0.11), sh(grey, -0.06), '#262626', W * 0.5));
      mast(x, L * 0.12, 0, W * 0.45, W * 0.025, W * 1.6); mast(x, -L * 0.15, 0, W * 0.35, W * 0.02, W * 1.2);
      for (const bx of [-L * 0.09, -L * 0.14]) { lifeboat(x, bx, -W * 0.16, L * 0.035, W * 0.1, '#c9c4b6'); lifeboat(x, bx, W * 0.16, L * 0.035, W * 0.1, '#c9c4b6'); }
      if (ww2) { x.strokeStyle = '#333'; x.lineWidth = W * 0.03; x.beginPath(); x.moveTo(-L * 0.44, -W * 0.2); x.lineTo(-L * 0.4, W * 0.15); x.stroke(); plane(x, -L * 0.43, -W * 0.05, W * 0.28, '#6b7d6a', false, 0.3); }
      return { flag: [-L * 0.49, 0], funnels: fx.map((f) => [f, 0]) };
    });
  };

  // ================================================================== modern era
  S0.ship_modern = function (key, S, type, v) {
    seed = 29 + type.length * 5 + v * 17; S = SL;
    const grey = '#8d969d', deckG = '#6a7177';
    if (type === 'merchant') {
      if (v === 2) { // crude tanker
        const L0 = S * 1.05, W0 = L0 * 0.16;
        return this.make(key, L0, W0, (x, L, W) => {
          hullHQ(x, L, W, { hull: '#1f2830', boot: '#8b2b22', deck: '#8e3a2e', bow: 0.45, stern: 'transom', plates: true });
          // pipe rack, manifold, cranes, tank hatches
          x.fillStyle = '#d7d0c2'; for (const y of [-W * 0.06, -W * 0.02, W * 0.02]) x.fillRect(-L * 0.3, y - W * 0.012, L * 0.72, W * 0.024);
          for (let i = 0; i < 14; i++) { const px = L * 0.38 - i * L * 0.05; x.fillStyle = '#5a2620'; x.beginPath(); x.arc(px, W * 0.16, W * 0.045, 0, 7); x.fill(); x.beginPath(); x.arc(px, -W * 0.2, W * 0.035, 0, 7); x.fill(); x.fillStyle = '#e8e2d6'; x.fillRect(px - 0.5, -W * 0.3, 1, W * 0.6); }
          lift(x, W * 0.06, rect(x, L * 0.05, 0, L * 0.04, W * 0.76, 1), '#e8e2d6');
          for (const s of [-1, 1]) { x.strokeStyle = '#f0c419'; x.lineWidth = W * 0.03; x.beginPath(); x.moveTo(L * 0.05, s * W * 0.25); x.lineTo(L * 0.12, s * W * 0.33); x.stroke(); }
          tower(x, -L * 0.37, 0, L * 0.12, W * 0.86, '#f4f1ea', 4, W * 0.1);
          funnelHQ(x, -L * 0.45, 0, W * 0.08, W * 0.12, '#e2ddd2', '#2d4f8a', W * 0.4);
          lifeboat(x, -L * 0.48, W * 0.2, L * 0.03, W * 0.16, '#ff7a1a');
          return { flag: [-L * 0.5, 0], funnels: [[-L * 0.45, 0]] };
        });
      }
      // container ship: bays of stacked boxes in many colours, lashing bridges, bridge three quarters aft
      const L0 = S * 1.08, W0 = L0 * 0.145;
      return this.make(key, L0, W0, (x, L, W) => {
        hullHQ(x, L, W, { hull: v === 1 ? '#1d3d63' : '#22262b', boot: '#8b2b22', deck: '#4b5157', bow: 0.55, stern: 'transom', plates: true });
        const cols = ['#b8382b', '#2b7bbd', '#cf8a1d', '#2a7f4b', '#6e3d8f', '#d5dadd', '#9a4a1d', '#1f9c8a', '#5a6a79', '#e8c63d', '#7b8a2f', '#c7c2b6'];
        const bay = L * 0.052, row = W * 0.105;
        for (let i = 0; i < 13; i++) {
          const bx = L * 0.38 - i * bay * 1.08; if (i === 10) continue; // bridge bay
          const h = 1 + Math.floor(rnd() * 4); // stack height: taller stacks cast longer shadows
          for (let j = -3; j <= 3; j++) {
            if (rnd() < 0.06 || (i === 0 && Math.abs(j) === 3)) continue;
            const c = cols[Math.floor(rnd() * cols.length)], hh = W * 0.03 * (h + (rnd() < 0.3 ? 1 : 0));
            lift(x, hh, rect(x, bx, j * row, bay, row * 0.94, 0.4), litGrad(x, bx, j * row, bay, row, c), sh(c, -0.5));
            x.strokeStyle = 'rgba(0,0,0,.2)'; x.lineWidth = 0.5; for (let k = 1; k < 4; k++) { x.beginPath(); x.moveTo(bx - bay / 2 + k * bay / 4, j * row - row * 0.45); x.lineTo(bx - bay / 2 + k * bay / 4, j * row + row * 0.45); x.stroke(); }
          }
          x.fillStyle = 'rgba(30,34,38,.55)'; x.fillRect(bx - bay * 0.58, -W * 0.38, bay * 0.06, W * 0.76); // lashing bridge
        }
        const bxp = L * 0.38 - 10 * bay * 1.08;
        tower(x, bxp, 0, bay * 0.9, W * 1.0, '#f4f1ea', 5, W * 0.12);
        funnelHQ(x, -L * 0.44, 0, W * 0.07, W * 0.11, '#e2ddd2', '#b8382b', W * 0.45);
        lifeboat(x, -L * 0.48, W * 0.24, L * 0.028, W * 0.14, '#ff7a1a');
        return { flag: [-L * 0.5, 0], funnels: [[-L * 0.44, 0]] };
      });
    }
    if (type === 'transport') { // amphibious assault ship
      const L0 = S * 0.98, W0 = L0 * 0.16;
      return this.make(key, L0, W0, (x, L, W) => {
        hullHQ(x, L, W * 0.86, { hull: grey, boot: '#2a2d30', deck: grey, bow: 0.55, stern: 'transom' });
        const deck = () => { x.beginPath(); x.moveTo(L * 0.46, -W * 0.32); x.quadraticCurveTo(L * 0.5, 0, L * 0.46, W * 0.32); x.lineTo(-L * 0.49, W * 0.4); x.lineTo(-L * 0.49, -W * 0.4); x.closePath(); };
        lift(x, W * 0.14, deck, '#596066');
        x.save(); deck(); x.clip(); grain(x, L, W, 1.4);
        x.strokeStyle = 'rgba(255,255,255,.75)'; x.lineWidth = W * 0.015; x.beginPath(); x.moveTo(L * 0.45, -W * 0.12); x.lineTo(-L * 0.48, -W * 0.12); x.stroke();
        for (let i = 0; i < 6; i++) { const px = L * 0.33 - i * L * 0.14; x.beginPath(); x.arc(px, -W * 0.12, W * 0.11, 0, 7); x.stroke(); x.fillStyle = 'rgba(255,255,255,.7)'; x.font = `bold ${W * 0.12}px sans-serif`; x.fillText(String(i + 1), px - W * 0.03, -W * 0.08); }
        x.restore();
        tower(x, -L * 0.04, W * 0.33, L * 0.2, W * 0.17, '#a2aab0', 4, W * 0.14);
        mast(x, 0, W * 0.33, W * 0.2, W * 0.02, W * 1.2);
        plane(x, L * 0.2, -W * 0.12, W * 0.32, '#5b6a52', false, 0); plane(x, -L * 0.15, -W * 0.12, W * 0.32, '#5b6a52', false, 0);
        for (let i = 0; i < 4; i++) plane(x, -L * 0.38 + i * L * 0.06, W * 0.16, W * 0.24, '#8c949a', true, Math.PI / 2);
        return { flag: [-L * 0.48, W * 0.3] };
      });
    }
    if (type === 'submarine') {
      const L0 = S * 0.6, W0 = L0 * 0.1;
      return this.make(key, L0, W0, (x, L, W) => {
        const col = '#24292e';
        x.beginPath(); x.ellipse(L * 0.02, 0, L * 0.48, W * 0.5, 0, 0, 7);
        const g = x.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, '#4a5158'); g.addColorStop(0.45, col); g.addColorStop(1, '#0c0e10'); x.fillStyle = g; x.fill();
        x.fillStyle = 'rgba(255,255,255,.08)'; x.beginPath(); x.ellipse(0, -W * 0.16, L * 0.4, W * 0.12, 0, 0, 7); x.fill();
        lift(x, W * 0.6, () => { x.beginPath(); x.ellipse(L * 0.16, 0, L * 0.06, W * 0.2, 0, 0, 7); }, '#2b3136');
        x.strokeStyle = '#1a1e22'; x.lineWidth = W * 0.1; x.beginPath(); x.moveTo(L * 0.16, -W * 0.45); x.lineTo(L * 0.16, W * 0.45); x.stroke();
        x.beginPath(); x.moveTo(-L * 0.44, -W * 0.5); x.lineTo(-L * 0.44, W * 0.5); x.stroke();
        x.fillStyle = 'rgba(0,0,0,.3)'; for (let k = 0; k < 12; k++) x.fillRect(-L * 0.05 - k * L * 0.025, -W * 0.08, L * 0.012, W * 0.16);
        return { flag: [L * 0.1, 0] };
      });
    }
    if (type === 'carrier') { // supercarrier with angled deck
      const L0 = S * 1.32, W0 = L0 * 0.24;
      return this.make(key, L0, W0, (x, L, W) => {
        hullHQ(x, L * 0.9, W * 0.5, { hull: grey, boot: '#2a2d30', deck: grey, bow: 0.7, stern: 'transom' });
        const deck = () => { x.beginPath(); x.moveTo(L * 0.45, -W * 0.16); x.lineTo(L * 0.47, W * 0.08); x.lineTo(L * 0.1, W * 0.28); x.lineTo(-L * 0.42, W * 0.32); x.lineTo(-L * 0.49, W * 0.2); x.lineTo(-L * 0.49, -W * 0.18); x.lineTo(-L * 0.2, -W * 0.48); x.lineTo(-L * 0.02, -W * 0.48); x.lineTo(L * 0.2, -W * 0.24); x.closePath(); };
        lift(x, W * 0.12, deck, '#555c62');
        x.save(); deck(); x.clip(); grain(x, L, W, 1.6);
        // landing area, catapult tracks, foul lines
        x.strokeStyle = 'rgba(255,255,255,.85)'; x.lineWidth = W * 0.008; x.setLineDash([L * 0.02, L * 0.014]);
        x.beginPath(); x.moveTo(-L * 0.47, W * 0.1); x.lineTo(-L * 0.04, -W * 0.42); x.stroke(); x.setLineDash([]);
        x.strokeStyle = 'rgba(240,200,60,.85)'; x.lineWidth = W * 0.008; x.beginPath(); x.moveTo(-L * 0.47, W * 0.17); x.lineTo(0, -W * 0.38); x.moveTo(-L * 0.44, W * 0.03); x.lineTo(-L * 0.08, -W * 0.46); x.stroke();
        x.strokeStyle = 'rgba(20,20,20,.6)'; x.lineWidth = W * 0.006; for (const y of [-W * 0.13, -W * 0.03]) { x.beginPath(); x.moveTo(L * 0.44, y); x.lineTo(L * 0.16, y); x.stroke(); }
        for (const [cx, cy] of [[-L * 0.2, -W * 0.22], [-L * 0.1, -W * 0.33]]) { x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + L * 0.12, cy - W * 0.12); x.stroke(); }
        x.fillStyle = 'rgba(255,255,255,.75)'; x.font = `bold ${W * 0.12}px sans-serif`; x.fillText('73', L * 0.3, W * 0.05);
        x.restore();
        tower(x, L * 0.02, W * 0.24, L * 0.09, W * 0.1, '#a3abb1', 5, W * 0.14);
        mast(x, L * 0.03, W * 0.24, W * 0.12, W * 0.012, W * 0.9);
        for (let i = 0; i < 12; i++) plane(x, -L * 0.37 + (i % 6) * L * 0.055, W * (i < 6 ? 0.18 : 0.06), W * 0.13, '#9aa2a8', true, i % 2 ? 0.6 : 0);
        for (let i = 0; i < 4; i++) plane(x, L * 0.32 - i * L * 0.05, -W * 0.11 - (i % 2) * W * 0.05, W * 0.13, '#9aa2a8', true, 0);
        plane(x, L * 0.24, W * 0.0, W * 0.13, '#9aa2a8', true, 0);
        return { flag: [-L * 0.48, W * 0.25] };
      });
    }
    // destroyer and cruiser: guided-missile warships
    const big = type === 'cruiser', L0 = S * (big ? 0.84 : 0.68), W0 = L0 * (big ? 0.11 : 0.12);
    return this.make(key, L0, W0, (x, L, W) => {
      hullHQ(x, L, W, { hull: grey, boot: '#2a2d30', deck: deckG, bow: 0.95, stern: 'transom', plates: true });
      // 5-inch gun forward
      x.save(); x.translate(L * 0.35, 0);
      lift(x, W * 0.12, () => { x.beginPath(); x.moveTo(W * 0.2, -W * 0.13); x.lineTo(W * 0.2, W * 0.13); x.lineTo(-W * 0.15, W * 0.16); x.quadraticCurveTo(-W * 0.24, 0, -W * 0.15, -W * 0.16); x.closePath(); }, litGrad(x, 0, 0, W * 0.4, W * 0.3, '#a9b1b7'));
      x.strokeStyle = '#3e454a'; x.lineWidth = W * 0.05; x.beginPath(); x.moveTo(W * 0.2, 0); x.lineTo(W * 0.62, 0); x.stroke(); x.restore();
      vls(x, L * 0.23, 0, big ? 8 : 6, 4, W * 0.075, deckG);
      if (big) { vls(x, -L * 0.26, 0, 8, 4, W * 0.075, deckG); bigTurret(x, -L * 0.37, 0, W * 0.12, -1, 1, '#a9b1b7', W * 0.4); }
      // angled stealth superstructure, faceted, with the radar faces
      const fwd = () => { x.beginPath(); x.moveTo(L * 0.15, -W * 0.3); x.lineTo(L * 0.17, 0); x.lineTo(L * 0.15, W * 0.3); x.lineTo(-L * 0.04, W * 0.36); x.lineTo(-L * 0.04, -W * 0.36); x.closePath(); };
      lift(x, W * 0.3, fwd, litGrad(x, L * 0.05, 0, L * 0.2, W * 0.7, '#a4acb2'));
      const top = () => { x.beginPath(); x.moveTo(L * 0.1, -W * 0.16); x.lineTo(L * 0.12, 0); x.lineTo(L * 0.1, W * 0.16); x.lineTo(L * 0.0, W * 0.19); x.lineTo(L * 0.0, -W * 0.19); x.closePath(); };
      lift(x, W * 0.25, top, litGrad(x, L * 0.06, 0, L * 0.12, W * 0.38, '#b9c0c5'));
      x.fillStyle = '#5f676d'; for (const [px, py] of [[L * 0.11, -W * 0.1], [L * 0.11, W * 0.1]]) { x.fillRect(px - W * 0.03, py - W * 0.07, W * 0.06, W * 0.14); }
      x.fillStyle = 'rgba(20,28,36,.8)'; x.fillRect(L * 0.115, -W * 0.13, W * 0.03, W * 0.26);
      mast(x, L * 0.04, 0, W * 0.5, W * 0.02, W * 1.8);
      // stacks, aft hangar and helicopter deck
      for (const fx of [-L * 0.07, -L * 0.13]) lift(x, W * 0.25, rect(x, fx, 0, L * 0.04, W * 0.26, W * 0.04), litGrad(x, fx, 0, L * 0.04, W * 0.26, '#9aa3a9'));
      for (const fx of [-L * 0.07, -L * 0.13]) { x.fillStyle = '#1b1d1f'; x.fillRect(fx - L * 0.012, -W * 0.06, L * 0.024, W * 0.05); x.fillRect(fx - L * 0.012, W * 0.01, L * 0.024, W * 0.05); }
      lift(x, W * 0.22, rect(x, -L * 0.2, 0, L * 0.08, W * 0.6, W * 0.03), litGrad(x, -L * 0.2, 0, L * 0.08, W * 0.6, '#a0a8ae'));
      x.strokeStyle = 'rgba(255,255,255,.8)'; x.lineWidth = W * 0.025; x.beginPath(); x.arc(-L * 0.38, 0, W * 0.24, 0, 7); x.stroke();
      x.lineWidth = W * 0.03; x.beginPath(); x.moveTo(-L * 0.41, -W * 0.1); x.lineTo(-L * 0.41, W * 0.1); x.moveTo(-L * 0.35, -W * 0.1); x.lineTo(-L * 0.35, W * 0.1); x.moveTo(-L * 0.41, 0); x.lineTo(-L * 0.35, 0); x.stroke();
      for (const s of [-1, 1]) { aa(x, -L * 0.03, s * W * 0.36, W * 0.12, grey); x.fillStyle = '#3e454a'; x.fillRect(-L * 0.17, s * W * 0.34 - W * 0.05, L * 0.04, W * 0.1); }
      return { flag: [-L * 0.49, 0], funnels: [[-L * 0.1, 0]] };
    });
  };

  // ================================================================== trains, seen from above
  const baseCar = S0.car;
  S0.car = function (tier, kind) {
    const key = 'carhq:' + tier + ':' + kind;
    if (this.cache.has(key)) return this.cache.get(key);
    const L = 200, W = 52; seed = 3 + kind.length * 11;
    const bogies = (x, col) => { x.fillStyle = col || '#1c1c1c'; for (const bx of [-L * 0.34, L * 0.34]) { x.fillRect(bx - L * 0.07, -W * 0.52, L * 0.14, W * 0.08); x.fillRect(bx - L * 0.07, W * 0.44, L * 0.14, W * 0.08); } };
    const body = (x, col, r, w) => lift(x, W * 0.14, rect(x, 0, 0, L * 0.97, W * (w || 0.9), r == null ? W * 0.08 : r), (() => { const g = x.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, sh(col, 0.25)); g.addColorStop(0.5, col); g.addColorStop(1, sh(col, -0.35)); return g; })(), 'rgba(0,0,0,.55)');
    const draw = {
      loco: (x) => {
        bogies(x);
        // running board, boiler with bands and a lit top, smokebox, chimney, steam dome, sand dome, cab with roof
        lift(x, W * 0.08, rect(x, L * 0.02, 0, L * 0.94, W * 0.86, 3), '#2b2522');
        const bg = x.createLinearGradient(0, -W * 0.34, 0, W * 0.34); bg.addColorStop(0, '#6b6560'); bg.addColorStop(0.3, '#2c2826'); bg.addColorStop(1, '#0b0a09');
        lift(x, W * 0.2, rect(x, L * 0.1, 0, L * 0.68, W * 0.64, W * 0.32), bg);
        x.strokeStyle = '#b8963f'; x.lineWidth = 2.2; for (const bx of [-L * 0.08, L * 0.1, L * 0.28]) { x.beginPath(); x.moveTo(bx, -W * 0.31); x.lineTo(bx, W * 0.31); x.stroke(); }
        x.fillStyle = '#161412'; x.fillRect(L * 0.38, -W * 0.33, L * 0.08, W * 0.66);
        S0.disc(x, L * 0.4, 0, W * 0.13, '#141210', '#000');
        S0.disc(x, L * 0.16, 0, W * 0.14, '#b8963f', '#6d5a22'); S0.disc(x, L * 0.04, 0, W * 0.1, '#2a2725', '#000');
        x.fillStyle = '#9e2a20'; x.fillRect(L * 0.47, -W * 0.48, L * 0.03, W * 0.96);
        lift(x, W * 0.35, rect(x, -L * 0.36, 0, L * 0.22, W * 0.96, 3), (() => { const g = x.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, '#5c4a40'); g.addColorStop(1, '#2a201b'); return g; })());
        x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(-L * 0.46, -W * 0.44, L * 0.2, W * 0.14);
        return { smoke: [[L * 0.4, 0]] };
      },
      tender: (x) => { bogies(x); body(x, '#2a2522', 4); const g = x.createRadialGradient(-L * 0.05, -W * 0.1, 2, 0, 0, L * 0.4); g.addColorStop(0, '#3e3e3e'); g.addColorStop(1, '#0a0a0a'); x.fillStyle = g; x.fillRect(-L * 0.4, -W * 0.34, L * 0.78, W * 0.68); for (let i = 0; i < 70; i++) { x.fillStyle = rnd() < 0.4 ? 'rgba(120,120,120,.35)' : 'rgba(0,0,0,.4)'; x.beginPath(); x.arc(-L * 0.38 + rnd() * L * 0.74, -W * 0.32 + rnd() * W * 0.64, 1 + rnd() * 2.5, 0, 7); x.fill(); } },
      box: (x) => { bogies(x); body(x, tier === 'modern' ? '#8a3324' : '#7a3a22', 3); x.strokeStyle = 'rgba(0,0,0,.3)'; x.lineWidth = 1.6; for (let i = -6; i <= 6; i++) { x.beginPath(); x.moveTo(i * L * 0.072, -W * 0.45); x.lineTo(i * L * 0.072, W * 0.45); x.stroke(); } x.fillStyle = '#3a2a1f'; x.fillRect(-L * 0.47, -W * 0.06, L * 0.94, W * 0.12); x.fillStyle = 'rgba(255,255,255,.18)'; x.fillRect(-L * 0.47, -W * 0.4, L * 0.94, W * 0.08); },
      tank: (x) => { bogies(x); lift(x, W * 0.06, rect(x, 0, 0, L * 0.96, W * 0.5, 2), '#2a2a2a'); const g = x.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, '#dfe2e3'); g.addColorStop(0.35, '#9aa0a2'); g.addColorStop(1, '#3f4446'); lift(x, W * 0.3, rect(x, 0, 0, L * 0.9, W * 0.9, W * 0.45), g); S0.disc(x, 0, 0, W * 0.16, '#7a8082'); x.strokeStyle = '#555'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(-L * 0.44, -W * 0.38); x.lineTo(L * 0.44, -W * 0.38); x.stroke(); },
      coal: (x) => { bogies(x); body(x, '#3a3330', 3); x.fillStyle = '#0d0d0d'; x.fillRect(-L * 0.44, -W * 0.36, L * 0.88, W * 0.72); for (let i = 0; i < 90; i++) { x.fillStyle = rnd() < 0.35 ? 'rgba(130,130,130,.4)' : 'rgba(0,0,0,.5)'; x.beginPath(); x.arc(-L * 0.42 + rnd() * L * 0.84, -W * 0.33 + rnd() * W * 0.66, 1 + rnd() * 3, 0, 7); x.fill(); } x.strokeStyle = '#2a2420'; x.lineWidth = 2; for (const bx of [-L * 0.15, L * 0.15]) { x.beginPath(); x.moveTo(bx, -W * 0.4); x.lineTo(bx, W * 0.4); x.stroke(); } },
      coach: (x) => { bogies(x); const col = tier === 'modern' ? '#c4c9ce' : '#2c5638'; body(x, col, W * 0.25); x.fillStyle = sh(col, -0.18); x.fillRect(-L * 0.45, -W * 0.16, L * 0.9, W * 0.32); x.fillStyle = sh(col, 0.15); x.fillRect(-L * 0.45, -W * 0.16, L * 0.9, W * 0.06); for (let i = 0; i < 7; i++) { x.fillStyle = 'rgba(40,40,40,.6)'; x.beginPath(); x.arc(-L * 0.36 + i * L * 0.12, -W * 0.3, W * 0.05, 0, 7); x.fill(); } },
      flat: (x) => { bogies(x); lift(x, W * 0.06, rect(x, 0, 0, L * 0.98, W * 0.7, 2), '#3a3d40'); const c = ['#b8382b', '#2b7bbd', '#cf8a1d', '#2a7f4b', '#6e3d8f', '#d5dadd']; const k = Math.floor(rnd() * 6); for (const [cx, ci] of [[-L * 0.24, k], [L * 0.24, (k + 2) % 6]]) { lift(x, W * 0.3, rect(x, cx, 0, L * 0.46, W * 0.92, 1), litGrad(x, cx, 0, L * 0.46, W * 0.92, c[ci]), sh(c[ci], -0.5)); x.strokeStyle = 'rgba(0,0,0,.22)'; x.lineWidth = 1; for (let i = 1; i < 8; i++) { x.beginPath(); x.moveTo(cx - L * 0.23 + i * L * 0.0575, -W * 0.44); x.lineTo(cx - L * 0.23 + i * L * 0.0575, W * 0.44); x.stroke(); } } },
      diesel: (x) => { bogies(x); body(x, '#1f4e8c', W * 0.18); x.fillStyle = '#f0c419'; x.beginPath(); x.moveTo(L * 0.485, -W * 0.45); x.lineTo(L * 0.485, W * 0.45); x.lineTo(L * 0.38, W * 0.45); x.lineTo(L * 0.42, -W * 0.45); x.fill(); x.fillStyle = '#2b3138'; x.fillRect(-L * 0.38, -W * 0.3, L * 0.58, W * 0.6); for (let i = 0; i < 4; i++) { S0.disc(x, -L * 0.3 + i * L * 0.14, 0, W * 0.2, '#454c53'); x.strokeStyle = '#1a1e22'; x.lineWidth = 1.2; for (let a = 0; a < 6; a++) { x.beginPath(); x.moveTo(-L * 0.3 + i * L * 0.14, 0); x.lineTo(-L * 0.3 + i * L * 0.14 + Math.cos(a) * W * 0.18, Math.sin(a) * W * 0.18); x.stroke(); } } x.fillStyle = 'rgba(160,210,250,.85)'; x.fillRect(L * 0.31, -W * 0.32, L * 0.05, W * 0.64); return { smoke: [[-L * 0.1, 0]] }; },
      hsrnose: (x) => { bogies(x, '#333'); const p = () => { x.beginPath(); x.moveTo(-L / 2, -W * 0.44); x.lineTo(L * 0.05, -W * 0.44); x.bezierCurveTo(L * 0.42, -W * 0.42, L * 0.5, -W * 0.12, L * 0.5, 0); x.bezierCurveTo(L * 0.5, W * 0.12, L * 0.42, W * 0.42, L * 0.05, W * 0.44); x.lineTo(-L / 2, W * 0.44); x.closePath(); }; const g = x.createLinearGradient(0, -W / 2, 0, W / 2); g.addColorStop(0, '#ffffff'); g.addColorStop(0.6, '#e2e6e9'); g.addColorStop(1, '#a4aab0'); lift(x, W * 0.16, p, g, 'rgba(60,66,72,.7)'); x.fillStyle = '#b8382b'; x.fillRect(-L / 2, W * 0.28, L * 0.6, W * 0.07); x.fillStyle = '#16202a'; x.beginPath(); x.ellipse(L * 0.28, 0, L * 0.1, W * 0.3, 0, 0, 7); x.fill(); x.fillStyle = 'rgba(255,255,255,.35)'; x.beginPath(); x.ellipse(L * 0.26, -W * 0.1, L * 0.05, W * 0.08, 0, 0, 7); x.fill(); },
      hsrcar: (x) => { bogies(x, '#333'); body(x, '#eef1f3', W * 0.32); x.fillStyle = '#b8382b'; x.fillRect(-L / 2, W * 0.28, L, W * 0.07); x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(-L * 0.44, -W * 0.1, L * 0.88, W * 0.2); x.strokeStyle = '#555'; x.lineWidth = 1.6; x.beginPath(); x.moveTo(-L * 0.1, -W * 0.25); x.lineTo(L * 0.05, 0); x.lineTo(-L * 0.1, W * 0.25); x.stroke(); },
    };
    const f = draw[kind];
    if (!f) return baseCar.call(this, tier, kind);
    return this.make(key, L, W, (x) => f(x) || {});
  };
})();

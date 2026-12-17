// Aircraft on the map, small on purpose: you only see them once you zoom in.
//   - war: on every front where a side sends air power, its planes fly sorties from the nearest home city to the front,
//     circle once and fly back; drones loiter in tight orbits over the enemy side; before drones, rockets or guided
//     missiles streak across instead.
//   - peace: airliners (props before 1950, jets after) shuttle between big cities of the same country.
// Everything is drawn from world positions every frame, with time-based motion.
const Air = {
  MIN_ZOOM: 3,          // map zoom (scale / fit) where aircraft start to appear
  t: 0,

  year() { return G.E.year || 2000; },
  draw(ctx, mv, s, dt) {
    if (s < this.MIN_ZOOM || !G.S || this.year() < 1914) return;
    const running = !G.S.paused && !G.S.gameOver;
    this.t += running ? dt * (0.6 + 0.4 * Math.min(4, G.S.speed || 1)) : 0;
    const fade = Math.min(1, (s - this.MIN_ZOOM) / 0.8); // fade in instead of popping
    ctx.save(); ctx.globalAlpha = fade;
    this.size = U.clamp(2.4 * Math.pow(s, 0.5), 5, 13);
    this.drawWar(ctx, mv, s);
    if (this.year() >= 1925) this.drawAirliners(ctx, mv, s);
    ctx.restore();
  },

  // ---------------------------------------------------------------- war
  fronts() {
    const day = G.S.day;
    if (this._day !== day || !this._fr) { this._day = day; this._fr = G.frontsForMap ? G.frontsForMap() : []; }
    return this._fr;
  },
  drawWar(ctx, mv, s) {
    const fr = this.fronts(); if (!fr.length) return;
    for (const F of fr) {
      if (!F.f) continue;
      const A = U.proj(F.a[0], F.a[1]), B = U.proj(F.b[0], F.b[1]);
      const t = 0.5 + (F.progress || 0) / 220, mid = [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t];
      for (const [side, home, foe] of [[F.x, A, F.y], [F.y, B, F.x]]) {
        // read the front's weapons without touching game state (armsOf would fill in defaults)
        const can = G.armsAvailable ? G.armsAvailable(side, foe) : [];
        const arms = (F.f.arms && F.f.arms[side]) || can;
        const c = G.c(side); if (!c) continue;
        const seed = U.hash(String(side) + String(foe));
        if (arms.includes('air') && can.includes('air')) this.sorties(ctx, mv, home, mid, c.color, seed);
        if (arms.includes('drones') && can.includes('drones')) {
          // aim a little past the line, over the enemy side
          const over = [mid[0] + (mid[0] - home[0]) * 0.12, mid[1] + (mid[1] - home[1]) * 0.12];
          if (this.year() >= 2000) this.drones(ctx, mv, over, c.color, seed); else this.missiles(ctx, mv, home, over, seed);
        }
      }
    }
  },
  // Planes fly out, circle the target once and fly home, a few at a time, staggered.
  sorties(ctx, mv, from, to, color, seed) {
    const n = 3, jet = this.year() >= 1950;
    for (let k = 0; k < n; k++) {
      const u = (this.t * 0.07 + seed * 7 + k / n) % 1;
      let p, a;
      const dx = to[0] - from[0], dy = to[1] - from[1], out = Math.atan2(dy, dx), side = (k - 1) * 0.006;
      const nx = -Math.sin(out) * side, ny = Math.cos(out) * side; // fly in a loose line abreast
      if (u < 0.42) { const q = this.ease(u / 0.42); p = [from[0] + dx * q + nx, from[1] + dy * q + ny]; a = out; }
      else if (u < 0.58) { const q = (u - 0.42) / 0.16, r = 0.012, ang = out - Math.PI / 2 + q * Math.PI * 2; p = [to[0] + Math.cos(ang) * r + nx, to[1] + Math.sin(ang) * r + ny]; a = ang + Math.PI / 2; }
      else { const q = this.ease((u - 0.58) / 0.42); p = [to[0] - dx * q + nx, to[1] - dy * q + ny]; a = out + Math.PI; }
      const [x, y] = mv.toScreen(p[0], p[1]);
      if (x < -20 || y < -20 || x > mv.w + 20 || y > mv.h + 20) continue;
      if (jet) this.contrail(ctx, x, y, a, this.size);
      this.plane(ctx, x, y, a, this.size * (jet ? 1 : 0.95), color, jet ? 'jet' : 'prop');
      // bombs falling over the target
      if (u > 0.44 && u < 0.56 && ((u * 40) % 1) < 0.25) { const [tx, ty] = mv.toScreen(to[0], to[1]); this.flash(ctx, tx + (seed * 30 % 9) - 4, ty + (k * 7 % 9) - 4, this.size * 0.45); }
    }
  },
  drones(ctx, mv, at, color, seed) {
    const [cx, cy] = mv.toScreen(at[0], at[1]);
    if (cx < -40 || cy < -40 || cx > mv.w + 40 || cy > mv.h + 40) return;
    for (let k = 0; k < 2; k++) {
      const r = this.size * (1.6 + k * 0.7), ang = this.t * (0.9 - k * 0.25) + seed * 6 + k * 2.6;
      const x = cx + Math.cos(ang) * r, y = cy + Math.sin(ang) * r * 0.8;
      this.plane(ctx, x, y, ang + Math.PI / 2, this.size * 0.6, color, 'drone');
      if (Math.sin(this.t * 9 + k) > 0.6) { ctx.fillStyle = 'rgba(255,60,50,.9)'; ctx.beginPath(); ctx.arc(x, y, 0.9, 0, 7); ctx.fill(); } // nav light
    }
  },
  missiles(ctx, mv, from, to, seed) {
    const u = (this.t * 0.18 + seed * 5) % 1; if (u > 0.7) return; // a launch every few seconds
    const q = u / 0.7, dx = to[0] - from[0], dy = to[1] - from[1];
    const lift = Math.sin(q * Math.PI) * Math.hypot(dx, dy) * 0.18;
    const p = [from[0] + dx * q, from[1] + dy * q - lift];
    const [x, y] = mv.toScreen(p[0], p[1]), [px, py] = mv.toScreen(from[0] + dx * (q - 0.04), from[1] + dy * (q - 0.04) - Math.sin((q - 0.04) * Math.PI) * Math.hypot(dx, dy) * 0.18);
    ctx.strokeStyle = 'rgba(240,240,235,.55)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(x, y, 1.4, 0, 7); ctx.fill();
    if (q > 0.97) this.flash(ctx, x, y, this.size * 0.6);
  },

  // ---------------------------------------------------------------- peace: airliners between big cities
  drawAirliners(ctx, mv, s) {
    const W = typeof World !== 'undefined' ? World : null; if (!W || !W.visCities) return;
    // pairs of visible big cities with the same owner; a stable handful so the sky stays calm
    const big = W.visCities.filter((v) => v.c.cls <= 2).slice(0, 14);
    const owner = (v) => G.S.regions[v.c.rid] && G.S.regions[v.c.rid].owner;
    const pairs = [];
    for (let i = 0; i < big.length && pairs.length < 6; i++) for (let j = i + 1; j < big.length && pairs.length < 6; j++) {
      if (owner(big[i]) && owner(big[i]) === owner(big[j])) pairs.push([big[i].c, big[j].c, U.hash(big[i].c.wx + ':' + big[j].c.wy)]);
    }
    const jet = this.year() >= 1950;
    for (const [a, b, seed] of pairs) {
      const oc = G.c(owner({ c: a })), col = oc ? oc.color : '#8a9099';
      const u = (this.t * 0.035 + seed * 9) % 1, back = u > 0.5, q = this.ease(back ? (u - 0.5) * 2 : u * 2);
      const f = back ? b : a, g = back ? a : b;
      const x0 = f.wx + (g.wx - f.wx) * q, y0 = f.wy + (g.wy - f.wy) * q;
      const [x, y] = mv.toScreen(x0, y0), ang = Math.atan2(g.wy - f.wy, g.wx - f.wx);
      if (x < -20 || y < -20 || x > mv.w + 20 || y > mv.h + 20) continue;
      const climb = Math.sin(q * Math.PI); // small near airports, full size at cruise
      if (jet && climb > 0.4) this.contrail(ctx, x, y, ang, this.size * 0.9);
      this.plane(ctx, x, y, ang, this.size * (0.75 + 0.25 * climb), col, jet ? 'liner' : 'prop');
    }
  },

  // ---------------------------------------------------------------- drawing
  ease(q) { return q * q * (3 - 2 * q); },
  contrail(ctx, x, y, a, s) {
    const c = Math.cos(a), sn = Math.sin(a), L = s * 3.2;
    const g = ctx.createLinearGradient(x, y, x - c * L, y - sn * L);
    g.addColorStop(0, 'rgba(255,255,255,.5)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = g; ctx.lineWidth = Math.max(0.8, s * 0.12); ctx.lineCap = 'round';
    ctx.beginPath();
    for (const sg of [-1, 1]) { const ox = -sn * sg * s * 0.18, oy = c * sg * s * 0.18; ctx.moveTo(x - c * s * 0.3 + ox, y - sn * s * 0.3 + oy); ctx.lineTo(x - c * L + ox, y - sn * L + oy); }
    ctx.stroke();
  },
  flash(ctx, x, y, r) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(255,240,190,.95)'); g.addColorStop(1, 'rgba(255,110,30,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
  },
  // Top-down silhouettes, nose along +x. Shadow first, offset down-right, as if a little above the ground.
  plane(ctx, x, y, a, s, color, kind) {
    for (const shadow of [true, false]) {
      ctx.save(); ctx.translate(x + (shadow ? s * 0.5 : 0), y + (shadow ? s * 0.7 : 0)); ctx.rotate(a);
      ctx.fillStyle = shadow ? 'rgba(10,15,20,.22)' : '#d7dbde'; ctx.strokeStyle = 'rgba(25,28,32,.75)'; ctx.lineWidth = Math.max(0.5, s * 0.06);
      ctx.beginPath();
      if (kind === 'jet') { // swept wings, twin tail fins
        ctx.moveTo(s * 0.55, 0); ctx.lineTo(s * 0.1, -s * 0.08); ctx.lineTo(-s * 0.15, -s * 0.48); ctx.lineTo(-s * 0.28, -s * 0.48); ctx.lineTo(-s * 0.18, -s * 0.08);
        ctx.lineTo(-s * 0.42, -s * 0.07); ctx.lineTo(-s * 0.52, -s * 0.22); ctx.lineTo(-s * 0.56, -s * 0.22); ctx.lineTo(-s * 0.5, 0);
        ctx.lineTo(-s * 0.56, s * 0.22); ctx.lineTo(-s * 0.52, s * 0.22); ctx.lineTo(-s * 0.42, s * 0.07); ctx.lineTo(-s * 0.18, s * 0.08);
        ctx.lineTo(-s * 0.28, s * 0.48); ctx.lineTo(-s * 0.15, s * 0.48); ctx.lineTo(s * 0.1, s * 0.08); ctx.closePath();
      } else if (kind === 'liner') { // long body, swept wings, small tail
        ctx.moveTo(s * 0.6, 0); ctx.quadraticCurveTo(s * 0.55, -s * 0.06, s * 0.4, -s * 0.06); ctx.lineTo(s * 0.05, -s * 0.06); ctx.lineTo(-s * 0.2, -s * 0.5); ctx.lineTo(-s * 0.3, -s * 0.5);
        ctx.lineTo(-s * 0.15, -s * 0.06); ctx.lineTo(-s * 0.45, -s * 0.06); ctx.lineTo(-s * 0.55, -s * 0.2); ctx.lineTo(-s * 0.6, -s * 0.2); ctx.lineTo(-s * 0.56, 0);
        ctx.lineTo(-s * 0.6, s * 0.2); ctx.lineTo(-s * 0.55, s * 0.2); ctx.lineTo(-s * 0.45, s * 0.06); ctx.lineTo(-s * 0.15, s * 0.06); ctx.lineTo(-s * 0.3, s * 0.5);
        ctx.lineTo(-s * 0.2, s * 0.5); ctx.lineTo(s * 0.05, s * 0.06); ctx.lineTo(s * 0.4, s * 0.06); ctx.quadraticCurveTo(s * 0.55, s * 0.06, s * 0.6, 0); ctx.closePath();
      } else if (kind === 'drone') { // long straight wings, V tail
        ctx.moveTo(s * 0.45, 0); ctx.lineTo(s * 0.05, -s * 0.06); ctx.lineTo(s * 0.02, -s * 0.7); ctx.lineTo(-s * 0.08, -s * 0.7); ctx.lineTo(-s * 0.1, -s * 0.06);
        ctx.lineTo(-s * 0.42, -s * 0.05); ctx.lineTo(-s * 0.55, -s * 0.25); ctx.lineTo(-s * 0.5, 0); ctx.lineTo(-s * 0.55, s * 0.25); ctx.lineTo(-s * 0.42, s * 0.05);
        ctx.lineTo(-s * 0.1, s * 0.06); ctx.lineTo(-s * 0.08, s * 0.7); ctx.lineTo(s * 0.02, s * 0.7); ctx.lineTo(s * 0.05, s * 0.06); ctx.closePath();
      } else { // prop plane: straight wings, round nose
        ctx.moveTo(s * 0.5, 0); ctx.quadraticCurveTo(s * 0.48, -s * 0.09, s * 0.35, -s * 0.09); ctx.lineTo(s * 0.2, -s * 0.09); ctx.lineTo(s * 0.18, -s * 0.55); ctx.lineTo(s * 0.02, -s * 0.55);
        ctx.lineTo(0, -s * 0.09); ctx.lineTo(-s * 0.38, -s * 0.06); ctx.lineTo(-s * 0.4, -s * 0.22); ctx.lineTo(-s * 0.5, -s * 0.22); ctx.lineTo(-s * 0.5, 0);
        ctx.lineTo(-s * 0.5, s * 0.22); ctx.lineTo(-s * 0.4, s * 0.22); ctx.lineTo(-s * 0.38, s * 0.06); ctx.lineTo(0, s * 0.09); ctx.lineTo(s * 0.02, s * 0.55);
        ctx.lineTo(s * 0.18, s * 0.55); ctx.lineTo(s * 0.2, s * 0.09); ctx.lineTo(s * 0.35, s * 0.09); ctx.quadraticCurveTo(s * 0.48, s * 0.09, s * 0.5, 0); ctx.closePath();
      }
      ctx.fill(); if (!shadow) ctx.stroke();
      if (!shadow && kind !== 'liner') { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(-s * 0.05, 0, Math.max(0.9, s * 0.09), 0, 7); ctx.fill(); } // roundel in the owner's colour
      if (!shadow && kind === 'liner') { ctx.fillStyle = color; ctx.fillRect(-s * 0.58, -s * 0.03, s * 0.12, s * 0.06); }
      ctx.restore();
    }
  },
};

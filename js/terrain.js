// Land raster for the terrain bake: the era's country polygons scanline-filled into a coarse grid in projected
// map space (region[cell] = region index, -1 = sea). Only the renderer uses it; the game rules work on regions.
const LandGrid = {
  build(M, cols) {
    const proj = M.regions.map((r) => r.polys.map((poly) => poly.map((ring) => ring.map(([x, y]) => U.proj(x, y)))));
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const polys of proj) for (const poly of polys) for (const [x, y] of poly[0]) {
      if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y;
    }
    const pad = 0.02, cs = (bb[2] - bb[0] + 2 * pad) / cols;
    const x0 = bb[0] - pad, y0 = bb[1] - pad, rows = Math.ceil((bb[3] - bb[1] + 2 * pad) / cs);
    const g = { cols, rows, cs, x0, y0, N: cols * rows, proj, region: new Int16Array(cols * rows).fill(-1) };
    proj.forEach((polys, ri) => { for (const poly of polys) this.fillPoly(g, poly, ri); });
    return g;
  },
  // Even-odd scanline fill of one polygon (outer ring + holes), sampling tile centres.
  fillPoly(g, poly, ri) {
    const { cols, rows, cs, x0, y0, region } = g;
    const e = [];
    let minY = Infinity, maxY = -Infinity, sx = 0, sy = 0;
    for (const ring of poly) for (let k = 0; k < ring.length; k++) {
      const a = ring[k], b = ring[(k + 1) % ring.length];
      if (a[1] === b[1]) continue;
      e.push(a[0], a[1], b[0], b[1]);
      if (a[1] < minY) minY = a[1]; if (a[1] > maxY) maxY = a[1];
    }
    for (const [x, y] of poly[0]) { sx += x; sy += y; }
    const j0 = Math.max(0, Math.ceil((minY - y0) / cs - 0.5)), j1 = Math.min(rows - 1, Math.floor((maxY - y0) / cs - 0.5));
    const xs = [];
    let filled = 0;
    for (let j = j0; j <= j1; j++) {
      const y = y0 + (j + 0.5) * cs;
      xs.length = 0;
      for (let k = 0; k < e.length; k += 4) {
        const ya = e[k + 1], yb = e[k + 3];
        if ((ya > y) !== (yb > y)) xs.push(e[k] + (y - ya) * (e[k + 2] - e[k]) / (yb - ya));
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - x0) / cs - 0.5)), i1 = Math.min(cols - 1, Math.floor((xs[k + 1] - x0) / cs - 0.5));
        for (let i = i0; i <= i1; i++) { region[j * cols + i] = ri; filled++; }
      }
    }
    // Islands smaller than one tile still get one tile so they stay playable.
    if (!filled && poly[0].length > 2) {
      const c = this.cellAt(g, sx / poly[0].length, sy / poly[0].length);
      if (c >= 0) region[c] = ri;
    }
  },

  cellAt(g, wx, wy) {
    const i = Math.floor((wx - g.x0) / g.cs), j = Math.floor((wy - g.y0) / g.cs);
    if (i < 0 || j < 0 || i >= g.cols || j >= g.rows) return -1;
    return j * g.cols + i;
  },
};

// Terrain baking: turns the tile grid into two small textures the map shader draws from.
//   terr  RGBA per tile: albedo (biome colour) + elevation in alpha
//   dist  RGBA per tile: R = distance from land (ocean depth proxy), G = distance from water (inland), B = coast-smoothed land
// There is no elevation data in the game, so relief is procedural but anchored to the real mountain ranges,
// deserts and rainforests (rough shapes in lon/lat), with noise for everything in between.
function thash(x, y) { let h = (x * 374761393 + y * 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
const Terrain = {
  // [lon/lat polyline, width in degrees, height 0..1]
  RANGES: [
    [[[73, 35], [78, 32], [84, 28.5], [88, 27.8], [92, 28], [95, 29]], 2.6, 1],               // Himalaya
    [[[66, 35], [71, 36], [76, 35.5]], 2, 0.85],                                               // Hindu Kush, Karakoram
    [[[70, 41], [78, 42], [86, 43], [94, 43]], 2.2, 0.7],                                      // Tian Shan
    [[[86, 50], [90, 49], [96, 47]], 2, 0.55],                                                 // Altai
    [[[98, 28], [100, 24], [103, 21]], 2.5, 0.5],                                              // Yunnan
    [[[-75, 10], [-77, 3], [-79, -3], [-76, -12], [-70, -18], [-68, -24], [-70, -32], [-71, -40], [-73, -48], [-73, -53]], 2.4, 0.95], // Andes
    [[[-150, 62], [-135, 58], [-124, 52], [-115, 47], [-110, 43], [-107, 38], [-106, 33]], 4, 0.65], // Rockies
    [[[-155, 62], [-145, 62], [-140, 60]], 2, 0.6],                                            // Alaska Range
    [[[-122, 48], [-121, 42], [-119, 37]], 1.5, 0.5],                                          // Cascades, Sierra Nevada
    [[[-108, 28], [-104, 22], [-98, 18], [-95, 16]], 2, 0.5],                                  // Sierra Madre
    [[[-84, 34], [-80, 37], [-77, 40], [-73, 43], [-69, 46]], 2.5, 0.33],                      // Appalachians
    [[[6, 44], [7, 46], [10, 46.5], [13, 47], [16, 47.5]], 1.5, 0.8],                          // Alps
    [[[-2, 43], [1, 42.7], [3, 42.5]], 1, 0.55],                                               // Pyrenees
    [[[18, 49], [22, 49], [25, 47.5], [26, 46], [23, 45]], 1.5, 0.45],                         // Carpathians
    [[[38, 44], [43, 43], [48, 41]], 1.5, 0.75],                                               // Caucasus
    [[[44, 37], [48, 34], [52, 30], [57, 27]], 2.5, 0.55],                                     // Zagros
    [[[59, 67], [60, 60], [59, 55], [58, 51]], 2, 0.35],                                       // Urals
    [[[6, 59], [9, 62], [14, 66], [18, 68.5], [22, 70]], 3, 0.45],                             // Scandinavian mountains
    [[[-9, 30], [-5, 32], [0, 34], [5, 35.5], [9, 36]], 2, 0.55],                              // Atlas
    [[[37, 0], [35, -5], [34, -9], [32, -14]], 3, 0.45],                                       // East African Rift
    [[[25, -33], [29, -30], [31, -27]], 2, 0.45],                                              // Drakensberg
    [[[146, -38], [150, -33], [152, -28], [147, -20], [145, -16]], 2.5, 0.35],                 // Great Dividing Range
    [[[140, 62], [150, 63], [160, 65], [170, 66]], 3, 0.35],                                   // East Siberian ranges
    [[[134, -4], [140, -5], [146, -6]], 2, 0.6],                                               // New Guinea
    [[[131, 33], [136, 35.5], [139, 37], [141, 40]], 1.5, 0.45],                               // Japan
  ],
  // plateaus and highlands: [lon, lat, rx, ry, height]
  PLATEAUS: [[87, 33, 12, 4, 0.75], [35, 39, 8, 2.5, 0.45], [56, 33, 7, 4, 0.4], [39, 10, 4, 5, 0.6], [-46, -16, 6, 6, 0.3], [103, 46, 12, 4, 0.35], [-110, 40, 6, 5, 0.35]],
  // deserts: [lon, lat, rx, ry, strength]
  DESERTS: [[10, 23, 24, 8, 1], [47, 23, 10, 7, 1], [71, 27, 4, 3, 0.8], [57, 31, 6, 4, 0.7], [83, 39, 7, 2.5, 0.9], [105, 42, 12, 4, 0.8],
    [65, 46, 15, 5, 0.5], [131, -25, 15, 7, 0.9], [20, -24, 6, 6, 0.7], [-70, -23, 2, 6, 0.9], [-68, -45, 4, 6, 0.5], [-113, 36, 7, 6, 0.7],
    [46, 6, 5, 5, 0.6], [-106, 29, 5, 4, 0.5]],
  // rainforests: [lon, lat, rx, ry]
  JUNGLES: [[-62, -5, 15, 9], [20, 0, 10, 6], [105, 5, 15, 10], [-80, 5, 6, 6]],

  noise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = thash(xi, yi), b = thash(xi + 1, yi), c = thash(xi, yi + 1), d = thash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  },
  fbm(x, y, oct) { let s = 0, a = 0.5, f = 1; for (let k = 0; k < oct; k++) { s += a * this.noise(x * f, y * f); a *= 0.5; f *= 2.03; } return s; },
  ridge(x, y) { let s = 0, a = 0.55, f = 1; for (let k = 0; k < 4; k++) { const n = 1 - Math.abs(this.noise(x * f, y * f) * 2 - 1); s += a * n * n; a *= 0.5; f *= 2.1; } return s; },

  // Chamfer distance transform (3-4) from cells where src is true; result in tiles.
  distance(g, src) {
    const { cols, rows, N } = g, D = new Float32Array(N), BIG = 1e9;
    for (let c = 0; c < N; c++) D[c] = src(c) ? 0 : BIG;
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      const c = j * cols + i; let d = D[c]; if (d === 0) continue;
      if (i > 0) d = Math.min(d, D[c - 1] + 3);
      if (j > 0) { d = Math.min(d, D[c - cols] + 3); if (i > 0) d = Math.min(d, D[c - cols - 1] + 4); if (i < cols - 1) d = Math.min(d, D[c - cols + 1] + 4); }
      D[c] = d;
    }
    for (let j = rows - 1; j >= 0; j--) for (let i = cols - 1; i >= 0; i--) {
      const c = j * cols + i; let d = D[c]; if (d === 0) continue;
      if (i < cols - 1) d = Math.min(d, D[c + 1] + 3);
      if (j < rows - 1) { d = Math.min(d, D[c + cols] + 3); if (i < cols - 1) d = Math.min(d, D[c + cols + 1] + 4); if (i > 0) d = Math.min(d, D[c + cols - 1] + 4); }
      D[c] = d;
    }
    for (let c = 0; c < N; c++) D[c] /= 3;
    return D;
  },

  bake(g) {
    const t0 = performance.now(), { cols, rows, N } = g, land = (c) => g.region[c] >= 0;
    // latitude per row (Natural Earth y depends on latitude only), longitude per cell
    const latOf = new Float32Array(rows);
    for (let j = 0; j < rows; j++) {
      const wy = g.y0 + (j + 0.5) * g.cs; let lo = -90, hi = 90;
      for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2; if (U.proj(0, m)[1] > wy) lo = m; else hi = m; }
      latOf[j] = (lo + hi) / 2;
    }
    const lonAt = (i, lat) => { const wx = g.x0 + (i + 0.5) * g.cs, A = U.proj(1, lat)[0]; return A ? wx / A : 0; };
    const dl = this.distance(g, (c) => land(c)), dw = this.distance(g, (c) => !land(c));
    // pre-project feature shapes into lon/lat segment lists
    const segs = [];
    for (const [pts, w, h] of this.RANGES) for (let k = 1; k < pts.length; k++) segs.push([pts[k - 1][0], pts[k - 1][1], pts[k][0], pts[k][1], w, h, Math.min(pts[k - 1][1], pts[k][1]) - w * 2.5, Math.max(pts[k - 1][1], pts[k][1]) + w * 2.5]);
    const segDist = (x, y, s) => { const vx = s[2] - s[0], vy = s[3] - s[1], wx = x - s[0], wy = y - s[1]; const t = U.clamp((wx * vx + wy * vy) / (vx * vx + vy * vy), 0, 1); return Math.hypot(wx - vx * t, wy - vy * t); };
    const ell = (x, y, e) => { let dx = x - e[0]; if (dx > 180) dx -= 360; if (dx < -180) dx += 360; return Math.hypot(dx / e[2], (y - e[1]) / e[3]); };
    const terr = new Uint8Array(N * 4), dist = new Uint8Array(N * 4);
    const C = {
      jungle: [62, 104, 58], tropic: [92, 124, 66], temperate: [112, 138, 82], taiga: [86, 110, 80], grass: [158, 162, 104],
      steppe: [190, 176, 124], desert: [222, 200, 152], tundra: [170, 166, 140], rock: [146, 134, 116], snow: [243, 243, 238],
    };
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const sm = (a, b, x) => { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    for (let j = 0; j < rows; j++) {
      const lat = latOf[j], a = Math.abs(lat);
      for (let i = 0; i < cols; i++) {
        const c = j * cols + i, k = c * 4;
        dist[k] = Math.min(255, dl[c] * 6); dist[k + 1] = Math.min(255, dw[c] * 4);
        if (!land(c)) { dist[k + 2] = 0; terr[k] = 120; terr[k + 1] = 140; terr[k + 2] = 110; terr[k + 3] = 0; continue; }
        dist[k + 2] = 255;
        const lon = lonAt(i, lat), nx = lon / 9, ny = lat / 9;
        // elevation: rises inland, ranges and plateaus on top, noise in between
        let e = 0.06 + 0.12 * sm(0, 30, dw[c]) + 0.14 * (this.fbm(nx * 1.7, ny * 1.7, 4) - 0.35);
        let rg = -1; // ridged noise, computed only near a range
        for (const s of segs) { if (lat < s[6] || lat > s[7]) continue; const d = segDist(lon, lat, s); if (d < s[4] * 2.5) { if (rg < 0) rg = this.ridge(nx * 4, ny * 4); e += s[5] * Math.exp(-(d * d) / (s[4] * s[4])) * (0.55 + 0.6 * rg); } }
        const pl = lon + (this.noise(nx * 2, ny * 2) - 0.5) * 6;
        for (const p of this.PLATEAUS) { const d = ell(pl, lat, p); if (d < 1.6) e += p[4] * (1 - sm(0.6, 1.4, d)) * (0.8 + 0.3 * this.noise(nx * 3, ny * 3)); }
        e = U.clamp(e, 0, 1);
        // aridity and wetness
        const wl = lon + (this.noise(nx * 1.3 + 7, ny * 1.3) - 0.5) * 14, wt = lat + (this.noise(nx * 1.3, ny * 1.3 + 5) - 0.5) * 9; // warped so blobs get ragged edges
        let arid = 0; for (const d of this.DESERTS) { const q = ell(wl, wt, d); if (q < 1.6) arid = Math.max(arid, d[4] * (1 - sm(0.5, 1.4, q))); }
        arid = U.clamp(arid + (this.fbm(nx * 2.3 + 40, ny * 2.3, 4) - 0.5) * 0.5, 0, 1);
        let wet = 0; for (const d of this.JUNGLES) { const q = ell(wl, wt, d); if (q < 1.5) wet = Math.max(wet, 1 - sm(0.5, 1.3, q)); }
        let col = mix(C.tropic, C.temperate, sm(14, 38, a));
        col = mix(col, C.jungle, wet * 0.9);
        col = mix(col, C.taiga, sm(48, 60, a));
        col = mix(col, C.grass, sm(0.18, 0.42, arid));
        col = mix(col, C.steppe, sm(0.38, 0.6, arid));
        col = mix(col, C.desert, sm(0.58, 0.85, arid));
        col = mix(col, C.tundra, sm(60, 68, a));
        col = mix(col, C.rock, sm(0.45, 0.78, e) * 0.8);
        const lw = lon + (this.noise(nx * 3 + 11, ny * 3) - 0.5) * 8; // Greenland's ice cap, with ragged edges instead of a straight cut
        const ice = Math.max(sm(58, 64, lat) * sm(-77, -69, lw) * (1 - sm(-16, -9, lw)) * sm(1, 6, dw[c]), lat < -62 ? 1 : 0, sm(70, 79, a));
        const peak = e + a / 400 > 0.84 ? sm(0.84, 1, e + a / 400) * sm(0.5, 0.8, this.ridge(nx * 7 + 3, ny * 7)) : 0; // snow on peaks only, not whole plateaus
        col = mix(col, C.snow, Math.max(ice, peak));
        const n = (this.fbm(nx * 6 + 9, ny * 6 + 3, 2) - 0.5) * 22;
        terr[k] = U.clamp(col[0] + n, 0, 255); terr[k + 1] = U.clamp(col[1] + n, 0, 255); terr[k + 2] = U.clamp(col[2] + n * 0.8, 0, 255);
        terr[k + 3] = Math.round(e * 255);
      }
    }
    // land colours bleed one tile into the sea so bilinear sampling at the coast never picks up the sea placeholder
    for (let pass = 0; pass < 2; pass++) for (let c = 0; c < N; c++) {
      if (land(c) || terr[c * 4 + 3] > 0 || dist[c * 4 + 2] === 1) continue;
      let r = 0, gg = 0, b = 0, n = 0; const i = c % cols;
      for (const m of [c - 1, c + 1, c - cols, c + cols]) {
        if (m < 0 || m >= N || (m === c - 1 && i === 0) || (m === c + 1 && i === cols - 1)) continue;
        if (land(m) || dist[m * 4 + 2] === 1) { r += terr[m * 4]; gg += terr[m * 4 + 1]; b += terr[m * 4 + 2]; n++; }
      }
      if (n) { terr[c * 4] = r / n; terr[c * 4 + 1] = gg / n; terr[c * 4 + 2] = b / n; dist[c * 4 + 2] = 1; }
    }
    for (let c = 0; c < N; c++) if (dist[c * 4 + 2] === 1) dist[c * 4 + 2] = 0;
    this.ms = Math.round(performance.now() - t0);
    return { terr, dist };
  },
};

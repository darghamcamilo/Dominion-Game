// Terrain texture for the map, baked once per era: relief on rough shapes of the real mountain ranges, biomes from latitude,
// deserts and rainforests, soft hillshade and grain on land; a depth gradient, light shallows and a soft land shadow at sea.
// Everything is computed in projected map space (U.proj), so no inverse projection is needed: latitude depends only on y.
const Terrain = {
  // Mountain ranges: [lon, lat] points, peak height 0..1, half width in degrees.
  RANGES: [
    [[[64, 36], [71, 36.5], [75, 35.5]], 0.85, 2.2],            // Hindu Kush, Karakoram
    [[[73, 34.5], [79, 31.5], [84, 28.8], [89, 27.8], [95, 28.5], [97, 27]], 1, 2.4], // Himalaya
    [[[76, 36], [84, 35.8], [92, 35], [99, 33]], 0.7, 2],       // Kunlun
    [[[70, 41.5], [77, 42], [85, 43], [90, 43.5]], 0.75, 1.8],   // Tian Shan
    [[[84, 50], [90, 49], [97, 47.5]], 0.55, 1.8],               // Altai
    [[[99, 32], [101, 27], [99, 22]], 0.55, 1.8],                // Hengduan
    [[[44.5, 38], [48, 35], [52, 31], [56, 28], [58, 26.5]], 0.6, 2], // Zagros
    [[[51, 36.3], [55, 37], [60, 36.5]], 0.55, 1.2],             // Alborz, Kopet Dag
    [[[39.5, 43.5], [44, 42.5], [48, 41.5]], 0.65, 1.1],         // Caucasus
    [[[29, 37.5], [34, 37], [38, 38], [42, 39]], 0.45, 1.4],     // Taurus
    [[[5.8, 44.2], [7, 45.8], [10, 46.6], [13.5, 47], [16, 47.4]], 0.75, 1.1], // Alps
    [[[-1.8, 43], [1, 42.7], [3, 42.4]], 0.55, 0.7],             // Pyrenees
    [[[-6, 40.5], [-3, 40.8]], 0.3, 0.8],                       // Iberian system
    [[[18, 49.4], [22, 49], [25, 47.8], [26, 45.5], [23, 45.2]], 0.45, 1.1], // Carpathians
    [[[14.5, 45.5], [18, 43.5], [20.5, 41.5], [22, 39.5]], 0.45, 1.1], // Dinaric, Pindus
    [[[8.5, 44.3], [11.5, 43.8], [13.5, 42.2], [16, 40], [16.3, 38.5]], 0.35, 0.8], // Apennines
    [[[6, 59], [9, 62], [13, 64.5], [16, 67], [19.5, 69]], 0.5, 1.6], // Scandinavian mountains
    [[[59, 51], [59.5, 56], [60, 61], [63, 66], [66, 68.5]], 0.35, 1.1], // Urals
    [[[-9, 30.5], [-5, 32], [-1, 33.5], [4, 35.5], [9, 36]], 0.55, 1.3], // Atlas
    [[[36, 15], [38.5, 11], [40, 8], [39, 5]], 0.55, 2.4],        // Ethiopian highlands
    [[[29.5, -1], [30, -5], [33, -9], [35, -14]], 0.4, 1.2],      // Albertine rift
    [[[36.5, -1], [37.5, -4]], 0.5, 1],                          // Kilimanjaro, Kenya highlands
    [[[27, -32], [29.5, -29.5], [31, -26]], 0.45, 1.2],           // Drakensberg
    [[[36, 30], [37, 25], [40, 20], [43, 15], [44.5, 13.5]], 0.4, 1.3], // Hejaz, Asir, Yemen
    [[[-152, 63.2], [-146, 62.5], [-140, 61], [-135, 59]], 0.75, 1.8], // Alaska Range, St Elias
    [[[-133, 58], [-127, 54], [-122, 50]], 0.55, 1.7],            // Coast Mountains
    [[[-128, 60], [-122, 56], [-117, 52], [-114, 48], [-111, 44.5], [-107, 40], [-106, 36]], 0.8, 2.4], // Rockies
    [[[-121.5, 48.5], [-121.8, 45], [-122, 41.5], [-120, 38.5], [-118.3, 36]], 0.5, 1.1], // Cascades, Sierra Nevada
    [[[-108, 30], [-104.5, 25], [-102, 21], [-98, 18.5]], 0.5, 1.5], // Sierra Madre
    [[[-91, 15.5], [-86, 13.5], [-84, 10.5], [-82.5, 9]], 0.4, 1.1], // Central America
    [[[-84.5, 34.5], [-81, 37], [-78, 39.5], [-75, 41.5], [-72, 43.8], [-69, 45.8]], 0.32, 1.6], // Appalachians
    [[[-72.5, 10.5], [-75.5, 6], [-77.5, 2], [-78.8, -2], [-77, -9], [-73.5, -14], [-69.5, -18.5], [-68.5, -24], [-69.6, -30], [-70.1, -35], [-71.5, -41], [-72.8, -47], [-73.3, -51]], 1, 2.1], // Andes
    [[[-47, -14], [-44, -19], [-42.5, -22]], 0.3, 2.2],          // Brazilian highlands
    [[[145.2, -16], [147, -22], [149.5, -28], [150.3, -32.5], [148, -36.8]], 0.32, 1.4], // Great Dividing Range
    [[[167.5, -45.8], [170, -43.6], [172.5, -42]], 0.6, 0.9],    // Southern Alps
    [[[130.8, 31.8], [134, 34.2], [137.5, 36], [140.5, 38.8], [141.2, 41.5], [143, 43.4]], 0.5, 1], // Japan
    [[[156, 51.5], [158.5, 54.5], [160.5, 57]], 0.5, 1],          // Kamchatka
    [[[135, 62], [143, 64.5], [150, 66.5], [160, 67]], 0.4, 2.2], // Verkhoyansk, Chersky
    [[[105, 52], [112, 55], [118, 56.5]], 0.35, 1.6],             // Baikal mountains
    [[[-120, 64], [-128, 65.5], [-134, 67]], 0.35, 1.8],          // Mackenzie
    [[[-65, -29], [-65, -24]], 0.45, 1.5],                        // Puna edge
    [[[96, -4], [101, -1], [104, -5]], 0.35, 1],                  // Sumatra
    [[[137, -3.5], [141, -4.5], [146, -6]], 0.55, 1.3],           // New Guinea
    [[[120.5, 18], [121.5, 15]], 0.3, 0.8],                       // Luzon
    [[[-5, 57], [-4, 58.5]], 0.25, 0.9],                          // Scottish Highlands
  ],
  // Plateaus and domes: lon, lat, rx, ry (degrees), height. Greenland's dome is ice.
  DOMES: [
    [88, 33.5, 10, 4.5, 0.62], [-68, -18, 3.5, 5, 0.7], [35, 39, 5, 2.5, 0.35], [55, 32.5, 7, 4, 0.32],
    [101, 46.5, 9, 4, 0.33], [-41, 74, 9, 7, 0.55], [-112, 39, 5, 4, 0.38], [-103, 23, 4, 4, 0.32],
    [17, -27, 9, 6, 0.22], [33, -10, 7, 8, 0.25], [45, -19, 2.2, 5, 0.25], [9, 20.5, 5, 4, 0.22],
  ],
  // Aridity blobs (deserts and steppes): lon, lat, rx, ry, strength.
  DRY: [
    [2, 22, 20, 8, 1], [20, 24, 10, 7, 1], [-8, 23, 7, 6, 0.9], [30, 20, 6, 5, 0.85], [47, 23, 9, 7, 1], [56, 20, 5, 3, 0.9],
    [70.5, 27, 4, 3, 0.75], [58, 32, 8, 4, 0.7], [63, 42, 10, 4, 0.6], [83, 39.5, 6, 2.5, 0.85], [104, 42, 10, 4, 0.75],
    [93, 37, 5, 3, 0.6], [21, -23, 6, 5, 0.75], [15, -21, 2.5, 6, 0.7], [129, -25, 15, 7, 0.85], [-70, -22, 2, 7, 0.9],
    [-114.5, 34.5, 5, 4, 0.75], [-116, 41, 5, 3, 0.5], [-106, 31, 4, 4, 0.55], [-68, -44, 4, 6, 0.55], [42, 8, 6, 4, 0.45],
    [-102, 40, 5, 6, 0.35], [47, 47, 7, 4, 0.45], [-38, -8, 4, 3, 0.35],
  ],
  // Rainforests: lon, lat, rx, ry, strength.
  WET: [
    [-63, -4, 13, 8, 1], [-54, -2, 6, 6, 0.9], [-74, 2, 4, 6, 0.8], [21, 0, 9, 5, 1], [10, 4, 5, 3, 0.8], [-6, 6, 6, 2, 0.6],
    [102, 2, 8, 5, 1], [114, 1, 5, 5, 1], [122, 7, 5, 6, 0.7], [140, -5, 7, 3, 0.9], [-85, 12, 4, 4, 0.7], [-48, -22, 4, 5, 0.45],
    [100, 15, 6, 5, 0.6], [78, 12, 4, 6, 0.45], [146, -17, 2, 3, 0.5], [49, -18, 2, 5, 0.5],
  ],
  // Natural palette (linear-ish sRGB), graded per era theme below.
  PAL: {
    temperate: [124, 146, 90], boreal: [86, 108, 78], tundra: [156, 152, 132], ice: [238, 241, 243], desert: [222, 196, 150],
    steppe: [186, 176, 122], savanna: [170, 164, 100], rain: [62, 104, 58], rock: [146, 136, 122], snow: [246, 247, 248],
    deep: [36, 74, 112], mid: [58, 108, 146], shallow: [120, 176, 190], surf: [196, 226, 226],
  },
  // Era grades: mix toward a paper tone and set the sea.
  GRADE: {
    parchment: { tint: [226, 208, 168], k: 0.5, sat: 0.55, sea: { deep: [94, 128, 128], mid: [128, 160, 150], shallow: [178, 200, 182], surf: [214, 222, 200] } },
    sepia: { tint: [218, 206, 182], k: 0.32, sat: 0.7, sea: { deep: [62, 96, 116], mid: [92, 128, 142], shallow: [150, 184, 186], surf: [204, 220, 214] } },
    cold: { tint: [214, 218, 220], k: 0.16, sat: 0.85, sea: { deep: [32, 66, 102], mid: [52, 96, 136], shallow: [112, 160, 182], surf: [190, 216, 224] } },
    modern: { tint: [220, 220, 210], k: 0.06, sat: 1, sea: null },
  },
  cache: {},

  // Integer hash noise (no column or row correlation), smooth value noise and fractal sums.
  hash(i, j, s) {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(s | 0, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16;
    return (h >>> 0) / 4294967295;
  },
  noise(x, y, s) {
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
    const a = this.hash(i, j, s), b = this.hash(i + 1, j, s), c = this.hash(i, j + 1, s), d = this.hash(i + 1, j + 1, s);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  },
  fbm(x, y, oct, s) {
    let sum = 0, amp = 0.5, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) { sum += amp * this.noise(x * f, y * f, s + o * 17); norm += amp; amp *= 0.5; f *= 2.03; }
    return sum / norm;
  },

  // Latitude for each projected y (Natural Earth y depends on latitude only).
  latOfY() {
    if (this._lat) return this._lat;
    const ys = [], lats = [];
    for (let lat = -90; lat <= 90.001; lat += 0.25) { ys.push(U.proj(0, lat)[1]); lats.push(lat); }
    return (this._lat = (y) => {
      let lo = 0, hi = ys.length - 1; // ys decreasing with lat
      if (y >= ys[0]) return -90; if (y <= ys[hi]) return 90;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ys[m] > y) lo = m; else hi = m; }
      const t = (y - ys[lo]) / (ys[hi] - ys[lo]); return lats[lo] + t * (lats[hi] - lats[lo]);
    });
  },

  // Bake for the current era map. Returns { img (canvas), x0, y0, w, h } in world units.
  bake(land, themeId) {
    const key = G.eraId + ':' + themeId;
    if (this.cache[key]) return this.cache[key];
    const t0 = performance.now();
    const X0 = -2.76, Y0 = -1.45, WW = 5.52, HH = 2.9;
    const TW = CONFIG.map.terrainWidth, TH = Math.round(TW * HH / WW), px = WW / TW, N = TW * TH;
    const cv = document.createElement('canvas'); cv.width = TW; cv.height = TH;
    const cx = cv.getContext('2d');
    // land mask from the same vector coastline the map strokes
    cx.setTransform(TW / WW, 0, 0, TH / HH, -X0 * TW / WW, -Y0 * TH / HH);
    cx.fillStyle = '#fff'; cx.fill(land);
    const md = cx.getImageData(0, 0, TW, TH).data;
    const mask = new Uint8Array(N);
    for (let k = 0; k < N; k++) mask[k] = md[k * 4 + 3] > 127 ? 1 : 0;
    // elevation: low noise everywhere on land, ranges and domes on top
    const elev = new Float32Array(N), dry = new Float32Array(N), wet = new Float32Array(N);
    const deg = 0.01525 / px; // projected units per degree of longitude near the equator, in texture pixels
    const toPx = (lon, lat) => { const [x, y] = U.proj(lon, lat); return [(x - X0) / px, (y - Y0) / px]; };
    const segs = (pts) => { const out = []; for (let k = 0; k + 1 < pts.length; k++) out.push([...toPx(...pts[k]), ...toPx(...pts[k + 1])]); return out; };
    for (const [pts, h, wd] of this.RANGES) {
      const S = segs(pts), w = wd * deg, R = w * 2.6;
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
      for (const [ax, ay, bx, by] of S) { bx0 = Math.min(bx0, ax, bx); by0 = Math.min(by0, ay, by); bx1 = Math.max(bx1, ax, bx); by1 = Math.max(by1, ay, by); }
      const i0 = Math.max(0, (bx0 - R) | 0), i1 = Math.min(TW - 1, (bx1 + R) | 0), j0 = Math.max(0, (by0 - R) | 0), j1 = Math.min(TH - 1, (by1 + R) | 0);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * TW + i; if (!mask[k]) continue;
        // wobble the distance so ranges are not tubes
        const wx = i + (this.noise(i / 40, j / 40, 3) - 0.5) * w * 1.4, wy = j + (this.noise(i / 40, j / 40, 4) - 0.5) * w * 1.4;
        let d2 = Infinity;
        for (const [ax, ay, bx, by] of S) {
          const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
          const t = U.clamp(((wx - ax) * dx + (wy - ay) * dy) / L, 0, 1), ex = ax + dx * t - wx, ey = ay + dy * t - wy;
          const dd = ex * ex + ey * ey; if (dd < d2) d2 = dd;
        }
        const e = h * Math.exp(-d2 / (w * w));
        if (e > elev[k]) elev[k] = e;
      }
    }
    const blob = (list, arr, mode) => {
      for (const [lon, lat, rx, ry, s] of list) {
        const [cxp, cyp] = toPx(lon, lat), ax = rx * deg, ay = ry * deg * 1.05, R = 1.9;
        const i0 = Math.max(0, (cxp - ax * R) | 0), i1 = Math.min(TW - 1, (cxp + ax * R) | 0), j0 = Math.max(0, (cyp - ay * R) | 0), j1 = Math.min(TH - 1, (cyp + ay * R) | 0);
        for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
          const k = j * TW + i; if (!mask[k]) continue;
          // domain warp breaks up the ovals
          const wx = (this.fbm(i / 70, j / 70, 3, 11) - 0.5) * ax * 0.9, wy = (this.fbm(i / 70, j / 70, 3, 23) - 0.5) * ay * 0.9;
          const dx = (i + wx - cxp) / ax, dy = (j + wy - cyp) / ay, r2 = dx * dx + dy * dy;
          const v = s * Math.exp(-r2 * 1.6);
          if (mode) { if (v > arr[k]) arr[k] = v; } else arr[k] += v;
        }
      }
    };
    blob(this.DOMES, elev, 1); blob(this.DRY, dry, 1); blob(this.WET, wet, 1);
    // distance to the coast (chamfer), in texture pixels: used for sea depth and coastal lowlands
    const dist = new Float32Array(N).fill(1e9);
    for (let k = 0; k < N; k++) if (mask[k]) dist[k] = 0;
    const A = 1, B = 1.414;
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) {
      const k = j * TW + i; let d = dist[k]; if (!d) continue;
      if (i > 0) d = Math.min(d, dist[k - 1] + A);
      if (j > 0) { d = Math.min(d, dist[k - TW] + A); if (i > 0) d = Math.min(d, dist[k - TW - 1] + B); if (i < TW - 1) d = Math.min(d, dist[k - TW + 1] + B); }
      dist[k] = d;
    }
    for (let j = TH - 1; j >= 0; j--) for (let i = TW - 1; i >= 0; i--) {
      const k = j * TW + i; let d = dist[k]; if (!d) continue;
      if (i < TW - 1) d = Math.min(d, dist[k + 1] + A);
      if (j < TH - 1) { d = Math.min(d, dist[k + TW] + A); if (i < TW - 1) d = Math.min(d, dist[k + TW + 1] + B); if (i > 0) d = Math.min(d, dist[k + TW - 1] + B); }
      dist[k] = d;
    }
    // soft land shadow on the sea: blurred mask, offset down and right
    const sh = new Float32Array(N), tmp = new Float32Array(N), ox = 2, oy = 3, rad = 5;
    for (let j = 0; j < TH; j++) for (let i = 0; i < TW; i++) { const si = i - ox, sj = j - oy; sh[j * TW + i] = si >= 0 && sj >= 0 ? mask[sj * TW + si] : 0; }
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < TH; j++) { let acc = 0; const row = j * TW; for (let i = -rad; i < TW; i++) { if (i + rad < TW) acc += sh[row + i + rad]; if (i - rad - 1 >= 0) acc -= sh[row + i - rad - 1]; if (i >= 0) tmp[row + i] = acc / (2 * rad + 1); } }
      for (let i = 0; i < TW; i++) { let acc = 0; for (let j = -rad; j < TH; j++) { if (j + rad < TH) acc += tmp[(j + rad) * TW + i]; if (j - rad - 1 >= 0) acc -= tmp[(j - rad - 1) * TW + i]; if (j >= 0) sh[j * TW + i] = acc / (2 * rad + 1); } }
    }
    // final colours
    const P = this.PAL, Gr = this.GRADE[themeId] || this.GRADE.modern, sea = Gr.sea || P, lat = this.latOfY();
    const img = cx.createImageData(TW, TH), o = img.data;
    const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const ss = (a, b, x) => { const t = U.clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
    const E = new Float32Array(N); // final elevation with detail
    for (let j = 0; j < TH; j++) {
      const la = Math.abs(lat(Y0 + (j + 0.5) * px));
      for (let i = 0; i < TW; i++) {
        const k = j * TW + i;
        if (!mask[k]) continue;
        const n1 = this.fbm(i / 55, j / 55, 5, 7), ridged = 1 - Math.abs(this.fbm(i / 16, j / 16, 4, 31) * 2 - 1);
        const base = 0.04 + 0.1 * n1 * n1;
        E[k] = base + elev[k] * (0.55 + 0.6 * ridged * ridged);
      }
    }
    // hillshade from the NW, slightly exaggerated so mountains read at world zoom
    const zf = 26;
    for (let j = 0; j < TH; j++) {
      const latv = lat(Y0 + (j + 0.5) * px), la = Math.abs(latv);
      for (let i = 0; i < TW; i++) {
        const k = j * TW + i, q = k * 4;
        if (!mask[k]) {
          // sea: depth from distance to coast plus broad basins; shallows lighter; shadow of the land
          const d = dist[k], nb = this.fbm(i / 160, j / 160, 3, 41);
          const depth = U.clamp(1 - Math.exp(-d / 13) + (nb - 0.5) * 0.35 * ss(8, 60, d), 0, 1);
          let c = depth < 0.45 ? mix(sea.shallow, sea.mid, depth / 0.45) : mix(sea.mid, sea.deep, (depth - 0.45) / 0.55);
          if (d < 2.5) c = mix(c, sea.surf, (1 - ss(0.5, 2.5, d)) * 0.5);
          const polar = ss(62, 80, la); if (polar) c = mix(c, [200, 214, 222], polar * 0.35);
          const s = sh[k] * 0.42; c = [c[0] * (1 - s), c[1] * (1 - s), c[2] * (1 - s * 0.8)];
          const gr = (this.hash(i, j, 5) - 0.5) * 3;
          o[q] = c[0] + gr; o[q + 1] = c[1] + gr; o[q + 2] = c[2] + gr; o[q + 3] = 255;
          continue;
        }
        const e = E[k];
        const eL = i > 0 && mask[k - 1] ? E[k - 1] : e, eR = i < TW - 1 && mask[k + 1] ? E[k + 1] : e;
        const eU = j > 0 && mask[k - TW] ? E[k - TW] : e, eD = j < TH - 1 && mask[k + TW] ? E[k + TW] : e;
        const nx = (eL - eR) * zf, ny = (eU - eD) * zf, nz = 1, nl = Math.hypot(nx, ny, nz);
        const lit = (nx * -0.55 + ny * -0.55 + nz * 0.63) / nl; // light from upper left
        const shade = U.clamp(0.62 + (lit - 0.63) * 1.25, 0.35, 1.25);
        // biome by latitude, then aridity, wetness and height
        let c = la > 64 ? mix(P.boreal, P.tundra, ss(64, 72, la)) : la > 50 ? mix(P.temperate, P.boreal, ss(50, 60, la)) : P.temperate;
        const dryv = U.clamp(dry[k] + (this.fbm(i / 30, j / 30, 3, 51) - 0.5) * 0.25, 0, 1);
        const hot = 1 - ss(30, 45, la);
        c = mix(c, mix(P.steppe, P.desert, hot), ss(0.15, 0.75, dryv));
        if (la < 24) c = mix(c, P.savanna, (1 - ss(0.05, 0.4, wet[k])) * (1 - ss(0.3, 0.7, dryv)) * 0.55 * (1 - ss(8, 24, la) * 0.3));
        c = mix(c, P.rain, ss(0.2, 0.8, wet[k]));
        const hgt = elev[k];
        c = mix(c, P.rock, ss(0.32, 0.75, hgt) * 0.75);
        const snowLine = 0.84 - ss(35, 65, la) * 0.35 - ss(60, 75, la) * 0.2;
        const snow = ss(snowLine, snowLine + 0.12, e - (this.noise(i / 6, j / 6, 61) - 0.5) * 0.12) * ss(0.45, 0.6, hgt);
        if (snow) c = mix(c, P.snow, snow * 0.92);
        if (la > 72 || (dry[k] < 0.01 && hgt > 0.5 && la > 58 && Math.abs(latv - 74) < 12 && i < TW * 0.4)) c = mix(c, P.ice, la > 72 ? ss(72, 78, la) : 0);
        // Greenland ice cap
        const gl = (latv > 60 && i > TW * 0.3 && i < TW * 0.42) ? ss(0.4, 0.55, hgt) * ss(62, 66, latv) : 0;
        if (gl) c = mix(c, P.ice, gl);
        // fine grain
        const gr = (this.noise(i / 1.7, j / 1.7, 71) - 0.5) * 14 + (this.hash(i, j, 9) - 0.5) * 5;
        o[q] = c[0] * shade + gr; o[q + 1] = c[1] * shade + gr; o[q + 2] = c[2] * shade + gr; o[q + 3] = 255;
      }
    }
    // era grade (land only for tint strength, sea has its own palette)
    if (Gr.k || Gr.sat !== 1) {
      for (let k = 0; k < N; k++) {
        const q = k * 4; if (!mask[k]) continue;
        let r = o[q], g = o[q + 1], b = o[q + 2];
        const l = 0.3 * r + 0.59 * g + 0.11 * b;
        r = l + (r - l) * Gr.sat; g = l + (g - l) * Gr.sat; b = l + (b - l) * Gr.sat;
        o[q] = r + (Gr.tint[0] * l / 200 - r) * Gr.k; o[q + 1] = g + (Gr.tint[1] * l / 200 - g) * Gr.k; o[q + 2] = b + (Gr.tint[2] * l / 200 - b) * Gr.k;
      }
    }
    cx.setTransform(1, 0, 0, 1, 0, 0); cx.putImageData(img, 0, 0);
    const out = { img: cv, x0: X0, y0: Y0, w: WW, h: HH, ms: Math.round(performance.now() - t0) };
    this.cache = { [key]: out };
    return out;
  },

  // Small tileable textures: land grain for close zoom, and moving water light.
  grain() {
    if (this._grain) return this._grain;
    const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), im = x.createImageData(S, S), d = im.data;
    const tile = (i, j, f, s) => { // tileable value noise: wrap the lattice
      const n = S / f, X = i / f, Y = j / f, ii = Math.floor(X), jj = Math.floor(Y), fx = X - ii, fy = Y - jj;
      const h = (a, b) => this.hash(((a % n) + n) % n, ((b % n) + n) % n, s);
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const a = h(ii, jj), b = h(ii + 1, jj), cc = h(ii, jj + 1), dd = h(ii + 1, jj + 1);
      return a + (b - a) * u + (cc - a) * v + (a - b - cc + dd) * u * v;
    };
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const v = 0.5 * tile(i, j, 16, 1) + 0.3 * tile(i, j, 8, 2) + 0.2 * tile(i, j, 4, 3);
      const q = (j * S + i) * 4, g = U.clamp(128 + (v - 0.5) * 120, 0, 255);
      d[q] = d[q + 1] = d[q + 2] = g; d[q + 3] = 255;
    }
    x.putImageData(im, 0, 0);
    return (this._grain = c);
  },
  water() {
    if (this._water) return this._water;
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
    const x = c.getContext('2d'), im = x.createImageData(S, S), d = im.data;
    const tile = (i, j, f, s) => {
      const n = S / f, X = i / f, Y = j / f, ii = Math.floor(X), jj = Math.floor(Y), fx = X - ii, fy = Y - jj;
      const h = (a, b) => this.hash(((a % n) + n) % n, ((b % n) + n) % n, s);
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const a = h(ii, jj), b = h(ii + 1, jj), cc = h(ii, jj + 1), dd = h(ii + 1, jj + 1);
      return a + (b - a) * u + (cc - a) * v + (a - b - cc + dd) * u * v;
    };
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      // soft, broad glints: gentle light on a slow swell, not a pattern you can read
      const v = 0.55 * tile(i, j, 64, 81) + 0.3 * tile(i, j, 32, 82) + 0.15 * tile(i, j, 16, 83);
      const a = Math.pow(U.clamp((v - 0.52) / 0.3, 0, 1), 1.6) * 0.55;
      const q = (j * S + i) * 4; d[q] = 228; d[q + 1] = 244; d[q + 2] = 255; d[q + 3] = a * 255;
    }
    x.putImageData(im, 0, 0);
    return (this._water = c);
  },
};

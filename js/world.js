// The living layer of the map: cities, factories, rail lines and roads, trade ships, trains and caravans,
// warship formations, wakes and smoke. Everything is derived from the game state; nothing here changes it.
const World = {
  era: null, tier: 'modern',
  iconK: 0.65, cityK: 0.75, // map sprites drawn at this share of their old size
  MW: 720, MH: 360, land: null, cost: null,
  cities: [], factories: [], mills: [], rails: [], railSig: '',
  legs: new Map(), cityCache: new Map(),
  smoke: [], fleetView: new Map(), clock: 0, travel: 0, lastNow: 0,

  // ------------------------------------------------------------------ setup per era
  build() {
    this.era = G.S.era; this.tier = Sprites.tierOf(G.S.era);
    this.legs.clear(); this.cityCache.clear(); this.smoke = []; this.fleetView.clear(); this.railSig = '';
    this.buildMask();
    this.buildCities();
    this.buildRails();
  },
  ensure() {
    if (!G.S || !G.M || !MapView.labelPt) return false;
    if (this.S !== G.S) { this.S = G.S; this.fleetView.clear(); this.railSig = ''; this.smoke = []; if (this.era === G.S.era && this.land) this.buildCities(); }
    if (this.era !== G.S.era || !this.land) this.build();
    return true;
  },

  // Land mask at half a degree, drawn from the region polygons. Used to keep ships at sea and railways on land.
  buildMask() {
    const W = this.MW, H = this.MH, c = Sprites.canvas(W, H), x = c.getContext('2d');
    x.fillStyle = '#000';
    for (const r of G.M.regions) for (const poly of r.polys) {
      x.beginPath();
      for (const ring of poly) ring.forEach(([lon, lat], i) => { const px = (lon + 180) * 2, py = (90 - lat) * 2; i ? x.lineTo(px, py) : x.moveTo(px, py); });
      x.fill('evenodd');
    }
    const d = x.getImageData(0, 0, W, H).data, land = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) land[i] = d[i * 4 + 3] > 100 ? 1 : 0;
    this.land = land;
    // routing cost: open water 1, water next to land 2.5 (ships keep off the coast), land 60 (canals and missed straits stay possible)
    const cost = new Float32Array(W * H);
    for (let y = 0; y < H; y++) for (let xx = 0; xx < W; xx++) {
      const i = y * W + xx;
      if (land[i]) { cost[i] = 60; continue; }
      let near = 0;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy; if (yy < 0 || yy >= H) continue; if (land[yy * W + ((xx + dx + W) % W)]) { near = 1; break; } }
      cost[i] = near ? 2.5 : 1;
    }
    for (const id in SEA_ZONES.chokepoints) { // straits and canals are always passable
      const [lon, lat] = SEA_ZONES.chokepoints[id].pos, cx = Math.round((lon + 180) * 2), cy = Math.round((90 - lat) * 2);
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = cy + dy, xx = (cx + dx + W) % W; if (yy >= 0 && yy < H) cost[yy * W + xx] = Math.min(cost[yy * W + xx], 1.5); }
    }
    this.cost = cost;
  },
  isLand(lon, lat) {
    const x = Math.floor((lon + 180) * 2), y = Math.floor((90 - lat) * 2);
    if (y < 0 || y >= this.MH) return false;
    return !!this.land[y * this.MW + ((x % this.MW) + this.MW) % this.MW];
  },
  cell(lon, lat) { return [((Math.floor((lon + 180) * 2) % this.MW) + this.MW) % this.MW, U.clamp(Math.floor((90 - lat) * 2), 0, this.MH - 1)]; },
  nearestWater(lon, lat) {
    const [cx, cy] = this.cell(lon, lat), W = this.MW;
    if (!this.land[cy * W + cx]) return [cx, cy];
    for (let r = 1; r < 40; r++) {
      let best = null, bd = Infinity;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const y = cy + dy, x = (cx + dx + W) % W; if (y < 0 || y >= this.MH) continue;
        if (!this.land[y * W + x]) { const dd = dx * dx + dy * dy; if (dd < bd) { bd = dd; best = [x, y]; } }
      }
      if (best) return best;
    }
    return [cx, cy];
  },

  // A* across the cost grid, wrapping east-west. Returns lon/lat points, smoothed.
  seaLeg(a, b) {
    const key = a.map((v) => v.toFixed(1)).join(',') + '>' + b.map((v) => v.toFixed(1)).join(',');
    if (this.legs.has(key)) return this.legs.get(key);
    const W = this.MW, H = this.MH, cost = this.cost;
    const [sx, sy] = this.nearestWater(a[0], a[1]), [tx, ty] = this.nearestWater(b[0], b[1]);
    const start = sy * W + sx, goal = ty * W + tx;
    const g = new Float32Array(W * H).fill(Infinity), from = new Int32Array(W * H).fill(-1), closed = new Uint8Array(W * H);
    const heap = []; // [f, i]
    const push = (f, i) => { heap.push([f, i]); let k = heap.length - 1; while (k > 0) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { const l = 2 * k + 1, r = l + 1; let m = k; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === k) break; [heap[m], heap[k]] = [heap[k], heap[m]]; k = m; } } return top; };
    const hx = (i) => { const x = i % W, y = (i / W) | 0; let dx = Math.abs(x - tx); dx = Math.min(dx, W - dx); return Math.hypot(dx, y - ty); };
    g[start] = 0; push(hx(start), start);
    let found = false, steps = 0;
    while (heap.length && steps++ < 400000) {
      const [, i] = pop(); if (closed[i]) continue; closed[i] = 1;
      if (i === goal) { found = true; break; }
      const x = i % W, y = (i / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const yy = y + dy; if (yy < 1 || yy >= H - 1) continue;
        const j = yy * W + ((x + dx + W) % W); if (closed[j]) continue;
        const ng = g[i] + cost[j] * (dx && dy ? 1.4142 : 1);
        if (ng < g[j]) { g[j] = ng; from[j] = i; push(ng + hx(j), j); }
      }
    }
    let cells = [];
    if (found) { for (let i = goal; i !== -1; i = from[i]) cells.push(i); cells.reverse(); } else cells = [start, goal];
    // straighten: keep a cell only when the line from the last kept cell to the next one would cross land
    const ll = (i) => [(i % W) / 2 - 180 + 0.25, 90 - ((i / W) | 0) / 2 - 0.25];
    const clear = (p, q) => {
      const [x0, y0] = [p % W, (p / W) | 0]; let [x1, y1] = [q % W, (q / W) | 0];
      if (Math.abs(x1 - x0) > W / 2) return false;
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let k = 1; k < n; k++) { const xx = Math.round(x0 + (x1 - x0) * k / n), yy = Math.round(y0 + (y1 - y0) * k / n); if (cost[yy * W + xx] > 2) return false; }
      return true;
    };
    const kept = [cells[0]];
    for (let k = 1; k < cells.length - 1; k++) if (!clear(kept[kept.length - 1], cells[k + 1])) kept.push(cells[k]);
    kept.push(cells[cells.length - 1]);
    let pts = kept.map(ll);
    // round the corners (Chaikin), but never across the date line
    for (let it = 0; it < 2; it++) {
      const out = [pts[0]];
      for (let k = 0; k < pts.length - 1; k++) {
        const [x0, y0] = pts[k], [x1, y1] = pts[k + 1];
        if (Math.abs(x1 - x0) > 180) { out.push(pts[k], pts[k + 1]); continue; }
        out.push([x0 * 0.75 + x1 * 0.25, y0 * 0.75 + y1 * 0.25], [x0 * 0.25 + x1 * 0.75, y0 * 0.25 + y1 * 0.75]);
      }
      out.push(pts[pts.length - 1]); pts = out;
    }
    this.legs.set(key, pts);
    return pts;
  },
  // Project lon/lat points into a path with arc lengths. Jumps across the date line cost nothing.
  track(lonlat) {
    const pts = lonlat.map(([lon, lat]) => U.proj(lon, lat)), cum = [0];
    for (let i = 1; i < pts.length; i++) {
      const jump = Math.abs(lonlat[i][0] - lonlat[i - 1][0]) > 180;
      cum.push(cum[i - 1] + (jump ? 0 : Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])));
    }
    return { pts, cum, len: cum[cum.length - 1], lonlat };
  },
  // Point and heading at distance d along a track.
  at(tr, d) {
    const { pts, cum } = tr; if (pts.length < 2) return [pts[0][0], pts[0][1], 0];
    d = U.clamp(d, 0, tr.len);
    let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const seg = cum[hi] - cum[lo], t = seg > 0 ? (d - cum[lo]) / seg : 0;
    const [x0, y0] = pts[lo], [x1, y1] = pts[hi];
    // heading from a little ahead and behind, so turns look smooth
    const ahead = this.rawAt(tr, Math.min(tr.len, d + 0.012)), behind = this.rawAt(tr, Math.max(0, d - 0.012));
    // position averaged with points just ahead and behind, so ships round the corners of their route instead of
    // turning on the spot
    const x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t;
    return [(x * 2 + ahead[0] + behind[0]) / 4, (y * 2 + ahead[1] + behind[1]) / 4, Math.atan2(ahead[1] - behind[1], ahead[0] - behind[0])];
  },
  rawAt(tr, d) {
    const { pts, cum } = tr; let lo = 0, hi = cum.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= d) lo = m; else hi = m; }
    const seg = cum[hi] - cum[lo], t = seg > 0 ? (d - cum[lo]) / seg : 0;
    return [pts[lo][0] + (pts[hi][0] - pts[lo][0]) * t, pts[lo][1] + (pts[hi][1] - pts[lo][1]) * t];
  },

  // ------------------------------------------------------------------ cities
  cityName(row) {
    const [name, , , , , older] = row, y = G.E.year;
    if (older) for (const [until, nm] of older) if (y < until) return nm;
    return name;
  },
  buildCities() {
    const y = G.E.year, rows = (window.WORLD_CITIES || []).filter((r) => (r[4] == null || r[4] <= y) && (r[6] == null || y < r[6]));
    const eraK = { khans: 0.62, sail: 0.74, steam: 0.88, modern: 1 }[this.tier];
    const out = [], byRegion = {};
    for (const row of rows) {
      const [, lon, lat, cls] = row; const [wx, wy] = U.proj(lon, lat);
      const rid = MapView.regionAtWorld(wx, wy); if (!rid) continue;
      const c = { name: this.cityName(row), lon, lat, wx, wy, cls, rid, size: [0, 1, 0.68, 0.46][cls] * eraK, seed: U.hash(row[0]) };
      out.push(c); (byRegion[rid] = byRegion[rid] || []).push(c);
    }
    // a town for every region without a listed city, sized by its people
    const pops = G.M.regions.map((r) => G.S.regions[r.id].pop).sort((a, b) => b - a), p90 = pops[Math.floor(pops.length * 0.1)] || 1;
    for (const r of G.M.regions) {
      if (byRegion[r.id]) continue;
      const lp = MapView.labelPt[r.id]; if (!lp) continue;
      const pop = G.S.regions[r.id].pop, size = (0.26 + 0.2 * Math.min(1, pop / p90)) * eraK;
      const c = { name: null, wx: lp[0], wy: lp[1], cls: 4, rid: r.id, size, seed: U.hash(r.id) };
      out.push(c); byRegion[r.id] = [c];
    }
    for (const c of out) c.layout = this.layoutCity(c);
    this.cities = out; this.byRegion = byRegion;
    // factories (railway eras) or windmills (earlier), given to the richest regions
    const ranked = G.M.regions.map((r) => r.id).filter((id) => byRegion[id]).sort((a, b) => G.S.regions[b].gdp - G.S.regions[a].gdp);
    this.factories = []; this.mills = [];
    ranked.forEach((rid, i) => {
      const share = i / ranked.length;
      const n = share < 0.08 ? 3 : share < 0.25 ? 2 : share < 0.55 ? 1 : 0; if (!n) return;
      const host = byRegion[rid].slice().sort((a, b) => b.size - a.size)[0];
      for (let k = 0; k < n; k++) {
        const ang = host.seed * 6.283 + k * 2.1 + 0.6, dist = host.size * (this.tier === 'modern' ? 1.25 : 1.15) * 0.62;
        const [lon, lat] = this.unproj(host), fl = lon + Math.cos(ang) * dist / Math.cos(lat * Math.PI / 180), fa = lat + Math.sin(ang) * dist;
        if (!this.isLand(fl, fa)) continue;
        const [wx, wy] = U.proj(fl, fa);
        const item = { wx, wy, rid, seed: U.hash(rid + k), ang: (host.seed * 3 + k) % 1 * 0.6 - 0.3, host };
        if (this.tier === 'steam' || this.tier === 'modern') this.factories.push(item); else this.mills.push(item);
      }
    });
  },
  unproj(c) { if (c.lon != null) return [c.lon, c.lat]; const r = G.R[c.rid]; return r.label; },
  // Building footprints in a unit disc, from a seed. Older eras grow organically; modern cities on a grid.
  layoutCity(c) {
    let s = Math.floor(c.seed * 2147483646) + 1; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const t = this.tier, grid = t === 'modern' || t === 'steam', theta = rnd() * Math.PI;
    const step = c.cls === 1 ? 0.11 : c.cls === 2 ? 0.13 : 0.16;
    const out = [], cos = Math.cos(theta), sin = Math.sin(theta);
    const lobes = [rnd() * 0.25, rnd() * 0.25, rnd() * 6.28, rnd() * 6.28];
    const edge = (a) => 0.92 + lobes[0] * Math.sin(2 * a + lobes[2]) + lobes[1] * Math.sin(3 * a + lobes[3]) - 0.12;
    for (let gy = -1.3; gy <= 1.3; gy += step) for (let gx = -1.3; gx <= 1.3; gx += step) {
      const bx = gx * cos - gy * sin, by = gx * sin + gy * cos, r = Math.hypot(bx, by), a = Math.atan2(by, bx);
      const lim = edge(a); if (r > lim) continue;
      if (r < step * 0.9 && c.cls <= 2) continue; // central square
      const dens = 1 - Math.pow(r / lim, 2.2) * 0.75; if (rnd() > dens) continue;
      const parts = r < 0.45 ? 2 + Math.floor(rnd() * 3) : 1 + Math.floor(rnd() * 2);
      const bw = step * 0.84, gap = step * 0.06;
      for (let p = 0; p < parts; p++) {
        const along = parts > 1 ? (p + 0.5) / parts - 0.5 : 0, w = (bw - gap * (parts - 1)) / parts;
        const jit = grid ? 0 : (rnd() - 0.5) * step * 0.25;
        const lx = gx + along * bw + jit, ly = gy + (grid ? 0 : (rnd() - 0.5) * step * 0.2);
        const px = lx * cos - ly * sin, py = lx * sin + ly * cos;
        const tall = t === 'modern' && r < 0.4 && rnd() < 0.45 ? 1 + rnd() * 2.5 : t === 'steam' && r < 0.35 && rnd() < 0.2 ? 0.8 : 0.4 + rnd() * 0.3;
        out.push({ x: px, y: py, w: Math.max(w * 0.92, step * 0.25), h: bw * (0.55 + rnd() * 0.4), rot: theta + (grid ? 0 : (rnd() - 0.5) * 0.35), h3: tall, k: rnd(), r });
      }
    }
    // parks and trees at the edge
    const trees = [];
    for (let i = 0; i < 26; i++) { const a = rnd() * 6.283, r = edge(a) * (0.85 + rnd() * 0.35); trees.push({ x: Math.cos(a) * r, y: Math.sin(a) * r, s: 0.03 + rnd() * 0.035 }); }
    if (t === 'modern') for (let i = 0; i < 3; i++) { const a = rnd() * 6.283, r = 0.25 + rnd() * 0.4; trees.push({ park: true, x: Math.cos(a) * r, y: Math.sin(a) * r, s: 0.09 + rnd() * 0.07 }); }
    return { b: out, trees, theta, step, edge, walls: (t === 'khans' || t === 'sail') && c.cls <= 2 };
  },
  // Pre-drawn image of a city at a given radius in device pixels (cached per size step).
  cityImage(c, R) {
    const q = Math.round(Math.log(R) / Math.log(1.18)), key = c.seed + ':' + q;
    let img = this.cityCache.get(key);
    if (img) return img;
    const Rq = Math.pow(1.18, q), size = Math.ceil(Rq * 3 + 8), cv = Sprites.canvas(size, size), x = cv.getContext('2d');
    x.translate(size / 2, size / 2);
    this.paintCity(x, c, Rq);
    img = { cv, R: Rq, size };
    if (this.cityCache.size > 500) this.cityCache.delete(this.cityCache.keys().next().value);
    this.cityCache.set(key, img);
    return img;
  },
  paintCity(x, c, R) {
    const L = c.layout, t = this.tier, lat = c.lat != null ? c.lat : 45;
    const north = Math.abs(lat) > 46;
    const pal = {
      khans: ['#c9a878', '#b8946a', '#a98458', '#d4b78c', '#8b6a48'],
      sail: north ? ['#7a5a48', '#6b5f5a', '#8a4e3a', '#5d6670', '#9a6a4a'] : ['#c06a46', '#b35a3c', '#cc7a52', '#a85638', '#d48a5e'],
      steam: ['#8a4b3a', '#6e6a66', '#5d6670', '#9b5a42', '#7d7a74'],
      modern: ['#b9bcbf', '#a3a8ad', '#d0d2d3', '#8e959b', '#c6c0b6'],
    }[t];
    const ground = { khans: 'rgba(214,190,140,.7)', sail: 'rgba(206,190,156,.65)', steam: 'rgba(196,186,170,.7)', modern: 'rgba(200,200,196,.72)' }[t];
    // ground: a soft built-up blob
    const blob = new Path2D();
    for (let i = 0; i <= 64; i++) { const a = i / 64 * 6.283, r = (L.edge(a) + 0.07) * R; i ? blob.lineTo(Math.cos(a) * r, Math.sin(a) * r) : blob.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
    blob.closePath();
    x.save(); x.shadowColor = ground; x.shadowBlur = Math.max(2, R * 0.12); x.fillStyle = ground; x.fill(blob); x.restore();
    const px = (v) => v * R, minPx = 1.1;
    // streets (railway and modern eras): faint grid lines
    if ((t === 'modern' || t === 'steam') && R > 26) {
      x.save(); x.clip(blob); x.rotate(L.theta); x.strokeStyle = t === 'modern' ? 'rgba(235,235,235,.55)' : 'rgba(110,100,90,.35)'; x.lineWidth = Math.max(0.6, R * 0.012);
      for (let k = -1.2; k <= 1.2; k += L.step * 2) { x.beginPath(); x.moveTo(px(k), -R); x.lineTo(px(k), R); x.moveTo(-R, px(k)); x.lineTo(R, px(k)); x.stroke(); }
      x.restore();
    }
    // parks
    for (const tr of L.trees) if (tr.park && R > 18) { x.beginPath(); x.arc(px(tr.x), px(tr.y), px(tr.s), 0, 6.283); x.fillStyle = 'rgba(96,140,80,.85)'; x.fill(); }
    // shadows first (all buildings), then roofs
    const sdx = R * 0.012, shadowK = t === 'modern' ? 1 : 0.6;
    x.fillStyle = 'rgba(20,24,30,.38)';
    for (const b of L.b) {
      const w = px(b.w), h = px(b.h); if (Math.max(w, h) < minPx) continue;
      const off = Math.max(0.6, sdx * 2 + b.h3 * R * 0.03 * shadowK);
      x.save(); x.translate(px(b.x) + off, px(b.y) + off * 1.2); x.rotate(b.rot); x.fillRect(-w / 2, -h / 2, w, h); x.restore();
    }
    const landmark = c.cls <= 2 || (G.c(G.S.regions[c.rid].owner) && G.c(G.S.regions[c.rid].owner).home === c.rid);
    for (const b of L.b) {
      const w = px(b.w), h = px(b.h); if (Math.max(w, h) < minPx) continue;
      const col = pal[Math.floor(b.k * pal.length)];
      x.save(); x.translate(px(b.x), px(b.y)); x.rotate(b.rot);
      const flat = t === 'modern' || (t === 'khans' && b.k < 0.7) || (t === 'steam' && b.k > 0.75);
      if (t === 'modern' && b.h3 > 1.2) { // glass tower
        const g = x.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2); g.addColorStop(0, '#d6e6ef'); g.addColorStop(0.5, '#7fa3b8'); g.addColorStop(1, '#4b6b80');
        x.fillStyle = g; x.fillRect(-w / 2, -h / 2, w, h);
        x.strokeStyle = 'rgba(30,45,55,.7)'; x.lineWidth = Math.max(0.5, w * 0.06); x.strokeRect(-w / 2, -h / 2, w, h);
        if (w > 6) { x.fillStyle = 'rgba(255,255,255,.35)'; x.fillRect(-w * 0.3, -h * 0.3, w * 0.6, h * 0.12); }
      } else if (flat) {
        x.fillStyle = Sprites.shade(col, -0.18); x.fillRect(-w / 2, -h / 2, w, h);
        x.fillStyle = Sprites.shade(col, 0.08); x.fillRect(-w / 2 + Math.min(w, h) * 0.12, -h / 2 + Math.min(w, h) * 0.12, w - Math.min(w, h) * 0.24, h - Math.min(w, h) * 0.24);
        if (w > 7 && t === 'modern') { x.fillStyle = 'rgba(80,85,90,.6)'; x.fillRect(-w * 0.2, -h * 0.15, w * 0.14, h * 0.2); x.fillRect(w * 0.08, h * 0.02, w * 0.1, h * 0.14); }
      } else { // pitched roof: lit half and shaded half along the ridge
        const long = w >= h;
        x.fillStyle = Sprites.shade(col, 0.16);
        if (long) x.fillRect(-w / 2, -h / 2, w, h / 2); else x.fillRect(-w / 2, -h / 2, w / 2, h);
        x.fillStyle = Sprites.shade(col, -0.22);
        if (long) x.fillRect(-w / 2, 0, w, h / 2); else x.fillRect(0, -h / 2, w / 2, h);
        if (Math.max(w, h) > 4) { x.strokeStyle = Sprites.shade(col, 0.35); x.lineWidth = Math.max(0.4, Math.min(w, h) * 0.06); x.beginPath(); if (long) { x.moveTo(-w / 2, 0); x.lineTo(w / 2, 0); } else { x.moveTo(0, -h / 2); x.lineTo(0, h / 2); } x.stroke(); }
      }
      if (Math.max(w, h) > 3) { x.strokeStyle = 'rgba(30,25,20,.45)'; x.lineWidth = Math.max(0.35, Math.min(w, h) * 0.05); x.strokeRect(-w / 2, -h / 2, w, h); }
      x.restore();
    }
    // landmark in the central square: cathedral / palace / tower
    if (landmark && R > 10) {
      const k = R * (c.cls === 1 ? 0.13 : 0.11);
      x.save(); x.rotate(L.theta);
      if (t === 'modern') { x.fillStyle = 'rgba(20,24,30,.4)'; x.fillRect(-k * 0.5 + k * 0.5, -k * 0.5 + k * 0.6, k, k); const g = x.createLinearGradient(-k / 2, -k / 2, k / 2, k / 2); g.addColorStop(0, '#e8f1f6'); g.addColorStop(1, '#5d8199'); x.fillStyle = g; x.fillRect(-k / 2, -k / 2, k, k); x.strokeStyle = '#2c3e4a'; x.lineWidth = Math.max(0.5, k * 0.06); x.strokeRect(-k / 2, -k / 2, k, k); }
      else {
        const col = t === 'khans' ? '#d8c08a' : t === 'sail' ? '#d9cfb8' : '#b8b0a2';
        x.fillStyle = 'rgba(20,24,30,.4)'; x.fillRect(-k * 0.9 + k * 0.2, -k * 0.3 + k * 0.25, k * 1.8, k * 0.6); x.fillRect(-k * 0.3 + k * 0.2, -k * 0.9 + k * 0.25, k * 0.6, k * 1.8);
        Sprites.box(x, 0, 0, k * 1.8, k * 0.6, col, 0); Sprites.box(x, 0, 0, k * 0.6, k * 1.8, col, 0);
        Sprites.disc(x, 0, 0, k * 0.36, t === 'khans' ? '#4f8a8b' : t === 'steam' ? '#6f9a8a' : '#8aa39a');
      }
      x.restore();
    }
    // town walls with towers (before gunpowder empires knocked them down)
    if (L.walls && R > 14) {
      x.save(); x.strokeStyle = t === 'khans' ? '#a68a5c' : '#9d968a'; x.lineWidth = Math.max(1, R * 0.035);
      x.beginPath(); for (let i = 0; i <= 40; i++) { const a = i / 40 * 6.283, r = R * 0.8; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.stroke();
      for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283; Sprites.disc(x, Math.cos(a) * R * 0.8, Math.sin(a) * R * 0.8, Math.max(1, R * 0.035), t === 'khans' ? '#b89a68' : '#aaa398'); }
      x.restore();
    }
    // trees
    if (R > 9) for (const tr of L.trees) if (!tr.park) {
      const r = Math.max(0.8, px(tr.s));
      x.fillStyle = 'rgba(20,30,15,.35)'; x.beginPath(); x.arc(px(tr.x) + r * 0.35, px(tr.y) + r * 0.45, r, 0, 6.283); x.fill();
      Sprites.disc(x, px(tr.x), px(tr.y), r, t === 'khans' ? '#6f8a4a' : '#4f7a3e', false);
    }
  },
  // Factory complex, drawn straight onto the map (cached by size step and look).
  factoryImage(f, R) {
    const q = Math.round(Math.log(R) / Math.log(1.2)), key = 'f:' + this.tier + ':' + Math.floor(f.seed * 3) + ':' + q;
    let img = this.cityCache.get(key);
    if (img) return img;
    const Rq = Math.pow(1.2, q), size = Math.ceil(Rq * 3 + 8), cv = Sprites.canvas(size, size), x = cv.getContext('2d');
    x.translate(size / 2, size / 2);
    const v = Math.floor(f.seed * 3), modern = this.tier === 'modern';
    const W = Rq * 1.5, H = Rq * 0.9;
    // yard
    x.fillStyle = modern ? 'rgba(150,150,148,.75)' : 'rgba(120,108,96,.7)'; x.fillRect(-W * 0.62, -H * 0.75, W * 1.24, H * 1.5);
    x.fillStyle = 'rgba(20,24,30,.38)'; x.fillRect(-W / 2 + Rq * 0.06, -H / 2 + Rq * 0.08, W, H);
    // main hall with saw-tooth roof
    const bays = 6, bw = W / bays;
    for (let i = 0; i < bays; i++) {
      const g = x.createLinearGradient(-W / 2 + i * bw, 0, -W / 2 + (i + 1) * bw, 0);
      const base = modern ? '#9aa3a8' : v === 1 ? '#7a4a38' : '#6b6560';
      g.addColorStop(0, Sprites.shade(base, -0.3)); g.addColorStop(0.75, Sprites.shade(base, 0.15)); g.addColorStop(0.76, modern ? '#cfe2ec' : '#c9d3d6'); g.addColorStop(1, modern ? '#9fc0d0' : '#8fa0a6');
      x.fillStyle = g; x.fillRect(-W / 2 + i * bw, -H / 2, bw + 0.5, H);
    }
    x.strokeStyle = 'rgba(25,20,18,.6)'; x.lineWidth = Math.max(0.5, Rq * 0.04); x.strokeRect(-W / 2, -H / 2, W, H);
    // annex, tanks and chimneys
    Sprites.box(x, W * 0.35, H * 0.72, W * 0.35, H * 0.4, modern ? '#b5b9bc' : '#8a5a44', 0);
    const chimneys = [];
    if (modern) { Sprites.disc(x, -W * 0.42, H * 0.7, Rq * 0.16, '#d5d8da'); Sprites.disc(x, -W * 0.15, H * 0.7, Rq * 0.16, '#d5d8da'); chimneys.push([W * 0.55, -H * 0.55]); Sprites.disc(x, W * 0.55, -H * 0.55, Rq * 0.07, '#c9483b', '#3a1a16'); }
    else for (const [cx, cy] of [[W * 0.56, -H * 0.5], [W * 0.56, H * 0.1], [-W * 0.58, -H * 0.3]].slice(0, v + 1)) { chimneys.push([cx, cy]); Sprites.disc(x, cx, cy, Rq * 0.085, '#8a3e2c', '#2b1410'); x.fillStyle = '#111'; x.beginPath(); x.arc(cx, cy, Rq * 0.045, 0, 7); x.fill(); }
    img = { cv, R: Rq, size, chimneys };
    this.cityCache.set(key, img);
    return img;
  },

  // ------------------------------------------------------------------ rails and roads
  buildRails() {
    const sig = G.M.regions.map((r) => G.S.regions[r.id].owner || '').join(',');
    if (sig === this.railSig) return;
    this.railSig = sig;
    const out = [];
    const railway = this.tier === 'steam' || this.tier === 'modern';
    const maxLen = railway ? 14 : 9;
    // within each country: a minimum spanning tree between its towns and cities, kept to land
    for (const cid in G.owned) {
      const nodes = []; for (const rid of G.owned[cid] || []) for (const c of this.byRegion[rid] || []) nodes.push(c);
      if (nodes.length < 2) continue;
      const ll = nodes.map((c) => this.unprojCity(c));
      const inT = new Set([0]), edges = [];
      while (inT.size < nodes.length) {
        let best = null, bd = Infinity;
        for (const i of inT) for (let j = 0; j < nodes.length; j++) { if (inT.has(j)) continue; const d = this.deg(ll[i], ll[j]); if (d < bd) { bd = d; best = [i, j]; } }
        if (!best) break; inT.add(best[1]);
        if (bd <= maxLen && this.overLand(ll[best[0]], ll[best[1]])) edges.push(best);
      }
      for (const [i, j] of edges) out.push({ owner: cid, track: this.track(this.wiggle(ll[i], ll[j], nodes[i].seed + nodes[j].seed)), a: nodes[i], b: nodes[j] });
    }
    this.rails = out;
  },
  unprojCity(c) { return c.lon != null ? [c.lon, c.lat] : G.R[c.rid].label; },
  deg(a, b) { const k = Math.cos((a[1] + b[1]) / 2 * Math.PI / 180); return Math.hypot((a[0] - b[0]) * k, a[1] - b[1]); },
  overLand(a, b) { const n = Math.ceil(this.deg(a, b) * 2) + 1; let wet = 0; for (let i = 1; i < n; i++) if (!this.isLand(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n)) wet++; return wet <= 1; },
  // A gently curving line between two places (lines on maps are never ruler-straight).
  wiggle(a, b, seed) {
    const pts = [a], n = 8, d = this.deg(a, b), nx = -(b[1] - a[1]) / (d || 1), ny = (b[0] - a[0]) / (d || 1);
    const amp = d * 0.08 * (((seed * 997) % 1) - 0.5) * 2, amp2 = d * 0.03 * (((seed * 577) % 1) - 0.5) * 2;
    for (let i = 1; i < n; i++) { const t = i / n, o = Math.sin(t * Math.PI) * amp + Math.sin(t * Math.PI * 2) * amp2; pts.push([a[0] + (b[0] - a[0]) * t + nx * o, a[1] + (b[1] - a[1]) * t + ny * o]); }
    pts.push(b); return pts;
  },
  // Land trade routes run between the two capitals' cities, through the countries on the way.
  landRouteTrack(points) {
    const key = 'land:' + points.map((p) => p.join(',')).join(';');
    if (this.legs.has(key)) return this.legs.get(key);
    const snapped = points.map((p) => { let best = p, bd = Infinity; for (const c of this.cities) { if (c.cls > 3) continue; const q = this.unprojCity(c), d = this.deg(p, q); if (d < bd && d < 6) { bd = d; best = q; } } return best; });
    let pts = [snapped[0]], overland = true;
    for (let i = 1; i < snapped.length; i++) {
      if (this.deg(snapped[i - 1], snapped[i]) > 16 || !this.overLand(snapped[i - 1], snapped[i])) overland = false;
      pts = pts.concat(this.wiggle(snapped[i - 1], snapped[i], i * 0.37 + 0.11).slice(1));
    }
    const tr = this.track(pts); tr.overland = overland; this.legs.set(key, tr); return tr;
  },
  seaRouteTrack(points) {
    const key = 'sea:' + points.map((p) => p.join(',')).join(';');
    if (this.legs.has(key)) return this.legs.get(key);
    let pts = [];
    for (let i = 1; i < points.length; i++) { const leg = this.seaLeg(points[i - 1], points[i]); pts = pts.concat(i > 1 ? leg.slice(1) : leg); }
    const tr = this.track(pts); this.legs.set(key, tr); return tr;
  },

  // ------------------------------------------------------------------ drawing: static parts (into the cached base)
  // Rails or roads, cities, factories, mill towers. Screen space; MapView passes its helpers.
  drawStatic(ctx, mv) {
    if (!this.ensure()) return;
    this.buildRails();
    const s = mv.view.scale / mv.fit, pxDeg = mv.view.scale * 0.0152, d = mv.dpr;
    const onScreen = (x, y, m) => x > -m && y > -m && x < mv.w + m && y < mv.h + m;
    // land routes (drawn under rails so they read as main lines)
    const railway = this.tier === 'steam' || this.tier === 'modern';
    this.landTracks = [];
    if (G.tradeRoutesForMap) for (const rt of G.tradeRoutesForMap()) if (!rt.sea && rt.points.length > 1 && !rt.blocked) { const tr = this.landRouteTrack(rt.points); if (tr.overland) this.landTracks.push({ rt, track: tr }); }
    if (s >= 1.6) {
      const lines = this.rails.map((r) => r.track).concat(this.landTracks.map((l) => l.track));
      const w = U.clamp(0.9 + (s - 1.6) * 0.22, 0.9, 3.2);
      const path = new Path2D();
      for (const tr of lines) {
        tr.pts.forEach((p, i) => { const [x, y] = mv.toScreen(p[0], p[1]); const jump = i && Math.abs(tr.lonlat[i][0] - tr.lonlat[i - 1][0]) > 180; i && !jump ? path.lineTo(x, y) : path.moveTo(x, y); });
      }
      ctx.save(); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      if (railway) {
        if (s >= 5) { ctx.strokeStyle = 'rgba(70,52,38,.55)'; ctx.lineWidth = w * 2.4; ctx.setLineDash([w * 0.45, w * 0.75]); ctx.stroke(path); ctx.setLineDash([]); }
        ctx.strokeStyle = 'rgba(40,38,40,.8)'; ctx.lineWidth = w * 1.35; ctx.stroke(path);
        if (s >= 3.5) { ctx.strokeStyle = 'rgba(190,180,160,.85)'; ctx.lineWidth = w * 0.55; ctx.stroke(path); }
      } else {
        ctx.strokeStyle = 'rgba(110,82,50,.45)'; ctx.lineWidth = w * 1.5; ctx.stroke(path);
        ctx.strokeStyle = 'rgba(214,190,140,.7)'; ctx.lineWidth = w * 0.8; ctx.setLineDash(s >= 4 ? [] : [w * 2, w * 1.5]); ctx.stroke(path); ctx.setLineDash([]);
      }
      ctx.restore();
    }
    // factories / mills
    this.visChimneys = []; this.visMills = [];
    const fR = 0.16 * pxDeg * (1 + 1.2 / Math.sqrt(s)) * this.iconK;
    if (fR >= 3) for (const f of this.factories) {
      const [x, y] = mv.toScreen(f.wx, f.wy); if (!onScreen(x, y, 40)) continue;
      const img = this.factoryImage(f, fR * d);
      ctx.save(); ctx.translate(x, y); ctx.rotate(f.ang); ctx.drawImage(img.cv, -img.size / 2 / d, -img.size / 2 / d, img.size / d, img.size / d); ctx.restore();
      const c = Math.cos(f.ang), sn = Math.sin(f.ang);
      for (const [cx, cy] of img.chimneys) this.visChimneys.push([x + (cx * c - cy * sn) / d, y + (cx * sn + cy * c) / d, fR, f.seed]);
    }
    const mR = 0.09 * pxDeg * (1 + 1.2 / Math.sqrt(s)) * this.iconK;
    if (mR >= 2.5) for (const m of this.mills) {
      const [x, y] = mv.toScreen(m.wx, m.wy); if (!onScreen(x, y, 30)) continue;
      ctx.fillStyle = 'rgba(20,24,30,.35)'; ctx.beginPath(); ctx.arc(x + mR * 0.25, y + mR * 0.3, mR * 0.5, 0, 7); ctx.fill();
      Sprites.disc(ctx, x, y, mR * 0.45, '#d8cdb4'); Sprites.disc(ctx, x, y, mR * 0.22, '#7a5a3a');
      this.visMills.push([x, y, mR, m.seed]);
    }
    // cities
    this.visCities = [];
    for (const c of this.cities) {
      const [x, y] = mv.toScreen(c.wx, c.wy);
      const R = c.size * pxDeg * (0.9 + 1.2 / Math.sqrt(s)) * this.cityK * (c.boost || 1);
      if (!onScreen(x, y, R * 1.6 + 10)) continue;
      const owner = G.S.regions[c.rid].owner, co = owner && G.c(owner), capital = co && co.home === c.rid && (c.cls <= 2 || !this.byRegion[c.rid].some((o) => o.cls <= 2));
      if (R < 4.5) { // world zoom: a neat marker for important places only
        if (c.cls > 1 && !capital) continue;
        if (c.cls > 2 && s < 1.4) continue;
        this.visCities.push({ c, x, y, R, capital });
        continue;
      }
      const img = this.cityImage(c, R * d);
      ctx.drawImage(img.cv, x - img.size / 2 / d, y - img.size / 2 / d, img.size / d, img.size / d);
      this.visCities.push({ c, x, y, R, capital, drawn: true });
    }
  },
  // Markers and names over the labels layer.
  drawCityLabels(ctx, mv) {
    if (!this.visCities) return;
    const s = mv.view.scale / mv.fit, T = mv.T;
    const fam = G.E.theme === 'parchment' ? "'Cinzel', Georgia, serif" : "'Inter', 'Segoe UI', system-ui, sans-serif";
    const boxes = [];
    this.cityBoxes = boxes; // country names use these to slide off cities
    const list = this.visCities.slice().sort((a, b) => (b.capital - a.capital) || (a.c.cls - b.c.cls));
    for (const v of list) if (v.drawn && v.R) boxes.push([v.x - v.R * 0.8, v.y - v.R * 0.8, v.x + v.R * 0.8, v.y + v.R * 0.8, 1]);
    for (const v of list) {
      const { c, x, y, R, capital } = v;
      if (!v.drawn) { // dot marker
        ctx.save(); ctx.beginPath(); ctx.arc(x, y, capital ? 3.4 : 2.4, 0, 7); ctx.fillStyle = capital ? '#fff7dc' : '#fbfaf5'; ctx.fill();
        ctx.lineWidth = 1.4; ctx.strokeStyle = 'rgba(30,25,20,.85)'; ctx.stroke();
        if (capital) { ctx.beginPath(); ctx.arc(x, y, 1.3, 0, 7); ctx.fillStyle = '#2a2018'; ctx.fill(); }
        ctx.restore();
      }
      if (!c.name) continue;
      const show = (c.cls === 1 && s >= 3) || (capital && s >= 3) || (c.cls === 2 && s >= 5) || (c.cls === 3 && s >= 8);
      if (!show) continue;
      const px = U.clamp(9 + s * 0.35 + (c.cls === 1 ? 2 : 0), 10, 16);
      ctx.font = `${capital ? 600 : 500} ${px.toFixed(1)}px ${fam}`;
      const tw = ctx.measureText(c.name).width, ty = y + (v.drawn ? R * 0.9 + px * 0.7 : px * 0.95);
      const box = [x - tw / 2 - 2, ty - px / 2, x + tw / 2 + 2, ty + px / 2];
      if (boxes.some((b) => !b[4] && !(box[2] < b[0] || box[0] > b[2] || box[3] < b[1] || box[1] > b[3]))) continue;
      boxes.push(box);
      ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
      ctx.lineWidth = 3; ctx.strokeStyle = T.halo; ctx.strokeText(c.name, x, ty);
      ctx.fillStyle = T.label; ctx.fillText(c.name, x, ty);
      if (capital && v.drawn) { ctx.fillStyle = '#b8860b'; ctx.beginPath(); this.star(ctx, x - tw / 2 - px * 0.6, ty, px * 0.38); ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#3a2a10'; ctx.stroke(); }
      ctx.restore();
    }
  },
  star(ctx, x, y, r) { for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.45 : r; i ? ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : ctx.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } ctx.closePath(); },

  // ------------------------------------------------------------------ drawing: moving parts (every frame)
  tick(now) {
    const dt = this.lastNow ? Math.min(0.1, (now - this.lastNow) / 1000) : 0; this.lastNow = now; this.frameDt = dt;
    this.clock += dt;
    const running = G.S && !G.S.paused && !G.S.gameOver;
    this.travel += running ? dt * (0.55 + 0.45 * Math.min(4, G.S.speed || 1)) : 0;
    return dt;
  },
  drawDynamic(ctx, mv, now) {
    if (!this.ensure()) return;
    const dt = this.tick(now), s = mv.view.scale / mv.fit;
    ctx.__dpr = mv.dpr;
    this.emitters = [];
    this.drawTraffic(ctx, mv, s);
    this.drawTrains(ctx, mv, s);
    if (typeof Air !== 'undefined') Air.draw(ctx, mv, s, dt); // planes and drones, only once zoomed in
    for (const [x, y, r, seed] of this.visChimneys || []) this.emitters.push({ x, y, rate: 3.2, size: r * 0.5, dark: this.tier !== 'modern', seed });
    for (const [x, y, r, seed] of this.visMills || []) this.drawMill(ctx, x, y, r, seed);
    this.updateSmoke(ctx, mv, dt, s);
  },
  // ship length in screen px: small at every zoom (they were up to 72 px), growing gently as you zoom in
  shipLen(s, big) { return U.clamp(7 * Math.pow(s, 0.55), 6.5, 34) * (big || 1) * this.iconK; },
  drawWake(ctx, x, y, a, len, wid, speed) {
    if (speed <= 0.01) return;
    if (len < 12) { // small ships: a faint V of two lines, no gradient (cheaper and cleaner at this size)
      const c = Math.cos(a), sn = Math.sin(a), tail = len * 1.8, k = Math.min(1, speed);
      ctx.strokeStyle = `rgba(255,255,255,${0.45 * k})`; ctx.lineWidth = 0.8;
      ctx.beginPath();
      for (const sg of [-1, 1]) { const bx = x - c * len * 0.4, by = y - sn * len * 0.4; ctx.moveTo(bx, by); ctx.lineTo(bx - c * tail - sn * sg * wid * 1.6, by - sn * tail + c * sg * wid * 1.6); }
      ctx.stroke(); return;
    }
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    const tail = len * (1.6 + speed * 0.8), k = Math.min(1, speed);
    const g = ctx.createLinearGradient(-len * 0.45, 0, -len * 0.45 - tail, 0);
    g.addColorStop(0, `rgba(255,255,255,${0.55 * k})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(-len * 0.42, -wid * 0.35); ctx.lineTo(-len * 0.45 - tail, -wid * 1.6); ctx.lineTo(-len * 0.45 - tail, wid * 1.6); ctx.lineTo(-len * 0.42, wid * 0.35); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = `rgba(255,255,255,${0.5 * k})`; ctx.lineWidth = Math.max(0.6, wid * 0.14);
    const ph = this.clock * 3;
    ctx.beginPath();
    for (const sgn of [-1, 1]) { ctx.moveTo(len * 0.38, sgn * wid * 0.32); ctx.quadraticCurveTo(-len * 0.2, sgn * (wid * 0.9 + Math.sin(ph) * wid * 0.05), -len * 0.45 - tail * 0.9, sgn * wid * 2.2); }
    ctx.stroke();
    ctx.restore();
  },
  drawTraffic(ctx, mv, s) {
    if (!G.tradeRoutesForMap) return;
    const routes = G.tradeRoutesForMap().filter((r) => r.sea && !r.blocked);
    const len = this.shipLen(s, 0.85), speedW = 0.022; // world units per travel second
    this.seaTracks = [];
    routes.forEach((rt, ri) => {
      const tr = this.seaRouteTrack(rt.points); this.seaTracks.push({ rt, tr });
      if (tr.len < 0.01) return;
      const n = U.clamp(Math.round(tr.len / 0.6) + (rt.mine ? 1 : 0), 1, rt.mine ? 4 : 2);
      for (let k = 0; k < n; k++) {
        const seed = U.hash(rt.points[0].join(',') + rt.points[rt.points.length - 1].join(',') + k);
        const per = tr.len * 2, u = ((this.travel * speedW + seed * per) % per + per) % per;
        const fwd = u < tr.len, dd = fwd ? u : per - u;
        let [wx, wy, a] = this.at(tr, dd); if (!fwd) a += Math.PI;
        // ease in and out of port
        const portK = Math.min(1, Math.min(dd, tr.len - dd) / 0.05);
        const [x, y] = mv.toScreen(wx, wy);
        if (x < -40 || y < -40 || x > mv.w + 40 || y > mv.h + 40) continue;
        const variant = Math.floor(seed * 3), sp = Sprites.ship(this.tier, 'merchant', variant);
        const bob = Math.sin(this.clock * 1.3 + seed * 20) * 0.03;
        this.drawWake(ctx, x, y, a, len * sp.L / 200, len * sp.W / sp.L * sp.L / 200, 0.7 * portK);
        Sprites.draw(ctx, sp, x, y, a + bob, len * sp.L / 200);
        if (sp.funnels && (this.tier === 'steam' || (this.tier === 'modern' && seed < 0.3)) && s >= 2.5) for (const [fx, fy] of sp.funnels) {
          const k = len / 200; this.emitters.push({ x: x + (fx * Math.cos(a) - fy * Math.sin(a)) * k, y: y + (fx * Math.sin(a) + fy * Math.cos(a)) * k, rate: 2.2, size: len * 0.12, dark: this.tier === 'steam', seed });
        }
      }
    });
  },
  drawTrains(ctx, mv, s) {
    if (s < 2.4) return;
    const railway = this.tier === 'steam' || this.tier === 'modern';
    const carLen = U.clamp(3.2 * Math.pow(s, 0.66), 6, 30) * this.iconK;
    const runs = this.rails.map((r) => ({ track: r.track, seed: r.a.seed + r.b.seed })).concat((this.landTracks || []).map((l, i) => ({ track: l.track, seed: 0.5 + i * 0.13, main: true })));
    for (const run of runs) {
      const tr = run.track; if (tr.len < 0.02) continue;
      const v = 0.012, per = tr.len * 2 + 0.06, u = ((this.travel * v + run.seed * 13.7 * per) % per + per) % per;
      const pause = 0.03; // a short stop at each station
      let head, dir;
      if (u < pause) { head = 0; dir = 1; } else if (u < tr.len + pause) { head = u - pause; dir = 1; } else if (u < tr.len + 2 * pause) { head = tr.len; dir = -1; } else { head = tr.len - (u - tr.len - 2 * pause); dir = -1; }
      const [hx, hy] = mv.toScreen(...this.rawAt(tr, head));
      if (hx < -80 || hy < -80 || hx > mv.w + 80 || hy > mv.h + 80) continue;
      if (railway) this.drawTrain(ctx, mv, tr, head, dir, carLen, run.seed, run.main);
      else this.drawCaravan(ctx, mv, tr, head, dir, carLen, run.seed);
    }
  },
  drawTrain(ctx, mv, tr, head, dir, carLen, seed, main) {
    const modern = this.tier === 'modern', k = Math.floor(seed * 1000) % 4;
    let cars;
    if (modern) cars = k === 0 ? ['hsrnose', 'hsrcar', 'hsrcar', 'hsrcar', 'hsrnose:r'] : ['diesel', 'flat', 'flat', 'tank', 'flat', 'flat'];
    else cars = k === 0 ? ['loco', 'tender', 'coach', 'coach', 'coach'] : k === 1 ? ['loco', 'tender', 'coal', 'coal', 'coal', 'box'] : ['loco', 'tender', 'box', 'tank', 'box', 'box', 'coal'];
    const perWorld = 1 / mv.view.scale, gapW = carLen * 1.04 * perWorld;
    cars.forEach((kind, i) => {
      const d = head - dir * i * gapW; if (d < 0 || d > tr.len) return;
      let [wx, wy, a] = this.at(tr, d); if (dir < 0) a += Math.PI;
      const rev = kind.endsWith(':r'); const sp = Sprites.car(this.tier, kind.replace(':r', ''));
      const [x, y] = mv.toScreen(wx, wy);
      Sprites.draw(ctx, sp, x, y, a + (rev ? Math.PI : 0), carLen);
      if (sp.smoke && !modern) { const c = carLen / sp.L; this.emitters.push({ x: x + Math.cos(a) * sp.smoke[0][0] * c, y: y + Math.sin(a) * sp.smoke[0][0] * c, rate: 5, size: carLen * 0.3, dark: false, seed }); }
    });
  },
  drawCaravan(ctx, mv, tr, head, dir, carLen, seed) {
    const camel = this.tier === 'khans', perWorld = 1 / mv.view.scale;
    const list = camel ? ['camel', 'camel', 'camel', 'camel', 'camel'] : ['horse', 'wagon', 'horse', 'wagon'];
    let d = head;
    list.forEach((kind, i) => {
      const sp = Sprites.beast(kind), L = carLen * (kind === 'wagon' ? 1 : 0.8);
      if (i) d -= dir * (L * 0.95) * perWorld;
      if (d < 0 || d > tr.len) return;
      let [wx, wy, a] = this.at(tr, d); if (dir < 0) a += Math.PI;
      const [x, y] = mv.toScreen(wx, wy), sway = Math.sin(this.clock * 6 + i * 1.7) * 0.06;
      Sprites.draw(ctx, sp, x, y, a + sway, L);
    });
  },
  drawMill(ctx, x, y, r, seed) {
    const a = this.clock * 1.4 + seed * 10;
    ctx.save(); ctx.translate(x, y); ctx.rotate(a);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = 'rgba(20,24,30,.25)'; ctx.fillRect(r * 0.12 + 1, -r * 0.12 + 1.5, r * 0.95, r * 0.24);
      ctx.fillStyle = '#efe6d0'; ctx.fillRect(r * 0.12, -r * 0.12, r * 0.95, r * 0.24);
      ctx.strokeStyle = '#6b4e30'; ctx.lineWidth = Math.max(0.5, r * 0.05); ctx.strokeRect(r * 0.12, -r * 0.12, r * 0.95, r * 0.24);
      ctx.beginPath(); ctx.moveTo(r * 0.12, 0); ctx.lineTo(r * 1.07, 0); ctx.stroke();
    }
    ctx.restore();
    Sprites.disc(ctx, x, y, r * 0.14, '#5a3e24');
  },
  updateSmoke(ctx, mv, dt, s) {
    const P = this.smoke;
    if (s >= 4) for (const e of this.emitters) {
      if (e.x < -30 || e.y < -30 || e.x > mv.w + 30 || e.y > mv.h + 30) continue;
      e.acc = (e.acc || 0); let n = e.rate * dt + ((e.seed * 7 + this.clock) % 1 < e.rate * dt % 1 ? 1 : 0);
      n = Math.floor(e.rate * dt + Math.random());
      for (let i = 0; i < n && P.length < 700; i++) {
        const [wx, wy] = mv.toWorld(e.x, e.y);
        P.push({ wx, wy, vx: (0.6 + Math.random() * 0.5), vy: (-0.35 - Math.random() * 0.3), age: 0, life: 2.2 + Math.random() * 1.6, size: Math.max(1.5, e.size), dark: e.dark });
      }
    }
    const puff = Sprites.puff(), dpuff = Sprites.darkPuff(), px = 1 / mv.view.scale;
    for (let i = P.length - 1; i >= 0; i--) {
      const p = P[i]; p.age += dt;
      if (p.age > p.life) { P.splice(i, 1); continue; }
      const t = p.age / p.life;
      // drift is in screen pixels, so smoke looks the same at every zoom
      p.wx += p.vx * dt * 9 * px * (p.size / 4); p.wy += p.vy * dt * 9 * px * (p.size / 4);
      const [x, y] = mv.toScreen(p.wx, p.wy), r = p.size * (0.5 + t * 1.8);
      ctx.globalAlpha = (1 - t) * (t < 0.1 ? t * 10 : 1) * 0.6;
      ctx.drawImage(p.dark && t < 0.5 ? dpuff : puff, x - r, y - r, r * 2, r * 2);
    }
    ctx.globalAlpha = 1;
  },

  // ------------------------------------------------------------------ warships
  // Each fleet is shown as a small formation of real ships, sailing between sea zones.
  fleetComposition(f) {
    const order = ['carrier', 'cruiser', 'destroyer', 'submarine', 'transport'];
    const total = G.fleetSize(f), shown = U.clamp(Math.round(Math.sqrt(total) * 1.1), 1, 7);
    const out = [];
    for (const t of order) { const n = f.ships[t] || 0; if (n > 0) out.push([t, n]); }
    const list = [];
    for (const [t, n] of out) list.push(t); // one of each type present
    while (list.length < shown) { // fill by share
      let best = null, bv = -1;
      for (const [t, n] of out) { const have = list.filter((x) => x === t).length, v = n / (have + 1); if (v > bv) { bv = v; best = t; } }
      if (!best) break; list.push(best);
    }
    return list.slice(0, Math.max(shown, Math.min(out.length, 7))).sort((a, b) => order.indexOf(a) - order.indexOf(b));
  },
  zoneAnchor(zid) { const z = SEA_ZONES.zones.find((q) => q.id === zid); return z ? z.anchor : [0, 0]; },
  // Where a fleet should be right now (world coords) and which way it faces.
  fleetTarget(f, slot) {
    const a = this.zoneAnchor(f.zone);
    if (f.move && f.move.path && f.move.path.length) {
      const next = this.zoneAnchor(f.move.path[0]), total = G.linkDays ? G.linkDays(f.zone, f.move.path[0]) : 5;
      const p = U.clamp(1 - (f.move.left || 0) / (total || 1), 0, 1);
      const tr = this.seaRouteTrack([a, next]);
      const [x, y, h] = this.at(tr, tr.len * p);
      return { x, y, h, moving: true };
    }
    const off = slot * 0.08, ang = slot * 2.4;
    const [x, y] = U.proj(a[0], a[1]);
    return { x: x + Math.cos(ang) * off * (slot ? 1 : 0), y: y + Math.sin(ang) * off * (slot ? 1 : 0), h: null, moving: false };
  },
  drawFleets(ctx, mv) {
    if (!this.ensure()) return [];
    ctx.__dpr = mv.dpr;
    const P = G.S.player, s = mv.view.scale / mv.fit, hits = [];
    const visible = G.S.fleets.filter((f) => f.owner === P || mv.mode === 'naval' || (G.atWarWith && G.atWarWith(P, f.owner)));
    const perZone = {};
    const seen = new Set();
    for (const f of visible) {
      const slot = perZone[f.zone] = (perZone[f.zone] || 0) + 1;
      const tgt = this.fleetTarget(f, slot - 1);
      let v = this.fleetView.get(f.id);
      if (!v) { v = { x: tgt.x, y: tgt.y, h: tgt.h != null ? tgt.h : U.hash(f.id) * 6.283, speed: 0 }; this.fleetView.set(f.id, v); }
      seen.add(f.id);
      // glide toward the target; face the way it moves
      // time based, so fleets glide at the same pace at 30 or 120 fps
      const fdt = this.frameDt || 0.016, dx = tgt.x - v.x, dy = tgt.y - v.y, dist = Math.hypot(dx, dy), k = 1 - Math.exp(-fdt / 0.2);
      v.x += dx * k; v.y += dy * k;
      const want = tgt.h != null ? tgt.h : dist > 0.002 ? Math.atan2(dy, dx) : v.h;
      let dh = ((want - v.h + Math.PI * 3) % (Math.PI * 2)) - Math.PI; v.h += dh * (1 - Math.exp(-fdt / 0.3));
      v.speed = tgt.moving ? 1 : Math.min(1, dist * 60);
      const [x, y] = mv.toScreen(v.x, v.y);
      if (x < -80 || y < -80 || x > mv.w + 80 || y > mv.h + 80) continue;
      const comp = this.fleetComposition(f), c = G.c(f.owner); if (!c) continue;
      const base = this.shipLen(s, 1.25), a = v.h + (v.speed < 0.2 ? Math.sin(this.clock * 0.4 + U.hash(f.id) * 9) * 0.05 : 0);
      // formation: flagship at the head, the rest in a wedge behind it
      const spots = [[0, 0], [-1, -0.8], [-1, 0.8], [-2, -1.6], [-2, 0], [-2, 1.6], [-3, -0.8]];
      const sel = f === mv.selectedFleet, enemy = G.atWarWith && G.atWarWith(P, f.owner);
      let minx = x, maxx = x, miny = y, maxy = y;
      const placed = comp.map((t, i) => {
        const sp = Sprites.ship(this.tier, t, 0), L = base * sp.L / 200 * (t === 'submarine' ? 1.2 : 1);
        const [fx, fy] = spots[i] || [-(i >> 1), (i % 2 ? -1 : 1) * 2.4];
        const gap = base * 0.62, ox = fx * gap, oy = fy * gap * 0.75;
        const px = x + ox * Math.cos(a) - oy * Math.sin(a), py = y + ox * Math.sin(a) + oy * Math.cos(a);
        minx = Math.min(minx, px - L / 2); maxx = Math.max(maxx, px + L / 2); miny = Math.min(miny, py - L / 2); maxy = Math.max(maxy, py + L / 2);
        return { sp, L, px, py };
      });
      if (sel) { // selection: a pulsing ring of light under the formation
        const r = Math.max(maxx - minx, maxy - miny) * 0.62 + 6, pulse = 0.5 + 0.5 * Math.sin(this.clock * 4);
        ctx.save(); ctx.beginPath(); ctx.ellipse((minx + maxx) / 2, (miny + maxy) / 2, r, r * 0.8, 0, 0, 7);
        ctx.fillStyle = `rgba(255,214,90,${0.12 + pulse * 0.08})`; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,200,60,.9)'; ctx.stroke(); ctx.restore();
      }
      for (const p of placed) this.drawWake(ctx, p.px, p.py, a, p.L, p.L * p.sp.W / p.sp.L, f.port ? 0 : v.speed * 0.9);
      for (const p of placed) {
        Sprites.draw(ctx, p.sp, p.px, p.py, a, p.L, f.port ? 0.75 : 1);
        if (p.sp.flag && p.L > 14) { // ensign in the owner's colour at the stern
          const [fx, fy] = p.sp.flag, k = p.L / p.sp.L, ex = p.px + (fx * Math.cos(a) - fy * Math.sin(a)) * k, ey = p.py + (fx * Math.sin(a) + fy * Math.cos(a)) * k;
          ctx.save(); ctx.translate(ex, ey); ctx.rotate(a + Math.PI + Math.sin(this.clock * 5 + p.px) * 0.15);
          const fw = Math.max(3, p.L * 0.12), fh = fw * 0.66;
          ctx.fillStyle = c.color; ctx.fillRect(0, -fh / 2, fw, fh); ctx.lineWidth = 0.7; ctx.strokeStyle = 'rgba(0,0,0,.6)'; ctx.strokeRect(0, -fh / 2, fw, fh);
          ctx.restore();
        }
        if (p.sp.funnels && this.tier === 'steam' && v.speed > 0.2) for (const [fx, fy] of p.sp.funnels) {
          const k = p.L / p.sp.L; this.emitters && this.emitters.push({ x: p.px + (fx * Math.cos(a) - fy * Math.sin(a)) * k, y: p.py + (fx * Math.sin(a) + fy * Math.cos(a)) * k, rate: 3, size: p.L * 0.1, dark: true, seed: 0.3 });
        }
      }
      // gunfire in a naval battle
      if (G.S.navalBattles && G.S.navalBattles[f.zone] && G.S.navalBattles[f.zone].owners.includes(f.owner)) {
        for (const p of placed) if (Math.random() < 0.06) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; const r = p.L * 0.35; const g = ctx.createRadialGradient(p.px, p.py, 0, p.px, p.py, r); g.addColorStop(0, 'rgba(255,240,180,.95)'); g.addColorStop(1, 'rgba(255,120,30,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.px, p.py, r, 0, 7); ctx.fill(); ctx.restore(); this.emitters.push({ x: p.px, y: p.py, rate: 40, size: p.L * 0.15, dark: true, seed: 0.1 }); }
        mv.drawSwords(ctx, maxx + 6, miny - 2, 0.55);
      }
      // name tag: flag colour, size, and the country code for foreign navies
      const n = Math.round(G.fleetSize(f)), label = (f.owner === P ? '' : c.name.slice(0, 3).toUpperCase() + ' ') + n;
      ctx.font = "600 10.5px 'Inter', 'Segoe UI', system-ui, sans-serif";
      const tw = ctx.measureText(label).width + 18, th = 15, tx = (minx + maxx) / 2 - tw / 2, ty = maxy + 3;
      ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.3)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
      mv.roundRect(ctx, tx, ty, tw, th, 7.5); ctx.fillStyle = f.owner === P ? 'rgba(253,243,208,.95)' : enemy ? 'rgba(246,210,205,.95)' : 'rgba(243,241,234,.95)'; ctx.fill();
      ctx.shadowColor = 'transparent'; ctx.lineWidth = sel ? 2 : 1; ctx.strokeStyle = sel ? '#e0a100' : mv.darken(c.color, 0.45); if (f.port) ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(tx + 8, ty + th / 2, 4, 0, 7); ctx.fillStyle = c.color; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = mv.darken(c.color, 0.5); ctx.stroke();
      ctx.fillStyle = '#2b2b2b'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(label, tx + 15, ty + th / 2 + 0.5);
      if (f.move && f.owner === P) { ctx.fillStyle = '#2b6cb0'; ctx.beginPath(); ctx.moveTo(tx + tw + 2, ty + th / 2 - 4); ctx.lineTo(tx + tw + 8, ty + th / 2); ctx.lineTo(tx + tw + 2, ty + th / 2 + 4); ctx.fill(); }
      ctx.restore();
      hits.push({ x: Math.min(minx, tx) - 2, y: miny - 2, w: Math.max(maxx, tx + tw) - Math.min(minx, tx) + 4, h: ty + th - miny + 4, fleet: f });
    }
    for (const id of [...this.fleetView.keys()]) if (!seen.has(id)) this.fleetView.delete(id);
    return hits;
  },
  // Planned course of the selected fleet, along the sea lanes.
  drawCourse(ctx, mv, f) {
    if (!f || !f.move || !f.move.path) return;
    const zs = [f.zone].concat(f.move.path), v = this.fleetView.get(f.id);
    ctx.save(); ctx.strokeStyle = 'rgba(224,161,0,.95)'; ctx.lineWidth = 2.5; ctx.setLineDash([7, 5]); ctx.lineDashOffset = -this.clock * 18;
    ctx.beginPath();
    let first = true;
    for (let i = 1; i < zs.length; i++) {
      const tr = this.seaRouteTrack([this.zoneAnchor(zs[i - 1]), this.zoneAnchor(zs[i])]);
      tr.pts.forEach((p, j) => { const [x, y] = mv.toScreen(p[0], p[1]); const jump = j && Math.abs(tr.lonlat[j][0] - tr.lonlat[j - 1][0]) > 180; if (first || jump) { ctx.moveTo(x, y); first = false; } else ctx.lineTo(x, y); });
    }
    ctx.stroke(); ctx.setLineDash([]);
    const end = this.zoneAnchor(zs[zs.length - 1]), [ex, ey] = mv.toScreen(...U.proj(end[0], end[1]));
    ctx.beginPath(); ctx.arc(ex, ey, 5, 0, 7); ctx.fillStyle = 'rgba(224,161,0,.95)'; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#5a3c00'; ctx.stroke();
    ctx.restore();
  },
};

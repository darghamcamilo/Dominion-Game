// The playable world: era polygons rasterized into a tile grid in projected map space.
// region[cell] = region index (-1 = water). Water pathfinding for boats and trade ships.
const Grid = {
  build(M) {
    const cols = CONFIG.grid.cols;
    const proj = M.regions.map((r) => r.polys.map((poly) => poly.map((ring) => ring.map(([x, y]) => U.proj(x, y)))));
    const bb = [Infinity, Infinity, -Infinity, -Infinity];
    for (const polys of proj) for (const poly of polys) for (const [x, y] of poly[0]) {
      if (x < bb[0]) bb[0] = x; if (y < bb[1]) bb[1] = y; if (x > bb[2]) bb[2] = x; if (y > bb[3]) bb[3] = y;
    }
    const pad = 0.02, cs = (bb[2] - bb[0] + 2 * pad) / cols;
    const x0 = bb[0] - pad, y0 = bb[1] - pad, rows = Math.ceil((bb[3] - bb[1] + 2 * pad) / cs);
    const N = cols * rows;
    const g = { cols, rows, cs, x0, y0, N, proj, region: new Int16Array(N).fill(-1) };
    proj.forEach((polys, ri) => { for (const poly of polys) this.fillPoly(g, poly, ri); });
    // coast = land tile touching water (4-neighbourhood)
    g.coast = new Uint8Array(N);
    for (let c = 0; c < N; c++) {
      if (g.region[c] < 0) continue;
      const i = c % cols, j = (c / cols) | 0;
      if ((i > 0 && g.region[c - 1] < 0) || (i < cols - 1 && g.region[c + 1] < 0) ||
        (j > 0 && g.region[c - cols] < 0) || (j < rows - 1 && g.region[c + cols] < 0)) g.coast[c] = 1;
    }
    g.prev = new Int32Array(N); g.seen = new Uint32Array(N); g.dist = new Uint16Array(N); g.queue = new Int32Array(N); g.stamp = 0;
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
  wx(g, c) { return g.x0 + ((c % g.cols) + 0.5) * g.cs; },
  wy(g, c) { return g.y0 + (((c / g.cols) | 0) + 0.5) * g.cs; },

  // Calls f(n) for each of the 4 neighbours of c.
  each4(g, c, f) {
    const cols = g.cols, i = c % cols;
    if (i > 0) f(c - 1); if (i < cols - 1) f(c + 1);
    if (c >= cols) f(c - cols); if (c < g.N - cols) f(c + cols);
  },
  waterAround(g, c) {
    const out = [];
    const cols = g.cols, i = c % cols, j = (c / cols) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= cols || jj >= g.rows) continue;
      const n = jj * cols + ii;
      if (g.region[n] < 0) out.push(n);
    }
    return out;
  },

  // Breadth-first search over water from `sources` until goal(cell) is true. Returns the path
  // goal -> ... -> source (so a boat sails it in that order), or null. 8-way moves, no corner cutting.
  waterPath(g, sources, goal, maxSteps) {
    const { cols, rows, region, prev, seen, dist, queue } = g;
    const st = ++g.stamp;
    let head = 0, tail = 0;
    for (const s of sources) {
      if (region[s] >= 0 || seen[s] === st) continue;
      seen[s] = st; prev[s] = -1; dist[s] = 0; queue[tail++] = s;
    }
    const lim = Math.min(maxSteps || 60000, 65000);
    while (head < tail) {
      const c = queue[head++];
      if (goal(c)) {
        const path = [];
        for (let p = c; p !== -1; p = prev[p]) path.push(p);
        return path;
      }
      if (dist[c] >= lim) continue;
      const i = c % cols, j = (c / cols) | 0;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj; if (jj < 0 || jj >= rows) continue;
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ii = i + di; if (ii < 0 || ii >= cols) continue;
          const n = jj * cols + ii;
          if (region[n] >= 0 || seen[n] === st) continue;
          if (di && dj && region[j * cols + ii] >= 0 && region[jj * cols + i] >= 0) continue;
          seen[n] = st; prev[n] = c; dist[n] = dist[c] + 1; queue[tail++] = n;
        }
      }
    }
    return null;
  },
};

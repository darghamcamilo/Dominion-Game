// Builds data/eras/<era>.js map files from GeoJSON sources.
//
//   node tools/build_eras.js <natural-earth-110m.geojson> <dir-with-historical-basemaps>
//
// Modern era: Natural Earth 1:110m admin-0 countries (public domain).
// Historical eras: aourednik/historical-basemaps world_<year>.geojson (GPL-3.0).
// Every region gets: owner, population, GDP (estimates), area, label point, land neighbours,
// coastal sea zones, and simplified polygons.
const fs = require('fs');
const path = require('path');
require('../data/seazones.js');
const SEA = globalThis.SEA_ZONES;
const T = require('./hist_tables.js');

const [neFile, histDir] = process.argv.slice(2);
if (!neFile || !histDir) { console.error('usage: node tools/build_eras.js <ne.geojson> <hist-dir>'); process.exit(1); }
const OUT = path.join(__dirname, '..', 'data', 'eras');
fs.mkdirSync(OUT, { recursive: true });

const ERAS = [
  { id: 'khans', year: 1206, src: 'world_1200.geojson', tableYear: 1200 },
  { id: 'conquest', year: 1519, src: 'world_1500.geojson', tableYear: 1500 },
  { id: 'napoleon', year: 1805, src: 'world_1800.geojson', tableYear: 1800 },
  { id: 'greatwar', year: 1914, src: 'world_1914.geojson', tableYear: 1914 },
  { id: 'ww2', year: 1939, src: 'world_1938.geojson', tableYear: 1938 },
  { id: 'coldwar', year: 1962, src: 'world_1960.geojson', tableYear: 1960 },
  { id: 'modern', year: 2026, src: null },
];

// Owner aliases: SUBJECTO spelling -> polity NAME used in the same file.
const ALIAS = {
  'United Kingdom of Great Britain and Ireland': 'United Kingdom', 'UK': 'United Kingdom', 'Russia': 'Russian Empire',
  'Italy': 'Italy', 'Netherlands Indies': 'Netherlands',
};
// Per-era manual ownership fixes (polity NAME -> owner NAME).
const OWNER_FIX = {
  napoleon: { "Rupert's Land": 'United Kingdom', 'Quebec': 'United Kingdom', 'Dutch East Indies': 'Batavian Republic' },
  greatwar: { 'Netherlands Indies': 'Netherlands', 'Libya': 'Kingdom of Italy', 'Egypt': 'United Kingdom of Great Britain and Ireland' },
  ww2: {},
};
const MODERN_OWNER = { FLK: 'GBR', GRL: 'DNK', PRI: 'USA', NCL: 'FRA', CYN: 'TUR', SOL: 'SOM', SAH: 'MAR' };
const MODERN_DROP = new Set(['ATA', 'ATF']);
const LANDLOCKED_MODERN = new Set(['AFG', 'ARM', 'AUT', 'AZE', 'BLR', 'BTN', 'BOL', 'BWA', 'BFA', 'BDI', 'CAF', 'TCD', 'CZE', 'ETH',
  'HUN', 'KAZ', 'KOS', 'KGZ', 'LAO', 'LSO', 'LUX', 'MWI', 'MLI', 'MDA', 'MNG', 'NPL', 'NER', 'MKD', 'PRY', 'RWA',
  'SRB', 'SDS', 'SWZ', 'CHE', 'TJK', 'TKM', 'UGA', 'UZB', 'ZMB', 'ZWE', 'SVK']);

const TRIBAL_RX = /hunter|gatherer|tribes|peoples|cultures|farmers|nomadic|aboriginal|khoisan|bantu|papuans|^thule$|dorset|athabaskan|sámi|siberians|inupiaq|polynesians|ainus?$|maoris?$|māori|beothuk|innu|yup'ik|chukchi|koryaks|nenets|enets|khanty|komi|nganasan|yukagir|itelmen|evenks|tungus|guanches|pygm|berber|tuareg|arawak|taino|carib|tupi|guarani|mapuche|patagon|pampas/i;
const AMERICAN_STATE_RX = /empire|viceroyalty|united states|spain|portugal|france|kingdom|canada|brazil|rupert|quebec|lou?isiana|luisiana|florida|haiti|guiana|hispaniola|cuba|maya|inca|aztec|mexic|tarascan|purépecha|chim[uú]|muisca|^new |mixtec|zapotec|tiahuanaco|huari|mesoamerican|andean states|colony|province|republic|gran colombia|río de la plata|peru|chile|argentin|colombia|venezuela|bolivia|paraguay|uruguay|ecuador|mexico|guatemala|honduras|salvador|nicaragua|costa rica|panama|jamaica|trinidad|bahamas|newfoundland|alaska|dominic/i;

const r2 = (x) => Math.round(x * 100) / 100;
const D2R = Math.PI / 180;

function ringArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i], [x2, y2] = ring[(i + 1) % ring.length];
    s += (x2 - x1) * D2R * (2 + Math.sin(y1 * D2R) + Math.sin(y2 * D2R));
  }
  return Math.abs(s * 6371 * 6371 / 2);
}
function pip(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
    if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
  }
  return inside;
}
function inPolys(x, y, polys) {
  for (const poly of polys) {
    if (!pip(x, y, poly[0])) continue;
    let hole = false;
    for (let k = 1; k < poly.length; k++) if (pip(x, y, poly[k])) { hole = true; break; }
    if (!hole) return true;
  }
  return false;
}
function bboxOf(polys) {
  let a = 180, b = 90, c = -180, d = -90;
  for (const p of polys) for (const [x, y] of p[0]) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
  return [a, b, c, d];
}
// Douglas-Peucker
function simplify(ring, tol) {
  if (ring.length < 5) return ring;
  const keep = new Uint8Array(ring.length); keep[0] = keep[ring.length - 1] = 1;
  // closed ring: split at the vertex farthest from the start so no segment is degenerate
  let far = 1, fd = -1;
  for (let i = 1; i < ring.length - 1; i++) {
    const d = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]);
    if (d > fd) { fd = d; far = i; }
  }
  keep[far] = 1;
  const stack = [[0, far], [far, ring.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxd = 0, idx = -1;
    const [x1, y1] = ring[a], [x2, y2] = ring[b];
    const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * ring[i][0] - dx * ring[i][1] + x2 * y1 - y2 * x1) / len;
      if (d > maxd) { maxd = d; idx = i; }
    }
    if (maxd > tol && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]); }
  }
  return ring.filter((_, i) => keep[i]);
}
function cleanPolys(geom, tol) {
  const c = geom.coordinates;
  const polys = geom.type === 'Polygon' ? [c] : c;
  const out = [];
  for (const poly of polys) {
    const rings = [];
    for (let k = 0; k < poly.length; k++) {
      let ring = poly[k].map(([x, y]) => [r2(Math.max(-180, Math.min(180, x))), r2(Math.max(-89, Math.min(89, y)))]);
      ring = ring.filter((p, i) => i === 0 || p[0] !== ring[i - 1][0] || p[1] !== ring[i - 1][1]);
      if (tol) ring = simplify(ring, tol);
      if (ring.length >= 4) rings.push(ring);
      else if (k === 0) break;
    }
    if (rings.length && rings[0].length >= 4) out.push(rings);
  }
  return out;
}
// Pole-of-inaccessibility-ish label point by grid search inside the largest ring
function labelPoint(polys) {
  let best = null, bestA = -1;
  for (const p of polys) { const a = ringArea(p[0]); if (a > bestA) { bestA = a; best = p; } }
  const ring = best[0];
  const [a, b, c, d] = bboxOf([best]);
  const distToEdge = (x, y) => {
    let m = Infinity;
    for (const r of best) for (let i = 0; i < r.length - 1; i++) {
      const [x1, y1] = r[i], [x2, y2] = r[i + 1];
      const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy || 1e-9;
      let t = ((x - x1) * dx + (y - y1) * dy) / l2; t = Math.max(0, Math.min(1, t));
      const ddx = x - (x1 + t * dx), ddy = (y - (y1 + t * dy)) * 1.3;
      m = Math.min(m, ddx * ddx + ddy * ddy);
    }
    return m;
  };
  let bp = [(a + c) / 2, (b + d) / 2], bd = -1;
  const N = 14;
  for (let i = 1; i < N; i++) for (let j = 1; j < N; j++) {
    const x = a + (c - a) * i / N, y = b + (d - b) * j / N;
    if (!inPolys(x, y, [best])) continue;
    const dd = distToEdge(x, y); if (dd > bd) { bd = dd; bp = [x, y]; }
  }
  // refine
  let step = Math.max(c - a, d - b) / N;
  for (let it = 0; it < 4; it++) {
    step /= 2;
    for (const [ox, oy] of [[step, 0], [-step, 0], [0, step], [0, -step]]) {
      const x = bp[0] + ox, y = bp[1] + oy;
      if (!inPolys(x, y, [best])) continue;
      const dd = distToEdge(x, y); if (dd > bd) { bd = dd; bp = [x, y]; }
    }
  }
  if (bd < 0) { let sx = 0, sy = 0; for (const [x, y] of ring) { sx += x; sy += y; } bp = [sx / ring.length, sy / ring.length]; }
  return [r2(bp[0]), r2(bp[1])];
}
function slug(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40) || 'x'; }

// A historical border vertex only counts as coast if real (modern) sea is within ~0.4 degrees:
// rules out lake shores (Baikal) and gaps between historical polygons deep inland.
let NE_LAND = null;
function onLand(x, y) {
  if (!NE_LAND) {
    NE_LAND = [];
    for (const f of NE.features) {
      const g = f.geometry, polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
      for (const p of polys) { const bb = [180, 90, -180, -90]; for (const [a, b] of p[0]) { bb[0] = Math.min(bb[0], a); bb[1] = Math.min(bb[1], b); bb[2] = Math.max(bb[2], a); bb[3] = Math.max(bb[3], b); } NE_LAND.push([bb, p[0]]); }
    }
  }
  for (const [bb, ring] of NE_LAND) if (x >= bb[0] && x <= bb[2] && y >= bb[1] && y <= bb[3] && pip(x, y, ring)) return true;
  return false;
}
function nearOcean(x, y) {
  const D = 0.45;
  for (let k = 0; k < 8; k++) { const a = k * Math.PI / 4; if (!onLand(x + Math.cos(a) * D, y + Math.sin(a) * D)) return true; }
  return !onLand(x, y);
}

// ---------- adjacency + coastal zones (shared) ----------
function topology(regions, landlockedSet) {
  const CELL = 0.5, EPS = 0.25, COAST = 0.2;
  const grid = new Map();
  const key = (cx, cy) => cx + ',' + cy;
  regions.forEach((r, ri) => {
    for (const poly of r.polys) for (const ring of poly) for (const [x, y] of ring) {
      const k = key(Math.floor(x / CELL), Math.floor(y / CELL));
      if (!grid.has(k)) grid.set(k, []);
      grid.get(k).push(ri, x, y);
    }
  });
  const adj = regions.map(() => new Set());
  const zoneHits = regions.map(() => ({}));
  regions.forEach((r, ri) => {
    for (const poly of r.polys) for (const ring of poly) for (const [x, y] of ring) {
      const cx = Math.floor(x / CELL), cy = Math.floor(y / CELL);
      let nearOther = false;
      for (let ax = -1; ax <= 1; ax++) for (let ay = -1; ay <= 1; ay++) {
        const arr = grid.get(key(cx + ax, cy + ay)); if (!arr) continue;
        for (let i = 0; i < arr.length; i += 3) {
          if (arr[i] === ri) continue;
          const d = Math.hypot(arr[i + 1] - x, arr[i + 2] - y);
          if (d < EPS) adj[ri].add(arr[i]);
          if (d < COAST) nearOther = true;
        }
      }
      if (!nearOther && !(landlockedSet && landlockedSet.has(r.id)) && (landlockedSet || nearOcean(x, y))) {
        for (const z of SEA.zones) if (z.polys.some(p => pip(x, y, p))) zoneHits[ri][z.id] = (zoneHits[ri][z.id] || 0) + 1;
      }
    }
  });
  regions.forEach((r, ri) => {
    r.adj = [...adj[ri]].map(j => regions[j].id).sort();
    const hits = zoneHits[ri];
    r.zones = Object.keys(hits).filter(z => hits[z] >= 1).sort((a, b) => hits[b] - hits[a]);
  });
  // Coastal regions that sit outside every zone polygon: nearest zone anchor (islands mostly)
  regions.forEach((r, ri) => {
    if (r.zones.length || (landlockedSet && landlockedSet.has(r.id))) return;
    const coastVerts = Object.keys(zoneHits[ri]).length;
    if (coastVerts) return;
    // only for regions with no land neighbours at all (islands)
    if (r.adj.length) return;
    let best = null, bd = Infinity;
    for (const z of SEA.zones) { const d = Math.hypot(z.anchor[0] - r.label[0], z.anchor[1] - r.label[1]); if (d < bd) { bd = d; best = z.id; } }
    r.zones = [best];
  });
}

// ---------- modern reference (for historical estimates) ----------
const NE = JSON.parse(fs.readFileSync(neFile, 'utf8'));
const modern = NE.features.filter(f => !MODERN_DROP.has(f.properties.ADM0_A3)).map(f => {
  const polys = cleanPolys(f.geometry, 0);
  return { id: f.properties.ADM0_A3, sub: f.properties.SUBREGION, pop: f.properties.POP_EST / 1e6, polys, bbox: bboxOf(polys),
    area: polys.reduce((s, p) => s + ringArea(p[0]), 0) };
});
// Overseas parts of France count as their own reference area (French Guiana etc.)
{
  const fra = modern.find(m => m.id === 'FRA');
  const away = fra.polys.filter(p => p[0][0][0] < -20 || p[0][0][0] > 60);
  fra.polys = fra.polys.filter(p => !away.includes(p));
  fra.bbox = bboxOf(fra.polys);
  modern.push({ id: 'GUF', sub: 'South America', pop: 0.3, polys: away, bbox: bboxOf(away), area: away.reduce((s, p) => s + ringArea(p[0]), 0) });
}
// Rough population-density weights inside big countries (deserts, Siberia, the Amazon...)
function densityWeight(id, x, y) {
  switch (id) {
    case 'CHN': if (x < 100) return 0.05; if (y > 41 && x < 119) return 0.25; if (x < 104 && y > 34) return 0.3; return 1;
    case 'RUS': if (y > 62) return 0.04; if (x > 60) return 0.12; return 1;
    case 'CAN': return y > 52 ? 0.04 : 1;
    case 'USA': return y > 50 ? 0.03 : (x < -100 && x > -118 ? 0.35 : 1);
    case 'AUS': return (x > 118 && x < 146 && y > -33 && y < -18) ? 0.04 : 1;
    case 'BRA': return (x < -50 && y > -15) ? 0.12 : 1;
    case 'ARG': return y < -40 ? 0.1 : 1;
    case 'DZA': case 'LBY': return y < 29 ? 0.03 : 1;
    case 'EGY': return (x > 30 && x < 33.3) ? 1 : 0.02;
    case 'SAU': return (x > 47 || y < 22) ? 0.25 : 1;
    case 'MRT': case 'MLI': case 'NER': case 'TCD': case 'SDN': return y > 17 ? 0.06 : 1;
    case 'IND': return (y > 32) ? 0.3 : 1;
    case 'IRN': return (x > 54 && y > 28 && y < 35) ? 0.15 : 1;
    case 'KAZ': return 0.6;
    case 'MNG': return 0.5;
    default: return 1;
  }
}
// sample grid
const STEP = 0.5;
const samples = []; // [x, y, w, modernIndex]
for (let y = -58 + STEP / 2; y < 84; y += STEP) {
  const w = Math.cos(y * D2R);
  for (let x = -180 + STEP / 2; x < 180; x += STEP) {
    for (let i = 0; i < modern.length; i++) {
      const m = modern[i], b = m.bbox;
      if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
      if (inPolys(x, y, m.polys)) { samples.push([x, y, w * densityWeight(m.id, x, y), i]); break; }
    }
  }
}
const modW = new Float64Array(modern.length);
for (const s of samples) modW[s[3]] += s[2];
console.log('samples', samples.length);

function histFigures(yearIdx) {
  // population + gdp per capita per modern country for a table year
  const pop = new Float64Array(modern.length), gpc = new Float64Array(modern.length);
  const bySub = {};
  modern.forEach((m, i) => { (bySub[m.sub] = bySub[m.sub] || []).push(i); });
  for (const sub in bySub) {
    const idx = bySub[sub];
    let total = (T.subregionPop[sub] || [1, 1, 1, 1, 1, 1])[yearIdx];
    let wsum = 0;
    for (const i of idx) {
      const o = T.countryPop[modern[i].id];
      if (o) { pop[i] = o[yearIdx]; total -= o[yearIdx]; } else wsum += Math.pow(Math.max(0.05, modern[i].pop), 0.85);
    }
    total = Math.max(total, 0.05 * idx.length);
    for (const i of idx) if (!T.countryPop[modern[i].id]) pop[i] = total * Math.pow(Math.max(0.05, modern[i].pop), 0.85) / (wsum || 1);
    for (const i of idx) {
      const o = T.countryGdppc[modern[i].id];
      gpc[i] = o ? o[yearIdx] : (T.subregionGdppc[sub] || [450, 450, 450, 450, 450, 450])[yearIdx];
    }
  }
  return { pop, gpc };
}

function buildHistorical(era) {
  const g = JSON.parse(fs.readFileSync(path.join(histDir, era.src), 'utf8'));
  const yi = T.years.indexOf(era.tableYear);
  const { pop: hpop, gpc: hgpc } = histFigures(yi);
  // group features by NAME (null names stay separate)
  const groups = new Map();
  let nullN = 0;
  for (const f of g.features) {
    if (!f.geometry) continue;
    const p = f.properties;
    const polys = cleanPolys(f.geometry, 0.06);
    if (!polys.length) continue;
    const bb = bboxOf(polys);
    if (bb[3] < -58) continue; // Antarctica
    const name = (p.NAME || '').trim();
    const k = name ? 'N:' + name : 'U:' + (nullN++);
    if (!groups.has(k)) groups.set(k, { name: name || null, subjecto: (p.SUBJECTO || '').trim(), polys: [] });
    groups.get(k).polys.push(...polys);
  }
  const names = new Set([...groups.values()].filter(x => x.name).map(x => x.name));
  const fix = OWNER_FIX[era.id] || {};
  const regions = [];
  const usedIds = new Set();
  for (const grp of groups.values()) {
    // drop tiny islands rings when the region has bigger land
    let polys = grp.polys.filter(p => ringArea(p[0]) > 400);
    if (!polys.length) polys = grp.polys;
    const area = polys.reduce((s, p) => s + ringArea(p[0]), 0);
    if (!grp.name && area < 15000) continue;
    const label = labelPoint(polys);
    let id = slug(grp.name || 'Unclaimed');
    while (usedIds.has(id)) id = id + '_' + regions.length;
    usedIds.add(id);
    let tribal = !grp.name || TRIBAL_RX.test(grp.name);
    if (!tribal && era.year <= 1805 && label[0] < -30 && !AMERICAN_STATE_RX.test(grp.name)) tribal = true;
    if (era.year <= 1805 && label[0] > 112 && label[0] < 155 && label[1] < -10 && label[1] > -45) tribal = true;
    let owner = null;
    if (!tribal) {
      owner = grp.name;
      if (fix[grp.name]) owner = fix[grp.name];
      else if (grp.subjecto && grp.subjecto !== grp.name) {
        let s = grp.subjecto;
        if (names.has(s)) owner = s;
        else if (ALIAS[s] && names.has(ALIAS[s])) owner = ALIAS[s];
        else {
          // try reverse alias (e.g. owner polity spelled as the long form)
          const alt = Object.keys(ALIAS).find(k => ALIAS[k] === s && names.has(k));
          if (alt) owner = alt;
        }
      }
      if (!names.has(owner)) owner = grp.name;
    }
    regions.push({ id, name: grp.name || 'Unclaimed land', ownerName: owner, tribal, polys, area: Math.round(area), label });
  }
  // map owner names to region ids (owner country id = id of the region carrying that name)
  const idByName = {};
  for (const r of regions) if (r.name && !idByName[r.name]) idByName[r.name] = r.id;
  for (const r of regions) { r.owner = r.ownerName ? (idByName[r.ownerName] || r.id) : null; delete r.ownerName; }
  // population / gdp from samples
  const rp = new Float64Array(regions.length), rg = new Float64Array(regions.length);
  const bbs = regions.map(r => bboxOf(r.polys));
  for (const [x, y, w, mi] of samples) {
    for (let ri = 0; ri < regions.length; ri++) {
      const b = bbs[ri]; if (x < b[0] || x > b[2] || y < b[1] || y > b[3]) continue;
      if (inPolys(x, y, regions[ri].polys)) {
        const p = hpop[mi] * w / (modW[mi] || 1);
        rp[ri] += p; rg[ri] += p * hgpc[mi] / 1000; break;
      }
    }
  }
  regions.forEach((r, ri) => {
    let p = rp[ri], gd = rg[ri];
    if (p <= 0) {
      // small polity missed by the grid: use density of the modern country under its label point
      let mi = modern.findIndex(m => inPolys(r.label[0], r.label[1], m.polys));
      if (mi < 0) mi = 0;
      const dens = hpop[mi] / (modern[mi].area || 1);
      p = dens * r.area; gd = p * hgpc[mi] / 1000;
    }
    if (r.tribal) gd *= 0.5;
    r.pop = +p.toFixed(3); r.gdp = +gd.toFixed(3);
  });
  topology(regions, null);
  return { regions, mobilization: T.mobilization[yi] };
}

function buildModern() {
  const regions = [];
  for (const f of NE.features) {
    const p = f.properties; const id = p.ADM0_A3;
    if (MODERN_DROP.has(id)) continue;
    const polys = cleanPolys(f.geometry, 0);
    const area = polys.reduce((s, q) => s + ringArea(q[0]), 0);
    regions.push({ id, name: p.NAME, owner: MODERN_OWNER[id] || id, tribal: false, polys, area: Math.round(area),
      label: labelPoint(polys), pop: +(p.POP_EST / 1e6).toFixed(3), gdp: +(p.GDP_MD / 1000 * 1.15).toFixed(2), sub: p.SUBREGION });
  }
  topology(regions, LANDLOCKED_MODERN);
  // Modern coastlines are known: any non-landlocked country left without a zone takes the zones its vertices fall in.
  for (const r of regions) {
    if (r.zones.length || LANDLOCKED_MODERN.has(r.id)) continue;
    const hits = {};
    for (const poly of r.polys) for (const [x, y] of poly[0]) for (const z of SEA.zones) if (z.polys.some(p => pip(x, y, p))) hits[z.id] = (hits[z.id] || 0) + 1;
    r.zones = Object.keys(hits).sort((a, b) => hits[b] - hits[a]).slice(0, 2);
    console.log('  coast fix', r.id, r.zones.join(','));
  }
  return { regions, mobilization: 0.0025 };
}

for (const era of ERAS) {
  const t0 = Date.now();
  const data = era.src ? buildHistorical(era) : buildModern();
  data.id = era.id; data.year = era.year;
  data.source = era.src ? 'aourednik/historical-basemaps ' + era.src + ' (GPL-3.0); population/GDP are build-time estimates'
    : 'Natural Earth 1:110m admin-0 countries (public domain); GDP = NE 2019 x1.15';
  const js = 'window.ERA_MAPS = window.ERA_MAPS || {};\nwindow.ERA_MAPS[' + JSON.stringify(era.id) + '] = ' + JSON.stringify(data) + ';\n';
  fs.writeFileSync(path.join(OUT, era.id + '.js'), js);
  const owners = new Set(data.regions.map(r => r.owner).filter(Boolean));
  const coastal = data.regions.filter(r => r.zones.length).length;
  console.log(era.id, 'regions', data.regions.length, 'countries', owners.size, 'coastal', coastal, 'kb', Math.round(js.length / 1024), (Date.now() - t0) + 'ms');
}

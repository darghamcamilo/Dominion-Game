// Small shared helpers: math, formatting, RNG, projection, geography heuristics.
const U = {
  clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  lerp: (a, b, t) => a + (b - a) * t,
  key: (a, b) => (a < b ? a + '|' + b : b + '|' + a),
  sum: (arr, f) => arr.reduce((s, x) => s + (f ? f(x) : x), 0),
  byId: (id) => document.getElementById(id),
  esc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),

  // Seeded RNG (mulberry32). State lives in the save so runs are reproducible.
  rng() {
    let t = (G.S.seed += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  },
  // Deterministic hash noise for a string, 0..1 (used for stable per-country traits)
  hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ((h >>> 0) % 100000) / 100000;
  },
  pick(arr) { return arr[Math.floor(U.rng() * arr.length)]; },

  // Money: base unit is $B. Era currency formatting.
  money(b, opts) {
    const cur = (G.E && G.E.currency) || { prefix: '$', suffix: '' };
    const neg = b < 0; let v = Math.abs(b), unit = 'B';
    if (v >= 1000) { v /= 1000; unit = 'T'; } else if (v < 1 && v >= 0.001) { v *= 1000; unit = 'M'; } else if (v < 0.001) { v *= 1e6; unit = 'K'; }
    const digits = v >= 100 ? 0 : v >= 10 ? 1 : 2;
    const s = cur.prefix + v.toFixed(opts && opts.digits != null ? opts.digits : digits) + unit + cur.suffix;
    return (neg ? '−' : '') + s;
  },
  num(n) {
    const a = Math.abs(n);
    if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
    return a >= 10 ? Math.round(n).toString() : (Math.round(n * 10) / 10).toString();
  },
  troops(k) { return U.num(k * 1000); },
  pop(m) { return m >= 1 ? (m >= 100 ? Math.round(m) : m.toFixed(1)) + 'M' : Math.round(m * 1000) + 'k'; },
  pct(x, d) { return (x * 100).toFixed(d == null ? 0 : d) + '%'; },
  signed(x, f) { return (x >= 0 ? '+' : '−') + (f ? f(Math.abs(x)) : Math.abs(x)); },

  MONTHS: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  date(day) {
    const [y, m, d] = G.S.start;
    const dt = new Date(Date.UTC(2000, m, d)); // calendar math on a leap-aware reference year
    dt.setUTCDate(dt.getUTCDate() + day);
    const years = dt.getUTCFullYear() - 2000;
    return dt.getUTCDate() + ' ' + U.MONTHS[dt.getUTCMonth()] + ' ' + (y + years);
  },

  // ---------- Natural Earth I projection (rounded "world map" look) ----------
  proj(lon, lat) {
    const l = lon * Math.PI / 180, p = U.clamp(lat, -89.9, 89.9) * Math.PI / 180;
    const p2 = p * p, p4 = p2 * p2;
    const x = l * (0.870700 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
    const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
    return [x, -y];
  },

  // ---------- geography heuristics for historical polities ----------
  terrainAt(lon, lat) {
    const inBox = (a, b, c, d) => lon >= a && lon <= c && lat >= b && lat <= d;
    if (lat > 60 || lat < -48) return 'arctic';
    if (inBox(-17, 15, 35, 32) || inBox(35, 15, 60, 32) || inBox(90, 38, 112, 46) || inBox(118, -32, 145, -20) ||
      inBox(-120, 25, -105, 38) || inBox(52, 32, 68, 42) || inBox(-75, -28, -68, -18)) return 'desert';
    if (inBox(70, 27, 102, 40) || inBox(5, 44, 16, 48) || inBox(-80, -40, -65, 5) || inBox(38, 38, 50, 44) ||
      inBox(30, 36, 44, 41) || inBox(44, 28, 60, 38) || inBox(-125, 35, -105, 50) || inBox(18, 39, 24, 45) || inBox(-10, 37, 3, 43)) return 'mountains';
    if (Math.abs(lat) < 12 && (inBox(-80, -15, -35, 12) || inBox(8, -12, 32, 8) || inBox(95, -10, 150, 20))) return 'jungle';
    if (inBox(95, 10, 110, 25)) return 'jungle';
    if (inBox(25, 43, 125, 56) || inBox(-105, 30, -90, 50) || inBox(-65, -40, -55, -30)) return 'plains';
    if (lat > 48) return 'forest';
    return 'mixed';
  },
  // Resource potential 0-10 by location and era (oil slot = horses before 1900)
  resourcesAt(lon, lat, eraYear, seedStr) {
    const n = (k) => (U.hash(seedStr + k) - 0.5) * 4;
    const inBox = (a, b, c, d) => lon >= a && lon <= c && lat >= b && lat <= d;
    let oil;
    if (eraYear < 1900) {
      oil = inBox(25, 35, 125, 55) || inBox(35, 15, 60, 35) || inBox(-110, 30, -90, 50) || inBox(-65, -40, -55, -28) ? 8 : 4;
    } else {
      oil = inBox(44, 22, 60, 35) || inBox(45, 38, 52, 45) || inBox(-75, 5, -60, 12) || inBox(-105, 25, -90, 37) ||
        inBox(60, 55, 80, 66) || inBox(95, -5, 120, 5) || inBox(3, 0, 10, 8) || inBox(5, 25, 20, 32) ? 8 : 2;
    }
    const food = Math.abs(lat) > 55 ? 3 : (U.terrainAt(lon, lat) === 'desert' ? 2 : 6);
    const metals = U.terrainAt(lon, lat) === 'mountains' ? 7 : 4;
    return { oil: U.clamp(Math.round(oil + n('o')), 0, 10), food: U.clamp(Math.round(food + n('f')), 0, 10), metals: U.clamp(Math.round(metals + n('m')), 0, 10) };
  },
};

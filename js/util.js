// Small shared helpers: math, formatting, projection.
const U = {
  clamp: (x, a, b) => Math.max(a, Math.min(b, x)),
  byId: (id) => document.getElementById(id),
  // Show or hide with the open/close animations from style.css (.opening / .closing); hiding finishes after the exit animation.
  vis(el, on) {
    if (!el) return;
    clearTimeout(el._vt);
    const cl = el.classList;
    if (on) {
      if (cl.contains('hidden') || cl.contains('closing')) { cl.remove('hidden', 'closing', 'opening'); void el.offsetWidth; cl.add('opening'); el._vt = setTimeout(() => cl.remove('opening'), 400); }
    } else if (!cl.contains('hidden')) {
      cl.remove('opening'); cl.add('closing');
      el._vt = setTimeout(() => { cl.add('hidden'); cl.remove('closing'); }, 170);
    }
  },
  shown: (el) => !!el && !el.classList.contains('hidden') && !el.classList.contains('closing'),
  esc: (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  rand: () => Math.random(),
  pick: (arr) => arr[Math.floor(Math.random() * arr.length)],
  // Deterministic 0..1 noise for a string (stable per-country traits)
  hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return ((h >>> 0) % 100000) / 100000;
  },
  // 12345 -> "12.3K"
  num(n) {
    const a = Math.abs(n);
    if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'K';
    return Math.round(n).toString();
  },
  time(sec) { const m = Math.floor(sec / 60), s = Math.floor(sec % 60); return m + ':' + String(s).padStart(2, '0'); },
  hexToRgb(hex) { const h = parseInt(hex.slice(1), 16); return [(h >> 16) & 255, (h >> 8) & 255, h & 255]; },
  hsl(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
    const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
    return '#' + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('');
  },

  // Natural Earth I projection (rounded "world map" look). World units: x in about +-2.74, y in about +-1.43.
  proj(lon, lat) {
    const l = lon * Math.PI / 180, p = U.clamp(lat, -89.9, 89.9) * Math.PI / 180;
    const p2 = p * p, p4 = p2 * p2;
    const x = l * (0.870700 - 0.131979 * p2 + p4 * (-0.013791 + p4 * (0.003971 * p2 - 0.001529 * p4)));
    const y = p * (1.007226 + p2 * (0.015085 + p4 * (-0.044475 + 0.028874 * p2 - 0.005916 * p4)));
    return [x, -y];
  },
};

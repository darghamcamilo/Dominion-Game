// Save files: many slots + an autosave slot, rename, delete, JSON export/import.
// Data goes to IndexedDB (localStorage if IndexedDB is unavailable); a small index of slot info lives in localStorage.
// A save holds the whole game state; things derived from it (borders, coasts, labels, bonuses) are rebuilt on load.
const Save = {
  VERSION: 1, META_KEY: 'dominion.saves.meta', AUTO: 'auto',
  COUNTRY_DERIVED: ['border', 'coast', 'coastArr', 'tiles', 'weight', 'sx', 'sy', 'farW', 'away', 'fx', 'label', 'bfxc', 'bfxv'],
  SKIP: new Set(['cands', 'tgt', 'scan', 'firing', 'stuck']), // transient fields, rebuilt or recomputed on load
  // Imported files are untrusted: only these typed arrays may be rebuilt, and these keys are never copied.
  TYPED: { Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array },
  BAD_KEYS: new Set(['__proto__', 'constructor', 'prototype']),
  HEX: /^#[0-9a-fA-F]{3,8}$/,
  color(c) { return typeof c === 'string' && this.HEX.test(c) ? c : '#888888'; },
  num(n, d) { n = +n; return Number.isFinite(n) ? n : d; },
  // Slot info from an imported file: only known fields, right types, capped lengths.
  cleanMeta(fm, id, era) {
    const str = (x, n) => String(x == null ? '' : x).slice(0, n);
    return { id, name: str(fm.name || 'Imported', 40), era, eraName: str(fm.eraName || (ERAS[era] && ERAS[era].name), 60),
      country: str(fm.country, 60), color: this.color(fm.color), savedAt: this.num(fm.savedAt, Date.now()),
      world: U.clamp(this.num(fm.world, 0), 0, 100), time: Math.max(0, this.num(fm.time, 0)), version: this.VERSION };
  },

  // ---------------------------------------------------------------- storage (IndexedDB, else localStorage)
  db: null, idb: null,
  open() {
    if (this.idb !== null) return Promise.resolve(this.idb);
    return new Promise((res) => {
      try {
        const rq = indexedDB.open('dominion', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('saves');
        rq.onsuccess = () => { this.db = rq.result; this.idb = true; res(true); };
        rq.onerror = () => { this.idb = false; res(false); };
      } catch (e) { this.idb = false; res(false); }
    });
  },
  async put(id, data) {
    if (await this.open()) {
      return new Promise((res, rej) => { const tx = this.db.transaction('saves', 'readwrite'); tx.objectStore('saves').put(data, id); tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
    }
    localStorage.setItem('dominion.save.' + id, JSON.stringify(data));
  },
  async get(id) {
    if (await this.open()) {
      return new Promise((res, rej) => { const rq = this.db.transaction('saves').objectStore('saves').get(id); rq.onsuccess = () => res(rq.result || null); rq.onerror = () => rej(rq.error); });
    }
    const raw = localStorage.getItem('dominion.save.' + id); return raw ? JSON.parse(raw) : null;
  },
  async del(id) {
    if (await this.open()) {
      await new Promise((res) => { const tx = this.db.transaction('saves', 'readwrite'); tx.objectStore('saves').delete(id); tx.oncomplete = () => res(); tx.onerror = () => res(); });
    } else localStorage.removeItem('dominion.save.' + id);
    const m = this.metas(); delete m[id]; this.writeMetas(m);
  },
  metas() { try { return JSON.parse(localStorage.getItem(this.META_KEY) || '{}'); } catch (e) { return {}; } },
  writeMetas(m) { localStorage.setItem(this.META_KEY, JSON.stringify(m)); },
  list() { return Object.values(this.metas()).sort((a, b) => (a.id === this.AUTO ? -1 : b.id === this.AUTO ? 1 : b.savedAt - a.savedAt)); },
  rename(id, name) { const m = this.metas(); if (m[id]) { m[id].name = String(name).slice(0, 40); this.writeMetas(m); } },

  // ---------------------------------------------------------------- save / load
  meta(id, name) {
    const S = G.S, P = S.C[S.player];
    return { id, name: name || P.name, era: G.eraId, eraName: G.E.name, country: P.name, color: P.color,
      savedAt: Date.now(), world: Math.round(G.worldShare(S.player) * 1000) / 10, time: Math.round(S.time), version: this.VERSION };
  },
  async save(id, name) {
    if (!G.S) return null;
    id = id || 'slot-' + Date.now();
    const m = this.metas(), meta = this.meta(id, name || (m[id] && m[id].name));
    if (id === this.AUTO) meta.name = 'Autosave';
    await this.put(id, { meta, state: this.serialize() });
    m[id] = meta; this.writeMetas(m);
    return meta;
  },
  async load(id) {
    const file = await this.get(id);
    if (!file || !file.state) return false;
    await this.restore(file.state);
    return true;
  },
  restore(state) {
    return new Promise((res) => Main.loadEra(state.era, () => { G.prepareEra(state.era); this.deserialize(state); Main.resume(); res(); }));
  },

  // ---------------------------------------------------------------- export / import
  async exportFile(id) {
    const file = await this.get(id); if (!file) return;
    const blob = new Blob([JSON.stringify({ format: 'dominion-save', ...file })], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `dominion-${file.meta.country.replace(/[^\w]+/g, '-')}-${new Date(file.meta.savedAt).toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  },
  async importText(text) {
    const f = JSON.parse(text);
    if (!f || f.format !== 'dominion-save' || !f.state || typeof f.meta !== 'object' || !f.meta ||
      typeof f.state.era !== 'string' || !Object.prototype.hasOwnProperty.call(ERAS, f.state.era) ||
      !Array.isArray(f.state.C) || !Array.isArray(f.state.routes) || !Array.isArray(f.state.owner)) throw new Error('not a Dominion save');
    const id = 'slot-' + Date.now(), meta = this.cleanMeta(f.meta, id, f.state.era);
    await this.put(id, { meta, state: f.state });
    const m = this.metas(); m[id] = meta; this.writeMetas(m);
    return meta;
  },

  // ---------------------------------------------------------------- state <-> plain JSON
  rle(a) { const out = []; let v = a[0], n = 0; for (let i = 0; i < a.length; i++) { if (a[i] === v) n++; else { out.push(v, n); v = a[i]; n = 1; } } out.push(v, n); return out; },
  unrle(r, len) { const a = new Int16Array(len); let k = 0; for (let i = 0; i < r.length; i += 2) { a.fill(r[i], k, k + r[i + 1]); k += r[i + 1]; } return a; },
  serialize() {
    const S = G.S, routeId = new Map(S.routes.map((r, i) => [r, i]));
    const enc = (v, top) => {
      if (v === null || typeof v !== 'object') return v;
      if (!top && routeId.has(v)) return { __route: routeId.get(v) };
      if (ArrayBuffer.isView(v)) return { __ta: v.constructor.name, a: Array.from(v) };
      if (Array.isArray(v)) return v.map((x) => enc(x));
      if (v instanceof Map) return { __map: [...v].map(([k, x]) => [k, enc(x)]) };
      if (v instanceof Set) return { __set: [...v].map((x) => enc(x)) };
      const o = {};
      for (const k of Object.keys(v)) if (!this.SKIP.has(k) && typeof v[k] !== 'function') o[k] = enc(v[k]);
      return o;
    };
    const st = { v: this.VERSION, era: G.eraId };
    for (const k of Object.keys(S)) {
      if (k === 'C' || k === 'owner' || k === 'D' || k === 'pending' || k === 'routes' || k === 'searches' || k === 'bAt') continue;
      st[k] = enc(S[k]);
    }
    st.routes = S.routes.map((r) => enc(r, true));
    st.ships = S.ships.map((s) => { const o = enc(s); if (s.route && (s.path === s.route.path || s.path === s.route.rail)) delete o.path; return o; });
    st.C = S.C.map((c) => { if (!c) return null; const o = {}; for (const k of Object.keys(c)) if (!this.COUNTRY_DERIVED.includes(k)) o[k] = enc(c[k]); return o; });
    st.owner = this.rle(S.owner);
    return st;
  },
  deserialize(st) {
    const routes = [];
    const dec = (v) => {
      if (v === null || typeof v !== 'object') return v;
      if (Array.isArray(v)) return v.map(dec);
      if ('__route' in v) { const i = v.__route; return Number.isInteger(i) && i >= 0 && i < routes.length ? routes[i] : null; }
      if ('__ta' in v) { const T = Object.prototype.hasOwnProperty.call(this.TYPED, v.__ta) ? this.TYPED[v.__ta] : Int32Array; return new T(Array.isArray(v.a) ? v.a : []); }
      if ('__map' in v) return new Map((Array.isArray(v.__map) ? v.__map : []).map(([k, x]) => [k, dec(x)]));
      if ('__set' in v) return new Set((Array.isArray(v.__set) ? v.__set : []).map(dec));
      const o = {}; for (const k of Object.keys(v)) if (!this.BAD_KEYS.has(k)) o[k] = dec(v[k]); return o;
    };
    for (const r of st.routes) routes.push(dec(r));
    const S = {};
    for (const k of Object.keys(st)) if (!['v', 'era', 'routes', 'C', 'owner'].includes(k)) S[k] = dec(st[k]);
    S.routes = routes; S.pending = []; S.searches = 1;
    S.D = CONFIG.difficulty[S.diffId] || CONFIG.difficulty.easy;
    S.owner = this.unrle(st.owner, G.g.N);
    // Names and colours always come from the era's own catalog, never from the file, because the UI draws them as HTML.
    S.C = st.C.map((c) => {
      if (!c) return null;
      const x = G.cat[c.k];
      if (!Number.isInteger(c.k) || !x) throw new Error('bad country in save');
      return Object.assign(dec(c), { name: x.name, color: x.color, rgb: x.rgb, id: x.id, border: new Set(), coast: new Set(), coastArr: [], tiles: 0, weight: 0, sx: 0, sy: 0, farW: 0, away: 0, fx: {}, label: { c: c.capital, size: 0 } });
    });
    const B = CONFIG.buildings, types = G.BTYPES;
    S.buildings = (Array.isArray(S.buildings) ? S.buildings : []).filter((b) => b && types.includes(b.type) && Number.isInteger(b.cell) && b.cell >= 0 && b.cell < G.g.N);
    for (const b of S.buildings) b.level = U.clamp(Math.round(this.num(b.level, 1)), 1, B.maxLevel);
    // Drop ships a file can't back up: unknown kind, missing owner, no route or path to sail.
    const okOwner = (o) => Number.isInteger(o) && S.C[o];
    S.ships = (Array.isArray(S.ships) ? S.ships : []).filter((s) => {
      if (!s || !['boat', 'trade', 'train', 'war'].includes(s.kind) || !okOwner(s.owner)) return false;
      if (s.route && !s.path) s.path = s.kind === 'train' ? s.route.rail : s.route.path;
      s.scan = 0;
      return s.kind === 'war' ? Number.isFinite(s.x) && Number.isFinite(s.y) : Array.isArray(s.path) && s.path.length > 0;
    });
    G.S = S;
    G.rebuildDerived();
  },
};

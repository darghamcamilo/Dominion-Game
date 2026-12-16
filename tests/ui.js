// UI smoke test without a real browser: loads index.html in jsdom with a stub canvas, then clicks through
// main menu -> New Game -> every era -> Start, plays a few game minutes, taps, double taps, presses every round-menu action,
// opens the tech, build and settings panels, unlocks a war tech and places a city by tapping.
// Needs jsdom: `npm install jsdom` somewhere on NODE_PATH. Usage: node tests/ui.js
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');
const errors = [];

// 2D context stub: every method is a no-op, image data is real.
const ctx2d = () => new Proxy({}, {
  get(t, k) {
    if (k in t) return t[k];
    if (k === 'createImageData') return (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
    if (k === 'getImageData') return (x, y, w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) });
    if (k === 'measureText') return (s) => ({ width: String(s).length * 7 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => ({ addColorStop() {}, setTransform() {} });
    if (k === 'canvas') return {};
    return () => {};
  },
  set(t, k, v) { t[k] = v; return true; },
});

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
const dom = new JSDOM(html, { url: 'http://localhost/', pretendToBeVisual: true, runScripts: 'outside-only' });
const w = dom.window;
w.HTMLCanvasElement.prototype.getContext = function () { return this._c || (this._c = ctx2d()); };
w.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 1280, height: 800, right: 1280, bottom: 800 });
w.Path2D = class { moveTo() {} lineTo() {} closePath() {} quadraticCurveTo() {} bezierCurveTo() {} arc() {} rect() {} addPath() {} ellipse() {} };
w.DOMMatrix = class { constructor() { this.a = 1; this.d = 1; } scale() { return this; } translate() { return this; } multiply() { return this; } };
let rafQ = [];
w.requestAnimationFrame = (f) => rafQ.push(f);
w.addEventListener('error', (e) => errors.push(e.message));
const origErr = w.console.error; w.console.error = (...a) => { errors.push(a.join(' ')); };

const vctx = dom.getInternalVMContext();
const run = (file) => { try { vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), vctx, { filename: file }); } catch (e) { errors.push(file + ': ' + e.stack); } };
const scripts = [...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
scripts.forEach(run);
// Era maps load by <script> tag at runtime; load them all up front instead.
for (const id of w.eval('ERA_ORDER')) run('data/eras/' + id + '.js');

let now = 0;
const frames = (n, ms = 16) => {
  for (let i = 0; i < n; i++) {
    now += ms; const q = rafQ; rafQ = [];
    for (const f of q) { try { f(now); } catch (e) { errors.push('frame: ' + e.stack); } }
  }
};
w.performance.now = () => now;
const click = (sel, arg) => {
  const el = (arg != null && w.document.querySelector(`[data-act="${sel}"][data-arg="${arg}"]`)) || w.document.querySelector(`[data-act="${sel}"]`);
  if (!el) { errors.push(`no button ${sel} ${arg ?? ''}`); return; }
  el.dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
};
const ev = (s) => vm.runInContext(s, vctx);

w.document.dispatchEvent(new w.Event('DOMContentLoaded'));
w.dispatchEvent(new w.Event('DOMContentLoaded'));
frames(5);
if (!w.document.querySelector('[data-act="newGame"]')) errors.push('main menu did not show');
click('newGame'); frames(3);

for (const era of ev('ERA_ORDER')) {
  const before = errors.length;
  click('era', era); frames(3);
  if (ev('G.eraId') !== era) errors.push(era + ': era did not switch');
  click('diff', 'easy'); click('ais', '20');
  click('start'); frames(3);
  if (ev('Main.mode') !== 'game') errors.push(era + ': game did not start');
  // play 3 game minutes at 4x with auto attack, through the real frame loop
  click('speed', '4'); click('auto');
  frames(Math.ceil(3 * 60 * 1000 / 4 / 100), 100);
  // tap own land and a neighbour, double tap the neighbour and press every round-menu button it offers
  const P = ev('G.S.C[G.S.player]');
  const nb = ev(`(() => { for (const [o] of G.contacts(G.S.player)) if (o > 0) return o; return 0; })()`);
  ev(`UI.tap(G.S.C[G.S.player].capital, 400, 300)`);
  if (!w.document.querySelector('#tag:not(.hidden)')) errors.push(era + ': tap did not show the tag');
  if (nb) {
    ev(`UI.tap(G.S.C[${nb}].capital, 400, 300)`);
    const seen = new Set();
    for (let round = 0; round < 6; round++) {
      if (!ev(`G.S.C[${nb}].alive`)) break;
      ev(`UI.doubleTap(G.nearestCell(G.S.C[${nb}].capital, (c) => G.S.owner[c] === ${nb}, 50), 400, 300)`);
      const acts = [...w.document.querySelectorAll('#radial [data-act]')].map((b) => b.dataset.act);
      if (!acts.length) { if (round === 0) errors.push(era + ': double tap menu empty'); break; }
      const next = acts.find((a) => !seen.has(a)) || acts[0];
      seen.add(next); click(next, nb); frames(20, 100);
      if (next === 'r-war') { const ok = w.document.querySelector('#radial [data-act="r-warok"]'); if (ok) { click('r-warok', nb); frames(5, 100); } }
    }
    if (!seen.size) errors.push(era + ': no round-menu action pressed');
  }
  ev(`G.S.C[G.S.player].gold += 1e6`);
  // panels: tech (a tech and a war unlock), settings menu, build (place a city by tapping own land, then a warship on water)
  click('panel', 'tech'); frames(2); click('buyTech', '0'); click('buyWarTech', 'drones'); frames(2);
  if (!ev(`!!G.S.C[G.S.player].warTech && G.S.C[G.S.player].warTech.drones`)) errors.push(era + ': war tech unlock failed');
  click('panel', 'tech'); frames(2);
  click('pop', 'menu'); frames(3, 100); ev('UI.closePop()');
  click('panel', 'build'); frames(2);
  const nb0 = ev(`G.owned(G.S.player, 'city').length`);
  click('place', 'city');
  ev(`(() => { const c = G.nearestCell(G.S.C[G.S.player].capital, (x) => G.canBuild(G.S.player, 'city', x).ok, 120); const [x, y] = MapView.cellScreen(c); UI.tapHit(MapView.hitTest(x, y), x, y); })()`);
  if (ev(`G.owned(G.S.player, 'city').length`) !== nb0 + 1) errors.push(era + ': placing a city by tap failed ' + ev(`JSON.stringify({ placing: UI.placing, c: G.nearestCell(G.S.C[G.S.player].capital, (x) => G.canBuild(G.S.player, 'city', x).ok, 120), hit: (() => { const c = G.nearestCell(G.S.C[G.S.player].capital, (x) => G.canBuild(G.S.player, 'city', x).ok, 120); const [x, y] = MapView.cellScreen(c); const h = MapView.hitTest(x, y); return [x, y, h.kind, h.cell, h.owner]; })() })`));
  click('panel', 'build'); frames(30, 100);
  for (const b of [...w.document.querySelectorAll('[data-act="offerYes"]')]) click('offerYes', b.dataset.arg);
  frames(30, 100);
  const s = ev(`({ alive: G.S.C[G.S.player].alive, tiles: G.S.C[G.S.player].tiles, t: Math.round(G.S.time), troops: document.getElementById('tb-troops').textContent, world: document.getElementById('tb-world').textContent })`);
  console.log(`${era.padEnd(9)} ${P.name}: ${s.alive ? 'alive' : 'DEAD'}, ${s.tiles} tiles after ${s.t}s, top bar troops ${s.troops} world ${s.world}, ${errors.length - before} errors`);
  click('pop', 'menu'); frames(2); click('quit'); frames(3); click('newGame'); frames(3);
}
// Saves: a normal save loads back, and a crafted import can't run code, pollute built-ins or inject markup.
(async () => {
  click('start'); frames(50, 100);
  const tiles = ev('G.S.C[G.S.player].tiles'), n = ev('G.S.C.length');
  const m = await ev('Save.save(null)');
  await ev(`Save.load(${JSON.stringify(m.id)})`); frames(3);
  if (ev('G.S.C[G.S.player].tiles') !== tiles || ev('G.S.C.length') !== n) errors.push('save: round trip changed the game');
  const f = { format: 'dominion-save', ...(await ev(`Save.get(${JSON.stringify(m.id)})`)) };
  const bad = '"><img src=x onerror="window.__pwn=1">';
  f.meta = { ...f.meta, color: 'red' + bad, world: bad, eraName: bad, id: bad };
  f.state.C[1] = { ...f.state.C[1], name: bad, color: bad };
  f.state.ships = f.state.ships.concat([{ kind: 'boat', route: { __route: '__proto__' }, polluted: 1 }]);
  f.state.trap = { __ta: 'Function', a: ['window.__pwn = 2'] };
  f.state.obj = JSON.parse('{"__proto__": {"polluted": 1}}');
  const im = await ev(`Save.importText(${JSON.stringify(JSON.stringify(f))})`);
  await ev(`Save.load(${JSON.stringify(im.id)})`); frames(3);
  ev('UI.renderSaves()');
  const html = w.document.body.innerHTML;
  if (ev('typeof window.__pwn') !== 'undefined') errors.push('save: imported file ran code');
  if (ev('[].polluted !== undefined || ({}).polluted !== undefined')) errors.push('save: imported file polluted built-ins');
  const inj = [...w.document.querySelectorAll('[onerror], .saves img')];
  if (inj.length) errors.push('save: imported metadata injected markup: ' + inj.map((e) => e.outerHTML.slice(0, 120)).join(' | '));
  if (ev('G.S.C[1].name') === bad || ev('G.S.C[1].color') === bad) errors.push('save: imported country name or colour kept');
  if (!(ev('G.S.trap') instanceof w.Int32Array) && ev('G.S.trap && G.S.trap.constructor.name') !== 'Int32Array') errors.push('save: __ta not limited to typed arrays');
  frames(20, 100);
  if (errors.length) { console.log('\nERRORS:\n' + [...new Set(errors)].join('\n')); process.exit(1); }
  console.log('UI smoke test passed, saves included.');
})().catch((e) => { console.log('ERROR: ' + e.stack); process.exit(1); });

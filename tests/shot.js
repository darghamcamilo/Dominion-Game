// Headless screenshots of the map canvas, drawn for real with @napi-rs/canvas (Skia) inside jsdom.
// HTML panels are not drawn; this checks the map renderer only.
// Needs jsdom and @napi-rs/canvas on NODE_PATH. Usage: node tests/shot.js <outdir> [era] [w] [h]
const fs = require('fs'), path = require('path'), vm = require('vm');
const { JSDOM } = require('jsdom');
const NC = require('@napi-rs/canvas');
const root = path.join(__dirname, '..');
const out = process.argv[2] || '/tmp/shots', ERA = process.argv[3] || 'ww2', W = +(process.argv[4] || 1280), H = +(process.argv[5] || 800);
fs.mkdirSync(out, { recursive: true });
const fontDir = process.env.FONT_DIR;
if (fontDir) for (const f of fs.readdirSync(fontDir, { recursive: true })) {
  const m = /^(?:.*\/)?(fredoka|cinzel)-latin-(\d+)-normal\.woff2$/.exec(f); if (m) NC.GlobalFonts.registerFromPath(path.join(fontDir, f), m[1] === 'fredoka' ? 'Fredoka' : 'Cinzel');
}
const errors = [];
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
const dom = new JSDOM(html, { url: 'http://localhost/?' + (process.env.QS || ''), pretendToBeVisual: true, runScripts: 'outside-only' });
const w = dom.window;
const real = (x) => (x && x.__el ? x.__nc() : x);
const CP = w.HTMLCanvasElement.prototype;
for (const dim of ['width', 'height']) Object.defineProperty(CP, dim, {
  get() { return this['_' + dim] ?? (dim === 'width' ? 300 : 150); },
  set(v) { this['_' + dim] = Math.max(1, v | 0); if (this._nc) { this._nc[dim] = this['_' + dim]; } },
});
CP.__el = true;
CP.__nc = function () { return this._nc || (this._nc = NC.createCanvas(this.width, this.height)); };
CP.getContext = function (type) {
  if (type !== '2d') return null;
  if (this._ctx) return this._ctx;
  const c = this.__nc().getContext('2d'), el = this;
  return (this._ctx = new Proxy(c, {
    get(t, k) {
      if (k === 'canvas') return el;
      const v = t[k];
      if (typeof v !== 'function') return v;
      if (k === 'drawImage' || k === 'createPattern') return (...a) => v.apply(t, a.map(real));
      return v.bind(t);
    },
    set(t, k, v) { t[k] = v; return true; },
  }));
};
CP.toDataURL = function () { return 'data:,'; };
w.HTMLElement.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H, right: W, bottom: H });
w.Path2D = NC.Path2D; w.DOMMatrix = NC.DOMMatrix; w.ImageData = NC.ImageData;
let rafQ = [], now = 0;
w.requestAnimationFrame = (f) => rafQ.push(f);
w.performance.now = () => now;
w.addEventListener('error', (e) => errors.push(e.message));
w.console.error = (...a) => errors.push(a.join(' '));
const vctx = dom.getInternalVMContext();
const run = (file) => { try { vm.runInContext(fs.readFileSync(path.join(root, file), 'utf8'), vctx, { filename: file }); } catch (e) { errors.push(file + ': ' + e.stack); } };
[...fs.readFileSync(path.join(root, 'index.html'), 'utf8').matchAll(/<script src="([^"]+)"><\/script>/g)].forEach((m) => run(m[1]));
const ev = (s) => vm.runInContext(s, vctx);
for (const id of ev('ERA_ORDER')) run('data/eras/' + id + '.js');
const frames = (n, ms = 16) => { for (let i = 0; i < n; i++) { now += ms; const q = rafQ; rafQ = []; for (const f of q) { try { f(now); } catch (e) { errors.push('frame: ' + e.stack); } } } };
const click = (sel, arg) => { const el = (arg != null && w.document.querySelector(`[data-act="${sel}"][data-arg="${arg}"]`)) || w.document.querySelector(`[data-act="${sel}"]`); if (el) el.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); else errors.push('no button ' + sel); };
w.document.dispatchEvent(new w.Event('DOMContentLoaded')); w.dispatchEvent(new w.Event('DOMContentLoaded'));
frames(5); click('newGame'); frames(3); click('era', ERA); frames(3); click('diff', 'easy'); click('ais', '20');
if (process.env.PICK) ev(`UI.pickCountry && UI.pickCountry(${process.env.PICK})`);
click('start'); frames(3); click('speed', '4'); click('auto');
const mins = +(process.env.MINS || 4); frames(Math.ceil(mins * 60 * 1000 / 4 / 100), 100);
click('speed', '0'); frames(2);
const save = (name) => {
  ev('MapView.dirty = true; MapView.draw()');
  const nc = w.document.getElementById('map').__nc();
  fs.writeFileSync(path.join(out, name + '.png'), nc.toBuffer('image/png'));
};
const t0 = Date.now();
ev('MapView.home(); MapView.goal = null'); frames(2); save(ERA + '-1-world');
const tWorld = Date.now() - t0;
ev('MapView.centerOnCell(G.S.C[G.S.player].capital, 4); MapView.view = {...MapView.goal}; MapView.goal = null'); frames(2); save(ERA + '-2-country');
ev('MapView.centerOnCell(G.S.C[G.S.player].capital, 18); MapView.view = {...MapView.goal}; MapView.goal = null'); frames(2); save(ERA + '-3-city');
// frame cost after caches are warm
let t1 = Date.now(); for (let i = 0; i < 10; i++) { now += 16; ev('MapView.dirty = true; MapView.draw()'); } const per = (Date.now() - t1) / 10;
console.log(JSON.stringify({ era: ERA, player: ev('G.S.C[G.S.player].name'), firstWorldMs: tWorld, frameMs: per, errors: errors.slice(0, 5) }));

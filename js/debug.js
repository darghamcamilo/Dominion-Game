// Hidden input debug overlay. Press D (in game or on the menus) to show or hide it.
// Logs every tap, double tap, long press and right click with its screen point and what the hit test found.
const Debug = {
  on: false, events: [],
  log(kind, x, y, hit) {
    const t = (performance.now() / 1000).toFixed(2);
    let what = hit.kind;
    if (hit.ship) what = `ship ${hit.ship.kind} of ${this.name(hit.ship.owner)}`;
    else if (hit.building) what = `building ${hit.building.type} L${hit.building.level} of ${this.name(hit.building.owner)}`;
    else if (hit.kind === 'land') what = hit.owner > 0 ? `land of ${this.name(hit.owner)}` : 'empty land';
    const e = { t, kind, x: Math.round(x), y: Math.round(y), cell: hit.cell, what };
    this.events.push(e);
    if (this.events.length > 200) this.events.shift();
    if (this.on) this.render();
  },
  name(i) { return typeof G !== 'undefined' && G.S && G.S.C[i] ? G.S.C[i].name : (i === 0 ? 'nobody' : '?'); },
  toggle() {
    this.on = !this.on;
    let el = document.getElementById('debug');
    if (!el) { el = document.createElement('div'); el.id = 'debug'; document.body.appendChild(el); }
    el.classList.toggle('hidden', !this.on);
    if (this.on) this.render();
  },
  render() {
    const el = document.getElementById('debug'); if (!el) return;
    const rows = this.events.slice(-18).reverse().map((e) =>
      `<div class="dbg-${e.kind}"><b>${e.kind.toUpperCase()}</b> ${e.t}s (${e.x},${e.y}) cell ${e.cell} → ${e.what.replace(/[<>&]/g, '')}</div>`).join('');
    el.innerHTML = `<div class="dbg-h">INPUT DEBUG (D to hide) · taps ${this.count('tap')} · doubles ${this.count('double')} · long ${this.count('long')} · right ${this.count('right')}</div>${rows}`;
  },
  count(k) { return this.events.filter((e) => e.kind === k).length; },
};
document.addEventListener('keydown', (e) => {
  if (e.target.matches && e.target.matches('input, textarea')) return;
  if (e.key === 'd' || e.key === 'D') Debug.toggle();
});

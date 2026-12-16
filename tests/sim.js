// Headless simulation: loads the game rules in Node (no browser) and plays scripted games.
// Usage: node tests/sim.js [era|all] [minutes] [difficulty] [aiCount]
// Prints, per era, whether the player survived, land share, and how much gold sat unspent over time.
const fs = require('fs'), path = require('path'), vm = require('vm');
const root = path.join(__dirname, '..');
const ctx = { console, Math, Date, performance: { now: () => Date.now() } };
ctx.window = ctx; ctx.globalThis = ctx;
vm.createContext(ctx);
const load = (f) => vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), ctx, { filename: f });
['js/config.js', 'data/eras.js', 'js/util.js', 'js/grid.js', 'js/terrain.js', 'js/game.js', 'js/buildings.js', 'js/navy.js', 'js/warfare.js', 'js/ai.js'].forEach(load);

const [eraArg = 'all', minArg = '20', diff = 'easy', aiArg = '20'] = process.argv.slice(2);
const eras = eraArg === 'all' ? vm.runInContext('ERA_ORDER', ctx) : [eraArg];
let failed = 0;
for (const era of eras) {
  load('data/eras/' + era + '.js');
  const r = vm.runInContext(`(() => {
    const t0 = Date.now();
    G.prepareEra(${JSON.stringify(era)});
    // a mid-sized country: the median of the 20 biggest
    const big = G.cat.filter((x) => x.cells > 0).sort((a, b) => b.weight - a.weight);
    const pick = big[Math.min(big.length - 1, 12)];
    G.newGame({ player: pick.k, aiCount: ${+aiArg}, difficulty: ${JSON.stringify(diff)} });
    const S = G.S, P = S.C[S.player];
    P.autoAttack = true; S.share = 0.4;
    const log = []; let worst = 0, spent = 0;
    const ticks = ${+minArg} * 600;
    for (let t = 0; t < ticks && !(S.gameOver && !S.gameOver.watch); t++) {
      const a = Date.now(); G.tick(); worst = Math.max(worst, Date.now() - a);
      for (const p of S.proposals) G.answer(p.id, p.kind !== 'peace' || P.troops < G.maxTroops(P) * 0.3);
      if (t % 20 === 0 && P.alive) {
        // scripted player: buy the cheapest tech, then warships, pick fights it can win (ground push) and annex at 100%
        const g0 = P.gold;
        for (let k = 0; k < CONFIG.tech.length; k++) if (!P.techs[k] && P.gold >= G.techCost(P, k)) G.buyTech(P.i, k);
        if (P.coast.size && P.gold > G.warshipCost(P) * 2) G.buildWarship(P.i);
        spent += g0 - P.gold;
        if (S.time > 120 && !G.atWar(P.i).length && P.troops > G.maxTroops(P) * 0.6) {
          let best = null, bs = 0;
          for (const [o] of G.contacts(P.i)) if (o > 0) { const s = P.troops / Math.max(1, S.C[o].troops); if (s > bs && s > 1.5 && !G.rel(P.i, o).ally) { bs = s; best = o; } }
          if (best) G.setMethod(P.i, best, 'ground', true); // declares war and pushes at their capital
        }
        // a country can only be taken by Annex at 100% control
        for (const e of G.atWar(P.i)) if (G.canAnnex(P.i, e)) G.annexWar(P.i, e);
      }
      if (t % 3000 === 0 && t) log.push(Math.round(S.time / 60) + 'm:' + U.num(P.gold) + 'g(+' + Math.round(P.goldRate) + '/s)/' + Math.round(100 * P.tiles / G.landTotal) + '%');
    }
    return { name: P.name, alive: P.alive, over: S.gameOver && S.gameOver.text, share: Math.round(100 * P.tiles / G.landTotal),
      gold: Math.round(P.gold), spent: Math.round(spent), techs: P.techs.filter(Boolean).length, ships: P.warships,
      minutes: Math.round(S.time / 60), worst, ms: Date.now() - t0, log: log.join(' ') };
  })()`, ctx);
  if (!r.alive) failed++;
  console.log(`${era.padEnd(9)} ${r.name} | ${r.alive ? 'alive' : 'DEAD'} ${r.share}% at ${r.minutes}m | gold left ${r.gold}, spent ${r.spent}, techs ${r.techs}/8, warships ${r.ships} | worst tick ${r.worst}ms | ${r.over || ''}`);
  console.log('          ' + r.log);
}
process.exit(failed ? 1 : 0);

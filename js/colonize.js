// Colonization of unclaimed land (tribal lands, empty frontiers): pay, wait, maybe fail against native resistance.
(function () {
  Object.assign(G, {
    colonizeCost(rid) { return CONFIG.colonize.costPerKkm2 * this.R[rid].area / 1000 * this.S.eraScale; },
    canColonize(cid, rid) {
      const r = this.S.regions[rid], C = this.c(cid);
      if (!r || r.owner) return { ok: false, why: 'Already claimed.' };
      if (this.S.colonizing.some((x) => x.rid === rid)) return { ok: false, why: 'Someone is already settling it.' };
      if (this.S.colonizing.filter((x) => x.c === cid).length >= 2) return { ok: false, why: 'Two expeditions at a time.' };
      const byLand = this.R[rid].adj.some((a) => this.S.regions[a] && this.S.regions[a].owner === cid);
      const zones = this.zonesOf(cid);
      const bySea = C.coastal && this.R[rid].zones.some((z) => zones.has(z) || (this.zonePath && this.zonePath([...zones], [z], [cid])));
      if (!byLand && !bySea) return { ok: false, why: 'Not reachable by land or sea.' };
      const cost = this.colonizeCost(rid);
      if (C.treasury < cost) return { ok: false, why: 'Costs ' + U.money(cost) + '.' };
      return { ok: true, cost, bySea: !byLand };
    },
    colonize(cid, rid) {
      const chk = this.canColonize(cid, rid); if (!chk.ok) return chk;
      this.c(cid).treasury -= chk.cost;
      this.S.colonizing.push({ c: cid, rid, days: CONFIG.colonize.days + (chk.bySea ? 60 : 0) });
      if (cid === this.S.player) this.log(`An expedition sets out to settle ${this.R[rid].name}.`, 'event', [cid]);
      return chk;
    },
  });
  G.register({
    daily(S) {
      for (const x of S.colonizing.slice()) {
        if (--x.days > 0) continue;
        S.colonizing.splice(S.colonizing.indexOf(x), 1);
        const C = G.c(x.c); if (!C || !C.alive || S.regions[x.rid].owner) continue;
        if (U.rng() < CONFIG.colonize.nativeResistance) {
          if (x.c === S.player) G.log(`Native resistance drove our settlers out of ${G.R[x.rid].name}.`, 'bad', [x.c]);
          continue;
        }
        G.transferRegion(x.rid, x.c, { integ: CONFIG.colonize.startIntegration });
        G.log(`${C.name} colonized ${G.R[x.rid].name}.`, x.c === S.player ? 'good' : 'world', [x.c]);
      }
    },
  });
  UI.unclaimedPanel = (rid) => {
    const reg = G.S.regions[rid], st = G.R[rid];
    const chk = G.canColonize(G.S.player, rid), going = G.S.colonizing.find((x) => x.rid === rid);
    return UI.section('Unclaimed land', UI.kv([['Region', U.esc(st.name)], ['People', U.pop(reg.pop)], ['Wealth', U.money(reg.gdp) + '/yr'], ['Area', U.num(st.area) + ' km²'], ['Settling cost', U.money(G.colonizeCost(rid))]]) +
      (going ? `<p class="hint">${U.esc(G.c(going.c).name)} is settling it: ${going.days} days left.</p>` :
        `<p class="hint">${chk.ok ? `Settlers need ${CONFIG.colonize.days + (chk.bySea ? 60 : 0)} days; ${Math.round(CONFIG.colonize.nativeResistance * 100)}% chance natives drive them off.` : U.esc(chk.why)}</p>${UI.btn('Send settlers', 'colonize', rid, { cls: 'wide primary', icon: 'tent', disabled: !chk.ok })}`), 'tent');
  };
  UI.on('colonize', (rid) => { const r = G.colonize(G.S.player, rid); UI.toast(r.ok ? 'Settlers are on their way.' : r.why, r.ok ? 'good' : 'bad'); });
})();

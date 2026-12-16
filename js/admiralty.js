// Admiralty UI: fleets (missions, movement orders on the map), shipyards, sea control and chokepoints.
(function () {
  const P = () => G.S.player;
  const shipLine = (ships) => G.SHIP_TYPES.filter((t) => ships[t] >= 0.5).map((t) => `${Math.round(ships[t])} ${U.esc(G.shipName(t).toLowerCase())}`).join(', ') || 'no ships';
  let moving = null;     // fleet id awaiting a destination click
  let zoneSel = null;    // sea zone picked on the map

  // ------------------------------------------------------------ map hooks
  UI.fleetClick = (f) => {
    MapView.selectedFleet = f; MapView.dirty = true;
    if (f.owner === P()) {
      moving = f.id;
      UI.active = 'navy'; UI.renderDock(); UI.renderPanel(true);
      UI.toast(`${f.name}: click a sea zone to send it there.`, 'info');
    } else {
      const c = G.c(f.owner), ships = {};
      for (const g of G.fleetsIn(f.zone)) if (g.owner === f.owner) for (const t in g.ships) ships[t] = (ships[t] || 0) + g.ships[t];
      UI.toast(`${c.name} in the ${G.zoneName(f.zone)}: ${shipLine(ships)}`, G.atWarWith(P(), f.owner) ? 'bad' : 'info');
    }
  };
  UI.mapClickOverride = (rid, zid) => {
    if (moving) {
      const f = G.S.fleets.find((x) => x.id === moving);
      let to = zid;
      if (rid && G.R[rid].zones.length) to = G.R[rid].zones.includes(zid) ? zid : G.R[rid].zones[0];
      if (!f) { moving = null; return false; }
      if (!to) { UI.toast('That region has no coast. Click the sea.', 'bad'); return true; }
      const r = G.moveFleet(f, to);
      UI.toast(r.ok ? `${f.name} sails for the ${G.zoneName(to)} (${r.days} days).` : r.why, r.ok ? 'good' : 'bad');
      if (r.ok) moving = null;
      G.computeZones(); UI.renderPanel(true); MapView.dirty = true;
      return true;
    }
    if (!rid && zid && MapView.mode === 'naval') {
      zoneSel = zid; UI.active = 'navy'; UI.renderDock(); UI.renderPanel(true);
      return true;
    }
    return false;
  };

  // ------------------------------------------------------------ actions
  const fleet = (id) => G.S.fleets.find((f) => f.id === id && f.owner === P());
  UI.on('fleetMove', (id) => { const f = fleet(id); if (!f) return; moving = id; MapView.selectedFleet = f; if (MapView.mode !== 'naval') { MapView.mode = 'naval'; UI.renderMapCtl(); } UI.toast(`Click a sea zone to send ${f.name}.`, 'info'); });
  UI.on('fleetCancelMove', () => { moving = null; });
  UI.on('fleetStop', (id) => { const f = fleet(id); if (f) f.move = null; });
  UI.on('fleetHome', (id) => { const f = fleet(id); if (!f) return; const h = G.retreatZone(f) || G.homeZone(P()); if (!h) return UI.toast('No free home port.', 'bad'); const r = G.moveFleet(f, h); UI.toast(r.ok ? `${f.name} returns to the ${G.zoneName(h)}.` : r.why, r.ok ? 'info' : 'bad'); });
  UI.on('fleetSplit', (id) => { const f = fleet(id); if (!f) return; const nf = G.splitFleet(f); UI.toast(nf ? `Formed ${nf.name}.` : 'Too few ships to split.', nf ? 'info' : 'bad'); G.computeZones(); });
  UI.on('fleetMerge', (id) => { const f = fleet(id); if (f) { G.mergeFleets(f); G.computeZones(); } });
  UI.on('fleetSelect', (id) => { const f = G.S.fleets.find((x) => x.id === id); if (!f) return; MapView.selectedFleet = f; const z = SEA_ZONES.zones.find((q) => q.id === f.zone); if (z && MapView.centerOn) MapView.centerOn(z.anchor[0], z.anchor[1]); MapView.dirty = true; });
  UI.on('fleetMission', (v, el) => { const f = fleet(el.dataset.fleet); if (f) { f.mission = v; G.computeZones(); } el.blur(); });
  UI.on('buildShip', (arg) => {
    const [t, n] = String(arg).split(':');
    const r = G.buildShip(G.P, t, +n || 1);
    UI.toast(r.ok ? `Laid down ${+n || 1} ${G.shipName(t).toLowerCase()}: ${U.money(r.cost)} over ${r.days} days.` : r.why, r.ok ? 'good' : 'bad');
  });
  UI.on('cancelShip', (i) => { G.cancelShip(G.P, +i); UI.toast('Order cancelled. Money already spent is gone.', 'info'); });
  UI.on('zoneClose', () => { zoneSel = null; });

  // ------------------------------------------------------------ country panel: their navy
  UI.extras.push((c) => {
    if (c.id === P()) return '';
    if (!c.coastal) return '';
    const ships = G.shipsOf(c.id), n = U.sum(Object.values(ships));
    const bl = G.blockadeShare(c.id);
    return UI.section('Navy', UI.kv([
      ['Ships', n >= 0.5 ? shipLine(ships) : 'none'],
      ['Naval power', `${Math.round(G.navyPower(c.id))} <span class="dim">vs yours ${Math.round(G.navyPower(P()))}</span>`],
      bl > 0.01 ? ['Blockaded', `<span class="neg">${U.pct(bl)} of ports</span>`] : null,
    ]), 'anchor');
  });

  // ------------------------------------------------------------ tab
  function fleetCard(f) {
    const C = G.P, others = G.S.fleets.filter((x) => x !== f && x.owner === f.owner && x.zone === f.zone && !x.move);
    const zc = G.zoneControl(f.zone);
    const where = f.move ? `Sailing to the ${U.esc(G.zoneName(f.move.to || f.move.path[f.move.path.length - 1]))} <span class="dim">(${G.zoneName(f.move.path[0])} in ${f.move.left}d)</span>` : `In the ${U.esc(G.zoneName(f.zone))}`;
    const battle = G.S.navalBattles[f.zone];
    const ctl = zc ? (zc.contested ? '<span class="tag warn">Contested</span>' : zc.owner ? (G.allied(zc.owner, P()) ? '<span class="tag good">Held by your side</span>' : G.atWarWith(zc.owner, P()) ? '<span class="tag bad">Enemy waters</span>' : `<span class="tag">${U.esc(G.c(zc.owner).name)} waters</span>`) : '') : '';
    return `<div class="front ${MapView.selectedFleet === f ? 'on' : ''}">
      <div class="row"><b>${Icons.svg('anchor', 14)} ${U.esc(f.name)}</b>${f.port ? '<span class="tag">In harbour</span>' : battle ? '<span class="tag bad">In battle</span>' : ''}${ctl}</div>
      <p class="hint">${where}</p>
      <p>${shipLine(f.ships)} <span class="dim">· power ${Math.round(G.shipPower(f.ships, C.fx, 'ctl'))}${f.ships.transport >= 0.5 ? ` · lifts ${U.troops(f.ships.transport * CONFIG.navy.transportCapacity * (1 + ((C.fx || {}).transportCap || 0)))}` : ''}</span></p>
      <label class="ctl"><span>Mission</span><select data-change="fleetMission" data-fleet="${f.id}">${Object.keys(G.MISSIONS).map((m) => `<option value="${m}" ${f.mission === m ? 'selected' : ''}>${G.MISSIONS[m].name}</option>`).join('')}</select></label>
      <p class="hint">${U.esc(G.MISSIONS[f.mission].desc)}</p>
      <div class="btnrow">
        ${moving === f.id ? UI.btn('Pick on map…', 'fleetCancelMove', null, { cls: 'sm primary', icon: 'pin', tip: 'Click a sea zone on the map. Click here to cancel.' }) : UI.btn('Move', 'fleetMove', f.id, { cls: 'sm', icon: 'pin' })}
        ${f.move ? UI.btn('Stop', 'fleetStop', f.id, { cls: 'sm ghost' }) : UI.btn('Home', 'fleetHome', f.id, { cls: 'sm ghost', icon: 'flag' })}
        ${UI.btn('Show', 'fleetSelect', f.id, { cls: 'sm ghost', icon: 'target' })}
        ${G.fleetSize(f) >= 2 ? UI.btn('Split', 'fleetSplit', f.id, { cls: 'sm ghost' }) : ''}
        ${others.length && !f.move ? UI.btn('Merge here', 'fleetMerge', f.id, { cls: 'sm ghost' }) : ''}
      </div></div>`;
  }

  function zoneCard(zid) {
    const zc = G.zoneControl(zid), fl = G.fleetsIn(zid), me = P();
    const rows = fl.map((f) => `<div class="row">${UI.countryLink(f.owner)}<small>${U.esc(f.name)}${f.mission === 'raid' ? ' (raiding)' : ''}</small><span class="dim">${shipLine(f.ships)}</span></div>`).join('') || '<p class="hint">No fleets here.</p>';
    const routes = G.S.trades.filter((t) => t.route.type === 'sea' && t.route.zones.includes(zid) && (t.a === me || t.b === me));
    const raid = G.raidPower(zid, me);
    return UI.section(U.esc(G.zoneName(zid)), UI.kv([
      ['Control', zc ? (zc.contested ? '<span class="warn">Contested</span>' : zc.owner ? UI.countryLink(zc.owner) : 'Nobody') : 'Nobody'],
      ['Your trade routes', routes.length ? routes.map((t) => UI.countryLink(t.a === me ? t.b : t.a)).join(' ') : 'none'],
      raid > 0 ? ['Enemy raiders', `<span class="neg">power ${Math.round(raid)}</span> <span class="dim">vs your escorts ${Math.round(G.escortPower(zid, me))}</span>`] : null,
    ]) + rows + `<div class="btnrow">${UI.btn('Close', 'zoneClose', null, { cls: 'sm ghost' })}</div>`, 'globe');
  }

  UI.tab({
    id: 'navy', order: 7, icon: 'anchor', label: 'Admiralty', short: 'Navy',
    badge() { return Object.values(G.S.navalBattles || {}).some((b) => b.owners.includes(P())) ? '!' : ''; },
    render() {
      const C = G.P, me = P();
      let html = '';
      if (zoneSel) html += zoneCard(zoneSel);
      if (!C.coastal) {
        html += UI.section('Landlocked', '<p class="hint">You have no coast, so no ports and no navy. Your sea trade depends on neighbours letting it through; alliances with coastal states protect it.</p>', 'anchor');
      } else {
        const ships = G.shipsOf(me), bl = G.blockadeShare(me);
        const b = C.lastBudget || G.budget(C);
        html += UI.section('Navy', UI.kv([
          ['Ships', shipLine(ships)],
          ['Naval power', Math.round(G.navyPower(me))],
          ['Troop lift', `${U.troops(G.overseasCap(me))} <span class="dim">(transports)</span>`],
          ['Upkeep', U.money((b.exp.navy || 0) * 365) + '/yr'],
          ['Ports blockaded', bl > 0.01 ? `<span class="neg">${U.pct(bl)}</span> <span class="dim">(−${U.money((b.exp.blockade || 0) * 365)}/yr)</span>` : '<span class="pos">none</span>'],
        ]) + (moving ? `<p class="hint warn">Click a sea zone on the map to give the order. ${UI.btn('Cancel', 'fleetCancelMove', null, { cls: 'sm ghost' })}</p>` : ''), 'anchor');
        const fl = G.fleetsOf(me);
        html += UI.section(`Fleets (${fl.length})`, fl.length ? fl.map(fleetCard).join('') : '<p class="hint">No fleets. Build ships below; they launch at your main port.</p>', 'ship');
        // shipyards
        const slots = G.shipSlots(C), q = C.shipQueue;
        let yard = `<p class="hint">${slots} slipway${slots > 1 ? 's' : ''} working at once; the cost is paid daily while a ship is on the slipway. Ships launch in the ${U.esc(G.zoneName(G.homeZone(me) || '') || 'nearest port')}.</p>`;
        yard += '<div class="ships">' + G.SHIP_TYPES.map((t) => {
          const d = CONFIG.ships[t], chk = G.canBuildShip(C, t), cost = G.shipCost(C, t);
          const role = { transport: `carries ${U.troops(CONFIG.navy.transportCapacity)} troops`, destroyer: 'escort, hunts subs', cruiser: 'line combat', submarine: 'raids convoys, hard to find', carrier: 'air cover for fleets and landings' }[t];
          return `<div class="row"><div><b>${U.esc(G.shipName(t))}</b><small class="dim"> ${t} · ${role}</small><br><small>atk ${d.attack} · def ${d.defense}${d.asw ? ' · asw ' + d.asw : ''} · ${U.money(cost)} · ${G.shipDays(C, t)}d · upkeep ${U.money(d.upkeep * G.S.eraScale * C.costFactor)}/yr</small></div>` +
            `${UI.btn('+1', 'buildShip', t + ':1', { cls: 'sm', disabled: !chk.ok, tip: chk.ok ? 'Build one' : chk.why })}${UI.btn('+5', 'buildShip', t + ':5', { cls: 'sm ghost', disabled: !chk.ok, tip: chk.ok ? 'Build five as one order' : chk.why })}</div>`;
        }).join('') + '</div>';
        if (q.length) yard += '<h4 class="list-h">On the slipways</h4>' + q.map((x, i) => `<div class="row"><span>${x.n} ${U.esc(G.shipName(x.type).toLowerCase())}</span>${i < slots ? UI.bar(x.total - x.days, x.total) : '<small class="dim">waiting</small>'}<small>${x.days}d</small>${UI.btn('✕', 'cancelShip', i, { cls: 'sm ghost', tip: 'Cancel' })}</div>`).join('');
        html += UI.section('Shipyards', yard, 'hourglass');
      }
      // naval battles involving you
      const nb = Object.entries(G.S.navalBattles || {}).filter(([, b]) => b.owners.includes(me) || b.owners.some((o) => G.allied(o, me)));
      if (nb.length) html += UI.section('Naval battles', nb.map(([z, b]) => `<div class="row"><b>${U.esc(G.zoneName(z))}</b><small>day ${G.S.day - b.start + 1}</small><span>${b.owners.map((o) => `${U.esc(G.c(o) ? G.c(o).name : o)} −${Math.round(b.loss[o] || 0)}`).join(' · ')}</span></div>`).join(''), 'swords');
      // chokepoints
      const cps = G.chokepoints();
      if (cps.length) html += UI.section('Chokepoints', cps.map((cp) => {
        const owners = G.chokeOwners(cp.id), closed = G.chokeClosedFor(cp.id, me);
        return `<div class="row"><b>${U.esc(cp.name)}</b><span>${owners.map((o) => UI.countryLink(o)).join(' ') || '<span class="dim">open water</span>'}</span>${closed ? '<span class="tag bad">Closed to you</span>' : '<span class="tag good">Open</span>'}</div>`;
      }).join('') + '<p class="hint">A strait closes to anyone its shore powers are at war with or embargo, unless that side occupies the shore. Sea routes then go the long way, or not at all.</p>', 'pin');
      html += '<p class="hint">Switch the map to <b>Naval</b> to see who holds each sea zone. Click a fleet to select it, then click a zone to send it.</p>';
      return html;
    },
  });
})();

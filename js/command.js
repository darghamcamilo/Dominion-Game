// Command: hands-on war control and the round menu.
//  - Arms: for every front you pick which weapons go in (cavalry or tanks, artillery, air power, naval guns,
//    drones, cyber). What you can pick depends on the era and your tech. Each one adds power and costs gold per day.
//  - Orders: double click enemy land to send your army at that exact region ("Attack here"), push more troops
//    into a front or pull them back, and switch to blitz or dig in, straight from the map.
//  - Round menu: double click, right click or long press anything on the map.
(function () {
  const P = () => G.S.player;
  const year = () => G.E.year + (G.S ? G.S.day / 365.25 : 0);

  // ------------------------------------------------------------------ arms
  const ARMS = {
    inf: { icon: 'users', atk: 1, def: 1, cost: 0, name: () => year() < 1500 ? 'Foot soldiers' : year() < 1860 ? 'Musket infantry' : year() < 1945 ? 'Riflemen' : 'Mechanised infantry',
      desc: 'The backbone of every army. Always in the fight.' },
    shock: { icon: 'bolt', atk: 1.18, def: 1.04, cost: 0.55, speed: 0.25, name: () => year() < 1916 ? (year() < 1500 ? 'Horse archers' : 'Cavalry') : 'Tanks',
      desc: 'Fast and hard-hitting. Best on the attack, the line moves faster.' },
    guns: { icon: 'target', atk: 1.1, def: 1.16, cost: 0.4, name: () => year() < 1450 ? 'Siege engines' : year() < 1860 ? 'Cannon' : year() < 1980 ? 'Artillery' : 'Rocket artillery',
      desc: 'Breaks fortifications and holds a line. Strong in defence.' },
    air: { icon: 'plane', atk: 1.14, def: 1.1, cost: 0.8, need: () => year() >= 1914, name: () => year() < 1950 ? 'Air force' : 'Jet air wing',
      desc: 'Bombs the enemy front and spots their moves. Lowers their morale.' },
    navy: { icon: 'anchor', atk: 1.12, def: 1.05, cost: 0.3, need: (id, enemy) => { const s = G.shipsOf(id); return G.c(id).coastal && G.c(enemy).coastal && (s.destroyer + s.cruiser + s.carrier) > 0; },
      name: () => 'Naval guns', desc: 'Your warships shell the enemy coast. Needs warships and a coastline.' },
    drones: { icon: 'pin', atk: 1.12, def: 1.06, cost: 0.5, need: (id) => year() >= 2005 || ((G.c(id).fx || {}).droneAtk || 0) > 0, name: () => year() < 1960 ? 'Rockets' : year() < 2000 ? 'Guided missiles' : 'Drones',
      desc: 'Cheap precision strikes. Enemy counter-drone tech weakens them.' },
    cyber: { icon: 'flask', atk: 1.04, def: 1.04, cost: 0.4, supplyHit: 3, need: (id) => year() >= 1990 || ((G.c(id).fx || {}).cyberAtk || 0) > 0, name: () => year() < 1960 ? 'Codebreakers' : year() < 1990 ? 'Spies and sabotage' : 'Cyber attack',
      desc: 'Hacks their logistics: the enemy front loses supply every day.' },
  };
  const ARM_ORDER = ['inf', 'shock', 'guns', 'air', 'navy', 'drones', 'cyber'];

  Object.assign(G, {
    ARMS, ARM_ORDER,
    armName(k) { return ARMS[k].name(); },
    armsAvailable(id, enemy) { return ARM_ORDER.filter((k) => !ARMS[k].need || ARMS[k].need(id, enemy)); },
    frontEnemy(f, id) { return f.x === id ? f.y : f.x; },
    armsOf(f, id) {
      f.arms = f.arms || {};
      if (!f.arms[id]) f.arms[id] = this.armsAvailable(id, this.frontEnemy(f, id));
      return f.arms[id];
    },
    armCost(f, id, k) { // gold per day for one arm on one front
      const C = this.c(id);
      return this.frontTroops(f, id) * CONFIG.war.supplyCostPer1kPerDay * 2.2 * ARMS[k].cost * C.costFactor * this.S.eraScale;
    },
    armsMult(f, id, role) {
      const enemy = this.frontEnemy(f, id), avail = new Set(this.armsAvailable(id, enemy));
      let m = 1;
      for (const k of this.armsOf(f, id)) {
        if (!avail.has(k)) continue;
        let v = role === 'inv' ? ARMS[k].atk : ARMS[k].def;
        if (k === 'drones') v = 1 + (v - 1) * (1 - 0.6 * Math.min(1, ((this.c(enemy).fx || {}).counterDrone || 0)));
        m *= v;
      }
      // a direct order from the commander: more pressure at one point
      if (f.focus && f.focus[id] && role === 'inv') m *= 1.1;
      return m;
    },
    setFocus(id, rid) {
      const owner = this.S.regions[rid] && this.S.regions[rid].owner;
      const f = owner && this.frontsOf(id).find((x) => this.frontEnemy(x, id) === owner);
      if (!f) return { ok: false, why: 'You have no front against ' + (owner ? this.c(owner).name : 'that land') + '.' };
      for (const x of this.frontsOf(id)) if (x.focus) delete x.focus[id];
      f.focus = f.focus || {}; f.focus[id] = rid;
      this._ordV = (this._ordV || 0) + 1; this._occDirty = true;
      f.strat[id] = f.strat[id] === 'defensive' || f.strat[id] === 'guerrilla' ? 'attrition' : f.strat[id];
      return { ok: true, f };
    },
    shiftShare(f, id, d) {
      f.auto[id] = false;
      f.share[id] = U.clamp((f.share[id] || 0) + d, 0, 0.95);
      const fs = this.frontsOf(id), sum = U.sum(fs, (x) => x.share[id]);
      if (sum > 0.95) for (const x of fs) if (x !== f) x.share[id] *= Math.max(0, 0.95 - f.share[id]) / Math.max(1e-6, sum - f.share[id]);
    },
  });

  // an ordered target falls first: the army fights its way to it instead of the nearest border land
  const baseOrder = G.regionOrder;
  G.regionOrder = function (soil, from, type) {
    const list = baseOrder.call(this, soil, from, type);
    const f = this.frontsOf(from).find((x) => x.focus && x.focus[from] && this.frontEnemy(x, from) === soil);
    const rid = f && f.focus[from], i = rid ? list.indexOf(rid) : -1;
    return i > 0 ? [rid, ...list.slice(0, i), ...list.slice(i + 1)] : list;
  };

  // every battle counts the weapons each side brought
  const basePower = G.sidePower;
  G.sidePower = function (f, id, role, enemy, soilId) {
    const r = basePower.call(this, f, id, role, enemy, soilId);
    const m = this.armsMult(f, id, role);
    if (m !== 1) { r.k.arms = m; r.p *= m; }
    return r;
  };
  const baseExplain = G.explain;
  G.explain = function (ki, kd, inv, def, soil) {
    let t = baseExplain.call(this, ki, kd, inv, def, soil) || '';
    if ((ki.arms || 1) > (kd.arms || 1) * 1.15) t += (t ? ' ' : '') + `${this.c(inv).name} brought heavier weapons.`;
    else if ((kd.arms || 1) > (ki.arms || 1) * 1.15) t += (t ? ' ' : '') + `${this.c(def).name} had the heavier weapons.`;
    return t;
  };

  G.register({
    preDaily(S) {
      for (const war of S.wars) for (const f of war.fronts) {
        for (const id of [f.x, f.y]) {
          const arms = G.armsOf(f, id), enemy = G.frontEnemy(f, id);
          if (arms.includes('cyber') && G.armsAvailable(id, enemy).includes('cyber')) f.supply[enemy] = Math.max(0, f.supply[enemy] - ARMS.cyber.supplyHit * 0.25);
          if (arms.includes('air') && G.armsAvailable(id, enemy).includes('air')) f.morale[enemy] = Math.max(0, f.morale[enemy] - 0.08);
        }
        // a front with a direct order fights twice as often
        const foc = f.focus && (f.focus[f.x] || f.focus[f.y]);
        if (foc) {
          const who = f.focus[f.x] ? f.x : f.y;
          const reg = S.regions[foc];
          if (!reg || reg.owner === who || (reg.occ && reg.occ.by === who && reg.occ.pct >= 90)) {
            delete f.focus[who];
            if (who === S.player && reg) UI.toast(`Your army took ${G.R[foc].name}.`, 'good');
            continue;
          }
          if ((S.day + f.id.length + 1) % CONFIG.war.battleEveryDays === 0) G.battle(war, f);
        }
      }
    },
    budget(c, b) {
      let cost = 0;
      for (const f of G.frontsOf(c.id)) for (const k of G.armsOf(f, c.id)) if (ARMS[k].cost) cost += G.armCost(f, c.id, k);
      if (cost > 0) b.exp.weapons = cost;
    },
  });

  // ------------------------------------------------------------------ UI: arms on the war room's front cards
  UI.on('toggleArm', (arg) => {
    const [fid, k] = arg.split(':');
    const f = findFront(fid); if (!f || k === 'inf') return;
    const a = G.armsOf(f, P()), i = a.indexOf(k);
    if (i >= 0) a.splice(i, 1); else a.push(k);
    UI.toast(`${G.armName(k)} ${i >= 0 ? 'pulled from' : 'sent to'} the ${G.c(G.frontEnemy(f, P())).name} front.`, i >= 0 ? 'info' : 'good');
    if (UI._armsModal === fid) armsModal(fid);
  });
  UI.on('openArms', (fid) => armsModal(fid));
  UI.armsBlock = (f) => {
    const me = P(), enemy = G.frontEnemy(f, me), avail = G.armsAvailable(me, enemy), on = G.armsOf(f, me);
    const chips = ARM_ORDER.map((k) => {
      const ok = avail.includes(k), sel = on.includes(k) && ok;
      const cost = ARMS[k].cost ? U.money(G.armCost(f, me, k)) + '/day' : 'free';
      return `<button class="arm ${sel ? 'on' : ''} ${ok ? '' : 'locked'}" ${ok && k !== 'inf' ? `data-act="toggleArm" data-arg="${f.id}:${k}"` : 'disabled'} title="${U.esc(G.armName(k) + ': ' + ARMS[k].desc + (ok ? ' Cost ' + cost : ' Not available yet.'))}">${Icons.svg(ARMS[k].icon, 18)}<span>${U.esc(G.armName(k))}</span></button>`;
    }).join('');
    const m = G.armsMult(f, me, 'inv'), md = G.armsMult(f, me, 'def');
    return `<div class="arms">${chips}</div><p class="hint">Weapons in this fight: attack ×${m.toFixed(2)}, defence ×${md.toFixed(2)}.${f.focus && f.focus[me] ? ` Ordered to take <b>${U.esc(G.R[f.focus[me]].name)}</b>.` : ''}</p>`;
  };
  function findFront(id) { for (const w of G.S.wars) for (const f of w.fronts) if (f.id === id) return f; return null; }
  function armsModal(fid) {
    const f = findFront(fid); if (!f) return;
    UI._armsModal = fid;
    const me = P(), enemy = G.frontEnemy(f, me), ea = G.armsOf(f, enemy).filter((k) => G.armsAvailable(enemy, me).includes(k));
    const recon = ((G.P.fx || {}).recon || 0) > 0 || G.armsOf(f, me).includes('air');
    UI.modal(`<h2>Weapons for the ${U.esc(G.c(enemy).name)} front</h2>
      <p class="sub">${U.troops(G.frontTroops(f, me))} ${G.E.troops} vs ${U.troops(G.frontTroops(f, enemy))}. Tap a weapon to send it in or pull it out.</p>
      ${UI.armsBlock(f)}
      <p class="hint">Enemy weapons: ${recon ? ea.map((k) => `<span class="tag bad">${U.esc(G.armName(k))}</span>`).join(' ') : '<i>unknown (send air power or research reconnaissance to see them)</i>'}</p>
      <div class="btnrow">${UI.btn('Done', 'closeArms', null, { cls: 'primary' })}</div>`, { pause: true, size: 'wide' });
  }
  UI.on('closeArms', () => { UI._armsModal = null; UI.closeModal(); });

  // ------------------------------------------------------------------ the round menu
  const COLORS = { good: '#2f8a4e', bad: '#b8392f', gold: '#b8891f', info: '#3a6ea5' };
  let menu = null;
  function closeMenu() { if (menu) { menu.remove(); menu = null; } }
  UI.closeRadial = closeMenu;

  function frontWith(enemy) { return G.frontsOf(P()).find((f) => G.frontEnemy(f, P()) === enemy) || null; }
  function trading(a, b) { return G.S.trades.some((t) => (t.a === a && t.b === b) || (t.a === b && t.b === a)); }

  // Buttons that make sense right now for this spot on the map.
  function baseOptions(rid, zone) {
    const me = P(), out = [];
    if (!rid) {
      if (zone) out.push({ icon: 'anchor', tip: 'Admiralty: build and move fleets', tone: 'info', run: () => UI.act('tab', 'navy') });
      return out;
    }
    const reg = G.S.regions[rid], owner = reg.owner;
    if (!owner) {
      out.push({ icon: 'tent', tip: 'Send settlers', tone: 'good', run: () => UI.act('colonize', rid) });
      out.push({ icon: 'map', tip: 'Details', tone: 'info', run: () => UI.select(rid) });
      return out;
    }
    if (owner === me) {
      out.push({ icon: 'users', tip: 'Recruit troops', tone: 'good', run: () => UI.act('recruit', 10) });
      out.push({ icon: 'anchor', tip: 'Navy', tone: 'info', run: () => UI.act('tab', 'navy') });
      out.push({ icon: 'flask', tip: 'Technology', tone: 'info', run: () => UI.act('tab', 'tech') });
      if (G.atWar(me)) out.push({ icon: 'swords', tip: 'War room', tone: 'bad', run: () => UI.act('tab', 'war') });
      out.push({ icon: 'coin', tip: 'Economy', tone: 'gold', run: () => UI.act('tab', 'economy') });
      return out;
    }
    const war = G.warBetween(me, owner);
    if (war) {
      const f = frontWith(owner) || G.frontsOf(me).find((x) => x.war === war.id);
      out.push({ icon: 'target', tip: 'Attack here: send the army at ' + G.R[rid].name, tone: 'bad', run: () => {
        const r = G.setFocus(me, rid);
        UI.toast(r.ok ? `Orders sent: take ${G.R[rid].name}.` : r.why, r.ok ? 'bad' : 'info');
      } });
      if (f) {
        out.push({ icon: 'plus', tip: 'Reinforce this front (+15% of your army)', tone: 'bad', run: () => { G.shiftShare(f, me, 0.15); UI.toast(`Reinforcing: ${Math.round(f.share[me] * 100)}% of your army on this front.`, 'info'); } });
        out.push({ icon: 'minus', tip: 'Pull troops back (-15%)', tone: 'info', run: () => { G.shiftShare(f, me, -0.15); UI.toast(`Pulled back: ${Math.round(f.share[me] * 100)}% of your army on this front.`, 'info'); } });
        out.push({ icon: 'bolt', tip: f.strat[me] === 'blitz' ? 'Dig in (defensive)' : 'Blitz: fast, hard advance', tone: 'bad', run: () => {
          f.strat[me] = f.strat[me] === 'blitz' ? 'defensive' : 'blitz'; UI.toast('Strategy: ' + G.stratName(f.strat[me]) + '.', 'info');
        } });
        out.push({ icon: 'plane', tip: 'Choose weapons for this front', tone: 'bad', run: () => armsModal(f.id) });
      }
      out.push({ icon: 'flag', tip: 'Ask for peace', tone: 'good', run: () => UI.act('askPeace', war.id) });
      return out;
    }
    const p = G.pact(me, owner);
    if (p && p.type === 'alliance') out.push({ icon: 'close', tip: 'Break the alliance', tone: 'bad', run: () => UI.act('cancelPact', owner) });
    else out.push({ icon: 'handshake', tip: 'Propose an alliance', tone: 'good', run: () => UI.act('askPact', owner + ':alliance') });
    if (trading(me, owner)) out.push({ icon: 'scale', tip: 'Cancel the trade deal', tone: 'gold', run: () => UI.act('cancelTrade', owner) });
    else if (G.embargoed(me, owner)) out.push({ icon: 'scale', tip: 'Lift the embargo', tone: 'gold', run: () => UI.act('liftEmbargo', owner) });
    else out.push({ icon: 'coin', tip: 'Propose a trade deal', tone: 'gold', run: () => UI.act('askTrade', owner) });
    out.push({ icon: 'heart', tip: 'Send a gift (' + U.money(G.giftCost(G.P)) + ')', tone: 'gold', run: () => UI.act('gift', owner) });
    const chk = G.canDeclare(me, owner);
    out.push({ icon: 'swords', tip: chk.ok ? 'Declare war' : chk.why, tone: 'bad', disabled: !chk.ok, run: () => UI.act('askWar', owner) });
    if (!G.embargoed(me, owner) && !trading(me, owner)) out.push({ icon: 'shield', tip: 'Embargo', tone: 'bad', run: () => UI.act('embargo', owner) });
    out.push({ icon: 'map', tip: 'Country details', tone: 'info', run: () => UI.select(rid) });
    return out;
  }

  // other modules add their own buttons; "Details" stays last
  UI.radialExtras = UI.radialExtras || [];
  function optionsFor(rid, zone) {
    const out = baseOptions(rid, zone);
    const tail = out.length && out[out.length - 1].icon === 'map' ? out.pop() : null;
    for (const fn of UI.radialExtras) { try { fn(out, rid, zone); } catch (e) { console.error(e); } }
    if (tail) out.push(tail);
    return out;
  }

  function openMenu(rid, pos, zone) {
    closeMenu();
    if (!G.S || Main.picking) return;
    const opts = optionsFor(rid, zone);
    if (!opts.length) return;
    const owner = rid && G.S.regions[rid].owner;
    menu = document.createElement('div');
    menu.className = 'radial';
    const R = opts.length <= 4 ? 58 : opts.length <= 6 ? 66 : opts.length <= 8 ? 78 : 92;
    menu.style.left = pos.clientX + 'px'; menu.style.top = pos.clientY + 'px';
    const title = owner ? G.c(owner).name + (rid ? ' · ' + G.R[rid].name : '') : rid ? G.R[rid].name : 'Open sea';
    let html = `<div class="rad-ripple"></div><div class="rad-title">${U.esc(title)}</div><button class="rad-x" data-rad="x" title="Close (Esc)">${Icons.svg('close', 16)}</button>`;
    opts.forEach((o, i) => {
      const a = -Math.PI / 2 + i * Math.PI * 2 / opts.length;
      html += `<button class="rad-btn ${o.disabled ? 'off' : ''}" data-rad="${i}" title="${U.esc(o.tip)}" style="--c:${COLORS[o.tone] || COLORS.info};transform:translate(${(Math.cos(a) * R).toFixed(1)}px,${(Math.sin(a) * R).toFixed(1)}px)">${Icons.svg(o.icon, 22)}<span class="rad-tip">${U.esc(o.tip)}</span></button>`;
    });
    menu.innerHTML = html;
    document.body.appendChild(menu);
    menu.addEventListener('pointerdown', (e) => e.stopPropagation());
    menu.addEventListener('click', (e) => {
      const b = e.target.closest('[data-rad]'); if (!b) return;
      e.stopPropagation();
      if (b.dataset.rad === 'x') { closeMenu(); return; }
      const o = opts[+b.dataset.rad];
      if (o.disabled) { UI.toast(o.tip, 'info'); return; }
      closeMenu(); o.run(); UI.refresh(true); MapView.dirty = true;
    });
    if (rid) { UI.selected = rid; MapView.selected = rid; MapView.dirty = true; }
  }
  UI.openRadial = openMenu;
  document.addEventListener('pointerdown', (e) => { if (menu && !menu.contains(e.target)) closeMenu(); }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeMenu(); });
  window.addEventListener('wheel', () => closeMenu(), { passive: true });

  // ------------------------------------------------------------------ map: order arrows
  const baseFrame = MapView.frame;
  MapView.frame = function (now) {
    baseFrame.call(this, now);
    if (!G.S || !this.sphere) return;
    const ctx = this.ctx, me = P(), t = (now || performance.now()) / 1000;
    for (const f of G.frontsOf(me)) {
      const rid = f.focus && f.focus[me]; if (!rid || !G.R[rid]) continue;
      const tgt = G.R[rid];
      // start from your nearest region (or the closest coast for a landing)
      let best = null, bd = 1e9;
      for (const o of G.owned[me] || []) {
        const r = G.R[o]; const d = Math.hypot(r.label[0] - tgt.label[0], r.label[1] - tgt.label[1]) - (r.adj.includes(rid) ? 50 : 0);
        if (d < bd) { bd = d; best = r; }
      }
      if (!best) continue;
      const [ax, ay] = this.toScreen(...U.proj(best.label[0], best.label[1]));
      const [bx, by] = this.toScreen(...U.proj(tgt.label[0], tgt.label[1]));
      const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy); if (len < 8) continue;
      const nx = -dy / len, ny = dx / len, bend = Math.min(60, len * 0.18);
      const mx = (ax + bx) / 2 + nx * bend, my = (ay + by) / 2 + ny * bend;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(60,8,4,.45)'; ctx.lineWidth = 11; ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(mx, my, bx, by); ctx.stroke();
      ctx.strokeStyle = '#d8402f'; ctx.lineWidth = 6; ctx.setLineDash([16, 10]); ctx.lineDashOffset = -t * 40;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.quadraticCurveTo(mx, my, bx, by); ctx.stroke(); ctx.setLineDash([]);
      const ang = Math.atan2(by - my, bx - mx);
      ctx.translate(bx, by); ctx.rotate(ang);
      ctx.fillStyle = '#d8402f'; ctx.strokeStyle = 'rgba(60,8,4,.7)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(-16, -11); ctx.lineTo(-12, 0); ctx.lineTo(-16, 11); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.rotate(-ang);
      const pr = 10 + 5 * Math.sin(t * 4);
      ctx.strokeStyle = 'rgba(216,64,47,.8)'; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, pr + 6, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
  };

  // hook the map once the shell is up
  const bootWait = setInterval(() => {
    if (!MapView.canvas) return;
    clearInterval(bootWait);
    MapView.onDouble = (rid, pos, zone) => openMenu(rid, pos, zone);
  }, 50);
})();

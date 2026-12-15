// Navy: fleets moving on the sea-zone graph, zone control, naval battles, blockades, convoy raiding,
// chokepoints, amphibious support and shipbuilding (ports only, so landlocked countries have no navy).
(function () {
  const N = () => CONFIG.navy;
  const TYPES = ['transport', 'destroyer', 'cruiser', 'submarine', 'carrier'];
  const MISSIONS = {
    patrol: { name: 'Patrol', desc: 'Holds the zone, escorts convoys, fights enemy fleets and withdraws when badly outgunned.' },
    raid: { name: 'Raid convoys', desc: 'Hunts enemy merchant shipping here. Avoids battle; submarines are best at it and hard to find.' },
    hold: { name: 'Hold at all costs', desc: 'Fights to the last ship. Never withdraws.' },
  };
  const ZONE = {};
  const zone = (id) => ZONE[id] || (ZONE[id] = SEA_ZONES.zones.find((z) => z.id === id));
  const zname = (id) => (zone(id) ? zone(id).name : id);

  // even-odd test over a region's polygons (lon/lat)
  function inPolys(lon, lat, polys) {
    for (const poly of polys) {
      let inside = false;
      for (const ring of poly) {
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [xi, yi] = ring[i], [xj, yj] = ring[j];
          if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
        }
      }
      if (inside) return true;
    }
    return false;
  }

  Object.assign(G, {
    SHIP_TYPES: TYPES, MISSIONS,
    zoneName: zname,
    fleetsOf(id) { return this.S.fleets.filter((f) => f.owner === id); },
    fleetsIn(zid) { return this.S.fleets.filter((f) => f.zone === zid); },
    fleetSize(f) { return U.sum(Object.values(f.ships)); },

    // ---------------------------------------------------------------- strength
    shipPower(ships, fx, kind) {
      fx = fx || {};
      let p = 0;
      for (const t in ships) {
        const n = ships[t], d = CONFIG.ships[t];
        if (!n) continue;
        if (kind === 'atk') p += n * d.attack * (1 + (fx.navalAtk || 0) + (t === 'carrier' ? fx.carrierAtk || 0 : 0) + (t === 'submarine' ? fx.subAtk || 0 : 0));
        else if (kind === 'ctl') p += n * (d.attack + d.defense) * (t === 'submarine' ? N().subControlWeight : 1) * (1 + (fx.navalAtk || 0) / 2 + (fx.navalDef || 0) / 2);
        else if (kind === 'raid') p += n * d.attack * (t === 'submarine' ? 1 + (fx.subRaid || 0) : 0.3);
        else if (kind === 'asw') p += n * d.asw * (1 + (fx.asw || 0));
      }
      return p;
    },
    navyPower(id) { const C = this.c(id); return this.shipPower(this.shipsOf(id), C && C.fx, 'ctl'); },
    // same side: self, pact partner, vassal, or fighting the same war on the same side
    allied(a, b) {
      if (a === b) return true;
      if (this.atWarWith(a, b)) return false;
      if (this.isFriend(a, b)) return true;
      return this.S.wars.some((w) => (w.a.includes(a) && w.a.includes(b)) || (w.b.includes(a) && w.b.includes(b)));
    },

    // ---------------------------------------------------------------- ports
    portRegions(id) {
      return (this.owned[id] || []).filter((rid) => {
        const r = this.S.regions[rid];
        return this.R[rid].zones.length && !(r.occ && r.occ.pct > 50);
      });
    },
    portZones(id) { const z = new Set(); for (const rid of this.portRegions(id)) for (const x of this.R[rid].zones) z.add(x); return z; },
    homeZone(id) {
      const C = this.c(id); if (!C) return null;
      const ports = this.portRegions(id);
      if (!ports.length) return null;
      if (C.home && ports.includes(C.home)) return this.R[C.home].zones[0];
      let best = ports[0];
      for (const rid of ports) if (this.S.regions[rid].gdp > this.S.regions[best].gdp) best = rid;
      return this.R[best].zones[0];
    },

    // ---------------------------------------------------------------- zone control
    computeZones() {
      const zc = {};
      const by = {};
      for (const f of this.S.fleets) {
        if (f.mission === 'raid' || f.port) continue; // raiders hide and harboured fleets sit tight; neither holds water
        const C = this.c(f.owner); if (!C) continue;
        by[f.zone] = by[f.zone] || {};
        by[f.zone][f.owner] = (by[f.zone][f.owner] || 0) + this.shipPower(f.ships, C.fx, 'ctl');
      }
      for (const zid in by) {
        const pw = by[zid], owners = Object.keys(pw).filter((o) => pw[o] > 0.5);
        if (!owners.length) continue;
        owners.sort((a, b) => pw[b] - pw[a]);
        const top = owners[0];
        let friend = 0, foe = 0;
        for (const o of owners) { if (this.allied(top, o)) friend += pw[o]; else if (this.atWarWith(top, o)) foe += pw[o]; }
        // the stronger coalition holds the zone
        let owner = top, contested = false;
        if (foe > friend) { const ft = owners.find((o) => this.atWarWith(top, o)); owner = ft; [friend, foe] = [foe, friend]; }
        if (foe > 0 && friend < N().controlRatio * foe) contested = true;
        zc[zid] = { owner: contested ? null : owner, lead: owner, contested, power: pw };
      }
      this._zc = zc; this._bs = {};
    },
    zoneControl(zid) { return (this._zc && this._zc[zid]) || null; },
    hostileZone(zid, X) { const z = this.zoneControl(zid); return !!(z && z.owner && this.atWarWith(z.owner, X)); },
    friendlyZone(zid, X) { const z = this.zoneControl(zid); return !!(z && z.owner && this.allied(z.owner, X)); },

    // Share of X's coastal economy whose waters are held by X's enemies (optionally: by `by`'s side).
    blockadeShare(X, by) {
      const key = X + '>' + (by || '');
      if (this._bs && key in this._bs) return this._bs[key];
      let tot = 0, bl = 0;
      for (const rid of this.portRegions(X)) {
        const zs = this.R[rid].zones, g = this.S.regions[rid].gdp;
        const held = zs.filter((z) => { const zc = this.zoneControl(z); return zc && zc.owner && this.atWarWith(zc.owner, X) && (!by || this.allied(zc.owner, by)); }).length;
        tot += g; bl += g * held / zs.length;
      }
      const v = tot > 0 ? bl / tot : 0;
      if (this._bs) this._bs[key] = v;
      return v;
    },
    blockading(me, them) { return this.blockadeShare(them, me) >= N().blockadeStrategyShare; },
    coastalShare(X) { const C = this.c(X); return C && C.gdp > 0 ? U.sum(this.portRegions(X), (r) => this.S.regions[r].gdp) / C.gdp : 0; },

    // ---------------------------------------------------------------- chokepoints
    chokepoints() {
      if (this._cp && this._cpV === this._ordV && this._cpEra === this.S.era) return this._cp;
      const out = [];
      for (const id in SEA_ZONES.chokepoints) {
        const cp = SEA_ZONES.chokepoints[id];
        if (cp.minor) continue;
        if (cp.opened && this.E.year < cp.opened) continue;
        const shores = [];
        for (const [lon, lat] of cp.control || []) {
          let hit = null;
          for (const r of this.M.regions) {
            if (!r.polys) continue;
            if (inPolys(lon, lat, r.polys)) { hit = r.id; break; }
          }
          if (hit && !shores.includes(hit)) shores.push(hit);
        }
        out.push({ id, name: cp.name, pos: cp.pos, shores });
      }
      this._cp = out; this._cpV = this._ordV; this._cpEra = this.S.era;
      return out;
    },
    chokeOwners(cpId) {
      const cp = this.chokepoints().find((x) => x.id === cpId);
      return cp ? [...new Set(cp.shores.map((r) => this.S.regions[r].owner).filter(Boolean))] : [];
    },
    // Closed to `who` if a shore power is at war with it or embargoes it, unless `who`'s side occupies that shore.
    chokeClosedFor(cpId, who) {
      const cp = this.chokepoints().find((x) => x.id === cpId);
      if (!cp || !this.c(who)) return false;
      for (const rid of cp.shores) {
        const r = this.S.regions[rid], o = r.owner;
        if (!o || o === who || this.allied(o, who)) continue;
        if (!(this.atWarWith(o, who) || this.embargoed(o, who))) continue;
        if (r.occ && r.occ.pct > 30 && this.allied(r.occ.by, who)) continue;
        return true;
      }
      return false;
    },

    // ---------------------------------------------------------------- trade hooks
    raidPower(zid, victim) {
      let p = 0;
      for (const f of this.fleetsIn(zid)) if (f.mission === 'raid' && this.atWarWith(f.owner, victim)) p += this.shipPower(f.ships, this.c(f.owner).fx, 'raid');
      return p;
    },
    escortPower(zid, victim) {
      let p = 0;
      for (const f of this.fleetsIn(zid)) if (f.mission !== 'raid' && this.allied(f.owner, victim)) p += this.shipPower(f.ships, this.c(f.owner).fx, 'asw');
      return p;
    },
    // Multiplier (0..1) on a trade deal's value from blockades, closed straits and raiders on its route.
    routeStatus(t) {
      if (!t.route || t.route.type !== 'sea') return 1;
      const n = N();
      for (const cp of t.route.chokes || []) if (this.chokeClosedFor(cp, t.a) || this.chokeClosedFor(cp, t.b)) return n.cutRoute;
      let st = 1;
      for (const z of t.route.zones) {
        if (this.hostileZone(z, t.a) || this.hostileZone(z, t.b)) return n.cutRoute;
        let worst = 0;
        for (const v of [t.a, t.b]) {
          const r = this.raidPower(z, v);
          if (r <= 0) continue;
          const hit = Math.min(n.raidMax, 1 - Math.exp(-r / (n.raidScale + this.escortPower(z, v) * n.escortWeight)));
          worst = Math.max(worst, hit);
        }
        st *= 1 - worst;
      }
      return Math.max(n.cutRoute, st);
    },

    // ---------------------------------------------------------------- amphibious hooks (used by war.js)
    // landing power: who holds the enemy's coastal waters, plus carriers off the beaches
    seaControlMult(id, enemy) {
      const zs = [...this.portZones(enemy)];
      if (!zs.length) return 1;
      let cf = 0, hf = 0, carriers = 0;
      for (const z of zs) {
        if (this.friendlyZone(z, id)) cf++; else if (this.hostileZone(z, id)) hf++;
        for (const f of this.fleetsIn(z)) if (f.owner === id && f.ships.carrier) carriers += f.ships.carrier;
      }
      cf /= zs.length; hf /= zs.length;
      const fx = this.c(id).fx || {};
      const air = Math.min(2, carriers) * N().carrierLandingBonus * (1 + (fx.carrierSupport || 0));
      return U.clamp(0.85 + 0.4 * cf - 0.4 * hf + air, 0.45, 1.6);
    },
    // supply for troops overseas runs through the enemy's coastal waters
    seaSupplyMult(id, enemy, f) {
      if (f) {
        const abroad = (f.x === id && f.L > 0) || (f.y === id && f.L < 0);
        if (!abroad) return 1;
      }
      const zs = [...this.portZones(enemy)];
      if (!zs.length) return 1;
      let cf = 0, hf = 0;
      for (const z of zs) { if (this.friendlyZone(z, id)) cf++; else if (this.hostileZone(z, id)) hf++; }
      cf /= zs.length; hf /= zs.length;
      return U.clamp(0.9 + 0.2 * cf - (1 - N().blockadeSupplyRegen) * hf - 0.3 * this.blockadeShare(id), N().blockadeSupplyRegen, 1.1);
    },
    // blockaded ports embark fewer troops
    landingMult(id) { return 1 - 0.5 * this.blockadeShare(id); },

    // ---------------------------------------------------------------- orders
    linkDays(a, b) { const e = this.seaGraph().adj[a].find((x) => x.to === b); return e ? e.days : 5; },
    linkCp(a, b) { const e = this.seaGraph().adj[a].find((x) => x.to === b); return e ? e.cp : null; },
    moveFleet(f, to) {
      if (!zone(to)) return { ok: false, why: 'Not a sea zone.' };
      if (f.zone === to) { f.move = null; return { ok: true, days: 0 }; }
      const p = this.zonePath([f.zone], [to], [f.owner]);
      if (!p) return { ok: false, why: `No open sea route to ${zname(to)} (a strait may be closed to you).` };
      const path = p.zones.slice(1);
      f.port = false;
      f.move = { path, left: this.linkDays(f.zone, path[0]), to, eta: p.days - 2 };
      return { ok: true, days: p.days - 2 };
    },
    splitFleet(f, types) {
      const ships = {}; let any = false;
      for (const t of TYPES) {
        const take = types ? (types.includes(t) ? f.ships[t] || 0 : 0) : Math.floor((f.ships[t] || 0) / 2);
        if (take > 0) { ships[t] = take; f.ships[t] -= take; any = true; }
      }
      if (!any) return null;
      const nf = { id: 'F' + this.S.nextId++, owner: f.owner, zone: f.zone, ships, mission: f.mission, move: null, port: !!f.port, name: this.fleetName(f.owner, types && types.includes('submarine') ? 'raiders' : null) };
      this.S.fleets.push(nf);
      this.cleanFleets();
      return nf;
    },
    mergeFleets(into) {
      for (const f of this.S.fleets) {
        if (f === into || f.owner !== into.owner || f.zone !== into.zone || f.move) continue;
        for (const t in f.ships) into.ships[t] = (into.ships[t] || 0) + f.ships[t];
        f.ships = {};
      }
      this.cleanFleets();
    },
    fleetName(owner, kind) {
      const have = new Set(this.fleetsOf(owner).map((f) => f.name));
      const base = kind === 'raiders' ? ['Raider Group', 'Wolfpack'] : ['Home Fleet', 'First Fleet', 'Second Fleet', 'Third Fleet', 'Fourth Fleet', 'Fifth Fleet', 'Sixth Fleet', 'Seventh Fleet'];
      for (const b of base) if (!have.has(b)) return b;
      let i = 2; while (have.has(base[0] + ' ' + i)) i++;
      return base[0] + ' ' + i;
    },
    cleanFleets() {
      for (const f of this.S.fleets) for (const t in f.ships) if (f.ships[t] < 0.05) delete f.ships[t];
      this.S.fleets = this.S.fleets.filter((f) => this.fleetSize(f) >= 0.5 && this.c(f.owner) && this.c(f.owner).alive);
    },
    addShips(owner, type, n, zid) {
      let f = this.S.fleets.find((x) => x.owner === owner && x.zone === zid && !x.move && x.mission !== 'raid');
      if (!f) {
        const enemyHere = this.fleetsIn(zid).some((g) => !g.port && g.mission !== 'raid' && this.atWarWith(owner, g.owner));
        f = { id: 'F' + this.S.nextId++, owner, zone: zid, ships: {}, mission: 'patrol', move: null, port: enemyHere, name: this.fleetName(owner) };
        this.S.fleets.push(f);
      }
      f.ships[type] = (f.ships[type] || 0) + n;
      return f;
    },

    // ---------------------------------------------------------------- shipyards
    shipCost(c, t) { return CONFIG.ships[t].cost * this.S.eraScale * c.costFactor * (1 + ((c.fx || {}).shipCost || 0)); },
    shipDays(c, t) { return Math.round(CONFIG.ships[t].build * (1 + ((c.fx || {}).shipBuild || 0))); },
    shipSlots(c) {
      const share = U.sum(this.portRegions(c.id), (r) => this.S.regions[r].gdp) / Math.max(1e-9, this.S.worldGdp || 1);
      return U.clamp(Math.round(1 + share * N().slotsPerGdpShare), 1, N().maxSlots);
    },
    canBuildShip(c, t) {
      if (!c.coastal) return { ok: false, why: 'Landlocked: no ports, no navy.' };
      if (!this.homeZone(c.id)) return { ok: false, why: 'All your ports are occupied.' };
      if (t === 'carrier' && !c.techs.includes(N().carrierTech)) return { ok: false, why: `Needs the ${this.techName ? this.techName(N().carrierTech) : N().carrierTech} technology.` };
      if (c.shipQueue.length >= N().maxQueue) return { ok: false, why: 'Shipyard queue is full.' };
      return { ok: true };
    },
    buildShip(c, t, n = 1) {
      const chk = this.canBuildShip(c, t);
      if (!chk.ok) return chk;
      const days = this.shipDays(c, t);
      c.shipQueue.push({ type: t, n, days, total: days, cost: this.shipCost(c, t) * n });
      return { ok: true, days, cost: this.shipCost(c, t) * n };
    },
    cancelShip(c, i) {
      const q = c.shipQueue[i]; if (!q) return;
      c.shipQueue.splice(i, 1);
    },

    // ---------------------------------------------------------------- naval battles
    navalBattles() {
      const S = this.S, n = N();
      const zones = {};
      for (const f of S.fleets) if (!f.port) (zones[f.zone] = zones[f.zone] || []).push(f);
      const dmg = new Map(); // fleet -> {type: ships lost}
      for (const zid in zones) {
        const fl = zones[zid];
        const owners = [...new Set(fl.map((f) => f.owner))];
        if (owners.length < 2) { if (S.navalBattles[zid]) this.endNavalBattle(zid); continue; }
        const fighters = new Set();
        for (const A of owners) {
          const enemies = owners.filter((B) => this.atWarWith(A, B));
          if (!enemies.length) continue;
          const CA = this.c(A), mine = fl.filter((f) => f.owner === A);
          // guns hit surface ships; only anti-submarine forces can find and sink submarines
          const gunPool = U.sum(mine, (f) => this.shipPower(f.ships, CA.fx, 'atk') * (f.mission === 'raid' ? 0.3 : 1));
          const asw = U.sum(mine.filter((f) => f.mission !== 'raid'), (f) => this.shipPower(f.ships, CA.fx, 'asw'));
          const surface = [], hidden = [];
          for (const f of fl) {
            if (!enemies.includes(f.owner)) continue;
            for (const t in f.ships) {
              if (t === 'submarine') hidden.push({ f, t, w: f.ships[t] });
              else surface.push({ f, t, w: f.ships[t] * CONFIG.ships[t].defense * (f.mission === 'raid' ? 0.5 : 1) });
            }
          }
          const roll = 0.6 + this.rand() * 0.8;
          const hit = (list, pool) => {
            const W = U.sum(list, (x) => x.w);
            if (W <= 0 || pool <= 0) return;
            for (const x of list) {
              const fxB = this.c(x.f.owner).fx || {};
              const home = this.portZones(x.f.owner).has(zid) ? n.homeWaterDefense : 1;
              const lost = Math.min(x.f.ships[x.t], pool * x.w / W / (CONFIG.ships[x.t].defense * (1 + (fxB.navalDef || 0)) * home));
              const m = dmg.get(x.f) || {}; m[x.t] = (m[x.t] || 0) + lost; dmg.set(x.f, m);
              fighters.add(x.f.owner);
            }
            fighters.add(A);
          };
          hit(surface, gunPool * n.battleLossRate * roll);
          if (hidden.length) {
            const subs = U.sum(hidden, (x) => x.w);
            const detect = U.clamp(asw / (asw + subs * 4 + 10), 0.03, n.subDetectMax);
            hit(hidden, (asw + (surface.length ? 0 : gunPool * 0.1)) * n.battleLossRate * n.subHuntRate * detect * roll);
          }
        }
        if (fighters.size) {
          const b = S.navalBattles[zid] = S.navalBattles[zid] || { start: S.day, loss: {}, owners: [] };
          for (const o of fighters) if (!b.owners.includes(o)) b.owners.push(o);
          b.last = S.day;
        } else if (S.navalBattles[zid]) this.endNavalBattle(zid);
      }
      // apply losses simultaneously
      for (const [f, m] of dmg) {
        const b = S.navalBattles[f.zone];
        const size = this.fleetSize(f);
        f.hurt = size > 0 ? U.sum(Object.keys(m), (t) => Math.min(f.ships[t] || 0, m[t])) / size : 0;
        for (const t in m) {
          const lost = Math.min(f.ships[t] || 0, m[t]);
          f.ships[t] -= lost;
          if (b) b.loss[f.owner] = (b.loss[f.owner] || 0) + lost;
        }
      }
      if (dmg.size) {
        this.cleanFleets();
        this.computeZones();
        this.retreats();
      }
    },
    endNavalBattle(zid) {
      const S = this.S, b = S.navalBattles[zid];
      delete S.navalBattles[zid];
      if (!b) return;
      const P = S.player;
      const sides = b.owners;
      if (U.sum(Object.values(b.loss)) < 1) return; // a brush, not a battle
      const text = `Naval battle in the ${zname(zid)} ends after ${S.day - b.start + 1} days. Ships lost: ` +
        sides.map((o) => `${this.c(o) ? this.c(o).name : o} ${Math.round(b.loss[o] || 0)}`).join(', ') + '.';
      for (let i = 0; i < sides.length; i++) for (let j = i + 1; j < sides.length; j++) {
        const w = this.warBetween(sides[i], sides[j]);
        if (w) { w.log.push({ day: S.day, text, front: null }); if (w.log.length > 80) w.log.shift(); }
      }
      if (sides.includes(P) || sides.some((o) => this.allied(o, P))) this.log(text, 'war', sides);
    },
    retreats() {
      const n = N();
      const zones = {};
      for (const f of this.S.fleets) if (!f.port) (zones[f.zone] = zones[f.zone] || []).push(f);
      for (const zid in zones) {
        const fl = zones[zid];
        for (const f of fl) {
          if (f.mission !== 'raid' || f.move || !(f.hurt > 0.04)) continue;
          f.hurt = 0;
          if (this.portZones(f.owner).has(zid)) { f.port = true; continue; }
          const to = this.raidZone(f.owner, zid) || this.retreatZone(f);
          if (to && to !== zid) { this.moveFleet(f, to); if (f.owner === this.S.player) this.log(`${f.name} is being hunted in the ${zname(zid)} and slips away.`, 'war', [f.owner]); }
        }
        for (const A of [...new Set(fl.map((f) => f.owner))]) {
          let mine = 0, foe = 0;
          for (const f of fl) {
            if (f.mission === 'raid') continue;
            const p = this.shipPower(f.ships, this.c(f.owner).fx, 'ctl');
            if (this.allied(A, f.owner)) mine += p; else if (this.atWarWith(A, f.owner)) foe += p;
          }
          if (foe <= 0 || mine >= n.retreatRatio * foe) continue;
          for (const f of fl) {
            if (f.owner !== A || f.mission !== 'patrol' || f.move || f.port) continue;
            if (this.portZones(A).has(zid)) {
              f.port = true;
              if (A === this.S.player) this.log(`${f.name} is outgunned and shelters in harbour (${zname(zid)}). It sails again when the odds improve.`, 'war', [A]);
              continue;
            }
            const home = this.retreatZone(f);
            if (!home || home === f.zone) continue;
            const r = this.moveFleet(f, home);
            if (r.ok && A === this.S.player) this.log(`${f.name} is outgunned in the ${zname(zid)} and withdraws to the ${zname(home)}.`, 'war', [A]);
          }
        }
      }
    },
    // nearest own port zone that the enemy doesn't hold
    retreatZone(f) {
      const ports = [...this.portZones(f.owner)].filter((z) => z !== f.zone && !this.hostileZone(z, f.owner));
      if (!ports.length) return null;
      const p = this.zonePath([f.zone], ports, [f.owner]);
      return p ? p.zones[p.zones.length - 1] : null;
    },
    // harboured fleets sail again once the enemy leaves or their side has the edge
    sorties() {
      for (const f of this.S.fleets) {
        if (!f.port) continue;
        let mine = 0, foe = 0;
        for (const g of this.fleetsIn(f.zone)) {
          if (g.mission === 'raid') continue;
          const p = this.shipPower(g.ships, this.c(g.owner).fx, 'ctl');
          if (this.allied(f.owner, g.owner)) mine += p; else if (!g.port && this.atWarWith(f.owner, g.owner)) foe += p;
        }
        if (foe <= 0 || mine >= 0.8 * foe) {
          f.port = false;
          if (f.owner === this.S.player && foe > 0) this.log(`${f.name} leaves harbour to fight in the ${zname(f.zone)}.`, 'war', [f.owner]);
        }
      }
    },
    // best hunting ground: enemy sea lanes with the fewest escorts
    raidZone(id, avoid, stay) {
      const score = {};
      for (const t of this.S.trades) {
        if (t.route.type !== 'sea') continue;
        const victim = this.atWarWith(id, t.a) ? t.a : this.atWarWith(id, t.b) ? t.b : null;
        if (!victim) continue;
        const v = (t.value && t.value[victim]) || 0;
        for (const z of t.route.zones) score[z] = (score[z] || 0) + v / (1 + this.escortPower(z, victim) * CONFIG.navy.escortWeight / CONFIG.navy.raidScale);
      }
      let best = null, bv = 0;
      for (const z in score) if (z !== avoid && score[z] > bv && this.zonePath([this.homeZone(id) || z], [z], [id])) { bv = score[z]; best = z; }
      if (stay && stay !== avoid && (score[stay] || 0) >= 0.5 * bv) return stay; // keep working a decent lane
      return best;
    },
    rand() { return U.rng(); },

    // ---------------------------------------------------------------- movement
    moveFleets() {
      const P = this.S.player;
      for (const f of this.S.fleets) {
        if (!f.move) continue;
        if (--f.move.left > 0) continue;
        const next = f.move.path[0];
        // a strait can close while underway
        const cp = this.linkCp(f.zone, next);
        if (cp && this.chokeClosedFor(cp, f.owner)) {
          f.move = null;
          if (f.owner === P) this.log(`${f.name} stopped: the ${SEA_ZONES.chokepoints[cp].name} is closed to us.`, 'bad', [P]);
          continue;
        }
        f.zone = f.move.path.shift();
        if (!f.move.path.length) {
          f.move = null;
          if (f.owner === P) this.log(`${f.name} arrived in the ${zname(f.zone)}.`, 'mil', [P]);
        } else f.move.left = this.linkDays(f.zone, f.move.path[0]);
      }
    },

    // ---------------------------------------------------------------- AI
    aiNavy(c) {
      const S = this.S, id = c.id, fleets = this.fleetsOf(id);
      const enemies = [...new Set(this.warsOf(id).flatMap((w) => this.enemiesIn(w, id)))].filter((e) => this.c(e).alive && this.portZones(e).size);
      const home = this.homeZone(id);
      if (!enemies.length) {
        for (const f of fleets) {
          if (f.move) continue;
          f.mission = 'patrol';
          if (home && !this.portZones(id).has(f.zone)) this.moveFleet(f, home);
        }
        if (home) { const at = fleets.filter((f) => f.zone === home && !f.move); if (at.length > 1) this.mergeFleets(at[0]); }
        return;
      }
      // the target: the enemy whose coast matters most (leader first, then the richest)
      enemies.sort((a, b) => this.c(b).gdp - this.c(a).gdp);
      const lead = this.warsOf(id).map((w) => (this.sideOf(w, id) === 'a' ? w.leadB : w.leadA)).find((e) => enemies.includes(e));
      const target = lead || enemies[0];
      const tz = this.homeZone(target);
      if (!tz) return;
      // wolfpacks: subs split off to raid
      for (const f of fleets.slice()) {
        if (f.move || f.mission === 'raid') continue;
        const subs = f.ships.submarine || 0, others = this.fleetSize(f) - subs - (f.ships.transport || 0);
        if (subs >= 2 && others >= 1) { const nf = this.splitFleet(f, ['submarine']); if (nf) nf.mission = 'raid'; }
        else if (subs >= 1 && others < 0.5 && !(f.ships.transport >= 1)) f.mission = 'raid';
      }
      let mine = 0, theirs = 0;
      for (const f of this.S.fleets) {
        if (f.mission === 'raid') continue;
        const p = this.shipPower(f.ships, this.c(f.owner).fx, 'ctl');
        if (f.owner === id) mine += p; else if (enemies.includes(f.owner)) theirs += p;
      }
      for (const f of this.fleetsOf(id)) {
        if (f.move || (f.port && f.mission !== 'raid' && mine <= 1.3 * theirs)) continue;
        if (f.mission === 'raid') {
          if (f.port && (S.day + f.id.length) % 28 > 7) continue; // wolfpacks rest and refit between patrols
          const rz = this.raidZone(id, null, f.move ? null : f.zone) || tz;
          if (f.zone !== rz) this.moveFleet(f, rz); else f.port = false;
          continue;
        }
        const warships = this.fleetSize(f) - (f.ships.transport || 0);
        if (warships < 0.5) { if (home && f.zone !== home) this.moveFleet(f, home); continue; }
        if (mine > 1.3 * theirs) { if (f.zone !== tz) this.moveFleet(f, tz); }
        else if (home && f.zone !== home && !this.portZones(id).has(f.zone)) this.moveFleet(f, home);
      }
    },
    aiShipyard(c) {
      if (!c.coastal || !this.homeZone(c.id) || c.shipQueue.length >= this.shipSlots(c)) return;
      const b = c.lastBudget; if (!b) return;
      const yr = b.revenue * 365;
      if (c.treasury < yr * 0.1) return;
      const id = c.id, atWar = this.atWar(id);
      const ships = this.shipsOf(id);
      let pick = null;
      if (atWar) {
        const overseas = this.frontsOf(id).some((f) => f.type === 'overseas' && (f.x === id ? f.L >= 0 : f.L <= 0));
        const enemies = [...new Set(this.warsOf(id).flatMap((w) => this.enemiesIn(w, id)))];
        const theirs = U.sum(enemies, (e) => this.navyPower(e)), mine = this.navyPower(id);
        if (overseas && ships.transport < 4) pick = 'transport';
        else if (theirs > mine * 0.8 && theirs > 0) pick = c.gdp > this.c(enemies[0]).gdp ? 'cruiser' : 'submarine';
      } else if (b.net > 0 && (b.exp.navy || 0) < 0.3 * ((b.exp.navy || 0) + (b.exp.army || 0)) && this.rand() < 0.4) {
        pick = c.ai === 'agg' ? 'cruiser' : 'destroyer';
        if (c.gdp / this.S.worldGdp > 0.05 && this.rand() < 0.15 && c.techs.includes(N().carrierTech)) pick = 'carrier';
      }
      if (pick && this.shipCost(c, pick) < c.treasury) this.buildShip(c, pick, 1);
    },
  });

  // ------------------------------------------------------------------ hooks
  G.register({
    load(S) { G._cp = null; G._bs = {}; G.computeZones(); },
    init(S) {
      S.navalBattles = S.navalBattles || {};
      for (const f of S.fleets) f.mission = f.mission || 'patrol';
      G._cp = null;
      G.computeZones();
    },
    preDaily(S) {
      G.moveFleets();
      G.sorties();
      G.computeZones();
      G.navalBattles();
      // blockade warscore: hold the enemy leader's ports
      for (const war of S.wars) {
        for (const side of ['a', 'b']) {
          const enemyLead = side === 'a' ? war.leadB : war.leadA, mine = side === 'a' ? war.leadA : war.leadB;
          if (G.blockadeShare(enemyLead, mine) >= N().blockadeWarscoreShare) war.blockade[side]++;
        }
      }
      // shipyards
      for (const c of G.alive()) {
        if (!c.shipQueue.length) continue;
        const zid = G.homeZone(c.id);
        if (!zid) continue; // no port: work stops
        const slots = G.shipSlots(c);
        for (const q of c.shipQueue.slice(0, slots)) q.days--;
        for (const q of c.shipQueue.filter((x) => x.days <= 0)) {
          G.addShips(c.id, q.type, q.n, zid);
          if (c.id === S.player) G.log(`Launched: ${q.n} ${G.shipName(q.type).toLowerCase()}${q.n > 1 ? 's' : ''} in the ${zname(zid)}.`, 'mil', [c.id]);
        }
        c.shipQueue = c.shipQueue.filter((x) => x.days > 0);
      }
    },
    daily(S) {
      const n = N();
      for (const c of G.alive()) {
        if (c.id === S.player) continue;
        const h = Math.floor(U.hash(c.id) * 1000);
        if ((S.day + h) % n.aiThinkDays === 0 && G.fleetsOf(c.id).length) G.aiNavy(c);
        if ((S.day + h) % n.aiBuildDays === 0) G.aiShipyard(c);
      }
      // blockades and raids change trade values quickly in wartime
      if (S.day % 5 === 0 && S.wars.length) {
        for (const t of S.trades) if (t.route.type === 'sea' && (G.atWar(t.a) || G.atWar(t.b))) G.dealValue(t);
        G.recomputeAccess && G.recomputeAccess(G.alive().filter((c) => G.atWar(c.id)).map((c) => c.id));
      }
    },
    budget(c, b) {
      const share = G.blockadeShare(c.id);
      if (share > 0 && b.rev.tax) b.exp.blockade = b.rev.tax * N().blockadeIncomeLoss * share * Math.min(1, G.coastalShare(c.id) * 1.5);
      if (c.shipQueue && c.shipQueue.length && G.homeZone(c.id)) {
        let s = 0; for (const q of c.shipQueue.slice(0, G.shipSlots(c))) s += q.cost / q.total;
        if (s) b.exp.building = s;
      }
    },
    territory() { G._bs = {}; },
    countryDied(id) { for (const z in G.S.navalBattles) { const b = G.S.navalBattles[z]; b.owners = b.owners.filter((o) => o !== id); } },
  });
})();

// Conduct of war and world standing.
//  - War crimes the player (and the AI) can choose, each based on what really happened: poison gas,
//    unrestricted submarine warfare, bombing cities, scorched earth and harsh treatment of prisoners.
//    Each buys a military edge now and costs you with other countries. Crimes add infamy, and after a
//    lost war a tribunal can try your leaders, sanction you and take land.
//  - Ways to win friends: aid in a disaster, taking in refugees, rebuilding a beaten enemy, mediating
//    peace, hosting the Olympics or a World's Fair, letting the Red Cross in, freeing occupied
//    countries and funding culture abroad.
(function () {
  const P = () => G.S.player;
  const year = () => G.E.year + (G.S ? G.S.day / 365.25 : 0);
  const rev = (c) => (c.lastBudget && c.lastBudget.revenue) || 0;
  const months = (c, m) => Math.max(0.0005, rev(c) * 30 * m);
  const addMod = (c, m) => { c.mods = c.mods || []; c.mods.push(m); };
  const inf = (c) => (c && c.infamy) || 0;
  const flags = () => G.S.flags;
  const warOf = (f) => G.S.wars.find((w) => w.id === f.war) || null;
  const pol = (war, id) => { war.pol = war.pol || {}; return (war.pol[id] = war.pol[id] || {}); };
  const enemiesIn = (war, id) => (G.sideOf(war, id) === 'a' ? war.b : war.a);
  const friendsIn = (war, id) => (G.sideOf(war, id) === 'a' ? war.a : war.b);
  const inWar = (war) => new Set(war.a.concat(war.b));
  const neutralsOf = (war) => { const s = inWar(war); return G.alive().filter((c) => !s.has(c.id)); };
  const subs = (id) => (G.shipsOf(id).submarine || 0);
  const onSoilOf = (f, owner) => (f.x === owner && f.L < 0) || (f.y === owner && f.L > 0);
  const mine = (ids) => ids.includes(P());

  function addInfamy(id, v, war) {
    const c = G.c(id); if (!c) return;
    c.infamy = U.clamp(inf(c) + v, 0, 100);
    if (war && v > 0) { war.crimes = war.crimes || {}; war.crimes[id] = (war.crimes[id] || 0) + v; }
  }
  // everyone's opinion of `id` moves by d (skipping `except`); a positive change stops at `cap`
  function worldRel(id, d, except = [], cap = 100) {
    for (const o of G.alive()) {
      if (o.id === id || except.includes(o.id)) continue;
      if (d > 0 && G.rel(id, o.id) >= cap) continue;
      G.addRel(id, o.id, d);
    }
  }
  const rep = (id, d) => { const c = G.c(id); c.reputation = U.clamp(c.reputation + d, 0, 100); };
  const logType = (ids, good) => (mine(ids) ? (good ? 'diplo' : 'bad') : 'world');

  // ================================================================== war crimes
  const TAC = {
    gas: {
      name: () => 'Poison gas', icon: 'flame', kind: 'strike',
      what: 'Gas one front. Your troops there fight 40% harder for 30 days (less once gas masks spread in 1917) and the enemy line loses morale. Every country thinks less of you, much more so after gas was banned in 1925.',
      note: 'Germany released chlorine gas at Ypres in April 1915. Britain and France answered with gas of their own, and about 90,000 soldiers died from it in the First World War. The 1925 Geneva Protocol banned it, yet Italy used it in Ethiopia in 1935 and Iraq used it against Iran in the 1980s.',
    },
    uboat: {
      name: () => 'Unrestricted submarine warfare', icon: 'ship', kind: 'policy',
      what: 'Your submarines sink every ship sailing to the enemy, neutral ones too. You gain blockade warscore and the enemy loses supply, but neutral countries turn against you every month, and a strong angry neutral may join the war on the other side.',
      note: 'Germany sank merchant ships without warning in 1915 and again from February 1917. The sinking of the Lusitania and the Zimmermann telegram brought the United States into the war in April 1917. From 1941 American submarines did the same to Japan.',
    },
    bomb: {
      name: () => 'Bombing cities', icon: 'plane', kind: 'policy',
      what: "Your bombers hit the enemy's cities. Their war weariness rises and their soldiers' morale drops, but your own people tire of the war faster, it costs gold every day, and every country's opinion of you falls each month.",
      note: 'Zeppelins bombed London from 1915. Guernica was destroyed in 1937, the Blitz killed about 43,000 Britons, and Hamburg, Dresden and Tokyo burned between 1943 and 1945. Bombing rarely broke a nation on its own.',
    },
    scorch: {
      name: () => 'Scorched earth', icon: 'flame', kind: 'strike',
      what: 'Burn crops, bridges and factories ahead of the invader. For 90 days their troops on your soil starve of supply and fight 25% weaker, but the land they hold loses a quarter of its wealth and your people suffer.',
      note: 'Russia burned Moscow ahead of Napoleon in 1812, and the Soviets destroyed factories and harvests ahead of the Germans in 1941. Retreating German armies did the same to Ukraine in 1943.',
    },
    harsh: {
      name: () => 'Harsh treatment of prisoners', icon: 'users', kind: 'pow',
      what: 'Stop feeding and guarding prisoners properly. Your supply bill drops by 15%, but enemy soldiers stop surrendering and defend 15% harder, and the world turns against you every month.',
      note: 'About 3.3 million Soviet prisoners died in German camps in the Second World War, and about a quarter of the Allied prisoners held by Japan died, many on the Bataan Death March in 1942. The Geneva Conventions of 1929 and 1949 set the rules for prisoners.',
    },
  };
  const CARE = {
    name: () => (year() >= 1864 ? 'Let the Red Cross in and free prisoners' : 'Exchange prisoners and spare the wounded'), icon: 'heart', kind: 'pow',
    what: 'Prisoners are fed, inspected and swapped home. It costs a little gold, enemy soldiers surrender more easily (their defence drops 8%), countries blame you less for this war and like you a little more each month.',
    note: 'Henri Dunant founded the Red Cross in 1863 after the battle of Solferino, and the first Geneva Convention followed in 1864. Red Cross parcels kept many prisoners alive through both world wars.',
  };
  const TAC_ORDER = ['gas', 'uboat', 'bomb', 'scorch', 'harsh'];

  Object.assign(G, {
    TAC, CARE, TAC_ORDER,
    infamy(id) { return inf(this.c(id)); },
    // can `id` use tactic `k` in `war` right now?
    tacticCheck(id, war, k) {
      const y = year(), C = this.c(id), p = pol(war, id), enemy = enemiesIn(war, id)[0];
      if (k === 'gas') {
        if (y < 1915) return { ok: false, why: 'Poison gas was first used in war in 1915.' };
        const fs = this.frontsOf(id).filter((f) => f.war === war.id);
        if (!fs.length) return { ok: false, why: 'You have no front in this war.' };
        if (fs.every((f) => f.gasDay && f.gasDay[id] > this.S.day - 60)) return { ok: false, why: 'Your gas stocks are used up. They refill 60 days after the last attack.' };
        return { ok: true };
      }
      if (k === 'uboat') {
        if (y < 1915) return { ok: false, why: 'Submarines were not ready to blockade a country before 1915.' };
        if (!C.coastal) return { ok: false, why: 'You have no coastline.' };
        if (!subs(id)) return { ok: false, why: 'You need submarines. Build them in the Navy tab.' };
        return { ok: true };
      }
      if (k === 'bomb') {
        if (y < 1915) return { ok: false, why: 'Bombing from the air began in 1915.' };
        if (enemy && !this.armsAvailable(id, enemy).includes('air')) return { ok: false, why: 'You need an air force.' };
        return { ok: true };
      }
      if (k === 'scorch') {
        if (p.scorched) return { ok: false, why: 'You already burned your land in this war.' };
        if (this.occupiedShare(C) < 0.02) return { ok: false, why: 'Only possible once the enemy holds part of your land.' };
        return { ok: true };
      }
      return { ok: true };
    },
    tacticOn(id, war, k) {
      const p = pol(war, id);
      if (k === 'uboat') return !!p.uboat;
      if (k === 'bomb') return !!p.bomb;
      if (k === 'harsh') return p.pow === 'harsh';
      if (k === 'care') return p.pow === 'care';
      if (k === 'scorch') return !!p.scorched;
      if (k === 'gas') return this.frontsOf(id).some((f) => f.war === war.id && f.gas && f.gas.by === id && f.gas.until > this.S.day);
      return false;
    },
    useGas(id, war, fid) {
      const chk = this.tacticCheck(id, war, 'gas'); if (!chk.ok) return chk;
      const fs = this.frontsOf(id).filter((f) => f.war === war.id && !(f.gasDay && f.gasDay[id] > this.S.day - 60));
      const f = fs.find((x) => x.id === fid) || fs.sort((a, b) => this.frontTroops(b, id) - this.frontTroops(a, id))[0];
      const enemy = this.frontEnemy(f, id), banned = year() >= 1925;
      f.gas = { by: id, until: this.S.day + 30 };
      f.gasDay = f.gasDay || {}; f.gasDay[id] = this.S.day;
      f.morale[enemy] = Math.max(0, f.morale[enemy] - 15);
      worldRel(id, banned ? -12 : -6, friendsIn(war, id));
      this.addRel(id, enemy, -20);
      rep(id, banned ? -12 : -6);
      addInfamy(id, banned ? 18 : 10, war);
      this.log(`${this.c(id).name} used poison gas against ${this.c(enemy).name}${banned ? ', breaking the Geneva Protocol' : ''}. The world is horrified.`, logType([id, enemy]), [id, enemy]);
      return { ok: true, f };
    },
    scorchEarth(id, war) {
      const chk = this.tacticCheck(id, war, 'scorch'); if (!chk.ok) return chk;
      const C = this.c(id), p = pol(war, id);
      p.scorched = this.S.day;
      for (const f of this.frontsOf(id)) {
        if (f.war !== war.id || !onSoilOf(f, id)) continue;
        f.scorch = { by: id, until: this.S.day + 90 };
        const e = this.frontEnemy(f, id); f.morale[e] = Math.max(0, f.morale[e] - 10);
      }
      let burned = 0;
      for (const rid of this.owned[id] || []) { const r = this.S.regions[rid]; if (r.occ && r.occ.pct > 0) { r.gdp *= 0.75; burned++; } }
      addMod(C, { name: 'Scorched earth', days: 180, stab: -8 });
      worldRel(id, -1, friendsIn(war, id));
      addInfamy(id, 4, war);
      this.refreshStats(C);
      this.log(`${C.name} burned its own land ahead of the invader (${burned} region${burned === 1 ? '' : 's'}).`, logType([id], false), [id]);
      return { ok: true };
    },
    setTactic(id, war, k, on) {
      const p = pol(war, id), C = this.c(id), ens = enemiesIn(war, id), fr = friendsIn(war, id);
      if (on) { const chk = this.tacticCheck(id, war, k); if (!chk.ok) return chk; }
      const name = (k === 'care' ? CARE : TAC[k]).name();
      if (k === 'uboat') {
        if (!!p.uboat === on) return { ok: true };
        p.uboat = on;
        if (on) { for (const n of neutralsOf(war)) this.addRel(id, n.id, -5); addInfamy(id, 6, war); rep(id, -4); }
      } else if (k === 'bomb') {
        if (!!p.bomb === on) return { ok: true };
        p.bomb = on;
        if (on) { worldRel(id, -5, fr); for (const e of ens) this.addRel(id, e, -10); addInfamy(id, 6, war); rep(id, -5); }
      } else if (k === 'harsh' || k === 'care') {
        const was = p.pow || 'normal', want = on ? k : 'normal';
        if (was === want) return { ok: true };
        p.pow = want;
        if (want === 'harsh') { worldRel(id, -5, fr); for (const e of ens) this.addRel(id, e, -15); addInfamy(id, 6, war); rep(id, -5); }
        if (want === 'care') { worldRel(id, 3, fr, 60); for (const e of ens) this.addRel(id, e, 6); rep(id, 2); }
      } else return { ok: false, why: 'Unknown order.' };
      const E = ens.map((e) => this.c(e).name).slice(0, 2).join(' and ');
      const said = on ? {
        uboat: `${C.name} ordered unrestricted submarine warfare against ${E}. Neutral ships will be sunk too.`,
        bomb: `${C.name} is bombing the cities of ${E}.`,
        harsh: `${C.name} is mistreating prisoners taken from ${E}.`,
        care: year() >= 1864 ? `${C.name} let the Red Cross inspect its prisoner camps and is sending prisoners home.` : `${C.name} is exchanging prisoners with ${E} and sparing the wounded.`,
      }[k] : `${C.name} stopped: ${name.toLowerCase()}.`;
      this.log(said, logType([id].concat(ens), k === 'care'), [id].concat(ens));
      return { ok: true };
    },
  });

  // ---------------------------------------------------------------- battle effects
  const basePower = G.sidePower;
  G.sidePower = function (f, id, role, enemy, soilId) {
    const r = basePower.call(this, f, id, role, enemy, soilId);
    const day = this.S.day;
    let m = 1;
    if (f.gas && f.gas.by === id && f.gas.until > day) { const g = year() >= 1917 ? 1.25 : 1.4; m *= g; r.k.gas = g; }
    if (f.scorch && f.scorch.until > day && f.scorch.by !== id && soilId === f.scorch.by) { m *= 0.75; r.k.scorched = 1; }
    const war = warOf(f);
    if (war && role === 'def' && war.pol && war.pol[enemy]) {
      if (war.pol[enemy].pow === 'harsh') { m *= 1.15; r.k.noSurrender = 1; }
      if (war.pol[enemy].pow === 'care') m *= 0.92;
    }
    if (m !== 1) r.p *= m;
    return r;
  };
  const baseExplain = G.explain;
  G.explain = function (ki, kd, inv, def, soil) {
    let t = baseExplain.call(this, ki, kd, inv, def, soil) || '';
    const add = (s) => { t += (t ? ' ' : '') + s; };
    if (ki.gas) add(`${this.c(inv).name} used poison gas.`);
    if (kd.gas) add(`${this.c(def).name} used poison gas.`);
    if (ki.scorched) add(`${this.c(inv).name} found only burned land.`);
    if (kd.noSurrender) add(`${this.c(def).name}'s soldiers refused to surrender.`);
    return t;
  };

  // ================================================================== popularity
  const CRISES = {
    famine: { name: 'Famine', text: (c) => `Harvests have failed in ${c.name}. People are starving.` },
    quake: { name: 'Earthquake', text: (c) => `A great earthquake has struck ${c.name}. Cities lie in ruins.` },
    flood: { name: 'Floods', text: (c) => `Rivers have burst their banks across ${c.name}.` },
    plague: { name: () => (year() < 1700 ? 'Plague' : year() < 1900 ? 'Cholera' : year() >= 1918 && year() < 1921 ? 'Spanish flu' : 'Epidemic'), text: (c) => `Disease is spreading through ${c.name}.` },
  };
  const crisisName = (k) => { const n = CRISES[k].name; return typeof n === 'function' ? n() : n; };
  const crises = () => (G.S.crises = G.S.crises || {});

  const GOOD = {
    aid: { name: 'Send disaster aid', icon: 'tent',
      what: 'Ship food, medicine and money to a country in crisis. Costs about 3 weeks of your revenue. Big boost with them and their friends, and your reputation rises.',
      note: 'Herbert Hoover fed occupied Belgium during the First World War, and in 1921 his American Relief Administration fed about 10 million people in the Russian famine.' },
    refugees: { name: 'Take in refugees', icon: 'users',
      what: 'Open your borders to people fleeing war or disaster. Your stability drops for 8 months while camps fill, then the newcomers add to your workforce. Their country and the world think better of you.',
      note: 'France took in about 450,000 Spanish Republicans in 1939. Germany took in over a million people from Syria and elsewhere in 2015 and 2016, and Poland over a million Ukrainians from 2022.' },
    rebuild: { name: 'Rebuild a beaten enemy', icon: 'trend',
      what: 'Pay to rebuild a country you defeated in the last five years. Costs 2 months of revenue. Their economy grows, and the old enemy can become a friend.',
      note: 'The Marshall Plan sent about $13 billion to rebuild Western Europe from 1948. West Germany and Japan, beaten in 1945, became close allies of the United States.' },
    mediate: { name: 'Mediate peace', icon: 'scroll',
      what: 'Bring two warring countries to the table. Free. The odds rise with your reputation, your relations with both and how tired they are. If it works, both sides and the world like you more.',
      note: 'Theodore Roosevelt brokered peace between Russia and Japan at Portsmouth in 1905 and won the Nobel Peace Prize. Jimmy Carter brought Egypt and Israel together at Camp David in 1978.' },
    host: { name: () => (year() >= 1896 ? 'Host the Olympic Games' : year() >= 1851 ? "Host a World's Fair" : 'Hold a grand festival'), icon: 'star',
      what: 'Invite the world. Costs about a month of revenue and needs peace. Every country likes you more, your reputation rises, and for a year your people are proud and visitors spend money. Once every 4 years.',
      note: () => (year() >= 1896 ? 'The modern Olympics began in Athens in 1896. Hosts have used them as a showcase ever since, from Tokyo in 1964 to Beijing in 2008.' : year() >= 1851 ? "Britain's Great Exhibition of 1851 drew six million visitors to the Crystal Palace, and Paris built the Eiffel Tower for its fair of 1889." : 'Rulers have always won friends with great feasts, tournaments and games.') },
    culture: { name: () => (year() < 1450 ? 'Patronise poets and scholars abroad' : year() < 1900 ? 'Fund artists, schools and the press abroad' : year() < 1950 ? 'Spread your films, radio and universities' : 'Spread your films, music and universities'), icon: 'book',
      what: 'Costs 3% of your revenue. Every month, every country at peace with you likes you a little more (up to +40 from this alone), and your reputation slowly rises.',
      note: 'France founded the Alliance Française in 1883 and Britain the British Council in 1934. Hollywood films, jazz and later rock music made America popular far beyond its borders.' },
    liberate: { name: 'Free an occupied country', icon: 'flag',
      what: 'Hand land you hold back to the people it was taken from. A country that was wiped out comes back. You lose the land, but they become firm friends and the world cheers.',
      note: 'Allied armies freed France, Belgium, the Netherlands and Norway in 1944 and 1945, and all of them became lasting allies. In 1991 a coalition led by the United States freed Kuwait.' },
  };
  const nm = (o) => (typeof o.name === 'function' ? o.name() : o.name);
  const nt = (o) => (typeof o.note === 'function' ? o.note() : o.note);

  function revive(core, liberator) {
    const c = G.c(core);
    if (!c || c.alive) return;
    c.alive = true; G.aliveVer++; c.troops = 0; c.training = []; c.stability = 45; c.weariness = 0; c.overlord = null;
    c.treasury = Math.max(0, c.treasury || 0); c.mods = []; c.infamy = 0;
    G.log(`${c.name} is free again, thanks to ${G.c(liberator).name}.`, liberator === P() ? 'diplo' : 'world', [core, liberator]);
  }

  Object.assign(G, {
    GOOD, CRISES, crisisName,
    crisisOf(id) { const k = crises()[id]; return k && k.until > this.S.day ? k : null; },
    aidCost(id) { return months(this.c(id), 0.75); },
    canAid(me, to) {
      const cr = this.crisisOf(to);
      if (!cr) return { ok: false, why: 'They have no disaster right now.' };
      if (cr.aided && cr.aided.includes(me)) return { ok: false, why: 'You already sent aid for this disaster.' };
      if (this.atWarWith(me, to)) return { ok: false, why: 'You are at war with them.' };
      if (this.c(me).treasury < this.aidCost(me)) return { ok: false, why: 'Not enough money (' + U.money(this.aidCost(me)) + ').' };
      return { ok: true };
    },
    sendAid(me, to) {
      const chk = this.canAid(me, to); if (!chk.ok) return chk;
      const A = this.c(me), B = this.c(to), cr = this.crisisOf(to), cost = this.aidCost(me);
      A.treasury -= cost; B.treasury += cost * 0.6;
      cr.aided = (cr.aided || []).concat(me); cr.until = Math.max(this.S.day + 10, cr.until - 45);
      this.addRel(me, to, 22);
      for (const f of this.pactPartners(to, ['alliance', 'defensive'])) if (f !== me) this.addRel(me, f, 4);
      addMod(B, { name: 'Foreign aid', days: 120, stab: 4 });
      rep(me, 4);
      this.log(`${A.name} sent ${U.money(cost)} of aid to ${B.name} after the ${crisisName(cr.kind).toLowerCase()}.`, logType([me, to], true), [me, to]);
      return { ok: true, cost };
    },
    canTakeRefugees(me, from) {
      if (me === from) return { ok: false, why: '' };
      const cr = this.crisisOf(from), F = this.c(from);
      if (!cr && this.occupiedShare(F) < 0.1) return { ok: false, why: 'No one is fleeing from there right now.' };
      if ((flags()['ref:' + me + '>' + from] || 0) > this.S.day) return { ok: false, why: 'You took in their refugees recently.' };
      if (this.atWarWith(me, from)) return { ok: false, why: 'You are at war with them.' };
      return { ok: true, why: cr ? crisisName(cr.kind) : 'War' };
    },
    takeRefugees(me, from) {
      const chk = this.canTakeRefugees(me, from); if (!chk.ok) return chk;
      const A = this.c(me), F = this.c(from);
      flags()['ref:' + me + '>' + from] = this.S.day + 365;
      addMod(A, { name: 'Refugee camps', days: 240, stab: -6 });
      addMod(A, { name: 'Newcomers at work', days: 1100, income: 0.015 });
      const cap = this.S.regions[A.home] || this.S.regions[(this.owned[me] || [])[0]];
      const fromPop = U.sum(this.owned[from] || [], (r) => this.S.regions[r].pop);
      if (cap) cap.pop += fromPop * 0.01;
      this.addRel(me, from, 16);
      for (const o of this.alive()) if (o.id !== me && o.id !== from && !this.atWarWith(o.id, from)) this.addRel(me, o.id, 2.5);
      rep(me, 5);
      this.refreshStats(A);
      this.log(`${A.name} opened its borders to refugees from ${F.name}.`, logType([me, from], true), [me, from]);
      return { ok: true };
    },
    canRebuild(me, x) {
      const d = flags()['beat:' + me + '>' + x];
      if (d == null || !this.c(x) || !this.c(x).alive) return { ok: false, why: 'Only for a country you beat in the last five years.' };
      if (this.S.day - d > 1826) return { ok: false, why: 'That war ended too long ago.' };
      if (flags()['rebuilt:' + me + '>' + x]) return { ok: false, why: 'You already paid to rebuild them.' };
      if (this.atWarWith(me, x)) return { ok: false, why: 'You are at war with them again.' };
      if (this.c(me).treasury < months(this.c(me), 2)) return { ok: false, why: 'Not enough money (' + U.money(months(this.c(me), 2)) + ').' };
      return { ok: true };
    },
    rebuild(me, x) {
      const chk = this.canRebuild(me, x); if (!chk.ok) return chk;
      const A = this.c(me), X = this.c(x), cost = months(A, 2);
      A.treasury -= cost;
      flags()['rebuilt:' + me + '>' + x] = this.S.day;
      for (const rid of this.owned[x] || []) this.S.regions[rid].gdp *= 1.06;
      X.weariness = Math.max(0, X.weariness - 20);
      addMod(X, { name: 'Reconstruction aid', days: 365, stab: 8 });
      this.setRel(me, x, Math.max(25, this.rel(me, x) + 35));
      worldRel(me, 2, [x], 60);
      rep(me, 6);
      this.refreshStats(X);
      this.log(`${A.name} is paying ${U.money(cost)} to rebuild ${X.name}.`, logType([me, x], true), [me, x]);
      return { ok: true, cost };
    },
    mediationOdds(me, war) {
      const a = war.leadA, b = war.leadB, A = this.c(a), B = this.c(b);
      let p = 0.2 + (this.rel(me, a) + this.rel(me, b)) / 400 + (this.c(me).reputation - 50) / 200;
      if (A.weariness > 30 && B.weariness > 30) p += 0.2;
      if (Math.abs(war.score) < 20) p += 0.15;
      if (Math.abs(war.score) > 50) p -= 0.25; // the winner wants to finish the job
      if (this.S.day - war.start < 60) p -= 0.15;
      return U.clamp(p, 0.05, 0.9);
    },
    canMediate(me, war) {
      if (!war || inWar(war).has(me)) return { ok: false, why: 'You are in this war.' };
      if ((flags()['med:' + me + ':' + war.id] || 0) > this.S.day) return { ok: false, why: 'They turned you down recently. Try again in ' + (flags()['med:' + me + ':' + war.id] - this.S.day) + ' days.' };
      return { ok: true, odds: this.mediationOdds(me, war) };
    },
    mediate(me, war) {
      const chk = this.canMediate(me, war); if (!chk.ok) return chk;
      const a = war.leadA, b = war.leadB, names = `${this.c(a).name} and ${this.c(b).name}`;
      if (U.rng() < chk.odds) {
        const lead = war.score >= 0 ? a : b;
        this.makePeace(war, lead, 'white');
        this.addRel(me, a, 12); this.addRel(me, b, 12);
        worldRel(me, 2, [a, b], 60);
        rep(me, 6);
        this.log(`${this.c(me).name} brokered peace between ${names}.`, logType([me], true), [me, a, b]);
        return { ok: true, peace: true };
      }
      flags()['med:' + me + ':' + war.id] = this.S.day + 120;
      this.addRel(me, war.score >= 0 ? a : b, -4);
      return { ok: true, peace: false, why: `${names} refused to talk.` };
    },
    canHost(me) {
      const C = this.c(me);
      if (this.atWar(me)) return { ok: false, why: 'Not while you are at war.' };
      if ((flags()['host:' + me] || 0) > this.S.day) return { ok: false, why: 'You can host again in ' + Math.ceil((flags()['host:' + me] - this.S.day) / 30) + ' months.' };
      if (C.treasury < months(C, 1)) return { ok: false, why: 'Not enough money (' + U.money(months(C, 1)) + ').' };
      return { ok: true };
    },
    host(me) {
      const chk = this.canHost(me); if (!chk.ok) return chk;
      const C = this.c(me), cost = months(C, 1), name = nm(GOOD.host);
      C.treasury -= cost;
      flags()['host:' + me] = this.S.day + 365 * 4;
      worldRel(me, 5, [], 70);
      rep(me, 8);
      addMod(C, { name: name.replace(/^(Host|Hold) (the |a )?/, ''), days: 365, stab: 6, income: 0.02 });
      this.log(`${C.name}: ${name.toLowerCase().replace(/^host/, 'hosts').replace(/^hold/, 'holds')}. The world comes to visit.`, logType([me], true), [me]);
      return { ok: true, cost };
    },
    setCulture(me, on) { this.c(me).culture = !!on; return { ok: true }; },
    // regions `me` holds that belong to another people
    liberable(me) {
      const out = {};
      for (const rid of this.owned[me] || []) {
        const core = this.S.regions[rid].core;
        if (core && core !== me && this.c(core)) (out[core] = out[core] || []).push(rid);
      }
      return out;
    },
    liberate(me, core, rids) {
      rids = (rids || this.liberable(me)[core] || []).filter((r) => this.S.regions[r].owner === me);
      if (!rids.length) return { ok: false, why: 'You hold none of their land.' };
      if ((this.owned[me] || []).length - rids.length < 1) return { ok: false, why: 'That is all the land you have.' };
      if (this.atWarWith(me, core)) return { ok: false, why: 'You are at war with them.' };
      const wasDead = !this.c(core).alive;
      revive(core, me);
      for (const rid of rids) this.transferRegion(rid, core);
      this.setRel(me, core, Math.max(40, this.rel(me, core) + 30));
      worldRel(me, wasDead ? 4 : 2, [core], 70);
      rep(me, wasDead ? 10 : 6);
      if (!wasDead) this.log(`${this.c(me).name} handed ${rids.length} region${rids.length === 1 ? '' : 's'} back to ${this.c(core).name}.`, logType([me, core], true), [me, core]);
      return { ok: true, n: rids.length, revived: wasDead };
    },
  });

  // peace can force the loser to free the lands it took
  const baseTerms = G.peaceTerms;
  G.peaceTerms = function (war, me) {
    const r = baseTerms.call(this, war, me);
    const lead = this.sideOf(war, me) === 'a' ? war.leadA : war.leadB;
    if (me !== lead) return r;
    const held = this.liberable(r.enemyLead);
    const n = Object.values(held).reduce((s, l) => s + l.length, 0);
    if (n && (this.owned[r.enemyLead] || []).length > n) {
      const t = { type: 'liberate', need: 35, name: 'Free occupied nations', desc: `They hand back ${n} region${n === 1 ? '' : 's'} taken from ${Object.keys(held).map((k) => this.c(k).name).slice(0, 3).join(', ')}${Object.keys(held).length > 3 ? ' and others' : ''}. You get no land, but the freed countries and the world love you for it.` };
      t.ok = r.score >= t.need;
      const at = r.terms.findIndex((x) => x.type === 'cede');
      r.terms.splice(at >= 0 ? at + 1 : r.terms.length, 0, t);
    }
    return r;
  };
  const basePeace = G.makePeace;
  G.makePeace = function (war, winner, type) {
    if (type !== 'liberate') return basePeace.call(this, war, winner, type);
    const loser = this.sideOf(war, winner) === 'a' ? war.leadB : war.leadA;
    const held = this.liberable(loser);
    war._liberating = true;
    basePeace.call(this, war, winner, 'white');
    let n = 0;
    for (const core in held) {
      const rids = held[core].filter((r) => this.S.regions[r].owner === loser);
      if (!rids.length || (this.owned[loser] || []).length - rids.length < 1) continue;
      revive(core, winner);
      for (const rid of rids) this.transferRegion(rid, core);
      this.setRel(winner, core, Math.max(40, this.rel(winner, core) + 30));
      n += rids.length;
    }
    if (n) { worldRel(winner, 4, [loser], 70); rep(winner, 8); }
    this.log(`${this.c(loser).name} must free ${n} region${n === 1 ? '' : 's'} it took from others.`, mine([winner, loser]) ? 'war' : 'world', [winner, loser]);
  };

  // ================================================================== tribunals
  // sanctions are quiet embargoes that lift by themselves
  function reroute(a, b) { for (const t of G.S.trades) if (t.route && t.route.type === 'land' && t.route.via.some((x) => x === a || x === b)) t.reroute = true; }
  function sanction(by, on, days) {
    const k = by + '>' + on, S = G.S;
    if (S.embargoes[k]) return false;
    S.embargoes[k] = { since: S.day, sanction: true };
    if (G.tradeOf(by, on)) G.cancelTrade(by, on, { silent: true });
    reroute(by, on);
    (S.sanctions = S.sanctions || []).push({ by, on, until: S.day + days });
    return true;
  }
  function unsanction(s) {
    const k = s.by + '>' + s.on, e = G.S.embargoes[k];
    if (e && e.sanction) { delete G.S.embargoes[k]; reroute(s.by, s.on); }
  }
  function tribunal(id, judge, war) {
    const C = G.c(id), J = G.c(judge), S = G.S;
    const out = [];
    if (!C || !C.alive) return null;
    const modern = year() >= 1919;
    addMod(C, { name: modern ? 'War crimes trials' : 'Punished by the victors', days: 365, stab: -18 });
    rep(id, -15);
    out.push(modern ? 'Its leaders are put on trial for war crimes. Stability −18 for a year, reputation −15.' : 'The victors punish its rulers for the cruelty of the war. Stability −18 for a year, reputation −15.');
    let sanc = 0;
    for (const o of G.alive().slice().sort(() => U.rng() - 0.5)) {
      if (sanc >= 8) break;
      if (o.id === id || o.id === S.player || G.isFriend(o.id, id) || G.rel(o.id, id) >= 10 || G.embargoed(o.id, id)) continue;
      if (o.id !== judge && U.rng() < 0.4) continue;
      if (sanction(o.id, id, 730)) sanc++;
    }
    if (sanc) out.push(`${sanc} countr${sanc === 1 ? 'y places' : 'ies place'} sanctions on it for two years.`);
    // the court also takes land: first anything it took from others, else a border region for the judge
    const own = G.owned[id] || [];
    let rid = own.length > 1 ? own.find((r) => S.regions[r].core && S.regions[r].core !== id && G.c(S.regions[r].core)) : null;
    let to = rid ? S.regions[rid].core : null;
    if (!rid && own.length > 2 && G.c(judge).alive) { rid = own.find((r) => G.R[r].adj.some((a) => S.regions[a] && S.regions[a].owner === judge)); to = judge; }
    if (rid && to) {
      if (to !== judge) revive(to, judge);
      G.transferRegion(rid, to);
      out.push(`The court gives ${G.R[rid].name} to ${G.c(to).name}.`);
    }
    C.infamy = Math.max(0, inf(C) - 35);
    G.log(`${year() >= 1945 ? 'War crimes tribunal' : year() >= 1919 ? 'War crimes trial' : 'Justice of the victors'}: ${C.name} is judged for the way it fought. ${out.slice(1).join(' ')}`.trim(), mine([id, judge]) ? 'bad' : 'world', [id, judge]);
    void J;
    return out;
  }

  function victorJustice(id, war) {
    const C = G.c(id);
    worldRel(id, -6, friendsIn(war, id));
    rep(id, -6);
    let n = 0;
    for (const o of G.alive()) {
      if (n >= 2 || o.id === id || o.id === G.S.player || G.isFriend(o.id, id) || G.embargoed(o.id, id) || G.rel(o.id, id) > -25) continue;
      if (sanction(o.id, id, 365)) n++;
    }
    G.log(`No court will try ${C.name}: it won the war. But the world remembers what it did.`, mine([id]) ? 'bad' : 'world', [id]);
  }

  // ================================================================== daily and monthly
  function aiCrimes(war) {
    for (const id of war.a.concat(war.b)) {
      if (id === P()) continue;
      const C = G.c(id); if (!C || !C.alive) continue;
      const sc = G.scoreFor(war, id);
      let p = sc < -25 ? 0.16 : 0.035;
      if (C.gov === 'dem' || C.gov === 'rep') p *= 0.3;
      if (C.ai === 'agg') p *= 2;
      if (U.rng() > p) continue;
      const opts = [];
      if (G.tacticCheck(id, war, 'gas').ok) opts.push(() => G.useGas(id, war));
      if (!G.tacticOn(id, war, 'uboat') && G.tacticCheck(id, war, 'uboat').ok) opts.push(() => G.setTactic(id, war, 'uboat', true));
      if (!G.tacticOn(id, war, 'bomb') && G.tacticCheck(id, war, 'bomb').ok) opts.push(() => G.setTactic(id, war, 'bomb', true));
      if (!G.tacticOn(id, war, 'harsh') && !G.tacticOn(id, war, 'care') && U.rng() < 0.35) opts.push(() => G.setTactic(id, war, 'harsh', true));
      if (G.tacticCheck(id, war, 'scorch').ok && sc < -10) opts.push(() => G.scorchEarth(id, war));
      if (opts.length) { U.pick(opts)(); break; }
    }
    // decent countries let the Red Cross in early on
    for (const id of war.a.concat(war.b)) {
      if (id === P()) continue;
      const C = G.c(id), p = pol(war, id);
      if (!p.pow && G.S.day - war.start > 30 && (C.gov === 'dem' || C.gov === 'rep') && U.rng() < 0.08) p.pow = 'care';
    }
  }

  function monthly(S) {
    // world events: disasters strike AI countries now and then
    if (U.rng() < 0.55) {
      const cands = G.alive().filter((c) => c.id !== S.player && !G.crisisOf(c.id) && (G.owned[c.id] || []).length);
      if (cands.length) {
        const c = U.pick(cands), kind = U.pick(Object.keys(CRISES));
        crises()[c.id] = { kind, start: S.day, until: S.day + 150 };
        addMod(c, { name: crisisName(kind), days: 150, stab: -8, income: -0.05 });
        G.log(`${crisisName(kind)} in ${c.name}. ${CRISES[kind].text(c)} They need help.`, 'world', [c.id]);
      }
    }
    for (const k in crises()) if (crises()[k].until <= S.day || !G.c(k) || !G.c(k).alive) delete crises()[k];
    // lift sanctions that ran out
    if (S.sanctions) {
      for (const s of S.sanctions) if (s.until <= S.day) unsanction(s);
      S.sanctions = S.sanctions.filter((s) => s.until > S.day);
    }
    // war crimes keep costing you while they go on
    const caring = new Set();
    for (const war of S.wars) {
      for (const id of war.a.concat(war.b)) {
        const p = (war.pol || {})[id]; if (!p) continue;
        const fr = friendsIn(war, id), ens = enemiesIn(war, id);
        if (p.bomb) { addInfamy(id, 1.5, war); worldRel(id, -1.2, fr); }
        if (p.pow === 'harsh') { addInfamy(id, 2, war); for (const e of ens) G.addRel(id, e, -3); worldRel(id, -0.8, fr.concat(ens)); }
        if (p.pow === 'care') { caring.add(id); worldRel(id, 0.6, fr.concat(ens), 40); }
        if (p.uboat && subs(id)) {
          addInfamy(id, 1, war);
          const enemySide = G.sideOf(war, id) === 'a' ? 'b' : 'a';
          let joined = false;
          for (const n of neutralsOf(war)) {
            const trades = S.trades.some((t) => (ens.includes(t.a) && t.b === n.id) || (ens.includes(t.b) && t.a === n.id));
            G.addRel(id, n.id, trades ? -4 : -2);
            if (joined || !trades || G.isFriend(n.id, id) || n.id === S.player || G.rel(n.id, id) > -15) continue;
            if (S.flags['truce:' + U.key(n.id, id)] > S.day) continue;
            if (G.strength(n) < G.strength(G.c(id)) * 0.4 || U.rng() > 0.12) continue;
            G.joinWar(war, n.id, enemySide, true);
            joined = true;
            G.log(`${n.name} declared war on ${G.c(id).name} after its submarines sank ${n.name}'s ships.`, mine([id]) ? 'bad' : 'world', [n.id, id]);
          }
        }
      }
      aiCrimes(war);
    }
    for (const c of G.alive()) {
      if (inf(c) > 0) c.infamy = Math.max(0, inf(c) - (caring.has(c.id) ? 3 : 1.5));
      if (inf(c) > 40) worldRel(c.id, -0.5);
      if (c.culture) {
        for (const o of G.alive()) if (o.id !== c.id && !G.atWarWith(o.id, c.id) && G.rel(c.id, o.id) < 40) G.addRel(c.id, o.id, 0.8);
        if (c.reputation < 85) rep(c.id, 0.4);
      }
    }
  }

  G.register({
    preDaily(S) {
      for (const war of S.wars) {
        for (const f of war.fronts) {
          if (f.scorch && f.scorch.until > S.day) { const e = G.frontEnemy(f, f.scorch.by); if (f.supply[e] != null) f.supply[e] = Math.max(0, f.supply[e] - 2.5); }
          else if (f.scorch) delete f.scorch;
          if (f.gas && f.gas.until <= S.day) delete f.gas;
        }
        if (!war.pol) continue;
        for (const id in war.pol) {
          const p = war.pol[id], C = G.c(id);
          if (!C || !C.alive || !inWar(war).has(id)) continue;
          const ens = enemiesIn(war, id);
          if (p.bomb) {
            for (const e of ens) { const E = G.c(e); E.weariness = U.clamp(E.weariness + 0.12 * G.gov(E).weariness, 0, 100); }
            C.weariness = U.clamp(C.weariness + 0.04 * G.gov(C).weariness, 0, 100);
            for (const f of G.frontsOf(id)) if (f.war === war.id) { const e = G.frontEnemy(f, id); f.morale[e] = Math.max(0, f.morale[e] - 0.1); }
          }
          if (p.uboat && subs(id)) {
            const side = G.sideOf(war, id);
            war.blockade[side] = (war.blockade[side] || 0) + 0.5;
            for (const f of war.fronts) if (f.type === 'overseas' && (ens.includes(f.x) || ens.includes(f.y))) {
              const e = ens.includes(f.x) ? f.x : f.y; f.supply[e] = Math.max(0, f.supply[e] - 1);
            }
          }
        }
      }
    },
    daily(S) { if (S.day % 30 === 7) monthly(S); },
    budget(c, b) {
      let sup = b.exp.supply || 0;
      for (const war of G.warsOf(c.id)) {
        const p = (war.pol || {})[c.id]; if (!p) continue;
        let s = 0; for (const f of G.frontsOf(c.id)) if (f.war === war.id) s += G.frontTroops(f, c.id) * CONFIG.war.supplyCostPer1kPerDay * c.costFactor * G.S.eraScale;
        if (p.pow === 'harsh' && b.exp.supply) b.exp.supply -= s * 0.15;
        if (p.pow === 'care') b.exp.prisoners = (b.exp.prisoners || 0) + s * 0.06 + 0.0002;
        if (p.bomb) b.exp.bombing = (b.exp.bombing || 0) + s * 0.25 + 0.0004 * G.S.eraScale;
      }
      if (c.culture) b.exp.culture = rev(c) * 0.03;
      void sup;
    },
    evaluate(kind, from, to, add) {
      const i = inf(G.c(from));
      if (i >= 3) add('War crimes', -i * 0.5);
      const cr = G.crisisOf(to);
      if (cr && cr.aided && cr.aided.includes(from)) add('You sent aid', 8);
    },
    peace(war, winner, loser, type) {
      const S = G.S, wSide = G.sideOf(war, winner);
      const winners = wSide === 'a' ? war.a : war.b, losers = wSide === 'a' ? war.b : war.a;
      if (['reparations', 'cede', 'vassal', 'annex'].includes(type) || war._liberating) for (const w of winners) for (const l of losers) S.flags['beat:' + w + '>' + l] = S.day;
      const crimes = war.crimes || {};
      // only a real victory brings a court; a white peace lets everyone walk away
      const victory = type !== 'white' || war._liberating;
      const report = [];
      if (victory) {
        for (const l of losers) if ((crimes[l] || 0) >= 12) { const r = tribunal(l, winner, war); if (r) report.push([l, r]); }
        for (const w of winners) if ((crimes[w] || 0) >= 18) victorJustice(w, war);
      }
      const me = S.player;
      const mineRep = report.find(([l]) => l === me);
      if (mineRep) {
        UI.modal(`<h2>${year() >= 1919 ? 'War crimes tribunal' : 'Justice of the victors'}</h2><p class="sub">${U.esc(G.c(winner).name)} and its allies judge you for the way you fought${year() >= 1919 ? ', like the Nuremberg and Tokyo trials of 1945 to 1948' : ''}.</p>
          <ul>${mineRep[1].map((x) => `<li>${U.esc(x)}</li>`).join('')}</ul>
          <div class="btnrow">${UI.btn('Accept the verdict', 'closeModal', null, { cls: 'primary' })}</div>`, { pause: true });
      } else if (report.length && winners.includes(me)) {
        const [l, r] = report[0];
        UI.toast(`Tribunal: ${G.c(l).name}'s leaders go on trial. ${r.length > 1 ? r[1] : ''}`, 'good');
      }
    },
    countryDied(id) { delete crises()[id]; },
  });

  // ================================================================== UI
  const findWar = (wid) => G.S.wars.find((w) => w.id === wid);

  function tacticRow(war, k, compact) {
    const me = P(), T = k === 'care' ? CARE : TAC[k];
    const on = G.tacticOn(me, war, k), chk = G.tacticCheck(me, war, k);
    let btn;
    if (k === 'gas') btn = UI.btn('Gas attack', 'useGas', war.id, { cls: 'sm danger', disabled: !chk.ok, tip: chk.why || '' });
    else if (k === 'scorch') btn = UI.btn(on ? 'Done' : 'Burn the land', 'scorch', war.id, { cls: 'sm danger', disabled: !chk.ok, tip: chk.why || '' });
    else btn = UI.btn(on ? 'Stop' : 'Order it', 'setTactic', war.id + ':' + k + ':' + (on ? 0 : 1), { cls: 'sm ' + (on ? '' : k === 'care' ? 'primary' : 'danger'), disabled: !on && !chk.ok, tip: chk.why || '' });
    const state = on ? `<span class="tag ${k === 'care' ? 'good' : 'bad'}">${k === 'gas' ? 'Gas on the front' : k === 'scorch' ? 'Used' : 'In force'}</span>` : '';
    if (compact) return `<div class="row conduct-row" title="${U.esc(T.what)}">${Icons.svg(T.icon, 16)}<b>${U.esc(T.name())}</b>${state}${!chk.ok && !on ? `<small class="dim">${U.esc(chk.why)}</small>` : ''}${btn}</div>`;
    return `<div class="choice static ${chk.ok || on ? '' : 'dimmed'}"><b>${Icons.svg(T.icon, 16)} ${U.esc(T.name())} ${state}</b><small>${U.esc(T.what)}</small>
      <small class="dim"><i>History:</i> ${U.esc(T.note)}</small>${!chk.ok && !on ? `<small class="neg">${U.esc(chk.why)}</small>` : ''}${btn}</div>`;
  }

  function conductModal(wid) {
    const war = findWar(wid); if (!war) return;
    UI._conduct = wid;
    const me = P(), ens = enemiesIn(war, me).map((e) => G.c(e).name).join(', ');
    UI.modal(`<h2>Conduct of the war</h2>
      <p class="sub">Against ${U.esc(ens)}. Your infamy: <b class="${inf(G.P) > 30 ? 'neg' : ''}">${Math.round(inf(G.P))}</b>/100. War crimes give you an edge now and cost you with every country. If you lose a war after committing them, a tribunal can try your leaders, sanction you and take land.</p>
      <h4 class="list-h">War crimes</h4><div class="choices">${TAC_ORDER.map((k) => tacticRow(war, k)).join('')}</div>
      <h4 class="list-h">Humane conduct</h4><div class="choices">${tacticRow(war, 'care')}</div>
      <div class="btnrow">${UI.btn('Done', 'closeConduct', null, { cls: 'primary' })}</div>`, { pause: true, size: 'wide' });
  }
  const reopen = () => { if (UI._conduct) conductModal(UI._conduct); };
  UI.on('openConduct', (wid) => conductModal(wid));
  UI.on('closeConduct', () => { UI._conduct = null; UI.closeModal(); });
  UI.on('useGas', (wid) => {
    const war = findWar(wid); if (!war) return;
    const r = G.useGas(P(), war);
    UI.toast(r.ok ? `Gas released on the ${G.c(G.frontEnemy(r.f, P())).name} front. The world is horrified.` : r.why, r.ok ? 'bad' : 'info');
    reopen();
  });
  UI.on('scorch', (wid) => {
    const war = findWar(wid); if (!war) return;
    const r = G.scorchEarth(P(), war);
    UI.toast(r.ok ? 'Your army burns everything in the invader\'s path.' : r.why, r.ok ? 'bad' : 'info');
    reopen();
  });
  UI.on('setTactic', (arg) => {
    const [wid, k, on] = arg.split(':');
    const war = findWar(wid); if (!war) return;
    const r = G.setTactic(P(), war, k, on === '1');
    UI.toast(r.ok ? `${(k === 'care' ? CARE : TAC[k]).name()}: ${on === '1' ? 'ordered' : 'stopped'}.` : r.why, r.ok ? (k === 'care' ? 'good' : 'bad') : 'info');
    reopen();
  });
  UI.conductBlock = (war) => `<h4 class="list-h">Conduct of the war ${UI.btn('', 'openConduct', war.id, { cls: 'sm ghost', icon: 'flame', tip: 'War crimes and humane conduct, with history' })}</h4>
    ${TAC_ORDER.concat('care').map((k) => tacticRow(war, k, true)).join('')}`;

  // ---------------------------------------------------------------- goodwill actions
  const goodTip = (k) => `${nm(GOOD[k])}: ${GOOD[k].what}`;
  UI.on('aid', (id) => { const r = G.sendAid(P(), id); UI.toast(r.ok ? `Aid is on its way to ${G.c(id).name} (${U.money(r.cost)}).` : r.why, r.ok ? 'good' : 'bad'); });
  UI.on('refugees', (id) => { const r = G.takeRefugees(P(), id); UI.toast(r.ok ? `You opened your borders to refugees from ${G.c(id).name}.` : r.why, r.ok ? 'good' : 'bad'); });
  UI.on('rebuild', (id) => { const r = G.rebuild(P(), id); UI.toast(r.ok ? `You are rebuilding ${G.c(id).name} (${U.money(r.cost)}).` : r.why, r.ok ? 'good' : 'bad'); });
  UI.on('mediate', (wid) => {
    const war = findWar(wid); if (!war) return;
    const r = G.mediate(P(), war);
    UI.toast(!r.ok ? r.why : r.peace ? 'Peace! Both sides thank you.' : r.why, r.ok && r.peace ? 'good' : 'bad');
  });
  UI.on('host', () => { const r = G.host(P()); UI.toast(r.ok ? `${nm(GOOD.host)}: the world is coming (${U.money(r.cost)}).` : r.why, r.ok ? 'good' : 'bad'); });
  UI.on('culture', () => { G.setCulture(P(), !G.P.culture); UI.toast(G.P.culture ? `${nm(GOOD.culture)}: started.` : 'Culture funding stopped.', 'info'); });
  UI.on('liberate', (core) => { const r = G.liberate(P(), core); UI.toast(r.ok ? (r.revived ? `${G.c(core).name} is free again.` : `You handed ${r.n} region${r.n === 1 ? '' : 's'} back to ${G.c(core).name}.`) : r.why, r.ok ? 'good' : 'bad'); });
  UI.on('openStanding', () => standingModal());

  function goodRow(k, label, act, arg, chk, extra) {
    const G_ = GOOD[k];
    return `<div class="choice static ${chk.ok ? '' : 'dimmed'}"><b>${Icons.svg(G_.icon, 16)} ${U.esc(label || nm(G_))}</b><small>${U.esc(G_.what)}${extra ? ' ' + U.esc(extra) : ''}</small>
      <small class="dim"><i>History:</i> ${U.esc(nt(G_))}</small>${!chk.ok ? `<small class="neg">${U.esc(chk.why)}</small>` : ''}${UI.btn(chk.ok ? 'Do it' : 'Not now', act, arg, { cls: 'sm ' + (chk.ok ? 'primary' : ''), disabled: !chk.ok })}</div>`;
  }

  function standingModal() {
    const me = P(), C = G.P;
    let h = `<h2>Your standing in the world</h2>
      <p class="sub">Reputation ${Math.round(C.reputation)}/100 · Infamy ${Math.round(inf(C))}/100${inf(C) >= 3 ? ` (costs you ${Math.round(inf(C) * 0.5)} points in every treaty talk)` : ''}</p><div class="choices">`;
    const hc = G.canHost(me);
    h += goodRow('host', null, 'host', null, hc);
    h += `<div class="choice static"><b>${Icons.svg('book', 16)} ${U.esc(nm(GOOD.culture))} ${C.culture ? '<span class="tag good">Funded</span>' : ''}</b><small>${U.esc(GOOD.culture.what)}${C.culture ? ' Now costing ' + U.money(rev(C) * 0.03) + '/day.' : ''}</small>
      <small class="dim"><i>History:</i> ${U.esc(nt(GOOD.culture))}</small>${UI.btn(C.culture ? 'Stop funding' : 'Start funding', 'culture', null, { cls: 'sm ' + (C.culture ? '' : 'primary') })}</div>`;
    h += '</div>';
    const cr = Object.keys(crises()).filter((id) => G.crisisOf(id) && id !== me);
    h += `<h4 class="list-h">Disasters and refugees</h4>`;
    h += cr.length ? cr.map((id) => {
      const a = G.canAid(me, id), rf = G.canTakeRefugees(me, id);
      return `<div class="row">${UI.countryLink(id)}<span class="tag bad">${U.esc(crisisName(crises()[id].kind))}</span>${UI.btn('Aid ' + U.money(G.aidCost(me)), 'aid', id, { cls: 'sm primary', disabled: !a.ok, tip: a.ok ? goodTip('aid') : a.why })}${UI.btn('Refugees', 'refugees', id, { cls: 'sm', disabled: !rf.ok, tip: rf.ok ? goodTip('refugees') : rf.why })}</div>`;
    }).join('') + `<p class="hint">${U.esc(GOOD.aid.note)}</p>` : '<p class="hint">No disasters right now. They strike now and then; you will see them in the world news.</p>';
    const others = G.S.wars.filter((w) => !inWar(w).has(me));
    h += `<h4 class="list-h">Wars you could end</h4>`;
    h += others.length ? others.slice(0, 8).map((w) => {
      const m = G.canMediate(me, w);
      return `<div class="row">${UI.countryLink(w.leadA)}<span class="dim">vs</span>${UI.countryLink(w.leadB)}${m.ok ? `<small>${Math.round(m.odds * 100)}% chance</small>` : ''}${UI.btn('Mediate', 'mediate', w.id, { cls: 'sm primary', disabled: !m.ok, tip: m.ok ? goodTip('mediate') : m.why })}</div>`;
    }).join('') + `<p class="hint">${U.esc(GOOD.mediate.note)}</p>` : '<p class="hint">No wars between other countries right now.</p>';
    const beat = Object.keys(flags()).filter((k) => k.startsWith('beat:' + me + '>')).map((k) => k.split('>')[1]).filter((x) => G.c(x) && G.c(x).alive);
    if (beat.length) {
      h += `<h4 class="list-h">Rebuild a beaten enemy</h4>` + beat.map((x) => { const r = G.canRebuild(me, x); return `<div class="row">${UI.countryLink(x)}${UI.btn('Rebuild ' + U.money(months(C, 2)), 'rebuild', x, { cls: 'sm primary', disabled: !r.ok, tip: r.ok ? goodTip('rebuild') : r.why })}</div>`; }).join('') + `<p class="hint">${U.esc(GOOD.rebuild.note)}</p>`;
    }
    const lib = G.liberable(me);
    if (Object.keys(lib).length) {
      h += `<h4 class="list-h">Land you hold that belongs to others</h4>` + Object.keys(lib).map((core) => `<div class="row">${UI.countryLink(core)}${G.c(core).alive ? '' : '<span class="tag">gone</span>'}<small>${lib[core].length} region${lib[core].length === 1 ? '' : 's'}</small>${UI.btn('Free them', 'liberate', core, { cls: 'sm primary', tip: goodTip('liberate') })}</div>`).join('') + `<p class="hint">${U.esc(GOOD.liberate.note)}</p>`;
    }
    h += `<div class="btnrow">${UI.btn('Close', 'closeModal', null, { cls: 'primary' })}</div>`;
    UI.modal(h, { pause: true, size: 'wide' });
  }
  UI.on('closeModal', () => UI.closeModal());
  UI.standingModal = standingModal;

  // the country panel: goodwill with this country
  UI.extras.push((c) => {
    const me = P();
    if (!c || c.id === me || !c.alive) return '';
    const rows = [];
    const cr = G.crisisOf(c.id);
    if (cr) { const a = G.canAid(me, c.id); rows.push(`<div class="row"><span class="tag bad">${U.esc(crisisName(cr.kind))}</span>${UI.btn('Send aid ' + U.money(G.aidCost(me)), 'aid', c.id, { cls: 'sm primary', disabled: !a.ok, tip: a.ok ? goodTip('aid') : a.why })}</div>`); }
    const rf = G.canTakeRefugees(me, c.id);
    if (rf.ok) rows.push(`<div class="row"><small>People are fleeing ${U.esc(c.name)}.</small>${UI.btn('Take refugees', 'refugees', c.id, { cls: 'sm', tip: goodTip('refugees') })}</div>`);
    const rb = G.canRebuild(me, c.id);
    if (rb.ok) rows.push(`<div class="row"><small>You beat them recently.</small>${UI.btn('Rebuild them', 'rebuild', c.id, { cls: 'sm primary', tip: goodTip('rebuild') })}</div>`);
    for (const w of G.warsOf(c.id)) { const m = G.canMediate(me, w); if (m.ok) rows.push(`<div class="row"><small>At war: ${U.esc(G.c(w.leadA).name)} vs ${U.esc(G.c(w.leadB).name)}, ${Math.round(m.odds * 100)}% chance</small>${UI.btn('Mediate', 'mediate', w.id, { cls: 'sm', tip: goodTip('mediate') })}</div>`); }
    if (inf(c) >= 10) rows.push(`<p class="hint neg">Infamy ${Math.round(inf(c))}: they have committed war crimes.</p>`);
    return rows.length ? UI.section('Goodwill', rows.join(''), 'globe') : '';
  });

  // the Diplomacy tab gets a world standing section
  const dt = UI.tabs.find((t) => t.id === 'diplomacy');
  if (dt) {
    const base = dt.render;
    dt.render = function () {
      const C = G.P, n = Object.keys(crises()).filter((id) => G.crisisOf(id)).length;
      return UI.section('World standing', UI.kv([
        ['Infamy', `${UI.bar(inf(C), 100, inf(C) > 30 ? 'bad' : 'warn')} ${Math.round(inf(C))}`],
        ['Culture abroad', C.culture ? 'Funded' : 'Not funded'],
        ['Disasters in the world', n || 'None'],
      ]) + `<div class="btnrow">${UI.btn('Win friends…', 'openStanding', null, { cls: 'primary', icon: 'globe' })}</div>`, 'globe') + base.call(this);
    };
  }

  // round menu buttons
  UI.radialExtras = UI.radialExtras || [];
  UI.radialExtras.push((out, rid) => {
    if (!rid) return;
    const me = P(), reg = G.S.regions[rid], owner = reg && reg.owner;
    if (!owner) return;
    if (owner === me) {
      out.push({ icon: 'globe', tip: 'World standing: win friends', tone: 'good', run: () => standingModal() });
      if (reg.core && reg.core !== me && G.c(reg.core)) out.push({ icon: 'flag', tip: `Free this land: give it back to ${G.c(reg.core).name}`, tone: 'good', run: () => UI.act('liberate', reg.core) });
      return;
    }
    const war = G.warBetween(me, owner);
    if (war) { out.push({ icon: 'flame', tip: 'Conduct of the war: war crimes or the Red Cross', tone: 'bad', run: () => conductModal(war.id) }); return; }
    const cr = G.crisisOf(owner);
    if (cr) { const a = G.canAid(me, owner); out.push({ icon: 'tent', tip: a.ok ? `Send aid for the ${crisisName(cr.kind).toLowerCase()} (${U.money(G.aidCost(me))})` : a.why, tone: 'good', disabled: !a.ok, run: () => UI.act('aid', owner) }); }
    if (G.canTakeRefugees(me, owner).ok) out.push({ icon: 'users', tip: 'Take in refugees', tone: 'good', run: () => UI.act('refugees', owner) });
    if (G.canRebuild(me, owner).ok) out.push({ icon: 'trend', tip: 'Rebuild them (' + U.money(months(G.P, 2)) + ')', tone: 'good', run: () => UI.act('rebuild', owner) });
    const ow = G.warsOf(owner).find((w) => G.canMediate(me, w).ok);
    if (ow) out.push({ icon: 'scroll', tip: `Mediate peace: ${G.c(ow.leadA).name} vs ${G.c(ow.leadB).name} (${Math.round(G.mediationOdds(me, ow) * 100)}% chance)`, tone: 'good', run: () => UI.act('mediate', ow.id) });
  });
})();

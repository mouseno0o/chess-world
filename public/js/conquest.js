/*
 * World Conquest: a turn-based territory strategy game on a 42-territory world map (6 continents).
 * Rules engine, bots and move ratings, shared by the browser and both servers.
 *
 * Turn: reinforce (territories / 3, min 3, + continent bonuses + card sets) -> attack (dice, up to
 * 3 v 2, ties to the defender) -> fortify (one move along your own territories). Conquer at least
 * one territory in a turn to draw a card. Own every territory to win.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Conquest = factory();
})(this, function () {
  'use strict';

  const CONTINENTS = [
    { id: 'na', name: 'North America', bonus: 5 },
    { id: 'sa', name: 'South America', bonus: 2 },
    { id: 'eu', name: 'Europe', bonus: 5 },
    { id: 'af', name: 'Africa', bonus: 3 },
    { id: 'as', name: 'Asia', bonus: 7 },
    { id: 'oc', name: 'Oceania', bonus: 2 },
  ];
  // [key, name, continent]. Shapes come from conquest-map.js (real coastlines, our own regions).
  const TERR = [
    ['beringia', 'Beringia', 'na'], ['yukon', 'Yukon Wilds', 'na'], ['hudson', 'Hudson Shield', 'na'], ['laurentia', 'Laurentia', 'na'],
    ['greenland', 'Greenland', 'na'], ['frontier', 'Western Frontier', 'na'], ['seaboard', 'Eastern Seaboard', 'na'], ['mesoamerica', 'Mesoamerica', 'na'],
    ['caribe', 'Caribbean Coast', 'sa'], ['andes', 'Andean Highlands', 'sa'], ['brazil', 'Amazon Basin', 'sa'], ['pampas', 'Southern Cone', 'sa'],
    ['nordic', 'Norden', 'eu'], ['britannia', 'Britannia', 'eu'], ['iberia', 'Iberia', 'eu'], ['gallia', 'Gallia', 'eu'],
    ['mittel', 'Mitteleuropa', 'eu'], ['adriatic', 'Adriatic & Balkans', 'eu'], ['ruthenia', 'Ruthenia', 'eu'],
    ['maghreb', 'Maghreb', 'af'], ['nile', 'Nile Valley', 'af'], ['sahel', 'Sahel & Guinea Coast', 'af'], ['congo', 'Congo Basin', 'af'],
    ['horn', 'East Africa', 'af'], ['cape', 'Southern Africa', 'af'],
    ['levant', 'Anatolia & Levant', 'as'], ['arabia', 'Arabia', 'as'], ['persia', 'Persia & Indus', 'as'], ['steppe', 'Kazakh Steppe', 'as'],
    ['hindustan', 'Hindustan', 'as'], ['urals', 'Urals', 'as'], ['tunguska', 'Central Siberia', 'as'], ['okhotsk', 'Okhotsk Coast', 'as'],
    ['mongolia', 'Mongolia', 'as'], ['tibet', 'Tibet & Xinjiang', 'as'], ['cathay', 'Cathay', 'as'], ['japan', 'Japan', 'as'], ['indochina', 'Indochina', 'as'],
    ['sunda', 'Sundaland', 'oc'], ['papua', 'Melanesia', 'oc'], ['westralia', 'Western Australia', 'oc'], ['eastralia', 'Tasman Coast', 'oc'],
  ];
  // land borders (checked against the map by scripts/test-conquest.js), then sea routes
  const LAND = ('adriatic-gallia adriatic-levant adriatic-mittel adriatic-ruthenia andes-brazil andes-caribe andes-pampas arabia-levant ' +
    'arabia-persia beringia-yukon brazil-caribe brazil-pampas cape-congo cape-horn caribe-mesoamerica cathay-indochina ' +
    'cathay-mongolia cathay-okhotsk cathay-tibet cathay-tunguska congo-horn congo-nile congo-sahel eastralia-westralia ' +
    'frontier-hudson frontier-mesoamerica frontier-seaboard frontier-yukon gallia-iberia gallia-mittel hindustan-indochina ' +
    'hindustan-persia hindustan-tibet horn-nile hudson-laurentia hudson-seaboard hudson-yukon indochina-sunda indochina-tibet ' +
    'laurentia-seaboard levant-nile levant-persia levant-ruthenia levant-urals maghreb-nile maghreb-sahel ' +
    'mesoamerica-seaboard mittel-nordic mittel-ruthenia mongolia-tibet mongolia-tunguska mongolia-urals nile-sahel ' +
    'nordic-ruthenia okhotsk-tunguska papua-sunda persia-steppe persia-tibet ruthenia-urals steppe-tibet steppe-urals ' +
    'tibet-urals tunguska-urals').split(' ');
  const SEA = ('beringia-okhotsk greenland-laurentia greenland-hudson greenland-nordic nordic-britannia britannia-gallia iberia-maghreb ' +
    'adriatic-maghreb arabia-horn arabia-nile brazil-sahel sunda-westralia papua-eastralia japan-cathay japan-okhotsk').split(' ');
  const LINKS = LAND.concat(SEA);

  const N = TERR.length;
  const KEY = {};
  TERR.forEach((t, i) => { KEY[t[0]] = i; });
  const TERRITORIES = TERR.map((t, i) => ({ id: i, key: t[0], name: t[1], continent: t[2], adj: [] }));
  for (const l of LINKS) {
    const [a, b] = l.split('-').map(k => KEY[k]);
    if (a == null || b == null || TERRITORIES[a].adj.includes(b)) throw new Error('bad link ' + l);
    TERRITORIES[a].adj.push(b); TERRITORIES[b].adj.push(a);
  }
  const ADJ = TERRITORIES.map(t => t.adj);
  const CONT = CONTINENTS.map(c => Object.assign({}, c, { members: TERRITORIES.filter(t => t.continent === c.id).map(t => t.id) }));
  const CONT_OF = TERRITORIES.map(t => CONT.findIndex(c => c.id === t.continent));

  const COLORS = [
    { name: 'Red', hex: '#e2524a' }, { name: 'Blue', hex: '#4a86e8' }, { name: 'Green', hex: '#43b36a' },
    { name: 'Gold', hex: '#e3b23c' }, { name: 'Purple', hex: '#9b62e0' }, { name: 'Teal', hex: '#34bfbf' },
  ];
  // Classic counts. They include the one army you put on each territory you claim, so the map starts empty.
  const START_ARMIES = { 2: 40, 3: 35, 4: 30, 5: 25, 6: 20 };
  const SETUP_BATCH = 3; // after every territory is claimed, players place up to this many per setup turn
  const SYMBOLS = ['infantry', 'cavalry', 'artillery'];
  // sloppy: chance of a random placement; minWin: least odds it will attack at; fortify: moves armies at all
const BOT_LEVELS = {
    easy: { noise: 1.5, eager: 1, sloppy: 0.4, minWin: 0.7, fortify: false },
    normal: { noise: 1, eager: 0.05, sloppy: 0.15, minWin: 0.3, fortify: true },
    hard: { noise: 0, eager: 0, sloppy: 0, minWin: 0, fortify: true },
  };

  const MOB = 0.25;
  const clone = s => JSON.parse(JSON.stringify(s));
  function shuffle(a, rng) {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function tradeValue(n) { return n < 6 ? [4, 6, 8, 10, 12, 15][n] : 15 + 5 * (n - 5); }

  // ------------------------------------------------------------------ setup
  /**
   * players: [{ id, name, bot: false | 'easy' | 'normal' | 'hard' }] (2–6)
   * opts.deal: 'random' (default: territories dealt out with one army each, and the first turn starts
   * straight away with normal reinforcements) or 'claim' (classic: take turns claiming empty territories
   * with one army each, then place the rest of START_ARMIES, which include the claimed ones).
   */
  function newGame(players, rng, opts) {
    opts = opts || {};
    rng = rng || Math.random;
    if (players.length < 2 || players.length > 6) throw new Error('2 to 6 players');
    const np = players.length;
    const s = {
      players: players.map((p, i) => ({ id: p.id || 'p' + i, name: p.name || COLORS[i].name, bot: p.bot || false, color: i, cards: [], out: false, left: false })),
      owner: Array(N).fill(-1), armies: Array(N).fill(0), deal: opts.deal === 'claim' ? 'claim' : 'random',
      turn: Math.floor(rng() * np), first: 0, phase: 'setup', pool: 0, setup: [],
      deck: [], discard: [], trades: 0, conquered: false, occupy: null, winner: null, round: 1, seq: 0, log: [], lastAttack: null,
    };
    s.first = s.turn;
    s.setup = s.players.map(() => START_ARMIES[np]);
    s.deck = shuffle([...Array(N).keys()].map(t => ({ t, sym: SYMBOLS[t % 3] })).concat([{ t: -1, sym: 'wild' }, { t: -1, sym: 'wild' }]), rng);
    if (s.deal === 'random') {
      // quick start: territories are dealt out with one army each and the first turn begins at once
      // (normal reinforcements: territories / 3, at least 3, plus continent bonuses)
      shuffle([...Array(N).keys()], rng).forEach((t, k) => { const o = (s.first + k) % np; s.owner[t] = o; s.armies[t] = 1; });
      s.setup = s.players.map(() => 0);
      log(s, { type: 'start' });
      startTurn(s);
      return s;
    }
    s.pool = setupPool(s, s.turn);
    log(s, { type: 'start' });
    return s;
  }
  const claiming = s => s.owner.includes(-1);
  /** Armies the player places in this setup turn: one while claiming, then up to SETUP_BATCH. */
  const setupPool = (s, p) => Math.min(claiming(s) ? 1 : SETUP_BATCH, s.setup[p]);
  function log(s, e) {
    e.seq = ++s.seq;
    s.log.push(e);
    if (s.log.length > 120) s.log.splice(0, s.log.length - 120);
  }

  // ------------------------------------------------------------------ helpers
  const owned = (s, p) => { const r = []; for (let t = 0; t < N; t++) if (s.owner[t] === p) r.push(t); return r; };
  function income(s, p, owner) {
    owner = owner || s.owner;
    let n = 0;
    for (let t = 0; t < N; t++) if (owner[t] === p) n++;
    let inc = Math.max(3, Math.floor(n / 3));
    for (const c of CONT) if (c.members.every(t => owner[t] === p)) inc += c.bonus;
    return inc;
  }
  function validSet(cards) {
    if (cards.length !== 3) return false;
    const syms = cards.map(c => c.sym), wild = syms.filter(x => x === 'wild').length, rest = syms.filter(x => x !== 'wild');
    if (wild >= 1) return true;
    return new Set(rest).size === 1 || new Set(rest).size === 3;
  }
  /** Index triples of the player's hand that make a valid set, best (most territory bonuses) first. */
  function sets(s, p) {
    const hand = s.players[p].cards, out = [];
    for (let a = 0; a < hand.length; a++) for (let b = a + 1; b < hand.length; b++) for (let c = b + 1; c < hand.length; c++) {
      if (!hand[a] || !hand[b] || !hand[c] || !validSet([hand[a], hand[b], hand[c]])) continue;
      const own = [a, b, c].filter(i => hand[i].t >= 0 && s.owner[hand[i].t] === p).length;
      const wilds = [a, b, c].filter(i => hand[i].sym === 'wild').length;
      out.push({ idx: [a, b, c], score: own * 2 - wilds });
    }
    return out.sort((x, y) => y.score - x.score).map(x => x.idx);
  }
  /** Territories reachable from `from` through the player's own territories. */
  function connected(s, from) {
    const p = s.owner[from], seen = new Set([from]), q = [from];
    while (q.length) for (const u of ADJ[q.shift()]) if (!seen.has(u) && s.owner[u] === p) { seen.add(u); q.push(u); }
    seen.delete(from);
    return seen;
  }
  const alive = s => s.players.map((p, i) => i).filter(i => !s.players[i].out);
  const isBot = (s, p) => !!(s.players[p].bot || s.players[p].left);
  const botLevel = (s, p) => s.players[p].bot || 'normal';

  // ------------------------------------------------------------------ dice
  // outcome table: 'AvD' -> [{ aLoss, dLoss, p }]
  const ODDS = {};
  (function () {
    for (let ad = 1; ad <= 3; ad++) for (let dd = 1; dd <= 2; dd++) {
      const tally = {};
      let total = 0;
      const roll = (n, f) => { if (!n) return f([]); for (let v = 1; v <= 6; v++) roll(n - 1, r => f([v].concat(r))); };
      roll(ad, A => roll(dd, D => {
        const a = A.slice().sort((x, y) => y - x), d = D.slice().sort((x, y) => y - x);
        let al = 0, dl = 0;
        for (let i = 0; i < Math.min(ad, dd); i++) { if (a[i] > d[i]) dl++; else al++; }
        tally[al + ',' + dl] = (tally[al + ',' + dl] || 0) + 1; total++;
      }));
      ODDS[ad + 'v' + dd] = Object.keys(tally).map(k => { const [al, dl] = k.split(',').map(Number); return { aLoss: al, dLoss: dl, p: tally[k] / total }; });
    }
  })();
  const memo = new Map();
  /** Blitz with a attacking armies (armies - 1) against d defenders:
   *  { win: P(conquer), aLeft: E[attackers left | win], dLeft: E[defenders left | loss] } */
  function battle(a, d) {
    a = Math.min(a, 60); d = Math.min(d, 60);
    if (d <= 0) return { win: 1, aLeft: a, dLeft: 0 };
    if (a <= 0) return { win: 0, aLeft: 0, dLeft: d };
    const k = a * 100 + d;
    if (memo.has(k)) return memo.get(k);
    let win = 0, aw = 0, dl = 0;
    for (const o of ODDS[Math.min(3, a) + 'v' + Math.min(2, d)]) {
      const r = battle(a - o.aLoss, d - o.dLoss);
      win += o.p * r.win; aw += o.p * r.win * r.aLeft; dl += o.p * (1 - r.win) * r.dLeft;
    }
    const res = { win, aLeft: win ? aw / win : 0, dLeft: win < 1 ? dl / (1 - win) : 0 };
    memo.set(k, res);
    return res;
  }

  // ------------------------------------------------------------------ evaluation
  /** Raw strength per player: armies (border armies count more), income, continent progress, territories, cards. */
  function strengths(s, owner, armies, extraCard, mob) {
    owner = owner || s.owner; armies = armies || s.armies;
    const np = s.players.length, S = Array(np).fill(0), terr = Array(np).fill(0);
    const cnt = s.players.map(() => Array(CONT.length).fill(0));
    for (let t = 0; t < N; t++) {
      const o = owner[t];
      if (o < 0) continue; // not claimed yet
      terr[o]++; cnt[o][CONT_OF[t]]++;
      let threat = 0, border = false;
      for (const u of ADJ[t]) if (owner[u] !== o) { border = true; threat = Math.max(threat, armies[u] - 1); }
      S[o] += border ? armies[t] : (1 - (mob || 0)) * armies[t];
      if (threat > armies[t]) S[o] -= 0.35 * (threat - armies[t]);
    }
    for (let o = 0; o < np; o++) {
      if (!terr[o]) { S[o] = 0; continue; }
      let inc = Math.max(3, Math.floor(terr[o] / 3));
      CONT.forEach((c, ci) => { const f = cnt[o][ci] / c.members.length; if (f === 1) inc += c.bonus; S[o] += c.bonus * 1.5 * f * f; });
      S[o] += 3 * inc + 1.2 * terr[o] + 2 * (s.players[o].cards.length + (extraCard === o ? 1 : 0));
      S[o] = Math.max(S[o], 0.5);
    }
    return S;
  }
  /** Each player's share of total strength in percent, for display. */
  function shares(s) {
    const S = strengths(s), tot = S.reduce((a, x) => a + x, 0) || 1;
    return S.map(x => 100 * x / tot);
  }
  /** p's lead over the average opponent, as a percentage of all strength in the current position.
   *  Linear on purpose: a share would saturate for a dominant player and every move would look equal. */
  // mob > 0 discounts armies away from any enemy: used to rank placements and moves, not attacks
  function value(s, p, owner, armies, extra, mob) {
    const S = strengths(s, owner, armies, extra, mob);
    const others = S.filter((x, i) => i !== p && !s.players[i].out && x > 0);
    const avg = others.length ? others.reduce((a, x) => a + x, 0) / others.length : 0;
    const tot = strengths(s.base || s, null, null, -1, mob).reduce((a, x) => a + x, 0) || 1; // same scale for every option
    return 100 * (S[p] - avg) / tot;
  }
  /** How many armies to move into a conquered territory: tries a few splits and keeps the strongest. */
  function occupyAmount(s, owner, armies, from, to, min, max, extra) {
    const p = owner[from];
    if (min >= max) return max;
    let best = min, bv = -Infinity;
    for (const n of new Set([min, max, Math.round((min + max) / 2), Math.round(max * 0.75)])) {
      if (n < min || n > max) continue;
      const ar = armies.slice();
      ar[from] -= n; ar[to] = n;
      const v = value(s, p, owner, ar, extra);
      if (v > bv + 1e-9) { bv = v; best = n; }
    }
    return best;
  }
  /** Expected strength share after blitzing from -> to (both outcomes weighted). */
  function attackValue(s, p, from, to) {
    const a = s.armies[from] - 1, b = battle(a, s.armies[to]);
    const extra = s.conquered ? -1 : p; // first conquest of the turn earns a card
    let v = 0;
    if (b.win > 0) {
      const o = s.owner.slice(), ar = s.armies.slice();
      const left = Math.max(1, Math.round(a - (Math.min(a, 60) - b.aLeft))); // battle() caps at 60: subtract expected losses
      o[to] = p;
      ar[from] = 1 + left; ar[to] = 0;
      const mv = occupyAmount(s, o, ar, from, to, Math.min(3, left), left, extra);
      ar[from] -= mv; ar[to] = mv;
      v += b.win * value(s, p, o, ar, extra);
    }
    if (b.win < 1) {
      const ar = s.armies.slice();
      ar[from] = 1; ar[to] = Math.max(1, Math.round(b.dLeft));
      v += (1 - b.win) * value(s, p, s.owner, ar);
    }
    return { v, win: b.win };
  }
  function attackOptions(s, p) {
    const out = [];
    for (let t = 0; t < N; t++) {
      if (s.owner[t] !== p || s.armies[t] < 2) continue;
      for (const u of ADJ[t]) if (s.owner[u] !== p) out.push(Object.assign({ from: t, to: u }, attackValue(s, p, t, u)));
    }
    return out.sort((a, b) => b.v - a.v);
  }
  /** Value of putting n armies on t: the better of holding there and the best attack it enables. */
  function placeValue(s, p, t, n) {
    const ar = s.armies.slice();
    ar[t] += n;
    let v = value(s, p, s.owner, ar, -1, MOB);
    if (s.phase !== 'setup') {
      const sim = { players: s.players, owner: s.owner, armies: ar, conquered: s.conquered, base: s };
      const base = value(s, p, s.owner, s.armies, -1, MOB) - value(s, p); // keep both measures on one scale
      for (const u of ADJ[t]) if (s.owner[u] !== p) v = Math.max(v, attackValue(sim, p, t, u).v + base);
    }
    return v;
  }
  function placeOptions(s, p, n) {
    return owned(s, p).map(t => ({ t, v: placeValue(s, p, t, n) })).sort((a, b) => b.v - a.v);
  }
  /** Empty territories to claim, best first: build towards a continent, stay together, keep away from crowds. */
  function claimOptions(s, p) {
    const out = [];
    for (let t = 0; t < N; t++) {
      if (s.owner[t] !== -1) continue;
      const c = CONT[CONT_OF[t]], size = c.members.length;
      const mine = c.members.filter(u => s.owner[u] === p).length, theirs = c.members.filter(u => s.owner[u] >= 0 && s.owner[u] !== p).length;
      const nb = ADJ[t], own = nb.filter(u => s.owner[u] === p).length, foe = nb.filter(u => s.owner[u] >= 0 && s.owner[u] !== p).length;
      // a continent still open to you is worth its bonus per territory; one someone else has a grip on is not
      const open = theirs === 0 ? 1 : Math.max(0, 1 - theirs / Math.max(1, size - mine));
      const v = 6 * (c.bonus / size) * open * (1 + mine / size) + 1.2 * own - 0.6 * foe + 0.4 * (nb.length <= 2 ? 1 : 0);
      out.push({ t, v });
    }
    return out.sort((a, b) => b.v - a.v);
  }
  function fortifyOptions(s, p) {
    const out = [{ skip: true, v: value(s, p, s.owner, s.armies, -1, MOB) }];
    for (let t = 0; t < N; t++) {
      if (s.owner[t] !== p || s.armies[t] < 2) continue;
      for (const u of connected(s, t)) {
        const n = s.armies[t] - 1, ar = s.armies.slice();
        ar[t] -= n; ar[u] += n;
        out.push({ from: t, to: u, n, v: value(s, p, s.owner, ar, -1, MOB) });
      }
    }
    return out.sort((a, b) => b.v - a.v);
  }

  // ------------------------------------------------------------------ rules
  function err(m) { const e = new Error(m); e.rule = true; throw e; }
  /** Applies one action for player p. Returns the new state; throws on an illegal action. */
  function apply(state, p, a, rng) {
    rng = rng || Math.random;
    const s = clone(state);
    if (s.phase === 'over') err('The game is over');
    if (a.type === 'resign') {
      if (s.players[p].out || s.players[p].left) err('Already out');
      s.players[p].left = true;
      log(s, { type: 'resign', p });
      return s;
    }
    if (p !== s.turn) err('Not your turn');
    const me = s.players[p];
    switch (a.type) {
      case 'place': {
        if (s.phase !== 'setup' && s.phase !== 'reinforce') err('You can only place armies at the start of your turn');
        const t = a.t, n = Math.floor(a.n || 1);
        if (!(t >= 0 && t < N)) err('Pick a territory');
        const claim = s.phase === 'setup' && claiming(s);
        if (claim) {
          if (s.owner[t] !== -1) err('Claim an empty territory: every territory needs an owner before you reinforce');
          if (n !== 1) err('Claim one territory at a time');
          s.owner[t] = p;
        } else if (s.owner[t] !== p) err('Place armies on your own territory');
        if (!(n >= 1 && n <= s.pool)) err('Not that many armies to place');
        s.armies[t] += n; s.pool -= n;
        log(s, { type: 'place', p, t, n, claim });
        if (s.phase === 'setup') {
          s.setup[p] -= n;
          if (!s.pool) nextSetup(s);
        } else if (!s.pool && me.cards.length < 5) s.phase = 'attack';
        return s;
      }
      case 'trade': {
        if (s.phase !== 'reinforce') err('Trade cards at the start of your turn');
        const idx = (a.cards || []).map(Number);
        if (idx.length !== 3 || new Set(idx).size !== 3 || idx.some(i => !me.cards[i])) err('Pick three cards');
        const cards = idx.map(i => me.cards[i]);
        if (!validSet(cards)) err('Those cards are not a set: three of a kind, one of each, or any with a wild');
        const v = tradeValue(s.trades++);
        me.cards = me.cards.filter((c, i) => !idx.includes(i));
        s.discard.push(...cards);
        s.pool += v;
        const bonusT = cards.find(c => c.t >= 0 && s.owner[c.t] === p);
        if (bonusT) s.armies[bonusT.t] += 2;
        log(s, { type: 'trade', p, value: v, bonus: bonusT ? bonusT.t : -1, cards });
        return s;
      }
      case 'attack': {
        if (s.phase !== 'attack') err(s.phase === 'occupy' ? 'Move armies into the territory you took first' : 'Not the attack phase');
        const from = a.from, to = a.to;
        if (s.owner[from] !== p || s.owner[to] === p || s.owner[to] == null) err('Attack an enemy from your own territory');
        if (!ADJ[from].includes(to)) err('Those territories do not border each other');
        if (s.armies[from] < 2) err('You need at least 2 armies to attack');
        const def = s.owner[to];
        const rolls = [];
        let aLoss = 0, dLoss = 0, dice = 0;
        do {
          dice = Math.max(1, Math.min(a.blitz ? 3 : Math.floor(a.dice || 3), 3, s.armies[from] - 1));
          const dd = Math.min(2, s.armies[to]);
          const A = Array.from({ length: dice }, () => 1 + Math.floor(rng() * 6)).sort((x, y) => y - x);
          const D = Array.from({ length: dd }, () => 1 + Math.floor(rng() * 6)).sort((x, y) => y - x);
          for (let i = 0; i < Math.min(dice, dd); i++) {
            if (A[i] > D[i]) { s.armies[to]--; dLoss++; } else { s.armies[from]--; aLoss++; }
          }
          rolls.push([A, D]);
        } while (a.blitz && s.armies[to] > 0 && s.armies[from] > 1);
        const won = s.armies[to] === 0;
        s.lastAttack = { from, to };
        log(s, { type: 'battle', p, def, from, to, rolls: rolls.slice(-5), n: rolls.length, aLoss, dLoss, won });
        if (won) {
          s.owner[to] = p;
          s.conquered = true;
          const max = s.armies[from] - 1, min = Math.min(dice, max);
          s.occupy = { from, to, min, max };
          s.phase = 'occupy';
          if (!s.owner.includes(def)) eliminate(s, p, def);
          if (s.owner.every(o => o === p)) {
            s.armies[to] = max; s.armies[from] -= max; s.occupy = null;
            s.phase = 'over'; s.winner = p;
            log(s, { type: 'win', p });
          } else if (min >= max) {
            occupy(s, p, max);
          }
        }
        return s;
      }
      case 'occupy': {
        if (s.phase !== 'occupy') err('Nothing to occupy');
        const n = Math.floor(a.n);
        if (!(n >= s.occupy.min && n <= s.occupy.max)) err(`Move between ${s.occupy.min} and ${s.occupy.max} armies`);
        occupy(s, p, n);
        return s;
      }
      case 'endAttack': {
        if (s.phase !== 'attack') err('Not the attack phase');
        s.phase = 'fortify';
        log(s, { type: 'endAttack', p });
        return s;
      }
      case 'fortify': {
        if (s.phase !== 'fortify' && s.phase !== 'attack') err('Not the fortify phase');
        const from = a.from, to = a.to, n = Math.floor(a.n);
        if (s.owner[from] !== p || s.owner[to] !== p || from === to) err('Move between your own territories');
        if (!connected(s, from).has(to)) err('Those territories are not connected through yours');
        if (!(n >= 1 && n < s.armies[from])) err('Leave at least one army behind');
        s.armies[from] -= n; s.armies[to] += n;
        log(s, { type: 'fortify', p, from, to, n });
        endTurn(s, rng);
        return s;
      }
      case 'endTurn': {
        if (s.phase !== 'fortify' && s.phase !== 'attack') err('Finish placing your armies first');
        endTurn(s, rng);
        return s;
      }
    }
    err('Unknown action');
  }
  function occupy(s, p, n) {
    const { from, to } = s.occupy;
    s.armies[from] -= n; s.armies[to] = n;
    s.occupy = null;
    log(s, { type: 'occupy', p, from, to, n });
    // a big hand captured from an eliminated player must be cashed in right away
    s.phase = s.players[p].cards.length >= 6 ? 'reinforce' : 'attack';
  }
  function eliminate(s, p, def) {
    const d = s.players[def];
    d.out = true;
    s.players[p].cards.push(...d.cards);
    log(s, { type: 'eliminated', p: def, by: p, cards: d.cards.length });
    d.cards = [];
  }
  function nextSetup(s) {
    const np = s.players.length;
    for (let k = 1; k <= np; k++) {
      const q = (s.turn + k) % np;
      if (s.setup[q] > 0) { s.turn = q; s.pool = setupPool(s, q); return; }
    }
    s.turn = s.first;
    startTurn(s);
  }
  function startTurn(s) {
    s.phase = 'reinforce';
    s.pool = income(s, s.turn);
    s.conquered = false;
    s.lastAttack = null;
    log(s, { type: 'turn', p: s.turn, income: s.pool, round: s.round });
  }
  function endTurn(s, rng) {
    const p = s.turn;
    if (s.conquered) {
      if (!s.deck.length) { s.deck = shuffle(s.discard, rng); s.discard = []; }
      const c = s.deck.pop();
      if (c) s.players[p].cards.push(c);
      log(s, { type: 'card', p });
    }
    const np = s.players.length;
    let q = p;
    do { q = (q + 1) % np; if (q === s.first) s.round++; } while (s.players[q].out);
    s.turn = q;
    startTurn(s);
  }

  // ------------------------------------------------------------------ bots
  /** The next action a bot (or a player who left) would take. */
  function botAction(s, rng) {
    rng = rng || Math.random;
    const p = s.turn, level = botLevel(s, p), base = BOT_LEVELS[level] || BOT_LEVELS.normal;
    // the longer the game runs, the bolder every bot gets, so bot-only endgames cannot stall
    const late = Math.min(1, Math.max(0, (s.round - 25) / 25));
    const lv = Object.assign({}, base, { eager: base.eager * (1 - late), minWin: base.minWin * (1 - late), fortify: base.fortify || late > 0.5 });
    const pick = opts => {
      let b = null;
      for (const o of opts) { const nv = o.v + (lv.noise ? (rng() - 0.5) * 2 * lv.noise : 0); if (!b || nv > b.nv) b = Object.assign({ nv }, o); }
      return b;
    };
    const hand = s.players[p].cards;
    switch (s.phase) {
      case 'setup': {
        if (claiming(s)) return { type: 'place', t: pick(claimOptions(s, p)).t, n: 1 };
        const n = s.pool;
        return { type: 'place', t: pick(placeOptions(s, p, n)).t, n };
      }
      case 'reinforce': {
        const set = sets(s, p)[0];
        if (set && (hand.length >= 5 || level !== 'easy')) return { type: 'trade', cards: set };
        if (!s.pool) return null; // must trade but holds no set: cannot happen with 5+ cards
        const n = s.pool > 6 && level === 'hard' ? Math.ceil(s.pool / 2) : s.pool;
        const opts = placeOptions(s, p, n);
        if (rng() < lv.sloppy) return { type: 'place', t: opts[Math.floor(rng() * opts.length)].t, n };
        return { type: 'place', t: pick(opts).t, n };
      }
      case 'occupy': {
        const o = s.occupy;
        return { type: 'occupy', n: occupyAmount(s, s.owner, s.armies, o.from, o.to, o.min, o.max) };
      }
      case 'attack': {
        const now = value(s, p), opts = attackOptions(s, p).filter(o => o.win >= lv.minWin);
        const b = opts.length ? pick(opts) : null;
        if (b && b.nv - now > lv.eager) return { type: 'attack', from: b.from, to: b.to, blitz: true };
        return { type: 'endAttack' };
      }
      case 'fortify': {
        if (!lv.fortify) return { type: 'endTurn' };
        const b = pick(fortifyOptions(s, p));
        return b.skip || b.v - value(s, p, s.owner, s.armies, -1, MOB) < 0.2 ? { type: 'endTurn' } : { type: 'fortify', from: b.from, to: b.to, n: b.n };
      }
    }
    return null;
  }
  /** Plays bot actions while a bot is to move. onStep(state, action, player) after each one. */
  function runBots(s, rng, onStep, max) {
    let n = 0;
    while (s.phase !== 'over' && isBot(s, s.turn) && n < (max || 3000)) {
      const p = s.turn, a = botAction(s, rng);
      if (!a) break;
      s = apply(s, p, a, rng);
      n++;
      if (onStep) onStep(s, a, p);
    }
    return s;
  }

  // ------------------------------------------------------------------ move ratings
  const KINDS = ['brilliant', 'best', 'excellent', 'good', 'inaccuracy', 'mistake', 'blunder'];
  /** Rates an action against the alternatives, before it is applied. null when there is nothing to rate. */
  function rate(s, p, a) {
    if (p !== s.turn || s.phase === 'over') return null;
    const before = value(s, p);
    let chosen, best;
    const extra = {};
    if (a.type === 'place' && s.phase === 'reinforce') {
      const opts = placeOptions(s, p, Math.floor(a.n || 1));
      if (opts.length < 2) return null;
      chosen = (opts.find(o => o.t === a.t) || {}).v; best = opts[0];
      extra.t = a.t; extra.bestText = 'reinforcing ' + TERRITORIES[best.t].name;
    } else if (a.type === 'attack' && s.phase === 'attack') {
      const last = s.lastAttack;
      if (last && last.from === a.from && last.to === a.to) return null; // carrying on the same fight
      const opts = attackOptions(s, p), mine = opts.find(o => o.from === a.from && o.to === a.to);
      if (!mine) return null;
      best = opts[0] && opts[0].v > before ? opts[0] : { stop: true, v: before };
      chosen = mine.v;
      extra.t = a.to; extra.win = Math.round(mine.win * 100);
      extra.bestText = best.stop ? 'stopping your attacks here' : `attacking ${TERRITORIES[best.to].name} from ${TERRITORIES[best.from].name}`;
      const o = s.owner.slice(); o[a.to] = p;
      extra.continent = CONT.some(c => c.members.includes(a.to) && c.members.every(t => o[t] === p));
      extra.eliminates = s.owner.filter(x => x === s.owner[a.to]).length === 1;
    } else if ((a.type === 'endAttack' || a.type === 'endTurn') && s.phase === 'attack') {
      const opts = attackOptions(s, p);
      if (!opts.length) return null;
      chosen = before; best = opts[0].v > before ? opts[0] : { stop: true, v: before };
      if (!best.stop) extra.t = best.to;
      extra.bestText = best.stop ? '' : `attacking ${TERRITORIES[best.to].name} from ${TERRITORIES[best.from].name}`;
    } else if ((a.type === 'fortify' || a.type === 'endTurn') && s.phase === 'fortify') {
      const opts = fortifyOptions(s, p);
      if (opts.length < 2) return null;
      best = opts[0];
      if (a.type === 'endTurn') chosen = opts.find(o => o.skip).v;
      else {
        const ar = s.armies.slice(); ar[a.from] -= a.n; ar[a.to] += a.n;
        chosen = value(s, p, s.owner, ar, -1, MOB); extra.t = a.to;
      }
      extra.bestText = best.skip ? 'keeping your armies where they are' : `moving ${best.n} from ${TERRITORIES[best.from].name} to ${TERRITORIES[best.to].name}`;
    } else return null;
    if (chosen == null) return null;
    const drop = Math.max(0, best.v - chosen);
    let kind = drop < 0.3 ? 'best' : drop < 1 ? 'excellent' : drop < 2 ? 'good' : drop < 4 ? 'inaccuracy' : drop < 8 ? 'mistake' : 'blunder';
    // a fight you can barely win is a mistake whatever the strength numbers say
    if (a.type === 'attack' && extra.win < 20 && best.v - before >= 0) kind = KINDS[Math.max(KINDS.indexOf(kind), extra.win < 8 ? 6 : 5)];
    if (kind === 'best' && a.type === 'attack' && chosen - before >= 2.5 && (extra.win < 65 || extra.continent || extra.eliminates)) kind = 'brilliant';
    return Object.assign({ kind, drop: Math.round(drop * 10) / 10, gain: Math.round((chosen - before) * 10) / 10, action: a.type }, extra);
  }
  /** Accuracy 0–100 from rating drops (strength points), on the same curve shape as chess accuracy. */
  function accuracy(drops) {
    if (!drops.length) return null;
    const acc = drops.map(d => Math.max(0, Math.min(100, 103.17 * Math.exp(-0.48 * d) - 3.17)));
    return Math.round(acc.reduce((a, x) => a + x, 0) / acc.length);
  }

  /** What a player may see: other players' cards are hidden, the deck order too. */
  function view(s, p) {
    const v = clone(s);
    v.players.forEach((pl, i) => { if (i !== p) pl.cards = pl.cards.map(() => null); });
    v.deck = v.deck.length; v.discard = v.discard.length;
    return v;
  }

  // ------------------------------------------------------------------ online rooms (used by both servers)
  // room: { code, max, bots, status: 'waiting' | 'playing' | 'over' | 'closed', seats: [{ id, name }], state, deadline, turnKey, strikes, at }
  const TURN_MS = 150e3, SETUP_MS = 60e3, MAX_STRIKES = 3;
  function httpErr(status, m) { const e = new Error(m); e.status = status; throw e; }
  function createRoom(code, who, o) {
    o = o || {};
    const max = Math.max(2, Math.min(6, Math.floor(o.max) || 4));
    const bots = ['easy', 'normal', 'hard'].includes(o.bots) ? o.bots : null;
    const deal = o.deal === 'claim' ? 'claim' : 'random';
    return { code, max, bots, deal, status: 'waiting', seats: [{ id: who.id, name: who.name }], state: null, deadline: 0, turnKey: '', strikes: {}, at: Date.now(), created: Date.now() };
  }
  const seatOf = (room, id) => room.seats.findIndex(x => x.id === id);
  function joinRoom(room, who) {
    if (seatOf(room, who.id) >= 0) return room;
    if (room.status !== 'waiting') httpErr(409, 'This game has already started');
    if (room.seats.length >= room.max) httpErr(409, 'This room is full');
    room.seats.push({ id: who.id, name: who.name });
    room.at = Date.now();
    return room;
  }
  function settle(room, rng) {
    if (!room.state) return room;
    room.state = runBots(room.state, rng);
    const s = room.state;
    if (s.phase === 'over') { room.status = 'over'; room.deadline = 0; }
    else if (!s.players.some((pl, i) => !pl.out && !isBot(s, i))) { room.status = 'over'; room.deadline = 0; } // everyone left
    else {
      const key = s.turn + ':' + s.round + ':' + (s.phase === 'setup');
      if (key !== room.turnKey) { room.turnKey = key; room.deadline = Date.now() + (s.phase === 'setup' ? SETUP_MS : TURN_MS); }
    }
    room.at = Date.now();
    return room;
  }
  function startRoom(room, who, rng) {
    if (seatOf(room, who.id) !== 0) httpErr(403, 'Only the host can start the game');
    if (room.status !== 'waiting') httpErr(409, 'Already started');
    const players = room.seats.map(x => ({ id: x.id, name: x.name }));
    const names = ['Atlas', 'Boudica', 'Cyrus', 'Dido', 'Ezana', 'Fenna'];
    if (room.bots) for (let i = players.length; i < room.max; i++) players.push({ id: 'bot' + i, name: names[i], bot: room.bots });
    if (players.length < 2) httpErr(409, 'You need at least 2 players');
    room.state = newGame(players, rng, { deal: room.deal });
    room.status = 'playing';
    return settle(room, rng);
  }
  function leaveRoom(room, who, rng) {
    const i = seatOf(room, who.id);
    if (i < 0) return room;
    if (room.status === 'waiting') {
      room.seats.splice(i, 1);
      if (!room.seats.length) room.status = 'closed';
      room.at = Date.now();
      return room;
    }
    if (room.status === 'playing' && !room.state.players[i].out && !room.state.players[i].left) {
      room.state = apply(room.state, i, { type: 'resign' }, rng);
      settle(room, rng);
    }
    return room;
  }
  function actRoom(room, who, action, rng) {
    const i = seatOf(room, who.id);
    if (i < 0) httpErr(403, 'You are not in this game');
    if (room.status !== 'playing') httpErr(409, 'The game is not running');
    if (room.state.players[i].left) httpErr(409, 'You left this game');
    if (!action || typeof action.type !== 'string') httpErr(400, 'Bad action');
    const a = { type: action.type };
    for (const k of ['t', 'n', 'from', 'to', 'dice']) if (action[k] != null) a[k] = Number(action[k]);
    if (action.blitz) a.blitz = true;
    if (Array.isArray(action.cards)) a.cards = action.cards.slice(0, 3).map(Number);
    try { room.state = apply(room.state, i, a, rng); }
    catch (e) { if (e.rule) httpErr(400, e.message); throw e; }
    room.strikes[i] = 0;
    return settle(room, rng);
  }
  /** Plays the turn of a player whose time ran out; after MAX_STRIKES a bot takes over for good. Returns true if it changed. */
  function tickRoom(room, rng, now) {
    if (room.status !== 'playing' || !room.deadline || (now || Date.now()) < room.deadline) return false;
    const s = room.state, p = s.turn;
    if (isBot(s, p)) { settle(room, rng); return true; }
    room.strikes[p] = (room.strikes[p] || 0) + 1;
    if (room.strikes[p] >= MAX_STRIKES) room.state = apply(s, p, { type: 'resign' }, rng);
    else {
      const stand = clone(s);
      stand.players[p].bot = 'normal';
      let st = stand, guard = 0;
      while (st.turn === p && st.phase !== 'over' && guard++ < 500) st = apply(st, p, botAction(st, rng), rng);
      st.players[p].bot = false;
      room.state = st;
    }
    room.turnKey = '';
    settle(room, rng);
    return true;
  }
  function roomView(room, who, sinceSeq) {
    const me = seatOf(room, who.id);
    const r = { code: room.code, max: room.max, bots: room.bots, deal: room.deal || 'random', status: room.status, me, deadline: room.deadline,
      seats: room.seats.map(x => ({ name: x.name })) };
    const changed = room.state && String(room.state.seq) !== String(sinceSeq);
    return { room: r, state: changed ? view(room.state, me) : null };
  }
  const Room = { create: createRoom, join: joinRoom, start: startRoom, leave: leaveRoom, act: actRoom, tick: tickRoom, view: roomView, seatOf };

  return {
    Room,
    BOT_LEVELS, CONTINENTS: CONT, TERRITORIES, ADJ, COLORS, START_ARMIES, SETUP_BATCH, KINDS, N,
    SEA: SEA.map(l => l.split('-').map(k => KEY[k])), claiming,
    newGame, apply, botAction, runBots, rate, value, attackOptions, accuracy, view, income, sets, validSet, tradeValue, connected, battle, shares, isBot, alive,
  };
});

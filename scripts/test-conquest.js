/* Self-checks for the World Conquest engine: map sanity, rules, full bot games, move ratings. */
const C = require('../public/js/conquest.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fails++; };
let seed = 7;
const rng = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };

// map
const T = C.TERRITORIES;
ok(T.every(t => t.adj.length && t.adj.every(u => T[u].adj.includes(t.id))), 'every link goes both ways');
const seen = new Set([0]), q = [0];
while (q.length) for (const u of T[q.shift()].adj) if (!seen.has(u)) { seen.add(u); q.push(u); }
ok(seen.size === C.N, `all ${C.N} territories are connected`);
ok(C.CONTINENTS.every(c => c.members.length >= 5), 'every continent has 5+ territories');

// dice odds
const b = C.battle(3, 2);
ok(Math.abs(C.battle(1, 1).win - 15 / 36) < 1e-9, '1 v 1 attack wins 41.7%');
ok(b.win > 0.6 && b.win < 0.7 && C.battle(20, 5).win > 0.95, `blitz odds look right (3 v 2: ${(b.win * 100).toFixed(0)}%)`);

// rules
let s = C.newGame([{ name: 'A' }, { name: 'B' }, { name: 'C' }], rng);
ok(s.owner.filter(o => o === 0).length >= 17 && s.phase === 'setup', 'territories dealt, setup phase');
let threw = false;
try { C.apply(s, (s.turn + 1) % 3, { type: 'place', t: s.owner.indexOf((s.turn + 1) % 3), n: 1 }); } catch (e) { threw = e.rule; }
ok(threw, 'out-of-turn action is refused');
threw = false;
try { C.apply(s, s.turn, { type: 'place', t: s.owner.findIndex(o => o !== s.turn), n: 1 }); } catch (e) { threw = e.rule; }
ok(threw, 'placing on an enemy territory is refused');
ok(C.validSet([{ sym: 'cavalry' }, { sym: 'cavalry' }, { sym: 'cavalry' }]) && C.validSet([{ sym: 'cavalry' }, { sym: 'infantry' }, { sym: 'artillery' }]) &&
  C.validSet([{ sym: 'wild' }, { sym: 'infantry' }, { sym: 'cavalry' }]) && !C.validSet([{ sym: 'cavalry' }, { sym: 'cavalry' }, { sym: 'infantry' }]), 'card sets');
ok([0, 1, 2, 5, 6, 7].map(C.tradeValue).join() === '4,6,8,15,20,25', 'card set values escalate');

// full bot games
const t0 = Date.now();
const counts = {};
let games = 0, rounds = 0, actions = 0;
for (const n of [2, 3, 4, 6]) {
  for (let g = 0; g < 3; g++) {
    const lv = ['easy', 'normal', 'hard'];
    s = C.newGame(Array.from({ length: n }, (x, i) => ({ name: 'Bot' + i, bot: lv[(i + g) % 3] })), rng);
    let steps = 0;
    s = C.runBots(s, rng, (st, a, p) => {
      steps++;
      if (st.phase !== 'occupy' && st.armies.some(x => x < 1)) throw new Error('army below 1');
    }, 20000);
    // rate a sample of decisions from a fresh game of the same size
    games++; rounds += s.round; actions += steps;
    if (s.phase !== 'over') console.log('    unfinished', n, 'players after', s.round, 'rounds');
    ok(s.phase === 'over' && s.owner.every(o => o === s.winner), `${n}-player bot game ends with one winner (${s.round} rounds, ${steps} actions)`);
  }
}
console.log(`    ${games} games, ${actions} actions, ${((Date.now() - t0) / 1000).toFixed(1)}s`);

// ratings: compare against the bot's own choice and against an obviously bad move
s = C.newGame([{ name: 'Me' }, { name: 'Bot', bot: 'hard' }, { name: 'Bot2', bot: 'hard' }], rng);
while (s.phase === 'setup') s = C.apply(s, s.turn, C.botAction(Object.assign({}, s, { players: s.players.map(p => Object.assign({}, p, { bot: 'hard' })) }), rng), rng);
s = C.runBots(s, rng);
const me = s.turn;
const hardMe = st => Object.assign({}, st, { players: st.players.map((p, i) => i === me ? Object.assign({}, p, { bot: 'hard' }) : p) });
const good = C.botAction(hardMe(s), rng);
const r1 = C.rate(s, me, good);
// worst placement: an interior territory or the weakest spot
const mine = s.owner.map((o, t) => o === me ? t : -1).filter(t => t >= 0);
const interior = mine.find(t => T[t].adj.every(u => s.owner[u] === me));
let r2 = null;
if (interior != null && good.type === 'place') r2 = C.rate(s, me, { type: 'place', t: interior, n: good.n });
ok(r1 && ['best', 'brilliant', 'excellent'].includes(r1.kind), `the hard bot's placement rates well (${r1 && r1.kind})`);
if (r2) ok(['inaccuracy', 'mistake', 'blunder', 'good'].includes(r2.kind) && r2.drop > r1.drop, `placing on an interior territory rates worse (${r2.kind}, -${r2.drop})`);
// attack ratings in a fixed position: player 0 holds most of the map, player 1 a few weak spots, player 2 one big stack
{
  const K = k => T.findIndex(t => t.key === k);
  let p = C.newGame([{ name: 'Me' }, { name: 'B' }, { name: 'C' }], rng);
  p.owner = p.owner.map(() => 0); p.armies = p.armies.map(() => 3);
  p.owner[K('arctic')] = 1; p.armies[K('arctic')] = 1;
  p.owner[K('greenland')] = 1; p.armies[K('greenland')] = 2;
  p.owner[K('india')] = 2; p.armies[K('india')] = 12;
  p.armies[K('alaska')] = 25; p.armies[K('tibet')] = 2;
  p.phase = 'attack'; p.pool = 0; p.turn = 0; p.conquered = false;
  const strong = C.rate(p, 0, { type: 'attack', from: K('alaska'), to: K('arctic'), blitz: true });
  const bad = C.rate(p, 0, { type: 'attack', from: K('tibet'), to: K('india'), blitz: true });
  ok(strong && ['best', 'brilliant', 'excellent'].includes(strong.kind), `25 v 1 attack is rated well (${strong && strong.kind})`);
  ok(bad && ['mistake', 'blunder'].includes(bad.kind), `2 v 12 attack is rated badly (${bad && bad.kind}, ${bad && bad.win}% to win)`);
  const stop = C.rate(p, 0, { type: 'endAttack' });
  ok(stop && !['best', 'brilliant', 'excellent'].includes(stop.kind) && stop.drop > strong.drop, `stopping with a free conquest on the board rates below attacking (${stop && stop.kind})`);
}
ok(C.accuracy([0, 0, 0]) >= 99 && C.accuracy([10]) < 20, 'accuracy curve');

// hidden information
const v = C.view(s, 0);
ok(v.players[1].cards.every(c => c === null) && typeof v.deck === 'number', 'other hands and the deck are hidden');

console.log(fails ? `${fails} conquest checks failed ✗` : 'All conquest checks passed ✓');
process.exit(fails ? 1 : 0);

const { Chess } = require('../public/js/chess.js');
const cases = [
  ['rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1', [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862, 4085603]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238, 674624]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467, 422333]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379, 2103487]],
];
let ok = true; const t0 = Date.now();
for (const [fen, exp] of cases) {
  const c = new Chess(fen);
  exp.forEach((n, i) => { const got = c.perft(i + 1); if (got !== n) { ok = false; console.log('FAIL', fen, i + 1, got, n); } });
}
console.log(ok ? 'perft OK' : 'perft FAILED', (Date.now() - t0) + 'ms');
const g = new Chess();
for (const m of ['e4','e5','Nf3','Nc6','Bc4','Nf6','Ng5','d5','exd5','Nxd5','Nxf7','Kxf7','Qf3+','Ke6','Nc3']) if (!g.move(m)) console.log('bad', m);
console.log(g.pgn({Result:'*'}));
const m = new Chess(); ['f3','e5','g4','Qh4#'].forEach(x=>m.move(x)); console.log(m.outcome());

// move coach: rate a move the way the game view does (engine before vs after the move)
const AI = require('../public/js/ai.js');
function rate(fen, san) {
  const eng = new AI.Engine(), opts = { depth: 10, timeMs: 1500, analysis: true };
  const before = new Chess(fen), mv = new Chess(fen).move(san);
  const best = eng.search(before, opts);
  const after = new Chess(fen); after.move(san);
  const score = best.move === mv.uci ? best.score : -eng.search(after, opts).score;
  return AI.classifyMove(best.score, score, best.move, mv, after.fen());
}
const coach = [
  ['5r1k/6pp/7N/3Q4/8/8/6PP/6K1 w - - 0 1', 'Qg8+', 'brilliant'],                                    // smothered-mate queen sac
  ['r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'Nf6', 'blunder'],             // allows Qxf7#
  ['r1bqkbnr/pppp1ppp/2n5/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR b KQkq - 3 3', 'g6', 'best|excellent|good'],
];
for (const [fen, san, want] of coach) { const got = rate(fen, san), pass = want.split('|').includes(got); if (!pass) ok = false; console.log(pass ? 'coach OK' : 'coach FAIL', san, got, '(want ' + want + ')'); }
if (!ok) process.exit(1);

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

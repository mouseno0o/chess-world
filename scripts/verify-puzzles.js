/*
 * Re-checks every puzzle in public/js/puzzles.js with a deeper search than the generator used.
 * A puzzle fails when a solver move is not clearly winning, a different move is much better,
 * or a mate line does not end in mate.
 *   node scripts/verify-puzzles.js            -> report
 *   node scripts/verify-puzzles.js --write    -> also drop failing puzzles from puzzles.js
 */
const fs = require('fs');
const path = require('path');
const { Chess } = require('../public/js/chess.js');
const AI = require('../public/js/ai.js');
const PUZZLES = require('../public/js/puzzles.js');

const engine = new AI.Engine();
const DEPTH = +process.env.DEPTH || 9;
const search = (fen, depth) => engine.search(new Chess(fen), { depth, timeMs: 6000, fixedDepth: true, analysis: true });
const VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

function check(pz) {
  const c = new Chess(pz.fen);
  c.move(pz.moves[0]);
  const mate = pz.themes.some(t => t.startsWith('mateIn'));
  for (let i = 1; i < pz.moves.length; i += 2) {
    const fen = c.fen(), mv = pz.moves[i];
    const legal = c.moves({ verbose: true }).find(m => m.uci === mv);
    if (!legal) return `move ${i} ${mv} is illegal`;
    const best = search(fen, DEPTH);
    c.move(mv);
    let after;
    if (c.isCheckmate()) after = AI.MATE;
    else if (c.isGameOver()) after = 0;
    else after = -search(c.fen(), DEPTH - 1).score;
    const isMate = after > AI.MATE - 1000;
    if (mate && !isMate) return `move ${i} ${legal.san} does not keep a forced mate (${after})`;
    if (!mate) {
      if (after < 250) return `move ${i} ${legal.san} is not winning at depth ${DEPTH} (${after})`;
      if (best.score > AI.MATE - 1000 && !isMate) return `move ${i} ${legal.san} misses a mate (${best.move})`;
      if (best.score - after > 100) return `move ${i} ${legal.san} scores ${after}, ${best.move} scores ${best.score}`;
      // a capture of something cheap with the queen that loses her is exactly the complaint: catch it
      if (legal.piece === 'q' && legal.captured && VAL[legal.captured] < 9 && c.moves({ verbose: true }).some(m => m.to === legal.to) && after < 400)
        return `move ${i} ${legal.san} hangs the queen`;
    }
    if (i + 1 < pz.moves.length) {
      // the opponent's scripted reply must be its best defence, or the next solver move looks odd
      const reply = pz.moves[i + 1], def = search(c.fen(), DEPTH - 1);
      if (!mate && def.move !== reply) {
        c.move(reply);
        const s = search(c.fen(), DEPTH - 2).score; // from the solver's side
        c.undo();
        if (s - -def.score > 150) return `reply ${reply} is a blunder (best defence ${def.move})`;
      }
      c.move(reply);
    }
  }
  if (!mate) {
    const end = search(c.fen(), DEPTH - 1);
    const solverScore = c.turnColor() === new Chess(pz.fen).turnColor() ? -end.score : end.score;
    if (solverScore < 250) return `final position is only ${solverScore} for the solver`;
  }
  if (mate && !c.isCheckmate()) return 'mate line does not end in checkmate';
  return null;
}

const bad = [];
const t0 = Date.now();
PUZZLES.forEach((pz, n) => {
  let err;
  try { err = check(pz); } catch (e) { err = 'error ' + e.message; }
  if (err) { bad.push(pz.id); console.log(pz.id, pz.themes.join(','), '-', err, '|', pz.fen, pz.moves.join(' ')); }
  if ((n + 1) % 50 === 0) console.error(`${n + 1}/${PUZZLES.length} checked, ${bad.length} bad, ${((Date.now() - t0) / 1000).toFixed(0)}s`);
});
console.log(`${bad.length} of ${PUZZLES.length} puzzles fail`);
if (process.argv.includes('--write') && bad.length) {
  const file = path.join(__dirname, '../public/js/puzzles.js');
  let src = fs.readFileSync(file, 'utf8');
  const start = src.indexOf('[['), end = src.indexOf(']].map') + 2;
  const raw = JSON.parse(src.slice(start, end)).filter(a => !bad.includes(a[0]));
  src = src.slice(0, start) + JSON.stringify(raw) + src.slice(end);
  fs.writeFileSync(file, src);
  console.log('removed', bad.length, '- kept', raw.length);
}

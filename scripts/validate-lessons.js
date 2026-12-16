// Checks every lesson: FENs load, scripted moves are legal, mate tasks have a mate, stars are reachable.
const { Chess } = require('../public/js/chess.js');
const { COURSES } = require('../public/js/lessons.js');
let errors = 0;
const err = (l, i, m) => { errors++; console.log(`✗ ${l.course}/${l.id} step ${i + 1}: ${m}`); };
function starMoves(type, sq) {
  const f = sq.charCodeAt(0) - 97, r = +sq[1] - 1, out = [];
  const add = (ff, rr) => { if (ff >= 0 && ff < 8 && rr >= 0 && rr < 8) out.push(String.fromCharCode(97 + ff) + (rr + 1)); };
  const slide = dirs => { for (const [df, dr] of dirs) for (let k = 1; k < 8; k++) add(f + df * k, r + dr * k); };
  if (type === 'r') slide([[1,0],[-1,0],[0,1],[0,-1]]);
  if (type === 'b') slide([[1,1],[1,-1],[-1,1],[-1,-1]]);
  if (type === 'q') slide([[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]);
  if (type === 'k') for (const df of [-1,0,1]) for (const dr of [-1,0,1]) if (df || dr) add(f + df, r + dr);
  if (type === 'n') for (const [df, dr] of [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]]) add(f + df, r + dr);
  if (type === 'p') { add(f, r + 1); if (r === 1) add(f, r + 2); }
  return out;
}
for (const c of COURSES) for (const l of c.lessons) l.steps.forEach((st, i) => {
  const t = st.task;
  if (t && t.type === 'stars') {
    const seen = new Set([t.from]); const q = [t.from];
    while (q.length) { const s = q.shift(); for (const n of starMoves(t.piece[1], s)) if (!seen.has(n)) { seen.add(n); q.push(n); } }
    for (const s of t.stars) if (!seen.has(s)) err(l, i, 'star unreachable ' + s);
    return;
  }
  if (!t || t.type === 'click') return;
  let g;
  try { g = new Chess(st.fen); } catch (e) { return err(l, i, 'bad FEN ' + e.message); }
  if (t.type === 'mate') { if (!g.moves({ verbose: true }).some(m => m.san.endsWith('#'))) err(l, i, 'no mate in 1'); return; }
  if (t.type === 'any') { if (!g.moves().length) err(l, i, 'no legal moves'); return; }
  const userColor = t.color || g.turnColor();
  t.moves.forEach((mv, k) => {
    const alts = mv.split('|');
    for (const a of alts) { const ok = g.move(a); if (!ok) err(l, i, `illegal move ${a} (#${k + 1}) in ${g.fen()}`); else g.undo(); }
    g.move(alts[0]);
  });
  if (/mate|#/.test(st.text) && l.id !== 'scholar') {}
});
console.log(errors ? errors + ' problem(s)' : 'All lessons valid ✓');
process.exit(errors ? 1 : 0);

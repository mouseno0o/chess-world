/* Chess World — training: puzzles, puzzle rush, coordinates, endgame drills, analysis; and the lesson player. */
(function () {
  'use strict';
  const { h, store, btn } = CW;
  const { Chess } = ChessCore;

  const THEMES = { mateIn1: 'Mate in 1', mateIn2: 'Mate in 2', mateIn3: 'Mate in 3', hangingPiece: 'Hanging piece', fork: 'Fork', tactic: 'Tactic', check: 'Check' };
  CW.themeName = t => THEMES[t] || t;

  function boardOpts(extra) {
    const s = store.settings();
    return Object.assign({ skin: CW.look.skin(), theme: CW.look.board(), killFx: CW.look.killFx(), coords: s.coords, showDests: s.showDests, autoQueen: s.autoQueen, animate: s.animation }, extra || {});
  }
  function layout(view, sideNodes) {
    const boardEl = h('div');
    const side = h('div', { class: 'side-col' }, sideNodes);
    view.appendChild(h('div', { class: 'game' }, h('div', { class: 'board-col' }, h('div', { style: { height: '8px' } }), boardEl), side));
    return { boardEl, side };
  }

  // ------------------------------------------------------------ TRAIN HUB
  CW.route('train', view => {
    const p = store.profile;
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🧩 Training'), h('p', { class: 'muted' }, 'Sharpen your tactics, vision and endgame technique.'))));
    view.appendChild(h('div', { class: 'grid grid-3' },
      CW.tile('🧩', 'Puzzles', `Rated tactics · your rating ${p.ratings.puzzles}`, '#/puzzles', { badge: `${p.puzzlesSolved} solved` }),
      CW.tile('⚡', 'Puzzle Rush', 'Solve as many as you can in 3 minutes', '#/rush', { badge: `Best ${p.progress.rushBest || 0}`, badgeCls: 'gold' }),
      CW.tile('🎯', 'Coordinates', 'Learn the board — find squares fast', '#/coords', { badge: `Best ${p.progress.coordsBest || 0}`, badgeCls: 'blue' }),
      CW.tile('♚', 'Endgame Drills', 'Practice winning endgames vs the computer', '#/drills', { badge: `${Object.keys(p.progress.drills).length}/${CW.DRILLS.length}` }),
      CW.tile('🔍', 'Analysis Board', 'Explore positions with the engine', '#/analysis'),
      CW.tile('🎓', 'Classes', 'Step-by-step interactive lessons', '#/learn')));
  });

  // ------------------------------------------------------------ PUZZLE ENGINE (shared by Puzzles and Rush)
  /** Runs one puzzle on a board. cb.onSolved(clean), cb.onFail(), cb.status(text, kind) */
  function PuzzleRunner(board, puzzle, cb) {
    const chess = new Chess(puzzle.fen);
    let idx = 0, failed = false, done = false, busy = true;
    const solverColor = chess.turnColor() === 'w' ? 'b' : 'w';
    board.setOrientation(solverColor);
    board.setArrows([]);
    board.setMarks({});
    board.setPosition(chess.fen(), { animate: false });
    board.opts.movable = () => (!busy && !done) ? solverColor : null;
    board.opts.dests = sq => chess.moves({ square: sq, verbose: true }).map(m => m.to);
    board.opts.onMove = (from, to, promo) => userMove(from, to, promo);
    function lastOf(mv) { return [mv.from, mv.to]; }
    function show(mv) {
      board.setPosition(chess.fen(), { lastMove: lastOf(mv), check: chess.inCheck() ? ChessCore.sqName(chess.kings[chess.turn]) : null });
    }
    function play(uci) { const mv = chess.move(uci); CW.moveSound(mv); show(mv); return mv; }
    setTimeout(() => { play(puzzle.moves[0]); idx = 1; busy = false; cb.status && cb.status('Your turn — find the best move for ' + (solverColor === 'w' ? 'White' : 'Black'), 'info'); }, 450);

    function userMove(from, to, promo) {
      const expected = puzzle.moves[idx];
      const mv = chess.move({ from, to, promotion: promo });
      if (!mv) return false;
      const correct = mv.uci === expected || (chess.isCheckmate());
      if (!correct) {
        show(mv);
        CW.sound.play('bad');
        board.setMarks({ [mv.to]: 'bad' });
        busy = true;
        if (!failed) { failed = true; cb.onFail && cb.onFail(); }
        cb.status && cb.status('✗ Not the best move — try again', 'bad');
        setTimeout(() => { chess.undo(); board.setMarks({}); const prev = chess.history({ verbose: true }).slice(-1)[0]; board.setPosition(chess.fen(), { lastMove: prev ? lastOf(prev) : null }); busy = false; }, 700);
        return true;
      }
      CW.moveSound(mv);
      show(mv);
      board.setMarks({ [mv.to]: 'good' });
      idx++;
      if (idx >= puzzle.moves.length || chess.isCheckmate()) {
        done = true;
        CW.sound.play('good');
        cb.status && cb.status('✓ ' + (failed ? 'Solved (with a mistake)' : 'Correct! Puzzle solved'), 'good');
        cb.onSolved && cb.onSolved(!failed);
        return true;
      }
      busy = true;
      cb.status && cb.status('✓ Good move! Keep going…', 'good');
      setTimeout(() => { board.setMarks({}); play(puzzle.moves[idx]); idx++; busy = false; }, 450);
      return true;
    }
    return {
      hint() {
        if (done) return;
        const u = puzzle.moves[idx];
        board.setMarks({ [u.slice(0, 2)]: 'hint' });
        if (!failed) { failed = true; cb.onFail && cb.onFail(true); }
      },
      solution() {
        if (done) return;
        if (!failed) { failed = true; cb.onFail && cb.onFail(true); }
        done = true;
        const rest = puzzle.moves.slice(idx);
        let i = 0;
        const stepIt = () => { if (i >= rest.length) { cb.status && cb.status('Solution shown', 'info'); cb.onShown && cb.onShown(); return; } const mv = play(rest[i++]); board.setArrows([[mv.from, mv.to, 'green']]); setTimeout(stepIt, 700); };
        stepIt();
      },
      get done() { return done; },
      solverColor,
    };
  }

  function pickPuzzle(rating, exclude) {
    const solved = store.profile.progress.solved;
    let pool = PUZZLES.filter(p => !solved[p.id] && !(exclude && exclude.has(p.id)));
    if (!pool.length) pool = PUZZLES.slice();
    pool.sort((a, b) => Math.abs(a.rating - rating) - Math.abs(b.rating - rating));
    const near = pool.slice(0, 12);
    return near[Math.floor(Math.random() * near.length)];
  }

  // ------------------------------------------------------------ PUZZLES (rated)
  CW.route('puzzles', (view, parts) => {
    const ratingEl = h('div', { class: 'big-stat' });
    const deltaEl = h('span', { class: 'small' });
    const info = h('div', { class: 'muted small' });
    const fb = h('div', { class: 'feedback info' }, 'Loading…');
    const btns = h('div', { class: 'btn-row' });
    const { boardEl } = layout(view, [
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { style: { flex: 1 } }, h('div', { class: 'muted small' }, 'Puzzle rating'), h('div', { class: 'row' }, ratingEl, deltaEl)), h('a', { class: 'btn btn-sm', href: '#/rush' }, '⚡ Rush')), info),
      fb, h('div', { class: 'card' }, btns),
      h('div', { class: 'card small muted' }, 'Solve without hints to gain rating. Mistakes or hints count as a loss. Your opponent\'s last move is played first.')]);
    const board = new ChessBoard(boardEl, boardOpts());
    let runner = null, cur = null, rated = false;
    const seen = new Set();
    function status(t, kind) { fb.className = 'feedback ' + (kind || 'info'); fb.textContent = t; }
    function updateRating() { ratingEl.textContent = store.profile.ratings.puzzles; }
    function apply(score) {
      if (rated) return;
      rated = true;
      const before = store.profile.ratings.puzzles;
      store.update(p => {
        const n = p.history.puzzles.length;
        const nr = CW.elo.next(p.ratings.puzzles, cur.rating, score, n);
        p.ratings.puzzles = nr;
        p.peaks.puzzles = Math.max(p.peaks.puzzles, nr);
        p.history.puzzles.push(nr);
        if (p.history.puzzles.length > 100) p.history.puzzles.shift();
        if (score === 1) { p.puzzlesSolved++; }
        p.progress.solved[cur.id] = score === 1 ? 1 : 0;
        const keys = Object.keys(p.progress.solved);
        if (keys.length > 3000) delete p.progress.solved[keys[0]];
      });
      const d = store.profile.ratings.puzzles - before;
      deltaEl.innerHTML = `<span style="color:${d >= 0 ? '#7fe0ad' : '#ff9a9a'};font-weight:800">${d >= 0 ? '+' : ''}${d}</span>`;
      updateRating();
    }
    function controls(solved) {
      btns.innerHTML = '';
      if (!solved) {
        btns.appendChild(btn('💡 Hint', '', () => runner && runner.hint()));
        btns.appendChild(btn('👁 Solution', '', () => runner && runner.solution()));
      } else {
        btns.appendChild(btn('🔍 Analyze', '', () => { const c = new Chess(cur.fen); CW.openAnalysis(cur.fen, cur.moves, runner.solverColor); }));
      }
      btns.appendChild(btn('Next ➜', solved ? 'btn-primary' : '', () => next()));
    }
    function load(pz) {
      cur = pz; rated = false; seen.add(pz.id);
      deltaEl.textContent = '';
      info.textContent = `Puzzle #${pz.id.slice(1)} · rating ${pz.rating} · ${pz.themes.map(CW.themeName).join(', ')}`;
      status('Watch your opponent\'s move…', 'info');
      controls(false);
      runner = PuzzleRunner(board, pz, {
        status,
        onSolved: clean => { apply(clean ? 1 : 0); controls(true); if (clean) CW.toast('Puzzle solved!', 'good'); },
        onFail: () => apply(0),
        onShown: () => controls(true),
      });
    }
    function next() { load(pickPuzzle(store.profile.ratings.puzzles, seen)); }
    updateRating();
    const direct = parts[0] && PUZZLES.find(p => p.id === parts[0]);
    if (direct) load(direct); else next();
  });

  // ------------------------------------------------------------ PUZZLE RUSH
  CW.route('rush', view => {
    const timeEl = h('div', { class: 'big-stat' }, '3:00');
    const scoreEl = h('div', { class: 'big-stat gold' }, '0');
    const strikesEl = h('div', { class: 'strikes' });
    const fb = h('div', { class: 'feedback info' }, 'Solve as many puzzles as you can in 3 minutes. Three mistakes and you\'re out!');
    const startBtn = btn('Start Rush ⚡', 'btn-gold btn-lg btn-block', start);
    const { boardEl } = layout(view, [
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { style: { flex: 1 } }, h('div', { class: 'muted small' }, 'Time'), timeEl), h('div', { style: { flex: 1 } }, h('div', { class: 'muted small' }, 'Score'), scoreEl), h('div', null, h('div', { class: 'muted small' }, 'Lives'), strikesEl))),
      fb, h('div', { class: 'card' }, startBtn, h('p', { class: 'muted small', style: { margin: '10px 0 0' } }, 'Personal best: ', h('b', null, String(store.profile.progress.rushBest || 0))))]);
    const board = new ChessBoard(boardEl, boardOpts());
    board.setPosition(ChessCore.START_FEN, { animate: false });
    let score = 0, strikes = 0, end = 0, timer = null, running = false, level = 0;
    const used = new Set();
    function renderStrikes() { strikesEl.textContent = '❤️'.repeat(3 - strikes) + '🖤'.repeat(strikes); }
    renderStrikes();
    function status(t, k) { fb.className = 'feedback ' + (k || 'info'); fb.textContent = t; }
    function start() {
      score = 0; strikes = 0; level = 0; used.clear(); running = true;
      scoreEl.textContent = '0'; renderStrikes();
      startBtn.disabled = true; startBtn.style.display = "none";
      end = Date.now() + 180000;
      clearInterval(timer);
      timer = setInterval(() => {
        const left = end - Date.now();
        timeEl.textContent = CW.fmtClock(left);
        if (left <= 0) finish('Time\'s up!');
      }, 100);
      nextPuzzle();
    }
    function nextPuzzle() {
      if (!running) return;
      const target = 400 + level * 70;
      let pool = PUZZLES.filter(p => !used.has(p.id));
      pool.sort((a, b) => Math.abs(a.rating - target) - Math.abs(b.rating - target));
      const pz = pool.slice(0, 5)[Math.floor(Math.random() * Math.min(5, pool.length))];
      if (!pz) return finish('You solved them all!');
      used.add(pz.id);
      let failed = false;
      PuzzleRunner(board, pz, {
        status: (t, k) => { if (running) status(t, k); },
        onSolved: clean => { if (!running) return; if (clean) { score++; level++; scoreEl.textContent = score; } setTimeout(nextPuzzle, 350); },
        onFail: () => {
          if (!running || failed) return;
          failed = true; strikes++; renderStrikes();
          if (strikes >= 3) setTimeout(() => finish('Three strikes!'), 400);
          else setTimeout(nextPuzzle, 750);
        },
      });
    }
    function finish(why) {
      if (!running) return;
      running = false; clearInterval(timer);
      board.opts.movable = () => null;
      startBtn.disabled = false; startBtn.style.display = ""; startBtn.textContent = 'Play again ⚡';
      const best = store.profile.progress.rushBest || 0;
      if (score > best) store.update(p => { p.progress.rushBest = score; });
      CW.sound.play('end');
      status(`${why} Final score: ${score}`, score > best ? 'good' : 'info');
      CW.modal({ title: '⚡ Puzzle Rush', body: h('div', null, h('div', { class: 'result-big' }, String(score)), h('p', { class: 'muted', style: { textAlign: 'center' } }, why + (score > best ? ' New personal best! 🎉' : ` Best: ${best}`))), actions: [{ label: 'Close' }, { label: 'Play again', cls: 'btn-gold', onClick: start }] });
    }
    return () => { running = false; clearInterval(timer); };
  });

  // ------------------------------------------------------------ COORDINATES
  CW.route('coords', view => {
    const target = h('div', { class: 'coord-target' }, '—');
    const scoreEl = h('div', { class: 'big-stat gold' }, '0');
    const timeEl = h('div', { class: 'big-stat' }, '0:30');
    let orient = 'w', showPieces = false;
    const seg = h('div', { class: 'seg' });
    function renderSeg() {
      seg.innerHTML = '';
      [['w', 'White'], ['b', 'Black']].forEach(([o, l]) => seg.appendChild(h('button', { class: o === orient ? 'on' : '', onclick: () => { if (running) return; orient = o; board.setOrientation(o); renderSeg(); } }, l)));
    }
    const pcs = h('input', { type: 'checkbox' });
    pcs.addEventListener('change', () => { showPieces = pcs.checked; board.setPosition(showPieces ? ChessCore.START_FEN : '8/8/8/8/8/8/8/8 w - - 0 1', { animate: false }); });
    const startBtn = btn('Start', 'btn-primary btn-lg btn-block', start);
    const { boardEl } = layout(view, [
      h('div', { class: 'card' }, h('div', { class: 'muted small', style: { textAlign: 'center' } }, 'Find this square'), target),
      h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { style: { flex: 1 } }, h('div', { class: 'muted small' }, 'Time'), timeEl), h('div', null, h('div', { class: 'muted small' }, 'Score'), scoreEl))),
      h('div', { class: 'card' }, h('div', { class: 'row wrap' }, h('span', null, 'Play as'), seg), h('label', { class: 'switch' }, h('span', null, 'Show pieces'), pcs), startBtn,
        h('p', { class: 'muted small', style: { margin: '10px 0 0' } }, 'Best: ', h('b', null, String(store.profile.progress.coordsBest || 0)), ' · Tap as many correct squares as you can in 30 seconds.'))]);
    const board = new ChessBoard(boardEl, boardOpts({ coords: false, onSquare: sq => clickSq(sq) }));
    board.setPosition('8/8/8/8/8/8/8/8 w - - 0 1', { animate: false });
    renderSeg();
    let running = false, score = 0, cur = null, end = 0, timer = null;
    function rnd() { return 'abcdefgh'[Math.floor(Math.random() * 8)] + (1 + Math.floor(Math.random() * 8)); }
    function start() {
      running = true; score = 0; scoreEl.textContent = '0'; startBtn.disabled = true;
      cur = rnd(); target.textContent = cur;
      end = Date.now() + 30000;
      timer = setInterval(() => { const left = end - Date.now(); timeEl.textContent = CW.fmtClock(left); if (left <= 0) stop(); }, 100);
    }
    function clickSq(sq) {
      if (!running) return;
      if (sq === cur) { score++; scoreEl.textContent = score; board.setMarks({ [sq]: 'good' }); CW.sound.play('tick'); }
      else { board.setMarks({ [sq]: 'bad', [cur]: 'target' }); CW.sound.play('bad'); }
      let n; do { n = rnd(); } while (n === cur);
      cur = n; target.textContent = cur;
      setTimeout(() => board.setMarks({}), 300);
    }
    function stop() {
      running = false; clearInterval(timer); startBtn.disabled = false; startBtn.textContent = 'Play again';
      target.textContent = '—';
      const best = store.profile.progress.coordsBest || 0;
      if (score > best) store.update(p => { p.progress.coordsBest = score; });
      CW.modal({ title: '🎯 Coordinates', body: h('div', null, h('div', { class: 'result-big' }, String(score)), h('p', { class: 'muted', style: { textAlign: 'center' } }, score > best ? 'New personal best! 🎉' : `Best: ${best}`)), actions: [{ label: 'Close' }, { label: 'Again', cls: 'btn-primary', onClick: start }] });
    }
    return () => clearInterval(timer);
  });

  // ------------------------------------------------------------ DRILLS
  CW.route('drills', view => {
    const done = store.profile.progress.drills;
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, '♚ Endgame Drills'), h('p', { class: 'muted' }, 'Win these positions against a strong defender.'))));
    const grid = h('div', { class: 'grid grid-3' });
    CW.DRILLS.forEach(d => {
      const mini = h('div', { style: { width: '100%' } });
      const card = h('a', { class: 'tile', href: '#/drill/' + d.id, style: { minHeight: 0 } }, mini, h('div', { class: 'row' }, h('div', { class: 't-title', style: { flex: 1 } }, d.title), done[d.id] ? h('span', { class: 'badge green' }, '✓ Done') : h('span', { class: 'badge' }, d.level)),
        h('div', { class: 't-sub' }, d.goal === 'mate' ? 'Checkmate the bot' : 'Promote the pawn'));
      grid.appendChild(card);
      const b = new ChessBoard(mini, boardOpts({ coords: false }));
      b.setPosition(d.fen, { animate: false });
    });
    view.appendChild(grid);
  });
  CW.route('drill', (view, parts) => {
    const d = CW.DRILLS.find(x => x.id === parts[0]);
    if (!d) { CW.go('#/drills'); return; }
    return CW.startDrill(view, d);
  });
  CW.route('analysis', view => {
    const o = CW.pendingAnalysis; CW.pendingAnalysis = null;
    return CW.startAnalysis(view, o || {});
  });

  // ------------------------------------------------------------ LESSON PLAYER
  function fenFromMap(map, turn) {
    let s = '';
    for (let r = 8; r >= 1; r--) {
      let e = 0;
      for (const f of 'abcdefgh') {
        const p = map[f + r];
        if (!p) { e++; continue; }
        if (e) { s += e; e = 0; }
        s += p[0] === 'w' ? p[1].toUpperCase() : p[1];
      }
      if (e) s += e;
      if (r > 1) s += '/';
    }
    return s + ' ' + (turn || 'w') + ' - - 0 1';
  }
  function starDests(code, sq) {
    const t = code[1], f = sq.charCodeAt(0) - 97, r = +sq[1] - 1, out = [];
    const add = (ff, rr) => { if (ff >= 0 && ff < 8 && rr >= 0 && rr < 8) out.push(String.fromCharCode(97 + ff) + (rr + 1)); };
    const slide = dirs => { for (const [df, dr] of dirs) for (let k = 1; k < 8; k++) add(f + df * k, r + dr * k); };
    const R = [[1, 0], [-1, 0], [0, 1], [0, -1]], B = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
    if (t === 'r') slide(R);
    if (t === 'b') slide(B);
    if (t === 'q') slide(R.concat(B));
    if (t === 'k') for (const [df, dr] of R.concat(B)) add(f + df, r + dr);
    if (t === 'n') for (const [df, dr] of [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]]) add(f + df, r + dr);
    if (t === 'p') { add(f, r + 1); if (r === 1) add(f, r + 2); }
    return out;
  }

  CW.startLesson = function (view, courseId, lessonId) {
    const course = Lessons.COURSES.find(c => c.id === courseId);
    const lesson = course && course.lessons.find(l => l.id === lessonId);
    if (!lesson) { CW.go('#/learn'); return; }
    let stepIdx = 0, stepDone = false, timers = [];
    const titleEl = h('div', null, h('a', { href: '#/learn', class: 'small' }, '← ' + course.title), h('h2', { style: { margin: '4px 0 8px' } }, lesson.title));
    const dots = h('div', { class: 'steps-dots' });
    const textEl = h('div', { class: 'lesson-text' });
    const fb = h('div', { class: 'feedback info hidden' });
    const btns = h('div', { class: 'btn-row' });
    const { boardEl } = layout(view, [h('div', { class: 'card' }, titleEl, dots), h('div', { class: 'card' }, textEl), fb, h('div', { class: 'card' }, btns)]);
    const board = new ChessBoard(boardEl, boardOpts({ onSquare: sq => onSquare(sq) }));
    let chess = null, starState = null, task = null, moveIdx = 0, userColor = 'w', busy = false;

    function later(fn, ms) { timers.push(setTimeout(fn, ms)); }
    function feedback(t, k) { fb.classList.remove('hidden'); fb.className = 'feedback ' + (k || 'info'); fb.innerHTML = t; }
    function hideFb() { fb.classList.add('hidden'); }

    function renderDots() {
      dots.innerHTML = '';
      lesson.steps.forEach((s, i) => dots.appendChild(h('i', { class: i < stepIdx || (i === stepIdx && stepDone) ? 'done' : i === stepIdx ? 'cur' : '' })));
    }
    function renderButtons() {
      btns.innerHTML = '';
      if (stepIdx > 0) btns.appendChild(btn('← Back', '', () => loadStep(stepIdx - 1)));
      if (task && !stepDone) {
        if (task.hint || task.type === 'moves' || task.type === 'mate' || task.type === 'stars') btns.appendChild(btn('💡 Hint', '', hint));
        btns.appendChild(btn('↻ Retry', '', () => loadStep(stepIdx)));
      }
      const last = stepIdx === lesson.steps.length - 1;
      const nextBtn = btn(last ? 'Finish ✓' : 'Next →', 'btn-primary', () => last ? complete() : loadStep(stepIdx + 1));
      nextBtn.disabled = !!task && !stepDone;
      btns.appendChild(nextBtn);
    }
    function markDone(msg) {
      stepDone = true; busy = false;
      board.opts.movable = () => null;
      CW.sound.play('good');
      feedback('✓ ' + (msg || 'Well done!'), 'good');
      renderDots(); renderButtons();
    }
    function hint() {
      if (!task) return;
      if (task.type === 'moves') {
        const u = task.moves[moveIdx].split('|')[0];
        board.setArrows([[u.slice(0, 2), u.slice(2, 4), 'blue']]);
        if (task.hint) feedback('💡 ' + task.hint, 'info');
      } else if (task.type === 'mate') {
        const m = chess.moves({ verbose: true }).find(x => x.san.endsWith('#'));
        if (m) board.setMarks({ [m.from]: 'hint' });
        feedback('💡 ' + (task.hint || 'Look for a check the king cannot escape.'), 'info');
      } else if (task.type === 'stars') {
        feedback('💡 Plan a route: every move must follow how the ' + ({ r: 'rook', b: 'bishop', q: 'queen', k: 'king', n: 'knight', p: 'pawn' }[task.piece[1]]) + ' moves.', 'info');
      } else if (task.hint) feedback('💡 ' + task.hint, 'info');
    }

    function loadStep(i) {
      timers.forEach(clearTimeout); timers = [];
      stepIdx = i; stepDone = false; busy = false; moveIdx = 0;
      const st = lesson.steps[i];
      task = st.task || null;
      textEl.innerHTML = st.text;
      hideFb();
      board.setArrows(st.arrows ? st.arrows.map(a => [a[0], a[1], a[2] || 'green']) : []);
      board.setMarks(st.marks || {});
      board.opts.movable = () => null;
      chess = null; starState = null;
      if (task && task.type === 'stars') {
        starState = { sq: task.from, stars: new Set(task.stars), moves: 0 };
        board.setOrientation('w');
        drawStars(false);
        board.opts.movable = () => stepDone ? null : task.piece[0];
        board.opts.dests = sq => sq === starState.sq ? starDests(task.piece, sq) : [];
        board.opts.onMove = (from, to) => {
          starState.sq = to; starState.moves++;
          CW.sound.play(starState.stars.has(to) ? 'good' : 'move');
          starState.stars.delete(to);
          drawStars(true);
          if (task.piece[1] === 'p' && to[1] === '8') starState.stars.clear();
          if (!starState.stars.size) markDone(`All stars collected in ${starState.moves} moves!`);
          return true;
        };
      } else {
        const fen = st.fen || (i > 0 ? null : ChessCore.START_FEN);
        if (fen) {
          board.setOrientation(st.orientation || (task && task.color) || (task ? fen.split(' ')[1] : 'w'));
          board.setPosition(fen, { animate: false });
        }
        if (task && task.type !== 'click') {
          chess = new Chess(st.fen);
          userColor = task.color || chess.turnColor();
          board.opts.movable = () => (!busy && !stepDone && chess.turnColor() === userColor) ? userColor : null;
          board.opts.dests = sq => chess.moves({ square: sq, verbose: true }).map(m => m.to);
          board.opts.onMove = (from, to, promo) => onLessonMove(from, to, promo);
          if (task.type === 'moves' && chess.turnColor() !== userColor) { busy = true; later(() => autoMove(), 600); }
        }
        if (task && task.type === 'click') feedback('Tap the square <b>' + task.square + '</b>', 'info');
      }
      renderDots(); renderButtons();
    }

    function drawStars(animate) {
      const map = { [starState.sq]: task.piece };
      board.setPosition(fenFromMap(map), { animate });
      const marks = {};
      starState.stars.forEach(s => { marks[s] = 'star'; });
      board.setMarks(marks);
    }

    function showChess(mv) {
      board.setPosition(chess.fen(), { lastMove: [mv.from, mv.to], check: chess.inCheck() ? ChessCore.sqName(chess.kings[chess.turn]) : null });
    }
    function autoMove() {
      const u = task.moves[moveIdx].split('|')[0];
      const mv = chess.move(u);
      if (!mv) return;
      CW.moveSound(mv); showChess(mv);
      moveIdx++; busy = false;
      if (moveIdx >= task.moves.length) markDone();
    }
    function onLessonMove(from, to, promo) {
      board.setArrows([]);
      const mv = chess.move({ from, to, promotion: promo });
      if (!mv) return false;
      let ok;
      if (task.type === 'any') ok = true;
      else if (task.type === 'mate') ok = chess.isCheckmate();
      else ok = task.moves[moveIdx].split('|').includes(mv.uci);
      CW.moveSound(mv); showChess(mv);
      if (!ok) {
        busy = true;
        CW.sound.play('bad');
        feedback(task.type === 'mate' ? (chess.isStalemate() ? '✗ That\'s stalemate — a draw! Try again.' : '✗ That\'s not checkmate. Try again!') : '✗ Not quite — try again.', 'bad');
        board.setMarks({ [mv.to]: 'bad' });
        later(() => { chess.undo(); board.setMarks({}); const prev = chess.history({ verbose: true }).slice(-1)[0]; board.setPosition(chess.fen(), { lastMove: prev ? [prev.from, prev.to] : null }); busy = false; }, 800);
        return true;
      }
      board.setMarks({});
      if (task.type !== 'moves') return markDone(task.type === 'mate' ? 'Checkmate! 🎉' : 'Good — you\'re out of check!'), true;
      moveIdx++;
      if (moveIdx >= task.moves.length) { markDone(); return true; }
      feedback('✓ Good! Keep going…', 'good');
      busy = true;
      later(autoMove, 550);
      return true;
    }
    function onSquare(sq) {
      if (!task || task.type !== 'click' || stepDone) return;
      if (sq === task.square) { board.setMarks({ [sq]: 'good' }); markDone(`Yes, that's ${sq}!`); }
      else { board.setMarks({ [sq]: 'bad' }); CW.sound.play('bad'); feedback(`That's ${sq}. Find <b>${task.square}</b>.`, 'bad'); later(() => board.setMarks({}), 500); }
    }
    function complete() {
      const key = course.id + '/' + lesson.id;
      const first = !store.profile.progress.lessons[key];
      store.update(p => { p.progress.lessons[key] = Date.now(); });
      CW.sound.play('unlock');
      const all = Lessons.ALL;
      const idx = all.findIndex(l => l.course === course.id && l.id === lesson.id);
      const nxt = all[idx + 1];
      CW.modal({
        title: '🎓 Lesson complete!',
        body: h('p', null, `You finished "${lesson.title}".` + (first ? ' Great work!' : '')),
        actions: [{ label: 'All classes', onClick: () => CW.go('#/learn') }].concat(nxt ? [{ label: 'Next: ' + nxt.title, cls: 'btn-primary', onClick: () => CW.go(`#/lesson/${nxt.course}/${nxt.id}`) }] : []),
      });
    }
    loadStep(0);
    return () => timers.forEach(clearTimeout);
  };
})();

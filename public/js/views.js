/* Chess World — pages: home, play, bots, online lobby, classes, leaderboard, skins, profile, sign-in. */
(function () {
  'use strict';
  const { h, store, btn } = CW;
  const TCS = [['1+0', 'Bullet'], ['3+0', 'Blitz'], ['3+2', 'Blitz'], ['5+0', 'Blitz'], ['10+0', 'Rapid'], ['10+5', 'Rapid'], ['15+10', 'Rapid'], ['30+0', 'Classical'], ['2+1', 'Bullet']];
  CW.TCS = TCS;
  const isStdTc = t => TCS.some(x => x[0] === t);

  // ------------------------------------------------------------ custom rounds (Universe perk)
  /** pick any clock: 1-180 minutes plus a 0-60 s increment */
  CW.customTcModal = function (cur, onPick) {
    const [m0, i0] = /^\d+\+\d+$/.test(cur || '') ? cur.split('+').map(Number) : [7, 3];
    let mins = m0, inc = i0;
    // the minutes slider moves in bigger steps further up, so 1-180 fits one slider
    const MSTEPS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 105, 120, 150, 180];
    const near = v => MSTEPS.reduce((bi, x, i) => Math.abs(x - v) < Math.abs(MSTEPS[bi] - v) ? i : bi, 0);
    const big = h('div', { class: 'tc-big' }), kind = h('div', { class: 'tc-kind' });
    const ms = h('input', { type: 'range', min: 0, max: MSTEPS.length - 1, step: 1, value: near(mins), 'aria-label': 'Minutes' });
    const is = h('input', { type: 'range', min: 0, max: 60, step: 1, value: inc, 'aria-label': 'Increment in seconds' });
    const mLab = h('b'), iLab = h('b');
    const chips = h('div', { class: 'tc-presets' });
    const presets = [['1+1', 'Bullet'], ['2+1', 'Bullet'], ['3+5', 'Blitz'], ['7+3', 'Blitz'], ['12+8', 'Rapid'], ['20+10', 'Rapid'], ['45+15', 'Classical'], ['90+30', 'Classical']];
    const sync = () => {
      const t = `${mins}+${inc}`, est = mins * 60 + inc * 40; // FIDE-style estimate for 40 moves
      big.textContent = t; mLab.textContent = mins + ' min'; iLab.textContent = '+' + inc + ' s';
      kind.textContent = (est < 180 ? '⚡ Bullet' : est < 600 ? '🔥 Blitz' : est < 3600 ? '⏳ Rapid' : '🐢 Classical') + ` · about ${Math.round(est * 2 / 60)} min a game`;
      [...chips.children].forEach(c => c.classList.toggle('on', c.dataset.t === t));
    };
    presets.forEach(([t, k]) => chips.appendChild(h('button', { class: 'chip', 'data-t': t, onclick: () => { [mins, inc] = t.split('+').map(Number); ms.value = near(mins); is.value = inc; sync(); } }, t, h('small', null, k))));
    ms.addEventListener('input', () => { mins = MSTEPS[+ms.value]; sync(); });
    is.addEventListener('input', () => { inc = +is.value; sync(); });
    sync();
    CW.modal({
      title: '⏱ Custom clock',
      body: h('div', { class: 'tc-custom' }, h('div', { class: 'tc-face' }, big, kind), chips,
        h('label', { class: 'tc-slide' }, h('span', null, 'Minutes each'), mLab, ms),
        h('label', { class: 'tc-slide' }, h('span', null, 'Added per move'), iLab, is),
        h('p', { class: 'muted small' }, 'Custom clocks can be rated or casual, your choice. Custom armies are always casual.')),
      actions: [{ label: 'Cancel' }, { label: 'Use this clock', cls: 'btn-primary', onClick: () => {
        const t = `${mins}+${inc}`;
        if (!Universe.parseTc(t, null, true)) { CW.toast('Minutes 1–180, increment 0–60', 'bad'); return false; }
        onPick(t);
      } }],
    });
  };
  /** a "Custom" button for a row of clock buttons (seg = small segmented style) */
  CW.customTcBtn = function (cur, onPick, seg) {
    const custom = cur && cur !== 'none' && !isStdTc(cur);
    const click = () => { if (!CW.universe.has()) return CW.universe.upsell('Custom rounds'); CW.customTcModal(cur, onPick); };
    if (seg) return h('button', { class: custom ? 'on' : '', onclick: click }, custom ? '⏱ ' + cur : '⏱ Custom');
    return h('button', { class: 'tc-btn' + (custom ? ' on' : ''), onclick: click }, custom ? cur : '⏱', h('small', null, custom ? 'Custom' : 'Custom 🌌'));
  };
  /** Army builder: pick an army for each side (all queens, all bishops, a lone king...), edit the
   * board square by square, or paste a FEN. Calls onPick(fen) or onPick(null) for the standard start. */
  CW.customFenModal = function (cur, onPick) {
    const board = {}; // 'e1' -> 'K'
    let turn = 'w', castle = 'KQkq', tool = 'Q', side = { w: 'classic', b: 'classic' };
    const load = fen => {
      for (const k in board) delete board[k];
      const parts = fen.split(' ');
      parts[0].split('/').forEach((row, r) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { board['abcdefgh'[f] + (8 - r)] = ch; f++; } } });
      turn = parts[1] === 'b' ? 'b' : 'w'; castle = parts[2] || '-';
    };
    const fenOf = () => {
      const rows = [];
      for (let r = 8; r >= 1; r--) { let row = '', e = 0; for (const f of 'abcdefgh') { const pc = board[f + r]; if (pc) { if (e) row += e; e = 0; row += pc; } else e++; } if (e) row += e; rows.push(row); }
      return rows.join('/') + ' ' + turn + ' ' + (castle || '-') + ' - 0 1';
    };
    load(cur || ChessCore.START_FEN);
    const skin = CW.look.skin();
    const grid = h('div', { class: 'ed-board' });
    const err = h('div', { class: 'small ed-err' });
    const fenIn = h('input', { type: 'text', spellcheck: 'false', class: 'ed-fen', 'aria-label': 'FEN' });
    const turnSeg = h('div', { class: 'seg' });
    const pal = h('div', { class: 'ed-pal' });
    const armyRow = c => {
      const sel = h('select', { 'aria-label': (c === 'w' ? 'White' : 'Black') + ' army' },
        h('option', { value: '' }, 'Custom'), Universe.ARMIES.map(a => h('option', { value: a.id }, a.icon + ' ' + a.name)));
      sel.value = side[c] || '';
      sel.addEventListener('change', () => {
        if (!sel.value) return;
        side[c] = sel.value;
        const ranks = c === 'w' ? ['1', '2'] : ['8', '7'];
        // the army replaces that side's pieces; the other side keeps its own
        for (const k in board) if ((board[k] === board[k].toUpperCase()) === (c === 'w')) delete board[k];
        const army = Universe.armyFen(sel.value, sel.value).split(' ')[0].split('/');
        const rowsFor = c === 'w' ? [army[7], army[6]] : [army[0], army[1]];
        rowsFor.forEach((row, i) => { let f = 0; for (const ch of row) { if (/\d/.test(ch)) f += +ch; else { board['abcdefgh'[f] + ranks[i]] = ch; f++; } } });
        const cs = (side.w === 'classic' ? 'KQ' : '') + (side.b === 'classic' ? 'kq' : '');
        castle = cs || '-';
        draw();
      });
      return h('label', { class: 'field ed-army' }, h('span', null, c === 'w' ? '⚪ White army' : '⚫ Black army'), sel);
    };
    const selW = armyRow('w'), selB = armyRow('b');
    function check() {
      const r = Universe.checkSetup(fenOf(), ChessCore.Chess);
      err.textContent = r.error ? '⚠ ' + r.error : '✓ Ready to play';
      err.classList.toggle('ok', !r.error);
      return r;
    }
    function draw() {
      grid.innerHTML = '';
      for (let r = 8; r >= 1; r--) for (const f of 'abcdefgh') {
        const sq = f + r, pc = board[sq];
        const cell = h('button', { class: 'ed-sq ' + (('abcdefgh'.indexOf(f) + r) % 2 ? 'light' : 'dark'), 'aria-label': sq, onclick: () => {
          const colorOf = pcs => pcs === pcs.toUpperCase() ? 'w' : 'b';
          if (board[sq]) side[colorOf(board[sq])] = ''; // the army is now custom
          if (tool === 'x' || board[sq] === tool) delete board[sq];
          else {
            if (tool === 'K' || tool === 'k') for (const k in board) if (board[k] === tool) delete board[k]; // one king each
            board[sq] = tool;
            side[colorOf(tool)] = '';
          }
          castle = castle.split('').filter(ch => ({ K: board.e1 === 'K' && board.h1 === 'R', Q: board.e1 === 'K' && board.a1 === 'R', k: board.e8 === 'k' && board.h8 === 'r', q: board.e8 === 'k' && board.a8 === 'r' })[ch]).join('') || '-';
          draw();
        } });
        if (pc) cell.appendChild(h('img', { src: Pieces.pieceUrl(skin, pc === pc.toUpperCase() ? 'w' : 'b', pc.toLowerCase()), alt: pc, draggable: 'false' }));
        grid.appendChild(cell);
      }
      selW.querySelector('select').value = side.w || '';
      selB.querySelector('select').value = side.b || '';
      turnSeg.innerHTML = '';
      [['w', 'White to move'], ['b', 'Black to move']].forEach(([v, l]) => turnSeg.appendChild(h('button', { class: turn === v ? 'on' : '', onclick: () => { turn = v; draw(); } }, l)));
      pal.innerHTML = '';
      for (const c of ['w', 'b']) for (const t of 'kqrbnp') {
        const code = c === 'w' ? t.toUpperCase() : t;
        pal.appendChild(h('button', { class: 'ed-tool' + (tool === code ? ' on' : ''), 'aria-label': (c === 'w' ? 'white ' : 'black ') + t, onclick: () => { tool = code; draw(); } },
          h('img', { src: Pieces.pieceUrl(skin, c, t), alt: '', draggable: 'false' })));
      }
      pal.appendChild(h('button', { class: 'ed-tool ed-x' + (tool === 'x' ? ' on' : ''), 'aria-label': 'eraser', onclick: () => { tool = 'x'; draw(); } }, '⌫'));
      fenIn.value = fenOf();
      check();
    }
    fenIn.addEventListener('change', () => {
      const r = Universe.checkSetup(fenIn.value, ChessCore.Chess);
      if (r.error) { err.textContent = '⚠ ' + r.error; err.classList.remove('ok'); return; }
      load(r.fen); side = { w: '', b: '' }; draw();
    });
    draw();
    const m = CW.modal({
      title: '♛ Custom army',
      body: h('div', { class: 'ed' },
        h('p', { class: 'muted small' }, 'Pick an army for each side, or tap a piece below and then tap squares to place it (tap again to remove). Custom-army games are always casual.'),
        h('div', { class: 'ed-armies' }, selW, selB),
        grid, pal,
        h('div', { class: 'row', style: { marginTop: '8px', flexWrap: 'wrap', gap: '6px' } }, turnSeg,
          btn('Clear', 'btn-sm', () => { for (const k in board) delete board[k]; board.e1 = 'K'; board.e8 = 'k'; castle = '-'; side = { w: 'lone', b: 'lone' }; draw(); }),
          btn('Flip sides', 'btn-sm', () => { const nb = {}; for (const k in board) { const pc = board[k]; nb[k[0] + (9 - +k[1])] = pc === pc.toUpperCase() ? pc.toLowerCase() : pc.toUpperCase(); } load(fenOf()); for (const k in board) delete board[k]; Object.assign(board, nb); castle = castle.split('').map(ch => ch === ch.toUpperCase() ? ch.toLowerCase() : ch.toUpperCase()).sort().join(''); side = { w: side.b, b: side.w }; draw(); })),
        h('details', { class: 'ed-adv' }, h('summary', null, 'FEN (advanced)'), fenIn),
        err),
      actions: [{ label: 'Standard start', onClick: () => onPick(null) }, { label: 'Use this army', cls: 'btn-primary', onClick: () => {
        const r = check();
        if (r.error) { CW.toast(r.error, 'bad'); return false; }
        onPick(Universe.isStandard(r.fen) ? null : r.fen);
      } }],
    });
    m.el.classList.add('modal-wide');
  };
  /** a short label for a custom start: "All queens vs Classic" or "Custom position" */
  CW.armyLabel = function (fen) {
    if (!fen) return 'Classic';
    const rows = fen.split(' ')[0].split('/');
    const match = (c, back, front) => Universe.ARMIES.find(a => { const r = Universe.armyFen(a.id, a.id).split(' ')[0].split('/'); return c === 'w' ? r[7] === back && r[6] === front : r[0] === back && r[1] === front; });
    if (rows.slice(2, 6).every(r => r === '8')) {
      const w = match('w', rows[7], rows[6]), b = match('b', rows[0], rows[1]);
      if (w && b) return w.id === b.id ? w.name : w.name + ' vs ' + b.name;
    }
    return 'Custom position';
  };
  CW.customFenBtn = function (cur, onPick) {
    return btn(cur ? '♛ ' + CW.armyLabel(cur) + ' ✓' : '♛ Custom army', 'btn-sm' + (cur ? ' btn-primary' : ''), () => { if (!CW.universe.has()) return CW.universe.upsell('Custom armies'); CW.customFenModal(cur, onPick); });
  };

  function knightSvg() {
    return '<svg viewBox="0 0 100 100" class="hero-knight"><path fill="#fff" d="M68 77 C70 62 72 46 66 33 C61 22 52 16 43 16.5 L39 8 L34.5 18.5 C27 23 21 33 16.5 44 C14.5 49 17 53.5 22 54 C28 54.5 31.5 50.5 36.5 50 C40.5 49.5 43.5 47 46 44 C44.5 55 37 64 34 77 Z M20 89 Q20 76 32 75 H68 Q80 76 80 89 Z"/></svg>';
  }
  function tile(icon, title, sub, href, extra) {
    const t = h('a', { class: 'tile' + (extra && extra.disabled ? ' disabled' : ''), href }, h('div', { class: 't-icon' }, icon), h('div', { class: 't-title' }, title), h('div', { class: 't-sub' }, sub));
    if (extra && extra.badge) t.appendChild(h('span', { class: 'badge ' + (extra.badgeCls || 'green') + ' badge' }, extra.badge));
    return t;
  }
  CW.tile = tile;

  function sparkline(values, color) {
    const v = values.length > 1 ? values : [values[0] || 800, values[0] || 800];
    const min = Math.min(...v) - 10, max = Math.max(...v) + 10;
    const pts = v.map((x, i) => `${(i / (v.length - 1)) * 100},${40 - ((x - min) / (max - min)) * 36 - 2}`).join(' ');
    return h('svg', { class: 'spark', viewBox: '0 0 100 40', preserveAspectRatio: 'none', html: `<polyline points="${pts}" fill="none" stroke="${color || '#4caf7d'}" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>` });
  }
  CW.sparkline = sparkline;

  function nextSkinCard() {
    const peak = CW.skins.peak();
    const next = CW.skins.next();
    const card = h('div', { class: 'card' });
    if (!next) card.appendChild(h('div', null, '👑 ', h('b', null, 'Every rating skin unlocked!'), ' You are a legend.'));
    else {
    const prev = [...Pieces.SKINS].reverse().find(s => !s.puzzles && s.unlock <= peak) || Pieces.SKINS[0];
    const pct = Math.max(2, Math.min(100, (peak - prev.unlock) / (next.unlock - prev.unlock) * 100));
    card.appendChild(h('div', { class: 'row' },
      h('div', { class: 'row', style: { gap: '0' } }, ['k', 'q'].map(t => h('img', { src: Pieces.pieceUrl(next.id, 'w', t), width: 40, height: 40, alt: '', style: { filter: 'grayscale(.6)' } }))),
      h('div', { style: { flex: 1 } }, h('div', null, 'Next skin: ', h('b', null, next.name), h('span', { class: 'muted small' }, ` — reach ${next.unlock}`)),
        h('div', { class: 'progress gold', style: { marginTop: '6px' } }, h('i', { style: { width: pct + '%' } })),
        h('div', { class: 'muted small', style: { marginTop: '4px' } }, `Peak rating ${peak} · ${next.unlock - peak} to go`)),
      h('a', { class: 'btn btn-sm', href: '#/skins' }, 'Skins')));
    }
    const np = CW.skins.nextPuzzle();
    if (np) {
      const solved = CW.skins.solved();
      card.appendChild(h('div', { class: 'row', style: { marginTop: '12px' } },
        h('div', { class: 'row', style: { gap: '0' } }, ['k', 'q'].map(t => h('img', { src: Pieces.pieceUrl(np.id, 'w', t), width: 40, height: 40, alt: '', style: { filter: 'grayscale(.6)' } }))),
        h('div', { style: { flex: 1 } }, h('div', null, 'Next puzzle skin: ', h('b', null, np.name), h('span', { class: 'muted small' }, ` — solve ${np.puzzles}`)),
          h('div', { class: 'progress', style: { marginTop: '6px' } }, h('i', { style: { width: Math.max(2, solved / np.puzzles * 100) + '%' } })),
          h('div', { class: 'muted small', style: { marginTop: '4px' } }, `${solved} solved · ${np.puzzles - solved} to go`)),
        h('a', { class: 'btn btn-sm', href: '#/puzzles' }, 'Puzzles')));
    }
    return card;
  }

  // ------------------------------------------------------------ HOME
  CW.route('home', view => {
    const p = store.profile;
    const name = store.displayName();
    const saved = CW.savedBotGame();
    const hero = h('div', { class: 'hero', html: knightSvg() },
      h('h1', null, store.isGuest() ? 'Welcome to Chess World' : `Welcome back, ${name}!`),
      h('p', { class: 'muted' }, store.isGuest() ? 'Play friends online or offline, battle bots, solve puzzles and climb the ranks to unlock new piece skins.' : 'Ready for your next game?'),
      h('div', { class: 'rating-chips' },
        [['Online', p.ratings.online, '🌐'], ['Vs Bots', p.ratings.bots, '🤖'], ['Puzzles', p.ratings.puzzles, '🧩']].map(([l, v, i]) =>
          h('div', { class: 'rchip' }, h('div', { class: 'rl' }, i + ' ' + l), h('div', { class: 'rv' }, String(v))))),
      store.isGuest() ? h('div', { class: 'row wrap', style: { marginTop: '14px' } }, btn('Create free account', 'btn-primary', () => CW.authModal('register')), btn('Sign in', 'btn-ghost', () => CW.authModal('login'))) : null);
    view.appendChild(hero);
    if (saved) {
      const bot = ChessAI.BOTS.find(b => b.id === saved.botId);
      if (bot) view.appendChild(h('div', { class: 'banner green', style: { marginBottom: '14px' } }, h('div', { class: 'row wrap' }, h('span', null, `${bot.avatar} You have an unfinished game against `, h('b', null, bot.name), '.'), h('span', { class: 'spacer' }), btn('Continue', 'btn-primary btn-sm', () => CW.go('#/bot/' + bot.id + '?resume=1')))));
    }
    const grid = h('div', { class: 'grid grid-3' },
      tile('🌐', 'Play Online', 'Match with players around the world', '#/play', CW.api.online === false ? { disabled: true, badge: 'Server offline', badgeCls: 'red' } : { badge: CW.api.stats ? `${CW.api.stats.online} online` : null }),
      tile('🤖', 'Play vs Bots', '8 bots from 250 to 2300', '#/bots'),
      tile('👥', 'Pass & Play', 'Offline, two players on one device', '#/local'),
      tile('🧩', 'Puzzles', `Rating ${p.ratings.puzzles} · ${p.puzzlesSolved} solved`, '#/puzzles'),
      tile('🎓', 'Classes', 'Learn chess step by step', '#/learn'),
      tile('🏆', 'Leaderboard', 'See the top players', '#/leaderboard'));
    view.appendChild(grid);
    view.appendChild(h('h2', { class: 'section-title' }, 'Your progress'));
    view.appendChild(nextSkinCard());
    // daily puzzle
    const day = Math.floor(Date.now() / 864e5);
    const pz = PUZZLES[day % PUZZLES.length];
    if (pz) {
      const mini = h('div', { class: 'mini-board' });
      const card = h('div', { class: 'card' }, h('div', { class: 'row wrap', style: { alignItems: 'flex-start', gap: '16px' } }, mini,
        h('div', { style: { flex: 1, minWidth: '200px' } }, h('h3', null, '🗓️ Daily Puzzle'), h('p', { class: 'muted' }, `Rating ${pz.rating} · ${pz.themes.map(t => CW.themeName(t)).join(', ')}`),
          btn('Solve it', 'btn-primary', () => CW.go('#/puzzles/' + pz.id)))));
      view.appendChild(card);
      const c = new ChessCore.Chess(pz.fen); c.move(pz.moves[0]);
      const b = new ChessBoard(mini, { orientation: c.turnColor(), skin: CW.look.skin(), theme: CW.look.board(), coords: false });
      b.setPosition(c.fen(), { animate: false, lastMove: [pz.moves[0].slice(0, 2), pz.moves[0].slice(2, 4)] });
    }
    const onStats = () => CW.render();
    document.addEventListener('cw:stats', onStats, { once: true });
    return () => document.removeEventListener('cw:stats', onStats);
  });

  // ------------------------------------------------------------ PLAY HUB
  CW.route('play', (view, parts, q) => {
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Play'), h('p', { class: 'muted' }, 'Online against people, offline on one device, or against the computer.'))));
    if (CW.p2p && CW.p2p.active()) {
      const S = CW.p2p.current;
      view.appendChild(h('div', { class: 'banner', style: { marginBottom: '14px' } }, h('b', null, S.role === 'host' ? 'You are hosting a match. ' : 'You are in a direct match. '),
        btn('Return to match', 'btn-sm btn-primary', () => CW.go('#/match'))));
    }
    const grid = h('div', { class: 'grid grid-2' });
    view.appendChild(grid);

    // ONLINE card
    let tc = q.seek || CW.LS.get('cw_tc') || '5+0';
    if (!isStdTc(tc)) tc = '5+0';
    let rated = q.rated != null ? q.rated === '1' : !store.isGuest();
    const onlineCard = h('div', { class: 'card' });
    grid.appendChild(onlineCard);
    let searching = false;
    function renderOnline() {
      onlineCard.innerHTML = '';
      onlineCard.appendChild(h('h2', null, '🌐 Online'));
      if (CW.api.online === false) {
        onlineCard.appendChild(h('div', { class: 'banner gold' }, h('b', null, 'Offline mode. '), 'The Chess World server can\'t be reached, so matchmaking and rated games are unavailable. You can still host a match for a friend yourself: you swap two codes and play directly.'));
        onlineCard.appendChild(h('div', { style: { height: '10px' } }));
        onlineCard.appendChild(btn('🏠 Host a match', 'btn-primary btn-lg btn-block', () => CW.go('#/host')));
        onlineCard.appendChild(h('div', { style: { height: '10px' } }));
        onlineCard.appendChild(btn('Retry connection', '', async () => { await CW.api.check(); renderOnline(); }));
        return;
      }
      if (searching) {
        onlineCard.appendChild(h('div', { class: 'searching' }, h('div', { class: 'spinner' }), h('b', null, `Looking for a ${tc} ${rated ? 'rated' : 'casual'} opponent…`),
          h('div', { class: 'muted small' }, 'Tip: send a challenge link to a friend to play right away.'),
          btn('Cancel', '', async () => { searching = false; try { await CW.online.req('/api/seek/cancel', {}); } catch (e) { /* ignore */ } renderOnline(); })));
        return;
      }
      const grid = h('div', { class: 'tc-grid' });
      const qs = (CW.api.stats && CW.api.stats.queues) || {};
      TCS.forEach(([t, kind]) => {
        const qn = qs[t] || {};
        const live = qn.seeking ? h('i', { class: 'tc-live seek', title: `${qn.seeking} waiting for an opponent` }, qn.seeking) : qn.playing ? h('i', { class: 'tc-live', title: `${qn.playing} playing` }, qn.playing) : null;
        grid.appendChild(h('button', { class: 'tc-btn' + (t === tc ? ' on' : ''), onclick: () => { tc = t; CW.LS.set('cw_tc', t); renderOnline(); } }, t, h('small', null, kind), live));
      });
      grid.appendChild(CW.customTcBtn(tc, t => { tc = t; renderOnline(); }));
      onlineCard.appendChild(grid);
      const ratedSw = h('input', { type: 'checkbox' });
      ratedSw.checked = rated && !store.isGuest();
      ratedSw.disabled = store.isGuest();
      ratedSw.addEventListener('change', () => { rated = ratedSw.checked; });
      onlineCard.appendChild(h('label', { class: 'switch' }, h('span', null, 'Rated game', store.isGuest() ? h('span', { class: 'muted small' }, ' — sign in to play rated') : null), ratedSw));
      if (isStdTc(tc)) onlineCard.appendChild(btn('Play ' + tc, 'btn-primary btn-lg btn-block', seek));
      else onlineCard.appendChild(h('div', { class: 'banner', style: { margin: '0' } }, `⏱ ${tc} is a custom round: challenge a friend or host a match to play it. Matchmaking uses the standard clocks.`));
      onlineCard.appendChild(h('div', { style: { height: '10px' } }));
      onlineCard.appendChild(btn('🔗 Challenge a friend', 'btn-block', () => challengeModal(tc, rated && !store.isGuest())));
      onlineCard.appendChild(h('div', { style: { height: '10px' } }));
      onlineCard.appendChild(btn('🏠 Host a match yourself', 'btn-block', () => CW.go('#/host?tc=' + encodeURIComponent(tc)), 'Your browser runs the game and your friend connects straight to you'));
      const join = h('input', { type: 'text', placeholder: 'Have a code? e.g. K7Q2XM', maxlength: 8, style: { textTransform: 'uppercase' } });
      onlineCard.appendChild(h('div', { class: 'copy-row', style: { marginTop: '10px' } }, join, btn('Join', '', () => { const c = join.value.trim().toUpperCase(); if (c) CW.go('#/join/' + c); })));
      if (CW.api.stats) onlineCard.appendChild(h('p', { class: 'muted small', style: { marginTop: '10px', marginBottom: 0 } }, `● ${CW.api.stats.online} online · ${CW.api.stats.playing} playing · ${CW.api.stats.seeking} looking for a game`));
    }

    // LIVE activity: who is queuing for what, which games are on right now
    const liveCard = h('div', { class: 'card live-card' });
    function renderLive() {
      liveCard.innerHTML = '';
      const st = CW.api.stats;
      liveCard.appendChild(h('div', { class: 'row wrap' }, h('h2', { style: { margin: 0 } }, h('span', { class: 'live-dot' }), 'Live now'), h('span', { class: 'spacer' }),
        st && st.at ? h('span', { class: 'muted small' }, 'updated ' + new Date(st.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })) : null));
      if (CW.api.online === false || !st) { liveCard.appendChild(h('p', { class: 'muted' }, CW.api.online === false ? 'Live activity shows up when the server is reachable.' : 'Loading…')); return; }
      const q = st.queues || {}, hosted = st.hosted || {}, cq = st.conquest || {};
      const chip = (icon, n, label, cls) => h('div', { class: 'live-chip ' + (cls || '') + (n ? ' hot' : '') }, h('span', { class: 'lc-i' }, icon), h('b', null, String(n || 0)), h('span', null, label));
      liveCard.appendChild(h('div', { class: 'live-chips' },
        chip('🟢', st.online, 'online'),
        chip('⏳', st.seeking, 'in queue', 'seek'),
        chip('♟', st.playing, 'playing'),
        chip('🏠', (hosted.waiting || 0) + (hosted.playing || 0), 'hosted matches'),
        chip('🌍', cq.players, 'in World Conquest')));
      // queue heat per time control
      const rows = Object.entries(q).filter(([, v]) => v.seeking || v.playing);
      const max = Math.max(1, ...rows.map(([, v]) => v.seeking + v.playing));
      const qbox = h('div', { class: 'live-queues' }, h('div', { class: 'muted small live-sub' }, 'Queues & games by time control'));
      if (!rows.length) qbox.appendChild(h('div', { class: 'muted small' }, 'Nobody is queuing right now — start a seek and you\'ll be first in line.'));
      for (const [t, v] of rows) {
        qbox.appendChild(h('button', { class: 'live-q', title: `Play ${t}`, onclick: () => { tc = t; CW.LS.set('cw_tc', t); renderOnline(); seek(); } },
          h('b', null, t),
          h('span', { class: 'live-bar' }, h('i', { class: 'seek', style: { width: (v.seeking / max * 100) + '%' } }), h('i', { style: { width: (v.playing / max * 100) + '%' } })),
          h('span', { class: 'small' }, v.seeking ? h('span', { class: 'gold' }, `${v.seeking} waiting`) : null, v.seeking && v.playing ? ' · ' : null, v.playing ? `${v.playing} playing` : null)));
      }
      const gbox = h('div', { class: 'live-games' }, h('div', { class: 'muted small live-sub' }, 'Games in progress'));
      if (!(st.live || []).length) gbox.appendChild(h('div', { class: 'muted small' }, 'No games on the server right now.'));
      for (const g of st.live || []) {
        const nm = p => h('span', null, p.name, CW.nameTags(p.tags), p.rating ? h('span', { class: 'muted small' }, ` ${p.rating}`) : null);
        gbox.appendChild(h('a', { class: 'live-game', href: '#/online/' + g.id, title: 'Watch this game' },
          h('span', { class: 'lg-p' }, h('i', { class: 'pc w' }), nm(g.white)), h('span', { class: 'muted small' }, 'vs'), h('span', { class: 'lg-p' }, h('i', { class: 'pc b' }), nm(g.black)),
          h('span', { class: 'spacer' }), h('span', { class: 'badge' }, g.tc), g.rated ? h('span', { class: 'badge gold' }, 'Rated') : null, h('span', { class: 'lg-watch' }, '👁 Watch')));
      }
      const cbox = h('div', { class: 'live-cq' }, h('div', { class: 'muted small live-sub' }, 'World Conquest'),
        h('div', { class: 'row wrap small' }, h('span', null, h('b', null, String(cq.waiting || 0)), ' table' + (cq.waiting === 1 ? '' : 's') + ' waiting for players'), h('span', { class: 'muted' }, '·'),
          h('span', null, h('b', null, String(cq.playing || 0)), ' game' + (cq.playing === 1 ? '' : 's') + ' underway'), h('span', { class: 'spacer' }), btn(cq.waiting ? 'Join a table' : 'Open lobby', 'btn-sm', () => CW.go('#/conquest'))),
        hosted.waiting || hosted.playing ? h('div', { class: 'muted small', style: { marginTop: '6px' } }, `🏠 ${hosted.playing || 0} player-hosted match${hosted.playing === 1 ? '' : 'es'} in progress · ${hosted.waiting || 0} host${hosted.waiting === 1 ? '' : 's'} waiting for a friend`) : null);
      liveCard.appendChild(h('div', { class: 'live-grid' }, qbox, gbox));
      liveCard.appendChild(cbox);
    }
    async function seek() {
      try {
        await CW.online.ensure();
        searching = true; renderOnline();
        const d = await CW.online.req('/api/seek', { tc, rated: rated && !store.isGuest() });
        if (d.status === 'matched') CW.go('#/online/' + d.game.id);
      } catch (e) {
        searching = false; renderOnline();
        if (e.data && e.data.gameId) CW.go('#/online/' + e.data.gameId); else CW.toast(e.message, 'bad');
      }
    }
    renderOnline();
    if (q.seek) setTimeout(seek, 100);
    view.appendChild(liveCard);
    renderLive();
    if (CW.api.online) CW.api.refreshStats();
    const liveTimer = setInterval(() => { if (document.visibilityState === 'visible' && CW.api.online) CW.api.refreshStats(); }, 10000);

    // OFFLINE card
    let ltc = 'none', lfen = null;
    const local = h('div', { class: 'card' });
    function renderLocal() {
      local.innerHTML = '';
      local.appendChild(h('h2', null, '👥 Offline — Pass & Play'));
      local.appendChild(h('p', { class: 'muted' }, 'Two players, one device. Works without an internet connection.'));
      const g = h('div', { class: 'tc-grid' });
      [['none', 'No clock'], ['3+2', 'Blitz'], ['5+0', 'Blitz'], ['10+0', 'Rapid'], ['15+10', 'Rapid'], ['30+0', 'Classical']].forEach(([t, k]) =>
        g.appendChild(h('button', { class: 'tc-btn' + (t === ltc ? ' on' : ''), onclick: () => { ltc = t; renderLocal(); } }, t === 'none' ? '∞' : t, h('small', null, k))));
      g.appendChild(CW.customTcBtn(ltc, t => { ltc = t; renderLocal(); }));
      local.appendChild(g);
      local.appendChild(h('div', { style: { marginTop: '10px' } }, CW.customFenBtn(lfen, f => { lfen = f; renderLocal(); })));
      local.appendChild(h('div', { style: { height: '12px' } }));
      local.appendChild(btn('Start game', 'btn-primary btn-lg btn-block', () => CW.go('#/local?tc=' + ltc + (lfen ? '&fen=' + encodeURIComponent(lfen) : '') + '&t=' + Date.now())));
    }
    renderLocal();
    grid.appendChild(local);

    // BOTS card
    grid.appendChild(h('div', { class: 'card' }, h('h2', null, '🤖 Computer'), h('p', { class: 'muted' }, 'Eight bots from total beginner to master strength. Works offline.'),
      h('div', { class: 'row', style: { fontSize: '1.8rem', gap: '6px', marginBottom: '12px', flexWrap: 'wrap' } }, ChessAI.BOTS.map(b => h('span', { title: b.name }, b.avatar))),
      btn('Choose a bot', 'btn-primary btn-lg btn-block', () => CW.go('#/bots'))));
    grid.appendChild(h('div', { class: 'card' }, h('h2', null, '🌍 World Conquest'), h('p', { class: 'muted' }, 'A strategy game of armies and dice on a world map. Play bots, pass & play, or online with up to 6 players.'),
      btn('Play World Conquest', 'btn-lg btn-block', () => CW.go('#/conquest'))));

    // don't rebuild the online card while someone is typing a code in it
    const onOnline = () => { if (!onlineCard.contains(document.activeElement)) renderOnline(); renderLive(); };
    document.addEventListener('cw:online', onOnline);
    document.addEventListener('cw:stats', onOnline);
    return () => {
      document.removeEventListener('cw:online', onOnline);
      document.removeEventListener('cw:stats', onOnline);
      clearInterval(liveTimer);
      if (searching) CW.online.req('/api/seek/cancel', {}).catch(() => {});
    };
  });

  function challengeModal(tc0, rated0, friend) {
    let tc = tc0, color = 'random', rated = rated0, fen = null;
    const body = h('div');
    let m;
    function render() {
      body.innerHTML = '';
      body.appendChild(h('p', { class: 'muted' }, friend ? `${friend} gets your challenge on their Friends page.` : 'Create a private game and send the link to a friend.'));
      const g = h('div', { class: 'tc-grid' });
      TCS.forEach(([t, k]) => g.appendChild(h('button', { class: 'tc-btn' + (t === tc ? ' on' : ''), onclick: () => { tc = t; render(); } }, t, h('small', null, k))));
      g.appendChild(CW.customTcBtn(tc, t => { tc = t; render(); }));
      body.appendChild(g);
      body.appendChild(h('div', { style: { height: '10px' } }));
      const cp = h('div', { class: 'color-pick' });
      [['white', '♔', 'White'], ['random', '⚄', 'Random'], ['black', '♚', 'Black']].forEach(([c, icon, l]) => cp.appendChild(h('button', { class: c === color ? 'on' : '', onclick: () => { color = c; render(); } }, icon, h('small', null, l))));
      body.appendChild(cp);
      body.appendChild(h('div', { style: { marginTop: '10px' } }, CW.customFenBtn(fen, f => { fen = f; render(); })));
      if (!store.isGuest()) {
        const sw = h('input', { type: 'checkbox' }); sw.checked = rated && !fen; sw.disabled = !!fen; sw.addEventListener('change', () => { rated = sw.checked; });
        body.appendChild(h('label', { class: 'switch' }, h('span', null, 'Rated (your friend must be signed in)', fen ? h('div', { class: 'muted small' }, 'Custom armies are always casual') : null), sw));
      }
    }
    render();
    m = CW.modal({
      title: friend ? `Challenge ${friend}` : 'Challenge a friend', body,
      actions: [{ label: 'Cancel' }, {
        label: friend ? 'Send challenge' : 'Create link', cls: 'btn-primary', onClick: () => {
          CW.online.ensure().then(() => friend ? CW.api.req('/api/friends/invite', { body: { username: friend, tc, color, rated: rated && !fen, fen } }) : CW.online.req('/api/challenge', { tc, color, rated: rated && !fen, fen }))
            .then(d => { if (friend) CW.toast(`Challenge sent to ${friend}`, 'good'); CW.go('#/join/' + d.code); }).catch(e => CW.toast(e.message, 'bad'));
        },
      }],
    });
  }

  // ------------------------------------------------------------ JOIN / WAIT FOR CHALLENGE
  CW.route('join', (view, parts, q) => {
    const code = (parts[0] || '').toUpperCase();
    const card = h('div', { class: 'card', style: { maxWidth: '520px', margin: '0 auto' } }, h('div', { class: 'searching' }, h('div', { class: 'spinner' }), 'Loading challenge…'));
    view.appendChild(card);
    let alive = true;
    (async () => {
      try {
        await CW.online.ensure();
        const c = await CW.online.req('/api/challenge/' + code);
        if (!alive) return;
        card.innerHTML = '';
        if (c.mine) {
          const url = location.origin + location.pathname + '#/join/' + c.code;
          const input = h('input', { type: 'text', value: url, readonly: true, onclick: e => e.target.select() });
          card.appendChild(h('h2', null, 'Waiting for your friend…'));
          card.appendChild(h('p', { class: 'muted' }, `${c.tc} · ${c.rated ? 'Rated' : 'Casual'} · You play ${c.color}` + (c.fen ? ' · ♛ ' + CW.armyLabel(c.fen) : '')));
          card.appendChild(h('div', { class: 'copy-row' }, input, btn('Copy', '', () => CW.copy(url))));
          card.appendChild(h('div', { style: { height: '10px' } }));
          card.appendChild(h('div', { class: 'btn-row' }, btn('📤 Share link', 'btn-primary', () => CW.share(url, 'Play chess with me on Chess World!')), btn('Cancel', '', async () => { try { await CW.online.req('/api/challenge/' + c.code + '/cancel', {}); } catch (e) { /* ignore */ } CW.go('#/play'); })));
          card.appendChild(h('p', { class: 'muted small', style: { marginTop: '12px' } }, 'Or tell them the code: ', h('span', { class: 'kbd', style: { fontSize: '1.2rem' } }, c.code)));
          card.appendChild(h('div', { class: 'searching' }, h('div', { class: 'spinner' })));
        } else {
          card.appendChild(h('h2', null, '⚔️ You have been challenged!'));
          card.appendChild(h('p', null, h('b', null, c.creator), ` wants to play a ${c.rated ? 'rated' : 'casual'} ${c.tc} game` + (c.fen ? ` with a custom army: ${CW.armyLabel(c.fen)}.` : '.')));
          if (c.rated && store.isGuest()) card.appendChild(h('div', { class: 'banner gold' }, 'This is a rated challenge — sign in to accept it as rated, otherwise it will be played casual.'));
          card.appendChild(h('div', { style: { height: '10px' } }));
          const accept = async () => {
            try { const d = await CW.online.req('/api/challenge/' + c.code + '/accept', {}); CW.go('#/online/' + d.game.id); } catch (e) { CW.toast(e.message, 'bad'); }
          };
          card.appendChild(h('div', { class: 'btn-row' }, btn('Decline', '', () => CW.go('#/')), btn('Accept', 'btn-primary', accept)));
          if (q.accept === '1') accept(); // already accepted on the Friends page
        }
      } catch (e) {
        if (!alive) return;
        // the code may belong to a player-hosted match instead
        if (e.status === 404 && /^[A-Z0-9]{5,8}$/.test(code)) {
          try { await CW.online.req('/api/room/' + code); if (alive) CW.go('#/guest/' + code); return; } catch (err) { /* not a match either */ }
        }
        card.innerHTML = '';
        card.appendChild(h('h2', null, 'Challenge not found'));
        card.appendChild(h('p', { class: 'muted' }, e.message));
        card.appendChild(btn('Go to Play', 'btn-primary', () => CW.go('#/play')));
      }
    })();
    return () => { alive = false; };
  });

  CW.route('online', (view, parts) => CW.startOnlineGame(view, parts[0]));
  CW.route('local', (view, parts, q) => CW.startLocalGame(view, { tc: q.tc, fen: q.fen && CW.universe.has() ? q.fen : null }));

  // ------------------------------------------------------------ BOTS
  CW.route('bots', view => {
    const p = store.profile;
    let sel = CW.LS.get('cw_lastbot') || ChessAI.BOTS[2].id;
    let color = 'random', rated = true, tc = 'none', fen = null;
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Play vs Bots'), h('p', { class: 'muted' }, `Your bot rating: `, h('b', { class: 'gold' }, String(p.ratings.bots)), ' · Beat bots to raise it and unlock skins.'))));
    const layout = h('div', { class: 'game' });
    const list = h('div', { class: 'grid', style: { gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' } });
    const detail = h('div', { class: 'card bot-detail' });
    layout.appendChild(list); layout.appendChild(detail);
    view.appendChild(layout);
    function render() {
      list.innerHTML = '';
      ChessAI.BOTS.forEach(b => list.appendChild(h('div', { class: 'bot-card' + (b.id === sel ? ' sel' : ''), onclick: () => { sel = b.id; CW.LS.set('cw_lastbot', sel); render(); if (window.innerWidth < 900) detail.scrollIntoView({ behavior: 'smooth' }); } },
        h('div', { class: 'bot-avatar' }, b.avatar),
        h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { class: 'bn' }, b.name, p.progress.botWins[b.id] ? h('span', { title: 'Beaten!' }, ' ✅') : null), h('div', { class: 'br' }, String(b.rating))))));
      const b = ChessAI.BOTS.find(x => x.id === sel);
      detail.innerHTML = '';
      detail.appendChild(h('div', { class: 'row' }, h('div', { class: 'bot-avatar', style: { width: '70px', height: '70px', fontSize: '2.6rem' } }, b.avatar), h('div', null, h('h2', { style: { margin: 0 } }, b.name), h('div', { class: 'gold' }, 'Rating ' + b.rating))));
      detail.appendChild(h('p', { class: 'muted', style: { marginTop: '10px' } }, b.bio));
      const exp = CW.elo.expected(p.ratings.bots, b.rating);
      const g = p.games.bots, n = g.w + g.l + g.d;
      const win = CW.elo.next(p.ratings.bots, b.rating, 1, n) - p.ratings.bots, loss = CW.elo.next(p.ratings.bots, b.rating, 0, n) - p.ratings.bots;
      detail.appendChild(h('p', { class: 'small' }, 'Rated result: ', h('span', { style: { color: '#7fe0ad' } }, `win +${win}`), ' / ', h('span', { style: { color: '#ff9a9a' } }, `loss ${loss}`), h('span', { class: 'muted' }, ` · ${Math.round(exp * 100)}% expected`)));
      detail.appendChild(h('h3', null, 'Play as'));
      const cp = h('div', { class: 'color-pick' });
      [['w', '♔', 'White'], ['random', '⚄', 'Random'], ['b', '♚', 'Black']].forEach(([c, icon, l]) => cp.appendChild(h('button', { class: c === color ? 'on' : '', onclick: () => { color = c; render(); } }, icon, h('small', null, l))));
      detail.appendChild(cp);
      detail.appendChild(h('h3', { style: { marginTop: '14px' } }, 'Clock'));
      const seg = h('div', { class: 'seg' });
      [['none', 'None'], ['5+0', '5 min'], ['10+0', '10 min'], ['15+10', '15|10']].forEach(([t, l]) => seg.appendChild(h('button', { class: t === tc ? 'on' : '', onclick: () => { tc = t; render(); } }, l)));
      seg.appendChild(CW.customTcBtn(['none', '5+0', '10+0', '15+10'].includes(tc) ? null : tc, t => { tc = t; render(); }, true));
      detail.appendChild(seg);
      detail.appendChild(h('div', { style: { marginTop: '8px' } }, CW.customFenBtn(fen, f => { fen = f; render(); })));
      const sw = h('input', { type: 'checkbox' }); sw.checked = rated && !fen; sw.disabled = !!fen; sw.addEventListener('change', () => { rated = sw.checked; });
      detail.appendChild(h('label', { class: 'switch', style: { marginTop: '8px' } }, h('span', null, 'Rated', h('div', { class: 'muted small' }, fen ? 'Custom positions are always casual' : 'Hints & takebacks make a game casual')), sw));
      detail.appendChild(h('div', { style: { height: '8px' } }));
      detail.appendChild(btn('Play ' + b.name, 'btn-primary btn-lg btn-block', () => {
        if (CW.savedBotGame()) CW.LS.del('cw_botgame:' + store.key());
        CW.go(`#/bot/${b.id}?color=${color}&rated=${rated && !fen ? 1 : 0}&tc=${tc}${fen ? '&fen=' + encodeURIComponent(fen) : ''}&t=${Date.now()}`);
      }));
    }
    render();
  });
  CW.route('bot', (view, parts, q) => CW.startBotGame(view, { botId: parts[0], color: q.color, rated: q.rated !== '0' && !q.fen, tc: q.tc, resume: q.resume === '1', fen: q.fen && CW.universe.has() ? q.fen : null }));

  // ------------------------------------------------------------ CLASSES
  CW.route('learn', view => {
    const done = store.profile.progress.lessons;
    const total = Lessons.ALL.length, n = Lessons.ALL.filter(l => done[l.course + '/' + l.id]).length;
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🎓 Chess Classes'), h('p', { class: 'muted' }, 'Interactive lessons — read, then try it on the board.')),
      h('div', { style: { minWidth: '200px' } }, h('div', { class: 'small muted' }, `${n} / ${total} lessons complete`), h('div', { class: 'progress', style: { marginTop: '6px' } }, h('i', { style: { width: (n / total * 100) + '%' } })))));
    const grid = h('div', { class: 'grid grid-2' });
    Lessons.COURSES.forEach(c => {
      const cn = c.lessons.filter(l => done[c.id + '/' + l.id]).length;
      const list = h('div', { class: 'lesson-list' });
      c.lessons.forEach((l, i) => list.appendChild(h('a', { href: `#/lesson/${c.id}/${l.id}` }, h('span', { class: 'chk' + (done[c.id + '/' + l.id] ? ' done' : '') }, done[c.id + '/' + l.id] ? '✓' : String(i + 1)), h('span', { style: { flex: 1 } }, l.title), h('span', { class: 'muted small' }, l.steps.length + ' steps'))));
      grid.appendChild(h('div', { class: 'course-card' },
        h('div', { class: 'course-head' }, h('div', { class: 'course-icon', style: { background: c.color } }, c.icon),
          h('div', { style: { flex: 1 } }, h('div', { class: 'row', style: { gap: '8px' } }, h('h3', { style: { margin: 0 } }, c.title), h('span', { class: 'badge' }, c.level)), h('div', { class: 'muted small' }, c.desc),
            h('div', { class: 'progress', style: { marginTop: '8px' } }, h('i', { style: { width: (cn / c.lessons.length * 100) + '%' } })))),
        list));
    });
    view.appendChild(grid);
  });

  CW.route('lesson', (view, parts) => CW.startLesson(view, parts[0], parts[1]));

  // ------------------------------------------------------------ LEADERBOARD
  CW.route('leaderboard', (view, parts, q) => {
    let type = q.type || 'online';
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🏆 Leaderboard'), h('p', { class: 'muted' }, 'Top Chess World players. Sign in to appear here.'))));
    const tabs = h('div', { class: 'tabs' });
    const body = h('div', { class: 'card' });
    view.appendChild(tabs); view.appendChild(body);
    function renderTabs() {
      tabs.innerHTML = '';
      [['online', '🌐 Online'], ['bots', '🤖 Vs Bots'], ['puzzles', '🧩 Puzzles']].forEach(([t, l]) => tabs.appendChild(h('button', { class: t === type ? 'on' : '', onclick: () => { type = t; renderTabs(); load(); } }, l)));
    }
    async function load() {
      body.innerHTML = '';
      body.appendChild(h('div', { class: 'searching' }, h('div', { class: 'spinner' })));
      try {
        const d = await CW.api.req('/api/leaderboard?type=' + type);
        body.innerHTML = '';
        if (!d.entries.length) { body.appendChild(h('div', { class: 'empty' }, 'No ranked players yet — be the first!')); return; }
        const me = store.session ? store.session.username.toLowerCase() : null;
        const tbl = h('table', { class: 'lb' }, h('thead', null, h('tr', null, h('th', null, '#'), h('th', null, 'Player'), h('th', null, type === 'puzzles' ? 'Solved' : 'Games'), h('th', { style: { textAlign: 'right' } }, 'Rating'))));
        const tb = h('tbody');
        d.entries.forEach((e, i) => tb.appendChild(h('tr', { class: e.username.toLowerCase() === me ? 'me' : '' },
          h('td', { class: 'rank r' + (i + 1) }, i < 3 ? ['🥇', '🥈', '🥉'][i] : String(i + 1)),
          h('td', null, h('b', null, e.username), CW.nameTags(e.tags), h('div', { class: 'muted small' }, 'Peak ' + e.peak)),
          h('td', { class: 'muted' }, String(e.games)),
          h('td', { class: 'rt' }, String(e.rating)))));
        tbl.appendChild(tb);
        body.appendChild(tbl);
      } catch (e) {
        body.innerHTML = '';
        const p = store.profile;
        body.appendChild(h('div', { class: 'banner gold' }, h('b', null, 'Offline mode. '), 'The leaderboard needs the Chess World server. Your personal bests on this device:'));
        body.appendChild(h('div', { class: 'grid grid-4', style: { marginTop: '12px' } },
          [['Bots', p.peaks.bots], ['Puzzles', p.peaks.puzzles], ['Puzzle Rush', p.progress.rushBest], ['Coordinates', p.progress.coordsBest]].map(([l, v]) => h('div', { class: 'rchip', style: { background: 'var(--panel-2)' } }, h('div', { class: 'rl' }, l), h('div', { class: 'rv' }, String(v || 0))))));
      }
    }
    renderTabs(); load();
  });

  // ------------------------------------------------------------ FRIENDS
  CW.route('friends', view => {
    let data = null, err = null, timer = null, alive = true;
    const input = h('input', { type: 'text', inputmode: 'numeric', style: { flex: 1, minWidth: 0, letterSpacing: '.08em' }, maxlength: '11', placeholder: '123 456 789', 'aria-label': 'Friend code' });
    input.addEventListener('input', () => { const d = input.value.replace(/\D/g, '').slice(0, 9); input.value = d.replace(/(\d{3})(?=\d)/g, '$1 '); });
    const fmt = c => c.replace(/(\d{3})(?=\d)/g, '$1 ');
    async function add() {
      const code = input.value.replace(/\D/g, '');
      if (code.length !== 9) return CW.toast('Friend codes are 9 digits', 'bad');
      try { const d = await CW.api.req('/api/friends/add', { body: { code } }); CW.toast(`You and ${d.friend.username} are now friends!`, 'good'); CW.sound.play('good'); input.value = ''; load(); } catch (e) { CW.toast(e.message, 'bad'); }
    }
    input.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
    async function load() {
      try { data = await CW.api.req('/api/friends'); err = null; } catch (e) { err = e.message; }
      if (alive) render();
    }
    function render() {
      view.innerHTML = '';
      view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, '👥 Friends'), h('p', { class: 'muted' }, 'Share your 9-digit code. When someone adds it, you both become friends.'))));
      if (store.isGuest()) {
        view.appendChild(h('div', { class: 'card empty-state' }, h('div', { class: 'big-emoji' }, '👥'), h('h3', null, 'Friends need an account'), h('p', { class: 'muted' }, 'Create a free account to get your friend code and challenge friends directly.'),
          h('div', { class: 'btn-row', style: { justifyContent: 'center' } }, btn('Create account', 'btn-primary', () => CW.authModal('register')), btn('Sign in', '', () => CW.authModal('login')))));
        return;
      }
      if (err && !data) { view.appendChild(h('div', { class: 'banner gold' }, err)); return; }
      if (!data) { view.appendChild(h('div', { class: 'card' }, h('div', { class: 'searching' }, h('div', { class: 'spinner' }), 'Loading friends…'))); return; }
      view.appendChild(h('div', { class: 'grid grid-2' },
        h('div', { class: 'card friend-code-card' }, h('div', { class: 'muted small' }, 'Your friend code'), h('div', { class: 'friend-code' }, fmt(data.code)),
          h('div', { class: 'btn-row' }, btn('📋 Copy', 'btn-sm', () => { navigator.clipboard && navigator.clipboard.writeText(data.code).then(() => CW.toast('Code copied', 'good'), () => CW.toast(data.code)); }),
            btn('📤 Share', 'btn-sm', () => CW.share(location.origin + location.pathname + '#/friends', `Add me on Chess World! My friend code is ${fmt(data.code)}`)))),
        h('div', { class: 'card' }, h('div', { class: 'muted small' }, 'Add a friend'), h('div', { class: 'row', style: { marginTop: '8px' } }, input, btn('Add', 'btn-primary', add)))));
      if (data.invites.length) {
        view.appendChild(h('h2', { class: 'section-title' }, '⚔️ Challenges for you'));
        data.invites.slice().reverse().forEach(i => view.appendChild(h('div', { class: 'card invite-card row' },
          h('div', { style: { flex: 1 } }, h('b', null, i.from), ' challenged you', h('div', { class: 'muted small' }, `${i.tc} · ${i.rated ? 'Rated' : 'Casual'}`)),
          btn('Decline', 'btn-sm', async () => { try { await CW.api.req('/api/friends/dismiss', { body: { code: i.code } }); } catch (e) { /* ignore */ } load(); }),
          btn('Accept', 'btn-sm btn-primary', () => { CW.api.req('/api/friends/dismiss', { body: { code: i.code } }).catch(() => {}); CW.go('#/join/' + i.code + '?accept=1'); }))));
      }
      view.appendChild(h('h2', { class: 'section-title' }, `Your friends (${data.friends.length})`));
      if (!data.friends.length) { view.appendChild(h('div', { class: 'card empty-state' }, h('div', { class: 'big-emoji' }, '🤝'), h('p', { class: 'muted' }, 'No friends yet. Share your code or type a friend\'s code above.'))); return; }
      const list = h('div', { class: 'friend-list' });
      data.friends.slice().sort((a, b) => (b.online - a.online) || a.username.localeCompare(b.username)).forEach(f => list.appendChild(h('div', { class: 'card friend-row' },
        h('div', { class: 'friend-avatar' + (f.online ? ' on' : '') }, f.username[0].toUpperCase()),
        h('div', { style: { flex: 1, minWidth: 0 } }, h('div', { class: 'friend-name' }, f.username, CW.nameTags(f.tags)),
          h('div', { class: 'muted small' }, (f.online ? '🟢 Online · ' : '') + `🌐 ${f.ratings.online} · 🤖 ${f.ratings.bots} · 🧩 ${f.ratings.puzzles}`)),
        btn('⚔️ Challenge', 'btn-sm btn-primary', () => challengeModal('10+0', true, f.username)),
        h('button', { class: 'x-btn', title: 'Remove friend', 'aria-label': 'Remove ' + f.username, onclick: async () => {
          if (!(await CW.confirm('Remove friend?', `Remove ${f.username} from your friends? You can add them again with their code.`, 'Remove', 'btn-danger'))) return;
          try { await CW.api.req('/api/friends/remove', { body: { username: f.username } }); load(); } catch (e) { CW.toast(e.message, 'bad'); }
        } }, '×'))));
      view.appendChild(list);
    }
    render();
    if (!store.isGuest()) { load(); timer = setInterval(() => { if (document.visibilityState === 'visible') load(); }, 8000); }
    const re = () => { if (!store.isGuest()) load(); else render(); };
    document.addEventListener('cw:auth', re);
    return () => { alive = false; clearInterval(timer); document.removeEventListener('cw:auth', re); };
  });

  // ------------------------------------------------------------ SKINS
  CW.route('skins', view => {
    function render() {
      view.innerHTML = '';
      const s = store.settings();
      const peak = CW.skins.peak();
      view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🎨 Piece Skins'), h('p', { class: 'muted' }, 'Unlock skins by reaching rating milestones (your peak online or vs bots), by solving puzzles and by earning achievements.')),
        h('div', { class: 'rchip', style: { background: 'var(--panel)' } }, h('div', { class: 'rl' }, 'Peak rating'), h('div', { class: 'rv gold' }, String(peak)))));
      view.appendChild(nextSkinCard());
      const card = sk => {
        const un = CW.skins.unlocked(sk);
        const prev = h('div', { class: 'skin-prev' });
        const th = Pieces.BOARDS.find(b => b.id === s.board) || Pieces.BOARDS[0];
        [['w', 'k'], ['b', 'q'], ['w', 'n'], ['b', 'n'], ['w', 'q'], ['b', 'k']].forEach(([c, t], i) => prev.appendChild(h('div', { style: { backgroundImage: `url("${Pieces.pieceUrl(sk.id, c, t)}")`, backgroundColor: ((i + Math.floor(i / 3)) % 2) ? th.dark : th.light } })));
        const ach = sk.achievement && CW.achievements.byId[sk.achievement];
        const badge = sk.universe ? h('span', { class: 'badge ' + (un ? 'green' : 'blue') }, (un ? '✓ ' : '') + '🌌 Universe') : ach ? h('span', { class: 'badge ' + (un ? 'green' : 'blue') }, (un ? '✓ ' : '') + ach.icon + ' ' + ach.name)
          : sk.puzzles ? h('span', { class: 'badge ' + (un ? 'green' : 'gold') }, (un ? '✓ ' : '') + '🧩 ' + sk.puzzles)
          : sk.unlock ? h('span', { class: 'badge ' + (un ? 'green' : 'gold') }, (un ? '✓ ' : '') + sk.unlock) : h('span', { class: 'badge green' }, 'Free');
        return h('div', { class: 'skin-card' + (s.skin === sk.id ? ' on' : '') + (un ? '' : ' locked') }, prev, un ? null : h('div', { class: 'lock' }, '🔒'),
          h('div', { class: 'row wrap' }, h('b', null, sk.name), h('span', { class: 'spacer' }), badge),
          h('div', { class: 'muted small' }, ach ? (un ? sk.desc : 'Unlock: ' + ach.desc) : sk.desc),
          un ? btn(s.skin === sk.id ? 'Equipped' : 'Equip', 'btn-sm ' + (s.skin === sk.id ? '' : 'btn-primary'), () => { store.setSetting('skin', sk.id); CW.sound.play('good'); render(); })
            : sk.universe ? h('div', { class: 'row', style: { gap: '6px' } }, btn('▶ Try it', 'btn-sm btn-primary', () => CW.uniPreview('skin', sk.id)), btn('🌌 Universe', 'btn-sm', () => CW.universe.upsell('This animated skin', () => CW.uniPreview('skin', sk.id))))
            : ach ? h('div', { class: 'muted small' }, 'Earn it in any game vs a bot or online.')
            : h('div', { class: 'progress gold' }, h('i', { style: { width: Math.min(100, sk.puzzles ? CW.skins.solved() / sk.puzzles * 100 : peak / sk.unlock * 100) + '%' } })));
      };
      view.appendChild(h('h2', { class: 'section-title' }, '🌌 Universe skins ', h('span', { class: 'muted small' }, 'animated · your opponents see them')));
      view.appendChild(h('p', { class: 'muted' }, CW.universe.has() ? 'Your Universe membership unlocks every animated skin.' : 'Animated piece sets for Universe members. ', CW.universe.has() ? null : h('a', { href: '#/universe' }, 'What is Universe?')));
      const ug = h('div', { class: 'grid grid-4' });
      Pieces.SKINS.filter(sk => sk.universe).forEach(sk => ug.appendChild(card(sk)));
      view.appendChild(ug);
      view.appendChild(h('h2', { class: 'section-title' }, '🏆 Rating & puzzle skins'));
      const grid = h('div', { class: 'grid grid-4' });
      Pieces.SKINS.filter(sk => !sk.achievement && !sk.universe).forEach(sk => grid.appendChild(card(sk)));
      view.appendChild(grid);
      const achSkins = Pieces.SKINS.filter(sk => sk.achievement);
      const earned = achSkins.filter(sk => CW.skins.unlocked(sk)).length;
      view.appendChild(h('h2', { class: 'section-title' }, `🏅 Achievement skins `, h('span', { class: 'muted small' }, `${earned} / ${achSkins.length} earned`)));
      view.appendChild(h('p', { class: 'muted' }, 'Pull off something special in a real game — a lone-kings finish, a stalemate, a knight checkmate — and its skin is yours.'));
      const ag = h('div', { class: 'grid grid-4' });
      achSkins.forEach(sk => ag.appendChild(card(sk)));
      view.appendChild(ag);
      view.appendChild(h('h2', { class: 'section-title' }, 'Board themes'));
      const bg = h('div', { class: 'grid grid-4' });
      Pieces.BOARDS.forEach(b => {
        const sw = h('div', { class: 'board-swatch' });
        for (let i = 0; i < 8; i++) sw.appendChild(h('div', { style: { background: (i + Math.floor(i / 4)) % 2 ? b.dark : b.light } }));
        const locked = b.universe && !CW.universe.has();
        bg.appendChild(h('div', { class: 'skin-card' + (s.board === b.id ? ' on' : '') + (locked ? ' locked' : '') }, sw, h('div', null, h('b', null, b.name), b.universe ? h('span', { class: 'uni-lock' }, '🌌 Universe') : null),
          locked ? btn('🔒 Universe', 'btn-sm', () => CW.universe.upsell('This board'))
            : btn(s.board === b.id ? 'Selected' : 'Use', 'btn-sm ' + (s.board === b.id ? '' : 'btn-primary'), () => { store.setSetting('board', b.id); render(); })));
      });
      view.appendChild(bg);
    }
    render();
    const re = () => render();
    document.addEventListener('cw:profile', re);
    return () => document.removeEventListener('cw:profile', re);
  });

  // ------------------------------------------------------------ PROFILE & SETTINGS
  CW.route('profile', view => {
    function render() {
      view.innerHTML = '';
      const p = store.profile;
      const guest = store.isGuest();
      view.appendChild(h('div', { class: 'page-head' }, h('div', { class: 'row' }, h('div', { class: 'bot-avatar' }, guest ? '👤' : '😎'), h('div', null, h('h1', { style: { margin: 0 } }, store.displayName(), ' ', guest ? null : CW.nameTags(store.profile.tags)), h('div', { class: 'muted small' }, guest ? 'Playing as a guest — progress is saved on this device' : 'Signed in · progress saved to your account'))),
        guest ? h('div', { class: 'btn-row' }, btn('Create account', 'btn-primary', () => CW.authModal('register')), btn('Sign in', '', () => CW.authModal('login')))
          : btn('Sign out', '', async () => { await CW.auth.logout(); CW.toast('Signed out'); render(); })));
      if (guest && CW.api.online === false) view.appendChild(h('div', { class: 'banner gold', style: { marginBottom: '14px' } }, 'Accounts need the Chess World server, which is not reachable right now (offline mode).'));
      const stats = h('div', { class: 'grid grid-3' });
      [['🌐 Online', 'online', p.games.online], ['🤖 Vs Bots', 'bots', p.games.bots], ['🧩 Puzzles', 'puzzles', null]].forEach(([l, k, g]) => {
        const hist = p.history[k] && p.history[k].length ? p.history[k] : [p.ratings[k]];
        stats.appendChild(h('div', { class: 'card' }, h('div', { class: 'row' }, h('div', { style: { flex: 1 } }, h('div', { class: 'muted small' }, l), h('div', { class: 'big-stat' }, String(p.ratings[k]))), h('div', { class: 'muted small', style: { textAlign: 'right' } }, 'Peak ', h('b', { class: 'gold' }, String(p.peaks[k])))),
          sparkline(hist),
          h('div', { class: 'muted small' }, g ? `${g.w} W · ${g.l} L · ${g.d} D` : `${p.puzzlesSolved} solved · Rush best ${p.progress.rushBest || 0}`)));
      });
      view.appendChild(stats);
      const lessonsDone = Object.keys(p.progress.lessons).length;
      const skinsUn = Pieces.SKINS.filter(s => CW.skins.unlocked(s)).length;
      view.appendChild(h('div', { class: 'grid grid-4', style: { marginTop: '14px' } },
        [['🎓 Lessons', `${lessonsDone}/${Lessons.ALL.length}`], ['🎨 Skins', `${skinsUn}/${Pieces.SKINS.length}`], ['🤖 Bots beaten', `${Object.keys(p.progress.botWins).length}/${ChessAI.BOTS.length}`], ['♟ Drills', `${Object.keys(p.progress.drills).length}/${CW.DRILLS.length}`]].map(([l, v]) =>
          h('div', { class: 'card' }, h('div', { class: 'muted small' }, l), h('div', { style: { fontSize: '1.4rem', fontWeight: 800 } }, v)))));

      // recent games
      view.appendChild(h('h2', { class: 'section-title' }, 'Recent games'));
      const rc = h('div', { class: 'card' });
      if (!p.recent.length) rc.appendChild(h('div', { class: 'empty' }, 'No games yet. ', h('a', { href: '#/play' }, 'Play one now!')));
      p.recent.slice(0, 15).forEach(g => rc.appendChild(h('div', { class: 'list-item' },
        h('span', { class: 'badge ' + (g.result === 'win' ? 'green' : g.result === 'loss' ? 'red' : '') }, g.result.toUpperCase()),
        h('div', { style: { flex: 1, minWidth: 0 } }, h('div', null, (g.kind === 'online' ? '🌐 ' : '🤖 ') + 'vs ', h('b', null, g.opp), g.oppRating ? h('span', { class: 'muted' }, ` (${g.oppRating})`) : null), h('div', { class: 'muted small' }, `${g.reason} · ${Math.ceil((g.moves || 0) / 2)} moves · ${g.rated ? 'rated' : 'casual'} · ${CW.timeAgo(g.at)}`)),
        g.pgn ? btn('Review', 'btn-sm', () => {
          const c = new ChessCore.Chess(); const ucis = [];
          for (const san of CW.parsePgnMoves(g.pgn)) { const mv = c.move(san); if (!mv) break; ucis.push(mv.uci); }
          CW.openAnalysis(ChessCore.START_FEN, ucis, 'w');
        }) : null)));
      view.appendChild(rc);

      // settings
      view.appendChild(h('h2', { class: 'section-title' }, 'Settings'));
      const s = store.settings();
      const set = h('div', { class: 'card' });
      [['sound', '🔊 Sound effects'], ['showDests', '• Show legal moves'], ['coords', '🔤 Board coordinates'], ['autoQueen', '♕ Always promote to queen'], ['animation', '✨ Piece animations'], ['coach', '💡 Move feedback (brilliant, blunder…)']].forEach(([k, l]) => {
        const i = h('input', { type: 'checkbox' }); i.checked = !!s[k];
        i.addEventListener('change', () => { store.setSetting(k, i.checked); if (k === 'sound' && i.checked) CW.sound.play('good'); });
        set.appendChild(h('label', { class: 'switch' }, h('span', null, l), i));
      });
      const os = h('input', { type: 'checkbox' }); os.checked = s.othersSkins !== false;
      os.addEventListener('change', () => store.setSetting('othersSkins', os.checked));
      set.appendChild(h('label', { class: 'switch' }, h('span', null, '🌌 Show opponents\' Universe skins', h('div', { class: 'muted small' }, 'Universe members\' pieces appear in their animated skin')), os));
      const boardSel = h('select', { onchange: e => store.setSetting('board', e.target.value) }, Pieces.BOARDS.filter(b => !b.universe || CW.universe.has()).map(b => h('option', { value: b.id, selected: s.board === b.id }, b.name + (b.universe ? ' 🌌' : ''))));
      set.appendChild(h('label', { class: 'switch' }, h('span', null, '🟩 Board theme'), h('div', { style: { width: '160px' } }, boardSel)));
      view.appendChild(set);
      // Universe perks
      const uni = CW.universe.has();
      const uset = h('div', { class: 'card' }, h('h3', null, '🌌 Universe ', uni ? null : h('span', { class: 'uni-lock' }, 'members only')));
      const bgSel = h('select', { disabled: !uni, onchange: e => { store.setSetting('bg', e.target.value); CW.applyBackground(); } }, CW.BACKGROUNDS.map(([id, l]) => h('option', { value: id, selected: (s.bg || 'none') === id }, l)));
      uset.appendChild(h('label', { class: 'switch' }, h('span', null, '🌌 Page background'), h('div', { style: { width: '160px' } }, bgSel)));
      const kf = h('input', { type: 'checkbox', disabled: !uni }); kf.checked = uni && s.killFx !== false;
      kf.addEventListener('change', () => store.setSetting('killFx', kf.checked));
      uset.appendChild(h('label', { class: 'switch' }, h('span', null, '💥 Kill animations', h('span', { class: 'muted small' }, ' — captures fight back')), kf));
      const kStyle = h('select', { disabled: !uni, 'aria-label': 'Kill animation style', onchange: e => store.setSetting('killStyle', e.target.value) }, [['epic', 'Epic (big & slow)'], ['quick', 'Quick']].map(([v, l]) => h('option', { value: v, selected: (s.killStyle || 'epic') === v }, l)));
      const kTheme = h('select', { disabled: !uni, 'aria-label': 'Kill animation theme', onchange: e => store.setSetting('killTheme', e.target.value) }, [['classic', 'Classic'], ['inferno', '🔥 Inferno'], ['frost', '❄️ Frost'], ['void', '🟣 Void'], ['toxic', '☣️ Toxic']].map(([v, l]) => h('option', { value: v, selected: (s.killTheme || 'classic') === v }, l)));
      uset.appendChild(h('label', { class: 'switch' }, h('span', null, '⚔️ Kill style & theme'), h('div', { class: 'row', style: { gap: '6px', width: '260px' } }, kStyle, kTheme)));
      uset.appendChild(h('div', { class: 'btn-row' }, btn('▶ Preview kill animations', 'btn-sm', () => CW.uniPreview('kills')), btn('▶ Preview finisher', 'btn-sm', () => CW.uniPreview('finisher'))));
      for (const [k, l, d] of [['trails', '🌠 Move trails', 'your moves leave a glowing streak'], ['celebrate', '🎆 Victory finisher', 'checkmates topple the king, wins end in fireworks']]) {
        const i = h('input', { type: 'checkbox', disabled: !uni }); i.checked = uni && s[k] !== false;
        i.addEventListener('change', () => store.setSetting(k, i.checked));
        uset.appendChild(h('label', { class: 'switch' }, h('span', null, l, h('span', { class: 'muted small' }, ' — ' + d)), i));
      }
      if (!uni) uset.appendChild(h('div', { class: 'btn-row' }, btn('What is Universe?', 'btn-sm btn-primary', () => CW.go('#/universe'))));
      if (CW.universe.senpai()) uset.appendChild(h('div', { class: 'btn-row' }, btn('★ Senpai panel', 'btn-sm', () => CW.go('#/universe')), btn('🛡 Admin panel', 'btn-sm', () => CW.go('#/admin'))));
      view.appendChild(uset);
      view.appendChild(h('div', { class: 'card' }, h('h3', null, 'About'), h('p', { class: 'muted small' }, 'Chess World works on phones, tablets and computers. Add it to your home screen to use it like an app — it works offline for bots, pass & play, puzzles and classes.'),
        h('div', { class: 'btn-row' }, btn('Analysis board', '', () => CW.go('#/analysis')),
          guest ? btn('Reset guest progress', 'btn-danger', async () => { if (await CW.confirm('Reset progress?', 'This erases ratings, stats and lesson progress stored on this device.', 'Reset', 'btn-danger')) { CW.LS.del(store.key()); store.load(); render(); CW.toast('Progress reset'); } }) : null)));
    }
    render();
    const re = () => render();
    document.addEventListener('cw:auth', re);
    return () => document.removeEventListener('cw:auth', re);
  });


  // ------------------------------------------------------------ Universe previews: try a perk before you have it
  /** kind: 'kills' | 'finisher' | 'trails' | 'skin' (skin id in arg) */
  CW.uniPreview = function (kind, arg) {
    const fenOf = map => { const rows = []; for (let r = 8; r >= 1; r--) { let row = '', e = 0; for (const f of 'abcdefgh') { const c = map[f + r]; if (!c) { e++; continue; } if (e) { row += e; e = 0; } row += c[0] === 'w' ? c[1].toUpperCase() : c[1]; } rows.push(row + (e || '')); } return rows.join('/') + ' w - - 0 1'; };
    const st = store.settings();
    const boardEl = h('div', { class: 'uni-prev-board' });
    const cap = h('div', { class: 'uni-prev-cap' });
    const styleSeg = h('div', { class: 'seg seg-sm' }), themeSel = h('select', { 'aria-label': 'Kill theme' });
    const ko = { style: st.killStyle || 'epic', theme: st.killTheme || 'classic' };
    const skin = kind === 'skin' ? arg : (CW.universe.has() ? CW.look.skin() : 'nebula');
    const board = new ChessBoard(boardEl, { skin, theme: CW.look.board(), coords: false, showDests: false, killFx: kind === 'kills' ? ko : false, trails: kind === 'trails' || kind === 'skin' ? { w: true, b: true } : null, animate: true });
    let timers = [], alive = true;
    const at = (ms, fn) => timers.push(setTimeout(() => { if (alive) fn(); }, ms));
    const titles = { kills: '💥 Kill animations', finisher: '🎆 Victory finisher', trails: '🌠 Move trails', skin: '✨ ' + ((Pieces.SKINS.find(x => x.id === arg) || {}).name || 'Animated skin') };
    let loop;
    if (kind === 'kills') {
      const K = { wk: 'wk', bk: 'bk' };
      const demos = [
        ['Pawn: the shot', 'e4', 'd5', 'wp', 'bn'], ['Knight: leap and stomp', 'c3', 'd5', 'wn', 'bp'], ['Bishop: the slash', 'b3', 'e6', 'wb', 'bn'],
        ['Rook: battering ram', 'a5', 'e5', 'wr', 'bb'], ['Queen: lightning', 'd1', 'd6', 'wq', 'br'], ['King: royal punch', 'e3', 'e4', 'wk', 'bp'],
      ];
      let i = 0;
      loop = () => {
        const [name, from, to, a, v] = demos[i++ % demos.length];
        const map = { h8: K.bk, [from]: a, [to]: v }; if (a !== 'wk') map.h1 = K.wk;
        cap.textContent = name;
        board.setPosition(fenOf(map), { animate: false });
        const after = Object.assign({}, map); delete after[from]; after[to] = a;
        at(500, () => board.setPosition(fenOf(after), { lastMove: [from, to] }));
        at(ko.style === 'quick' ? 1900 : 2700, loop);
      };
      const draw = () => { styleSeg.innerHTML = ''; [['epic', 'Epic'], ['quick', 'Quick']].forEach(([v, l]) => styleSeg.appendChild(h('button', { class: ko.style === v ? 'on' : '', onclick: () => { ko.style = v; draw(); if (CW.universe.has()) store.setSetting('killStyle', v); } }, l))); };
      draw();
      [['classic', 'Classic'], ['inferno', '🔥 Inferno'], ['frost', '❄️ Frost'], ['void', '🟣 Void'], ['toxic', '☣️ Toxic']].forEach(([v, l]) => themeSel.appendChild(h('option', { value: v, selected: ko.theme === v }, l)));
      themeSel.onchange = () => { ko.theme = themeSel.value; if (CW.universe.has()) store.setSetting('killTheme', ko.theme); };
    } else if (kind === 'finisher') {
      loop = () => {
        cap.textContent = 'Checkmate!';
        const before = 'rnbqkbnr/pppp1ppp/8/4p3/6P1/5P2/PPPPP2P/RNBQKBNR b KQkq - 0 2';
        board.setPosition(before, { animate: false });
        at(500, () => {
          board.setPosition('rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3', { lastMove: ['d8', 'h4'], check: 'e1' });
          at(450, () => CW.finale && CW.finale({ gv: { board }, result: '0-1', reason: 'checkmate', uni: true }));
        });
        at(5200, loop);
      };
    } else {
      const line = [['e2', 'e4'], ['e7', 'e5'], ['g1', 'f3'], ['b8', 'c6'], ['f1', 'c4'], ['g8', 'f6'], ['b1', 'c3'], ['f8', 'c5']];
      loop = () => {
        const c = new ChessCore.Chess();
        cap.textContent = kind === 'skin' ? 'Animated pieces: your opponents see them too' : 'Every move leaves a streak of sparks';
        board.setPosition(c.fen(), { animate: false });
        line.forEach(([f, t], k) => at(700 + k * 750, () => { c.move({ from: f, to: t }); board.setPosition(c.fen(), { lastMove: [f, t] }); }));
        at(700 + line.length * 750 + 1200, loop);
      };
    }
    const owned = CW.universe.has();
    const body = h('div', { class: 'uni-prev' }, boardEl, cap,
      kind === 'kills' ? h('div', { class: 'row uni-prev-opts' }, h('span', { class: 'muted small' }, 'Style'), styleSeg, h('span', { class: 'muted small' }, 'Theme'), themeSel) : null,
      owned ? null : h('p', { class: 'muted small', style: { textAlign: 'center' } }, 'This is a preview. Universe members get it in every game.'));
    const acts = [{ label: 'Close' }];
    if (!owned) acts.push(CW.universe.canTrial() || store.isGuest()
      ? { label: `Try free for ${Universe.TRIAL_DAYS} days`, cls: 'btn-primary', onClick: () => { CW.universe.startTrial(); } }
      : { label: 'Get Universe', cls: 'btn-primary', onClick: () => CW.go('#/universe') });
    CW.modal({ title: titles[kind] + (owned ? '' : ' · preview'), body, actions: acts, onClose: () => { alive = false; timers.forEach(clearTimeout); board.destroy(); } });
    requestAnimationFrame(() => loop());
  };

  // ------------------------------------------------------------ UNIVERSE (premium membership)
  CW.route('universe', view => {
    let members = null, msg = '';
    function render() {
      view.innerHTML = '';
      const on = CW.universe.has(), senpai = CW.universe.senpai();
      view.appendChild(h('div', { class: 'uni-hero' + (on ? ' on' : '') },
        h('div', { class: 'uni-stars' }),
        h('div', { class: 'uni-hero-in' },
          h('div', { class: 'uni-logo' }, '🌌'),
          h('h1', null, 'Chess World ', h('span', { class: 'uni-word' }, 'Universe')),
          h('p', null, on ? (senpai ? 'You are senpai: every Universe perk is yours, and you decide who else gets Universe.' : CW.universe.membership().trial ? 'Your free trial is on: every perk below is unlocked. Enjoy!' : 'You are a Universe member. Thank you! Every perk below is unlocked.')
            : `The premium Chess World membership, from ${Universe.PRICE.month} a month. Animated skins, kill animations, a victory finisher, backgrounds, free chat, custom rounds and more. Never pay-to-win.`),
          on ? h('div', null, CW.nameTags(store.profile.tags))
            : h('div', { class: 'btn-row', style: { justifyContent: 'center' } },
              CW.universe.canTrial() || store.isGuest() ? btn(`🎁 Try free for ${Universe.TRIAL_DAYS} days`, 'btn-primary', () => CW.universe.startTrial()) : null,
              btn('See plans', '', () => { const el = view.querySelector('.uni-get'); if (el) el.scrollIntoView({ behavior: 'smooth' }); }),
              btn('▶ Demo', 'btn-ghost', () => CW.uniPreview('kills'))))));
      const grid = h('div', { class: 'grid grid-3 uni-perks' });
      Universe.PERKS.forEach(p => grid.appendChild(h('div', { class: 'card uni-perk' }, h('div', { class: 'uni-pi' }, p.icon), h('h3', null, p.name), h('p', { class: 'muted small' }, p.desc),
        p.demo ? btn('▶ ' + (on ? 'Watch' : 'Preview'), 'btn-sm uni-demo', () => CW.uniPreview(p.demo, p.demo === 'skin' ? Universe.UNIVERSE_SKINS[0] : null)) : null)));
      view.appendChild(grid);
      view.appendChild(h('div', { class: 'card uni-fair' }, h('h3', null, '⚖️ Never pay-to-win'),
        h('p', { class: 'muted small', style: { margin: 0 } }, 'Universe is looks, fun and freedom only. It never changes ratings, matchmaking, bot strength, hints, analysis or anything else that helps you win. Custom-army games are always casual, and everyone can play every bot, puzzle, lesson and game mode for free.')));
      if (!senpai) view.appendChild(priceCard(on));
      if (on) {
        view.appendChild(h('div', { class: 'card' }, h('h2', null, 'Use your perks'), h('div', { class: 'btn-row' },
          btn('✨ Animated skins', 'btn-primary', () => CW.go('#/skins')), btn('🌌 Background & kill animations', '', () => CW.go('#/profile')), btn('⏱ Custom round', '', () => CW.go('#/play')))));
      }
      if (senpai) {
        const name = h('input', { type: 'text', placeholder: 'Username', maxlength: 20, autocapitalize: 'off', spellcheck: 'false' });
        const len = h('select', { 'aria-label': 'How long' }, h('option', { value: '30' }, '1 month'), h('option', { value: '365' }, '1 year'), h('option', { value: '' }, 'For good'));
        const act = async on => {
          const u = name.value.trim(); if (!u) return;
          try { const d = await CW.api.req('/api/universe/grant', { body: { username: u, on, days: on ? Number(len.value) || null : null } }); msg = `${d.username} ${d.universe ? 'now has' : 'no longer has'} Universe.`; CW.toast(msg, 'good'); name.value = ''; await load(); }
          catch (e) { CW.toast(e.message, 'bad'); }
        };
        const list = h('div', { class: 'uni-members' });
        if (members == null) list.appendChild(h('p', { class: 'muted small' }, 'Loading members…'));
        else if (!members.length) list.appendChild(h('p', { class: 'muted small' }, 'Nobody has Universe yet.'));
        else members.slice().sort((a, b) => (b.since || 0) - (a.since || 0)).forEach(mb => list.appendChild(h('div', { class: 'row uni-member' },
          h('b', null, mb.username), h('span', { class: 'muted small' }, (mb.trial ? ' 🎁 trial' : '') + (mb.since ? ' since ' + new Date(mb.since).toLocaleDateString() : '') + (mb.until ? ' · until ' + new Date(mb.until).toLocaleDateString() : ' · for good')), h('span', { class: 'spacer' }),
          btn('Remove', 'btn-sm btn-danger', async () => { if (await CW.confirm('Remove Universe?', `Take Universe away from ${mb.username}?`, 'Remove', 'btn-danger')) { name.value = mb.username; act(false); } }))));
        view.appendChild(h('div', { class: 'card uni-admin' }, h('div', { class: 'row' }, h('h2', { style: { margin: 0 } }, '★ Senpai panel'), h('span', { class: 'spacer' }), btn('🛡 Admin panel', 'btn-sm', () => CW.go('#/admin'))),
          h('p', { class: 'muted small' }, 'Give Universe to a player by their username, or take it back.'),
          h('form', { class: 'copy-row', onsubmit: e => { e.preventDefault(); act(true); } }, name, len, h('button', { class: 'btn btn-primary', type: 'submit' }, 'Give Universe')),
          h('p', { class: 'muted small' }, 'Players who picked a plan show up under ', h('a', { href: '#/admin' }, 'Requests in the admin panel'), '.'),
          h('h3', { style: { marginTop: '16px' } }, `Members${members ? ' (' + members.length + ')' : ''}`), list));
      }
    }
    /** the plans, the free trial, and where your membership stands */
    function priceCard(on) {
      const ms = CW.universe.membership(), P = Universe.PRICE;
      const daysLeft = ms.until ? Math.max(0, Math.ceil((ms.until - Date.now()) / 864e5)) : null;
      const req = ms.request;
      const plan = (id, name, price, per, note, best) => h('div', { class: 'uni-plan' + (best ? ' best' : '') + (req && req.plan === id ? ' picked' : '') },
        best ? h('div', { class: 'uni-best' }, 'Best value') : null,
        h('div', { class: 'uni-plan-name' }, name),
        h('div', { class: 'uni-price' }, price, h('span', null, per)),
        h('div', { class: 'muted small' }, note),
        store.isGuest() ? null
          : req && req.plan === id ? h('div', { class: 'uni-asked' }, '✓ Requested ' + new Date(req.at).toLocaleDateString())
          : on && !ms.trial ? null
          : btn('Get ' + name.toLowerCase(), best ? 'btn-primary' : '', () => ask(id)));
      const status = on
        ? h('div', { class: 'uni-status' + (ms.trial ? ' trial' : '') }, ms.trial
          ? `🎁 Free trial: ${daysLeft} day${daysLeft === 1 ? '' : 's'} left (ends ${new Date(ms.until).toLocaleDateString()}). Pick a plan to keep your perks.`
          : ms.until ? `🌌 Universe until ${new Date(ms.until).toLocaleDateString()} (${daysLeft} day${daysLeft === 1 ? '' : 's'} left).` : '🌌 Universe for good. Thank you!')
        : null;
      const trial = !on && !store.isGuest() && !ms.trialUsed
        ? h('div', { class: 'uni-trial' }, h('div', null, h('b', null, `Try every perk free for ${Universe.TRIAL_DAYS} days`), h('div', { class: 'muted small' }, 'No card, nothing to cancel. It just ends, and nothing you earned is lost.')),
          btn(`🎁 Start free trial`, 'btn-primary', () => CW.universe.startTrial()))
        : null;
      const how = store.isGuest()
        ? h('div', { class: 'uni-how' }, h('p', null, 'Universe belongs to your account, so first create a free account or sign in. New accounts get a ', h('b', null, `${Universe.TRIAL_DAYS}-day free trial`), '.'), btn('Create account or sign in', 'btn-primary', () => CW.authModal('register')))
        : req ? h('div', { class: 'uni-how' }, h('p', null, `You asked for the ${req.plan === 'year' ? 'yearly' : 'monthly'} plan. Senpai (`, h('b', null, Universe.SENPAI), ') will get in touch about paying and switch it on for ', h('b', null, store.displayName()), '. Your perks unlock by themselves when it does.'),
          btn('Cancel request', 'btn-sm btn-ghost', () => ask(null)))
        : !on || ms.trial ? h('p', { class: 'muted small uni-how' }, 'Payments are handled by senpai (', h('b', null, Universe.SENPAI), ') for now: pick a plan, and your perks switch on as soon as senpai confirms.') : null;
      return h('div', { class: 'card uni-get' }, h('h2', null, on && !ms.trial ? 'Your membership' : 'Get Universe'), status, trial,
        (!on || ms.trial) ? h('div', { class: 'uni-plans' },
          plan('month', 'Monthly', P.month, ' / month', 'Cancel any time'),
          plan('year', 'Yearly', P.year, ' / year', `Save ${P.yearSaves} vs monthly`, true)) : null, how);
    }
    async function ask(planId) {
      try {
        const d = await CW.api.req('/api/universe/request', { body: planId ? { plan: planId } : { cancel: true } });
        if (d.user) { store.profile.membership = d.user.membership; store.save(); }
        CW.toast(planId ? 'Request sent to senpai 🌌' : 'Request cancelled', 'good');
      } catch (e) { CW.toast(e.message, 'bad'); }
      render();
    }
    async function load() {
      if (!CW.universe.senpai()) return;
      try { members = (await CW.api.req('/api/universe/members')).members; } catch (e) { members = []; CW.toast(e.message, 'bad'); }
      render();
    }
    render();
    if (CW.universe.senpai()) load();
    const re = () => render();
    document.addEventListener('cw:auth', re); document.addEventListener('cw:profile', re);
    return () => { document.removeEventListener('cw:auth', re); document.removeEventListener('cw:profile', re); };
  });

  // ------------------------------------------------------------ ADMIN (senpai only): find accounts, ban, give Universe
  CW.route('admin', view => {
    let q = '', filter = 'all', data = null, busy = false, alive = true;
    const head = h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🛡 Admin panel'), h('p', { class: 'muted' }, 'Senpai only. Find any account, ban or unban it, see who asked for Universe, and give or take it.')));
    const body = h('div');
    view.append(head, body);
    function render() {
      body.innerHTML = '';
      if (!CW.universe.senpai()) {
        body.appendChild(h('div', { class: 'card' }, h('h2', null, 'Senpai only'), h('p', { class: 'muted' }, 'Sign in as senpai to use the admin panel.'), btn('Back home', 'btn-primary', () => CW.go('#/'))));
        return;
      }
      const t = data ? data.totals : {};
      body.appendChild(h('div', { class: 'grid adm-totals' }, [['👥', 'Players', t.players], ['🟢', 'Online now', t.online], ['🌌', 'Universe', t.universe], ['📨', 'Requests', t.requests], ['⛔', 'Banned', t.banned]]
        .map(([i, l, v]) => h('div', { class: 'card adm-stat' }, h('div', { class: 'adm-n' }, v == null ? '…' : String(v)), h('div', { class: 'muted small' }, i + ' ' + l)))));
      const search = h('input', { type: 'search', placeholder: 'Search usernames…', value: q, maxlength: 20, autocapitalize: 'off', spellcheck: 'false' });
      let deb = null;
      search.addEventListener('input', () => { clearTimeout(deb); deb = setTimeout(() => { q = search.value.trim(); load(); }, 250); });
      const seg = h('div', { class: 'seg' });
      [['all', 'Everyone'], ['requests', '📨 Requests' + (t.requests ? ' (' + t.requests + ')' : '')], ['universe', '🌌 Universe'], ['banned', '⛔ Banned']].forEach(([v, l]) => seg.appendChild(h('button', { class: filter === v ? 'on' : '', onclick: () => { filter = v; load(); } }, l)));
      const card = h('div', { class: 'card' }, h('div', { class: 'row adm-bar' }, search, seg));
      const list = h('div', { class: 'adm-list' });
      if (!data) list.appendChild(h('p', { class: 'muted' }, 'Loading…'));
      else if (!data.users.length) list.appendChild(h('p', { class: 'muted' }, q ? `No accounts match "${q}".` : 'Nobody here yet.'));
      else data.users.forEach(u => list.appendChild(row(u)));
      card.appendChild(list);
      body.appendChild(card);
      if (document.activeElement === document.body && q) { search.focus(); search.setSelectionRange(q.length, q.length); }
    }
    function row(u) {
      const ms = u.membership || {};
      const status = u.banned ? h('span', { class: 'badge red' }, '⛔ Banned') : null;
      const uni = u.senpai ? null : ms.request && (!u.universe || ms.trial)
        ? h('div', { class: 'small adm-req' }, `📨 Wants the ${ms.request.plan === 'year' ? 'yearly (' + Universe.PRICE.year + ')' : 'monthly (' + Universe.PRICE.month + ')'} plan · asked ${new Date(ms.request.at).toLocaleDateString()}`)
        : u.universe ? h('div', { class: 'small muted' }, (ms.trial ? '🎁 Free trial' : '🌌 Universe') + (ms.until ? ' until ' + new Date(ms.until).toLocaleDateString() : ' for good'))
        : null;
      const info = h('div', { class: 'adm-info' },
        h('div', null, h('b', null, u.username), CW.nameTags(u.tags), ' ', status),
        h('div', { class: 'muted small' }, `Online ${u.ratings.online} · Bots ${u.ratings.bots} · Puzzles ${u.ratings.puzzles} · ${u.games} games` + (u.created ? ' · joined ' + new Date(u.created).toLocaleDateString() : '')),
        uni,
        u.banned ? h('div', { class: 'small adm-reason' }, 'Reason: ' + (u.banned.reason || '(none given)') + ' · ' + new Date(u.banned.at).toLocaleDateString()) : null);
      const acts = h('div', { class: 'adm-acts' });
      if (!u.senpai) {
        const wants = ms.request && ms.request.plan;
        if (u.universe && !ms.trial) acts.appendChild(btn('Remove Universe', 'btn-sm', () => grant(u, false)));
        else acts.appendChild(btn('🌌 Give Universe', wants ? 'btn-sm btn-primary' : 'btn-sm', () => grantModal(u, wants)));
        acts.appendChild(u.banned ? btn('Unban', 'btn-sm btn-primary', () => ban(u, false)) : btn('⛔ Ban', 'btn-sm btn-danger', () => banModal(u)));
      } else acts.appendChild(h('span', { class: 'muted small' }, 'That\'s you'));
      return h('div', { class: 'adm-row' + (u.banned ? ' banned' : '') }, info, acts);
    }
    function banModal(u) {
      const reason = h('input', { type: 'text', maxlength: 200, placeholder: 'Reason (shown to the player)' });
      CW.modal({
        title: `Ban ${u.username}?`,
        body: h('div', null, h('p', null, 'They are signed out everywhere, can\'t sign in, can\'t play online and disappear from the leaderboard. You can unban them any time.'),
          h('div', { class: 'chips', style: { margin: '8px 0' } }, ['Cheating', 'Abusive chat', 'Offensive username', 'Spam'].map(r => h('button', { class: 'chip', onclick: () => { reason.value = r; } }, r))), reason),
        actions: [{ label: 'Cancel' }, { label: 'Ban', cls: 'btn-danger', onClick: () => { ban(u, true, reason.value); } }],
      });
    }
    async function ban(u, on, reason) {
      if (busy) return; busy = true;
      try { await CW.api.req('/api/admin/ban', { body: { username: u.username, on, reason } }); CW.toast(on ? `${u.username} is banned` : `${u.username} is unbanned`, 'good'); }
      catch (e) { CW.toast(e.message, 'bad'); }
      busy = false; load();
    }
    function grantModal(u, wants) {
      let days = wants === 'year' ? 365 : 30;
      const opts = h('div', { class: 'seg' });
      const draw = () => { opts.innerHTML = ''; [[30, '1 month'], [365, '1 year'], [0, 'For good']].forEach(([d, l]) => opts.appendChild(h('button', { class: days === d ? 'on' : '', onclick: () => { days = d; draw(); } }, l))); };
      draw();
      CW.modal({
        title: `Give ${u.username} Universe`,
        body: h('div', null, wants ? h('p', null, `They asked for the ${wants === 'year' ? 'yearly' : 'monthly'} plan. Only give it once they have paid.`) : h('p', null, 'How long for?'), opts,
          h('p', { class: 'muted small' }, 'A month or a year ends by itself; give it again to renew.')),
        actions: [{ label: 'Cancel' }, { label: 'Give Universe', cls: 'btn-primary', onClick: () => { grant(u, true, days); } }],
      });
    }
    async function grant(u, on, days) {
      if (busy) return; busy = true;
      try { await CW.api.req('/api/universe/grant', { body: { username: u.username, on, days: days || null } }); CW.toast(on ? `${u.username} now has Universe` : `${u.username} no longer has Universe`, 'good'); }
      catch (e) { CW.toast(e.message, 'bad'); }
      busy = false; load();
    }
    async function load() {
      if (!CW.universe.senpai()) return render();
      const want = q + '|' + filter;
      try {
        const d = await CW.api.req('/api/admin/users?q=' + encodeURIComponent(q) + '&filter=' + filter);
        if (!alive || want !== q + '|' + filter) return;
        data = d;
      } catch (e) { if (alive) CW.toast(e.message, 'bad'); }
      if (alive) render();
    }
    render(); load();
    const re = () => load();
    document.addEventListener('cw:auth', re);
    return () => { alive = false; document.removeEventListener('cw:auth', re); };
  });

  // ------------------------------------------------------------ AUTH MODAL
  CW.authModal = function (mode) {
    mode = mode || 'login';
    const body = h('div');
    let m;
    function render() {
      body.innerHTML = '';
      const tabs = h('div', { class: 'tabs' }, h('button', { class: mode === 'login' ? 'on' : '', onclick: () => { mode = 'login'; render(); } }, 'Sign in'), h('button', { class: mode === 'register' ? 'on' : '', onclick: () => { mode = 'register'; render(); } }, 'Create account'));
      body.appendChild(tabs);
      if (CW.api.online === false) {
        body.appendChild(h('div', { class: 'banner gold' }, 'The Chess World server is not reachable, so accounts are unavailable right now. Your progress keeps saving on this device and you can sign up later — it will be carried over.'));
        return;
      }
      const user = h('input', { type: 'text', autocomplete: 'username', placeholder: 'Username', maxlength: 20, autocapitalize: 'off', spellcheck: 'false' });
      const pass = h('input', { type: 'password', autocomplete: mode === 'login' ? 'current-password' : 'new-password', placeholder: 'Password' });
      const err = h('div', { class: 'small', style: { color: '#ff9a9a', minHeight: '20px' } });
      const submit = btn(mode === 'login' ? 'Sign in' : 'Create account', 'btn-primary btn-block btn-lg', go);
      // the site owner's name is reserved: creating it needs the setup code (SENPAI_CODE on the server)
      const code = h('input', { type: 'password', autocomplete: 'off', placeholder: 'Owner setup code' });
      const codeField = h('label', { class: 'field hidden' }, h('span', null, 'Owner setup code'), code);
      if (mode === 'register') user.addEventListener('input', () => codeField.classList.toggle('hidden', !Universe.isSenpai(user.value.trim())));
      const form = h('form', { onsubmit: e => { e.preventDefault(); go(); } },
        h('label', { class: 'field' }, h('span', null, 'Username'), user),
        h('label', { class: 'field' }, h('span', null, 'Password'), pass), codeField, err, submit);
      body.appendChild(form);
      if (mode === 'register') body.appendChild(h('p', { class: 'muted small', style: { marginTop: '10px' } }, 'Your current guest progress (ratings, lessons, skins) will be saved to the new account. 3–20 letters/numbers, password 6+ characters.'));
      setTimeout(() => user.focus(), 50);
      async function go() {
        err.textContent = '';
        submit.disabled = true;
        try {
          if (mode === 'login') await CW.auth.login(user.value.trim(), pass.value);
          else await CW.auth.register(user.value.trim(), pass.value, code.value);
          m.close();
          CW.toast(mode === 'login' ? `Welcome back, ${store.displayName()}!` : `Account created — welcome, ${store.displayName()}!`, 'good');
          CW.render();
        } catch (e) { err.textContent = e.message; submit.disabled = false; }
      }
    }
    render();
    m = CW.modal({ title: '♞ Chess World', body });
  };
})();

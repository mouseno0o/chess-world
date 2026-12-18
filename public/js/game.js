/* Chess World — game screen and controllers (bots, pass & play, online, drills, analysis). */
(function () {
  'use strict';
  const { h, store } = CW;
  const { Chess } = ChessCore;

  // ------------------------------------------------------------ clock
  class Clock {
    constructor(base, inc) { this.t = { w: base, b: base }; this.inc = inc || 0; this.running = null; this.last = 0; }
    now() { return performance.now(); }
    get(c) { return this.t[c] - (this.running === c ? this.now() - this.last : 0); }
    start(c) { this.pause(); this.running = c; this.last = this.now(); }
    pause() { if (this.running) { this.t[this.running] -= this.now() - this.last; this.running = null; } }
    /** the side that just moved gets the increment; the other clock starts */
    switchAfterMove(mover, started) {
      if (this.running === mover) { this.t[mover] -= this.now() - this.last; }
      if (started) this.t[mover] += this.inc;
      this.running = mover === 'w' ? 'b' : 'w';
      this.last = this.now();
    }
  }
  CW.Clock = Clock;

  // ------------------------------------------------------------ player bar
  function playerBar() {
    const el = {};
    el.avatar = h('div', { class: 'avatar' });
    el.name = h('span', { class: 'pname' });
    el.rating = h('span', { class: 'prating' });
    el.tags = h('span');
    el.captured = h('div', { class: 'captured' });
    el.extra = h('span', { class: 'thinking' });
    el.clock = h('div', { class: 'clock hidden' });
    el.root = h('div', { class: 'pbar' }, el.avatar, h('div', { class: 'pinfo' }, h('div', { class: 'row', style: { gap: '4px' } }, el.name, el.tags, el.rating, el.extra), el.captured), el.clock);
    return el;
  }

  // ------------------------------------------------------------ move coach: rates your moves from brilliant to blunder
  const COACH = {
    brilliant: { sym: '!!', name: 'Brilliant', plural: 'Brilliant', say: 'A brilliant sacrifice!' },
    best: { sym: '★', name: 'Best move', plural: 'Best moves', say: 'That was the best move.' },
    excellent: { sym: '!', name: 'Excellent', plural: 'Excellent', say: 'Excellent move.' },
    good: { sym: '✓', name: 'Good', plural: 'Good', say: 'A solid move.' },
    inaccuracy: { sym: '?!', name: 'Inaccuracy', plural: 'Inaccuracies', say: 'Slightly better was {best}.' },
    mistake: { sym: '?', name: 'Mistake', plural: 'Mistakes', say: 'Better was {best}.' },
    blunder: { sym: '??', name: 'Blunder', plural: 'Blunders', say: 'Ouch! {best} was much better.' },
  };
  CW.classifyMove = ChessAI.classifyMove;
  CW.COACH = COACH;

  // ------------------------------------------------------------ the game view
  class GameView {
    /**
     * cfg: { startFen, moves[], orientation, players:{w:{name,rating,avatar}, b}, movable(color)->bool,
     *        onUserMove(mv), clock: Clock|{get,running}, evalBar, side: Node, title }
     */
    constructor(container, cfg) {
      this.cfg = cfg;
      this.startFen = cfg.startFen || ChessCore.START_FEN;
      this.chess = new Chess(this.startFen);
      this.fens = [this.chess.fen()];
      this.viewPly = null; // null = live
      this.over = false;
      this.labels = {}; // ply -> { kind, text }
      const s = store.settings();

      this.top = playerBar();
      this.bottom = playerBar();
      this.boardEl = h('div');
      this.evalEl = h('div', { class: 'eval-bar hidden' }, h('div', { class: 'eb-white' }), h('div', { class: 'eb-text' }));
      this.movesEl = h('div', { class: 'moves' });
      this.statusEl = h('div', { class: 'status-line' });
      this.coachEl = h('div', { class: 'coach-line hidden', 'aria-live': 'polite' });
      this.controls = h('div', { class: 'btn-row' });
      this.extra = h('div', { class: 'side-extra' });
      const navRow = h('div', { class: 'nav-row' },
        h('button', { class: 'btn btn-sm', title: 'First move', onclick: () => this.go(0) }, '⏮'),
        h('button', { class: 'btn btn-sm', title: 'Previous move (←)', onclick: () => this.step(-1) }, '◀'),
        h('button', { class: 'btn btn-sm', title: 'Next move (→)', onclick: () => this.step(1) }, '▶'),
        h('button', { class: 'btn btn-sm', title: 'Latest move', onclick: () => this.go(null) }, '⏭'),
        h('button', { class: 'btn btn-sm', title: 'Flip board (F)', onclick: () => this.flip() }, '🔄'));
      this.root = h('div', { class: 'game' },
        h('div', { class: 'board-col' }, this.top.root, h('div', { class: 'board-wrap' }, this.evalEl, this.boardEl), this.bottom.root),
        h('div', { class: 'side-col' },
          h('div', { class: 'card' }, cfg.title ? h('h3', null, cfg.title) : null, this.statusEl, this.coachEl),
          cfg.side || null,
          h('div', { class: 'card' }, this.movesEl, h('div', { style: { height: '8px' } }), navRow),
          h('div', { class: 'card' }, this.controls),
          this.extra));
      container.appendChild(this.root);

      this.board = new ChessBoard(this.boardEl, {
        orientation: cfg.orientation || 'w', skin: CW.look.skin(), theme: CW.look.board(), killFx: CW.look.killFx(), coords: s.coords, showDests: s.showDests,
        autoQueen: s.autoQueen, animate: s.animation,
        movable: () => (this.viewPly === null && !this.over && this.cfg.movable && this.cfg.movable(this.chess.turnColor())) ? this.chess.turnColor() : null,
        dests: sq => this._dests(sq),
        onMove: (from, to, promo) => this._userMove(from, to, promo),
      });
      if (cfg.moves) for (const u of cfg.moves) { const mv = this.chess.move(u); if (!mv) break; this.fens.push(this.chess.fen()); }
      this._legalCache = null;
      this.setPlayers(cfg.players || {});
      this.refresh(false);

      this._key = e => {
        if (e.target && /input|textarea|select/i.test(e.target.tagName)) return;
        if (e.key === 'ArrowLeft') { this.step(-1); e.preventDefault(); }
        else if (e.key === 'ArrowRight') { this.step(1); e.preventDefault(); }
        else if (e.key === 'ArrowUp') { this.go(0); e.preventDefault(); }
        else if (e.key === 'ArrowDown') { this.go(null); e.preventDefault(); }
        else if (e.key === 'f') this.flip();
      };
      document.addEventListener('keydown', this._key);
      this._settings = () => { const st = store.settings(); this.board.setSkin(CW.look.skin()); this.board.setTheme(CW.look.board()); this.board.opts.killFx = CW.look.killFx(); this.board.opts.autoQueen = st.autoQueen; this.board.opts.showDests = st.showDests; this.setPlayers(this.players); };
      document.addEventListener('cw:profile', this._settings);
      this._timer = setInterval(() => this._tickClocks(), 100);
    }

    destroy() {
      this.destroyed = true;
      clearInterval(this._timer);
      document.removeEventListener('keydown', this._key);
      document.removeEventListener('cw:profile', this._settings);
    }

    setPlayers(p) {
      this.players = p;
      const o = this.board.orientation;
      // a Universe member's animated skin: their opponent sees it on their pieces and avatar
      const skins = {};
      for (const c of ['w', 'b']) { const sk = p[c] && !p[c].me && store.settings().othersSkins !== false ? Universe.skinOfTags(p[c].tags) : null; if (sk) skins[c] = sk; }
      this.sideSkins = skins;
      this.board.setSideSkins(Object.keys(skins).length ? skins : null);
      // move trails: a Universe member's moves glow (online, each side by its own membership)
      const online = ['w', 'b'].some(c => p[c] && p[c].tags);
      const mineOn = CW.universe.has() && store.settings().trails !== false;
      this.board.opts.trails = online
        ? { w: p.w && (p.w.me ? mineOn : (p.w.tags || []).includes('universe')), b: p.b && (p.b.me ? mineOn : (p.b.tags || []).includes('universe')) }
        : (mineOn ? { w: true, b: true } : null);
      const fill = (bar, c) => {
        const pl = p[c] || {};
        const sk = Universe.skinOfTags(pl.tags);
        bar.avatar.classList.toggle('uni-av', !!sk);
        if (sk) { bar.avatar.innerHTML = ''; bar.avatar.appendChild(h('img', { src: Pieces.pieceUrl(sk, c, 'k'), alt: '' })); bar.avatar.style.background = ''; }
        else { bar.avatar.textContent = pl.avatar || (c === 'w' ? '♔' : '♚'); bar.avatar.style.background = pl.avatar ? '' : (c === 'w' ? '#e9ecf1' : '#2b2f38'); }
        bar.avatar.style.color = c === 'w' ? '#222' : '#eee';
        bar.name.textContent = pl.name || (c === 'w' ? 'White' : 'Black');
        bar.rating.textContent = pl.rating ? `(${pl.rating})` : '';
        bar.tags.innerHTML = ''; const nt = CW.nameTags(pl.tags, true); if (nt) bar.tags.appendChild(nt);
        bar.color = c;
      };
      fill(this.top, o === 'w' ? 'b' : 'w');
      fill(this.bottom, o);
      this._renderCaptured();
    }

    flip() {
      this.board.flip();
      this.setPlayers(this.players);
      this._tickClocks();
    }

    setStatus(html) { this.statusEl.innerHTML = html; }
    setThinking(color, text) {
      for (const bar of [this.top, this.bottom]) bar.extra.textContent = bar.color === color ? (text || '') : '';
    }

    turn() { return this.chess.turnColor(); }
    uciMoves() { return this.chess.history({ verbose: true }).map(m => m.uci); }
    lastMove() { const hist = this.chess.history({ verbose: true }); return hist[hist.length - 1] || null; }

    _legal() {
      if (!this._legalCache) this._legalCache = this.chess.moves({ verbose: true });
      return this._legalCache;
    }
    _dests(sq) {
      if (this.viewPly !== null || this.over) return [];
      if (!this.cfg.movable || !this.cfg.movable(this.chess.turnColor())) return [];
      return this._legal().filter(m => m.from === sq).map(m => m.to);
    }

    _userMove(from, to, promo) {
      if (this.viewPly !== null || this.over) return false;
      const fenBefore = this.chess.fen();
      const mv = this.apply({ from, to, promotion: promo });
      if (!mv) return false;
      if (this.cfg.coach && store.settings().coach !== false) this._review(this.fens.length - 1, fenBefore, mv);
      if (this.cfg.onUserMove) this.cfg.onUserMove(mv);
      return true;
    }

    /** Rate a move with the coach engine; labels show live, or after the game when cfg.coach === 'end'. */
    async _review(ply, fenBefore, mv) {
      const opts = { depth: 10, timeMs: 450, analysis: true };
      const fenAfter = this.fens[ply];
      try {
        const best = await CW.coach.search({ startFen: fenBefore, moves: [], opts });
        const uci = mv.from + mv.to + (mv.promotion || '');
        const after = best.move === uci ? best.score : -(await CW.coach.search({ startFen: fenBefore, moves: [uci], opts })).score;
        if (this.destroyed || this.fens[ply] !== fenAfter) return; // taken back meanwhile
        const kind = CW.classifyMove(best.score, after, best.move, mv, fenAfter);
        let bestSan = best.move;
        try { bestSan = new Chess(fenBefore).move(best.move).san; } catch (e) { /* keep uci */ }
        const drop = Math.max(0, ChessAI.winPct(best.score) - ChessAI.winPct(after));
        this.labels[ply] = { kind, color: mv.color, drop, sq: mv.to, text: `${mv.san}: ${COACH[kind].say.replace('{best}', bestSan)}` };
        if (this._coachVisible(this.labels[ply])) {
          if (kind === 'brilliant') CW.sound.play('unlock');
          this._paintCoach();
        }
      } catch (e) { /* engine stopped or busy: skip this move */ }
    }
    /** Live games show every label. Online ('end') shows only good news during play: a live
     *  "blunder" would tell you the opponent has a tactic, which is engine help. The rest appears at the end. */
    _coachVisible(l) { return !!l && (this.cfg.coach === 'live' || this.over || ['brilliant', 'best', 'excellent', 'good'].includes(l.kind)); }
    _paintCoach() {
      if (!this.cfg.coach) return;
      const n = this.fens.length - 1;
      const ply = this.viewPly === null ? n : this.viewPly;
      // live view: show your latest rated move even after the reply was played
      const shown = this._coachVisible(this.labels[ply]) ? ply : (this.viewPly === null && this._coachVisible(this.labels[ply - 1]) ? ply - 1 : null);
      const lab = shown !== null ? this.labels[shown] : null;
      this.board.setBadge(lab ? lab.sq : null, lab ? lab.kind : null, lab ? COACH[lab.kind].sym : '');
      this.coachEl.classList.toggle('hidden', !lab);
      this.coachEl.className = 'coach-line' + (lab ? ' ck-' + lab.kind : ' hidden');
      this.coachEl.innerHTML = '';
      if (lab) this.coachEl.append(h('span', { class: 'coach-sym' }, COACH[lab.kind].sym), h('div', null, h('b', null, COACH[lab.kind].name), h('div', { class: 'small' }, lab.text)));
      for (const cell of this.movesEl.querySelectorAll('.mv[data-ply]')) {
        const l = this.labels[+cell.dataset.ply];
        if (this._coachVisible(l) && !cell.querySelector('.mq')) cell.appendChild(h('span', { class: 'mq ck-' + l.kind, title: COACH[l.kind].name }, COACH[l.kind].sym));
      }
    }
    /** End-of-game card: accuracy (lichess-style, from win% lost per move) and label counts for one side. */
    coachSummary(color, title) {
      const ls = Object.values(this.labels).filter(l => l.color === color);
      if (!ls.length) return null;
      const acc = Math.round(ls.reduce((a, l) => a + Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * l.drop) - 3.1669)), 0) / ls.length);
      const counts = h('div', { class: 'sum-counts' });
      for (const k of Object.keys(COACH)) {
        const n = ls.filter(l => l.kind === k).length;
        if (n) counts.appendChild(h('span', { class: 'sum-chip ck-' + k, title: COACH[k].name }, h('b', null, COACH[k].sym), ' ', String(n), ' ', n > 1 ? COACH[k].plural : COACH[k].name));
      }
      return h('div', { class: 'coach-summary' }, h('div', { class: 'sum-acc' }, h('div', { class: 'muted small' }, title || (color === 'w' ? 'White' : 'Black') + ' accuracy'), h('div', { class: 'big-stat' }, acc + '%')), counts);
    }
    /** Call when the game ends so 'end'-mode labels appear. */
    revealCoach() { this.over = true; this._paintCoach(); }

    /** apply a move to the live game; returns verbose move or null */
    apply(input, opts) {
      opts = opts || {};
      const mv = this.chess.move(input);
      if (!mv) return null;
      this._legalCache = null;
      this.fens.push(this.chess.fen());
      if (opts.sound !== false) CW.moveSound(mv);
      this.viewPly = null;
      this.refresh(opts.animate !== false);
      return mv;
    }

    undo(n) {
      for (let i = 0; i < (n || 1); i++) { if (!this.chess.undo()) break; this.fens.pop(); }
      for (const k in this.labels) if (+k >= this.fens.length) delete this.labels[k];
      this._legalCache = null;
      this.viewPly = null;
      this.refresh(true);
    }

    reload(moves) {
      this.chess = new Chess(this.startFen);
      this.fens = [this.chess.fen()];
      for (const u of moves) { if (!this.chess.move(u)) break; this.fens.push(this.chess.fen()); }
      this._legalCache = null;
      this.viewPly = null;
      this.refresh(false);
    }

    /** redraw board + move list for the current view ply */
    refresh(animate) {
      const hist = this.chess.history({ verbose: true });
      const ply = this.viewPly === null ? hist.length : this.viewPly;
      const fen = this.fens[ply];
      const mv = ply > 0 ? hist[ply - 1] : null;
      let check = null;
      if (mv && (mv.san.includes('+') || mv.san.includes('#'))) {
        const tmp = new Chess(fen);
        const k = tmp.kings[tmp.turn];
        check = ChessCore.sqName(k);
      }
      this.board.setPosition(fen, { lastMove: mv ? [mv.from, mv.to] : null, check, animate });
      this._renderMoves(hist, ply);
      this._renderCaptured(fen);
      this._paintCoach();
      if (this.cfg.onPosition) this.cfg.onPosition(fen, ply, hist.length);
    }

    go(ply) {
      const n = this.chess.history().length;
      if (ply !== null) ply = Math.max(0, Math.min(n, ply));
      if (ply === n) ply = null;
      const prev = this.viewPly;
      this.viewPly = ply;
      this.refresh(true);
      if (prev !== ply) {
        const hist = this.chess.history({ verbose: true });
        const p = ply === null ? n : ply;
        if (p > 0 && (prev === null ? n : prev) < p) CW.moveSound(hist[p - 1]);
      }
    }
    step(d) {
      const n = this.chess.history().length;
      const cur = this.viewPly === null ? n : this.viewPly;
      this.go(cur + d);
    }

    _renderMoves(hist, ply) {
      const el = this.movesEl;
      el.innerHTML = '';
      const startBlack = this.startFen.split(' ')[1] === 'b';
      let num = parseInt(this.startFen.split(' ')[5] || '1', 10);
      let row = null;
      hist.forEach((m, i) => {
        const isWhite = startBlack ? i % 2 === 1 : i % 2 === 0;
        if (isWhite || !row) {
          row = h('div', { class: 'mrow' }, h('span', { class: 'mn' }, num + '.'));
          el.appendChild(row);
          if (!isWhite) row.appendChild(h('span', { class: 'mv' }, '…'));
        }
        const cell = h('span', { class: 'mv' + (i + 1 === ply ? ' cur' : ''), 'data-ply': String(i + 1), onclick: () => this.go(i + 1) }, m.san);
        row.appendChild(cell);
        if (!isWhite) num++;
      });
      const cur = el.querySelector('.cur');
      if (cur) {
        const top = cur.offsetTop - el.offsetTop;
        if (top < el.scrollTop || top > el.scrollTop + el.clientHeight - 30) el.scrollTop = top - el.clientHeight / 2;
      } else el.scrollTop = el.scrollHeight;
    }

    _renderCaptured(fen) {
      fen = fen || this.fens[this.viewPly === null ? this.fens.length - 1 : this.viewPly];
      if (!fen) return;
      const m = CW.material(fen, this.startFen);
      const skin = CW.look.skin();
      for (const bar of [this.top, this.bottom]) {
        const c = bar.color;
        const caps = m[c];
        bar.captured.innerHTML = '';
        const oc = c === 'w' ? 'b' : 'w';
        const img = t => h('img', { src: Pieces.pieceUrl((this.sideSkins && this.sideSkins[oc]) || skin, oc, t), alt: t });
        if (caps.length > 10) { // big custom armies: one picture per kind with a count
          for (const t of ['q', 'r', 'b', 'n', 'p']) { const n = caps.filter(x => x === t).length; if (n) bar.captured.append(img(t), h('span', { class: 'cap-n' }, '×' + n)); }
        } else caps.forEach(t => bar.captured.appendChild(img(t)));
        const adv = c === 'w' ? m.adv : -m.adv;
        if (adv > 0) bar.captured.appendChild(h('span', { class: 'adv' }, '+' + adv));
      }
    }

    _tickClocks() {
      const c = this.cfg.clock;
      for (const bar of [this.top, this.bottom]) {
        if (!c) { bar.clock.classList.add('hidden'); continue; }
        const t = c.get(bar.color);
        bar.clock.classList.remove('hidden');
        bar.clock.textContent = CW.fmtClock(t);
        bar.clock.classList.toggle('active', c.running === bar.color);
        bar.clock.classList.toggle('low', t < 20000);
      }
      if (c && this.cfg.onTick) this.cfg.onTick();
    }

    setEval(scoreWhite, mate, label) {
      this.evalEl.classList.remove('hidden');
      let frac;
      let text;
      if (mate) { frac = mate > 0 ? 1 : 0; text = label || 'M' + Math.abs(mate); }
      else { frac = 1 / (1 + Math.exp(-scoreWhite / 250)); text = (scoreWhite >= 0 ? '+' : '') + (scoreWhite / 100).toFixed(1); }
      const flipped = this.board.orientation === 'b';
      const white = this.evalEl.querySelector('.eb-white');
      white.style.height = (frac * 100) + '%';
      white.style.top = flipped ? '0' : ''; white.style.bottom = flipped ? '' : '0';
      const t = this.evalEl.querySelector('.eb-text');
      t.textContent = text;
      const whiteAhead = frac >= 0.5;
      t.style.color = whiteAhead ? '#222' : '#eee';
      const atBottom = whiteAhead !== flipped;
      t.style.top = atBottom ? '' : '3px'; t.style.bottom = atBottom ? '3px' : '';
    }

    pgn(headers) { return this.chess.pgn(headers); }
  }
  CW.GameView = GameView;

  // ------------------------------------------------------------ shared helpers
  function btn(label, cls, onclick, title) { return h('button', { class: 'btn ' + (cls || ''), onclick, title: title || null }, label); }
  CW.btn = btn;

  function resultText(outcome, myColor) {
    if (outcome.result === '1/2-1/2') return { title: 'Draw', score: 0.5 };
    const winner = outcome.result === '1-0' ? 'w' : 'b';
    if (!myColor) return { title: (winner === 'w' ? 'White' : 'Black') + ' wins', score: null };
    return winner === myColor ? { title: 'You won! 🎉', score: 1 } : { title: 'You lost', score: 0 };
  }
  CW.resultText = resultText;

  function today() { return new Date().toISOString().slice(0, 10).replace(/-/g, '.'); }

  // ------------------------------------------------------------ BOT GAMES
  const BOT_SAVE = () => 'cw_botgame:' + store.key();
  CW.savedBotGame = () => CW.LS.get(BOT_SAVE());

  CW.startBotGame = function (container, o) {
    const bot = ChessAI.BOTS.find(b => b.id === o.botId) || ChessAI.BOTS[0];
    let color = o.color === 'random' || !o.color ? (Math.random() < 0.5 ? 'w' : 'b') : o.color;
    let rated = o.rated !== false;
    const tc = o.tc && o.tc !== 'none' ? o.tc.split(/[+ ]/).map(Number) : null;
    const saved = o.resume ? CW.savedBotGame() : null;
    if (saved) { color = saved.color; rated = saved.rated; }
    const me = { name: store.displayName(), rating: store.profile.ratings.bots, avatar: '🙂' };
    const them = { name: bot.name, rating: bot.rating, avatar: bot.avatar };
    const clock = tc ? new Clock(tc[0] * 60000, tc[1] * 1000) : null;
    if (clock && saved && saved.clock) { clock.t = saved.clock; }
    let thinking = false, ended = false, hintArrow = null;

    const side = h('div', { class: 'card' },
      h('div', { class: 'row' }, h('div', { class: 'bot-avatar' }, bot.avatar), h('div', null, h('div', { style: { fontWeight: 800 } }, bot.name), h('div', { class: 'gold small' }, 'Rating ' + bot.rating), h('div', { class: 'muted small' }, bot.bio))));
    const ratedBadge = h('span', { class: 'badge ' + (rated ? 'gold' : '') }, rated ? 'Rated' : 'Casual');
    side.appendChild(h('div', { style: { marginTop: '10px' } }, ratedBadge, ' ', tc ? h('span', { class: 'badge blue' }, '⏱ ' + o.tc) : null));

    const gv = new GameView(container, { coach: 'live',
      startFen: saved ? saved.startFen : (o.fen || undefined),
      moves: saved ? saved.moves : [],
      orientation: color,
      players: color === 'w' ? { w: me, b: them } : { w: them, b: me },
      movable: c => c === color && !thinking && !ended,
      clock,
      side,
      onUserMove: () => { afterMove(); },
      onTick: () => {
        if (!clock || ended) return;
        for (const c of ['w', 'b']) if (clock.running === c && clock.get(c) <= 0) flagged(c);
      },
    });

    function persist() {
      if (ended) { CW.LS.del(BOT_SAVE()); return; }
      CW.LS.set(BOT_SAVE(), { botId: bot.id, color, rated, tc: o.tc || 'none', startFen: gv.startFen, moves: gv.uciMoves(), clock: clock ? { w: clock.get('w'), b: clock.get('b') } : null, at: Date.now() });
    }

    function updateStatus() {
      if (ended) return;
      const t = gv.turn();
      gv.setStatus(t === color ? 'Your move' + (gv.chess.inCheck() ? ' — <span style="color:#ff9a9a">you are in check!</span>' : '') : `${CW.esc(bot.name)} is thinking…`);
    }

    function afterMove() {
      hintArrow = null; gv.board.setArrows([]);
      if (clock) clock.switchAfterMove(gv.lastMove().color, true);
      persist();
      const oc = gv.chess.outcome();
      if (oc.over) return finish(oc.result, oc.reason);
      updateStatus();
      if (gv.turn() !== color) botMove();
    }

    async function botMove() {
      thinking = true;
      gv.setThinking(color === 'w' ? 'b' : 'w', 'thinking…');
      updateStatus();
      const t0 = Date.now();
      let timeMs = bot.timeMs;
      if (clock) timeMs = Math.min(timeMs, Math.max(150, clock.get(color === 'w' ? 'b' : 'w') / 30));
      let r;
      try {
        r = await CW.engine.search({ startFen: gv.startFen, moves: gv.uciMoves(), opts: { depth: bot.depth, timeMs, noise: bot.noise, blunder: bot.blunder } });
      } catch (e) { return; } // stopped (left page)
      const wait = Math.max(0, 350 + Math.random() * 400 - (Date.now() - t0));
      setTimeout(() => {
        if (ended || !r || !r.move) return;
        thinking = false;
        gv.setThinking(null);
        gv.apply(r.move);
        afterMove();
      }, wait);
    }

    function flagged(c) {
      const other = c === 'w' ? 'b' : 'w';
      if (gv.chess.hasMatingMaterial(other)) finish(other === 'w' ? '1-0' : '0-1', 'timeout');
      else finish('1/2-1/2', 'timeout vs insufficient material');
    }

    function finish(result, reason) {
      if (ended) return;
      ended = true; thinking = false;
      if (clock) clock.pause();
      CW.engine.stop();
      gv.over = true;
      gv.setThinking(null);
      CW.LS.del(BOT_SAVE());
      const rt = resultText({ result }, color);
      gv.setStatus(`<b>${rt.title}</b> <span class="muted">· ${CW.esc(reason)}</span>`);
      CW.sound.play('end');
      const before = store.profile.ratings.bots;
      const pgn = gv.pgn({ Event: 'Chess World vs bot', Site: 'Chess World', Date: today(), White: color === 'w' ? me.name : bot.name, Black: color === 'w' ? bot.name : me.name, Result: result });
      const moves = gv.uciMoves().length;
      store.update(p => {
        const g = p.games.bots;
        const games = g.w + g.l + g.d;
        if (rt.score === 1) g.w++; else if (rt.score === 0) g.l++; else g.d++;
        if (rated && moves >= 2) {
          const nr = CW.elo.next(p.ratings.bots, bot.rating, rt.score, games);
          p.ratings.bots = nr;
          p.peaks.bots = Math.max(p.peaks.bots, nr);
          p.history.bots.push(nr);
          if (p.history.bots.length > 100) p.history.bots.shift();
        }
        if (rt.score === 1) p.progress.botWins[bot.id] = true;
        p.recent.unshift({ kind: 'bots', opp: bot.name, oppRating: bot.rating, result: rt.score === 1 ? 'win' : rt.score === 0 ? 'loss' : 'draw', reason, rated, rating: p.ratings.bots, moves, pgn, at: Date.now() });
        p.recent = p.recent.slice(0, 25);
      });
      const after = store.profile.ratings.bots;
      CW.achievements.record({ startFen: gv.startFen, moves: gv.uciMoves(), result, me: color, myRating: before, oppRating: bot.rating });
      renderControls();
      showResult(rt, reason, rated && moves >= 2 ? { before, after } : null, [
        { label: 'Analyze', onClick: () => CW.openAnalysis(gv.startFen, gv.uciMoves(), color) },
        { label: 'Rematch', cls: 'btn-primary', onClick: () => CW.go(`#/bot/${bot.id}?color=${color === 'w' ? 'b' : 'w'}&rated=${rated ? 1 : 0}&tc=${o.tc || 'none'}&t=${Date.now()}`) },
      ], gv.coachSummary(color, 'Your accuracy'), { gv, result, reason, uni: rt.score === 1 && CW.universe.has() && store.settings().celebrate !== false });
    }

    async function makeCasual(what) {
      if (!rated) return true;
      if (gv.uciMoves().length < 1) { rated = false; } else {
        const ok = await CW.confirm('Use ' + what + '?', `Using ${what} turns this into a casual (unrated) game.`, 'Continue');
        if (!ok) return false;
        rated = false;
      }
      ratedBadge.textContent = 'Casual'; ratedBadge.className = 'badge';
      persist();
      return true;
    }

    function renderControls() {
      const c = gv.controls;
      c.innerHTML = '';
      if (ended) {
        c.appendChild(btn('New bot', '', () => CW.go('#/bots')));
        c.appendChild(btn('Rematch', 'btn-primary', () => CW.go(`#/bot/${bot.id}?color=${color === 'w' ? 'b' : 'w'}&rated=${rated ? 1 : 0}&tc=${o.tc || 'none'}&t=${Date.now()}`)));
        c.appendChild(btn('Analyze', '', () => CW.openAnalysis(gv.startFen, gv.uciMoves(), color)));
        return;
      }
      c.appendChild(btn('💡 Hint', '', async () => {
        if (thinking || gv.turn() !== color) return;
        if (!(await makeCasual('a hint'))) return;
        gv.setStatus('Finding a good move…');
        try {
          const r = await CW.engine.search({ startFen: gv.startFen, moves: gv.uciMoves(), opts: { depth: 5, timeMs: 1200 } });
          if (r && r.move && !ended) { hintArrow = [r.move.slice(0, 2), r.move.slice(2, 4), 'blue']; gv.board.setArrows([hintArrow]); }
        } catch (e) { /* ignore */ }
        updateStatus();
      }, 'Show a good move (makes the game casual)'));
      c.appendChild(btn('↩ Takeback', '', async () => {
        if (gv.uciMoves().length === 0) return;
        if (!(await makeCasual('a takeback'))) return;
        CW.engine.stop(); thinking = false; gv.setThinking(null);
        const n = gv.turn() === color ? 2 : 1;
        gv.undo(Math.min(n, gv.uciMoves().length));
        if (gv.turn() !== color) botMove(); else updateStatus();
        persist();
      }, 'Undo your last move (makes the game casual)'));
      c.appendChild(btn('🏳 Resign', 'btn-danger', async () => {
        if (await CW.confirm('Resign?', 'Are you sure you want to resign this game?', 'Resign', 'btn-danger')) finish(color === 'w' ? '0-1' : '1-0', 'resignation');
      }));
    }

    renderControls();
    updateStatus();
    CW.sound.play('start');
    const oc = gv.chess.outcome();
    if (oc.over) finish(oc.result, oc.reason);
    else {
      if (clock && gv.uciMoves().length) clock.start(gv.turn());
      else if (clock && gv.turn() !== color) clock.start(gv.turn());
      if (gv.turn() !== color) setTimeout(botMove, 500);
    }
    persist();
    return () => { if (!ended) persist(); CW.engine.stop(); gv.destroy(); };
  };

  /** Universe victory finisher: on checkmate the beaten king topples and cracks, then fireworks in
   * the winner's colours. Plays when the winner has Universe (so their opponent sees it too).
   * fin: { gv, result, reason, uni }. Returns how long to wait before the result window. */
  function finale(fin) {
    if (!fin || !fin.uni || !fin.gv || fin.result === '1/2-1/2' || !fin.result || store.settings().animation === false) return 0;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 0;
    const b = fin.gv.board, win = fin.result === '1-0' ? 'w' : 'b', lose = win === 'w' ? 'b' : 'w';
    const layer = h('div', { class: 'fin-layer', 'aria-hidden': 'true' });
    b.el.appendChild(layer);
    setTimeout(() => layer.remove(), 3200);
    let t = 0;
    if (fin.reason === 'checkmate') {
      const ksq = Object.keys(b.els).find(sq => b.els[sq].dataset.piece === lose + 'k');
      const k = ksq && b.els[ksq];
      if (k && k.animate) {
        k.style.zIndex = 6;
        const base = k.style.transform; // its place on the board
        k.animate([{ transform: base + ' rotate(0deg)', filter: 'none' }, { transform: base + ' rotate(-12deg)', offset: 0.12 }, { transform: base + ' rotate(10deg)', offset: 0.24 }, { transform: base + ' rotate(-6deg)', offset: 0.34 },
          { transform: base + ' translate(28%, 18%) rotate(92deg)', filter: 'grayscale(1) brightness(.75)', offset: 0.7 }, { transform: base + ' translate(28%, 22%) rotate(84deg)', filter: 'grayscale(1) brightness(.6)' }], { duration: 1300, easing: 'ease-in', fill: 'forwards' });
        setTimeout(() => { const crack = h('div', { class: 'fin-crack' }); crack.style.transform = k.style.transform; layer.appendChild(crack); b._shake && b._shake(140); try { CW.sound.play('k-smash'); } catch (e) { /* no sound */ } }, 900);
      }
      setTimeout(() => layer.appendChild(h('div', { class: 'fin-stamp' }, 'CHECKMATE')), 700);
      t = 1500;
    }
    const cols = win === 'w' ? ['#fff6d5', '#ffd34e', '#9be7ff', '#ffffff'] : ['#b98cff', '#ff6fb1', '#5ab0ff', '#ffd34e'];
    for (let i = 0; i < 6; i++) setTimeout(() => {
      const x = 15 + Math.random() * 70, y = 12 + Math.random() * 55, c = cols[i % cols.length];
      const fw = h('div', { class: 'fin-fw', style: { left: x + '%', top: y + '%' } });
      for (let j = 0; j < 18; j++) { const a = j / 18 * Math.PI * 2, d = 40 + Math.random() * 40; fw.appendChild(h('i', { style: { background: c, '--fx': Math.cos(a) * d + 'px', '--fy': Math.sin(a) * d + 'px' } })); }
      layer.appendChild(fw);
      try { CW.sound.play('k-shot'); } catch (e) { /* no sound */ }
    }, (fin.reason === 'checkmate' ? 900 : 0) + i * 260);
    return t || 1100;
  }
  CW.finale = finale; // the Universe page previews it
  function showResult(rt, reason, rating, actions, extra, fin) {
    const wait = finale(fin);
    if (wait) { setTimeout(() => showResult(rt, reason, rating, actions, extra), wait); return; }
    const body = h('div', null, h('div', { class: 'result-big' }, rt.title), h('p', { class: 'muted', style: { textAlign: 'center', margin: '4px 0' } }, 'by ' + reason));
    if (rating) {
      const d = rating.after - rating.before;
      body.appendChild(h('div', { class: 'rating-delta' }, 'Rating: ', h('b', null, String(rating.after)), ' ', h('span', { class: d >= 0 ? 'up' : 'down' }, (d >= 0 ? '+' : '') + d)));
    }
    for (const x of [].concat(extra || [])) if (x) body.appendChild(x);
    if (rt.score === 1) body.appendChild(confetti());
    CW.modal({ title: 'Game over', body, actions: [{ label: 'Close' }].concat(actions || []) });
  }
  function confetti() {
    const box = h('div', { class: 'confetti', 'aria-hidden': 'true' });
    const cols = ['#4caf7d', '#f4b740', '#5ab0ff', '#ff6fb1', '#b48cff'];
    for (let i = 0; i < 36; i++) box.appendChild(h('i', { style: { left: Math.random() * 100 + '%', background: cols[i % cols.length], animationDelay: Math.random() * 0.6 + 's', animationDuration: 1.4 + Math.random() + 's', transform: `rotate(${Math.random() * 360}deg)` } }));
    return box;
  }
  CW.showResult = showResult;

  // ------------------------------------------------------------ PASS & PLAY (offline, same device)
  CW.startLocalGame = function (container, o) {
    const tc = o.tc && o.tc !== 'none' ? o.tc.split(/[+ ]/).map(Number) : null;
    const clock = tc ? new Clock(tc[0] * 60000, tc[1] * 1000) : null;
    let ended = false;
    let autoFlip = store.settings().autoFlip;
    const flipToggle = h('input', { type: 'checkbox' });
    flipToggle.checked = autoFlip;
    flipToggle.addEventListener('change', () => { autoFlip = flipToggle.checked; store.setSetting('autoFlip', autoFlip); if (autoFlip) gv.board.setOrientation(gv.turn()), gv.setPlayers(gv.players); });
    const side = h('div', { class: 'card' }, h('div', { class: 'row' }, h('span', { style: { fontSize: '1.6rem' } }, '👥'), h('div', null, h('b', null, 'Pass & Play'), h('div', { class: 'muted small' }, 'Offline — two players share this device.'))),
      h('label', { class: 'switch', style: { marginTop: '8px' } }, h('span', null, 'Flip board after each move'), flipToggle));
    const gv = new GameView(container, { coach: 'live', startFen: o.fen || undefined,
      orientation: 'w', players: { w: { name: o.white || 'White' }, b: { name: o.black || 'Black' } },
      movable: () => !ended, clock, side,
      onUserMove: mv => {
        if (clock) clock.switchAfterMove(mv.color, true);
        const oc = gv.chess.outcome();
        if (oc.over) return finish(oc.result, oc.reason);
        status();
        if (autoFlip) setTimeout(() => { gv.board.setOrientation(gv.turn()); gv.setPlayers(gv.players); }, 350);
      },
      onTick: () => { if (clock && !ended) for (const c of ['w', 'b']) if (clock.running === c && clock.get(c) <= 0) { const other = c === 'w' ? 'b' : 'w'; finish(gv.chess.hasMatingMaterial(other) ? (other === 'w' ? '1-0' : '0-1') : '1/2-1/2', 'timeout'); } },
    });
    function status() { if (!ended) gv.setStatus((gv.turn() === 'w' ? 'White' : 'Black') + ' to move' + (gv.chess.inCheck() ? ' — check!' : '')); }
    function finish(result, reason) {
      ended = true; gv.over = true; if (clock) clock.pause();
      const rt = resultText({ result }, null);
      gv.setStatus(`<b>${rt.title}</b> <span class="muted">· ${CW.esc(reason)}</span>`);
      CW.sound.play('end');
      controls();
      showResult(rt, reason, null, [{ label: 'Play again', cls: 'btn-primary', onClick: () => CW.go('#/local?tc=' + (o.tc || 'none') + (o.fen ? '&fen=' + encodeURIComponent(o.fen) : '') + '&t=' + Date.now()) }], [gv.coachSummary('w'), gv.coachSummary('b')], { gv, result, reason, uni: CW.universe.has() && store.settings().celebrate !== false });
    }
    function controls() {
      const c = gv.controls; c.innerHTML = '';
      if (ended) {
        c.appendChild(btn('Play again', 'btn-primary', () => CW.go('#/local?tc=' + (o.tc || 'none') + (o.fen ? '&fen=' + encodeURIComponent(o.fen) : '') + '&t=' + Date.now())));
        c.appendChild(btn('Analyze', '', () => CW.openAnalysis(gv.startFen, gv.uciMoves(), 'w')));
        return;
      }
      c.appendChild(btn('↩ Undo', '', () => { if (gv.uciMoves().length) { gv.undo(1); status(); } }));
      c.appendChild(btn('½ Draw', '', async () => { if (await CW.confirm('Agree to a draw?', 'Both players agree to end the game as a draw.', 'Draw')) finish('1/2-1/2', 'agreement'); }));
      c.appendChild(btn('🏳 Resign', 'btn-danger', async () => {
        const t = gv.turn();
        if (await CW.confirm('Resign?', `${t === 'w' ? 'White' : 'Black'} resigns?`, 'Resign', 'btn-danger')) finish(t === 'w' ? '0-1' : '1-0', 'resignation');
      }));
    }
    controls(); status();
    CW.sound.play('start');
    return () => gv.destroy();
  };

  // ------------------------------------------------------------ ONLINE
  const online = CW.online = {
    token: null, es: null, listeners: new Set(), name: null, connected: false,
    reset() { if (this.es) this.es.close(); this.es = null; this.polling = false; clearTimeout(this.pollTimer); this.token = null; this.connected = false; try { sessionStorage.removeItem('cw_guest'); } catch (e) { /* ignore */ } },
    async ensure() {
      if (CW.api.realtime == null) await CW.api.check();
      if (CW.api.online === false) throw new Error('The Chess World server is not reachable — online play is unavailable in offline mode.');
      if (store.session) { this.token = store.session.token; this.name = store.session.username; }
      else if (!this.token) {
        let g = null;
        try { g = JSON.parse(sessionStorage.getItem('cw_guest')); } catch (e) { /* ignore */ }
        if (!g) {
          const d = await CW.api.req('/api/guest', { method: 'POST' });
          g = { token: d.token, name: d.guest.name };
          try { sessionStorage.setItem('cw_guest', JSON.stringify(g)); } catch (e) { /* ignore */ }
        }
        this.token = g.token; this.name = g.name;
      }
      this.connect();
      return this.token;
    },
    connect() {
      if (CW.api.realtime === 'poll') return this.startPolling();
      if (this.es) return;
      const es = this.es = new EventSource(CW.api.base + '/api/stream?token=' + encodeURIComponent(this.token));
      es.addEventListener('hello', () => { this.connected = true; this.emit('hello', null); });
      es.addEventListener('banned', e => { let r = ''; try { r = JSON.parse(e.data).reason; } catch (err) { /* none */ } CW.auth.banned('This account has been banned' + (r ? ': ' + r : '.')); });
      es.addEventListener('game', e => { try { this.emit('game', JSON.parse(e.data)); } catch (err) { /* ignore */ } });
      es.onerror = () => {
        this.connected = false;
        if (es.readyState === 2) {
          // closed for good (e.g. 401) — drop guest token and retry later
          this.es = null;
          if (!store.session) { this.token = null; try { sessionStorage.removeItem('cw_guest'); } catch (err) { /* ignore */ } }
        }
      };
    },
    // Serverless hosts (Netlify) cannot hold a live connection open, so we ask for updates on a timer:
    // fast while a game, a seek or a challenge is on screen, slow otherwise.
    watch: null, polling: false, pollTimer: null, lastBeat: 0, versions: {},
    startPolling() {
      if (this.polling) return;
      this.polling = true; this.versions = {}; this.lastBeat = 0;
      let first = true, busy = false;
      const tick = this._tick = async () => {
        clearTimeout(this.pollTimer);
        if (busy) return;
        if (!this.polling || !this.token) { this.polling = false; return; }
        busy = true;
        const beat = Date.now() - this.lastBeat > 10000;
        const q = [];
        if (this.watch) q.push('game=' + encodeURIComponent(this.watch));
        if (beat) q.push('beat=1');
        let hot = /^#\/(play|join|online)/.test(location.hash);
        try {
          const d = await this.req('/api/poll' + (q.length ? '?' + q.join('&') : ''));
          if (beat) this.lastBeat = Date.now();
          this.connected = true;
          if (first) { first = false; this.emit('hello', null); }
          for (const g of [d.game, d.current]) {
            if (!g) continue;
            if (g.status === 'active') hot = true;
            if (this.versions[g.id] !== g.v) { this.versions[g.id] = g.v; this.emit('game', g); }
          }
        } catch (e) {
          this.connected = false;
          if (e.status === 401) {
            this.polling = false; busy = false;
            if (!store.session) { this.token = null; try { sessionStorage.removeItem('cw_guest'); } catch (err) { /* ignore */ } }
            return;
          }
        }
        busy = false;
        const delay = document.visibilityState === 'hidden' ? 15000 : hot ? 1000 : 12000;
        clearTimeout(this.pollTimer);
        this.pollTimer = setTimeout(tick, delay);
      };
      tick();
    },
    pollNow() { if (this.polling && this._tick) this._tick(); },
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); },
    emit(type, data) { for (const fn of this.listeners) { try { fn(type, data); } catch (e) { console.error(e); } } },
    req(path, body) { return CW.api.req(path, { body: body || undefined, method: body ? 'POST' : 'GET', token: this.token }); },
  };

  /** how the game screen talks to whoever runs the game: the Chess World server (default) or a player's browser */
  function serverTransport(id) {
    return {
      kind: 'server',
      init: () => online.ensure(),
      fetch: () => online.req('/api/game/' + id).then(d => d.game),
      act: (a, b) => online.req(`/api/game/${id}/${a}`, b || {}),
      subscribe(fn) {
        const off = online.on((type, data) => { if (type === 'game') fn(data); if (type === 'hello') fn(null); });
        online.watch = id; online.pollNow();
        return () => { off(); if (online.watch === id) online.watch = null; };
      },
    };
  }

  CW.startOnlineGame = function (container, id, T) {
    T = T || serverTransport(id);
    const p2p = T.kind === 'p2p';
    let gv = null, st = null, recvAt = 0, shownEnd = false, destroyed = false;
    const wrap = h('div', null, h('div', { class: 'card searching' }, h('div', { class: 'spinner' }), 'Loading game…'));
    container.appendChild(wrap);
    const clock = {
      running: null,
      get(c) {
        if (!st) return 0;
        const base = st.clocks[c];
        return st.running === c ? base - st.elapsed - (performance.now() - recvAt) : base;
      },
    };
    const sideCard = h('div', { class: 'card' });
    const drawBanner = h('div', { class: 'banner gold hidden' });
    const chatLog = h('div', { class: 'chat-log' });
    const chatCard = h('div', { class: 'card' }, h('h3', null, 'Chat'), chatLog,
      h('div', { class: 'chips' }, ['Hello!', 'Good luck!', 'Have fun!', 'Nice move!', 'Oops!', 'Thanks!', 'Good game!', 'Well played!', 'Rematch?'].map((t, i) =>
        h('button', { class: 'chip', onclick: () => T.act('chat', { i }).catch(e => CW.toast(e.message, 'bad')) }, t))));
    // free chat and emotes: Universe perks, checked by the server (hosted matches keep the quick phrases)
    let seenChatAt = null;
    function emoteFx(text, mine) {
      if (!gv) return;
      const el = h('div', { class: 'emote-fx ' + (mine ? 'mine' : 'theirs') }, text);
      el.style.left = (25 + Math.random() * 50) + '%';
      gv.board.el.appendChild(el);
      setTimeout(() => el.remove(), 2300);
    }
    if (!p2p) {
      if (CW.universe.has()) {
        chatCard.appendChild(h('div', { class: 'emote-row' }, Universe.EMOTES.map((e, i) => h('button', { class: 'emote-btn', title: 'Send ' + e, onclick: () => T.act('chat', { emote: i }).catch(err => CW.toast(err.message, 'bad')) }, e))));
        const inp = h('input', { type: 'text', maxlength: 140, placeholder: 'Type a message…', autocomplete: 'off' });
        const send = () => { const text = inp.value.trim(); if (!text) return; inp.value = ''; T.act('chat', { text }).catch(e => CW.toast(e.message, 'bad')); };
        chatCard.appendChild(h('form', { class: 'chat-free', onsubmit: e => { e.preventDefault(); send(); } }, inp, h('button', { class: 'btn btn-sm btn-primary', type: 'submit' }, 'Send')));
      } else chatCard.appendChild(h('div', { class: 'muted small', style: { marginTop: '8px' } }, '💬 Type your own messages and send animated emotes with ', h('a', { href: '#/universe' }, 'Universe'), '.'));
    }

    function players(s) {
      return {
        w: { name: s.white.name, rating: s.white.rating, tags: s.white.tags, me: s.you === 'w', avatar: s.you === 'w' ? '🙂' : '🌐' },
        b: { name: s.black.name, rating: s.black.rating, tags: s.black.tags, me: s.you === 'b', avatar: s.you === 'b' ? '🙂' : '🌐' },
      };
    }

    function build(s) {
      wrap.innerHTML = '';
      gv = new GameView(wrap, { coach: 'end', startFen: s.startFen || undefined,
        orientation: s.you || 'w', players: players(s), moves: s.moves,
        movable: c => st && st.status === 'active' && st.you === c,
        clock, side: h('div', null, sideCard, drawBanner),
        onUserMove: mv => {
          // optimistic: update local clock picture
          if (st) {
            const left = clock.get(mv.color);
            if (st.moves.length >= 2) st.clocks[mv.color] = left + parseInt(st.tc.split('+')[1], 10) * 1000;
            st.moves = st.moves.concat(mv.uci);
            st.running = st.moves.length >= 2 ? (mv.color === 'w' ? 'b' : 'w') : null;
            st.elapsed = 0; recvAt = performance.now();
            clock.running = st.running;
            render();
          }
          T.act('move', { uci: mv.uci }).catch(e => {
            CW.toast(e.message, 'bad');
            if (e.data && e.data.game) sync(e.data.game); else refetch();
          });
        },
      });
      gv.extra.appendChild(chatCard);
    }

    function sync(s) {
      if (destroyed || !s) return;
      if (s.id !== id) {
        if (!p2p) return;
        // a hosted rematch: same connection, new game
        id = s.id; st = null; shownEnd = false;
        if (gv) { gv.destroy(); gv = null; }
      }
      const prevStatus = st && st.status;
      st = s; recvAt = performance.now(); clock.running = s.running;
      if (!gv) build(s);
      const local = gv.uciMoves();
      const same = local.length === s.moves.length && local.every((m, i) => m === s.moves[i]);
      if (!same) {
        const isPrefix = local.every((m, i) => m === s.moves[i]);
        if (isPrefix && s.moves.length === local.length + 1) gv.apply(s.moves[s.moves.length - 1]);
        else gv.reload(s.moves);
      }
      gv.setPlayers(players(s));
      render();
      if (s.status === 'ended' && !shownEnd) {
        shownEnd = true;
        gv.revealCoach();
        if (prevStatus === 'active' || prevStatus === undefined && s.moves.length) CW.sound.play('end');
        if (prevStatus === 'active') {
          const rt = s.reason === 'aborted' ? { title: 'Game aborted' } : resultText({ result: s.result }, s.you);
          const rc = s.ratingChange && s.you ? s.ratingChange[s.you] : null;
          const myRating = s.you ? (s.you === 'w' ? s.white.rating : s.black.rating) : null;
          showResult(rt, s.reason, rc != null && myRating ? { before: myRating, after: myRating + rc } : null, [
            { label: 'Rematch', cls: 'btn-primary', onClick: () => rematch() },
          ], s.you ? gv.coachSummary(s.you, 'Your accuracy') : null, (() => {
            // the winner's Universe finisher, seen by both players
            const wc = s.result === '1-0' ? 'w' : s.result === '0-1' ? 'b' : null, wp = wc && (wc === 'w' ? s.white : s.black);
            return { gv, result: s.result, reason: s.reason, uni: !!wc && (wc === s.you ? CW.universe.has() && store.settings().celebrate !== false : !!(wp && wp.tags && wp.tags.includes('universe'))) };
          })());
          if (s.you && s.reason !== 'aborted') CW.achievements.record({ startFen: s.startFen || ChessCore.START_FEN, moves: s.moves, result: s.result, me: s.you, myRating: s.you === 'w' ? s.white.rating : s.black.rating, oppRating: s.you === 'w' ? s.black.rating : s.white.rating });
          if (store.session && !p2p) setTimeout(() => CW.sync.pull(), 1500);
        }
      }
      if (!p2p && s.nextGameId && s.nextGameId !== id) CW.go('#/online/' + s.nextGameId);
    }

    function render() {
      if (!st || !gv) return;
      const s = st;
      const myTurn = s.status === 'active' && s.you === gv.turn();
      sideCard.innerHTML = '';
      sideCard.appendChild(h('div', { class: 'row wrap' }, p2p ? h('span', { class: 'badge blue' }, '🔗 Hosted by ' + (s.host === 'w' ? s.white.name : s.black.name)) : h('span', { class: 'badge blue' }, '🌐 Online'), h('span', { class: 'badge' }, '⏱ ' + s.tc), h('span', { class: 'badge ' + (s.rated ? 'gold' : '') }, s.rated ? 'Rated' : 'Casual')));
      if (p2p && T.statusNode) sideCard.appendChild(T.statusNode());
      if (s.status === 'active') {
        if (!s.you) gv.setStatus('Spectating');
        else if (s.abortIn != null) gv.setStatus(myTurn ? 'Your move — make your first move!' : 'Waiting for opponent\'s first move…');
        else gv.setStatus(myTurn ? 'Your move' + (gv.chess.inCheck() ? ' — check!' : '') : 'Opponent to move');
      } else {
        const rt = s.reason === 'aborted' ? { title: 'Game aborted' } : resultText({ result: s.result }, s.you);
        let txt = `<b>${rt.title}</b> <span class="muted">· ${CW.esc(s.reason)}</span>`;
        if (s.ratingChange && s.you) { const d = s.ratingChange[s.you]; txt += ` <span class="${d >= 0 ? 'gold' : ''}">(${d >= 0 ? '+' : ''}${d})</span>`; }
        gv.setStatus(txt);
      }
      // draw offer banner
      const other = s.you === 'w' ? 'b' : 'w';
      drawBanner.classList.toggle('hidden', !(s.status === 'active' && s.drawOffer));
      drawBanner.innerHTML = '';
      if (s.status === 'active' && s.drawOffer === other) {
        drawBanner.appendChild(h('div', null, h('b', null, 'Your opponent offers a draw'), h('div', { class: 'btn-row', style: { marginTop: '8px' } },
          btn('Decline', 'btn-sm', () => T.act('draw', { action: 'decline' })),
          btn('Accept', 'btn-sm btn-primary', () => T.act('draw', { action: 'accept' })))));
      } else if (s.status === 'active' && s.drawOffer === s.you) {
        drawBanner.textContent = 'Draw offer sent…';
      }
      // chat
      chatLog.innerHTML = '';
      s.chat.forEach(m => chatLog.appendChild(h('div', { class: (m.from === s.you ? 'me' : 'them') + (m.emote ? ' emote' : '') }, (m.from === s.you ? 'You' : (m.from === 'w' ? s.white.name : s.black.name)) + ': ' + m.text)));
      chatLog.scrollTop = chatLog.scrollHeight;
      // new emotes burst over the board for both players
      const lastAt = s.chat.length ? s.chat[s.chat.length - 1].at : 0;
      if (seenChatAt === null) seenChatAt = lastAt;
      for (const m of s.chat) if (m.emote && m.at > seenChatAt && Date.now() - m.at < 15000) emoteFx(m.text, m.from === s.you);
      seenChatAt = Math.max(seenChatAt, lastAt);
      // controls
      const c = gv.controls; c.innerHTML = '';
      if (!s.you) return;
      if (s.status === 'active') {
        if (s.abortIn != null) c.appendChild(btn('✖ Abort', '', () => T.act('abort').catch(e => CW.toast(e.message, 'bad'))));
        else c.appendChild(btn('½ Offer draw', '', () => T.act('draw', { action: 'offer' }).then(() => CW.toast('Draw offered')).catch(e => CW.toast(e.message, 'bad'))));
        c.appendChild(btn('🏳 Resign', 'btn-danger', async () => { if (await CW.confirm('Resign?', 'Are you sure you want to resign?', 'Resign', 'btn-danger')) T.act('resign').catch(e => CW.toast(e.message, 'bad')); }));
      } else {
        const iAsked = s.rematch && s.rematch[s.you], theyAsked = s.rematch && s.rematch[other];
        c.appendChild(btn(iAsked ? 'Rematch sent…' : theyAsked ? '✔ Accept rematch' : 'Rematch', 'btn-primary', rematch));
        if (p2p) c.appendChild(btn('Leave match', '', () => { T.leave(); CW.go('#/play'); }));
        else c.appendChild(btn('New opponent', '', () => CW.go('#/play?seek=' + encodeURIComponent(s.tc) + '&rated=' + (s.rated ? 1 : 0))));
        c.appendChild(btn('Analyze', '', () => CW.openAnalysis(s.startFen || ChessCore.START_FEN, s.moves, s.you)));
      }
    }
    function rematch() { T.act('rematch').then(d => { if (d && d.gameId) CW.go('#/online/' + d.gameId); }).catch(e => CW.toast(e.message, 'bad')); }
    async function refetch() { try { sync(await T.fetch()); } catch (e) { CW.toast(e.message, 'bad'); } }

    const off = T.subscribe(s => { if (s) sync(s); else if (p2p) render(); else refetch(); });
    T.init().then(refetch).catch(e => { wrap.innerHTML = ''; wrap.appendChild(h('div', { class: 'card' }, h('h3', null, 'Cannot load game'), h('p', { class: 'muted' }, e.message), btn('Back to Play', 'btn-primary', () => CW.go('#/play')))); });
    return () => { destroyed = true; off(); if (gv) gv.destroy(); };
  };

  // ------------------------------------------------------------ ENDGAME DRILLS
  CW.DRILLS = [
    { id: 'kq', title: 'Queen Checkmate', fen: '8/8/8/4k3/8/8/8/3QK3 w - - 0 1', goal: 'mate', level: 'Beginner', tip: 'Use your queen to shrink the king\'s box (a knight\'s move away), then bring your king up. Watch out for stalemate!' },
    { id: 'kr', title: 'Rook Checkmate', fen: '8/8/8/4k3/8/8/8/R3K3 w - - 0 1', goal: 'mate', level: 'Beginner', tip: 'Cut the king off with your rook and walk your own king forward. Use the opposition to give check on the edge.' },
    { id: 'krr', title: 'Two Rooks Ladder', fen: '8/8/3k4/8/8/8/8/R3K2R w - - 0 1', goal: 'mate', level: 'Beginner', tip: 'Alternate the rooks, giving check rank by rank. Keep the rooks far from the enemy king.' },
    { id: 'kp', title: 'King & Pawn Promotion', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', goal: 'promote', level: 'Intermediate', tip: 'Your king in front of the pawn wins. Use the opposition — don\'t push the pawn too early!' },
    { id: 'kbb', title: 'Two Bishops Checkmate', fen: '8/8/8/4k3/8/8/8/2B1KB2 w - - 0 1', goal: 'mate', level: 'Advanced', tip: 'Place the bishops side by side to make a wall, push the king into a corner, and mate with your king\'s help.' },
    { id: 'kqkr', title: 'Queen vs Rook', fen: '8/8/8/3k4/8/3r4/8/3QK3 w - - 0 1', goal: 'mate', level: 'Advanced', tip: 'Win the rook with a fork or skewer, or drive the king to the edge. Patience!' },
  ];

  CW.startDrill = function (container, drill) {
    const color = drill.fen.split(' ')[1];
    let ended = false, thinking = false;
    const side = h('div', { class: 'card' }, h('div', { class: 'badge gold' }, drill.level), h('h3', { style: { marginTop: '8px' } }, drill.title),
      h('p', { class: 'muted small' }, drill.goal === 'mate' ? 'Goal: checkmate the computer.' : 'Goal: promote your pawn safely.'), h('p', { class: 'small' }, '💡 ' + drill.tip));
    const gv = new GameView(container, {
      startFen: drill.fen, orientation: color,
      players: color === 'w' ? { w: { name: store.displayName(), avatar: '🙂' }, b: { name: 'Endgame Bot', avatar: '🤖' } } : { b: { name: store.displayName(), avatar: '🙂' }, w: { name: 'Endgame Bot', avatar: '🤖' } },
      movable: c => c === color && !thinking && !ended, side,
      onUserMove: mv => afterUser(mv),
    });
    function status(t) { gv.setStatus(t); }
    function afterUser(mv) {
      const oc = gv.chess.outcome();
      if (oc.over) return oc.reason === 'checkmate' ? win() : fail('The game ended in a draw (' + oc.reason + ').');
      if (drill.goal === 'promote' && mv.promotion) {
        const canTake = gv.chess.moves({ verbose: true }).some(m => m.to === mv.to);
        if (!canTake) return win();
      }
      if (!gv.chess.hasMatingMaterial(color)) return fail('You lost the material needed to win.');
      reply();
    }
    async function reply() {
      thinking = true; status('Bot is defending…');
      let r;
      try { r = await CW.engine.search({ startFen: gv.startFen, moves: gv.uciMoves(), opts: { depth: 6, timeMs: 700 } }); } catch (e) { return; }
      setTimeout(() => {
        if (ended || !r.move) return;
        thinking = false;
        gv.apply(r.move);
        const oc = gv.chess.outcome();
        if (oc.over) return fail('The game ended: ' + oc.reason + '.');
        if (!gv.chess.hasMatingMaterial(color)) return fail('Your piece was captured.');
        status('Your move' + (gv.chess.inCheck() ? ' — check!' : ''));
      }, 250);
    }
    function win() {
      ended = true; gv.over = true;
      status('<b style="color:#9ff0c4">Drill complete! 🎉</b>');
      CW.sound.play('good');
      store.update(p => { p.progress.drills[drill.id] = Math.max(p.progress.drills[drill.id] || 0, 1); });
      controls();
      CW.modal({ title: 'Well done!', body: h('p', null, `You completed "${drill.title}" in ${Math.ceil(gv.uciMoves().length / 2)} moves.`), actions: [{ label: 'More drills', onClick: () => CW.go('#/drills') }, { label: 'Try again', cls: 'btn-primary', onClick: () => CW.go('#/drill/' + drill.id + '?t=' + Date.now()) }] });
    }
    function fail(why) {
      ended = true; gv.over = true;
      status(`<b style="color:#ffb3b3">Drill failed.</b> <span class="muted">${CW.esc(why)}</span>`);
      CW.sound.play('bad');
      controls();
    }
    function controls() {
      const c = gv.controls; c.innerHTML = '';
      c.appendChild(btn('↻ Restart', ended ? 'btn-primary' : '', () => CW.go('#/drill/' + drill.id + '?t=' + Date.now())));
      if (!ended) c.appendChild(btn('💡 Hint', '', async () => {
        if (thinking) return;
        try { const r = await CW.engine.search({ startFen: gv.startFen, moves: gv.uciMoves(), opts: { depth: 8, timeMs: 1200 } }); if (r.move) gv.board.setArrows([[r.move.slice(0, 2), r.move.slice(2, 4), 'blue']]); } catch (e) { /* ignore */ }
      }));
      c.appendChild(btn('All drills', '', () => CW.go('#/drills')));
    }
    gv.cfg.onPosition = () => gv.board.setArrows([]);
    controls();
    status('Your move');
    return () => { CW.engine.stop(); gv.destroy(); };
  };

  // ------------------------------------------------------------ ANALYSIS BOARD
  CW.openAnalysis = function (startFen, moves, orientation) {
    CW.pendingAnalysis = { startFen, moves, orientation };
    CW.go('#/analysis?t=' + Date.now());
  };

  CW.startAnalysis = function (container, o) {
    o = o || {};
    let startFen = o.startFen || ChessCore.START_FEN;
    let engineOn = true, searchId = 0;
    const lines = h('div', { class: 'small', style: { fontFamily: 'ui-monospace, monospace', minHeight: '40px' } });
    const engineToggle = h('input', { type: 'checkbox' }); engineToggle.checked = true;
    engineToggle.addEventListener('change', () => { engineOn = engineToggle.checked; gv.evalEl.classList.toggle('hidden', !engineOn); lines.textContent = ''; if (engineOn) analyse(); else CW.engine.stop(); });
    const fenInput = h('input', { type: 'text', placeholder: 'Paste a FEN or PGN…' });
    const side = h('div', { class: 'card' },
      h('label', { class: 'switch' }, h('span', null, '🔍 Engine analysis'), engineToggle), lines);
    let gv = null;
    gv = new GameView(container, { coach: 'live',
      startFen, moves: o.moves || [], orientation: o.orientation || 'w', title: 'Analysis board',
      players: { w: { name: 'White' }, b: { name: 'Black' } },
      movable: () => true, side,
      onUserMove: () => {},
      onPosition: () => { if (!gv) return; gv.board.setArrows([]); analyse(); },
    });
    // When the user moves while viewing an earlier position, branch from there.
    const origUser = gv._userMove.bind(gv);
    gv._userMove = function (from, to, promo) {
      if (gv.viewPly !== null) {
        const keep = gv.uciMoves().slice(0, gv.viewPly);
        gv.reload(keep);
      }
      return origUser(from, to, promo);
    };
    gv._dests = function (sq) {
      const ply = gv.viewPly === null ? gv.fens.length - 1 : gv.viewPly;
      const c = new Chess(gv.fens[ply]);
      return c.moves({ square: sq, verbose: true }).map(m => m.to);
    };
    gv.board.opts.movable = () => {
      const ply = gv.viewPly === null ? gv.fens.length - 1 : gv.viewPly;
      return gv.fens[ply].split(' ')[1];
    };

    async function analyse() {
      if (!engineOn) return;
      const id = ++searchId;
      CW.engine.stop();
      const ply = gv.viewPly === null ? gv.fens.length - 1 : gv.viewPly;
      const fen = gv.fens[ply];
      const c = new Chess(fen);
      const oc = c.outcome();
      if (oc.over) { lines.textContent = oc.reason === 'checkmate' ? 'Checkmate' : 'Draw — ' + oc.reason; if (oc.reason === 'checkmate') gv.setEval(0, oc.winner === 'w' ? 1 : -1, '#'); else gv.setEval(0, 0); return; }
      const turnSign = c.turnColor() === 'w' ? 1 : -1;
      lines.textContent = 'Thinking…';
      const show = info => {
        if (id !== searchId) return;
        const sc = info.score * turnSign;
        const mate = Math.abs(info.score) > ChessAI.MATE - 1000 ? Math.sign(sc) * Math.ceil((ChessAI.MATE - Math.abs(info.score)) / 2) : 0;
        gv.setEval(sc, mate);
        // convert PV to SAN
        const t = new Chess(fen); const san = [];
        for (const u of info.pv || []) { const mv = t.move(u); if (!mv) break; san.push(mv.san); }
        lines.innerHTML = `<b>${mate ? '#' + mate : (sc >= 0 ? '+' : '') + (sc / 100).toFixed(2)}</b> <span class="muted">depth ${info.depth}</span><br>${CW.esc(san.join(' '))}`;
        if (info.pv && info.pv[0]) gv.board.setArrows([[info.pv[0].slice(0, 2), info.pv[0].slice(2, 4), 'gold']]);
      };
      try {
        const r = await CW.engine.search({ startFen: fen, moves: [], opts: { depth: 14, timeMs: 4000, analysis: true } }, show);
        if (id === searchId && r) show({ score: r.score, pv: r.pv, depth: r.depth });
      } catch (e) { /* stopped */ }
    }

    const c = gv.controls;
    c.appendChild(btn('↩ Undo', '', () => { if (gv.uciMoves().length) gv.undo(1); }));
    c.appendChild(btn('⟲ Reset', '', () => { startFen = ChessCore.START_FEN; gv.startFen = startFen; gv.reload([]); }));
    c.appendChild(btn('Copy PGN', '', () => CW.copy(gv.pgn({ Event: 'Chess World analysis', Result: '*' }))));
    c.appendChild(btn('Copy FEN', '', () => CW.copy(gv.fens[gv.viewPly === null ? gv.fens.length - 1 : gv.viewPly])));
    gv.extra.appendChild(h('div', { class: 'card' }, h('h3', null, 'Load position'), fenInput, h('div', { style: { height: '8px' } }), btn('Load', 'btn-block', () => {
      const v = fenInput.value.trim();
      if (!v) return;
      try {
        if (/^[rnbqkpRNBQKP1-8]+(\/[rnbqkpRNBQKP1-8]+){7}\s/.test(v)) {
          new Chess(v);
          startFen = v; gv.startFen = v; gv.reload([]);
        } else {
          const t = new Chess(); const ucis = [];
          for (const san of CW.parsePgnMoves(v)) { const mv = t.move(san); if (!mv) throw new Error('Could not read move "' + san + '"'); ucis.push(mv.uci); }
          startFen = ChessCore.START_FEN; gv.startFen = startFen; gv.reload(ucis);
        }
        fenInput.value = '';
        CW.toast('Position loaded', 'good');
      } catch (e) { CW.toast(e.message || 'Invalid FEN/PGN', 'bad'); }
    })));
    gv.setStatus('Move pieces for both sides. Use ← → to step through moves.');
    analyse();
    return () => { CW.engine.stop(); gv.destroy(); };
  };
})();

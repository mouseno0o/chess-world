/*
 * Chess World — bot engine. Negamax alpha-beta with iterative deepening,
 * transposition table, quiescence search, null-move pruning, killer/history
 * ordering and a tapered piece-square evaluation. Difficulty is controlled
 * through search depth, thinking time, score noise and blunder chance.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./chess.js'));
  else root.ChessAI = factory(root.ChessCore);
})(typeof self !== 'undefined' ? self : this, function (Core) {
  'use strict';
  const { Chess, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING, F_CAPTURE, F_PROMO, sqName, parseSq } = Core;

  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const PHASE = [0, 0, 1, 1, 2, 4, 0];
  const INF = 1e9, MATE = 100000;

  // Piece-square tables, rank 8 first (white's point of view).
  const PST_MG = {
    1: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
    2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
    3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
    4: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
    5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
    6: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
  };
  const PST_EG = Object.assign({}, PST_MG, {
    1: [0,0,0,0,0,0,0,0, 90,90,90,90,90,90,90,90, 55,55,55,55,55,55,55,55, 30,30,30,30,30,30,30,30, 15,15,15,15,15,15,15,15, 5,5,5,5,5,5,5,5, 0,0,0,0,0,0,0,0, 0,0,0,0,0,0,0,0],
    6: [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50],
  });

  // Zobrist keys (two 32-bit halves).
  let seed = 0x9e3779b9;
  function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed >>> 0; }
  const Z1 = [], Z2 = [];
  for (let p = 0; p < 16; p++) { Z1.push(new Uint32Array(128)); Z2.push(new Uint32Array(128)); for (let s = 0; s < 128; s++) { Z1[p][s] = rnd(); Z2[p][s] = rnd(); } }
  const ZS1 = rnd(), ZS2 = rnd();
  const ZC1 = new Uint32Array(16).map(rnd), ZC2 = new Uint32Array(16).map(rnd);
  const ZE1 = new Uint32Array(8).map(rnd), ZE2 = new Uint32Array(8).map(rnd);

  function hash(pos) {
    let h1 = 0, h2 = 0;
    const b = pos.board;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (p) { h1 ^= Z1[p][sq]; h2 ^= Z2[p][sq]; }
    }
    if (pos.turn) { h1 ^= ZS1; h2 ^= ZS2; }
    h1 ^= ZC1[pos.castling]; h2 ^= ZC2[pos.castling];
    if (pos.ep >= 0) { h1 ^= ZE1[pos.ep & 7]; h2 ^= ZE2[pos.ep & 7]; }
    return [h1 >>> 0, h2 >>> 0];
  }

  function evaluate(pos) {
    const b = pos.board;
    let mg = 0, eg = 0, phase = 0;
    let bishops0 = 0, bishops1 = 0, mat0 = 0, mat1 = 0, pawns0 = 0, pawns1 = 0;
    for (let sq = 0; sq < 128; sq++) {
      if (sq & 0x88) { sq += 7; continue; }
      const p = b[sq];
      if (!p) continue;
      const t = p & 7, c = p >> 3;
      const idx = c ? ((7 - (sq >> 4)) * 8 + (sq & 7)) : ((sq >> 4) * 8 + (sq & 7));
      const v = VAL[t];
      const m = v + PST_MG[t][idx], e = v + PST_EG[t][idx];
      if (c) { mg -= m; eg -= e; } else { mg += m; eg += e; }
      phase += PHASE[t];
      if (t === BISHOP) { if (c) bishops1++; else bishops0++; }
      if (t !== KING && t !== PAWN) { if (c) mat1 += v; else mat0 += v; }
      if (t === PAWN) { if (c) pawns1++; else pawns0++; }
    }
    if (bishops0 >= 2) { mg += 30; eg += 40; }
    if (bishops1 >= 2) { mg -= 30; eg -= 40; }
    if (phase > 24) phase = 24;
    let score = (mg * phase + eg * (24 - phase)) / 24;
    // Mop-up: help the stronger side drive the lone king to the edge.
    const diff = (mat0 + pawns0 * 100) - (mat1 + pawns1 * 100);
    if (phase <= 8 && Math.abs(diff) >= 400) {
      const strong = diff > 0 ? 0 : 1;
      const wk = pos.kings[strong], lk = pos.kings[strong ^ 1];
      const lf = lk & 7, lr = lk >> 4;
      const center = Math.max(3 - lf, lf - 4) + Math.max(3 - lr, lr - 4);
      const dist = Math.abs((wk & 7) - lf) + Math.abs((wk >> 4) - lr);
      const bonus = 12 * center + 5 * (14 - dist);
      score += strong === 0 ? bonus : -bonus;
    }
    score = Math.round(score);
    return pos.turn ? -score : score;
  }

  class StopSearch extends Error {}

  const TT_BITS = 20, TT_SIZE = 1 << TT_BITS, TT_MASK = TT_SIZE - 1;
  const EXACT = 1, LOWER = 2, UPPER = 3;

  class Engine {
    constructor() {
      this.ttKey = new Uint32Array(TT_SIZE);
      this.ttScore = new Int32Array(TT_SIZE);
      this.ttDepth = new Int8Array(TT_SIZE);
      this.ttFlag = new Uint8Array(TT_SIZE);
      this.ttMove = new Int32Array(TT_SIZE);
      this.history = new Int32Array(128 * 128);
    }

    clearTT() { this.ttKey.fill(0); this.ttFlag.fill(0); }

    _enc(m) { return m.from | (m.to << 7) | (m.promotion << 14); }

    _order(moves, ttMove, ply) {
      const k = this.killers[ply] || [];
      for (const m of moves) {
        let s = 0;
        if (ttMove && this._enc(m) === ttMove) s = 1e7;
        else if (m.captured) s = 1e6 + VAL[m.captured & 7] * 10 - VAL[m.piece & 7] / 10;
        else if (m.promotion) s = 9e5 + VAL[m.promotion];
        else if (k[0] === this._enc(m)) s = 8e5;
        else if (k[1] === this._enc(m)) s = 7e5;
        else s = this.history[m.from * 128 + m.to];
        m._s = s;
      }
      moves.sort((a, b) => b._s - a._s);
    }

    _isRepetition(h1, h2, pos) {
      // Look back through positions with the same side to move, within the reversible window.
      const path = this.path;
      const limit = Math.max(0, path.length - 1 - pos.half);
      for (let i = path.length - 3; i >= limit; i -= 2) {
        if (path[i][0] === h1 && path[i][1] === h2) return true;
      }
      return false;
    }

    _hasPieces(pos) {
      const b = pos.board, c = pos.turn;
      for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq];
        if (p && (p >> 3) === c) { const t = p & 7; if (t !== PAWN && t !== KING) return true; }
      }
      return false;
    }

    qsearch(pos, alpha, beta, ply, qd) {
      if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) throw new StopSearch();
      qd = qd || 0;
      const stand = evaluate(pos);
      if (stand >= beta) return stand;
      if (stand > alpha) alpha = stand;
      // capture chains are capped: boards packed with queens (custom armies) would otherwise explode
      if (ply > 60 || qd >= this.qmax) return stand;
      const moves = pos._gen(true);
      this._order(moves, 0, ply);
      const us = pos.turn;
      for (const m of moves) {
        if (stand + VAL[m.captured & 7] + (m.promotion ? 800 : 0) + 200 < alpha) continue; // delta pruning
        // deep in a capture chain, skip losing captures (a bigger piece taking a defended smaller one)
        if (qd >= 2 && !m.promotion && VAL[m.piece & 7] > VAL[m.captured & 7] && pos._attacked(m.to, us ^ 1)) continue;
        pos._make(m);
        if (pos._attacked(pos.kings[us], us ^ 1)) { pos._unmake(); continue; }
        const s = -this.qsearch(pos, -beta, -alpha, ply + 1, qd + 1);
        pos._unmake();
        if (s >= beta) return s;
        if (s > alpha) alpha = s;
      }
      return alpha;
    }

    negamax(pos, depth, alpha, beta, ply, allowNull) {
      if ((++this.nodes & 2047) === 0 && Date.now() > this.deadline) throw new StopSearch();
      const us = pos.turn;
      const inCheck = pos._attacked(pos.kings[us], us ^ 1);
      if (inCheck && ply < this.extLimit) depth++;
      if (depth <= 0) return this.qsearch(pos, alpha, beta, ply);

      const [h1, h2] = hash(pos);
      if (ply > 0) {
        if (pos.half >= 100) return 0;
        this.path.push([h1, h2]);
        const rep = this._isRepetition(h1, h2, pos);
        this.path.pop();
        if (rep) return 0;
        // mate distance pruning
        const ma = Math.max(alpha, -MATE + ply), mb = Math.min(beta, MATE - ply - 1);
        if (ma >= mb) return ma;
      }

      const idx = h1 & TT_MASK;
      let ttMove = 0;
      if (this.ttKey[idx] === h2 && this.ttFlag[idx]) {
        ttMove = this.ttMove[idx];
        if (ply > 0 && this.ttDepth[idx] >= depth) {
          let s = this.ttScore[idx];
          if (s > MATE - 1000) s -= ply; else if (s < -MATE + 1000) s += ply;
          const f = this.ttFlag[idx];
          if (f === EXACT) return s;
          if (f === LOWER && s >= beta) return s;
          if (f === UPPER && s <= alpha) return s;
        }
      }

      this.path.push([h1, h2]);
      try {
        // Null-move pruning
        if (this.useNull && allowNull && !inCheck && depth >= 3 && ply > 0 && beta < MATE - 1000 && this._hasPieces(pos)) {
          const ep = pos.ep;
          pos.ep = -1; pos.turn ^= 1;
          let s;
          try { s = -this.negamax(pos, depth - 3, -beta, -beta + 1, ply + 1, false); }
          finally { pos.turn ^= 1; pos.ep = ep; }
          if (s >= beta) return beta;
        }

        const moves = pos._gen(false);
        this._order(moves, ttMove, ply);
        let best = -INF, bestMove = 0, legal = 0;
        const a0 = alpha;
        for (const m of moves) {
          pos._make(m);
          if (pos._attacked(pos.kings[us], us ^ 1)) { pos._unmake(); continue; }
          legal++;
          let s;
          // Late move reduction for quiet moves
          if (this.useNull && legal > 4 && depth >= 3 && !inCheck && !m.captured && !m.promotion) {
            s = -this.negamax(pos, depth - 2, -alpha - 1, -alpha, ply + 1, true);
            if (s > alpha) s = -this.negamax(pos, depth - 1, -beta, -alpha, ply + 1, true);
          } else {
            s = -this.negamax(pos, depth - 1, -beta, -alpha, ply + 1, true);
          }
          pos._unmake();
          if (s > best) { best = s; bestMove = this._enc(m); }
          if (s > alpha) alpha = s;
          if (alpha >= beta) {
            if (!m.captured) {
              const k = this.killers[ply] || (this.killers[ply] = [0, 0]);
              const e = this._enc(m);
              if (k[0] !== e) { k[1] = k[0]; k[0] = e; }
              this.history[m.from * 128 + m.to] += depth * depth;
            }
            break;
          }
        }
        if (!legal) return inCheck ? -MATE + ply : 0;

        let store = best;
        if (store > MATE - 1000) store += ply; else if (store < -MATE + 1000) store -= ply;
        this.ttKey[idx] = h2;
        this.ttScore[idx] = store;
        this.ttDepth[idx] = depth;
        this.ttMove[idx] = bestMove;
        this.ttFlag[idx] = best <= a0 ? UPPER : best >= beta ? LOWER : EXACT;
        return best;
      } finally {
        this.path.pop();
      }
    }

    _decode(pos, enc) {
      if (!enc) return null;
      const from = enc & 127, to = (enc >> 7) & 127, pr = enc >> 14;
      return pos._legal().find(m => m.from === from && m.to === to && m.promotion === pr) || null;
    }

    _pv(pos, first, maxLen) {
      const pv = [];
      let m = first, made = 0;
      while (m && pv.length < maxLen) {
        pv.push(pos._uci(m));
        pos._make(m); made++;
        const [h1, h2] = hash(pos);
        const idx = h1 & TT_MASK;
        m = this.ttKey[idx] === h2 && this.ttFlag[idx] ? this._decode(pos, this.ttMove[idx]) : null;
      }
      while (made--) pos._unmake();
      return pv;
    }

    /**
     * Search a position.
     * opts: {depth, timeMs, noise, blunder, useNull, history:[[h1,h2]...]}
     * returns {move:uci, score (side-to-move cp), mate (moves, signed), depth, pv, nodes, scores?}
     */
    search(pos, opts) {
      opts = opts || {};
      const maxDepth = opts.depth || 4;
      this.deadline = Date.now() + (opts.timeMs || 2000);
      this.nodes = 0;
      this.killers = [];
      this.useNull = opts.useNull !== false;
      this.history.fill(0);
      this.path = (opts.gameHashes || []).slice(0, -1);
      // crowded custom armies (lots of queens, rooks, bishops) get shorter capture chains
      let big = 0;
      for (let sq = 0; sq < 128; sq++) { if (sq & 0x88) { sq += 7; continue; } const t = pos.board[sq] & 7; if (t === QUEEN || t === ROOK || t === BISHOP) big++; }
      this.qmax = big > 16 ? 3 : 8;
      const legal = pos._legal();
      if (!legal.length) return { move: null, score: 0, depth: 0, pv: [], nodes: 0 };
      if (legal.length === 1 && !opts.analysis) return { move: pos._uci(legal[0]), score: 0, depth: 0, pv: [pos._uci(legal[0])], nodes: 0 };

      const noise = opts.noise || 0;
      const rand = opts.random || Math.random;

      // Weak bots: score every root move, then add noise / occasional blunders.
      if (noise > 0 || opts.blunder > 0) {
        if (opts.blunder && rand() < opts.blunder) {
          const m = legal[Math.floor(rand() * legal.length)];
          return { move: pos._uci(m), score: 0, depth: 0, pv: [pos._uci(m)], nodes: 0, blunder: true };
        }
        const depth = Math.max(1, maxDepth);
        this.extLimit = depth * 2 + 2;
        const scored = [];
        this.deadline = Date.now() + 60000;
        for (const m of legal) {
          pos._make(m);
          const s = -this.negamax(pos, depth - 1, -INF, INF, 1, true);
          pos._unmake();
          scored.push({ m, s });
        }
        let best = null, bestV = -INF;
        for (const x of scored) {
          // Never ignore a mate-in-one the bot can see, never walk into an obvious mate when avoidable.
          const g = (rand() + rand() + rand() - 1.5) * noise;
          const v = x.s + g;
          if (v > bestV) { bestV = v; best = x; }
        }
        return { move: pos._uci(best.m), score: best.s, depth, pv: [pos._uci(best.m)], nodes: this.nodes };
      }

      let bestMove = null, bestScore = 0, doneDepth = 0;
      for (let d = 1; d <= maxDepth; d++) {
        this.extLimit = d * 2 + 2;
        try {
          const s = this.negamax(pos, d, -INF, INF, 0, false);
          const [h1, h2] = hash(pos);
          const idx = h1 & TT_MASK;
          const m = this.ttKey[idx] === h2 ? this._decode(pos, this.ttMove[idx]) : null;
          if (m) { bestMove = m; bestScore = s; doneDepth = d; }
          if (opts.onInfo) opts.onInfo({ depth: d, score: s, pv: this._pv(pos, m, d + 4), nodes: this.nodes });
          if (Math.abs(s) > MATE - 1000 && !opts.analysis) break;
          if (Date.now() > this.deadline - (opts.timeMs || 2000) * 0.45 && d >= 2 && !opts.fixedDepth) break;
        } catch (e) {
          if (!(e instanceof StopSearch)) throw e;
          break;
        }
      }
      if (!bestMove) bestMove = legal[0];
      const out = { move: pos._uci(bestMove), score: bestScore, depth: doneDepth, pv: this._pv(pos, bestMove, doneDepth + 4), nodes: this.nodes };
      if (Math.abs(bestScore) > MATE - 1000) {
        const plies = MATE - Math.abs(bestScore);
        out.mate = (bestScore > 0 ? 1 : -1) * Math.ceil(plies / 2);
      }
      return out;
    }
  }

  /** Bot roster: each has a display rating and search settings. */
  const BOTS = [
    { id: 'pebble', name: 'Pebble', avatar: '🪨', rating: 250, depth: 1, noise: 450, blunder: 0.35, timeMs: 300, bio: 'Just learned how the pieces move. Very friendly, very forgetful.' },
    { id: 'sprout', name: 'Sprout', avatar: '🌱', rating: 500, depth: 1, noise: 220, blunder: 0.18, timeMs: 400, bio: 'Growing every game. Loves grabbing pieces — sometimes the wrong ones.' },
    { id: 'hops', name: 'Captain Hops', avatar: '🐸', rating: 800, depth: 2, noise: 130, blunder: 0.08, timeMs: 600, bio: 'Jumps into attacks with his knights. Watch your back rank!' },
    { id: 'luna', name: 'Luna', avatar: '🌙', rating: 1100, depth: 2, noise: 60, blunder: 0.04, timeMs: 800, bio: 'Calm and steady. Spots most simple tactics.' },
    { id: 'owl', name: 'Professor Owl', avatar: '🦉', rating: 1400, depth: 3, noise: 25, blunder: 0.015, timeMs: 1200, bio: 'A patient teacher who punishes loose pieces.' },
    { id: 'viktor', name: 'Baron Viktor', avatar: '🎩', rating: 1700, depth: 4, noise: 0, blunder: 0, timeMs: 1500, bio: 'Club champion. Solid openings, sharp middlegames.' },
    { id: 'nova', name: 'Empress Nova', avatar: '👑', rating: 2000, depth: 6, noise: 0, blunder: 0, timeMs: 2500, bio: 'Calculates deeply and rarely lets an advantage slip.' },
    { id: 'titan', name: 'The Titan', avatar: '🤖', rating: 2300, depth: 10, noise: 0, blunder: 0, timeMs: 4500, bio: 'The strongest machine in Chess World. Good luck.' },
  ];

  /** Build a Chess position + repetition hashes from a start FEN and UCI move list. */
  function setup(startFen, moves) {
    const pos = new Chess(startFen || Core.START_FEN);
    const hashes = [hash(pos)];
    for (const u of moves || []) { pos.move(u); hashes.push(hash(pos)); }
    return { pos, hashes };
  }

  // ---------------------------------------------------------------- move quality (brilliant … blunder)
  const PVAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  const winPct = s => { const cp = Math.abs(s) > MATE - 1000 ? Math.sign(s) * 2000 : s; return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1); };
  /** Material the opponent can grab right after `mv`, minus what `mv` captured: >= 2 means the mover gave something up. */
  function sacrificed(fenAfter, mv) {
    const c = new Core.Chess(fenAfter);
    const mover = mv.color === 'w' ? 0 : 1;
    let gain = 0;
    for (const m of c.moves({ verbose: true })) {
      if (!m.captured || m.captured === 'p') continue;
      const defended = c._attacked(Core.parseSq(m.to), mover);
      gain = Math.max(gain, PVAL[m.captured] - (defended ? PVAL[m.piece] : 0));
    }
    return gain - (mv.captured ? PVAL[mv.captured] : 0) >= 2;
  }
  function classifyMove(bestScore, afterScore, bestUci, mv, fenAfter) {
    const uci = mv.from + mv.to + (mv.promotion || '');
    if (mv.san.includes('#')) return 'best';
    const drop = winPct(bestScore) - winPct(afterScore);
    const kind = (uci === bestUci || drop < 1) ? 'best' : drop < 2.5 ? 'excellent' : drop < 5 ? 'good' : drop < 10 ? 'inaccuracy' : drop < 15 ? 'mistake' : 'blunder';
    if ((kind === 'best' || kind === 'excellent') && mv.piece !== 'p' && afterScore > -60 && (bestScore < 700 || afterScore > MATE - 1000) && sacrificed(fenAfter, mv)) return 'brilliant';
    return kind;
  }

  return { Engine, BOTS, evaluate, hash, setup, MATE, classifyMove, winPct };
});

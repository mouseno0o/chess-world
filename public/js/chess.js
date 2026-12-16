/*
 * Chess World — rules engine (shared by browser, web worker and Node server).
 * 0x88 board representation. Full rules: castling, en passant, promotion,
 * check / checkmate / stalemate, threefold repetition, 50-move rule,
 * insufficient material, SAN + UCI move input/output, FEN and PGN.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ChessCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const WHITE = 0, BLACK = 1;
  const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
  const PIECE_CHARS = ' PNBRQK  pnbrqk';
  const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  const F_CAPTURE = 1, F_EP = 2, F_KCASTLE = 4, F_QCASTLE = 8, F_DOUBLE = 16, F_PROMO = 32;
  const C_WK = 1, C_WQ = 2, C_BK = 4, C_BQ = 8;

  const KNIGHT_OFFS = [-33, -31, -18, -14, 14, 18, 31, 33];
  const BISHOP_OFFS = [-17, -15, 15, 17];
  const ROOK_OFFS = [-16, 1, 16, -1];
  const KING_OFFS = [-17, -16, -15, -1, 1, 15, 16, 17];

  const CASTLE_MASK = new Array(128).fill(0);
  CASTLE_MASK[112] = C_WQ; CASTLE_MASK[119] = C_WK; CASTLE_MASK[116] = C_WK | C_WQ;
  CASTLE_MASK[0] = C_BQ; CASTLE_MASK[7] = C_BK; CASTLE_MASK[4] = C_BK | C_BQ;

  function sqName(sq) { return 'abcdefgh'[sq & 7] + (8 - (sq >> 4)); }
  function parseSq(name) {
    if (typeof name !== 'string' || name.length !== 2) return -1;
    const f = name.charCodeAt(0) - 97, r = 8 - (name.charCodeAt(1) - 48);
    if (f < 0 || f > 7 || r < 0 || r > 7) return -1;
    return r * 16 + f;
  }
  function typeChar(t) { return ' pnbrqk'[t]; }
  function charType(c) { return ' pnbrqk'.indexOf(c.toLowerCase()); }

  class Chess {
    constructor(fen) { this.load(fen || START_FEN); }

    clear() {
      this.board = new Array(128).fill(0);
      this.turn = WHITE;
      this.castling = 0;
      this.ep = -1;
      this.half = 0;
      this.full = 1;
      this.kings = [-1, -1];
      this._stack = [];
      this._history = [];
      this._keys = [];
    }

    load(fen) {
      const parts = String(fen).trim().split(/\s+/);
      if (parts.length < 4) throw new Error('Invalid FEN');
      this.clear();
      const rows = parts[0].split('/');
      if (rows.length !== 8) throw new Error('Invalid FEN board');
      for (let r = 0; r < 8; r++) {
        let f = 0;
        for (const ch of rows[r]) {
          if (/[1-8]/.test(ch)) { f += +ch; continue; }
          const idx = PIECE_CHARS.indexOf(ch);
          if (idx < 1 || ch === ' ') throw new Error('Invalid FEN piece');
          if (f > 7) throw new Error('Invalid FEN row');
          const sq = r * 16 + f;
          this.board[sq] = idx;
          if ((idx & 7) === KING) this.kings[idx >> 3] = sq;
          f++;
        }
        if (f !== 8) throw new Error('Invalid FEN row length');
      }
      if (this.kings[0] < 0 || this.kings[1] < 0) throw new Error('FEN needs both kings');
      this.turn = parts[1] === 'b' ? BLACK : WHITE;
      const c = parts[2];
      if (c.includes('K') && this.board[116] === KING && this.board[119] === ROOK) this.castling |= C_WK;
      if (c.includes('Q') && this.board[116] === KING && this.board[112] === ROOK) this.castling |= C_WQ;
      if (c.includes('k') && this.board[4] === (KING | 8) && this.board[7] === (ROOK | 8)) this.castling |= C_BK;
      if (c.includes('q') && this.board[4] === (KING | 8) && this.board[0] === (ROOK | 8)) this.castling |= C_BQ;
      this.ep = parts[3] === '-' ? -1 : parseSq(parts[3]);
      this.half = parseInt(parts[4] || '0', 10) || 0;
      this.full = parseInt(parts[5] || '1', 10) || 1;
      this.startFen = this.fen();
      this._keys = [this._key()];
      return this;
    }

    reset() { return this.load(START_FEN); }

    fen() {
      let s = '';
      for (let r = 0; r < 8; r++) {
        let empty = 0;
        for (let f = 0; f < 8; f++) {
          const p = this.board[r * 16 + f];
          if (!p) { empty++; continue; }
          if (empty) { s += empty; empty = 0; }
          s += PIECE_CHARS[p];
        }
        if (empty) s += empty;
        if (r < 7) s += '/';
      }
      let c = '';
      if (this.castling & C_WK) c += 'K';
      if (this.castling & C_WQ) c += 'Q';
      if (this.castling & C_BK) c += 'k';
      if (this.castling & C_BQ) c += 'q';
      return `${s} ${this.turn ? 'b' : 'w'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'} ${this.half} ${this.full}`;
    }

    _key() { return this.fen().split(' ').slice(0, 4).join(' '); }

    get(square) {
      const sq = parseSq(square);
      if (sq < 0) return null;
      const p = this.board[sq];
      if (!p) return null;
      return { type: typeChar(p & 7), color: p >> 3 ? 'b' : 'w' };
    }

    /** 8x8 array (rank 8 first) of {type,color,square} or null */
    boardArray() {
      const out = [];
      for (let r = 0; r < 8; r++) {
        const row = [];
        for (let f = 0; f < 8; f++) {
          const sq = r * 16 + f, p = this.board[sq];
          row.push(p ? { type: typeChar(p & 7), color: p >> 3 ? 'b' : 'w', square: sqName(sq) } : null);
        }
        out.push(row);
      }
      return out;
    }

    turnColor() { return this.turn ? 'b' : 'w'; }

    _attacked(sq, by) {
      const b = this.board;
      // pawns
      if (by === WHITE) {
        let s = sq + 15; if (!(s & 0x88) && b[s] === PAWN) return true;
        s = sq + 17; if (!(s & 0x88) && b[s] === PAWN) return true;
      } else {
        let s = sq - 15; if (!(s & 0x88) && b[s] === (PAWN | 8)) return true;
        s = sq - 17; if (!(s & 0x88) && b[s] === (PAWN | 8)) return true;
      }
      const cb = by << 3;
      for (let i = 0; i < 8; i++) {
        const s = sq + KNIGHT_OFFS[i];
        if (!(s & 0x88) && b[s] === (KNIGHT | cb)) return true;
      }
      for (let i = 0; i < 8; i++) {
        const s = sq + KING_OFFS[i];
        if (!(s & 0x88) && b[s] === (KING | cb)) return true;
      }
      for (let i = 0; i < 4; i++) {
        const d = BISHOP_OFFS[i];
        let s = sq + d;
        while (!(s & 0x88)) {
          const p = b[s];
          if (p) { if (p === (BISHOP | cb) || p === (QUEEN | cb)) return true; break; }
          s += d;
        }
      }
      for (let i = 0; i < 4; i++) {
        const d = ROOK_OFFS[i];
        let s = sq + d;
        while (!(s & 0x88)) {
          const p = b[s];
          if (p) { if (p === (ROOK | cb) || p === (QUEEN | cb)) return true; break; }
          s += d;
        }
      }
      return false;
    }

    inCheck(color) {
      const c = color === undefined ? this.turn : (color === 'b' || color === BLACK ? BLACK : WHITE);
      return this._attacked(this.kings[c], c ^ 1);
    }

    _gen(capturesOnly) {
      const moves = [], b = this.board, us = this.turn, them = us ^ 1;
      const add = (from, to, piece, captured, flags) => {
        if ((piece & 7) === PAWN && ((to >> 4) === 0 || (to >> 4) === 7)) {
          for (const pr of [QUEEN, ROOK, BISHOP, KNIGHT])
            moves.push({ from, to, piece, captured, promotion: pr, flags: flags | F_PROMO });
        } else moves.push({ from, to, piece, captured, promotion: 0, flags });
      };
      for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq];
        if (!p || (p >> 3) !== us) continue;
        const t = p & 7;
        if (t === PAWN) {
          const dir = us === WHITE ? -16 : 16;
          const startRank = us === WHITE ? 6 : 1, promoRank = us === WHITE ? 0 : 7;
          const one = sq + dir;
          if (!(one & 0x88) && !b[one]) {
            if (!capturesOnly || (one >> 4) === promoRank) {
              add(sq, one, p, 0, 0);
              if (!capturesOnly && (sq >> 4) === startRank && !b[one + dir])
                moves.push({ from: sq, to: one + dir, piece: p, captured: 0, promotion: 0, flags: F_DOUBLE });
            }
          }
          for (let k = 0; k < 2; k++) {
            const to = sq + dir + (k ? 1 : -1);
            if (to & 0x88) continue;
            const tp = b[to];
            if (tp && (tp >> 3) === them) add(sq, to, p, tp, F_CAPTURE);
            else if (to === this.ep) moves.push({ from: sq, to, piece: p, captured: PAWN | (them << 3), promotion: 0, flags: F_CAPTURE | F_EP });
          }
        } else if (t === KNIGHT || t === KING) {
          const offs = t === KNIGHT ? KNIGHT_OFFS : KING_OFFS;
          for (let i = 0; i < 8; i++) {
            const to = sq + offs[i];
            if (to & 0x88) continue;
            const tp = b[to];
            if (!tp) { if (!capturesOnly) moves.push({ from: sq, to, piece: p, captured: 0, promotion: 0, flags: 0 }); }
            else if ((tp >> 3) === them) moves.push({ from: sq, to, piece: p, captured: tp, promotion: 0, flags: F_CAPTURE });
          }
        } else {
          const offs = t === BISHOP ? BISHOP_OFFS : t === ROOK ? ROOK_OFFS : KING_OFFS;
          for (let i = 0; i < offs.length; i++) {
            const d = offs[i];
            let to = sq + d;
            while (!(to & 0x88)) {
              const tp = b[to];
              if (!tp) { if (!capturesOnly) moves.push({ from: sq, to, piece: p, captured: 0, promotion: 0, flags: 0 }); }
              else { if ((tp >> 3) === them) moves.push({ from: sq, to, piece: p, captured: tp, promotion: 0, flags: F_CAPTURE }); break; }
              to += d;
            }
          }
        }
      }
      if (!capturesOnly) {
        const k = this.kings[us];
        if (us === WHITE && k === 116) {
          if ((this.castling & C_WK) && !b[117] && !b[118] && b[119] === ROOK &&
            !this._attacked(116, them) && !this._attacked(117, them) && !this._attacked(118, them))
            moves.push({ from: 116, to: 118, piece: KING, captured: 0, promotion: 0, flags: F_KCASTLE });
          if ((this.castling & C_WQ) && !b[115] && !b[114] && !b[113] && b[112] === ROOK &&
            !this._attacked(116, them) && !this._attacked(115, them) && !this._attacked(114, them))
            moves.push({ from: 116, to: 114, piece: KING, captured: 0, promotion: 0, flags: F_QCASTLE });
        } else if (us === BLACK && k === 4) {
          if ((this.castling & C_BK) && !b[5] && !b[6] && b[7] === (ROOK | 8) &&
            !this._attacked(4, them) && !this._attacked(5, them) && !this._attacked(6, them))
            moves.push({ from: 4, to: 6, piece: KING | 8, captured: 0, promotion: 0, flags: F_KCASTLE });
          if ((this.castling & C_BQ) && !b[3] && !b[2] && !b[1] && b[0] === (ROOK | 8) &&
            !this._attacked(4, them) && !this._attacked(3, them) && !this._attacked(2, them))
            moves.push({ from: 4, to: 2, piece: KING | 8, captured: 0, promotion: 0, flags: F_QCASTLE });
        }
      }
      return moves;
    }

    _make(m) {
      const b = this.board, us = this.turn;
      this._stack.push({ m, castling: this.castling, ep: this.ep, half: this.half });
      b[m.to] = m.promotion ? (m.promotion | (us << 3)) : m.piece;
      b[m.from] = 0;
      if (m.flags & F_EP) b[m.to + (us === WHITE ? 16 : -16)] = 0;
      else if (m.flags & F_KCASTLE) { b[m.to - 1] = b[m.to + 1]; b[m.to + 1] = 0; }
      else if (m.flags & F_QCASTLE) { b[m.to + 1] = b[m.to - 2]; b[m.to - 2] = 0; }
      if ((m.piece & 7) === KING) this.kings[us] = m.to;
      this.castling &= ~(CASTLE_MASK[m.from] | CASTLE_MASK[m.to]);
      this.ep = -1;
      if (m.flags & F_DOUBLE) {
        const enemyPawn = PAWN | ((us ^ 1) << 3);
        const l = m.to - 1, r = m.to + 1;
        if ((!(l & 0x88) && b[l] === enemyPawn) || (!(r & 0x88) && b[r] === enemyPawn))
          this.ep = (m.from + m.to) >> 1;
      }
      if ((m.piece & 7) === PAWN || m.captured) this.half = 0; else this.half++;
      if (us === BLACK) this.full++;
      this.turn = us ^ 1;
    }

    _unmake() {
      const st = this._stack.pop();
      if (!st) return;
      const m = st.m, b = this.board;
      this.turn ^= 1;
      const us = this.turn;
      b[m.from] = m.piece;
      if (m.flags & F_EP) { b[m.to] = 0; b[m.to + (us === WHITE ? 16 : -16)] = m.captured; }
      else b[m.to] = m.captured;
      if (m.flags & F_KCASTLE) { b[m.to + 1] = b[m.to - 1]; b[m.to - 1] = 0; }
      else if (m.flags & F_QCASTLE) { b[m.to - 2] = b[m.to + 1]; b[m.to + 1] = 0; }
      if ((m.piece & 7) === KING) this.kings[us] = m.from;
      this.castling = st.castling; this.ep = st.ep; this.half = st.half;
      if (us === BLACK) this.full--;
    }

    _legal() {
      const out = [], us = this.turn;
      const ms = this._gen(false);
      for (const m of ms) {
        this._make(m);
        if (!this._attacked(this.kings[us], us ^ 1)) out.push(m);
        this._unmake();
      }
      return out;
    }

    _uci(m) { return sqName(m.from) + sqName(m.to) + (m.promotion ? typeChar(m.promotion) : ''); }

    _san(m, legal) {
      let san;
      if (m.flags & F_KCASTLE) san = 'O-O';
      else if (m.flags & F_QCASTLE) san = 'O-O-O';
      else {
        const t = m.piece & 7;
        const to = sqName(m.to);
        if (t === PAWN) {
          san = (m.captured ? sqName(m.from)[0] + 'x' : '') + to;
          if (m.promotion) san += '=' + typeChar(m.promotion).toUpperCase();
        } else {
          let dis = '';
          const others = legal.filter(o => o.piece === m.piece && o.to === m.to && o.from !== m.from);
          if (others.length) {
            const sameFile = others.some(o => (o.from & 7) === (m.from & 7));
            const sameRank = others.some(o => (o.from >> 4) === (m.from >> 4));
            if (!sameFile) dis = sqName(m.from)[0];
            else if (!sameRank) dis = sqName(m.from)[1];
            else dis = sqName(m.from);
          }
          san = typeChar(t).toUpperCase() + dis + (m.captured ? 'x' : '') + to;
        }
      }
      this._make(m);
      if (this.inCheck()) san += this._legal().length ? '+' : '#';
      this._unmake();
      return san;
    }

    _verbose(m, legal) {
      let flags = '';
      if (m.flags & F_EP) flags += 'e'; else if (m.captured) flags += 'c';
      if (m.flags & F_KCASTLE) flags += 'k';
      if (m.flags & F_QCASTLE) flags += 'q';
      if (m.flags & F_DOUBLE) flags += 'b';
      if (m.flags & F_PROMO) flags += 'p';
      if (!flags) flags = 'n';
      return {
        color: (m.piece >> 3) ? 'b' : 'w',
        from: sqName(m.from), to: sqName(m.to),
        piece: typeChar(m.piece & 7),
        captured: m.captured ? typeChar(m.captured & 7) : undefined,
        promotion: m.promotion ? typeChar(m.promotion) : undefined,
        flags, san: this._san(m, legal), uci: this._uci(m),
      };
    }

    /** Legal moves. opts: {square:'e2', verbose:true} */
    moves(opts) {
      opts = opts || {};
      let legal = this._legal();
      const all = legal;
      if (opts.square) { const sq = parseSq(opts.square); legal = legal.filter(m => m.from === sq); }
      if (opts.verbose) return legal.map(m => this._verbose(m, all));
      return legal.map(m => this._san(m, all));
    }

    _findMove(input) {
      const legal = this._legal();
      if (typeof input === 'string') {
        const s = input.trim();
        const uci = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/i.exec(s);
        if (uci) {
          const from = parseSq(uci[1].toLowerCase()), to = parseSq(uci[2].toLowerCase());
          const pr = uci[3] ? charType(uci[3]) : 0;
          const m = legal.find(m => m.from === from && m.to === to && (m.promotion === pr || (!pr && m.promotion === QUEEN)));
          if (m) return { m, legal };
        }
        const clean = x => x.replace(/[+#!?]/g, '').replace(/0/g, 'O').replace(/=/g, '');
        const target = clean(s);
        for (const m of legal) if (clean(this._san(m, legal)) === target) return { m, legal };
        return null;
      }
      if (input && input.from && input.to) {
        const from = parseSq(input.from), to = parseSq(input.to);
        const pr = input.promotion ? charType(input.promotion) : QUEEN;
        const m = legal.find(m => m.from === from && m.to === to && (!m.promotion || m.promotion === pr));
        return m ? { m, legal } : null;
      }
      return null;
    }

    /** Make a move from SAN ("Nf3"), UCI ("g1f3", "e7e8q") or {from,to,promotion}. Returns verbose move or null. */
    move(input) {
      const found = this._findMove(input);
      if (!found) return null;
      const v = this._verbose(found.m, found.legal);
      this._make(found.m);
      this._history.push(v);
      this._keys.push(this._key());
      return v;
    }

    undo() {
      if (!this._history.length) return null;
      this._unmake();
      this._keys.pop();
      return this._history.pop();
    }

    history(opts) { return opts && opts.verbose ? this._history.slice() : this._history.map(h => h.san); }

    isCheck() { return this.inCheck(); }
    isCheckmate() { return this.inCheck() && this._legal().length === 0; }
    isStalemate() { return !this.inCheck() && this._legal().length === 0; }
    isInsufficientMaterial() {
      const minors = [], b = this.board;
      for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq]; if (!p) continue;
        const t = p & 7;
        if (t === KING) continue;
        if (t === PAWN || t === ROOK || t === QUEEN) return false;
        minors.push({ t, c: p >> 3, color: ((sq >> 4) + (sq & 7)) & 1 });
      }
      if (minors.length <= 1) return true;
      if (minors.every(m => m.t === BISHOP)) return minors.every(m => m.color === minors[0].color);
      return false;
    }
    isThreefold() {
      const k = this._keys[this._keys.length - 1];
      let n = 0;
      for (const x of this._keys) if (x === k) n++;
      return n >= 3;
    }
    isFiftyMove() { return this.half >= 100; }
    isDraw() { return this.isStalemate() || this.isInsufficientMaterial() || this.isThreefold() || this.isFiftyMove(); }
    isGameOver() { return this._legal().length === 0 || this.isInsufficientMaterial() || this.isThreefold() || this.isFiftyMove(); }

    /** {over, result:'1-0'|'0-1'|'1/2-1/2', reason} */
    outcome() {
      const noMoves = this._legal().length === 0;
      if (noMoves && this.inCheck()) return { over: true, result: this.turn === WHITE ? '0-1' : '1-0', reason: 'checkmate', winner: this.turn === WHITE ? 'b' : 'w' };
      if (noMoves) return { over: true, result: '1/2-1/2', reason: 'stalemate' };
      if (this.isInsufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'insufficient material' };
      if (this.isThreefold()) return { over: true, result: '1/2-1/2', reason: 'threefold repetition' };
      if (this.isFiftyMove()) return { over: true, result: '1/2-1/2', reason: '50-move rule' };
      return { over: false };
    }

    /** true if the given color still has mating material (used for timeouts) */
    hasMatingMaterial(color) {
      const c = color === 'b' ? BLACK : WHITE, b = this.board;
      let minors = 0;
      for (let sq = 0; sq < 128; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq]; if (!p || (p >> 3) !== c) continue;
        const t = p & 7;
        if (t === PAWN || t === ROOK || t === QUEEN) return true;
        if (t === KNIGHT || t === BISHOP) minors++;
      }
      return minors >= 2;
    }

    pgn(headers) {
      headers = headers || {};
      let out = '';
      for (const k of Object.keys(headers)) out += `[${k} "${String(headers[k]).replace(/"/g, "'")}"]\n`;
      if (this.startFen !== START_FEN) out += `[SetUp "1"]\n[FEN "${this.startFen}"]\n`;
      if (out) out += '\n';
      const tmp = new Chess(this.startFen);
      let line = '';
      this._history.forEach((h, i) => {
        if (tmp.turn === WHITE) line += tmp.full + '. ';
        else if (i === 0) line += tmp.full + '... ';
        line += h.san + ' ';
        tmp.move(h.uci);
      });
      return out + line.trim() + (headers.Result ? ' ' + headers.Result : '');
    }

    ascii() {
      let s = '';
      for (let r = 0; r < 8; r++) {
        s += (8 - r) + ' ';
        for (let f = 0; f < 8; f++) s += (PIECE_CHARS[this.board[r * 16 + f]].trim() || '.') + ' ';
        s += '\n';
      }
      return s + '  a b c d e f g h\n';
    }

    perft(depth) {
      if (depth === 0) return 1;
      const us = this.turn;
      let n = 0;
      for (const m of this._gen(false)) {
        this._make(m);
        if (!this._attacked(this.kings[us], us ^ 1)) n += depth === 1 ? 1 : this.perft(depth - 1);
        this._unmake();
      }
      return n;
    }
  }

  return {
    Chess, START_FEN, sqName, parseSq,
    WHITE, BLACK, PAWN, KNIGHT, BISHOP, ROOK, QUEEN, KING,
    F_CAPTURE, F_EP, F_KCASTLE, F_QCASTLE, F_DOUBLE, F_PROMO,
  };
});

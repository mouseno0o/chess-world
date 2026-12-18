/*
 * Chess World — interactive board. Works with mouse, touch and pen
 * (pointer events): drag-and-drop or tap-tap moves, animated piece moves,
 * legal-move hints, promotion picker, arrows and square markers.
 */
(function (root) {
  'use strict';
  const FILES = 'abcdefgh';

  function parseFenBoard(fen) {
    const map = {};
    const rows = fen.split(' ')[0].split('/');
    for (let r = 0; r < 8; r++) {
      let f = 0;
      for (const ch of rows[r]) {
        if (/\d/.test(ch)) { f += +ch; continue; }
        const color = ch === ch.toUpperCase() ? 'w' : 'b';
        map[FILES[f] + (8 - r)] = color + ch.toLowerCase();
        f++;
      }
    }
    return map;
  }

  class Board {
    constructor(el, opts) {
      this.el = el;
      this.opts = Object.assign({ orientation: 'w', skin: 'classic', theme: 'meadow', coords: true, showDests: true, autoQueen: false, animate: true }, opts || {});
      this.orientation = this.opts.orientation;
      this.pieces = {};      // square -> 'wp'
      this.els = {};         // square -> element
      this.selected = null;
      this.lastMove = null;
      this.checkSq = null;
      this.marks = {};       // square -> class
      this.arrows = [];
      this._build();
    }

    _build() {
      const el = this.el;
      el.classList.add('cw-board');
      el.innerHTML = '<div class="cwb-squares"></div><div class="cwb-pieces"></div><svg class="cwb-arrows" viewBox="0 0 8 8"></svg><div class="cwb-promo" hidden></div>';
      this.sqLayer = el.querySelector('.cwb-squares');
      this.pcLayer = el.querySelector('.cwb-pieces');
      this.arrowLayer = el.querySelector('.cwb-arrows');
      this.promoEl = el.querySelector('.cwb-promo');
      this.sqEls = {};
      for (let i = 0; i < 64; i++) {
        const d = document.createElement('div');
        d.className = 'cwb-sq';
        this.sqLayer.appendChild(d);
      }
      this._layoutSquares();
      this.setTheme(this.opts.theme);
      el.addEventListener('pointerdown', e => this._down(e));
      el.addEventListener('pointermove', e => this._move(e));
      el.addEventListener('pointerup', e => this._up(e));
      el.addEventListener('pointercancel', () => this._cancelDrag());
      el.addEventListener('contextmenu', e => e.preventDefault());
    }

    _layoutSquares() {
      const sqs = this.sqLayer.children;
      this.sqEls = {};
      for (let row = 0; row < 8; row++) {
        for (let col = 0; col < 8; col++) {
          const d = sqs[row * 8 + col];
          const f = this.orientation === 'w' ? col : 7 - col;
          const r = this.orientation === 'w' ? 7 - row : row; // 0 = rank 1
          const sq = FILES[f] + (r + 1);
          d.dataset.sq = sq;
          d.className = 'cwb-sq ' + ((f + r) % 2 ? 'light' : 'dark');
          let html = '';
          if (this.opts.coords) {
            if (col === 0) html += `<span class="cwb-rank">${r + 1}</span>`;
            if (row === 7) html += `<span class="cwb-file">${FILES[f]}</span>`;
          }
          d.innerHTML = html;
          this.sqEls[sq] = d;
        }
      }
      this._paintSquares();
    }

    _xy(sq) {
      const f = FILES.indexOf(sq[0]), r = +sq[1] - 1;
      return this.orientation === 'w' ? [f, 7 - r] : [7 - f, r];
    }

    _sqAt(clientX, clientY) {
      const rect = this.el.getBoundingClientRect();
      const col = Math.floor((clientX - rect.left) / rect.width * 8);
      const row = Math.floor((clientY - rect.top) / rect.height * 8);
      if (col < 0 || col > 7 || row < 0 || row > 7) return null;
      const f = this.orientation === 'w' ? col : 7 - col;
      const r = this.orientation === 'w' ? 7 - row : row;
      return FILES[f] + (r + 1);
    }

    _place(el, sq) {
      const [x, y] = this._xy(sq);
      el.style.transform = `translate(${x * 100}%, ${y * 100}%)`;
    }

    _pieceEl(code) {
      const d = document.createElement('div');
      d.className = 'cwb-piece';
      d.dataset.piece = code;
      d.style.backgroundImage = `url("${root.Pieces.pieceUrl(this.opts.skin, code[0], code[1])}")`;
      return d;
    }

    setSkin(skin) {
      this.opts.skin = skin;
      for (const sq in this.els) {
        const code = this.els[sq].dataset.piece;
        this.els[sq].style.backgroundImage = `url("${root.Pieces.pieceUrl(skin, code[0], code[1])}")`;
      }
    }

    setTheme(id) {
      this.opts.theme = id;
      const t = root.Pieces.BOARDS.find(b => b.id === id) || root.Pieces.BOARDS[0];
      this.el.style.setProperty('--sq-light', t.light);
      this.el.style.setProperty('--sq-dark', t.dark);
    }

    setOrientation(o) {
      if (o === this.orientation) return;
      this.orientation = o;
      this._layoutSquares();
      for (const sq in this.els) { this.els[sq].classList.add('no-anim'); this._place(this.els[sq], sq); }
      requestAnimationFrame(() => { for (const sq in this.els) this.els[sq].classList.remove('no-anim'); });
      this._drawArrows();
      this._hidePromo();
    }
    flip() { this.setOrientation(this.orientation === 'w' ? 'b' : 'w'); }

    /** opts: {lastMove:[from,to], check:'e1'|null, animate} */
    setPosition(fen, opts) {
      opts = opts || {};
      const next = parseFenBoard(fen);
      const animate = opts.animate !== false && this.opts.animate;
      const keep = {};
      const oldEls = Object.assign({}, this.els);
      const newEls = {};
      // 1. unchanged squares
      for (const sq in next) {
        if (oldEls[sq] && oldEls[sq].dataset.piece === next[sq]) { newEls[sq] = oldEls[sq]; delete oldEls[sq]; keep[sq] = 1; }
      }
      // 2. moved pieces: match by code, prefer last-move origin, then nearest
      const pending = Object.keys(next).filter(sq => !keep[sq]);
      const from = opts.lastMove ? opts.lastMove[0] : null;
      for (const sq of pending) {
        const code = next[sq];
        let best = null, bestD = 99;
        for (const osq in oldEls) {
          if (oldEls[osq].dataset.piece !== code) continue;
          let d = osq === from ? -1 : Math.abs(osq.charCodeAt(0) - sq.charCodeAt(0)) + Math.abs(+osq[1] - +sq[1]);
          if (d < bestD) { bestD = d; best = osq; }
        }
        let el;
        if (best !== null && (animate || true)) { el = oldEls[best]; delete oldEls[best]; }
        else { el = this._pieceEl(code); el.classList.add('no-anim'); this.pcLayer.appendChild(el); }
        if (!animate) el.classList.add('no-anim');
        this._place(el, sq);
        newEls[sq] = el;
      }
      // 3. captured / removed pieces (with a kill animation when it was a capture and the option is on)
      for (const osq in oldEls) {
        const el = oldEls[osq];
        const lm = opts.lastMove;
        if (animate && this.opts.killFx && lm && next[lm[1]] && next[lm[1]][0] !== el.dataset.piece[0]) this._kill(el, osq, lm, next[lm[1]][1]);
        else if (animate) { el.classList.add('fade'); setTimeout(() => el.remove(), 220); } else el.remove();
      }
      this.els = newEls;
      this.pieces = next;
      requestAnimationFrame(() => { for (const sq in newEls) newEls[sq].classList.remove('no-anim'); });
      this.lastMove = opts.lastMove || null;
      this.checkSq = opts.check || null;
      if (!opts.keepSelection) this.selected = null;
      this._paintSquares();
    }

    // ---------------------------------------------------------- kill animations (Universe perk)
    /** The capturing piece attacks: pawns shoot, knights stomp, bishops slash, rooks smash, queens strike with lightning, kings punch. */
    _kill(victim, vsq, lastMove, attacker) {
      if (!this.fxLayer) {
        this.fxLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.fxLayer.setAttribute('class', 'cwb-fx'); this.fxLayer.setAttribute('viewBox', '0 0 8 8');
        this.el.appendChild(this.fxLayer);
      }
      const NS = 'http://www.w3.org/2000/svg', fx = this.fxLayer;
      const mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); fx.appendChild(e); return e; };
      const later = (ms, fn) => setTimeout(fn, ms);
      const gone = (e, ms) => setTimeout(() => e.remove(), ms);
      const [fx0, fy0] = this._xy(lastMove[0]), [vx0, vy0] = this._xy(vsq);
      const ax = fx0 + 0.5, ay = fy0 + 0.5, vx = vx0 + 0.5, vy = vy0 + 0.5;
      const dx = vx - ax, dy = vy - ay, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      const hitColor = { p: '#ffd34d', n: '#c9a26b', b: '#bfe8ff', r: '#ff9d4d', q: '#b98cff', k: '#ffd700' }[attacker] || '#fff';
      const burst = (n, color, spread, ms) => {
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2, d = spread * (0.5 + Math.random() * 0.7);
          const c = mk('circle', { cx: vx, cy: vy, r: 0.05 + Math.random() * 0.05, fill: color });
          c.animate([{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${Math.cos(a) * d}px,${Math.sin(a) * d}px)`, opacity: 0 }], { duration: ms, easing: 'cubic-bezier(.2,.7,.4,1)', fill: 'forwards' });
          gone(c, ms);
        }
      };
      const ring = (color, r1, ms, w) => {
        const c = mk('circle', { cx: vx, cy: vy, r: 0.1, fill: 'none', stroke: color, 'stroke-width': w || 0.08 });
        c.animate([{ r: 0.1, opacity: 1 }, { r: r1, opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' });
        gone(c, ms);
      };
      // how the victim goes down
      const die = (kind, delay) => later(delay, () => {
        victim.classList.add('no-anim', 'killed', 'kill-' + kind);
        victim.style.setProperty('--kx', (ux * 40).toFixed(0) + '%'); victim.style.setProperty('--ky', (uy * 40).toFixed(0) + '%');
        setTimeout(() => victim.remove(), 700);
      });
      victim.style.zIndex = 3;
      let hitAt = 160;
      if (attacker === 'p') {
        // muzzle flash, then a bullet from the pawn's square
        const flash = mk('circle', { cx: ax + ux * 0.3, cy: ay + uy * 0.3, r: 0.22, fill: '#fff3b0' });
        flash.animate([{ opacity: 1, r: 0.05 }, { opacity: 0, r: 0.3 }], { duration: 160, fill: 'forwards' }); gone(flash, 160);
        const b = mk('line', { x1: ax, y1: ay, x2: ax + ux * 0.4, y2: ay + uy * 0.4, stroke: '#ffe27a', 'stroke-width': 0.13, 'stroke-linecap': 'round', filter: 'drop-shadow(0 0 .06px #ff9d00)' });
        b.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${dx - ux * 0.4}px,${dy - uy * 0.4}px)` }], { duration: 140, easing: 'linear', fill: 'forwards' }); gone(b, 130);
        hitAt = 140; die('shot', hitAt); later(hitAt, () => { burst(10, '#ffb347', 0.6, 420); ring('#fff3b0', 0.45, 260, 0.06); });
      } else if (attacker === 'n') {
        hitAt = 190; die('stomp', hitAt);
        later(hitAt, () => { ring('#e6cfa6', 0.7, 420, 0.12); ring('#fff', 0.45, 300, 0.05); burst(14, '#c9a26b', 0.7, 520); this._shake(90); });
      } else if (attacker === 'b') {
        hitAt = 170; die('slash', hitAt);
        later(hitAt, () => {
          for (const [k, off] of [[0, 0], [1, 0.16]]) {
            const l = mk('line', { x1: vx - 0.45, y1: vy - 0.45 + off, x2: vx + 0.45, y2: vy + 0.45 + off, stroke: '#eaf7ff', 'stroke-width': 0.07, 'stroke-linecap': 'round', 'stroke-dasharray': 1.3, 'stroke-dashoffset': 1.3 });
            l.animate([{ strokeDashoffset: 1.3, opacity: 1 }, { strokeDashoffset: 0, opacity: 1, offset: 0.5 }, { strokeDashoffset: 0, opacity: 0 }], { duration: 380, delay: k * 90, fill: 'forwards' });
            gone(l, 480 + k * 90);
          }
          burst(8, '#bfe8ff', 0.5, 400);
        });
      } else if (attacker === 'r') {
        hitAt = 200; die('smash', hitAt);
        later(hitAt, () => {
          for (let i = 0; i < 5; i++) {
            const a = i / 5 * Math.PI * 2 + Math.random() * 0.4;
            const l = mk('path', { d: `M${vx} ${vy} L${vx + Math.cos(a) * 0.25} ${vy + Math.sin(a) * 0.22} L${vx + Math.cos(a + 0.2) * 0.48} ${vy + Math.sin(a + 0.2) * 0.46}`, stroke: '#3a2a1a', 'stroke-width': 0.04, fill: 'none', opacity: 0.8 });
            l.animate([{ opacity: 0.85 }, { opacity: 0 }], { duration: 700, delay: 200, fill: 'forwards' }); gone(l, 900);
          }
          ring('#ff9d4d', 0.6, 380, 0.1); burst(16, '#8d6e4f', 0.75, 560); this._shake(140);
        });
      } else if (attacker === 'q') {
        // lightning from the queen
        const pts = []; const n = 7;
        for (let i = 0; i <= n; i++) { const t = i / n, j = i === 0 || i === n ? 0 : (Math.random() - 0.5) * 0.5; pts.push(`${(ax + dx * t - uy * j).toFixed(2)} ${(ay + dy * t + ux * j).toFixed(2)}`); }
        const bolt = mk('polyline', { points: pts.join(' '), fill: 'none', stroke: '#e6d4ff', 'stroke-width': 0.08, 'stroke-linejoin': 'round', filter: 'drop-shadow(0 0 .08px #b98cff)' });
        const glow = mk('polyline', { points: pts.join(' '), fill: 'none', stroke: '#b98cff', 'stroke-width': 0.22, opacity: 0.45, 'stroke-linejoin': 'round' });
        for (const e of [bolt, glow]) { e.animate([{ opacity: 1 }, { opacity: 0.2 }, { opacity: 1 }, { opacity: 0 }], { duration: 360, fill: 'forwards' }); gone(e, 360); }
        hitAt = 60; die('zap', hitAt); later(hitAt, () => { ring('#d9c2ff', 0.65, 380, 0.08); burst(12, '#b98cff', 0.6, 460); });
      } else {
        hitAt = 170; die('shot', hitAt);
        later(hitAt, () => {
          const star = mk('path', { d: `M${vx} ${vy - 0.42} L${vx + 0.1} ${vy - 0.1} L${vx + 0.42} ${vy} L${vx + 0.1} ${vy + 0.1} L${vx} ${vy + 0.42} L${vx - 0.1} ${vy + 0.1} L${vx - 0.42} ${vy} L${vx - 0.1} ${vy - 0.1}Z`, fill: hitColor });
          star.animate([{ transform: 'scale(.2)', opacity: 1, transformOrigin: `${vx}px ${vy}px` }, { transform: 'scale(1.2)', opacity: 0, transformOrigin: `${vx}px ${vy}px` }], { duration: 380, fill: 'forwards' }); gone(star, 380);
          burst(10, hitColor, 0.6, 450); this._shake(100);
        });
      }
    }
    _shake(ms) {
      if (!this.el.animate) return;
      this.el.animate([{ transform: 'translate(0,0)' }, { transform: 'translate(-3px,2px)' }, { transform: 'translate(3px,-2px)' }, { transform: 'translate(-2px,-1px)' }, { transform: 'translate(0,0)' }], { duration: ms * 2, easing: 'ease-out' });
    }

    setMarks(marks) { this.marks = marks || {}; this._paintSquares(); }

    setArrows(arrows) { this.arrows = arrows || []; this._drawArrows(); }

    /** Small move-quality badge in the corner of a square (sq null = none). */
    setBadge(sq, kind, text) {
      if (!this.badgeEl) { this.badgeEl = document.createElement('div'); this.badgeEl.className = 'cwb-badge-wrap'; this.el.appendChild(this.badgeEl); }
      this.badge = sq ? { sq, kind, text } : null;
      this._placeBadge();
    }
    _placeBadge() {
      if (!this.badgeEl) return;
      const b = this.badge;
      this.badgeEl.hidden = !b;
      if (!b) return;
      this._place(this.badgeEl, b.sq);
      this.badgeEl.innerHTML = `<span class="cwb-badge ck-${b.kind}">${b.text}</span>`;
    }

    _drawArrows() {
      const svg = this.arrowLayer;
      let html = '<defs>';
      const colors = {};
      this.arrows.forEach(a => { colors[a[2] || 'green'] = 1; });
      for (const c in colors) html += `<marker id="ah-${c}" viewBox="0 0 4 4" markerWidth="2.4" markerHeight="2.4" refX="1.2" refY="2" orient="auto"><path d="M0,0 L4,2 L0,4 z" class="arrow-${c}"/></marker>`;
      html += '</defs>';
      for (const [from, to, c] of this.arrows) {
        const [x1, y1] = this._xy(from), [x2, y2] = this._xy(to);
        const cx1 = x1 + 0.5, cy1 = y1 + 0.5, cx2 = x2 + 0.5, cy2 = y2 + 0.5;
        const dx = cx2 - cx1, dy = cy2 - cy1, len = Math.hypot(dx, dy);
        const ex = cx2 - dx / len * 0.42, ey = cy2 - dy / len * 0.42;
        html += `<line x1="${cx1}" y1="${cy1}" x2="${ex}" y2="${ey}" class="arrow-${c || 'green'}" stroke-width="0.17" stroke-linecap="round" marker-end="url(#ah-${c || 'green'})"/>`;
      }
      svg.innerHTML = html;
    }

    _paintSquares() {
      const dests = this.selected ? this._dests(this.selected) : [];
      for (const sq in this.sqEls) {
        const d = this.sqEls[sq];
        const cl = d.classList;
        cl.toggle('last', !!(this.lastMove && (this.lastMove[0] === sq || this.lastMove[1] === sq)));
        cl.toggle('sel', this.selected === sq);
        cl.toggle('check', this.checkSq === sq);
        const isDest = this.opts.showDests && dests.includes(sq);
        cl.toggle('dest', isDest && !this.pieces[sq]);
        cl.toggle('cap', isDest && !!this.pieces[sq]);
        for (const c of ['star', 'good', 'bad', 'hint', 'target']) cl.toggle('mk-' + c, this.marks[sq] === c);
      }
      this._placeBadge();
    }

    _dests(sq) { return this.opts.dests ? (this.opts.dests(sq) || []) : []; }

    _canMove(sq) {
      const code = this.pieces[sq];
      if (!code || !this.opts.movable) return false;
      const who = this.opts.movable();
      return who === 'both' || who === code[0];
    }

    select(sq) { this.selected = sq; this._paintSquares(); }

    _down(e) {
      if (e.button !== undefined && e.button !== 0) return;
      if (!this.promoEl.hidden) return;
      const sq = this._sqAt(e.clientX, e.clientY);
      if (!sq) return;
      if (this.opts.onSquare) this.opts.onSquare(sq);
      if (this.selected && this.selected !== sq && this._dests(this.selected).includes(sq)) {
        this._tryMove(this.selected, sq);
        return;
      }
      if (this._canMove(sq)) {
        e.preventDefault();
        const wasSelected = this.selected === sq;
        this.selected = sq;
        this._paintSquares();
        const rect = this.el.getBoundingClientRect();
        this.drag = { from: sq, el: this.els[sq], x: e.clientX, y: e.clientY, rect, moved: false, wasSelected };
        try { this.el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      } else {
        this.selected = null;
        this._paintSquares();
      }
    }

    _move(e) {
      const d = this.drag;
      if (!d || !d.el) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
      d.moved = true;
      const size = d.rect.width / 8;
      d.el.classList.add('dragging');
      d.el.style.transform = `translate(${e.clientX - d.rect.left - size / 2}px, ${e.clientY - d.rect.top - size / 2}px) scale(1.12)`;
      const over = this._sqAt(e.clientX, e.clientY);
      if (over !== this._hover) {
        if (this._hover && this.sqEls[this._hover]) this.sqEls[this._hover].classList.remove('hover');
        this._hover = over;
        if (over && this.sqEls[over]) this.sqEls[over].classList.add('hover');
      }
    }

    _up(e) {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      if (this._hover && this.sqEls[this._hover]) this.sqEls[this._hover].classList.remove('hover');
      this._hover = null;
      const to = this._sqAt(e.clientX, e.clientY);
      if (d.el) { d.el.classList.remove('dragging'); }
      if (d.moved) {
        if (to && to !== d.from && this._dests(d.from).includes(to)) {
          if (d.el) { d.el.classList.add('no-anim'); this._place(d.el, to); }
          this._tryMove(d.from, to, true);
        } else {
          if (d.el) this._place(d.el, d.from);
        }
      } else if (d.wasSelected && to === d.from) {
        this.selected = null; this._paintSquares();
      }
    }

    _cancelDrag() {
      if (this.drag && this.drag.el) { this.drag.el.classList.remove('dragging'); this._place(this.drag.el, this.drag.from); }
      this.drag = null;
    }

    _tryMove(from, to, dropped) {
      const code = this.pieces[from];
      const isPromo = code && code[1] === 'p' && (to[1] === '8' || to[1] === '1');
      const finish = promo => {
        this.selected = null;
        this._paintSquares();
        if (this.opts.onMove) {
          const ok = this.opts.onMove(from, to, promo);
          if (ok === false && this.els[from]) this._place(this.els[from], from);
        }
      };
      if (isPromo && !this.opts.autoQueen) {
        this._showPromo(code[0], to, promo => {
          if (!promo) { if (this.els[from]) this._place(this.els[from], from); this.selected = null; this._paintSquares(); return; }
          finish(promo);
        });
      } else finish(isPromo ? 'q' : undefined);
    }

    _showPromo(color, sq, cb) {
      const [x, y] = this._xy(sq);
      const down = y === 0;
      const el = this.promoEl;
      el.innerHTML = '';
      ['q', 'n', 'r', 'b'].forEach((t, i) => {
        const b = document.createElement('button');
        b.className = 'cwb-promo-opt';
        b.style.left = (x * 12.5) + '%';
        b.style.top = ((down ? y + i : y - i) * 12.5) + '%';
        b.style.backgroundImage = `url("${root.Pieces.pieceUrl(this.opts.skin, color, t)}")`;
        b.setAttribute('aria-label', 'Promote to ' + { q: 'queen', n: 'knight', r: 'rook', b: 'bishop' }[t]);
        b.addEventListener('pointerdown', ev => { ev.stopPropagation(); ev.preventDefault(); this._hidePromo(); cb(t); });
        el.appendChild(b);
      });
      el.hidden = false;
      el.onpointerdown = ev => { if (ev.target === el) { ev.stopPropagation(); this._hidePromo(); cb(null); } };
    }
    _hidePromo() { this.promoEl.hidden = true; this.promoEl.innerHTML = ''; }

    destroy() { this.el.innerHTML = ''; this.el.className = ''; }
  }

  root.ChessBoard = Board;
})(typeof self !== 'undefined' ? self : this);

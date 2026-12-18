/*
 * Chess World — interactive board. Works with mouse, touch and pen
 * (pointer events): drag-and-drop or tap-tap moves, animated piece moves,
 * legal-move hints, promotion picker, arrows and square markers.
 */
(function (root) {
  'use strict';
  const FILES = 'abcdefgh';
  /** Universe kill themes: a tint over the kill effects (the pieces keep their own colours) */
  const KILL_THEMES = { classic: '', inferno: 'hue-rotate(-25deg) saturate(1.7) brightness(1.05)', frost: 'hue-rotate(170deg) saturate(1.3) brightness(1.15)', void: 'hue-rotate(235deg) saturate(1.6)', toxic: 'hue-rotate(75deg) saturate(1.9)' };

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
      d.style.backgroundImage = `url("${root.Pieces.pieceUrl(this._skinFor(code[0]), code[0], code[1])}")`;
      return d;
    }

    /** a side can show its own skin (a Universe member's animated pieces, seen by their opponent) */
    _skinFor(color) { return (this.opts.skins && this.opts.skins[color]) || this.opts.skin; }
    setSideSkins(skins) { this.opts.skins = skins || null; this.setSkin(this.opts.skin); }
    setSkin(skin) {
      this.opts.skin = skin;
      for (const sq in this.els) {
        const code = this.els[sq].dataset.piece;
        this.els[sq].style.backgroundImage = `url("${root.Pieces.pieceUrl(this._skinFor(code[0]), code[0], code[1])}")`;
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
        if (animate && this.opts.killFx && lm && next[lm[1]] && next[lm[1]][0] !== el.dataset.piece[0]) this._kill(el, osq, lm, next[lm[1]][1], newEls[lm[1]]);
        else if (animate) { el.classList.add('fade'); setTimeout(() => el.remove(), 220); } else el.remove();
      }
      this.els = newEls;
      this.pieces = next;
      const killed = Object.keys(oldEls).length && this.opts.killFx; // a kill animation brings its own effects
      if (animate && !killed && opts.lastMove && this.opts.trails && next[opts.lastMove[1]] && this.opts.trails[next[opts.lastMove[1]][0]]) this._trail(opts.lastMove, next[opts.lastMove[1]][0]);
      requestAnimationFrame(() => { for (const sq in newEls) newEls[sq].classList.remove('no-anim'); });
      this.lastMove = opts.lastMove || null;
      this.checkSq = opts.check || null;
      if (!opts.keepSelection) this.selected = null;
      this._paintSquares();
    }

    // ---------------------------------------------------------- kill animations (Universe perk)
    /** The capturing piece attacks. Ranged attackers stay put and fire, then walk in: pawns shoot,
     * queens strike with lightning. Melee attackers lunge in and hit: knights leap and stomp, bishops
     * slash the victim in two, rooks ram it to pieces, kings punch it off the board. */
    _kill(victim, vsq, lastMove, attacker, atkEl) {
      const reduce = root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduce) { victim.classList.add('fade'); setTimeout(() => victim.remove(), 220); return; }
      if (!this.fxLayer) {
        this.fxLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.fxLayer.setAttribute('class', 'cwb-fx'); this.fxLayer.setAttribute('viewBox', '0 0 8 8');
        this.el.appendChild(this.fxLayer);
      }
      const NS = 'http://www.w3.org/2000/svg', fx = this.fxLayer, self = this;
      const mk = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); fx.appendChild(e); return e; };
      // killFx is { style, theme }: 'epic' is bigger and slower, 'quick' is snappy; the theme tints the effects
      const ko = typeof this.opts.killFx === 'object' ? this.opts.killFx : {};
      const T = ko.style === 'quick' ? 1 : 1.5, Z = ko.style === 'quick' ? 1 : 1.4;
      fx.style.filter = KILL_THEMES[ko.theme] || '';
      const later = (ms, fn) => setTimeout(fn, ms * T);
      const gone = (e, ms) => setTimeout(() => e.remove(), ms * T + 40);
      const ani = (el, frames, o) => { const a = el.animate(frames, o); a.playbackRate = 1 / T; return a; };
      const [fx0, fy0] = this._xy(lastMove[0]), [vx0, vy0] = this._xy(vsq);
      const ax = fx0 + 0.5, ay = fy0 + 0.5, vx = vx0 + 0.5, vy = vy0 + 0.5;
      const dx = vx - ax, dy = vy - ay, len = Math.hypot(dx, dy) || 1, ux = dx / len, uy = dy / len;
      const sound = k => { try { if (root.CW && root.CW.sound) root.CW.sound.play('k-' + k); } catch (e) { /* no sound */ } };
      // --- effects on the fx layer
      const burst = (n, color, spread, ms, o) => {
        o = o || {};
        for (let i = 0, N = Math.round(n * Z); i < N; i++) {
          const a = o.cone ? Math.atan2(uy, ux) + (Math.random() - 0.5) * o.cone : Math.random() * Math.PI * 2;
          const d = spread * (0.6 + Z * 0.4) * (0.45 + Math.random() * 0.75), g = o.gravity || 0;
          const c = mk(o.square ? 'rect' : 'circle', o.square ? { x: vx - 0.05, y: vy - 0.05, width: 0.1, height: 0.1, fill: color } : { cx: vx, cy: vy, r: (o.size || 0.05) * Z * (0.7 + Math.random() * 0.8), fill: color });
          const tx = Math.cos(a) * d, ty = Math.sin(a) * d + (o.up ? -spread * 0.6 : 0);
          ani(c, [{ transform: 'translate(0,0) rotate(0deg)', opacity: 1 }, { transform: `translate(${tx * 0.7}px,${ty * 0.7 + g * 0.3}px) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: 0.55 }, { transform: `translate(${tx}px,${ty + g}px) rotate(${Math.random() * 720}deg)`, opacity: 0 }],
            { duration: ms * (0.75 + Math.random() * 0.5), easing: 'cubic-bezier(.15,.7,.4,1)', fill: 'forwards' });
          gone(c, ms * 1.3);
        }
      };
      const ring = (color, r1, ms, w, x, y) => {
        const c = mk('circle', { cx: x == null ? vx : x, cy: y == null ? vy : y, r: 0.1, fill: 'none', stroke: color, 'stroke-width': w || 0.08 });
        ani(c, [{ r: 0.1, opacity: 1, strokeWidth: w || 0.08 }, { r: r1 * Z, opacity: 0, strokeWidth: 0.01 }], { duration: ms, easing: 'cubic-bezier(.1,.8,.3,1)', fill: 'forwards' });
        gone(c, ms);
      };
      const flashSq = (color, ms) => {
        const r = mk('rect', { x: vx0, y: vy0, width: 1, height: 1, fill: color });
        ani(r, [{ opacity: 0.75 }, { opacity: 0 }], { duration: ms, easing: 'ease-out', fill: 'forwards' }); gone(r, ms);
      };
      const glowDot = (x, y, r, color, ms) => {
        r *= Z; const c = mk('circle', { cx: x, cy: y, r, fill: color, filter: 'blur(.04px)' });
        ani(c, [{ opacity: 1, r: r * 0.3 }, { opacity: 0, r: r * 1.4 }], { duration: ms, easing: 'ease-out', fill: 'forwards' }); gone(c, ms);
      };
      // --- the victim: copies of its element that break apart (its own element is removed)
      const pieceCopy = clip => {
        const c = victim.cloneNode(false);
        c.className = 'cwb-piece no-anim killed';
        c.style.transform = 'none'; c.style.left = vx0 * 12.5 + '%'; c.style.top = vy0 * 12.5 + '%';
        c.style.zIndex = 3;
        if (clip) c.style.clipPath = `polygon(${clip.map(([x, y]) => x + '% ' + y + '%').join(',')})`;
        victim.parentNode.appendChild(c);
        return c;
      };
      const victimGone = () => { victim.remove(); };
      const anim = (el, frames, ms, easing) => { ani(el, frames, { duration: ms, easing: easing || 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' }); setTimeout(() => el.remove(), ms * T + 30); };
      /** shatter into irregular shards flying away from the impact (push = impact direction) */
      const shatter = (cols, rows, power, ms, spinMax) => {
        const jit = () => (Math.random() - 0.5) * (60 / cols);
        const P = [];
        for (let r = 0; r <= rows; r++) { P[r] = []; for (let c = 0; c <= cols; c++) P[r][c] = [c * 100 / cols + (c > 0 && c < cols ? jit() : 0), r * 100 / rows + (r > 0 && r < rows ? jit() : 0)]; }
        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
          const poly = [P[r][c], P[r][c + 1], P[r + 1][c + 1], P[r + 1][c]];
          const cx = (poly[0][0] + poly[2][0]) / 2 - 50, cy = (poly[0][1] + poly[2][1]) / 2 - 50;
          const sh = pieceCopy(poly);
          const ox = cx * 0.03 + ux * 0.8, oy = cy * 0.03 + uy * 0.8; // outwards + along the hit
          const k = power * (0.7 + Math.random() * 0.6);
          anim(sh, [{ translate: '0 0', rotate: '0deg', opacity: 1, filter: 'brightness(2.2)' },
            { translate: `${ox * k * 45}% ${oy * k * 45}%`, rotate: `${(Math.random() - 0.5) * spinMax * 0.5}deg`, opacity: 1, filter: 'brightness(1)', offset: 0.4 },
            { translate: `${ox * k * 90}% ${oy * k * 90 + 60}%`, rotate: `${(Math.random() - 0.5) * spinMax}deg`, opacity: 0, filter: 'brightness(.6)' }], ms);
        }
        victimGone();
      };
      // --- the attacker
      const hold = ms => { // ranged: stay on the origin square, fire, then walk in
        if (!atkEl) return;
        atkEl.classList.add('no-anim'); this._place(atkEl, lastMove[0]);
        later(ms, () => { if (self.els[lastMove[1]] === atkEl && !atkEl.classList.contains('dragging')) { atkEl.classList.remove('no-anim'); self._place(atkEl, lastMove[1]); } });
      };
      // pieces sit on the board through their transform, so attacker motion is keyframed on it directly
      const at = (sq, extra) => { const [x, y] = this._xy(sq); return `translate(${x * 100}%, ${y * 100}%)` + (extra ? ' ' + extra : ''); };
      const [tx0, ty0] = this._xy(lastMove[1]);
      const lunge = (ms, easing, lift) => { // melee: a heavier approach (lift: a leap that peaks at this scale)
        if (!atkEl || !atkEl.animate) return;
        atkEl.classList.add('no-anim'); atkEl.style.zIndex = 4;
        const mid = `translate(${(fx0 + tx0) / 2 * 100}%, ${(fy0 + ty0) / 2 * 100}%)`;
        const frames = lift
          ? [{ transform: at(lastMove[0], 'scale(1)'), filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))' }, { transform: mid + ` scale(${lift})`, filter: 'drop-shadow(0 14px 8px rgba(0,0,0,.45))', offset: 0.5 }, { transform: at(lastMove[1], 'scale(.9)'), filter: 'drop-shadow(0 0 0 rgba(0,0,0,0))', offset: 0.9 }, { transform: at(lastMove[1], 'scale(1)') }]
          : [{ transform: at(lastMove[0]) }, { transform: at(lastMove[1]) }];
        ani(atkEl, frames, { duration: ms, easing: easing || 'cubic-bezier(.55,0,.75,.4)' });
        later(ms + 30, () => { atkEl.style.zIndex = ''; if (self.els[lastMove[1]] === atkEl) atkEl.classList.remove('no-anim'); });
      };
      const impact = (sc, ms) => { if (atkEl && atkEl.animate && self.els[lastMove[1]] === atkEl) ani(atkEl, [{ transform: at(lastMove[1], 'scale(1)') }, { transform: at(lastMove[1], `scale(${sc})`), offset: 0.3 }, { transform: at(lastMove[1], 'scale(1)') }], { duration: ms || 220, easing: 'ease-out' }); };
      const recoil = () => { if (atkEl && atkEl.animate) ani(atkEl, [{ translate: '0 0' }, { translate: `${-ux * 14}% ${-uy * 14}%`, offset: 0.25 }, { translate: '0 0' }], { duration: 260, easing: 'ease-out' }); };
      victim.style.zIndex = 3;
      const tremble = () => victim.animate && ani(victim, [{ translate: '0 0' }, { translate: '-3% 0' }, { translate: '3% 0' }, { translate: '0 0' }], { duration: 120, iterations: 2 });

      if (attacker === 'p') {
        // aim, muzzle flash and recoil, a tracer round, the victim is blown backwards
        hold(330); sound('shot');
        const mx = ax + ux * 0.38, my = ay + uy * 0.38;
        glowDot(mx, my, 0.3, '#fff6c8', 180); glowDot(mx, my, 0.18, '#ffb02e', 240);
        for (let i = 0; i < 3; i++) { const sm = mk('circle', { cx: mx, cy: my, r: 0.08, fill: '#c8c8c8', opacity: 0.5 }); ani(sm, [{ transform: 'translate(0,0)', opacity: 0.55, r: 0.06 }, { transform: `translate(${(Math.random() - 0.5) * 0.3}px,${-0.35 - Math.random() * 0.2}px)`, opacity: 0, r: 0.2 }], { duration: 600, delay: i * 40, fill: 'forwards' }); gone(sm, 700); }
        recoil();
        const tr = mk('line', { x1: mx, y1: my, x2: mx, y2: my, stroke: '#fff0a8', 'stroke-width': 0.07, 'stroke-linecap': 'round', filter: 'drop-shadow(0 0 .06px #ff9d00)' });
        ani(tr, [{ x2: mx, y2: my, x1: mx, y1: my }, { x2: vx, y2: vy, x1: vx - ux * 0.9, y1: vy - uy * 0.9, offset: 0.8 }, { x2: vx, y2: vy, x1: vx, y1: vy }], { duration: 120, easing: 'linear', fill: 'forwards' }); gone(tr, 130);
        later(110, () => {
          flashSq('#fff3c4', 200); glowDot(vx - ux * 0.25, vy - uy * 0.25, 0.25, '#ffe9a0', 200);
          burst(12, '#ffb347', 0.75, 420, { cone: 1.4 }); burst(6, '#fff', 0.5, 260, { cone: 1 });
          const c = pieceCopy(null); victimGone();
          anim(c, [{ translate: '0 0', rotate: '0deg', filter: 'brightness(3)', opacity: 1 }, { translate: `${ux * 35}% ${uy * 35 - 18}%`, rotate: `${ux >= 0 ? 35 : -35}deg`, filter: 'brightness(1)', opacity: 1, offset: 0.35 },
            { translate: `${ux * 95}% ${uy * 95 + 40}%`, rotate: `${ux >= 0 ? 160 : -160}deg`, filter: 'brightness(.5) grayscale(1)', opacity: 0 }], 650, 'cubic-bezier(.2,.7,.5,1)');
        });
      } else if (attacker === 'q') {
        // the queen calls down lightning, the victim is electrocuted and burns away to ash
        hold(560); sound('zap');
        if (atkEl && atkEl.animate) ani(atkEl, [{ filter: 'none' }, { filter: 'brightness(1.8) drop-shadow(0 0 6px #c9a6ff)', offset: 0.2 }, { filter: 'none' }], { duration: 520 });
        const bolt = () => {
          const pts = [], n = 9;
          for (let i = 0; i <= n; i++) { const t = i / n, j = i === 0 || i === n ? 0 : (Math.random() - 0.5) * 0.55; pts.push(`${(ax + dx * t - uy * j).toFixed(2)} ${(ay + dy * t + ux * j).toFixed(2)}`); }
          const glow = mk('polyline', { points: pts.join(' '), fill: 'none', stroke: '#9b6bff', 'stroke-width': 0.3, opacity: 0.4, 'stroke-linejoin': 'round', filter: 'blur(.05px)' });
          const core = mk('polyline', { points: pts.join(' '), fill: 'none', stroke: '#f4ecff', 'stroke-width': 0.07, 'stroke-linejoin': 'round' });
          for (const e of [glow, core]) { ani(e, [{ opacity: 1 }, { opacity: 0.15 }, { opacity: 1 }, { opacity: 0 }], { duration: 200, fill: 'forwards' }); gone(e, 200); }
        };
        bolt(); later(90, bolt); later(190, bolt);
        later(40, () => { flashSq('#e7dbff', 260); ring('#d9c2ff', 0.75, 420, 0.09); tremble(); });
        later(260, () => {
          const c = pieceCopy(null); victimGone();
          // disintegrate from the top down while ash drifts up
          anim(c, [{ clipPath: 'inset(0 0 0 0)', filter: 'brightness(2.5) hue-rotate(200deg)' }, { clipPath: 'inset(0 0 0 0)', filter: 'invert(1)', offset: 0.15 }, { clipPath: 'inset(0 0 0 0)', filter: 'brightness(.25) sepia(1)', offset: 0.3 }, { clipPath: 'inset(100% 0 0 0)', filter: 'brightness(0)' }], 620, 'linear');
          for (let i = 0; i < 22; i++) later(i * 22, () => { const x = vx - 0.35 + Math.random() * 0.7, y = vy - 0.4 + i / 22 * 0.8; const a = mk('rect', { x, y, width: 0.06, height: 0.06, fill: i % 3 ? '#3b2a45' : '#b98cff' }); ani(a, [{ transform: 'translate(0,0)', opacity: 1 }, { transform: `translate(${(Math.random() - 0.3) * 0.4}px,${-0.5 - Math.random() * 0.5}px) rotate(90deg)`, opacity: 0 }], { duration: 700, easing: 'ease-out', fill: 'forwards' }); gone(a, 720); });
        });
      } else if (attacker === 'n') {
        // a high leap and a crushing landing
        lunge(340, 'cubic-bezier(.4,0,.5,1)', 1.5);
        later(200, () => victim.animate && ani(victim, [{ transform: at(vsq, 'scale(1, 1)') }, { transform: at(vsq, 'scale(1.08, .9)') }], { duration: 120, fill: 'forwards' }));
        later(320, () => {
          sound('stomp'); this._shake(120 * Z); flashSq('#fff', 150);
          ring('#e6cfa6', 0.85, 480, 0.14); ring('#fff', 0.5, 320, 0.05);
          burst(16, '#b48a5a', 0.8, 560, { gravity: 0.25 }); burst(8, '#e8dcc6', 0.55, 420);
          const c = pieceCopy(null); victimGone();
          c.style.transformOrigin = '50% 90%';
          anim(c, [{ scale: '1.1 .85', filter: 'brightness(1.5)', opacity: 1 }, { scale: '1.55 .18', filter: 'brightness(.9)', opacity: 1, offset: 0.25 }, { scale: '1.8 .08', filter: 'brightness(.6)', opacity: 0 }], 600, 'ease-out');
        });
      } else if (attacker === 'b') {
        // a lightning-fast diagonal slash: the victim slides apart in two halves
        lunge(200, 'cubic-bezier(.7,0,.9,.6)');
        const dir = Math.random() < 0.5 ? 1 : -1; // which diagonal
        later(170, () => {
          sound('slash'); impact(1.12, 180);
          const x1 = vx - 0.5 * dir, x2 = vx + 0.5 * dir;
          const glow = mk('line', { x1, y1: vy - 0.55, x2, y2: vy + 0.55, stroke: '#bfe8ff', 'stroke-width': 0.2, opacity: 0.5, 'stroke-linecap': 'round', 'stroke-dasharray': 1.6, 'stroke-dashoffset': 1.6 });
          const blade = mk('line', { x1, y1: vy - 0.55, x2, y2: vy + 0.55, stroke: '#ffffff', 'stroke-width': 0.05, 'stroke-linecap': 'round', 'stroke-dasharray': 1.6, 'stroke-dashoffset': 1.6 });
          for (const e of [glow, blade]) { ani(e, [{ strokeDashoffset: 1.6, opacity: 1 }, { strokeDashoffset: 0, opacity: 1, offset: 0.35 }, { strokeDashoffset: -1.6, opacity: 0 }], { duration: 300, fill: 'forwards' }); gone(e, 320); }
          burst(8, '#dff4ff', 0.45, 360, { square: true });
          const A = dir > 0 ? [[0, 0], [100, 100], [0, 100]] : [[100, 0], [0, 100], [100, 100]];
          const B = dir > 0 ? [[0, 0], [100, 0], [100, 100]] : [[100, 0], [0, 0], [0, 100]];
          const ha = pieceCopy(A), hb = pieceCopy(B); victimGone();
          const px = 0.7071 * dir, py = -0.7071; // perpendicular to the cut
          const half = (el, s) => anim(el, [{ translate: '0 0', rotate: '0deg', filter: 'brightness(2.2)' }, { translate: `${-px * s * 6}% ${-py * s * 6}%`, rotate: '0deg', filter: 'brightness(1.2)', offset: 0.3 },
            { translate: `${-px * s * 28}% ${-py * s * 28 + 55}%`, rotate: `${s * dir * 28}deg`, filter: 'brightness(.6)', opacity: 0 }], 720, 'cubic-bezier(.4,0,.7,1)');
          half(ha, 1); half(hb, -1);
        });
      } else if (attacker === 'r') {
        // a battering-ram charge: speed lines, a crash and flying rubble
        lunge(220, 'cubic-bezier(.8,0,1,.6)');
        for (let i = 0; i < 4; i++) {
          const off = (i - 1.5) * 0.18;
          const l = mk('line', { x1: ax - uy * off, y1: ay + ux * off, x2: ax - uy * off, y2: ay + ux * off, stroke: '#ffd2a1', 'stroke-width': 0.035, 'stroke-linecap': 'round', opacity: 0.8 });
          ani(l, [{ x2: ax - uy * off, y2: ay + ux * off, opacity: 0.8 }, { x2: vx - ux * 0.4 - uy * off, y2: vy - uy * 0.4 + ux * off, opacity: 0.6, offset: 0.6 }, { x1: vx - ux * 0.5 - uy * off, y1: vy - uy * 0.5 + ux * off, x2: vx - ux * 0.4 - uy * off, y2: vy - uy * 0.4 + ux * off, opacity: 0 }], { duration: 300, delay: i * 25, fill: 'forwards' });
          gone(l, 360);
        }
        later(210, () => {
          sound('smash'); impact(0.88, 220); this._shake(170 * Z); flashSq('#ffd9b0', 220);
          ring('#ff9d4d', 0.75, 420, 0.12);
          for (let i = 0; i < 6; i++) {
            const a = i / 6 * Math.PI * 2 + Math.random() * 0.5;
            const l = mk('path', { d: `M${vx} ${vy} L${vx + Math.cos(a) * 0.22} ${vy + Math.sin(a) * 0.2} L${vx + Math.cos(a + 0.25) * 0.47} ${vy + Math.sin(a + 0.25) * 0.47}`, stroke: '#2b1d10', 'stroke-width': 0.035, fill: 'none', opacity: 0.85 });
            ani(l, [{ opacity: 0.85 }, { opacity: 0.85, offset: 0.6 }, { opacity: 0 }], { duration: 900, fill: 'forwards' }); gone(l, 920);
          }
          burst(18, '#8d6e4f', 0.9, 620, { cone: 2.2, gravity: 0.35, square: true }); burst(10, '#cfc2b0', 0.6, 520, { up: true });
          shatter(3, 3, 1.1, 720, 260);
        });
      } else {
        // the king: a royal haymaker that sends the victim flying off the board
        lunge(220);
        later(200, () => {
          sound('punch'); impact(1.2, 240); this._shake(110 * Z); flashSq('#fff1a8', 200);
          const star = mk('path', { d: `M${vx} ${vy - 0.5} L${vx + 0.12} ${vy - 0.12} L${vx + 0.5} ${vy} L${vx + 0.12} ${vy + 0.12} L${vx} ${vy + 0.5} L${vx - 0.12} ${vy + 0.12} L${vx - 0.5} ${vy} L${vx - 0.12} ${vy - 0.12}Z`, fill: '#ffd700', stroke: '#fff', 'stroke-width': 0.03 });
          star.style.transformOrigin = `${vx}px ${vy}px`; star.style.transformBox = 'view-box';
          ani(star, [{ transform: 'scale(.2) rotate(0deg)', opacity: 1 }, { transform: 'scale(1.25) rotate(30deg)', opacity: 0 }], { duration: 420, easing: 'ease-out', fill: 'forwards' }); gone(star, 430);
          burst(12, '#ffd700', 0.7, 460); ring('#fff3b0', 0.6, 300, 0.06);
          const c = pieceCopy(null); victimGone(); c.style.zIndex = 6;
          anim(c, [{ translate: '0 0', rotate: '0deg', scale: '1', filter: 'brightness(2.5)', opacity: 1 }, { translate: `${ux * 120}% ${uy * 120 - 90}%`, rotate: `${ux >= 0 ? 300 : -300}deg`, scale: '1.5', filter: 'brightness(1)', opacity: 1, offset: 0.45 },
            { translate: `${ux * 260}% ${uy * 260 - 60}%`, rotate: `${ux >= 0 ? 720 : -720}deg`, scale: '.3', filter: 'brightness(.8)', opacity: 0 }], 780, 'cubic-bezier(.2,.6,.4,1)');
          later(380, () => { const tw = mk('circle', { cx: vx + ux * 2.2, cy: vy + uy * 2.2 - 0.8, r: 0.05, fill: '#fff' }); ani(tw, [{ r: 0.02, opacity: 1 }, { r: 0.25, opacity: 0 }], { duration: 300, fill: 'forwards' }); gone(tw, 310); });
        });
      }
    }
    /** Universe move trail: a glowing streak with sparkles behind the moving piece */
    _trail(lm, color) {
      if (root.matchMedia && root.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      if (!this.fxLayer) {
        this.fxLayer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        this.fxLayer.setAttribute('class', 'cwb-fx'); this.fxLayer.setAttribute('viewBox', '0 0 8 8');
        this.el.appendChild(this.fxLayer);
      }
      const NS = 'http://www.w3.org/2000/svg', fx = this.fxLayer;
      fx.style.filter = '';
      const [x0, y0] = this._xy(lm[0]), [x1, y1] = this._xy(lm[1]);
      const ax = x0 + 0.5, ay = y0 + 0.5, bx = x1 + 0.5, by = y1 + 0.5;
      const c1 = color === 'w' ? '#9be7ff' : '#d3a6ff', c2 = color === 'w' ? '#fff6c8' : '#ff8fd0';
      const id = 'trg' + Math.random().toString(36).slice(2, 8);
      const g = document.createElementNS(NS, 'g');
      g.innerHTML = `<defs><linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}"><stop offset="0" stop-color="${c1}" stop-opacity="0"/><stop offset=".7" stop-color="${c1}" stop-opacity=".75"/><stop offset="1" stop-color="${c2}" stop-opacity=".95"/></linearGradient></defs>
        <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="url(#${id})" stroke-width=".34" stroke-linecap="round" opacity=".35" style="filter:blur(.06px)"/>
        <line x1="${ax}" y1="${ay}" x2="${bx}" y2="${by}" stroke="url(#${id})" stroke-width=".09" stroke-linecap="round"/>`;
      fx.appendChild(g);
      g.animate([{ opacity: 1 }, { opacity: 1, offset: 0.35 }, { opacity: 0 }], { duration: 900, fill: 'forwards' });
      setTimeout(() => g.remove(), 920);
      const n = Math.max(4, Math.round(Math.hypot(bx - ax, by - ay) * 3));
      for (let i = 0; i < n; i++) {
        const t = i / n, sp = document.createElementNS(NS, 'circle');
        sp.setAttribute('cx', ax + (bx - ax) * t + (Math.random() - 0.5) * 0.25); sp.setAttribute('cy', ay + (by - ay) * t + (Math.random() - 0.5) * 0.25);
        sp.setAttribute('r', 0.035 + Math.random() * 0.03); sp.setAttribute('fill', i % 2 ? c1 : c2);
        fx.appendChild(sp);
        sp.animate([{ opacity: 0, transform: 'translate(0,0)' }, { opacity: 1, offset: 0.2 }, { opacity: 0, transform: `translate(${(Math.random() - 0.5) * 0.3}px,${-0.2 - Math.random() * 0.3}px)` }], { duration: 700, delay: t * 160, fill: 'forwards' });
        setTimeout(() => sp.remove(), 900);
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
        b.style.backgroundImage = `url("${root.Pieces.pieceUrl(this._skinFor(color), color, t)}")`;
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

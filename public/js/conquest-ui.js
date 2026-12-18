/* World Conquest: lobby, full-screen map and game screen with animations (vs bots, pass & play, online rooms).
 * Rules live in conquest.js, the map shapes in conquest-map.js. */
(function () {
  'use strict';
  const h = CW.h, Q = window.Conquest, T = Q.TERRITORIES, M = window.ConquestMap, store = CW.store;
  const btn = (label, cls, onclick, attrs) => h('button', Object.assign({ class: 'btn ' + (cls || ''), onclick }, attrs || {}), label);
  const LS_KEY = 'cw_conquest2';
  const KIND_COLOR = { brilliant: '#1fbfa5', best: '#6cbf4a', excellent: '#7fb34d', good: '#9aa77a', inaccuracy: '#e6b84a', mistake: '#ef8a3c', blunder: '#e2524a' };
  const CONT_COLOR = { na: '#f2c36b', sa: '#9be07a', eu: '#86b6ff', af: '#ff9f6e', as: '#d99bff', oc: '#62e3d3' };
  const COACH = CW.COACH;
  const pcolor = i => (i >= 0 ? Q.COLORS[i].hex : '#5d6673');
  const NEUTRAL = '#56606d';
  const W = M.w, H = M.h;

  // ------------------------------------------------------------------ animation speed
  const SPEEDS = { normal: 1, fast: 0.45, off: 0 };
  const speedName = () => { const v = CW.LS.get('cw_cq_speed'); return SPEEDS[v] != null ? v : (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches ? 'fast' : 'normal'); };
  let boost = 1; // other players' moves play a little faster than your own
  const SPEED = () => (document.hidden ? 0 : SPEEDS[speedName()] * boost);
  const wait = ms => new Promise(r => { const d = ms * SPEED(); if (d <= 0) r(); else setTimeout(r, d); });
  const ease = { out: k => 1 - Math.pow(1 - k, 3), inOut: k => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2), back: k => { const c = 1.7; return 1 + (c + 1) * Math.pow(k - 1, 3) + c * Math.pow(k - 1, 2); } };
  /** Runs step(0..1) over ms (scaled by the speed setting) on animation frames. */
  function tween(ms, step, ef) {
    const d = ms * SPEED();
    return new Promise(res => {
      if (d <= 0) { step(1); return res(); }
      const t0 = performance.now();
      const f = now => { const k = Math.max(0, Math.min(1, (now - t0) / d)); step(ef ? ef(k) : k); if (k < 1) requestAnimationFrame(f); else res(); };
      requestAnimationFrame(f);
    });
  }

  // ------------------------------------------------------------------ svg helpers
  const SVGNS = 'http://www.w3.org/2000/svg';
  const sv = (tag, attrs, parent) => {
    const el = document.createElementNS(SVGNS, tag);
    for (const k in attrs || {}) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  };
  const mil = lat => 1.25 * Math.log(Math.tan(Math.PI / 4 + 0.4 * lat * Math.PI / 180));
  const proj = (lon, lat) => [(lon - M.lon0) / 360 * W, W / (2 * Math.PI) * (mil(M.top) - mil(lat))];
  const CENTER = T.map(t => [M.terr[t.key].x, M.terr[t.key].y]);
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

  // ------------------------------------------------------------------ map view
  function MapView(box, onClick) {
    const svg = sv('svg', { class: 'cq-map', viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': 'World map' });
    const defs = sv('defs', null, svg);
    defs.innerHTML =
      `<radialGradient id="cqSea" gradientUnits="userSpaceOnUse" cx="${W / 2}" cy="${H * 0.42}" r="${W * 0.7}"><stop offset="0" stop-color="#1b4f78"/><stop offset=".55" stop-color="#0f2f4d"/><stop offset="1" stop-color="#071a2c"/></radialGradient>` +
      '<linearGradient id="cqRelief" x1="0" y1="0" x2=".25" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset=".45" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></linearGradient>' +
      '<pattern id="cqHatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(40)"><path d="M0 0V7" stroke="#fff" stroke-width="1.1"/></pattern>' +
      '<pattern id="cqWaves" width="46" height="18" patternUnits="userSpaceOnUse"><path d="M0 12 q5.75 -6 11.5 0 t11.5 0 t11.5 0 t11.5 0" fill="none" stroke="#8fc4ff" stroke-width=".8"/></pattern>' +
      '<filter id="cqGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="3.5"/></filter>' +
      '<marker id="cqHead" viewBox="0 0 10 10" refX="6" refY="5" markerWidth="4.2" markerHeight="4.2" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" fill="context-stroke"/></marker>';
    const land = sv('clipPath', { id: 'cqLand' }, defs);
    T.forEach(t => { sv('path', { id: 'cqt' + t.id, d: M.terr[t.key].d, 'fill-rule': 'evenodd' }, defs); sv('use', { href: '#cqt' + t.id }, land); });

    sv('rect', { x: -W, y: -H, width: 3 * W, height: 3 * H, fill: 'url(#cqSea)' }, svg);
    sv('rect', { x: -W, y: -H, width: 3 * W, height: 3 * H, fill: 'url(#cqWaves)', class: 'cq-waves' }, svg);
    let grat = '';
    for (let lon = -160; lon <= 190; lon += 20) { const x = proj(lon, 0)[0]; grat += `M${x.toFixed(1)} 0V${H}`; }
    for (let lat = -40; lat <= 80; lat += 20) { const y = proj(0, lat)[1]; grat += `M0 ${y.toFixed(1)}H${W}`; }
    sv('path', { d: grat, class: 'cq-grat' }, svg);
    // coast glow, tinted by continent
    const haloG = sv('g', { class: 'cq-halo' }, svg);
    for (const c of Q.CONTINENTS) {
      const g1 = sv('g', { stroke: CONT_COLOR[c.id], class: 'cq-halo-wide' }, haloG), g2 = sv('g', { stroke: CONT_COLOR[c.id], class: 'cq-halo-line' }, haloG);
      for (const t of c.members) { sv('use', { href: '#cqt' + t }, g1); sv('use', { href: '#cqt' + t }, g2); }
    }
    const terrG = sv('g', { class: 'cq-terrs' }, svg);
    const uses = T.map(t => sv('use', { href: '#cqt' + t.id, class: 'cq-terr', 'data-t': t.id, tabindex: 0, 'aria-label': t.name, focusable: 'true' }, terrG));
    const floodG = sv('g', null, svg);
    sv('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#cqRelief)', 'clip-path': 'url(#cqLand)', class: 'cq-shade' }, svg);
    sv('rect', { x: 0, y: 0, width: W, height: H, fill: 'url(#cqHatch)', 'clip-path': 'url(#cqLand)', class: 'cq-hatch' }, svg);
    sv('path', { d: M.inner, class: 'cq-inner' }, svg);
    sv('path', { d: M.border, class: 'cq-border' }, svg);
    sv('path', { d: M.cont, class: 'cq-contedge' }, svg);
    // sea routes: dashed arcs (the Bering route wraps around the map edge)
    const seaG = sv('g', { class: 'cq-sealinks' }, svg);
    for (const [a, b] of Q.SEA) {
      const A = CENTER[a], B = CENTER[b];
      if (Math.abs(A[0] - B[0]) > W / 2) {
        const [l, r] = A[0] < B[0] ? [A, B] : [B, A], ym = (l[1] + r[1]) / 2 - 20;
        sv('path', { d: `M${l[0]} ${l[1]}Q${l[0] - 40} ${ym} -30 ${ym}` }, seaG);
        sv('path', { d: `M${r[0]} ${r[1]}Q${r[0] + 40} ${ym} ${W + 30} ${ym}` }, seaG);
      } else {
        const mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2, d = dist(A, B), nx = -(B[1] - A[1]) / d, ny = (B[0] - A[0]) / d, bend = Math.min(40, d * 0.18);
        sv('path', { d: `M${A[0]} ${A[1]}Q${mx + nx * bend} ${my + ny * bend} ${B[0]} ${B[1]}` }, seaG);
      }
    }
    const hlG = sv('g', { class: 'cq-hls' }, svg);
    const nameG = sv('g', { class: 'cq-names' }, svg);
    const badgeG = sv('g', { class: 'cq-badges' }, svg);
    const fxG = sv('g', { class: 'cq-fx' }, svg);
    // short map labels (the full name is in the hover tooltip and the side panel)
    const SHORT = { 'Adriatic & Balkans': 'Balkans', 'Sahel & Guinea Coast': 'Sahel', 'Anatolia & Levant': 'Anatolia', 'Persia & Indus': 'Persia', 'Tibet & Xinjiang': 'Tibet',
      'Western Frontier': 'Frontier', 'Eastern Seaboard': 'Seaboard', 'Caribbean Coast': 'Caribbean', 'Andean Highlands': 'Andes', 'Amazon Basin': 'Amazon', 'Southern Cone': 'S. Cone',
      'Hudson Shield': 'Hudson', 'Yukon Wilds': 'Yukon', 'Central Siberia': 'Siberia', 'Okhotsk Coast': 'Okhotsk', 'Kazakh Steppe': 'Steppe', 'Western Australia': 'W. Australia',
      'Tasman Coast': 'Tasman', 'Southern Africa': 'S. Africa', 'Congo Basin': 'Congo', 'Nile Valley': 'Nile', 'East Africa': 'E. Africa', 'Mitteleuropa': 'Mittel' };
    const names = T.map(t => { const n = sv('text', { 'text-anchor': 'middle', class: 'cq-name' }, nameG); n.textContent = SHORT[t.name] || t.name; return n; });
    const badges = T.map(t => {
      const g = sv('g', { class: 'cq-army', 'data-t': t.id }, badgeG);
      const glow = sv('circle', { r: 17, class: 'cq-army-glow' }, g);
      const c = sv('circle', { r: 13 }, g);
      const tx = sv('text', { y: 4.6, 'text-anchor': 'middle' }, g);
      return { g, c, tx, glow, s: 1, pop: 1, dx: 0, dy: 0, n: null };
    });
    box.appendChild(svg);
    const tip = h('div', { class: 'cq-tip hidden' });
    box.appendChild(tip);

    // ---------------------------------------------------------------- pan & zoom
    let vb = { x: 0, y: 0, w: W, h: H }, bs = 1;
    const boxSize = () => { const r = box.getBoundingClientRect(); return { w: Math.max(50, r.width), h: Math.max(50, r.height), r }; };
    const minW = () => W / 7;
    function fitW() { const b = boxSize(); return Math.max(W, H * b.w / b.h) * 1.02; } // whole map visible
    function clampVB() {
      const b = boxSize();
      vb.w = Math.max(minW(), Math.min(fitW(), vb.w)); vb.h = vb.w * b.h / b.w;
      const cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2;
      const mx = Math.max(0, (vb.w - W) / 2), my = Math.max(0, (vb.h - H) / 2);
      const ncx = vb.w >= W ? W / 2 : Math.max(vb.w / 2 - 40, Math.min(W - vb.w / 2 + 40, cx));
      const ncy = vb.h >= H ? H / 2 : Math.max(vb.h / 2 - 30, Math.min(H - vb.h / 2 + 30, cy));
      void mx; void my;
      vb.x = ncx - vb.w / 2; vb.y = ncy - vb.h / 2;
    }
    function apply() {
      clampVB();
      svg.setAttribute('viewBox', `${vb.x.toFixed(1)} ${vb.y.toFixed(1)} ${vb.w.toFixed(1)} ${vb.h.toFixed(1)}`);
      const upp = vb.w / boxSize().w; // map units per screen pixel
      const nbs = Math.max(0.5, Math.min(1.7, upp * 0.95));
      if (Math.abs(nbs - bs) > 0.01 || !apply.done) { bs = nbs; placeAll(); }
      svg.classList.toggle('cq-nonames', upp > 1.75);
      svg.classList.toggle('cq-far', upp > 1.3);
      apply.done = true;
    }
    function placeBadge(t) {
      const b = badges[t], [x, y] = CENTER[t], k = bs * b.s * b.pop;
      b.g.setAttribute('transform', `translate(${(x + b.dx).toFixed(1)} ${(y + b.dy).toFixed(1)}) scale(${k.toFixed(3)})`);
    }
    function placeAll() {
      T.forEach(t => { placeBadge(t.id); names[t.id].setAttribute('font-size', (10.5 * bs).toFixed(2)); });
      layoutNames();
    }
    /** Put each name below, above, right or left of its army badge, whichever doesn't collide; hide it if none fits. */
    let nameW = null;
    function layoutNames() {
      if (!nameW) {
        // text widths at font size 1 (measured once; the map must be in the document)
        try { nameW = names.map(n => { n.setAttribute('font-size', '10'); const w = n.getComputedTextLength() / 10; return w; }); } catch (e) { nameW = null; }
        if (!nameW || nameW.every(w => !w)) { nameW = null; names.forEach(n => n.setAttribute('font-size', (10.5 * bs).toFixed(2))); T.forEach(t => { const [x, y] = CENTER[t.id]; names[t.id].setAttribute('x', x); names[t.id].setAttribute('y', (y + 26 * bs).toFixed(1)); }); return; }
        names.forEach(n => n.setAttribute('font-size', (10.5 * bs).toFixed(2)));
      }
      const fs = 10.5 * bs, hgt = fs * 1.05, r = 14 * bs, pad = 1.5 * bs;
      const boxes = T.map(t => { const [x, y] = CENTER[t.id]; return [x - r, y - r, x + r, y + r]; }); // badges are obstacles
      const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
      // the most crowded territories pick first so they get the best spot
      const order = T.map(t => t.id).sort((a, b) => T[b].adj.length - T[a].adj.length);
      for (const id of order) {
        const [x, y] = CENTER[id], w = nameW[id] * fs;
        const cands = [
          [x, y + r + hgt * 0.85, x - w / 2, y + r, x + w / 2, y + r + hgt],                       // below
          [x, y - r - hgt * 0.2, x - w / 2, y - r - hgt, x + w / 2, y - r],                       // above
          [x + r + w / 2 + 2 * bs, y + hgt * 0.35, x + r + 2 * bs, y - hgt / 2, x + r + w + 2 * bs, y + hgt / 2], // right
          [x - r - w / 2 - 2 * bs, y + hgt * 0.35, x - r - w - 2 * bs, y - hgt / 2, x - r - 2 * bs, y + hgt / 2], // left
        ];
        let placed = false;
        for (const [tx, ty, ...bx] of cands) {
          const b = [bx[0] - pad, bx[1] - pad, bx[2] + pad, bx[3] + pad];
          if (boxes.some((o, i) => i !== id && hit(b, o)) || boxes.slice(T.length).some(o => hit(b, o))) continue;
          names[id].setAttribute('x', tx.toFixed(1)); names[id].setAttribute('y', ty.toFixed(1));
          names[id].style.display = '';
          boxes.push(b); placed = true; break;
        }
        if (!placed) names[id].style.display = 'none';
      }
    }
    function fit(cover) {
      const b = boxSize();
      vb.w = cover ? Math.min(fitW(), H * b.w / b.h) : fitW();
      vb.h = vb.w * b.h / b.w; vb.x = W / 2 - vb.w / 2; vb.y = H / 2 - vb.h / 2;
      apply();
    }
    const toMap = (cx, cy) => { const b = boxSize(); return [vb.x + (cx - b.r.left) / b.w * vb.w, vb.y + (cy - b.r.top) / b.h * vb.h]; };
    function zoomAt(f, px, py) {
      const nw = Math.max(minW(), Math.min(fitW(), vb.w / f)), k = nw / vb.w;
      vb.x = px - (px - vb.x) * k; vb.y = py - (py - vb.y) * k; vb.w = nw;
      apply();
    }
    function zoomBy(f) { zoomAt(f, vb.x + vb.w / 2, vb.y + vb.h / 2); }
    /** Glide so that every given territory is in view (zooming out if needed). Does nothing if they already are. */
    function reveal(ts, force, inset) {
      // inset: screen pixels at the bottom covered by a panel (the fight must stay above it)
      const pts = ts.map(t => CENTER[t]);
      const x0 = Math.min(...pts.map(p => p[0])) - 60, x1 = Math.max(...pts.map(p => p[0])) + 60;
      const y0 = Math.min(...pts.map(p => p[1])) - 50, y1 = Math.max(...pts.map(p => p[1])) + 50;
      const b = boxSize(), vis = Math.max(0.35, 1 - (inset || 0) / b.h);
      const inView = x0 >= vb.x && x1 <= vb.x + vb.w && y0 >= vb.y && y1 <= vb.y + vb.h * vis;
      if (inView && !force) return Promise.resolve();
      const from = Object.assign({}, vb);
      let tw = Math.max(from.w, (x1 - x0), (y1 - y0) / vis * b.w / b.h);
      tw = Math.min(fitW(), tw);
      const th = tw * b.h / b.w, tx = (x0 + x1) / 2 - tw / 2, ty = (y0 + y1) / 2 - th * vis / 2;
      return tween(450, k => { vb.w = from.w + (tw - from.w) * k; vb.x = from.x + (tx - from.x) * k; vb.y = from.y + (ty - from.y) * k; apply(); }, ease.inOut);
    }

    // pointers: drag to pan, pinch / wheel to zoom, tap to select
    const ptrs = new Map();
    let start = null, dragged = false, downT = null, pinch = null;
    svg.addEventListener('pointerdown', e => {
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      try { svg.setPointerCapture(e.pointerId); } catch (x) { /* ignore */ }
      if (ptrs.size === 1) {
        const el = e.target.closest && e.target.closest('[data-t]');
        downT = el ? +el.dataset.t : null; dragged = false;
        start = { x: e.clientX, y: e.clientY, vb: Object.assign({}, vb) };
      } else if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch = { d: Math.hypot(a[0] - b[0], a[1] - b[1]), w: vb.w, c: toMap((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) };
        dragged = true;
      }
    });
    svg.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse' && !ptrs.size) hover(e);
      if (!ptrs.has(e.pointerId)) return;
      ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      if (pinch && ptrs.size >= 2) {
        const [a, b] = [...ptrs.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        const nw = Math.max(minW(), Math.min(fitW(), pinch.w * pinch.d / Math.max(10, d)));
        const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], bx = boxSize();
        vb.w = nw; vb.h = nw * bx.h / bx.w;
        vb.x = pinch.c[0] - (m[0] - bx.r.left) / bx.w * vb.w; vb.y = pinch.c[1] - (m[1] - bx.r.top) / bx.h * vb.h;
        apply();
        return;
      }
      if (!start) return;
      const dx = e.clientX - start.x, dy = e.clientY - start.y;
      if (!dragged && Math.hypot(dx, dy) > 7) { dragged = true; svg.classList.add('panning'); hideTip(); }
      if (dragged) {
        const b = boxSize();
        vb.x = start.vb.x - dx / b.w * vb.w; vb.y = start.vb.y - dy / b.h * vb.h;
        apply();
      }
    });
    const up = e => {
      if (!ptrs.has(e.pointerId)) return;
      ptrs.delete(e.pointerId);
      if (ptrs.size < 2) pinch = null;
      if (!ptrs.size) {
        svg.classList.remove('panning');
        if (!dragged && downT != null && e.type === 'pointerup') onClick(downT);
        start = null; downT = null;
      }
    };
    svg.addEventListener('pointerup', up);
    svg.addEventListener('pointercancel', up);
    svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hideTip(); });
    svg.addEventListener('wheel', e => { e.preventDefault(); const p = toMap(e.clientX, e.clientY); zoomAt(Math.pow(1.0018, -e.deltaY * (e.deltaMode ? 30 : 1)), p[0], p[1]); }, { passive: false });
    svg.addEventListener('dblclick', e => { const p = toMap(e.clientX, e.clientY); zoomAt(1.6, p[0], p[1]); });
    svg.addEventListener('keydown', e => {
      const el = e.target.closest && e.target.closest('[data-t]');
      if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onClick(+el.dataset.t); }
    });
    const ro = window.ResizeObserver ? new ResizeObserver(() => { const c = [vb.x + vb.w / 2, vb.y + vb.h / 2], b = boxSize(); vb.h = vb.w * b.h / b.w; vb.x = c[0] - vb.w / 2; vb.y = c[1] - vb.h / 2; apply(); }) : null;
    if (ro) ro.observe(box);

    // hover tooltip
    let tipFor = null, shown = null;
    function hover(e) {
      const el = e.target.closest && e.target.closest('[data-t]');
      if (!el || !shown) return hideTip();
      const t = +el.dataset.t, b = boxSize();
      if (tipFor !== t) {
        tipFor = t;
        const o = shown.owner[t], c = Q.CONTINENTS.find(x => x.id === T[t].continent);
        tip.innerHTML = '';
        tip.append(h('b', null, T[t].name), h('div', { class: 'small muted' }, `${c.name} · +${c.bonus} for all ${c.members.length}`),
          h('div', { class: 'small' }, h('span', { class: 'cq-dot', style: { background: pcolor(o) } }), ' ', o >= 0 ? `${shown.players[o].name} · ${shown.armies[t]} ${shown.armies[t] === 1 ? 'army' : 'armies'}` : 'Unclaimed'));
      }
      tip.classList.remove('hidden');
      tip.style.left = Math.min(b.w - 190, e.clientX - b.r.left + 14) + 'px';
      tip.style.top = Math.min(b.h - 70, e.clientY - b.r.top + 14) + 'px';
    }
    function hideTip() { tipFor = null; tip.classList.add('hidden'); }

    // ---------------------------------------------------------------- painting
    let hls = [];
    function paint(view, sel) {
      shown = view;
      sel = sel || {};
      T.forEach(t => {
        const o = view.owner[t.id], u = uses[t.id], b = badges[t.id];
        u.style.fill = u.style.stroke = pcolor(o);
        u.classList.toggle('unclaimed', o < 0);
        u.classList.toggle('dim', !!(sel.targets && sel.from !== t.id && !sel.targets.has(t.id)) || !!(sel.only && !sel.only.has(t.id)));
        u.classList.toggle('mine', !!(sel.mine && o === sel.mine.p && sel.mine.on));
        b.c.setAttribute('stroke', pcolor(o));
        b.c.setAttribute('fill', o < 0 ? '#2b323c' : '#11161d');
        b.g.classList.toggle('empty', o < 0);
        const n = view.armies[t.id];
        if (b.n !== n) { b.n = n; b.tx.textContent = o < 0 ? '' : n; b.tx.setAttribute('font-size', n > 999 ? 9 : n > 99 ? 11.5 : 14); }
      });
      hls.forEach(x => x.remove());
      hls = [];
      const hl = (t, cls) => hls.push(sv('use', { href: '#cqt' + t, class: 'cq-hl ' + cls }, hlG));
      if (sel.targets) sel.targets.forEach(t => { if (t !== sel.to) hl(t, 'target'); });
      if (sel.from != null) hl(sel.from, 'from');
      if (sel.to != null) hl(sel.to, 'to');
      (sel.extra || []).forEach(([t, cls]) => hl(t, cls));
      badges.forEach((b, t) => b.glow.classList.toggle('on', sel.from === t || sel.to === t));
    }
    function setBadge(t, n, o) {
      const b = badges[t];
      if (o != null) { b.c.setAttribute('stroke', pcolor(o)); b.c.setAttribute('fill', o < 0 ? '#2b323c' : '#11161d'); b.g.classList.toggle('empty', o < 0); }
      b.n = n; b.tx.textContent = o != null && o < 0 ? '' : n;
      b.tx.setAttribute('font-size', n > 999 ? 9 : n > 99 ? 11.5 : 14);
    }
    function setFill(t, o) { uses[t].style.fill = uses[t].style.stroke = pcolor(o); uses[t].classList.toggle('unclaimed', o < 0); }

    // ---------------------------------------------------------------- effects
    const fxScale = () => Math.max(0.7, bs);
    function pop(t, big) {
      const b = badges[t];
      return tween(big ? 420 : 300, k => { b.pop = 1 + (big ? 0.55 : 0.35) * Math.sin(Math.PI * k); placeBadge(t); });
    }
    function shake(t, amt) {
      const b = badges[t], a = (amt || 5) * fxScale();
      return tween(340, k => { const f = (1 - k) * a; b.dx = Math.sin(k * 40) * f; b.dy = Math.cos(k * 31) * f * 0.5; placeBadge(t); }).then(() => { b.dx = b.dy = 0; placeBadge(t); });
    }
    function floater(t, text, color, opts) {
      opts = opts || {};
      const [x, y] = CENTER[t], s = fxScale(), dx = (opts.dx || 0) * s;
      const el = sv('text', { x: x + dx, y: y - 16 * s, 'text-anchor': 'middle', class: 'cq-float' + (opts.big ? ' big' : ''), fill: color || '#fff', 'font-size': (opts.big ? 22 : 16) * s }, fxG);
      el.textContent = text;
      tween(opts.ms || 1000, k => { el.setAttribute('y', y - (16 + 34 * ease.out(k)) * s); el.setAttribute('opacity', k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35); }).then(() => el.remove());
    }
    function ring(x, y, color, r0, r1, ms, width) {
      const c = sv('circle', { cx: x, cy: y, r: r0, fill: 'none', stroke: color, 'stroke-width': width || 3, class: 'cq-ring' }, fxG);
      return tween(ms || 600, k => { c.setAttribute('r', r0 + (r1 - r0) * ease.out(k)); c.setAttribute('opacity', 1 - k); c.setAttribute('stroke-width', (width || 3) * (1 - k * 0.7)); }).then(() => c.remove());
    }
    function particles(x, y, colors, n, spread, ms) {
      const s = fxScale(), ps = [];
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2, v = (0.4 + Math.random() * 0.6) * spread * s, r = (1.2 + Math.random() * 2.2) * s;
        ps.push({ el: sv('circle', { cx: x, cy: y, r, fill: colors[i % colors.length] }, fxG), vx: Math.cos(a) * v, vy: Math.sin(a) * v - spread * 0.25 * s, r });
      }
      return tween(ms || 700, k => {
        for (const p of ps) {
          p.el.setAttribute('cx', x + p.vx * ease.out(k)); p.el.setAttribute('cy', y + p.vy * ease.out(k) + 18 * s * k * k);
          p.el.setAttribute('opacity', 1 - k); p.el.setAttribute('r', p.r * (1 - k * 0.6));
        }
      }).then(() => ps.forEach(p => p.el.remove()));
    }
    /** An explosion on a territory's badge: flash, shock ring, sparks and smoke. */
    function explode(t, color, big) {
      const [x, y] = CENTER[t], s = fxScale() * (big ? 1.5 : 1);
      const flash = sv('circle', { cx: x, cy: y, r: 4 * s, fill: '#fff6c8', class: 'cq-flash' }, fxG);
      const core = sv('circle', { cx: x, cy: y, r: 3 * s, fill: '#ffb03a', opacity: 0.95 }, fxG);
      tween(420, k => { flash.setAttribute('r', (4 + 20 * ease.out(k)) * s); flash.setAttribute('opacity', 1 - k); core.setAttribute('r', (3 + 12 * ease.out(k)) * s); core.setAttribute('opacity', 0.95 * (1 - k)); })
        .then(() => { flash.remove(); core.remove(); });
      ring(x, y, color || '#ffd27a', 6 * s, 34 * s, 520, 3 * s);
      particles(x, y, ['#ffe08a', '#ff9d3c', '#ff5a3c', color || '#fff'], big ? 22 : 12, 30, 650);
      // smoke puffs
      for (let i = 0; i < 3; i++) {
        const sm = sv('circle', { cx: x + (i - 1) * 6 * s, cy: y, r: 4 * s, fill: '#9aa3ad', opacity: 0.0 }, fxG);
        tween(900, k => { sm.setAttribute('cy', y - 22 * s * k); sm.setAttribute('r', (4 + 9 * k) * s); sm.setAttribute('opacity', 0.35 * Math.sin(Math.PI * k)); }).then(() => sm.remove());
      }
      shake(t, big ? 8 : 5);
      return wait(180);
    }
    /** A curved path between two territories (bulging to one side), returns { d, len, at(k) }. */
    function curve(a, b, bendSign) {
      const A = CENTER[a], B = CENTER[b];
      let bx = B[0], by = B[1];
      if (Math.abs(A[0] - bx) > W / 2) bx += A[0] < bx ? -W : W; // the Bering route: aim off the edge
      const mx = (A[0] + bx) / 2, my = (A[1] + by) / 2, d = Math.hypot(bx - A[0], by - A[1]) || 1;
      const nx = -(by - A[1]) / d, ny = (bx - A[0]) / d, bend = Math.min(60, d * 0.22) * (bendSign || 1);
      const cx = mx + nx * bend, cy = my + ny * bend;
      const at = k => [(1 - k) * (1 - k) * A[0] + 2 * (1 - k) * k * cx + k * k * bx, (1 - k) * (1 - k) * A[1] + 2 * (1 - k) * k * cy + k * k * by];
      return { d: `M${A[0]} ${A[1]}Q${cx} ${cy} ${bx} ${by}`, at, len: d };
    }
    /** The attack arrow: drawn from the attacker towards the defender. Returns a remover. */
    function arrow(a, b, color) {
      const c = curve(a, b), s = fxScale();
      const g = sv('g', { class: 'cq-arrow' }, fxG);
      const glow = sv('path', { d: c.d, stroke: color, 'stroke-width': 11 * s, class: 'cq-arrow-glow' }, g);
      const p = sv('path', { d: c.d, stroke: color, 'stroke-width': 4.5 * s, 'marker-end': 'url(#cqHead)', class: 'cq-arrow-line' }, g);
      const L = p.getTotalLength ? p.getTotalLength() : c.len;
      p.style.strokeDasharray = L; glow.style.strokeDasharray = L;
      const draw = tween(380, k => { p.style.strokeDashoffset = L * (1 - k); glow.style.strokeDashoffset = L * (1 - k); }, ease.out);
      return { done: draw, remove: () => tween(250, k => g.setAttribute('opacity', 1 - k)).then(() => g.remove()), c };
    }
    /** A volley: bright bolts fly from a to b. Resolves on impact. */
    function volley(a, b, color, n) {
      const c = curve(a, b), s = fxScale(), bolts = [];
      for (let i = 0; i < (n || 3); i++) {
        const el = sv('g', { class: 'cq-bolt' }, fxG);
        sv('circle', { r: 5 * s, fill: color, opacity: 0.5, filter: 'url(#cqGlow)' }, el);
        sv('circle', { r: 2.3 * s, fill: '#fff' }, el);
        bolts.push({ el, off: i * 0.13 + Math.random() * 0.04, j: (Math.random() - 0.5) * 8 * s });
      }
      return tween(430, k => {
        for (const bo of bolts) {
          const kk = Math.max(0, Math.min(1, (k - bo.off) / (1 - bo.off)));
          const [x, y] = c.at(ease.inOut(kk));
          bo.el.setAttribute('transform', `translate(${x + bo.j * Math.sin(kk * Math.PI)} ${y})`);
          bo.el.setAttribute('opacity', kk <= 0 || kk >= 1 ? 0 : 1);
        }
      }).then(() => bolts.forEach(bo => bo.el.remove()));
    }
    function shield(t, color) {
      const [x, y] = CENTER[t], s = fxScale();
      const g = sv('g', { class: 'cq-shield' }, fxG);
      sv('path', { d: 'M0 -15 L12 -10 V0 C12 9 6 14 0 17 C-6 14 -12 9 -12 0 V-10 Z', fill: color, stroke: '#fff', 'stroke-width': 2 }, g);
      sv('path', { d: 'M-5 0 L-1 4 L6 -5', fill: 'none', stroke: '#fff', 'stroke-width': 2.6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, g);
      return tween(700, k => {
        const sc = s * (k < 0.25 ? ease.back(k / 0.25) * 1.15 : 1.15), op = k < 0.7 ? 1 : 1 - (k - 0.7) / 0.3;
        g.setAttribute('transform', `translate(${x + 20 * s} ${y - 18 * s}) scale(${sc})`); g.setAttribute('opacity', op);
      }).then(() => g.remove());
    }
    /** Recolours a territory with a wave spreading from `fromT`. */
    function flood(t, o, fromT, ms) {
      const [fx, fy] = CENTER[fromT != null ? fromT : t], id = 'cqf' + Math.random().toString(36).slice(2, 8);
      const cp = sv('clipPath', { id }, defs), circ = sv('circle', { cx: fx, cy: fy, r: 0 }, cp);
      const u = sv('use', { href: '#cqt' + t, 'clip-path': `url(#${id})`, class: 'cq-flood', style: `fill:${pcolor(o)};stroke:${pcolor(o)};stroke-width:.8` }, floodG);
      const far = 260;
      return tween(ms || 650, k => circ.setAttribute('r', far * ease.inOut(k))).then(() => { setFill(t, o); u.remove(); cp.remove(); });
    }
    /** Armies marching from a to b: a token with the count travels along the route. */
    function march(a, b, n, o) {
      const c = curve(a, b, -1), s = fxScale();
      const g = sv('g', { class: 'cq-token' }, fxG);
      sv('circle', { r: 11 * s, fill: pcolor(o), stroke: '#fff', 'stroke-width': 2 * s }, g);
      const tx = sv('text', { y: 4 * s, 'text-anchor': 'middle', 'font-size': 11 * s }, g);
      tx.textContent = n;
      const trail = sv('path', { d: c.d, stroke: pcolor(o), 'stroke-width': 3 * s, class: 'cq-trail' }, fxG);
      const L = trail.getTotalLength ? trail.getTotalLength() : c.len;
      trail.style.strokeDasharray = `${6 * s} ${6 * s}`;
      return tween(Math.min(900, 380 + L * 0.9), k => {
        const [x, y] = c.at(ease.inOut(k));
        g.setAttribute('transform', `translate(${x} ${y - Math.sin(k * Math.PI * 6) * 2 * s})`);
        trail.setAttribute('opacity', Math.sin(Math.PI * k) * 0.8);
        trail.style.strokeDashoffset = -k * 60;
      }).then(() => { g.remove(); trail.remove(); });
    }
    function flag(t, o) {
      const [x, y] = CENTER[t], s = fxScale();
      const g = sv('g', { class: 'cq-flag' }, fxG);
      sv('line', { x1: 0, y1: 0, x2: 0, y2: -26, stroke: '#e9edf2', 'stroke-width': 2 }, g);
      sv('path', { d: 'M0 -26 L16 -21 L0 -15 Z', fill: pcolor(o), stroke: '#fff', 'stroke-width': 1 }, g);
      return tween(1100, k => {
        const drop = k < 0.3 ? -40 * (1 - ease.back(k / 0.3)) : 0, op = k < 0.8 ? 1 : 1 - (k - 0.8) / 0.2;
        g.setAttribute('transform', `translate(${x + 10 * s} ${y - 8 * s + drop * s}) scale(${s})`); g.setAttribute('opacity', op);
      }).then(() => g.remove());
    }
    function claimFx(t, o, quick) {
      const [x, y] = CENTER[t];
      ring(x, y, pcolor(o), 6, 40 * fxScale(), quick ? 400 : 550, 3);
      if (quick) { pop(t); return flood(t, o, t, 300); }
      return Promise.all([flood(t, o, t), pop(t, true)]);
    }

    apply();
    return {
      svg, paint, setBadge, setFill, fit, zoomBy, reveal, pop, shake, floater, ring, particles, explode, arrow, volley, shield, flood, march, flag, claimFx,
      center: t => CENTER[t], screenX: t => (CENTER[t][0] - vb.x) / vb.w * boxSize().w, destroy() { if (ro) ro.disconnect(); },
      setCoachBadge(t, kind) {
        CW.$$('.cq-badge', fxG).forEach(x => x.remove());
        if (t == null || !kind) return;
        const [x, y] = CENTER[t], s = fxScale();
        const g = sv('g', { transform: `translate(${x + 15 * s},${y - 15 * s}) scale(${s})`, class: 'cq-badge' }, fxG);
        sv('circle', { r: 10, fill: KIND_COLOR[kind] }, g);
        const tx = sv('text', { y: 4, 'text-anchor': 'middle' }, g);
        tx.textContent = COACH[kind].sym;
        setTimeout(() => g.remove(), 6000);
      },
    };
  }

  // ------------------------------------------------------------------ dice
  const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function die(v, color, side) {
    const el = h('div', { class: 'cq-die ' + side, style: { '--dc': color } });
    for (let i = 0; i < 9; i++) el.appendChild(h('i'));
    setFace(el, v);
    return el;
  }
  function setFace(el, v) { const on = PIPS[v] || []; [...el.children].forEach((p, i) => p.classList.toggle('on', on.includes(i))); el.dataset.v = v; }

  // ------------------------------------------------------------------ game view (full screen)
  /**
   * opts: { mode: 'local' | 'online', me: s => index of the human who may act now (or -1), humans, humanList,
   *         send: async action -> new state, title, sub, onExit, again, deadline, headButtons }
   */
  function GameView(view, initial, opts) {
    // the turn clock for online rooms (nothing when there is none: Element.append would print "null")
    const deadlineEl = () => { const x = opts.deadline && opts.deadline(); return x ? [x] : []; };
    let s = initial, latest = initial, sel = {}, amount = CW.LS.get('cw_cq_amount') || 1, pendingCards = new Set(), destroyed = false, lastSeq = initial.seq;
    let shownState = initial, busy = false, animating = false, chain = Promise.resolve(), autoSetup = false, panelOpen = window.innerWidth >= 900;
    const labels = opts.labels || [];
    document.body.classList.add('cq-immersive');

    const stage = h('div', { class: 'cq-stage' });
    const mapBox = h('div', { class: 'cq-mapbox' });
    const top = h('div', { class: 'cq-top' });
    const bar = h('div', { class: 'cq-bar' });
    const coachEl = h('div', { class: 'cq-coach coach-line hidden' });
    const banner = h('div', { class: 'cq-banner hidden' });
    const battle = h('div', { class: 'cq-battle hidden' });
    const panel = h('aside', { class: 'cq-panel' + (panelOpen ? ' open' : '') });
    const playersEl = h('div', { class: 'cq-box cq-players' });
    const handEl = h('div', { class: 'cq-box cq-hand' });
    const contEl = h('div', { class: 'cq-box cq-conts' });
    const logEl = h('div', { class: 'cq-box cq-log' });
    const zoomEl = h('div', { class: 'cq-zoom' });
    const fsBtn = h('button', { class: 'cq-icon', title: 'Full screen', 'aria-label': 'Full screen', onclick: toggleFullscreen }, '⛶');
    const setPanel = v => { panelOpen = v; panel.classList.toggle('open', v); stage.classList.toggle('panel-open', v); panelBtn.classList.toggle('on', v); };
    const panelBtn = h('button', { class: 'cq-icon', title: 'Players & cards', 'aria-label': 'Players and cards', onclick: () => setPanel(!panelOpen) }, '☰');
    panelBtn.classList.toggle('on', panelOpen);
    const speedBtn = h('button', { class: 'cq-icon cq-speed', title: 'Animation speed', onclick: () => { const order = ['normal', 'fast', 'off']; CW.LS.set('cw_cq_speed', order[(order.indexOf(speedName()) + 1) % 3]); paintSpeed(); CW.toast('Animations: ' + speedName()); } });
    const paintSpeed = () => { speedBtn.textContent = { normal: '▶', fast: '⏩', off: '⏭' }[speedName()]; speedBtn.title = 'Animations: ' + speedName(); };
    paintSpeed();
    top.append(
      h('div', { class: 'cq-top-l' }, h('button', { class: 'cq-icon', title: 'Back', 'aria-label': 'Back', onclick: () => opts.onExit && opts.onExit() }, '←'),
        h('div', { class: 'cq-title' }, h('b', null, '🌍 World Conquest'), h('span', { class: 'muted small' }, opts.sub || ''))),
      bar,
      h('div', { class: 'cq-top-r' }, ...(opts.headButtons || []), h('button', { class: 'cq-icon', title: 'Rules', 'aria-label': 'Rules', onclick: rulesModal }, '?'), speedBtn,
        document.fullscreenEnabled ? fsBtn : null, panelBtn));
    panel.append(playersEl, handEl, contEl, logEl);
    stage.append(mapBox, top, coachEl, banner, battle, zoomEl, panel);
    stage.classList.toggle('panel-open', panelOpen);
    // the map, panel and coach line sit below the top bar, whose height changes as it wraps
    const hudRO = window.ResizeObserver ? new ResizeObserver(() => stage.style.setProperty('--hud', top.offsetHeight + 'px')) : null;
    if (hudRO) hudRO.observe(top);
    // on <body>: the page view is animated, and a transformed parent would trap position: fixed
    document.body.appendChild(stage);
    void view;
    const map = MapView(mapBox, click);
    zoomEl.append(h('button', { 'aria-label': 'Zoom in', onclick: () => map.zoomBy(1.5) }, '+'), h('button', { 'aria-label': 'Zoom out', onclick: () => map.zoomBy(1 / 1.5) }, '−'),
      h('button', { 'aria-label': 'Whole map', title: 'Whole map', onclick: () => map.fit() }, '⤢'));
    // phones: fill the screen height and pan sideways
    requestAnimationFrame(() => map.fit(mapBox.clientWidth < 760));

    function toggleFullscreen() {
      if (document.fullscreenElement) document.exitFullscreen();
      else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => CW.toast('Full screen is not available here', 'bad'));
    }
    const onFs = () => fsBtn.classList.toggle('on', !!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);

    const me = () => opts.me(s);
    const myTurn = () => s.phase !== 'over' && me() === s.turn;
    const name = i => s.players[i].name;
    const chip = i => h('span', { class: 'cq-dot', style: { background: pcolor(i) } });

    function click(t) {
      if (busy || animating || !myTurn()) return;
      const p = s.turn;
      if (s.phase === 'setup' && Q.claiming(s)) {
        if (s.owner[t] !== -1) return CW.toast('Claim an empty (grey) territory', 'bad');
        return act({ type: 'place', t, n: 1 });
      }
      if (s.phase === 'setup' || s.phase === 'reinforce') {
        if (s.owner[t] !== p) return CW.toast('Place armies on your own territories', 'bad');
        if (!s.pool) return CW.toast('Trade a card set first — you hold 5 or more cards', 'bad');
        const n = amount === 'all' ? s.pool : Math.min(amount, s.pool);
        return act({ type: 'place', t, n });
      }
      if (s.phase === 'attack') {
        if (s.owner[t] === p) {
          if (s.armies[t] < 2) return CW.toast('You need at least 2 armies to attack from there', 'bad');
          const targets = new Set(T[t].adj.filter(u => s.owner[u] !== p));
          if (!targets.size) return CW.toast('No enemies border ' + T[t].name, 'bad');
          sel = { from: t, targets, mode: 'attack' };
        } else if (sel.from != null && sel.targets.has(t)) {
          sel.to = t;
        } else return;
        return render();
      }
      if (s.phase === 'fortify') {
        if (s.owner[t] !== p) return;
        if (sel.from != null && sel.targets && sel.targets.has(t)) { sel.to = t; sel.n = s.armies[sel.from] - 1; return render(); }
        if (s.armies[t] < 2) return CW.toast('Leave at least one army: pick a territory with 2 or more', 'bad');
        const targets = Q.connected(s, t);
        if (!targets.size) return CW.toast('No connected territories to move to', 'bad');
        sel = { from: t, targets, mode: 'fortify' };
        return render();
      }
    }

    async function act(a) {
      if (busy || animating) return;
      const p = s.turn, rating = Q.rate(s, p, a);
      busy = true;
      renderBar();
      try {
        const next = await opts.send(a, s);
        if (destroyed) return;
        if (rating) {
          labels.push({ p, kind: rating.kind, drop: rating.drop });
          showCoach(rating);
          if (opts.onLabels) opts.onLabels(labels);
        }
        // after a roll that did not decide the fight, keep it selected so you can roll again
        const keep = a.type === 'attack' && next.phase === 'attack' && next.owner[a.to] !== p && next.armies[a.from] > 1;
        if (!keep) sel = {};
        busy = false;
        await update(next, { mine: true });
      } catch (e) {
        CW.toast(e.message, 'bad');
      } finally { busy = false; render(); }
    }

    let coachTimer = null;
    function showCoach(r) {
      const c = COACH[r.kind];
      let say = r.kind === 'brilliant' ? 'A bold, winning choice!' : r.kind === 'best' ? 'The strongest option here.' :
        r.kind === 'excellent' ? 'Nearly the best option.' : r.kind === 'good' ? 'A solid choice.' : '';
      if (['inaccuracy', 'mistake', 'blunder'].includes(r.kind)) {
        say = r.action === 'attack' && r.win < 35 ? `Only a ${r.win}% chance to win that fight.` : '';
        if (r.bestText) say += (say ? ' ' : '') + `Better: ${r.bestText}.`;
      }
      coachEl.className = 'cq-coach coach-line ck-' + r.kind;
      coachEl.innerHTML = '';
      coachEl.append(h('b', null, c.sym + ' ' + c.name), ' ', say);
      clearTimeout(coachTimer);
      coachTimer = setTimeout(() => coachEl.classList.add('hidden'), 3200);
      map.setCoachBadge(r.t != null ? r.t : null, r.kind);
      if (r.kind === 'brilliant') CW.sound.play('unlock');
    }

    // ---------------------------------------------------------------- animating what happened
    /** Takes a new state and animates everything that happened since the last one. */
    function update(next, o) {
      latest = next;
      chain = chain.then(() => animateTo(next, o || {})).catch(e => { console.error(e); s = next; shownState = next; render(); });
      return chain;
    }
    async function animateTo(next, o) {
      if (destroyed) return;
      const fresh = next.log.filter(e => e.seq > lastSeq);
      lastSeq = next.seq;
      if (!fresh.length || SPEED() === 0 || next.owner.length !== shownState.owner.length) {
        finish(next, fresh);
        return;
      }
      animating = true;
      renderBar();
      // a working copy of what the map shows, advanced event by event
      const v = { owner: shownState.owner.slice(), armies: shownState.armies.slice(), players: next.players };
      const paintV = () => map.paint(v, {});
      paintV();
      try {
        for (const e of fresh) {
          if (destroyed) return;
          boost = o.mine || (e.p != null && opts.me(next) === e.p && !Q.isBot(next, e.p)) ? 1 : 0.65;
          await playEvent(e, v, next, o);
        }
      } finally { animating = false; boost = 1; }
      finish(next, fresh);
    }
    function finish(next, fresh) {
      s = next; shownState = next;
      if (fresh.some(e => e.type === 'eliminated')) CW.sound.play('check');
      render();
      if (s.phase === 'over' && fresh.some(e => e.type === 'win')) setTimeout(gameOver, SPEED() ? 900 : 300);
      maybeAutoSetup();
    }

    async function playEvent(e, v, next, o) {
      const who = e.p != null && next.players[e.p] ? next.players[e.p].name : '';
      switch (e.type) {
        case 'place': {
          if (e.claim) {
            v.owner[e.t] = e.p; v.armies[e.t] = 1;
            map.setBadge(e.t, 1, e.p);
            const mine = o.mine || opts.me(next) === e.p;
            await map.reveal([e.t]);
            await map.claimFx(e.t, e.p, !mine);
            await wait(mine ? 60 : 20);
          } else {
            v.armies[e.t] += e.n;
            await map.reveal([e.t]);
            map.setBadge(e.t, v.armies[e.t], v.owner[e.t]);
            map.floater(e.t, '+' + e.n, '#9dffb0', { ms: 900 });
            const [x, y] = map.center(e.t);
            map.ring(x, y, pcolor(e.p), 8, 30, 450, 3);
            await map.pop(e.t);
            await wait(o.mine ? 60 : 10);
          }
          CW.sound.play('tick');
          return;
        }
        case 'trade': {
          await cardsFx(e, next);
          if (e.bonus >= 0) { v.armies[e.bonus] += 2; map.setBadge(e.bonus, v.armies[e.bonus], v.owner[e.bonus]); map.floater(e.bonus, '+2', '#ffe07a'); await map.pop(e.bonus); }
          return;
        }
        case 'battle': return battleFx(e, v, next, o.mine || opts.me(next) === e.p);
        case 'occupy':
        case 'fortify': {
          await map.reveal([e.from, e.to]);
          v.armies[e.from] -= e.n;
          map.setBadge(e.from, v.armies[e.from], v.owner[e.from]);
          await map.march(e.from, e.to, e.n, e.p);
          v.armies[e.to] += e.n;
          map.setBadge(e.to, v.armies[e.to], v.owner[e.to]);
          map.floater(e.to, '+' + e.n, '#ffffff');
          CW.sound.play('move');
          await map.pop(e.to);
          return;
        }
        case 'eliminated': {
          CW.sound.play('check');
          await showBanner(`☠ ${who} is eliminated`, e.by != null ? `${next.players[e.by].name} takes ${e.cards} card${e.cards === 1 ? '' : 's'}` : '', pcolor(e.p), 1500, 'elim');
          return;
        }
        case 'win': {
          await victoryFx(e.p, next);
          return;
        }
        case 'turn': {
          sel = {};
          const mine = opts.me(next) === e.p || (opts.mode === 'local' && !Q.isBot(next, e.p));
          const you = mine && (opts.mode !== 'local' || opts.humans() === 1);
          await showBanner(you ? 'Your turn' : `${who}'s turn`, `Round ${e.round} · +${e.income} armies`, pcolor(e.p), mine ? 1200 : 800);
          if (mine) {
            // bring your strongest front line into view (matters on phones, where the map is zoomed in)
            let best = -1;
            next.owner.forEach((o, t) => { if (o === e.p && Q.TERRITORIES[t].adj.some(u => next.owner[u] !== e.p) && (best < 0 || next.armies[t] > next.armies[best])) best = t; });
            if (best >= 0) await map.reveal([best].concat(Q.TERRITORIES[best].adj.filter(u => next.owner[u] !== e.p)));
          }
          return;
        }
        case 'card': {
          await cardEarnedFx(e, next);
          return;
        }
        case 'resign': {
          await showBanner(`${who} left`, 'A bot takes over their armies', pcolor(e.p), 1200);
          return;
        }
        default: return;
      }
    }

    // ---------------------------------------------------------------- battle animation
    /** mine: your own attack, shown roll by roll. Other players' fights are shown faster: only the last roll in detail. */
    async function battleFx(e, v, next, mine) {
      const A = e.from, D = e.to, pc = pcolor(e.p), dc = pcolor(e.def);
      const pname = next.players[e.p].name, dname = next.players[e.def] ? next.players[e.def].name : '';
      // on phones the battle panel covers the bottom of the screen: keep the fight above it
      await map.reveal([A, D], false, innerWidth <= 600 ? 210 : 0);
      map.paint(v, { from: A, to: D });
      // keep the panel out of the way: put it on the side away from the fight
      const sx = map.screenX(D), bw = mapBox.clientWidth;
      battle.classList.toggle('left', sx > bw * 0.55); battle.classList.toggle('right', sx < bw * 0.45);
      const arr = map.arrow(A, D, pc);
      // panel
      battle.innerHTML = '';
      battle.classList.remove('hidden'); battle.classList.add('show');
      const side = (i, nm, t, cls) => {
        const n = h('div', { class: 'cq-bnum' }, String(v.armies[t]));
        const el = h('div', { class: 'cq-bside ' + cls, style: { '--pc': pcolor(i) } },
          h('div', { class: 'cq-bwho' }, chip(i), h('b', null, nm)), h('div', { class: 'cq-bterr' }, T[t].name), n);
        return { el, n };
      };
      const sa = side(e.p, pname, A, 'att'), sd = side(e.def, dname, D, 'def');
      const diceA = h('div', { class: 'cq-drow att' }), diceD = h('div', { class: 'cq-drow def' }), marks = h('div', { class: 'cq-marks' });
      const status = h('div', { class: 'cq-bstatus' }, e.n > 1 ? `Blitz · ${e.n} rolls` : 'Attack!');
      const arena = h('div', { class: 'cq-arena' }, diceA, marks, diceD);
      battle.append(h('div', { class: 'cq-bhead' }, sa.el, h('div', { class: 'cq-vs' }, '⚔'), sd.el), arena, status);
      const setN = () => { sa.n.textContent = v.armies[A]; sd.n.textContent = v.armies[D]; };
      CW.sound.play('move');
      await arr.done;

      // rolls not shown die by die (not in the log any more, or not worth the wait): a quick barrage
      const detail = e.rolls.slice(-1);
      const shownA = detail.reduce((x, r) => x + lossOf(r).a, 0), shownD = detail.reduce((x, r) => x + lossOf(r).d, 0);
      let hidA = e.aLoss - shownA, hidD = e.dLoss - shownD;
      const first = e.n - detail.length; // rolls before the detailed ones
      if (hidA > 0 || hidD > 0) {
        const steps = Math.min(mine ? 5 : 2, hidA + hidD);
        let lostA = 0, lostD = 0;
        const flicker = () => {
          // keep the arena alive: dice tumble on every quick round
          diceA.innerHTML = ''; diceD.innerHTML = ''; marks.innerHTML = '';
          for (let i = 0; i < 3; i++) { const d = die(1 + Math.floor(Math.random() * 6), pc, 'att'); d.classList.add('rolling', 'quick'); diceA.appendChild(d); }
          for (let i = 0; i < 2; i++) { const d = die(1 + Math.floor(Math.random() * 6), dc, 'def'); d.classList.add('rolling', 'quick'); diceD.appendChild(d); }
        };
        for (let k = 0; k < steps; k++) {
          flicker();
          status.textContent = `Blitz · round ${Math.min(first, Math.round((k + 1) / steps * first))} of ${e.n} · attacker −${lostA} · defender −${lostD}`;
          const left = steps - k, ta = Math.round(hidA / left), td = Math.round(hidD / left) || (hidA ? 0 : hidD);
          const shots = [];
          if (td > 0) shots.push(map.volley(A, D, pc, 2).then(() => { v.armies[D] -= td; hidD -= td; map.setBadge(D, v.armies[D]); setN(); map.floater(D, '−' + td, '#ff7a6e', { dx: 8 }); return map.explode(D, pc); }));
          if (ta > 0) shots.push(map.volley(D, A, dc, 1).then(() => { v.armies[A] -= ta; hidA -= ta; map.setBadge(A, v.armies[A]); setN(); map.floater(A, '−' + ta, '#ff7a6e', { dx: -8 }); return map.explode(A, dc); }));
          lostA += ta; lostD += td;
          CW.sound.play('capture');
          await Promise.all(shots);
          status.textContent = `Blitz · round ${Math.min(first, Math.round((k + 1) / steps * first))} of ${e.n} · attacker −${lostA} · defender −${lostD}`;
          await wait(mine ? 50 : 30);
        }
      }
      // the detailed rolls: dice, then each pair resolved on the map
      for (let i = 0; i < detail.length; i++) {
        const [ra, rd] = detail[i], f = (mine ? 1 : 0.6) * (i === 0 ? 1 : Math.max(0.55, 1 - i * 0.2));
        status.textContent = e.n > 1 ? `Roll ${first + i + 1} of ${e.n}` : 'Rolling…';
        await rollDice(diceA, diceD, marks, ra, rd, pc, dc, f);
        const pairs = [];
        for (let j = 0; j < Math.min(ra.length, rd.length); j++) {
          const attWins = ra[j] > rd[j];
          const da = diceA.children[j], dd = diceD.children[j], mk = marks.children[j];
          (attWins ? da : dd).classList.add('win'); (attWins ? dd : da).classList.add('lose');
          mk.textContent = attWins ? '▼' : '🛡'; mk.className = 'cq-mark show ' + (attWins ? 'att' : 'def'); mk.style.color = attWins ? pc : dc;
          const hit = attWins
            ? () => map.volley(A, D, pc, 3).then(() => {
              v.armies[D]--; map.setBadge(D, v.armies[D]); setN();
              map.floater(D, '−1', '#ff7a6e', { dx: 6 + 10 * j });
              CW.sound.play('capture');
              return map.explode(D, pc);
            })
            : () => map.volley(D, A, dc, 2).then(() => {
              v.armies[A]--; map.setBadge(A, v.armies[A]); setN();
              map.floater(A, '−1', '#ff7a6e', { dx: -6 - 10 * j });
              map.shield(D, dc); map.shake(D, 4);
              CW.sound.play('move');
              return map.explode(A, dc);
            });
          // your own pairs one after the other; other players' together
          if (mine) { await hit(); await wait(230 * f); } else pairs.push(wait(j * 130).then(hit));
        }
        await Promise.all(pairs);
        const lo = lossOf([ra, rd]);
        if (!lo.d) {
          // a clean defence deserves its own moment
          status.className = 'cq-bstatus held'; status.style.color = dc;
          status.textContent = '🛡 Defended!';
          map.shake(D, 7); map.floater(D, 'Blocked!', dc, { dy: -18 });
        } else {
          status.className = 'cq-bstatus'; status.style.color = '';
          status.textContent = lo.a ? `Attacker wins ${lo.d} · defender wins ${lo.a}` : `Attacker wins ${lo.d === 1 ? 'the pair' : 'both pairs'}!`;
        }
        await wait(320 * f);
      }
      if (e.won) {
        status.className = 'cq-bstatus won'; status.style.color = pc;
        status.textContent = `${T[D].name} conquered!`;
        v.owner[D] = e.p; v.armies[D] = 0;
        stage.classList.remove('quake'); void stage.offsetWidth; stage.classList.add('quake');
        const [x, y] = map.center(D);
        map.ring(x, y, pc, 10, 90, 800, 6);
        map.ring(x, y, '#fff', 4, 60, 600, 3);
        map.particles(x, y, [pc, '#fff', '#ffe07a'], 30, 60, 1000);
        CW.sound.play('capture');
        map.setBadge(D, 0, e.p);
        map.flag(D, e.p);
        await Promise.all([map.flood(D, e.p, A, mine ? 650 : 450), map.pop(D, true)]);
      } else if (v.armies[A] <= 1) {
        status.className = 'cq-bstatus held'; status.style.color = dc;
        status.textContent = `${T[D].name} holds!`;
        map.shield(D, dc);
        CW.sound.play('bad');
        await wait(500);
      } else {
        status.className = 'cq-bstatus';
        status.textContent = `−${e.aLoss} attacker · −${e.dLoss} defender`;
      }
      arr.remove();
      map.paint(v, {});
      // leave the result up for a moment, longer if you can roll again
      clearTimeout(battle._t);
      battle._t = setTimeout(() => { battle.classList.remove('show'); battle.classList.add('hidden'); }, !mine || e.won || v.armies[A] <= 1 ? 1500 : 4000);
      await wait(mine ? (e.won ? 350 : 200) : 60);
    }
    function lossOf([ra, rd]) { let a = 0, d = 0; for (let j = 0; j < Math.min(ra.length, rd.length); j++) { if (ra[j] > rd[j]) d++; else a++; } return { a, d }; }
    async function rollDice(rowA, rowD, marks, ra, rd, pc, dc, f) {
      rowA.innerHTML = ''; rowD.innerHTML = ''; marks.innerHTML = '';
      const ds = ra.map(() => die(1 + Math.floor(Math.random() * 6), pc, 'att')).concat(rd.map(() => die(1 + Math.floor(Math.random() * 6), dc, 'def')));
      ra.forEach((x, i) => rowA.appendChild(ds[i]));
      rd.forEach((x, i) => rowD.appendChild(ds[ra.length + i]));
      for (let i = 0; i < Math.max(ra.length, rd.length); i++) marks.appendChild(h('span', { class: 'cq-mark' }));
      ds.forEach((d, i) => { d.style.animationDelay = (i * 40) + 'ms'; d.classList.add('rolling'); });
      CW.sound.play('tick');
      const dur = 620 * f * SPEED();
      const t0 = performance.now();
      while (performance.now() - t0 < dur) {
        ds.forEach(d => setFace(d, 1 + Math.floor(Math.random() * 6)));
        await new Promise(r => setTimeout(r, 65));
      }
      ra.forEach((x, i) => setFace(ds[i], x));
      rd.forEach((x, i) => setFace(ds[ra.length + i], x));
      ds.forEach(d => { d.classList.remove('rolling'); d.classList.add('landed'); });
      CW.sound.play('move');
      await wait(260 * f);
    }

    // ---------------------------------------------------------------- other effects
    let bannerTimer = null;
    function showBanner(title, sub, color, ms, cls) {
      banner.className = 'cq-banner show ' + (cls || '');
      banner.style.setProperty('--bc', color);
      banner.innerHTML = '';
      banner.append(h('div', { class: 'cq-banner-t' }, title), sub ? h('div', { class: 'cq-banner-s' }, sub) : null);
      clearTimeout(bannerTimer);
      bannerTimer = setTimeout(() => { banner.classList.remove('show'); }, Math.max(400, ms * (SPEED() || 0.5)));
      return wait(ms * 0.75);
    }
    async function cardsFx(e, next) {
      const icons = { infantry: '🪖', cavalry: '🐎', artillery: '💣', wild: '⭐' };
      const fan = h('div', { class: 'cq-cardfx' });
      (e.cards || [{}, {}, {}]).forEach((c, i) => fan.appendChild(h('div', { class: 'cq-fcard', style: { '--i': i - 1, '--pc': pcolor(e.p) } }, h('span', null, icons[c.sym] || '🂠'), h('small', null, c.t >= 0 ? T[c.t].name : c.sym === 'wild' ? 'Wild' : ''))));
      fan.appendChild(h('div', { class: 'cq-cardval' }, `+${e.value} armies`));
      stage.appendChild(fan);
      CW.sound.play('good');
      await wait(1300);
      fan.classList.add('out');
      setTimeout(() => fan.remove(), 400);
      void next;
    }
    async function cardEarnedFx(e, next) {
      const mine = opts.me(next) === e.p;
      const c = h('div', { class: 'cq-cardfly', style: { '--pc': pcolor(e.p) } }, '🂠');
      stage.appendChild(c);
      if (mine) CW.sound.play('good');
      await wait(700);
      c.remove();
    }
    async function victoryFx(p, next) {
      const g = h('div', { class: 'cq-victory', style: { '--pc': pcolor(p) } }, h('div', { class: 'cq-crown' }, '👑'), h('div', { class: 'cq-vt' }, `${next.players[p].name} conquers the world!`));
      for (let i = 0; i < 40; i++) g.appendChild(h('i', { class: 'cq-conf', style: { left: Math.random() * 100 + '%', animationDelay: Math.random() * 1.2 + 's', background: i % 3 ? pcolor(p) : i % 2 ? '#ffe07a' : '#fff' } }));
      stage.appendChild(g);
      CW.sound.play('unlock');
      T.forEach(t => { const [x, y] = map.center(t.id); setTimeout(() => map.ring(x, y, pcolor(p), 4, 30, 700, 3), Math.random() * 1200); });
      await wait(2200);
      g.classList.add('out');
      setTimeout(() => g.remove(), 1600);
    }

    // ---------------------------------------------------------------- rendering
    function render() {
      if (destroyed) return;
      if (!animating) {
        const extra = [];
        if (myTurn() && s.phase === 'setup' && Q.claiming(s)) T.forEach(t => { if (s.owner[t.id] === -1) extra.push([t.id, 'claimable']); });
        map.paint(s, Object.assign({}, sel, { extra, mine: { p: s.turn, on: myTurn() && (s.phase === 'reinforce' || (s.phase === 'setup' && !Q.claiming(s))) } }));
      }
      renderBar(); renderPlayers(); renderHand(); renderLog(); renderConts();
    }
    function renderBar() {
      bar.innerHTML = '';
      const p = s.turn;
      if (s.phase === 'over') {
        bar.append(h('div', { class: 'cq-phase' }, chip(s.winner), h('b', null, `${name(s.winner)} conquered the world!`)),
          btn('Summary', 'btn-sm btn-primary', gameOver), opts.again ? btn('Play again', 'btn-sm', opts.again) : null);
        return;
      }
      const who = h('div', { class: 'cq-phase' }, chip(p), h('b', null, name(p)));
      if (animating || busy) { bar.append(who, h('span', { class: 'muted cq-wait' }, animating ? ' …' : ' sending…')); return; }
      if (!myTurn()) {
        const waiting = Q.isBot(s, p) ? 'is thinking…' : opts.mode === 'online' ? 'is playing…' : '';
        bar.append(who, h('span', { class: 'muted' }, ` ${waiting}`), ...deadlineEl());
        return;
      }
      if (opts.mode === 'local' && opts.humans() > 1) who.append(h('span', { class: 'muted' }, ' — your turn'));
      else who.append(h('span', { class: 'muted' }, ' — your turn'));
      bar.append(who);
      if (s.phase === 'setup' && Q.claiming(s)) {
        bar.append(h('span', { class: 'cq-instr' }, `Claim a grey territory · ${s.setup[p]} armies left to place`),
          btn(autoSetup ? 'Auto: on' : 'Auto-place', 'btn-sm' + (autoSetup ? ' btn-primary' : ''), toggleAuto), ...deadlineEl());
      } else if (s.phase === 'setup' || s.phase === 'reinforce') {
        bar.append(h('span', { class: 'cq-instr' }, s.phase === 'setup' ? `Place ${s.pool} (${s.setup[p]} left in all)` : s.pool ? `Place ${s.pool} armies` : 'Trade a card set to continue'));
        const seg = h('div', { class: 'seg' });
        for (const v of [1, 3, 5, 'all']) if (v === 'all' || v <= Math.max(1, s.pool)) seg.appendChild(h('button', { class: amount === v ? 'on' : '', onclick: () => { amount = v; CW.LS.set('cw_cq_amount', v); renderBar(); } }, v === 'all' ? 'All' : '+' + v));
        bar.append(seg);
        if (s.phase === 'reinforce' && Q.sets(s, p).length) bar.append(btn('Trade cards', 'btn-sm', () => tradeAuto()));
        if (s.phase === 'setup') bar.append(btn(autoSetup ? 'Auto: on' : 'Auto-place', 'btn-sm' + (autoSetup ? ' btn-primary' : ''), toggleAuto));
        bar.append(...deadlineEl());
      } else if (s.phase === 'attack') {
        if (sel.to != null) {
          const max = Math.min(3, s.armies[sel.from] - 1);
          const dice = sel.dice && sel.dice <= max ? sel.dice : max;
          const seg = h('div', { class: 'seg' });
          for (let d = 1; d <= max; d++) seg.appendChild(h('button', { class: d === dice ? 'on' : '', onclick: () => { sel.dice = d; renderBar(); } }, d + '🎲'));
          const odds = Q.battle(s.armies[sel.from] - 1, s.armies[sel.to]).win;
          bar.append(h('span', { class: 'cq-instr' }, `${T[sel.from].name} (${s.armies[sel.from]}) → ${T[sel.to].name} (${s.armies[sel.to]})`), seg,
            btn('Roll', 'btn-sm btn-primary', () => act({ type: 'attack', from: sel.from, to: sel.to, dice })),
            btn(`Blitz · ${Math.round(odds * 100)}%`, 'btn-sm btn-danger', () => act({ type: 'attack', from: sel.from, to: sel.to, blitz: true })),
            btn('Cancel', 'btn-sm', () => { sel = {}; render(); }));
        } else {
          bar.append(h('span', { class: 'cq-instr' }, sel.from != null ? `Attack from ${T[sel.from].name}: pick a highlighted enemy` : 'Attack: pick one of your territories (2+ armies)'),
            btn('End attacks', 'btn-sm', () => act({ type: 'endAttack' })));
        }
        bar.append(...deadlineEl());
      } else if (s.phase === 'occupy') {
        const o = s.occupy;
        let n = o.max;
        const out = h('b', null, String(n));
        const range = h('input', { type: 'range', min: o.min, max: o.max, value: n, oninput: e => { n = +e.target.value; out.textContent = n; } });
        bar.append(h('span', { class: 'cq-instr' }, `Move into ${T[o.to].name}:`), range, out, btn('Move', 'btn-sm btn-primary', () => act({ type: 'occupy', n })));
      } else if (s.phase === 'fortify') {
        if (sel.to != null) {
          const max = s.armies[sel.from] - 1;
          let n = Math.min(sel.n || max, max);
          const out = h('b', null, String(n));
          const range = h('input', { type: 'range', min: 1, max, value: n, oninput: e => { n = +e.target.value; out.textContent = n; } });
          bar.append(h('span', { class: 'cq-instr' }, `${T[sel.from].name} → ${T[sel.to].name}:`), range, out,
            btn('Move & end turn', 'btn-sm btn-primary', () => act({ type: 'fortify', from: sel.from, to: sel.to, n })), btn('Cancel', 'btn-sm', () => { sel = {}; render(); }));
        } else {
          bar.append(h('span', { class: 'cq-instr' }, sel.from != null ? 'Pick where to move them' : 'Fortify: move armies once between connected territories'),
            btn('End turn', 'btn-sm btn-primary', () => act({ type: 'endTurn' })));
        }
      }
    }
    function toggleAuto() { autoSetup = !autoSetup; renderBar(); maybeAutoSetup(); }
    function maybeAutoSetup() {
      if (!autoSetup || destroyed || busy || animating || !myTurn() || s.phase !== 'setup') { if (s.phase !== 'setup') autoSetup = false; return; }
      setTimeout(() => {
        if (!autoSetup || destroyed || busy || animating || !myTurn() || s.phase !== 'setup') return;
        const a = Q.botAction(Object.assign({}, s, { players: s.players.map((pl, i) => i === s.turn ? Object.assign({}, pl, { bot: 'normal' }) : pl) }));
        if (a) act(a);
      }, 60);
    }
    function tradeAuto() {
      const p = s.turn, all = Q.sets(s, p), chosen = [...pendingCards];
      const set = chosen.length === 3 && Q.validSet(chosen.map(i => s.players[p].cards[i])) ? chosen : all[0];
      pendingCards.clear();
      if (set) act({ type: 'trade', cards: set });
    }
    function renderPlayers() {
      playersEl.innerHTML = '';
      playersEl.append(h('div', { class: 'cq-sub' }, s.phase === 'setup' ? (Q.claiming(s) ? 'Claiming territories' : 'Placing starting armies') : `Round ${s.round}`));
      const sh = Q.shares(s);
      s.players.forEach((pl, i) => {
        const terr = s.owner.filter(o => o === i).length, arm = s.armies.reduce((a, x, t) => a + (s.owner[t] === i ? x : 0), 0);
        playersEl.append(h('div', { class: 'cq-pl' + (i === s.turn && s.phase !== 'over' ? ' turn' : '') + (pl.out ? ' out' : ''), style: { '--pc': pcolor(i) } },
          chip(i), h('span', { class: 'cq-pn' }, pl.name, pl.bot ? h('span', { class: 'muted small' }, ` · ${pl.bot} bot`) : pl.left ? h('span', { class: 'muted small' }, ' · left (bot plays)') : null, i === me() ? h('span', { class: 'muted small' }, ' · you') : null),
          pl.out ? h('span', { class: 'muted small' }, 'out') : h('span', { class: 'cq-ps' }, `${terr} 🏳 ${arm} ⚔ ${pl.cards.length} 🃏${s.phase === 'setup' ? ` · ${s.setup[i]} to place` : ` +${Q.income(s, i)}`}`),
          h('div', { class: 'cq-strength', style: { width: (pl.out ? 0 : sh[i]) + '%', background: pcolor(i) } })));
      });
    }
    function renderConts() {
      contEl.innerHTML = '';
      contEl.append(h('div', { class: 'cq-sub' }, 'Continent bonuses'));
      for (const c of Q.CONTINENTS) {
        const o = c.members.every(t => s.owner[t] === s.owner[c.members[0]]) ? s.owner[c.members[0]] : -1;
        const m = me(), mine = m >= 0 ? c.members.filter(t => s.owner[t] === m).length : 0;
        contEl.append(h('div', { class: 'cq-cont', style: { '--cc': CONT_COLOR[c.id] } },
          h('span', { class: 'cq-cdot' }), h('span', { class: 'cq-cname', style: o >= 0 ? { color: pcolor(o), fontWeight: 800 } : null }, c.name),
          m >= 0 ? h('span', { class: 'muted small' }, `${mine}/${c.members.length}`) : null, h('b', null, '+' + c.bonus)));
      }
    }
    function renderHand() {
      const m = me() >= 0 ? me() : (opts.humanList ? opts.humanList()[0] : -1);
      handEl.innerHTML = '';
      if (m == null || m < 0 || !s.players[m]) { handEl.classList.add('hidden'); return; }
      handEl.classList.remove('hidden');
      const hand = s.players[m].cards;
      handEl.append(h('div', { class: 'cq-sub' }, `${opts.mode === 'local' && opts.humans() > 1 ? name(m) + "'s" : 'Your'} cards (${hand.length})`, h('span', { class: 'muted small' }, ` · next set: +${Q.tradeValue(s.trades)}`)));
      if (!hand.length) handEl.append(h('div', { class: 'muted small' }, 'Conquer a territory during your turn to earn a card.'));
      const icons = { infantry: '🪖', cavalry: '🐎', artillery: '💣', wild: '⭐' };
      const row = h('div', { class: 'cq-cards' });
      hand.forEach((c, i) => {
        if (!c) return;
        row.append(h('button', {
          class: 'cq-card' + (pendingCards.has(i) ? ' on' : ''), title: c.t >= 0 ? T[c.t].name : 'Wild',
          onclick: () => { if (pendingCards.has(i)) pendingCards.delete(i); else if (pendingCards.size < 3) pendingCards.add(i); renderHand(); },
        }, h('span', null, icons[c.sym]), h('small', null, c.t >= 0 ? T[c.t].name : 'Wild')));
      });
      handEl.append(row);
      if (myTurn() && s.phase === 'reinforce' && hand.length >= 3)
        handEl.append(btn(pendingCards.size === 3 ? 'Trade selected' : 'Trade best set', 'btn-sm btn-primary', tradeAuto, { disabled: Q.sets(s, m).length ? null : true }));
    }
    function renderLog() {
      logEl.innerHTML = '';
      logEl.append(h('div', { class: 'cq-sub' }, 'Battle log'));
      const lines = s.log.slice(-40).reverse().map(e => {
        const who = e.p != null && s.players[e.p] ? s.players[e.p].name : '';
        const c = e.p != null ? pcolor(e.p) : null;
        let txt = null;
        switch (e.type) {
          case 'turn': txt = `— ${e.p === me() ? 'Your' : who + "'s"} turn: +${e.income} armies`; break;
          case 'battle': txt = `${who}: ${T[e.from].name} → ${T[e.to].name}, ${e.won ? 'conquered ⚑' : `−${e.aLoss}/−${e.dLoss}`}`; break;
          case 'trade': txt = `${who} traded cards for +${e.value}`; break;
          case 'eliminated': txt = `☠ ${who} was eliminated by ${s.players[e.by].name}`; break;
          case 'fortify': txt = `${who} moved ${e.n} to ${T[e.to].name}`; break;
          case 'resign': txt = `${who} left the game`; break;
          case 'win': txt = `🏆 ${who} wins!`; break;
          case 'place': if (e.claim) txt = `${who} claimed ${T[e.t].name}`; break;
        }
        return txt ? h('div', { class: 'small', style: c ? { borderLeftColor: c } : null }, txt) : null;
      }).filter(Boolean).slice(0, 18);
      lines.forEach(l => logEl.append(l));
    }
    function gameOver() {
      if (destroyed) return;
      const m = me() >= 0 ? me() : opts.humanList ? opts.humanList()[0] : 0;
      const mine = labels.filter(l => l.p === m);
      const counts = {};
      mine.forEach(l => { counts[l.kind] = (counts[l.kind] || 0) + 1; });
      const acc = Q.accuracy(mine.map(l => l.drop));
      const won = s.winner === m;
      if (won) CW.sound.play('unlock'); else CW.sound.play('end');
      CW.modal({
        title: won ? '🏆 You conquered the world!' : `${name(s.winner)} wins`,
        body: h('div', null,
          h('p', null, `Game over after ${s.round} rounds.`),
          acc != null ? h('div', { class: 'coach-summary' }, h('div', { class: 'sum-acc' }, h('div', { class: 'muted small' }, 'Your accuracy'), h('div', { class: 'big-stat' }, acc + '%')),
            h('div', { class: 'sum-counts' }, Q.KINDS.filter(k => counts[k]).map(k => h('span', { class: 'sum-chip ck-' + k }, h('b', null, COACH[k].sym), ' ', String(counts[k]), ' ', counts[k] > 1 ? COACH[k].plural : COACH[k].name)))) : null),
        actions: [{ label: 'Close' }].concat(opts.again ? [{ label: 'Play again', cls: 'btn-primary', onClick: opts.again }] : []),
      });
    }

    render();
    maybeAutoSetup();
    return {
      get state() { return latest; },
      update(next) { if (next.seq !== latest.seq) return update(next); return chain; },
      idle: () => chain,
      destroy() {
        destroyed = true; map.destroy(); if (hudRO) hudRO.disconnect(); clearTimeout(coachTimer); clearTimeout(bannerTimer);
        document.removeEventListener('fullscreenchange', onFs);
        if (document.fullscreenElement === stage) document.exitFullscreen().catch(() => {});
        document.body.classList.remove('cq-immersive');
        stage.remove();
      },
      render, renderBar: () => { if (!destroyed && !busy && !animating) renderBar(); },
    };
  }

  // ------------------------------------------------------------------ local games (vs bots / pass & play)
  function saveLocal(state, labels) { CW.LS.set(LS_KEY, { state, labels, at: Date.now() }); }
  function loadLocal() {
    const saved = CW.LS.get(LS_KEY);
    return saved && saved.state && saved.state.owner && saved.state.owner.length === Q.N ? saved : null;
  }
  function startLocal(players, deal) {
    const state = Q.newGame(players, Math.random, { deal });
    saveLocal(state, []);
    CW.go('#/conquest/play?t=' + Date.now());
  }
  CW.route('conquest', (view, parts, q) => {
    if (parts[0] === 'play') return localGame(view);
    if (parts[0] === 'room' && parts[1]) return roomPage(view, parts[1].toUpperCase());
    return lobby(view, q);
  });

  function localGame(view) {
    const saved = loadLocal();
    if (!saved) { CW.go('#/conquest'); return; }
    const humanIdx = () => saved.state.players.map((p, i) => (p.bot ? -1 : i)).filter(i => i >= 0);
    let timer = null, gv = null, alive = true;
    const labels = saved.labels || [];
    gv = GameView(view, saved.state, {
      mode: 'local', labels, sub: humanIdx().length > 1 ? 'Pass & play' : 'Vs bots',
      me: s => (s.players[s.turn] && !Q.isBot(s, s.turn) ? s.turn : humanIdx().length === 1 ? humanIdx()[0] : -1),
      humans: () => humanIdx().length, humanList: humanIdx,
      send: async a => { const next = Q.apply(gv.state, gv.state.turn, a); saveLocal(next, labels); schedule(); return next; },
      again: () => { const st = gv.state; startLocal(st.players.map(p => ({ name: p.name, bot: p.bot })), st.deal); },
      onExit: () => CW.go('#/conquest'),
      headButtons: [h('button', { class: 'cq-icon', title: 'Quit game', 'aria-label': 'Quit game', onclick: async () => { if (await CW.confirm('Quit this game?', 'The game will be deleted.', 'Quit', 'btn-danger')) { CW.LS.del(LS_KEY); CW.go('#/conquest'); } } }, '🏳')],
    });
    // bots move one action at a time, after the map has finished showing the last one
    function schedule() {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        await gv.idle();
        if (!alive) return;
        const s = gv.state;
        if (s.phase === 'over' || !Q.isBot(s, s.turn)) return;
        const a = Q.botAction(s);
        const next = Q.apply(s, s.turn, a);
        saveLocal(next, labels);
        await gv.update(next);
        schedule();
      }, SPEED() === 0 ? 30 : gv.state.phase === 'setup' ? 90 : gv.state.phase === 'attack' || gv.state.phase === 'occupy' ? 320 : 200);
    }
    schedule();
    return () => { alive = false; clearTimeout(timer); gv.destroy(); };
  }

  function rulesModal() {
    CW.modal({
      title: 'How to play World Conquest',
      body: h('div', { class: 'cq-rules' },
        h('p', null, `Conquer all ${Q.N} territories on 6 continents to win.`),
        h('p', null, h('b', null, 'Setup. '), 'Everyone starts with the same number of armies: 40 with 2 players, 35 with 3, 30 with 4, 25 with 5, 20 with 6. The territories are dealt out at random with one army on each, then you take turns placing the rest, up to 3 at a time.'),
        h('p', null, h('b', null, '1. Reinforce. '), 'Get armies equal to your territories ÷ 3 (at least 3), plus a bonus for every whole continent you hold. Trade 3 cards (three of a kind, one of each, or any with a wild) for 4, 6, 8, 10, 12, 15, then 5 more each time; +2 extra on a traded territory you own. Holding 5+ cards, you must trade.'),
        h('p', null, h('b', null, '2. Attack. '), 'From a territory with 2+ armies, attack a bordering enemy. You roll up to 3 dice (one fewer than your armies there), the defender up to 2. Highest dice are compared in pairs; ties go to the defender. Win the territory and move in at least as many armies as dice you rolled. Dashed lines are sea routes.'),
        h('p', null, h('b', null, '3. Fortify. '), 'Once per turn, move armies between two of your territories that are linked by a chain of your own territories (sea routes count). Leave at least 1 behind.'),
        h('p', null, 'Conquer at least one territory in a turn to earn a card. Knock a player out and you take their cards.'),
        h('p', { class: 'muted small' }, 'Drag to pan, pinch or scroll to zoom. Your choices are rated like chess moves — Brilliant to Blunder — by comparing them with the strongest option the computer finds.')),
      actions: [{ label: 'Got it', cls: 'btn-primary' }],
    });
  }

  // ------------------------------------------------------------------ lobby
  function lobby(view, q) {
    void q;
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🌍 World Conquest'), h('p', { class: 'muted' }, 'Command armies, take continents and conquer the world. Play bots, friends on one device, or people online.')),
      btn('📖 Rules', 'btn-sm', rulesModal)));
    const saved = loadLocal();
    if (saved && saved.state.phase !== 'over')
      view.appendChild(h('div', { class: 'banner', style: { marginBottom: '14px' } }, h('b', null, 'You have a game in progress. '), btn('Resume', 'btn-sm btn-primary', () => CW.go('#/conquest/play'))));
    view.appendChild(miniMap());
    const grid = h('div', { class: 'grid grid-2' });
    view.appendChild(grid);
    const me = store.profile.username || 'You';
    // territories are always dealt out at random (the engine still supports a classic claiming start)
    const deal = 'random';

    // vs bots
    let nBots = 3, level = 'normal';
    const botsSeg = h('div', { class: 'seg' }), lvSeg = h('div', { class: 'seg' });
    const paintSeg = () => {
      botsSeg.innerHTML = ''; lvSeg.innerHTML = '';
      for (let n = 1; n <= 5; n++) botsSeg.append(h('button', { class: n === nBots ? 'on' : '', onclick: () => { nBots = n; paintSeg(); } }, String(n)));
      for (const l of ['easy', 'normal', 'hard']) lvSeg.append(h('button', { class: l === level ? 'on' : '', onclick: () => { level = l; paintSeg(); } }, l[0].toUpperCase() + l.slice(1)));
    };
    paintSeg();
    const botNames = ['Atlas', 'Boudica', 'Cyrus', 'Dido', 'Ezana', 'Fenna'];
    grid.append(h('div', { class: 'card' }, h('h3', null, '🤖 Vs bots'),
      h('label', { class: 'field' }, h('span', null, 'Opponents'), botsSeg), h('label', { class: 'field' }, h('span', null, 'Difficulty'), lvSeg),
      btn('Start game', 'btn-primary', () => startLocal([{ name: me }].concat(botNames.slice(0, nBots).map(n => ({ name: n, bot: level }))), deal))));

    // pass & play
    const seats = [{ name: 'Player 1', bot: false }, { name: 'Player 2', bot: false }];
    const seatBox = h('div');
    const paintSeats = () => {
      seatBox.innerHTML = '';
      seats.forEach((st, i) => {
        const nameIn = h('input', { value: st.name, maxlength: 16, oninput: e => { st.name = e.target.value; } });
        const kind = h('select', { onchange: e => { st.bot = e.target.value === 'human' ? false : e.target.value; } },
          ['human', 'easy', 'normal', 'hard'].map(v => h('option', { value: v, selected: (st.bot || 'human') === v ? true : null }, v === 'human' ? 'Human' : v[0].toUpperCase() + v.slice(1) + ' bot')));
        seatBox.append(h('div', { class: 'cq-seat' }, h('span', { class: 'cq-dot', style: { background: pcolor(i) } }), nameIn, kind,
          seats.length > 2 ? h('button', { class: 'x-btn', 'aria-label': 'Remove seat', onclick: () => { seats.splice(i, 1); paintSeats(); } }, '×') : null));
      });
    };
    paintSeats();
    grid.append(h('div', { class: 'card' }, h('h3', null, '👥 Pass & play'), h('p', { class: 'muted small' }, 'Take turns on this device. Mix in bots if you like.'), seatBox,
      h('div', { class: 'btn-row' }, btn('+ Seat', 'btn-sm', () => { if (seats.length < 6) { seats.push({ name: 'Player ' + (seats.length + 1), bot: false }); paintSeats(); } }),
        btn('Start', 'btn-primary', () => startLocal(seats.map((st, i) => ({ name: (st.name || '').trim().slice(0, 16) || Q.COLORS[i].name, bot: st.bot })), deal)))));

    // online
    let max = 4, fill = 'normal';
    const maxSeg = h('div', { class: 'seg' }), fillSel = h('select', { onchange: e => { fill = e.target.value; } },
      [['', 'Wait for people'], ['easy', 'Fill with easy bots'], ['normal', 'Fill with normal bots'], ['hard', 'Fill with hard bots']].map(([v, l]) => h('option', { value: v, selected: v === fill ? true : null }, l)));
    const paintMax = () => { maxSeg.innerHTML = ''; for (let n = 2; n <= 6; n++) maxSeg.append(h('button', { class: n === max ? 'on' : '', onclick: () => { max = n; paintMax(); } }, String(n))); };
    paintMax();
    const codeIn = h('input', { placeholder: 'Room code', maxlength: 6, style: { textTransform: 'uppercase' } });
    const openList = h('div', { class: 'cq-open' }, h('div', { class: 'muted small' }, 'Loading open rooms…'));
    grid.append(h('div', { class: 'card' }, h('h3', null, '🌐 Online'),
      h('label', { class: 'field' }, h('span', null, 'Players'), maxSeg), h('label', { class: 'field' }, h('span', null, 'Empty seats'), fillSel),
      btn('Create room', 'btn-primary', async () => {
        try { await CW.online.ensure(); const d = await CW.api.req('/api/conquest/create', { token: CW.online.token, body: { max, bots: fill || null, deal } }); CW.go('#/conquest/room/' + d.code); }
        catch (e) { CW.toast(e.message, 'bad'); }
      }),
      h('div', { class: 'row', style: { marginTop: '12px', gap: '8px' } }, codeIn, btn('Join', '', () => { const c = codeIn.value.trim().toUpperCase(); if (c) CW.go('#/conquest/room/' + c); })),
      h('div', { class: 'cq-sub', style: { marginTop: '12px' } }, 'Open rooms'), openList));
    (async () => {
      try {
        await CW.online.ensure();
        const d = await CW.api.req('/api/conquest/open', { token: CW.online.token });
        openList.innerHTML = '';
        if (!d.rooms.length) openList.append(h('div', { class: 'muted small' }, 'No open rooms right now — create one!'));
        for (const r of d.rooms) openList.append(h('a', { class: 'cq-room', href: '#/conquest/room/' + r.code }, h('b', null, r.host), h('span', { class: 'muted small' }, ` ${r.seats}/${r.max} players`), h('span', { class: 'badge' }, 'Join')));
      } catch (e) { openList.innerHTML = ''; openList.append(h('div', { class: 'muted small' }, e.message)); }
    })();
  }
  /** A small static picture of the map for the lobby, coloured by continent. */
  function miniMap() {
    const svg = sv('svg', { viewBox: `0 0 ${W} ${H}`, class: 'cq-mini', role: 'img', 'aria-label': 'The World Conquest map: 42 territories on 6 continents' });
    sv('rect', { x: 0, y: 0, width: W, height: H, fill: '#0f2b45', rx: 24 }, svg);
    for (const t of T) sv('path', { d: M.terr[t.key].d, fill: CONT_COLOR[t.continent], 'fill-rule': 'evenodd', 'fill-opacity': 0.85, stroke: CONT_COLOR[t.continent], 'stroke-width': 0.8 }, svg);
    sv('path', { d: M.border, fill: 'none', stroke: '#0b1119', 'stroke-width': 1.6 }, svg);
    const legend = h('div', { class: 'cq-mini-legend' }, Q.CONTINENTS.map(c => h('span', null, h('i', { style: { background: CONT_COLOR[c.id] } }), `${c.name} · ${c.members.length} · +${c.bonus}`)));
    return h('div', { class: 'card cq-mini-card' }, svg, legend);
  }

  // ------------------------------------------------------------------ online room
  function roomPage(view, code) {
    let alive = true, gv = null, room = null, timer = null, joinTried = false;
    const head = h('div', { class: 'page-head' }, h('div', null, h('h1', null, '🌍 World Conquest'), h('p', { class: 'muted' }, 'Room ' + code)),
      h('div', { class: 'btn-row' }, btn('Rules', 'btn-sm', rulesModal), btn('Leave', 'btn-sm', leave)));
    const body = h('div');
    view.append(head, body);
    const req = (path, b) => CW.api.req(path, { token: CW.online.token, body: b });
    const labels = [];
    async function poll() {
      if (!alive) return;
      try {
        if (!CW.online.token) await CW.online.ensure();
        if (gv) await Promise.race([gv.idle(), new Promise(r => setTimeout(r, 15000))]); // let the map catch up first
        let d = await req(`/api/conquest/room/${code}${gv ? '?seq=' + gv.state.seq : ''}`);
        if (d.room.me < 0 && d.room.status === 'waiting' && !joinTried) { joinTried = true; d = await req('/api/conquest/join', { code }); }
        show(d);
      } catch (e) {
        if (e.status === 404) { body.innerHTML = ''; body.append(h('div', { class: 'card' }, 'This room does not exist or has closed. ', h('a', { href: '#/conquest' }, 'Back to the lobby'))); return; }
        CW.toast(e.message, 'bad');
      }
      if (alive) timer = setTimeout(poll, room && room.status === 'playing' ? 1500 : 2500);
    }
    function show(d) {
      room = d.room;
      if (room.status === 'waiting') return waiting();
      if (!d.state) return; // unchanged since our last poll
      if (d.state.owner.length !== Q.N) { body.innerHTML = ''; body.append(h('div', { class: 'card' }, 'This room was started on an older map. ', h('a', { href: '#/conquest' }, 'Start a new one'))); return; }
      if (!gv) {
        body.innerHTML = '';
        gv = GameView(body, d.state, {
          mode: 'online', labels, sub: 'Room ' + code,
          me: () => room.me,
          send: async a => { const r = await req('/api/conquest/act', { code, action: a, seq: gv.state.seq }); room = r.room; return r.state; },
          deadline: () => room.deadline ? h('span', { class: 'muted small cq-clock' }, ` ⏱ ${Math.max(0, Math.round((room.deadline - Date.now()) / 1000))}s`) : null,
          onExit: leave,
        });
      } else gv.update(d.state);
    }
    function waiting() {
      body.innerHTML = '';
      const link = location.origin + location.pathname + '#/conquest/room/' + code;
      const isHost = room.me === 0;
      body.append(h('div', { class: 'card cq-waiting' },
        h('h3', null, `Waiting for players (${room.seats.length}/${room.max})`),
        room.seats.map((st, i) => h('div', { class: 'cq-pl' }, h('span', { class: 'cq-dot', style: { background: pcolor(i) } }), h('span', null, st.name, i === 0 ? h('span', { class: 'muted small' }, ' · host') : null, i === room.me ? h('span', { class: 'muted small' }, ' · you') : null))),
        room.bots ? h('p', { class: 'muted small' }, `Empty seats will be filled with ${room.bots} bots when the game starts.`) : null,
        h('p', { class: 'muted small' }, room.deal === 'claim' ? 'Classic start: players take turns claiming territories.' : 'Territories are dealt out at random.'),
        h('div', { class: 'row', style: { gap: '8px', flexWrap: 'wrap' } }, h('code', { class: 'cq-code' }, code),
          btn('Copy invite link', 'btn-sm', () => CW.copy(link)), btn('Share', 'btn-sm', () => CW.share(link, 'Join my World Conquest game'))),
        isHost ? btn(room.seats.length + (room.bots ? room.max - room.seats.length : 0) >= 2 ? 'Start game' : 'Need 2+ players', 'btn-primary', async () => {
          try { show(await req('/api/conquest/start', { code })); } catch (e) { CW.toast(e.message, 'bad'); }
        }, { disabled: room.seats.length + (room.bots ? room.max - room.seats.length : 0) >= 2 ? null : true, style: { marginTop: '12px' } })
          : h('p', { class: 'muted' }, room.me >= 0 ? 'Waiting for the host to start…' : 'This room is full.')));
    }
    async function leave() {
      if (room && room.status === 'playing' && room.me >= 0 && gv && gv.state.phase !== 'over' && !(await CW.confirm('Leave the game?', 'A bot will take over your armies.', 'Leave', 'btn-danger'))) return;
      try { if (room && room.me >= 0) await req('/api/conquest/leave', { code }); } catch (e) { /* leaving anyway */ }
      CW.go('#/conquest');
    }
    poll();
    const tick = setInterval(() => { if (gv && room && room.deadline && room.status === 'playing') gv.renderBar(); }, 1000); // turn countdown
    return () => { alive = false; clearTimeout(timer); clearInterval(tick); if (gv) gv.destroy(); };
  }

  CW.conquest = { MapView, GameView };
})();

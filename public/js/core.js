/* Chess World — core: helpers, sound, profile storage & sync, server API, Elo, skins, router, engine. */
(function () {
  'use strict';
  const CW = window.CW = {};

  // ------------------------------------------------------------ DOM helpers
  CW.$ = (s, el) => (el || document).querySelector(s);
  CW.$$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  CW.esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  /** h('div', {class:'x', onclick: fn}, child, 'text', [children]) */
  CW.h = function h(tag, attrs) {
    const el = document.createElement(tag);
    if (attrs) for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'text') el.textContent = v;
      else if (k === 'style' && typeof v === 'object') { for (const p in v) { if (p.startsWith('--')) el.style.setProperty(p, v[p]); else el.style[p] = v[p]; } }
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else el.setAttribute(k, v === true ? '' : v);
    }
    const add = c => {
      if (c == null || c === false) return;
      if (Array.isArray(c)) c.forEach(add);
      else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
    };
    for (let i = 2; i < arguments.length; i++) add(arguments[i]);
    return el;
  };
  const h = CW.h;

  CW.toast = function (msg, type) {
    const t = h('div', { class: 'toast ' + (type || '') }, msg);
    CW.$('#toasts').appendChild(t);
    setTimeout(() => { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; }, 2600);
    setTimeout(() => t.remove(), 3000);
  };

  /** modal({title, body: Node|string, actions:[{label, cls, onClick}], onClose, dismissable}) */
  CW.modal = function (o) {
    const bg = h('div', { class: 'modal-bg' });
    const close = () => { bg.remove(); document.removeEventListener('keydown', key); if (o.onClose) o.onClose(); };
    const key = e => { if (e.key === 'Escape' && o.dismissable !== false) close(); };
    const body = typeof o.body === 'string' ? h('div', { html: o.body }) : o.body;
    const foot = h('div', { class: 'modal-foot' });
    (o.actions || []).forEach(a => foot.appendChild(h('button', {
      class: 'btn ' + (a.cls || ''), onclick: () => { if (a.onClick && a.onClick() === false) return; close(); },
    }, a.label)));
    const m = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
      h('div', { class: 'modal-head' }, h('h2', null, o.title || ''), o.dismissable === false ? null : h('button', { class: 'x-btn', 'aria-label': 'Close', onclick: close }, '×')),
      h('div', { class: 'modal-body' }, body),
      (o.actions && o.actions.length) ? foot : null);
    bg.appendChild(m);
    bg.addEventListener('pointerdown', e => { if (e.target === bg && o.dismissable !== false) close(); });
    document.addEventListener('keydown', key);
    document.body.appendChild(bg);
    return { close, el: m };
  };
  CW.confirm = (title, text, okLabel, cls) => new Promise(res => {
    let done = false;
    CW.modal({
      title, body: h('p', null, text),
      actions: [{ label: 'Cancel', onClick: () => { done = true; res(false); } }, { label: okLabel || 'OK', cls: cls || 'btn-primary', onClick: () => { done = true; res(true); } }],
      onClose: () => { if (!done) res(false); },
    });
  });

  CW.fmtClock = ms => {
    ms = Math.max(0, ms);
    const s = Math.floor(ms / 1000), m = Math.floor(s / 60), sec = s % 60;
    if (ms < 10000) return `${m}:${String(sec).padStart(2, '0')}.${Math.floor(ms % 1000 / 100)}`;
    if (m >= 60) return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
    return `${m}:${String(sec).padStart(2, '0')}`;
  };
  CW.timeAgo = t => {
    const s = (Date.now() - t) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm ago';
    if (s < 86400) return Math.floor(s / 3600) + 'h ago';
    return Math.floor(s / 86400) + 'd ago';
  };

  // ------------------------------------------------------------ sound (synthesised, no files)
  let actx = null;
  function ac() {
    if (!actx) { try { actx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; } }
    if (actx.state === 'suspended') actx.resume();
    return actx;
  }
  function tone(freq, dur, type, vol, when) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + (when || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function sweep(f0, f1, dur, type, vol, when) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + (when || 0);
    const o = a.createOscillator(), g = a.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol || 0.2, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(a.destination); o.start(t); o.stop(t + dur + 0.02);
  }
  function noise(dur, freq, vol, when, kind) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + (when || 0);
    const len = Math.floor(a.sampleRate * dur), buf = a.createBuffer(1, len, a.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = kind || 'bandpass'; f.frequency.value = freq; f.Q.value = 0.9;
    const g = a.createGain(); g.gain.value = vol;
    src.connect(f); f.connect(g); g.connect(a.destination); src.start(t);
  }
  function knock(vol, freq, when) {
    const a = ac(); if (!a) return;
    const t = a.currentTime + (when || 0);
    const len = Math.floor(a.sampleRate * 0.06);
    const buf = a.createBuffer(1, len, a.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 4);
    const src = a.createBufferSource(); src.buffer = buf;
    const f = a.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 1400; f.Q.value = 1.2;
    const g = a.createGain(); g.gain.value = vol || 0.8;
    src.connect(f); f.connect(g); g.connect(a.destination); src.start(t);
    tone((freq || 1400) / 6, 0.07, 'sine', (vol || 0.8) * 0.25, when);
  }
  CW.sound = {
    play(name) {
      if (!CW.store || !CW.store.settings().sound) return;
      try {
        switch (name) {
          case 'move': knock(0.9, 1500); break;
          case 'capture': knock(1.2, 900); knock(0.6, 1600, 0.035); break;
          case 'check': tone(880, 0.12, 'triangle', 0.18); tone(660, 0.16, 'triangle', 0.16, 0.1); break;
          case 'castle': knock(0.8, 1500); knock(0.8, 1300, 0.09); break;
          case 'start': tone(523, 0.15, 'triangle', 0.15); tone(659, 0.15, 'triangle', 0.15, 0.1); tone(784, 0.25, 'triangle', 0.15, 0.2); break;
          case 'end': tone(784, 0.18, 'triangle', 0.15); tone(659, 0.18, 'triangle', 0.15, 0.13); tone(523, 0.35, 'triangle', 0.15, 0.26); break;
          case 'good': tone(660, 0.12, 'sine', 0.2); tone(990, 0.22, 'sine', 0.2, 0.09); break;
          case 'bad': tone(200, 0.25, 'sawtooth', 0.08); break;
          case 'unlock': [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, 0.3, 'triangle', 0.14, i * 0.08)); break;
          case 'tick': tone(1200, 0.03, 'square', 0.03); break;
          // kill animations (Universe)
          case 'k-shot': knock(1.4, 2600); sweep(1800, 300, 0.09, 'square', 0.05); knock(0.9, 700, 0.13); break;
          case 'k-stomp': sweep(180, 50, 0.22, 'sine', 0.5, 0.17); knock(1.3, 380, 0.17); knock(0.7, 900, 0.2); break;
          case 'k-slash': noise(0.18, 3800, 0.5, 0, 'highpass'); noise(0.12, 5200, 0.35, 0.09, 'highpass'); tone(1900, 0.18, 'triangle', 0.05, 0.16); break;
          case 'k-smash': knock(1.5, 260, 0.16); noise(0.35, 900, 0.6, 0.17, 'lowpass'); knock(0.8, 1700, 0.24); break;
          case 'k-zap': noise(0.28, 2400, 0.45, 0, 'bandpass'); sweep(2400, 120, 0.3, 'sawtooth', 0.06); break;
          case 'k-punch': knock(1.5, 500, 0.15); sweep(400, 90, 0.15, 'sine', 0.4, 0.15); break;
        }
      } catch (e) { /* audio unavailable */ }
    },
  };
  CW.moveSound = mv => {
    if (!mv) return;
    if (mv.san.includes('+') || mv.san.includes('#')) CW.sound.play('check');
    else if (mv.flags.includes('k') || mv.flags.includes('q')) CW.sound.play('castle');
    else if (mv.captured) { if (!(CW.look && CW.look.killFx())) CW.sound.play('capture'); } // kill animations bring their own sound
    else CW.sound.play('move');
  };

  // ------------------------------------------------------------ Elo
  CW.elo = {
    expected: (a, b) => 1 / (1 + Math.pow(10, (b - a) / 400)),
    k: (games, rating) => games < 30 ? 40 : rating < 2000 ? 20 : 10,
    next(rating, opp, score, games) { if (score === 0.5) return rating; return Math.max(100, Math.round(rating + this.k(games, rating) * (score - this.expected(rating, opp)))); },
  };

  // ------------------------------------------------------------ profile store
  const START = 100;
  const RATING_EPOCH = 2; // must match the servers: a new number resets ratings, peaks, puzzles solved and skins
  const DEFAULT_SETTINGS = { skin: 'classic', board: 'meadow', sound: true, coords: true, showDests: true, autoQueen: false, animation: true, autoFlip: false, coach: true, bg: 'none', killFx: true, killStyle: 'epic', killTheme: 'classic', othersSkins: true, trails: true, celebrate: true };
  function defaultProfile(username) {
    return {
      v: 1, username: username || null, ratingEpoch: RATING_EPOCH,
      ratings: { bots: START, puzzles: START, online: START },
      peaks: { bots: START, puzzles: START, online: START },
      games: { bots: { w: 0, l: 0, d: 0 }, online: { w: 0, l: 0, d: 0 } },
      history: { bots: [START], puzzles: [START], online: [] },
      puzzlesSolved: 0, recent: [],
      progress: { lessons: {}, solved: {}, rushBest: 0, coordsBest: 0, drills: {}, botWins: {}, achievements: {}, settings: Object.assign({}, DEFAULT_SETTINGS) },
      dirty: false,
    };
  }
  function normalize(p) {
    const stale = !p || p.ratingEpoch !== RATING_EPOCH;
    const d = defaultProfile(p && p.username);
    p = Object.assign(d, p || {});
    p.ratings = Object.assign({}, d.ratings, p.ratings);
    p.peaks = Object.assign({}, d.peaks, p.peaks);
    p.games = Object.assign({}, d.games, p.games);
    p.history = Object.assign({}, d.history, p.history);
    p.progress = Object.assign(defaultProfile().progress, p.progress || {});
    p.progress.settings = Object.assign({}, DEFAULT_SETTINGS, p.progress.settings || {});
    for (const k of ['lessons', 'solved', 'drills', 'botWins', 'achievements']) if (!p.progress[k] || typeof p.progress[k] !== 'object') p.progress[k] = {};
    if (!Array.isArray(p.recent)) p.recent = [];
    if (stale) {
      // (d is p itself after the merge above, so build the fresh values here)
      p.ratings = { bots: START, puzzles: START, online: START }; p.history = { bots: [START], puzzles: [START], online: [] };
      p.peaks = { bots: 0, puzzles: 0, online: 0 }; p.puzzlesSolved = 0; p.progress.settings.skin = 'classic';
      p.ratingEpoch = RATING_EPOCH;
    }
    return p;
  }
  const LS = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage full or blocked */ } },
    del(k) { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } },
  };
  CW.LS = LS;

  const store = CW.store = {
    session: LS.get('cw_session'), // {token, username}
    profile: null,
    key() { return 'cw_profile:' + (this.session ? this.session.username.toLowerCase() : 'guest'); },
    load() { this.profile = normalize(LS.get(this.key()) || defaultProfile(this.session && this.session.username)); return this.profile; },
    save() { LS.set(this.key(), this.profile); },
    settings() { return this.profile ? this.profile.progress.settings : DEFAULT_SETTINGS; },
    setSetting(k, v) { this.update(p => { p.progress.settings[k] = v; }); },
    /** mutate the profile, persist, and sync to server if signed in */
    update(fn) {
      const before = CW.skins ? CW.skins.unlockedIds() : [];
      fn(this.profile);
      if (this.session) this.profile.dirty = true;
      this.save();
      CW.sync.schedule();
      if (CW.skins) CW.skins.checkUnlocks(before);
      document.dispatchEvent(new CustomEvent('cw:profile'));
    },
    isGuest() { return !this.session; },
    displayName() { return this.session ? this.session.username : 'Guest'; },
    defaultProfile, normalize,
  };

  // ------------------------------------------------------------ server API
  const cfg = window.CW_CONFIG || {};
  CW.api = {
    base: (cfg.apiBase || '').replace(/\/$/, ''),
    online: null,
    stats: null,
    async req(path, opts) {
      opts = opts || {};
      const headers = { 'Content-Type': 'application/json' };
      const tok = opts.token || (store.session && store.session.token) || (opts.guest && CW.online && CW.online.token);
      if (tok) headers.Authorization = 'Bearer ' + tok;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), opts.timeout || 12000);
      let res;
      try {
        res = await fetch(this.base + path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers, body: opts.body ? JSON.stringify(opts.body) : undefined, signal: ctrl.signal });
      } catch (e) {
        clearTimeout(timer);
        this.setOnline(false);
        throw new Error('Cannot reach the Chess World server');
      }
      clearTimeout(timer);
      let data = null;
      try { data = await res.json(); } catch (e) { /* not json */ }
      if (!res.ok || !data) {
        const err = new Error((data && data.error) || `Server error (${res.status})`);
        err.status = res.status; err.data = data;
        if (data && data.banned && store.session && tok === store.session.token) CW.auth.banned(data.error);
        throw err;
      }
      return data;
    },
    async check() {
      try {
        const d = await this.req('/api/health', { timeout: 5000 });
        this.realtime = (d && d.realtime) || 'sse'; // 'poll' on serverless hosts such as Netlify
        this.setOnline(!!(d && d.name === 'Chess World'));
      } catch (e) { this.setOnline(false); }
      if (this.online) this.refreshStats();
      return this.online;
    },
    /** fetch who is online / queuing / playing (fires cw:stats) */
    refreshStats() {
      return this.req('/api/stats').then(s => { this.stats = s; document.dispatchEvent(new CustomEvent('cw:stats')); return s; }).catch(() => null);
    },
    setOnline(v) {
      if (this.online === v) return;
      this.online = v;
      document.dispatchEvent(new CustomEvent('cw:online', { detail: v }));
      if (v) CW.sync.schedule(0);
    },
  };

  // ------------------------------------------------------------ progress sync
  function serverToProfile(u, prev) {
    const p = normalize({
      username: u.username, ratings: u.ratings, peaks: u.peaks, games: u.games, history: u.history, ratingEpoch: u.ratingEpoch,
      universe: !!u.universe, senpai: !!u.senpai, tags: Array.isArray(u.tags) ? u.tags : [], membership: u.membership || null,
      puzzlesSolved: u.puzzlesSolved, recent: u.recent, progress: Object.assign({}, prev ? prev.progress : {}, u.progress || {}),
    });
    // achievements are only ever earned, never lost: keep the union of both sides
    if (prev && prev.progress && prev.progress.achievements) p.progress.achievements = Object.assign({}, prev.progress.achievements, p.progress.achievements);
    if (!p.history.bots.length) p.history.bots = [p.ratings.bots];
    if (!p.history.puzzles.length) p.history.puzzles = [p.ratings.puzzles];
    return p;
  }
  function payload(p) {
    return {
      ratings: { bots: p.ratings.bots, puzzles: p.ratings.puzzles }, peaks: p.peaks, games: { bots: p.games.bots },
      history: { bots: p.history.bots, puzzles: p.history.puzzles }, puzzlesSolved: p.puzzlesSolved,
      progress: p.progress, recentBots: p.recent.filter(r => r.kind === 'bots'), ratingEpoch: p.ratingEpoch,
    };
  }
  CW.sync = {
    timer: null,
    schedule(delay) {
      if (!store.session) return;
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.push(), delay == null ? 1500 : delay);
    },
    async push() {
      if (!store.session || !store.profile.dirty || CW.api.online === false) return;
      try {
        const d = await CW.api.req('/api/progress', { body: payload(store.profile) });
        const keepSettings = store.profile.progress.settings;
        store.profile = serverToProfile(d.user, store.profile);
        store.profile.progress.settings = keepSettings;
        store.profile.dirty = false;
        store.save();
        document.dispatchEvent(new CustomEvent('cw:profile'));
      } catch (e) {
        if (e.status === 401) CW.auth.expired();
      }
    },
    /** called at startup when the server is reachable */
    async pull() {
      if (!store.session) return;
      try {
        if (store.profile.dirty) await this.push();
        const d = await CW.api.req('/api/me');
        if (d.user) {
          const settings = store.profile.progress.settings;
          store.profile = serverToProfile(d.user, store.profile);
          store.profile.progress.settings = settings;
          store.save();
          document.dispatchEvent(new CustomEvent('cw:profile'));
        }
      } catch (e) { if (e.status === 401) CW.auth.expired(); }
    },
    payload, serverToProfile,
  };

  CW.auth = {
    async register(username, password, code) {
      const guest = store.profile;
      const d = await CW.api.req('/api/register', { body: Object.assign({ username, password, progress: payload(guest) }, code ? { code } : {}) });
      this._start(d);
    },
    async login(username, password) {
      const d = await CW.api.req('/api/login', { body: { username, password } });
      this._start(d);
    },
    _start(d) {
      store.session = { token: d.token, username: d.user.username };
      LS.set('cw_session', store.session);
      const local = normalize(LS.get(store.key()));
      store.profile = serverToProfile(d.user, local);
      store.save();
      if (CW.online) CW.online.reset();
      document.dispatchEvent(new CustomEvent('cw:auth'));
      document.dispatchEvent(new CustomEvent('cw:profile'));
    },
    async logout() {
      try { await CW.sync.push(); await CW.api.req('/api/logout', { method: 'POST' }); } catch (e) { /* offline is fine */ }
      store.session = null;
      LS.del('cw_session');
      store.load();
      if (CW.online) CW.online.reset();
      document.dispatchEvent(new CustomEvent('cw:auth'));
      document.dispatchEvent(new CustomEvent('cw:profile'));
    },
    /** senpai banned this account: sign out on this device and say why */
    banned(msg) {
      if (!store.session) return;
      store.session = null; LS.del('cw_session'); store.load();
      if (CW.online) CW.online.reset();
      document.dispatchEvent(new CustomEvent('cw:auth'));
      document.dispatchEvent(new CustomEvent('cw:profile'));
      CW.modal({ title: '⛔ Account banned', body: h('p', null, msg || 'This account has been banned.'), actions: [{ label: 'OK', cls: 'btn-primary' }] });
      CW.go('#/');
    },
    expired() {
      store.session = null; LS.del('cw_session'); store.load();
      CW.toast('Your session expired — please sign in again', 'bad');
      document.dispatchEvent(new CustomEvent('cw:auth'));
      document.dispatchEvent(new CustomEvent('cw:profile'));
    },
  };

  // ------------------------------------------------------------ skins & unlocks
  CW.skins = {
    peak() { const p = store.profile; return p ? Math.max(p.peaks.bots || 0, p.peaks.online || 0) : 0; },
    solved() { return store.profile ? store.profile.puzzlesSolved || 0 : 0; },
    unlocked(skin) {
      if (skin.universe) return CW.universe.has();
      if (skin.achievement) return !!(store.profile && store.profile.progress.achievements[skin.achievement]);
      return skin.puzzles ? this.solved() >= skin.puzzles : skin.unlock <= this.peak();
    },
    unlockedIds() { return Pieces.SKINS.filter(s => this.unlocked(s)).map(s => s.id); },
    next() { return Pieces.SKINS.find(s => !s.puzzles && !s.achievement && s.unlock > this.peak()) || null; },
    nextPuzzle() { return Pieces.SKINS.find(s => s.puzzles && s.puzzles > this.solved()) || null; },
    checkUnlocks(beforeIds) {
      const fresh = Pieces.SKINS.filter(s => !s.universe && !beforeIds.includes(s.id) && this.unlocked(s));
      if (!fresh.length) return;
      const now = this.peak();
      setTimeout(() => {
        CW.sound.play('unlock');
        const s = fresh[fresh.length - 1];
        CW.modal({
          title: '🎉 New skin unlocked!',
          body: h('div', null,
            h('div', { class: 'unlock-art' }, ['k', 'q', 'n'].map(t => h('img', { src: Pieces.pieceUrl(s.id, 'w', t), alt: '' })), ['n', 'q', 'k'].map(t => h('img', { src: Pieces.pieceUrl(s.id, 'b', t), alt: '' }))),
            s.achievement
              ? h('p', { style: { textAlign: 'center' } }, 'Achievement earned: ', h('b', null, fresh.map(x => (CW.achievements.byId[x.achievement] || {}).name || x.name).join(', ')), '. You unlocked the ', h('b', null, fresh.map(x => x.name).join(', ')), ' skin!')
              : h('p', { style: { textAlign: 'center' } }, s.puzzles ? `You solved ${this.solved()} puzzles` : `You reached a peak rating of ${now}`, ' and unlocked ', h('b', null, fresh.map(x => x.name).join(', ')), '!')),
          actions: [{ label: 'Later' }, { label: 'Use it now', cls: 'btn-primary', onClick: () => { store.setSetting('skin', s.id); CW.toast('Skin equipped: ' + s.name, 'good'); } }],
        });
      }, 900);
    },
  };

  // ------------------------------------------------------------ Universe (premium membership; see js/universe.js)
  CW.universe = {
    /** Universe perks are for signed-in members (and senpai); the server decides who is one */
    has() {
      const p = store.profile;
      if (!(store.session && p)) return false;
      if (p.senpai) return true;
      const until = p.membership && p.membership.until;
      return !!p.universe && !(until && until < Date.now()); // a trial or timed grant ends on its own
    },
    senpai() { const p = store.profile; return !!(store.session && p && p.senpai); },
    membership() { const p = store.profile; return (store.session && p && p.membership) || {}; },
    canTrial() { return !!store.session && !this.has() && !this.membership().trialUsed; },
    /** the free trial: once per account */
    async startTrial() {
      if (!store.session) { CW.authModal('register'); return; }
      try {
        await CW.api.req('/api/universe/trial', { body: {} });
        await CW.sync.pull();
        CW.applyBackground();
        CW.sound.play('unlock');
        CW.toast(`🌌 Universe is yours for ${Universe.TRIAL_DAYS} days. Enjoy!`, 'good');
        document.dispatchEvent(new CustomEvent('cw:profile'));
      } catch (e) { CW.toast(e.message, 'bad'); }
    },
    /** explain the perk, offer the trial or a preview, and point to the Universe page */
    upsell(what, preview) {
      const acts = [{ label: 'Not now' }];
      if (preview) acts.push({ label: '▶ Preview', onClick: () => { preview(); } });
      acts.push(this.canTrial() || !store.session
        ? { label: `Try free for ${Universe.TRIAL_DAYS} days`, cls: 'btn-primary', onClick: () => { this.startTrial(); } }
        : { label: 'See Universe', cls: 'btn-primary', onClick: () => CW.go('#/universe') });
      CW.modal({
        title: '🌌 ' + what + ' is a Universe perk',
        body: h('div', null, h('p', null, 'Universe members get animated skins everyone sees, kill animations, a victory finisher, emotes, free chat, custom armies and clocks, backgrounds and a Universe name tag.'),
          h('p', { class: 'muted small' }, `${Universe.PRICE.month} a month or ${Universe.PRICE.year} a year. Never pay-to-win. `, h('a', { href: '#/universe' }, 'See everything')),
          !store.session ? h('p', { class: 'muted small' }, 'Create a free account to start your trial.') : null),
        actions: acts,
      });
    },
  };
  /** the skin / board / background to actually use: Universe ones fall back when you are not a member */
  CW.look = {
    skin() { const id = store.settings().skin, sk = Pieces.SKINS.find(x => x.id === id); return sk && CW.skins.unlocked(sk) ? id : 'classic'; },
    board() { const id = store.settings().board, b = Pieces.BOARDS.find(x => x.id === id); return b && (!b.universe || CW.universe.has()) ? id : 'meadow'; },
    /** false, or the kill animation style for the board: { style: 'epic' | 'quick', theme } */
    killFx() { const st = store.settings(); return CW.universe.has() && st.killFx !== false ? { style: st.killStyle || 'epic', theme: st.killTheme || 'classic' } : false; },
  };
  CW.BACKGROUNDS = [['none', 'None'], ['nebula', 'Nebula'], ['aurora', 'Aurora'], ['ocean', 'Deep ocean'], ['sunset', 'Sunset'], ['ember', 'Embers'], ['sakura', 'Sakura night'], ['galaxy', 'Spiral galaxy'], ['matrix', 'Matrix rain'], ['storm', 'Thunderstorm'], ['lagoon', 'Lagoon'], ['synth', 'Synthwave sun']];
  CW.applyBackground = function () {
    const bg = store.profile && CW.universe.has() ? store.settings().bg : 'none';
    for (const c of [...document.body.classList]) if (c.startsWith('bg-')) document.body.classList.remove(c);
    if (bg && bg !== 'none') document.body.classList.add('bg-' + bg);
  };
  document.addEventListener('cw:profile', () => CW.applyBackground());
  document.addEventListener('cw:auth', () => CW.applyBackground());
  /** name tags (senpai, Universe) shown next to a player's name */
  /** name tags (senpai, Universe) and a Universe member's animated icon; noIcon when an avatar already shows it */
  CW.nameTags = function (tags, noIcon) {
    const list = (tags || []).filter(t => t === 'senpai' || t === 'universe');
    const sk = noIcon ? null : Universe.skinOfTags(tags);
    if (!list.length && !sk) return null;
    return h('span', { class: 'ntags' },
      sk ? CW.uniIcon(sk) : null,
      list.map(t => h('span', { class: 'ntag ' + t, title: t === 'senpai' ? 'Senpai: runs Chess World' : 'Universe member' }, t === 'senpai' ? '★ senpai' : '🌌 Universe')));
  };
  /** a small animated king in a Universe member's skin */
  CW.uniIcon = function (skin, big) {
    const sk = Pieces.SKINS.find(x => x.id === skin);
    return h('span', { class: 'uicon' + (big ? ' big' : ''), title: (sk ? sk.name : 'Universe') + ' (animated Universe skin)' }, h('img', { src: Pieces.pieceUrl(skin, 'w', 'k'), alt: '' }));
  };

  // ------------------------------------------------------------ achievements (each unlocks a skin)
  const ACH = [
    { id: 'lonekings', icon: '👑', name: 'Lonely Kings', desc: 'Finish a game with only the two kings left on the board.' },
    { id: 'stalemate', icon: '🗿', name: 'Frozen', desc: 'Play a game that ends in stalemate.' },
    { id: 'passant', icon: '👻', name: 'In Passing', desc: 'Capture a pawn en passant.' },
    { id: 'underpromo', icon: '🃏', name: 'Underpromotion', desc: 'Promote a pawn to anything but a queen.' },
    { id: 'knightmate', icon: '🐴', name: 'Cavalry Charge', desc: 'Give checkmate with a knight.' },
    { id: 'pawnmate', icon: '✊', name: 'Uprising', desc: 'Give checkmate with a pawn.' },
    { id: 'quickmate', icon: '⚡', name: 'Lightning Strike', desc: 'Give checkmate within your first 12 moves.' },
    { id: 'marathon', icon: '🏃', name: 'Marathon', desc: 'Play a game of 80 moves or more.' },
    { id: 'giantslayer', icon: '🗡️', name: 'Giant Slayer', desc: 'Beat an opponent rated 300+ points above you.' },
    { id: 'lostqueen', icon: '💪', name: 'Undaunted', desc: 'Win a game after losing your queen.' },
    { id: 'twoqueens', icon: '👸', name: 'Coronation', desc: 'Have two queens on the board at once.' },
  ];
  CW.achievements = {
    list: ACH,
    byId: Object.fromEntries(ACH.map(a => [a.id, a])),
    has(id) { return !!(store.profile && store.profile.progress.achievements[id]); },
    /** which achievements did `me` earn in this game? g: {startFen, moves (uci), result '1-0'|'0-1'|'1/2-1/2', me 'w'|'b', myRating, oppRating} */
    evaluate(g) {
      const got = new Set();
      if (!g || !g.me || !Array.isArray(g.moves)) return [];
      let c;
      try { c = new ChessCore.Chess(g.startFen || ChessCore.START_FEN); } catch (e) { return []; }
      const queens = () => { let n = 0; for (const row of c.boardArray()) for (const p of row) if (p && p.type === 'q' && p.color === g.me) n++; return n; };
      let lostQueen = false, last = null, myMoves = 0;
      for (const uci of g.moves) {
        let m;
        try { m = c.move(uci); } catch (e) { m = null; }
        if (!m) break;
        last = m;
        if (m.color === g.me) {
          myMoves++;
          if (m.flags.includes('e')) got.add('passant');
          if (m.promotion && m.promotion !== 'q') got.add('underpromo');
        } else if (m.captured === 'q') lostQueen = true;
        if (queens() >= 2) got.add('twoqueens');
      }
      const left = c.boardArray().flat().filter(Boolean);
      if (left.length === 2) got.add('lonekings');
      if (c.isStalemate()) got.add('stalemate');
      const won = g.result === (g.me === 'w' ? '1-0' : '0-1');
      if (won && c.isCheckmate() && last && last.color === g.me) {
        if (last.piece === 'n') got.add('knightmate');
        if (last.piece === 'p' && !last.promotion) got.add('pawnmate');
        if (myMoves <= 12) got.add('quickmate');
      }
      if (g.moves.length >= 160) got.add('marathon');
      if (won && g.myRating && g.oppRating && g.oppRating - g.myRating >= 300) got.add('giantslayer');
      if (won && lostQueen) got.add('lostqueen');
      return [...got];
    },
    /** evaluate a finished game and store anything new (fires the skin-unlock modal) */
    record(g) {
      if (!store.profile) return [];
      if (g.startFen && !Universe.isStandard(g.startFen)) return []; // custom armies can't farm achievement skins
      const fresh = this.evaluate(g).filter(id => !this.has(id));
      if (fresh.length) {
        store.update(p => { for (const id of fresh) p.progress.achievements[id] = Date.now(); });
        setTimeout(() => fresh.forEach(id => CW.toast(`${this.byId[id].icon} Achievement: ${this.byId[id].name}`, 'good')), 300);
      }
      return fresh;
    },
  };

  // ------------------------------------------------------------ engine client (web worker with main-thread fallback)
  class EngineClient {
    constructor() { this.worker = null; this.seq = 0; this.pending = new Map(); this.fallback = null; }
    _ensure() {
      if (this.worker || this.fallback) return;
      try {
        this.worker = new Worker('js/ai-worker.js');
        this.worker.onmessage = e => {
          const p = this.pending.get(e.data.id);
          if (!p) return;
          if (e.data.info) { if (p.onInfo) p.onInfo(e.data.info); return; }
          this.pending.delete(e.data.id);
          if (e.data.error) p.reject(new Error(e.data.error)); else p.resolve(e.data.result);
        };
        this.worker.onerror = () => { this._toFallback(); };
      } catch (e) { this._toFallback(); }
    }
    _toFallback() {
      if (this.worker) { try { this.worker.terminate(); } catch (e) { /* ignore */ } }
      this.worker = null;
      this.fallback = new ChessAI.Engine();
      const pend = Array.from(this.pending.values());
      this.pending.clear();
      pend.forEach(p => this._runFallback(p.msg).then(p.resolve, p.reject));
    }
    _runFallback(msg) {
      return new Promise((resolve, reject) => setTimeout(() => {
        try {
          const s = ChessAI.setup(msg.startFen, msg.moves);
          const o = Object.assign({}, msg.opts, { gameHashes: s.hashes, timeMs: Math.min(msg.opts.timeMs || 1000, 1500) });
          resolve(this.fallback.search(s.pos, o));
        } catch (e) { reject(e); }
      }, 30));
    }
    /** search({startFen, moves, opts}, onInfo) -> Promise<result> */
    search(msg, onInfo) {
      this._ensure();
      if (this.fallback) return this._runFallback(msg);
      const id = ++this.seq;
      return new Promise((resolve, reject) => {
        this.pending.set(id, { resolve, reject, onInfo, msg });
        this.worker.postMessage(Object.assign({ id }, msg));
      });
    }
    stop() {
      if (this.worker) { this.worker.terminate(); this.worker = null; }
      for (const p of this.pending.values()) p.reject(new Error('stopped'));
      this.pending.clear();
    }
  }
  CW.engine = new EngineClient();
  CW.coach = new EngineClient(); // separate worker so move ratings never slow the bot down

  // ------------------------------------------------------------ router
  CW.routes = {};
  CW.route = (name, fn) => { CW.routes[name] = fn; };
  let cleanup = null;
  CW.go = hash => { if (location.hash === hash) CW.render(); else location.hash = hash; };
  CW.render = function () {
    const raw = location.hash.replace(/^#\/?/, '');
    const [pathPart, queryPart] = raw.split('?');
    const parts = pathPart.split('/').filter(Boolean).map(decodeURIComponent);
    const name = parts[0] || 'home';
    const query = Object.fromEntries(new URLSearchParams((queryPart || '').replace(/\+/g, '%2B')));
    if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
    CW.engine.stop();
    CW.coach.stop();
    const view = CW.$('#view');
    view.innerHTML = '';
    view.className = 'view-' + name;
    const alias = { classes: 'learn', lessons: 'learn', puzzle: 'puzzles', friend: 'friends', skin: 'skins', settings: 'profile' }[name];
    if (alias || !CW.routes[name] && name !== 'home') { location.replace('#/' + (alias || '')); return; }
    const fn = CW.routes[name];
    const navName = { bot: 'play', bots: 'play', game: 'play', local: 'play', online: 'play', join: 'play', puzzles: 'train', rush: 'train', coords: 'train', drills: 'train', drill: 'train', analysis: 'train', lesson: 'learn', course: 'learn' }[name] || name;
    CW.$$('[data-nav]').forEach(a => a.classList.toggle('active', a.dataset.nav === navName));
    try { cleanup = fn(view, parts.slice(1), query) || null; }
    catch (e) { console.error(e); view.appendChild(h('div', { class: 'card' }, 'Something went wrong: ' + e.message)); }
    window.scrollTo(0, 0);
  };

  // ------------------------------------------------------------ misc
  /** captured pieces and material balance; startFen (custom armies) sets what each side began with */
  CW.material = function (fen, startFen) {
    const count = f => {
      const c = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
      for (const ch of f.split(' ')[0]) { const l = ch.toLowerCase(); if ('pnbrq'.includes(l)) c[ch === l ? 'b' : 'w'][l]++; }
      return c;
    };
    const counts = count(fen);
    const s0 = startFen && !Universe.isStandard(startFen) ? count(startFen) : null;
    const std = { p: 8, n: 2, b: 2, r: 2, q: 1 }, val = { p: 1, n: 3, b: 3, r: 5, q: 9 };
    const out = { w: [], b: [], adv: 0 };
    for (const t of ['q', 'r', 'b', 'n', 'p']) {
      // pieces of black captured by white
      for (let i = counts.b[t]; i < (s0 ? s0.b[t] : std[t]); i++) out.w.push(t);
      for (let i = counts.w[t]; i < (s0 ? s0.w[t] : std[t]); i++) out.b.push(t);
      if (s0) out.adv -= (s0.w[t] - s0.b[t]) * val[t]; // custom armies: count from the starting balance
      out.adv += (counts.w[t] - counts.b[t]) * val[t];
    }
    return out;
  };
  CW.parsePgnMoves = function (pgn) {
    let s = String(pgn).replace(/\[[^\]]*\]/g, ' ').replace(/\{[^}]*\}/g, ' ').replace(/;[^\n]*/g, ' ');
    while (/\([^()]*\)/.test(s)) s = s.replace(/\([^()]*\)/g, ' ');
    return s.replace(/\$\d+/g, ' ').replace(/\d+\.(\.\.)?/g, ' ').split(/\s+/).filter(t => t && !/^(1-0|0-1|1\/2-1\/2|\*)$/.test(t));
  };
  CW.share = async (url, text) => {
    if (navigator.share) { try { await navigator.share({ title: 'Chess World', text, url }); return; } catch (e) { /* cancelled */ } }
    try { await navigator.clipboard.writeText(url); CW.toast('Link copied!', 'good'); } catch (e) { prompt('Copy this link:', url); }
  };
  CW.copy = async text => {
    try { await navigator.clipboard.writeText(text); CW.toast('Copied to clipboard', 'good'); } catch (e) { prompt('Copy:', text); }
  };
})();

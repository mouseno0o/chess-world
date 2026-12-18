/*
 * Chess World — player-hosted matches.
 *
 * The player who starts the match hosts it: their browser keeps the board,
 * checks every move, runs the clocks and decides the result. The two browsers
 * talk directly over a WebRTC data channel.
 *
 * Before they can talk, the browsers swap one "offer" and one "answer". That
 * happens one of two ways:
 *   - through the Chess World server, when it is reachable (share a short code), or
 *   - by hand with invite and reply codes, which needs no server at all
 *     (works on a static host or in offline mode).
 * The server never sees the moves. Hosted games are casual (unrated).
 */
(function () {
  'use strict';
  const { h, store, btn } = CW;
  const { Chess } = ChessCore;

  const DEFAULT_ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
  const QUICK_CHAT = ['Hello!', 'Good luck!', 'Have fun!', 'Nice move!', 'Oops!', 'Thanks!', 'Good game!', 'Well played!', 'Rematch?'];
  const TCS = () => (CW.TCS || []).map(t => t[0]);
  const LOST_AFTER = 8000;       // no message for this long = connection lost
  const ABANDON_AFTER = 60000;   // lost for this long during a game = the other player left
  const FAIL_MSG = 'Could not open a direct connection. Some school, office and mobile networks block this. Try another network, or play a server game with "Challenge a friend".';

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const cleanName = n => String(n == null ? '' : n).replace(/[^\w\- ]/g, '').trim().slice(0, 20) || 'Guest';
  const cleanRating = r => (typeof r === 'number' && isFinite(r) && r >= 100 && r <= 3500 ? Math.round(r) : null);
  const randId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), b => b.toString(16).padStart(2, '0')).join('');

  function me() {
    const signed = store.session && store.session.username;
    let name = signed || CW.online.name;
    if (!name) {
      name = CW.LS.get('cw_p2p_name');
      if (!name) { name = 'Guest' + (1000 + Math.floor(Math.random() * 9000)); CW.LS.set('cw_p2p_name', name); }
    }
    return { name: cleanName(name), rating: signed ? cleanRating(store.profile.ratings.online) : null, account: signed ? store.session.username : null };
  }
  const cleanAccount = a => (typeof a === 'string' && /^[A-Za-z0-9_-]{3,20}$/.test(a) ? a : null);

  // ------------------------------------------------------------ rated hosted games
  // When a rated hosted game ends, BOTH players' browsers send it to the server. The server replays
  // the moves and changes ratings only when the two reports match. Reports that cannot be sent yet
  // (offline) wait on the device and go out when the server is reachable again.
  const hosted = CW.hosted = {
    subs: new Map(),
    key() { return store.session ? 'cw_hosted_q:' + store.session.username.toLowerCase() : null; },
    queue() { const k = this.key(); const q = k && CW.LS.get(k); return Array.isArray(q) ? q : []; },
    save(q) { const k = this.key(); if (k) CW.LS.set(k, q.slice(-50)); },
    drop(id) { this.save(this.queue().filter(x => x.report.id !== id)); },
    on(id, fn) { if (!this.subs.has(id)) this.subs.set(id, new Set()); this.subs.get(id).add(fn); return () => this.subs.get(id).delete(fn); },
    tell(id, res) { for (const fn of this.subs.get(id) || []) { try { fn(res); } catch (e) { console.error(e); } } },
    submit(report) {
      const q = this.queue().filter(x => x.report.id !== report.id);
      q.push({ report, at: Date.now() });
      this.save(q);
      this.send(report);
    },
    busy: new Set(),
    /** sends one report, then keeps asking (for about 2 minutes) until the opponent's report arrives */
    async send(report) {
      if (!store.session || this.busy.has(report.id)) return;
      this.busy.add(report.id);
      try {
        for (let tries = 0; tries < 40 && store.session; tries++) {
          let d;
          try {
            d = await CW.api.req('/api/hosted/report', { body: report, token: store.session.token });
          } catch (e) {
            if (e.status >= 400 && e.status < 500 && e.status !== 429) { this.drop(report.id); this.tell(report.id, { status: 'error', error: e.message }); }
            else this.tell(report.id, { status: 'queued' });
            return;
          }
          this.tell(report.id, d);
          if (d.status !== 'pending') { this.drop(report.id); if (d.status === 'rated') CW.sync.pull(); return; }
          await new Promise(r => setTimeout(r, 3000));
        }
      } finally { this.busy.delete(report.id); }
    },
    flush() {
      if (!store.session || CW.api.online === false) return;
      for (const x of this.queue()) { if (Date.now() - x.at < 7 * 864e5) this.send(x.report); else this.drop(x.report.id); }
    },
  };
  document.addEventListener('cw:online', e => { if (e.detail) hosted.flush(); });
  document.addEventListener('cw:auth', () => hosted.flush());
  setTimeout(() => hosted.flush(), 4000);
  setInterval(() => hosted.flush(), 5 * 60000);

  // ------------------------------------------------------------ invite / reply codes
  const b64u = {
    enc(bytes) { let s = ''; for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
    dec(str) { str = str.replace(/-/g, '+').replace(/_/g, '/'); while (str.length % 4) str += '='; return Uint8Array.from(atob(str), c => c.charCodeAt(0)); },
  };
  async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
  async function pack(obj) {
    const json = new TextEncoder().encode(JSON.stringify(obj));
    if (typeof CompressionStream === 'function') {
      try { return 'CW1.' + b64u.enc(await pipe(json, new CompressionStream('deflate-raw'))); } catch (e) { /* fall through */ }
    }
    return 'CW0.' + b64u.enc(json);
  }
  async function unpack(text) {
    const m = /CW([01])\.([A-Za-z0-9_-]{20,})/.exec(String(text || ''));
    if (!m) throw new Error('That doesn\'t look like a Chess World code. Copy the whole code and try again.');
    let bytes;
    try { bytes = b64u.dec(m[2]); } catch (e) { throw new Error('That code is damaged. Copy the whole code and try again.'); }
    if (m[1] === '1') {
      if (typeof DecompressionStream !== 'function') throw new Error('This browser is too old to read the code. Please update it.');
      try { bytes = await pipe(bytes, new DecompressionStream('deflate-raw')); } catch (e) { throw new Error('That code is incomplete. Copy the whole code and try again.'); }
    }
    try { return JSON.parse(new TextDecoder().decode(bytes)); } catch (e) { throw new Error('That code is damaged. Copy the whole code and try again.'); }
  }

  // ------------------------------------------------------------ the direct connection
  class Peer {
    constructor() {
      const cfg = window.CW_CONFIG || {};
      this.pc = new RTCPeerConnection({ iceServers: Array.isArray(cfg.iceServers) ? cfg.iceServers : DEFAULT_ICE });
      // both sides create the same pre-agreed channel, so either side can make the offer
      this.dc = this.pc.createDataChannel('cw', { negotiated: true, id: 0, ordered: true });
      this.onmessage = null; this.onopen = null; this.onclose = null;
      this.dc.onopen = () => this.onopen && this.onopen();
      this.dc.onclose = () => this.onclose && this.onclose();
      this.dc.onmessage = e => {
        if (typeof e.data !== 'string' || e.data.length > 200000) return;
        let msg; try { msg = JSON.parse(e.data); } catch (err) { return; }
        if (msg && typeof msg === 'object' && this.onmessage) this.onmessage(msg);
      };
    }
    get open() { return this.dc.readyState === 'open'; }
    async gathered() {
      const pc = this.pc;
      if (pc.iceGatheringState !== 'complete') {
        await new Promise(res => {
          const t = setTimeout(done, 5000);
          function done() { clearTimeout(t); pc.removeEventListener('icegatheringstatechange', check); res(); }
          function check() { if (pc.iceGatheringState === 'complete') done(); }
          pc.addEventListener('icegatheringstatechange', check);
        });
      }
      return pc.localDescription.sdp;
    }
    async makeOffer() { await this.pc.setLocalDescription(await this.pc.createOffer()); return this.gathered(); }
    async takeOffer(sdp) { await this.pc.setRemoteDescription({ type: 'offer', sdp }); await this.pc.setLocalDescription(await this.pc.createAnswer()); return this.gathered(); }
    async takeAnswer(sdp) { await this.pc.setRemoteDescription({ type: 'answer', sdp }); }
    waitOpen(ms) {
      return new Promise((res, rej) => {
        if (this.open) return res();
        const pc = this.pc;
        const t = setTimeout(() => fin(new Error(FAIL_MSG)), ms);
        const onState = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') fin(new Error(FAIL_MSG)); };
        const onOpen = () => fin(null);
        function fin(err) { clearTimeout(t); pc.removeEventListener('connectionstatechange', onState); this_.dc.removeEventListener('open', onOpen); err ? rej(err) : res(); }
        const this_ = this;
        pc.addEventListener('connectionstatechange', onState);
        this.dc.addEventListener('open', onOpen);
      });
    }
    send(obj) { if (this.open) { try { this.dc.send(JSON.stringify(obj)); } catch (e) { /* closing */ } } }
    close() { this.onmessage = this.onopen = this.onclose = null; try { this.dc.close(); } catch (e) { /* ignore */ } try { this.pc.close(); } catch (e) { /* ignore */ } }
  }

  // ------------------------------------------------------------ the game, run by the host's browser
  // Same rules and the same game picture as the server (server.js), so the game screen works unchanged.
  class HostMatch {
    constructor(tc, colorPref, host, guest, onChange, rated, fen) {
      this.tc = tc; this.host = host; this.guest = guest; this.onChange = onChange; this.fen = fen || null;
      // rated only when both players are signed in, with different accounts (custom armies are casual)
      this.rated = !this.fen && !!(rated && host.account && guest.account && host.account.toLowerCase() !== guest.account.toLowerCase());
      this.newGame(colorPref === 'white' ? true : colorPref === 'black' ? false : Math.random() < 0.5);
    }
    newGame(hostWhite) {
      const [mins, inc] = this.tc.split('+').map(Number);
      const H = { who: 'host', name: this.host.name, rating: this.host.rating, account: this.host.account || null };
      const G = { who: 'guest', name: this.guest.name, rating: this.guest.rating, account: this.guest.account || null };
      this.g = {
        id: randId(), white: hostWhite ? H : G, black: hostWhite ? G : H, tc: this.tc, inc: inc * 1000,
        chess: new Chess(this.fen || undefined), moves: [], clocks: { w: mins * 60000, b: mins * 60000 }, lastMoveAt: Date.now(),
        status: 'active', result: null, reason: null, drawOffer: null, chat: [], rematch: { w: false, b: false }, lastChat: { w: 0, b: 0 },
      };
    }
    colorOf(who) { return this.g.white.who === who ? 'w' : 'b'; }
    view(who) {
      const g = this.g, now = Date.now();
      return {
        id: g.id, tc: g.tc, rated: this.rated, startFen: this.fen, hosted: true, host: this.colorOf('host'), accounts: { w: g.white.account, b: g.black.account },
        white: { name: g.white.name, rating: g.white.rating }, black: { name: g.black.name, rating: g.black.rating },
        moves: g.moves.slice(), fen: g.chess.fen(), turn: g.chess.turnColor(),
        status: g.status, result: g.result, reason: g.reason, drawOffer: g.drawOffer, ratingChange: null,
        chat: g.chat.slice(-20), rematch: Object.assign({}, g.rematch), clocks: Object.assign({}, g.clocks),
        running: g.status === 'active' && g.moves.length >= 2 ? g.chess.turnColor() : null,
        elapsed: now - g.lastMoveAt, abortIn: g.status === 'active' && g.moves.length < 2 ? Math.max(0, 30000 - (now - g.lastMoveAt)) : null,
        you: this.colorOf(who), nextGameId: null,
      };
    }
    end(result, reason) {
      const g = this.g;
      if (g.status !== 'active') return;
      if (g.moves.length >= 2) { const t = g.chess.turnColor(); g.clocks[t] = Math.max(0, g.clocks[t] - (Date.now() - g.lastMoveAt)); }
      g.status = 'ended'; g.result = result; g.reason = reason; g.drawOffer = null; g.lastMoveAt = Date.now();
      this.onChange();
    }
    flag(color) {
      const other = color === 'w' ? 'b' : 'w';
      this.g.clocks[color] = 0;
      if (this.g.chess.hasMatingMaterial(other)) this.end(other === 'w' ? '1-0' : '0-1', 'timeout');
      else this.end('1/2-1/2', 'timeout vs insufficient material');
    }
    /** an action from 'host' or 'guest'; returns an error message or null */
    act(who, a, b, gid) {
      const g = this.g;
      b = b && typeof b === 'object' ? b : {};
      if (gid && gid !== g.id) return 'That game is already over';
      const color = this.colorOf(who), other = color === 'w' ? 'b' : 'w';
      if (a === 'move') {
        if (g.status !== 'active') return 'Game is over';
        if (g.chess.turnColor() !== color) return 'Not your turn';
        const uci = String(b.uci || '');
        if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return 'Illegal move';
        const now = Date.now();
        const left = g.clocks[color] - (now - g.lastMoveAt);
        if (g.moves.length >= 2 && left <= 0) { this.flag(color); return 'Time is up'; }
        const mv = g.chess.move(uci);
        if (!mv) return 'Illegal move';
        if (g.moves.length >= 2) g.clocks[color] = left + g.inc;
        g.moves.push(mv.uci); g.lastMoveAt = now; g.drawOffer = null;
        const o = g.chess.outcome();
        if (o.over) this.end(o.result, o.reason); else this.onChange();
        return null;
      }
      if (a === 'resign') {
        if (g.status !== 'active') return 'Game is over';
        if (g.moves.length < 2) this.end('*', 'aborted'); else this.end(color === 'w' ? '0-1' : '1-0', 'resignation');
        return null;
      }
      if (a === 'abort') {
        if (g.status !== 'active' || g.moves.length >= 2) return 'Too late to abort';
        this.end('*', 'aborted');
        return null;
      }
      if (a === 'draw') {
        if (g.status !== 'active') return 'Game is over';
        if (b.action === 'accept' && g.drawOffer === other) this.end('1/2-1/2', 'agreement');
        else if (b.action === 'decline' && g.drawOffer === other) { g.drawOffer = null; this.onChange(); }
        else if (b.action === 'offer' && !g.drawOffer && g.moves.length >= 2) { g.drawOffer = color; this.onChange(); }
        return null;
      }
      if (a === 'chat') {
        const i = Number(b.i);
        if (!(i >= 0 && i < QUICK_CHAT.length)) return null;
        if (Date.now() - g.lastChat[color] < 600 || g.chat.length >= 200) return null;
        g.lastChat[color] = Date.now();
        g.chat.push({ from: color, text: QUICK_CHAT[i | 0], at: Date.now() });
        this.onChange();
        return null;
      }
      if (a === 'rematch') {
        if (g.status !== 'ended') return 'Game still running';
        g.rematch[color] = true;
        if (g.rematch.w && g.rematch.b) this.newGame(g.black.who === 'host'); // swap colours
        this.onChange();
        return null;
      }
      return 'Unknown action';
    }
    /** called a few times a second: aborts, flags, and a guest who disappeared */
    tick(guestGoneMs) {
      const g = this.g;
      if (g.status !== 'active') return;
      const now = Date.now();
      if (g.moves.length < 2) { if (now - g.lastMoveAt > 30000) this.end('*', 'aborted'); return; }
      const turn = g.chess.turnColor();
      if (g.clocks[turn] - (now - g.lastMoveAt) <= 0) return this.flag(turn);
      if (guestGoneMs > ABANDON_AFTER) { const gc = this.colorOf('guest'); this.end(gc === 'w' ? '0-1' : '1-0', 'abandoned'); }
    }
  }

  // ------------------------------------------------------------ a match session (host or guest)
  class Session {
    constructor(role, o) {
      this.role = role; this.mode = o.mode; // 'server' | 'codes'
      this.tc = o.tc; this.color = o.color; this.code = o.code || null;
      this.me = me(); this.opp = null; this.info = null;
      this.phase = 'starting'; this.error = null;
      this.peer = null; this.match = null; this.state = null;
      this.conn = 'connecting'; this.lastSeen = 0; this.lostAt = 0; this.closed = false;
      this.listeners = new Set(); this.gameSubs = new Set();
      this.fen = o.fen || null; this.rated = !!o.rated && !this.fen; this.reported = new Set(); this.rc = {}; this.rstat = {};
      this.timer = setInterval(() => this.tick(), 250);
      this.pingAt = 0;
    }
    on(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
    emit() { for (const fn of this.listeners) { try { fn(this); } catch (e) { console.error(e); } } }
    set(phase, extra) { this.phase = phase; Object.assign(this, extra || {}); this.emit(); }
    fail(msg) { if (!this.closed) this.set('failed', { error: msg || FAIL_MSG }); }
    gameEmit(s) { for (const fn of this.gameSubs) { try { fn(s); } catch (e) { console.error(e); } } }

    newPeer() {
      if (this.peer) this.peer.close();
      const p = this.peer = new Peer();
      p.onopen = () => { this.lastSeen = Date.now(); this.setConn('connected'); p.send({ t: 'hello', v: 1, name: this.me.name, rating: this.me.rating, account: this.me.account }); if (this.role === 'host' && this.match) this.publish(); };
      p.onclose = () => { if (this.peer === p) this.setConn(this.conn === 'left' ? 'left' : 'lost'); };
      p.onmessage = msg => this.onMsg(msg);
      return p;
    }
    setConn(c) {
      if (this.conn === c) return;
      if (c === 'lost') this.lostAt = Date.now();
      this.conn = c;
      this.gameEmit(null);
    }
    onMsg(msg) {
      this.lastSeen = Date.now();
      if (this.conn === 'lost') this.setConn('connected');
      if (msg.t === 'hello') {
        const first = !this.opp;
        this.opp = { name: cleanName(msg.name), rating: cleanRating(msg.rating), account: cleanAccount(msg.account) };
        if (this.role === 'host') {
          if (first) {
            this.match = new HostMatch(this.tc, this.color, this.me, this.opp, () => this.publish(), this.rated, this.fen);
            this.set('playing');
          }
          this.publish();
        }
      } else if (msg.t === 'bye') {
        this.setConn('left');
      } else if (this.role === 'host' && msg.t === 'act' && this.match) {
        const err = this.match.act('guest', String(msg.a || ''), msg.b, msg.id);
        if (err) this.peer.send({ t: 'err', msg: err, s: this.match.view('guest') });
      } else if (this.role === 'guest' && msg.t === 'state' && msg.s && typeof msg.s === 'object') {
        if (msg.s.startFen) { const r = Universe.checkSetup(msg.s.startFen, Chess); if (r.error) return this.fail('The host sent a broken starting position.'); msg.s.startFen = r.fen; }
        this.state = msg.s;
        if (this.phase !== 'playing') this.set('playing');
        this.gameEmit(this.view());
        this.maybeReport(this.state);
      } else if (this.role === 'guest' && msg.t === 'err') {
        CW.toast(String(msg.msg || 'Move not accepted').slice(0, 80), 'bad');
        if (msg.s && typeof msg.s === 'object') { this.state = msg.s; this.gameEmit(this.view()); }
      }
    }
    /** a finished rated game: send it to the server (both players do this) */
    maybeReport(v) {
      if (!v || !v.rated || v.status !== 'ended' || v.reason === 'aborted' || v.reason === 'the host left' || this.reported.has(v.id)) return;
      if (!v.accounts || !v.accounts.w || !v.accounts.b || !['1-0', '0-1', '1/2-1/2'].includes(v.result)) return;
      if (!store.session || String(v.accounts[v.you]).toLowerCase() !== store.session.username.toLowerCase()) return;
      const id = v.id;
      this.reported.add(id);
      this.rstat[id] = 'pending';
      hosted.on(id, d => {
        if (this.closed && d.status !== 'rated') return;
        this.rstat[id] = d.status; this.rerr = d.error || null;
        if (d.status === 'rated' && d.ratingChange && !this.rc[id]) {
          this.rc[id] = d.ratingChange;
          const delta = d.ratingChange[d.you];
          CW.toast(`Rated game: ${delta >= 0 ? '+' : ''}${delta} online rating`, delta >= 0 ? 'good' : '');
        }
        const cur = this.view();
        if (cur && cur.id === id) this.gameEmit(cur); else this.gameEmit(null);
      });
      hosted.submit({ id, white: v.accounts.w, black: v.accounts.b, tc: v.tc, moves: v.moves, result: v.result, reason: v.reason });
    }
    decorate(v) {
      if (!v) return v;
      const out = Object.assign({}, v, this.rc[v.id] ? { ratingChange: this.rc[v.id] } : null);
      // name tags (and a Universe member's animated skin) come from the server, never from the other browser
      if (v.accounts) {
        for (const c of ['w', 'b']) {
          const acct = v.accounts[c];
          if (!acct) continue;
          if (!this.tagCache) this.tagCache = {};
          if (this.tagCache[acct] === undefined) {
            this.tagCache[acct] = null;
            CW.api.req('/api/user/' + encodeURIComponent(acct)).then(d => { this.tagCache[acct] = (d.user && d.user.tags) || []; if (!this.closed) this.gameEmit(this.view()); }).catch(() => { this.tagCache[acct] = []; });
          }
          const key = c === 'w' ? 'white' : 'black';
          if (this.tagCache[acct]) out[key] = Object.assign({}, v[key], { tags: this.tagCache[acct] });
        }
      }
      return out;
    }
    publish() {
      if (!this.match) return;
      const hv = this.match.view('host');
      this.gameEmit(this.decorate(hv));
      this.maybeReport(hv);
      if (this.peer) this.peer.send({ t: 'state', s: this.match.view('guest') });
    }
    tick() {
      if (this.closed) return;
      const now = Date.now();
      if (this.peer && this.peer.open) {
        if (now - this.pingAt > 2000) { this.pingAt = now; this.peer.send({ t: 'ping' }); }
      }
      if (this.phase === 'playing' && this.conn === 'connected' && now - this.lastSeen > LOST_AFTER) this.setConn('lost');
      const goneMs = this.conn === 'lost' || this.conn === 'left' ? now - this.lostAt : 0;
      if (this.role === 'host' && this.match) this.match.tick(this.conn === 'left' ? ABANDON_AFTER + 1 : goneMs);
      if (this.role === 'guest' && this.state && this.state.status === 'active' && goneMs > ABANDON_AFTER) {
        // The host has gone, so nobody can finish the game: end it here (this does not count for rating).
        const s = Object.assign({}, this.state);
        s.status = 'ended'; s.reason = 'the host left'; s.running = null; s.abortIn = null; s.drawOffer = null;
        s.result = s.moves.length < 2 ? '*' : s.you === 'w' ? '1-0' : '0-1';
        if (s.moves.length < 2) s.reason = 'aborted';
        this.state = s;
        this.gameEmit(this.view());
      }
    }
    view() { return this.decorate(this.role === 'host' ? (this.match ? this.match.view('host') : null) : this.state); }
    act(a, b) {
      if (this.role === 'host') {
        const err = this.match ? this.match.act('host', a, b) : 'No game yet';
        if (err) { const e = new Error(err); e.data = { game: this.view() }; return Promise.reject(e); }
        return Promise.resolve({});
      }
      if (this.conn !== 'connected') return Promise.reject(Object.assign(new Error('Not connected to the host right now'), { data: { game: this.state } }));
      this.peer.send({ t: 'act', a, b: b || {}, id: this.state && this.state.id });
      return Promise.resolve({});
    }
    transport() {
      return {
        kind: 'p2p',
        init: () => Promise.resolve(),
        fetch: () => Promise.resolve(this.view()),
        act: (a, b) => this.act(a, b),
        subscribe: fn => { this.gameSubs.add(fn); return () => this.gameSubs.delete(fn); },
        statusNode: () => this.statusNode(),
        leave: () => this.close(),
      };
    }
    statusNode() {
      const opp = this.opp ? this.opp.name : 'your opponent';
      const c = this.conn;
      const text = c === 'connected' ? '● Connected directly to ' + opp
        : c === 'lost' ? '⚠ Connection lost. Waiting for ' + opp + ' to come back…'
          : c === 'left' ? opp + ' left the match' : 'Connecting…';
      return h('div', { class: 'small', style: { marginTop: '8px' } },
        h('div', { style: { color: c === 'connected' ? 'var(--accent)' : '#e0b050' } }, text),
        this.role === 'host' ? h('div', { class: 'muted' }, 'You are hosting this match. Keep this tab open until it ends.') : null,
        this.ratingNote());
    }
    ratingNote() {
      const v = this.view();
      if (!v) return null;
      if (!v.rated) return this.rated && this.role === 'host' && this.opp && !this.opp.account ? h('div', { class: 'muted' }, this.opp.name + ' is not signed in, so this game is casual.') : null;
      if (v.status === 'active') return h('div', { class: 'muted' }, 'Rated: counts once both of your results reach the server.');
      if (v.reason === 'aborted') return null;
      if (v.reason === 'the host left') return h('div', { class: 'muted' }, 'Not rated: the host left before the game finished.');
      const st = this.rstat[v.id];
      const text = st === 'rated' ? '✔ Rating updated on the server.'
        : st === 'queued' ? 'Your result is saved on this device and will be sent when the server is reachable.'
          : st === 'disputed' ? 'Not rated: the two players\' results did not match.'
            : st === 'error' ? 'Not rated: ' + (this.rerr || 'the server refused the result.')
              : !store.session ? 'Sign in to have this game count.'
                : 'Waiting for both players\' results to reach the server…';
      return h('div', { class: st === 'rated' ? '' : 'muted', style: st === 'rated' ? { color: 'var(--accent)' } : null }, text);
    }
    close() {
      if (this.closed) return;
      this.closed = true;
      clearInterval(this.timer);
      if (this.peer) { this.peer.send({ t: 'bye' }); const p = this.peer; setTimeout(() => p.close(), 150); }
      if (this.role === 'host' && this.mode === 'server' && this.code) CW.online.req('/api/room/' + this.code + '/cancel', {}).catch(() => {});
      if (CW.p2p.current === this) CW.p2p.current = null;
      this.emit();
    }

    // ---- host, through the server
    async hostViaServer() {
      try {
        await CW.online.ensure();
        const d = await CW.online.req('/api/room', { tc: this.tc, color: this.color, rated: this.rated, fen: this.fen });
        this.code = d.code;
        this.set('waiting');
        this.pollRoom();
      } catch (e) { this.fail(e.message); }
    }
    async pollRoom() {
      while (!this.closed && this.phase === 'waiting') {
        try {
          const r = await CW.online.req('/api/room/' + this.code);
          if (this.closed || this.phase !== 'waiting') return;
          if (r.offer && r.offer !== this.seenOffer) { this.seenOffer = r.offer; this.answerGuest(r.offer, r.guest); return; }
        } catch (e) {
          if (e.status === 404) return this.fail('This match link has expired. Start a new match.');
        }
        await sleep(1500);
      }
    }
    async answerGuest(offer, guest) {
      this.set('connecting', { joining: guest ? cleanName(guest.name) : 'Your friend' });
      const p = this.newPeer();
      try {
        const answer = await p.takeOffer(offer);
        await CW.online.req('/api/room/' + this.code + '/answer', { answer });
        await p.waitOpen(30000);
        // connected: the link is no longer needed
        CW.online.req('/api/room/' + this.code + '/cancel', {}).catch(() => {});
      } catch (e) {
        if (this.closed || this.peer !== p) return;
        p.close(); this.peer = null;
        CW.toast('Could not connect to ' + this.joining + '. They can try the link again.', 'bad');
        CW.online.req('/api/room/' + this.code + '/reset', {}).catch(() => {});
        this.seenOffer = null;
        this.set('waiting');
        this.pollRoom();
      }
    }

    // ---- guest, through the server
    async loadRoom() {
      try {
        await CW.online.ensure();
        const r = await CW.online.req('/api/room/' + this.code);
        if (r.mine) return this.fail('This is your own match. Send the link to a friend.');
        if (r.taken) return this.fail('Someone else already joined this match.');
        this.info = { host: cleanName(r.host), hostRating: cleanRating(r.hostRating), tc: r.tc, color: r.color, rated: !!r.rated, fen: r.fen || null };
        this.tc = r.tc;
        this.set('preview');
      } catch (e) { this.fail(e.message); }
    }
    async joinViaServer() {
      this.me = me();
      this.set('connecting', { error: null });
      const p = this.newPeer();
      try {
        const offer = await p.makeOffer();
        await CW.online.req('/api/room/' + this.code + '/join', { offer });
        let answer = null;
        const t0 = Date.now();
        while (!answer && !this.closed && Date.now() - t0 < 60000) {
          await sleep(1000);
          const r = await CW.online.req('/api/room/' + this.code);
          answer = r.answer;
        }
        if (this.closed) return;
        if (!answer) throw new Error('The host did not answer. Make sure their Chess World tab is still open.');
        await p.takeAnswer(answer);
        await p.waitOpen(30000);
        if (this.phase === 'connecting') this.set('starting'); // waiting for the host to send the first position
      } catch (e) { if (this.peer === p) { p.close(); this.peer = null; } this.fail(e.message); }
    }

    // ---- host, with codes (no server)
    async hostWithCodes() {
      this.set('starting', { error: null });
      try {
        const p = this.newPeer();
        const offer = await p.makeOffer();
        this.invite = await pack({ t: 'i', v: 1, s: offer, tc: this.tc, color: this.color, rated: this.rated, f: this.fen || undefined, n: this.me.name, r: this.me.rating });
        this.set('invite');
      } catch (e) { this.fail(e.message); }
    }
    async enterReply(text) {
      const d = await unpack(text);
      if (d.t !== 'r' || typeof d.s !== 'string') throw new Error('That is an invite code, not a reply code. Ask your friend for the code their screen shows.');
      this.set('connecting', { joining: cleanName(d.n) });
      try {
        await this.peer.takeAnswer(d.s);
        await this.peer.waitOpen(30000);
      } catch (e) { this.fail(e.message === FAIL_MSG ? FAIL_MSG : 'That reply code does not match this invite. Start over and send your friend the new invite.'); }
    }

    // ---- guest, with codes (no server)
    async readInvite(text) {
      try {
        const d = await unpack(text);
        if (d.t !== 'i' || typeof d.s !== 'string') throw new Error('This is not an invite code.');
        if (!TCS().includes(d.tc) && !Universe.parseTc(d.tc, null, true)) throw new Error('This invite has an unknown time control.');
        this.inviteSdp = d.s;
        this.tc = d.tc;
        const f = d.f ? Universe.checkSetup(d.f, Chess) : null;
        if (f && f.error) throw new Error('This invite has a broken starting position.');
        this.info = { host: cleanName(d.n), hostRating: cleanRating(d.r), tc: d.tc, color: ['white', 'black'].includes(d.color) ? d.color : 'random', rated: d.rated === true && !f, fen: f ? f.fen : null };
        this.set('preview');
      } catch (e) { this.fail(e.message); }
    }
    async replyWithCode() {
      this.me = me();
      this.set('starting', { error: null });
      try {
        const p = this.newPeer();
        const answer = await p.takeOffer(this.inviteSdp);
        this.reply = await pack({ t: 'r', v: 1, s: answer, n: this.me.name, r: this.me.rating });
        this.set('reply');
        await p.waitOpen(20 * 60000);
        if (this.phase === 'reply') this.set('starting');
      } catch (e) { this.fail(e.message); }
    }
  }

  CW.p2p = {
    current: null,
    supported: () => typeof RTCPeerConnection === 'function',
    active() { const s = this.current; return !!(s && !s.closed); },
    playing() { const s = this.current, v = s && !s.closed && s.view(); return !!(v && v.status === 'active'); },
    pack, unpack, HostMatch,
  };

  window.addEventListener('beforeunload', e => { if (CW.p2p.playing()) { e.preventDefault(); e.returnValue = ''; } });

  // ------------------------------------------------------------ screens
  const card = (...kids) => h('div', { class: 'card', style: { maxWidth: '560px', margin: '0 auto' } }, ...kids);
  const spinner = text => h('div', { class: 'searching' }, h('div', { class: 'spinner' }), text);
  const colorWord = (c, forGuest) => c === 'random' ? 'a random colour' : forGuest ? (c === 'white' ? 'Black' : 'White') : (c === 'white' ? 'White' : 'Black');
  const baseUrl = () => location.origin + location.pathname;
  const privacyNote = () => h('p', { class: 'muted small', style: { margin: '12px 0 0' } }, 'A direct connection shares each player\'s network (IP) address with the other player.');
  const ratedWord = r => (r ? 'Rated' : 'Casual');

  function copyRow(value, rows) {
    const field = rows ? h('textarea', { readonly: true, rows, style: { width: '100%', fontFamily: 'monospace', fontSize: '12px', wordBreak: 'break-all' }, onclick: e => e.target.select() }, value)
      : h('input', { type: 'text', value, readonly: true, onclick: e => e.target.select() });
    if (rows) field.value = value;
    return h('div', null, field, h('div', { class: 'btn-row', style: { marginTop: '8px' } },
      btn('Copy', 'btn-primary', () => CW.copy(value)),
      navigator.share ? btn('📤 Share', '', () => CW.share(value, 'Play chess with me on Chess World!')) : null));
  }

  /** draws a session's waiting screens; once the game starts, shows the game itself */
  function mountSession(view, S) {
    let inner = null, mounted = false;
    function draw() {
      if (S.closed) { if (inner) inner(); inner = null; view.innerHTML = ''; view.appendChild(card(h('h2', null, 'Match closed'), btn('Back to Play', 'btn-primary', () => CW.go('#/play')))); return; }
      if (S.phase === 'playing') {
        if (mounted) return;
        mounted = true; view.innerHTML = '';
        inner = CW.startOnlineGame(view, null, S.transport());
        return;
      }
      view.innerHTML = '';
      view.appendChild(lobby(S));
    }
    const off = S.on(draw);
    const onAuth = () => { if (S.phase === 'preview') draw(); };
    document.addEventListener('cw:auth', onAuth);
    draw();
    return () => { off(); document.removeEventListener('cw:auth', onAuth); if (inner) inner(); };
  }

  function lobby(S) {
    const cancel = btn('Cancel', '', () => { S.close(); CW.go('#/play'); });
    const head = S.role === 'host'
      ? h('p', { class: 'muted' }, `${S.tc} · You play ${colorWord(S.color)} · ${ratedWord(S.rated)}` + (S.fen ? ' · ♛ ' + CW.armyLabel(S.fen) : ''))
      : S.info ? h('p', { class: 'muted' }, `${S.info.tc} · You play ${colorWord(S.info.color, true)} · ${ratedWord(S.info.rated && store.session)}` + (S.info.fen ? ' · ♛ ' + CW.armyLabel(S.info.fen) : '')) : null;
    switch (S.phase) {
      case 'starting':
        return card(h('h2', null, S.role === 'host' ? 'Setting up your match…' : 'Joining…'), spinner(S.role === 'host' ? 'Preparing the connection' : 'Waiting for the host to start the game'));
      case 'waiting': {
        const url = baseUrl() + '#/guest/' + S.code;
        return card(h('h2', null, '🏠 You are hosting'), head,
          h('p', null, 'Send this link to your friend. The game runs in this browser, so keep this tab open.'),
          copyRow(url),
          h('p', { class: 'muted small', style: { marginTop: '12px' } }, 'Or they can enter the code on the Play page: ', h('span', { class: 'kbd', style: { fontSize: '1.2rem' } }, S.code)),
          spinner('Waiting for your friend…'), privacyNote(), h('div', { style: { height: '10px' } }), cancel);
      }
      case 'invite': {
        const url = baseUrl() + '#/guest?c=' + S.invite;
        const reply = h('textarea', { rows: 3, placeholder: 'Paste your friend\'s reply code here', style: { width: '100%', fontFamily: 'monospace', fontSize: '12px' } });
        const go = btn('Connect', 'btn-primary', async () => {
          go.disabled = true;
          try { await S.enterReply(reply.value); } catch (e) { CW.toast(e.message, 'bad'); go.disabled = false; }
        });
        return card(h('h2', null, '🏠 You are hosting'), head,
          h('p', { class: 'muted' }, 'No server needed: you and your friend swap two codes. Keep this tab open.'),
          h('h3', null, '1. Send this invite link to your friend'), copyRow(url, 3),
          h('h3', { style: { marginTop: '16px' } }, '2. Paste the reply code they send back'), reply,
          h('div', { class: 'btn-row', style: { marginTop: '8px' } }, go, cancel), privacyNote());
      }
      case 'connecting':
        return card(h('h2', null, 'Connecting…'), head, spinner((S.joining ? 'Connecting to ' + S.joining : 'Connecting to the host') + '…'), cancel);
      case 'preview': {
        const i = S.info;
        const accept = btn('Accept', 'btn-primary', () => (S.mode === 'server' ? S.joinViaServer() : S.replyWithCode()));
        const signedIn = !!store.session;
        const note = !i.rated ? null : signedIn
          ? h('p', { class: 'muted small' }, 'It counts for your online rating once both of your results reach the Chess World server and match.')
          : h('div', { class: 'banner gold', style: { margin: '0 0 12px' } }, 'This is a rated match, but you are not signed in, so it will be played casual. ',
            btn('Sign in', 'btn-sm', () => CW.authModal('login')));
        return card(h('h2', null, '⚔️ You have been challenged!'),
          h('p', null, h('b', null, i.host), i.hostRating ? ` (${i.hostRating})` : '', ` invites you to a ${i.rated && signedIn ? 'rated' : 'casual'} ${i.tc} game. You play ${colorWord(i.color, true)}.` + (i.fen ? ` Custom army: ${CW.armyLabel(i.fen)}.` : '')),
          note,
          h('p', { class: 'muted small' }, i.host + ' hosts this game in their browser, and you connect straight to them.'),
          h('div', { class: 'btn-row' }, btn('Decline', '', () => { S.close(); CW.go('#/'); }), accept), privacyNote());
      }
      case 'reply':
        return card(h('h2', null, 'Almost there'), head,
          h('p', null, 'Send this reply code back to ', h('b', null, S.info.host), '. The game starts as soon as they paste it.'),
          copyRow(S.reply, 3), spinner('Waiting for ' + S.info.host + '…'), cancel);
      case 'failed':
      default: {
        const retry = S.role === 'host'
          ? btn('Try again', 'btn-primary', () => (S.mode === 'server' ? (S.code ? (S.set('waiting', { error: null }), S.pollRoom()) : S.hostViaServer()) : S.hostWithCodes()))
          : S.info ? btn('Try again', 'btn-primary', () => (S.mode === 'server' ? S.joinViaServer() : S.replyWithCode())) : null;
        return card(h('h2', null, 'Something went wrong'), h('p', { class: 'muted' }, S.error || FAIL_MSG), h('div', { class: 'btn-row' }, retry, btn('Back to Play', '', () => { S.close(); CW.go('#/play'); })));
      }
    }
  }

  function unsupported(view) {
    view.appendChild(card(h('h2', null, 'Not supported'), h('p', { class: 'muted' }, 'This browser cannot make direct connections. Try a current version of Chrome, Edge, Firefox or Safari.'), btn('Back to Play', 'btn-primary', () => CW.go('#/play'))));
  }

  // #/host — choose settings and start hosting (or return to the match in progress)
  CW.route('host', (view, parts, q) => {
    if (CW.p2p.active()) return mountSession(view, CW.p2p.current);
    if (!CW.p2p.supported()) return unsupported(view);
    // custom rounds (any clock) are a Universe perk for the host
    let tc = TCS().includes(q.tc) || (q.tc && CW.universe.has() && Universe.parseTc(q.tc, null, true)) ? q.tc : (CW.LS.get('cw_tc') || '10+0');
    let color = 'random', fen = null;
    let rated = !!store.session;
    let mode = CW.api.online === false || q.mode === 'codes' ? 'codes' : 'server';
    const box = h('div');
    view.appendChild(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Host a match'), h('p', { class: 'muted' }, 'You host the game in your browser and your friend connects straight to you.'))));
    view.appendChild(box);
    function ratedRow() {
      const signed = !!store.session;
      const sw = h('input', { type: 'checkbox' });
      sw.checked = rated && signed && !fen; sw.disabled = !signed || !!fen;
      sw.addEventListener('change', () => { rated = sw.checked; });
      return h('div', { style: { marginTop: '12px' } },
        h('label', { class: 'switch' }, h('span', null, 'Rated game', !signed ? h('span', { class: 'muted small' }, ' — sign in to play rated') : fen ? h('span', { class: 'muted small' }, ' — custom armies are casual') : null), sw),
        h('p', { class: 'muted small', style: { margin: '4px 0 12px' } }, 'Rated hosted games change your online rating once both players\' browsers send the server the same result. Your friend must be signed in too, otherwise the game is casual.'));
    }
    function render() {
      box.innerHTML = '';
      const g = h('div', { class: 'tc-grid' });
      (CW.TCS || []).forEach(([t, k]) => g.appendChild(h('button', { class: 'tc-btn' + (t === tc ? ' on' : ''), onclick: () => { tc = t; render(); } }, t, h('small', null, k))));
      g.appendChild(CW.customTcBtn(tc, t => { tc = t; render(); }));
      const cp = h('div', { class: 'color-pick' });
      [['white', '♔', 'White'], ['random', '⚄', 'Random'], ['black', '♚', 'Black']].forEach(([c, icon, l]) => cp.appendChild(h('button', { class: c === color ? 'on' : '', onclick: () => { color = c; render(); } }, icon, h('small', null, l))));
      const how = h('div', { class: 'color-pick' });
      const serverOk = CW.api.online !== false;
      [['server', '🔗', 'Short link'], ['codes', '✉️', 'Swap codes']].forEach(([m, icon, l]) => how.appendChild(h('button', {
        class: m === mode ? 'on' : '', disabled: m === 'server' && !serverOk ? true : null,
        onclick: () => { mode = m; render(); },
      }, icon, h('small', null, l))));
      box.appendChild(card(
        h('h3', null, 'Time control'), g, h('div', { style: { height: '12px' } }),
        h('h3', null, 'Your colour'), cp, h('div', { style: { height: '12px' } }),
        h('h3', null, 'Armies'), CW.customFenBtn(fen, f => { fen = f; render(); }), h('div', { style: { height: '12px' } }),
        h('h3', null, 'How your friend connects'), how,
        ratedRow(),
        h('p', { class: 'muted small' }, mode === 'server'
          ? 'Send one link. The Chess World server only introduces your two browsers; the game itself runs on your device.'
          : serverOk ? 'No server involved: you send an invite link, your friend sends back a reply code.'
            : 'The Chess World server is not reachable, so you and your friend swap two codes instead: you send an invite link, they send back a reply code.'),
        btn('Host match', 'btn-primary btn-lg btn-block', () => {
          CW.LS.set('cw_tc', tc);
          const S = CW.p2p.current = new Session('host', { mode, tc, color, fen, rated: rated && !!store.session && !fen });
          view.innerHTML = '';
          cleanup = mountSession(view, S);
          if (mode === 'server') S.hostViaServer(); else S.hostWithCodes();
        }),
        privacyNote()));
    }
    let cleanup = null;
    render();
    const onOnline = () => { if (!cleanup) { if (CW.api.online === false) mode = 'codes'; render(); } };
    const onAuth = () => { if (!cleanup) { rated = !!store.session; render(); } };
    document.addEventListener('cw:online', onOnline);
    document.addEventListener('cw:auth', onAuth);
    return () => { document.removeEventListener('cw:online', onOnline); document.removeEventListener('cw:auth', onAuth); if (cleanup) cleanup(); };
  });

  // #/guest/CODE (through the server) or #/guest?c=INVITE (codes, no server)
  CW.route('guest', (view, parts, q) => {
    const cur = CW.p2p.current;
    const code = (parts[0] || '').toUpperCase();
    if (cur && !cur.closed && cur.role === 'guest' && ((code && cur.code === code) || (!code && cur.phase !== 'preview'))) return mountSession(view, cur);
    if (!CW.p2p.supported()) return unsupported(view);
    if (cur && !cur.closed && cur.phase === 'playing') {
      view.appendChild(card(h('h2', null, 'You are already in a match'), h('p', { class: 'muted' }, 'Finish or leave your current match first.'), btn('Return to match', 'btn-primary', () => CW.go('#/match'))));
      return;
    }
    if (cur && !cur.closed) cur.close();
    const S = CW.p2p.current = new Session('guest', { mode: code ? 'server' : 'codes', code });
    const cleanup = mountSession(view, S);
    if (code) S.loadRoom();
    else if (q.c) S.readInvite(q.c);
    else S.fail('This invite link is incomplete. Ask your friend to send it again.');
    return cleanup;
  });

  // #/match — back to the direct match in progress
  CW.route('match', view => {
    if (CW.p2p.active()) return mountSession(view, CW.p2p.current);
    view.appendChild(card(h('h2', null, 'No match in progress'), btn('Go to Play', 'btn-primary', () => CW.go('#/play'))));
  });
})();

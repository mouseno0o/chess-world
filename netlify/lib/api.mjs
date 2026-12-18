/*
 * Chess World API for serverless hosting (Netlify Functions + Netlify Blobs).
 *
 * Same endpoints and responses as server.js, but stateless: every request
 * reads and writes a key-value store, and live updates use short polling
 * (GET /api/poll) instead of Server-Sent Events. Concurrent writes are made
 * safe with compare-and-swap (ETag) retries.
 *
 * The store is injected so the same code runs on Netlify and in local tests:
 *   store.get(key)                     -> { data, etag } | null
 *   store.set(key, data, { etag?, onlyIfNew? }) -> true if written
 *   store.del(key), store.list(prefix) -> [keys], store.dirs(prefix) -> [dirs]
 */
import crypto from 'node:crypto';
import chessPkg from '../../public/js/chess.js';
import Conquest from '../../public/js/conquest.js';
import Universe from '../../public/js/universe.js';

const { Chess } = chessPkg;
const START_RATING = 100;
const TIME_CONTROLS = { '1+0': [1, 0], '2+1': [2, 1], '3+0': [3, 0], '3+2': [3, 2], '5+0': [5, 0], '5+3': [5, 3], '10+0': [10, 0], '10+5': [10, 5], '15+10': [15, 10], '30+0': [30, 0] };
const QUICK_CHAT = ['Hello!', 'Good luck!', 'Have fun!', 'Nice move!', 'Oops!', 'Thanks!', 'Good game!', 'Well played!', 'Rematch?'];
const USERNAME_RE = /^[A-Za-z0-9_-]{3,20}$/;
const SESSION_DAYS = 60;
const INVITE_TTL = 600e3;

// ---------------------------------------------------------------- helpers
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const num = (v, lo, hi, def) => (typeof v === 'number' && isFinite(v) ? clamp(Math.round(v), lo, hi) : def);
const randHex = n => crypto.randomBytes(n).toString('hex');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const minute = t => Math.floor(t / 60000);
function expected(a, b) { return 1 / (1 + Math.pow(10, (b - a) / 400)); }
function kFactor(games, rating) { return games < 30 ? 40 : rating < 2000 ? 20 : 10; }
// A draw never moves anyone's rating: only wins and losses do.
function eloNext(r, opp, score, games) { return score === 0.5 ? r : Math.max(100, Math.round(r + kFactor(games, r) * (score - expected(r, opp)))); }
function totalGames(g) { return g.w + g.l + g.d; }
class HttpError extends Error { constructor(code, msg, extra) { super(msg); this.code = code; this.extra = extra; } }

function hashPassword(password, salt) {
  return new Promise((res, rej) => crypto.scrypt(password, salt, 64, (e, k) => (e ? rej(e) : res(k))));
}
// Bump RATING_EPOCH to reset every player: ratings to START_RATING, peaks and puzzles solved to 0
// (which relocks every skin), equipped skin back to classic.
const RATING_EPOCH = 2;
function resetRatings(u) {
  if (!u || u.ratingEpoch === RATING_EPOCH) return false;
  u.ratings = { online: START_RATING, bots: START_RATING, puzzles: START_RATING };
  u.history = { online: [], bots: [], puzzles: [] };
  u.peaks = { online: 0, bots: 0, puzzles: 0 };
  u.puzzlesSolved = 0;
  if (u.progress && u.progress.settings) u.progress.settings.skin = 'classic';
  u.ratingEpoch = RATING_EPOCH;
  return true;
}
function newUserRecord(username, salt, hash) {
  return {
    username, key: username.toLowerCase(), salt, hash, ratingEpoch: RATING_EPOCH,
    created: Date.now(),
    ratings: { online: START_RATING, bots: START_RATING, puzzles: START_RATING },
    peaks: { online: START_RATING, bots: START_RATING, puzzles: START_RATING },
    games: { online: { w: 0, l: 0, d: 0 }, bots: { w: 0, l: 0, d: 0 } },
    puzzlesSolved: 0,
    history: { online: [], bots: [], puzzles: [] },
    recent: [],
    progress: {},
  };
}
function publicUser(u) {
  return { username: u.username, created: u.created, ratings: u.ratings, peaks: u.peaks, games: u.games, puzzlesSolved: u.puzzlesSolved, history: u.history, recent: u.recent, progress: u.progress, ratingEpoch: u.ratingEpoch, universe: Universe.hasUniverse(u), senpai: Universe.isSenpai(u.username), tags: Universe.tagsOf(u), membership: Universe.membership(u) };
}
function profileCard(u) {
  return { username: u.username, created: u.created, ratings: u.ratings, peaks: u.peaks, games: u.games, puzzlesSolved: u.puzzlesSolved, recent: (u.recent || []).slice(0, 10), tags: Universe.tagsOf(u), banned: !!u.banned };
}
function bannedMsg(u) { return 'This account has been banned' + (u.banned && u.banned.reason ? ': ' + u.banned.reason : '.'); }
/** what senpai's admin panel shows about an account */
function adminView(u) {
  return { username: u.username, created: u.created || null, ratings: u.ratings, games: totalGames(u.games.online) + totalGames(u.games.bots), puzzles: u.puzzlesSolved || 0,
    universe: Universe.hasUniverse(u), senpai: Universe.isSenpai(u.username), banned: u.banned || null, tags: Universe.tagsOf(u), membership: Universe.membership(u) };
}
/** asked senpai for Universe and doesn't have it yet (or is only on the free trial) */
const wantsUniverse = u => !!u.universeRequest && (!Universe.hasUniverse(u) || !!(u.universe && u.universe.trial));
function lbEntry(u) {
  return { username: u.username, ratings: u.ratings, peaks: u.peaks, games: { online: totalGames(u.games.online), bots: totalGames(u.games.bots) }, puzzlesSolved: u.puzzlesSolved, ratingEpoch: u.ratingEpoch, tags: Universe.tagsOf(u) };
}

function mergeProgress(u, body) {
  // a client that has not seen the latest reset (an old cached tab) would undo it: ignore its push
  if (body.ratingEpoch !== RATING_EPOCH) return;
  const r = body.ratings || {}, pk = body.peaks || {}, gm = body.games || {}, h = body.history || {};
  for (const k of ['bots', 'puzzles']) {
    if (r[k] != null) u.ratings[k] = num(r[k], 100, 3500, u.ratings[k]);
    u.peaks[k] = Math.max(u.peaks[k] || 0, num(pk[k], 100, 3500, 0), u.ratings[k]);
    if (Array.isArray(h[k])) u.history[k] = h[k].slice(-100).map(x => num(x, 100, 3500, START_RATING));
  }
  if (gm.bots) u.games.bots = { w: num(gm.bots.w, 0, 1e6, 0), l: num(gm.bots.l, 0, 1e6, 0), d: num(gm.bots.d, 0, 1e6, 0) };
  if (body.puzzlesSolved != null) u.puzzlesSolved = num(body.puzzlesSolved, 0, 1e7, u.puzzlesSolved);
  if (body.progress && typeof body.progress === 'object') {
    const s = JSON.stringify(body.progress);
    if (s.length < 100000) u.progress = body.progress;
  }
  if (Array.isArray(body.recentBots)) {
    const online = u.recent.filter(x => x.kind === 'online');
    const bots = body.recentBots.slice(0, 25).filter(x => x && typeof x === 'object').map(x => ({
      kind: 'bots', opp: String(x.opp || '').slice(0, 40), oppRating: num(x.oppRating, 0, 4000, 0),
      result: ['win', 'loss', 'draw'].includes(x.result) ? x.result : 'draw', reason: String(x.reason || '').slice(0, 40),
      rated: !!x.rated, rating: num(x.rating, 100, 3500, null), moves: num(x.moves, 0, 1000, 0), pgn: String(x.pgn || '').slice(0, 8000), at: num(x.at, 0, 1e14, Date.now()),
    }));
    u.recent = online.concat(bots).sort((a, b) => b.at - a.at).slice(0, 25);
  }
}

// ---------------------------------------------------------------- Netlify Blobs adapter
export function blobsAdapter(blobStore) {
  return {
    async get(key) {
      const r = await blobStore.getWithMetadata(key, { type: 'json' });
      return r ? { data: r.data, etag: r.etag } : null;
    },
    async set(key, data, opts = {}) {
      const o = opts.etag ? { onlyIfMatch: opts.etag } : opts.onlyIfNew ? { onlyIfNew: true } : {};
      const r = await blobStore.setJSON(key, data, o);
      return !r || r.modified !== false;
    },
    async del(key) { await blobStore.delete(key); },
    async list(prefix) { const r = await blobStore.list({ prefix }); return r.blobs.map(b => b.key); },
    async dirs(prefix) { const r = await blobStore.list({ prefix, directories: true }); return r.directories; },
  };
}

// ---------------------------------------------------------------- the API
export function createApi(store, options = {}) {
  const cors = options.corsOrigin || '';

  /** Read-modify-write with optimistic locking. fn(current|null) returns the new value, or undefined to leave it. */
  async function update(key, fn) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const cur = await store.get(key);
      const next = await fn(cur ? cur.data : null);
      if (next === undefined) return cur ? cur.data : null;
      const ok = await store.set(key, next, cur ? { etag: cur.etag } : { onlyIfNew: true });
      if (ok) return next;
      await sleep(15 + Math.random() * 40 * (attempt + 1));
    }
    throw new HttpError(503, 'The server is busy, please try again');
  }
  const read = async key => { const r = await store.get(key); return r ? r.data : null; };

  // ---- challenges & friends
  /** a custom starting army/position (Universe perk) or null for the standard start */
  function customFen(sess, fen) {
    if (!fen || Universe.isStandard(fen)) return null;
    if (!Universe.hasUniverse(sess.user)) throw new HttpError(403, 'Custom armies are a Universe perk');
    const r = Universe.checkSetup(fen, Chess);
    if (r.error) throw new HttpError(400, r.error);
    return Universe.isStandard(r.fen) ? null : r.fen;
  }
  async function makeChallenge(sess, b) {
    const tc = Universe.parseTc(b.tc, TIME_CONTROLS, Universe.hasUniverse(sess.user)) ? String(b.tc) : '10+0';
    const fen = customFen(sess, b.fen);
    const c = { creator: playerInfo(sess), tc, fen, color: ['white', 'black'].includes(b.color) ? b.color : 'random', rated: !!(b.rated && sess.user) && !fen, at: Date.now() };
    for (let i = 0; i < 20; i++) {
      const code = crypto.randomBytes(4).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
      if (code.length < 5) continue;
      c.code = code;
      if (await store.set('challenges/' + code, c, { onlyIfNew: true })) return c;
    }
    throw new HttpError(503, 'Could not create a challenge, please try again');
  }
  /** Gives the user a unique 9-digit friend code (index at codes/<code>) the first time it is needed. */
  async function ensureFriendCode(user) {
    if (user.friendCode) return user;
    let code = null;
    for (let i = 0; i < 20 && !code; i++) {
      const c = String(crypto.randomInt(100000000, 1000000000));
      if (await store.set('codes/' + c, { key: user.key }, { onlyIfNew: true })) code = c;
    }
    if (!code) throw new HttpError(503, 'The server is busy, please try again');
    const u = await update('users/' + user.key, u => { if (!u || u.friendCode) return undefined; u.friendCode = code; return u; });
    if (u.friendCode !== code) await store.del('codes/' + code);
    return u;
  }

  // ---- identities
  async function sessionFrom(req, url) {
    let t = '';
    const auth = req.headers.get('authorization') || '';
    if (auth.startsWith('Bearer ')) t = auth.slice(7).trim();
    if (!t) t = url.searchParams.get('token') || '';
    if (!/^[a-f0-9]{48}$/.test(t)) return null;
    const s = await read('sessions/' + t);
    if (s) {
      if (Date.now() - s.created > SESSION_DAYS * 864e5) { await store.del('sessions/' + t); return null; }
      let user = await read('users/' + s.user);
      if (resetRatings(user)) {
        user = await update('users/' + s.user, u => (resetRatings(u) ? u : undefined));
        if (user) await updateLeaderboard(user);
      }
      if (user) return { token: t, user, id: 'u-' + s.user, name: user.username };
    }
    const g = await read('guests/' + t);
    if (g) return { token: t, guest: true, id: 'g-' + t, name: g.name };
    return null;
  }
  function playerInfo(sess) {
    return { id: sess.id, name: sess.name, guest: !!sess.guest, rating: sess.user ? sess.user.ratings.online : null, userKey: sess.user ? sess.user.key : null, tags: sess.user ? Universe.tagsOf(sess.user) : [] };
  }

  // ---- presence (one marker per player per minute; cheap to count with a list)
  async function beat(id) {
    try { await store.set(`seen/${minute(Date.now())}/${id}`, 1, { onlyIfNew: true }); } catch (e) { /* ignore */ }
  }
  async function present(id) {
    const m = minute(Date.now());
    for (const k of [m, m - 1]) if (await store.get(`seen/${k}/${id}`)) return true;
    return false;
  }
  async function onlineCount() {
    const m = minute(Date.now());
    const ids = new Set();
    for (const k of [m, m - 1]) for (const key of await store.list(`seen/${k}/`)) ids.add(key.split('/')[2]);
    return ids.size;
  }
  /** Public activity summary: who is queuing for which time control, which games are on, World Conquest tables. */
  let statsCache = null;
  async function liveStats() {
    const now = Date.now();
    const [online, activeKeys, seeks, lb, roomKeys, cqKeys] = await Promise.all([onlineCount(), store.list('active/'), read('seeks'), read('leaderboard'), store.list('rooms/'), store.list('conquest/')]);
    const markers = (await Promise.all(activeKeys.slice(-40).map(k => read(k).then(v => v && Object.assign({ id: k.split('/')[1] }, v)).catch(() => null))))
      .filter(x => x && now - x.at < 3 * 3600e3);
    const seekList = ((seeks && seeks.list) || []).filter(e => now - e.at < 600e3);
    const queues = {};
    for (const tc of Object.keys(TIME_CONTROLS)) queues[tc] = { seeking: 0, playing: 0 };
    for (const e of seekList) if (queues[e.tc]) queues[e.tc].seeking++;
    for (const g of markers) if (queues[g.tc]) queues[g.tc].playing += 2;
    const live = markers.filter(g => g.white && g.black)
      .sort((a, b) => ((b.white.rating || 0) + (b.black.rating || 0)) - ((a.white.rating || 0) + (a.black.rating || 0))).slice(0, 8)
      .map(g => ({ id: g.id, tc: g.tc, rated: !!g.rated, white: g.white, black: g.black, since: g.at }));
    const roomList = (await Promise.all(roomKeys.slice(-30).map(k => read(k).catch(() => null)))).filter(r => r && now - r.at < 3600e3);
    const cq = (await Promise.all(cqKeys.slice(-30).map(k => read(k).catch(() => null)))).filter(r => r && now - r.at < 3600e3);
    return {
      online, playing: markers.length * 2, players: lb ? Object.keys(lb.entries).length : 0, seeking: seekList.length, queues, live,
      hosted: { waiting: roomList.filter(r => !r.guest).length, playing: roomList.filter(r => r.guest && r.answer).length },
      conquest: { waiting: cq.filter(r => r.status === 'waiting').length, playing: cq.filter(r => r.status === 'playing').length, players: cq.filter(r => r.status === 'waiting' || r.status === 'playing').reduce((n, r) => n + r.seats.length, 0) },
      at: now,
    };
  }
  async function cleanup() {
    const m = minute(Date.now());
    let budget = 300;
    for (const d of await store.dirs('seen/')) {
      const mm = +String(d).replace(/\/$/, '').split('/').pop();
      if (!(mm < m - 3)) continue;
      for (const key of await store.list(`seen/${mm}/`)) { if (budget-- <= 0) return; await store.del(key); }
    }
    for (const [prefix, ttl] of [['challenges/', 3600e3], ['rooms/', 3600e3], ['hosted/', 7 * 864e5], ['conquest/', 2 * 3600e3]]) {
      for (const key of await store.list(prefix)) {
        if (budget-- <= 0) return;
        const c = await read(key);
        if (!c || Date.now() - c.at > ttl) await store.del(key);
      }
    }
  }

  // ---- rate limiting (per IP and 10-minute window)
  async function limited(ip, bucket, max) {
    if (!ip) return false;
    const key = `rl/${bucket}/${Math.floor(Date.now() / 600e3)}/${String(ip).replace(/[^0-9a-fA-F.:]/g, '').replace(/:/g, '_')}`;
    const n = await update(key, c => (c || 0) + 1);
    return n > max;
  }

  // ---- games
  function load(g) { const chess = new Chess(g.startFen || undefined); for (const m of g.moves) chess.move(m); return chess; }
  function colorOf(g, id) { return g.white.id === id ? 'w' : g.black.id === id ? 'b' : null; }
  function view(g, forId) {
    const chess = load(g), now = Date.now();
    return {
      id: g.id, v: g.v, tc: g.tc, rated: g.rated, startFen: g.startFen || null,
      white: { name: g.white.name, rating: g.white.rating, guest: g.white.guest, tags: g.white.tags || [] },
      black: { name: g.black.name, rating: g.black.rating, guest: g.black.guest, tags: g.black.tags || [] },
      moves: g.moves, fen: chess.fen(), turn: chess.turnColor(),
      status: g.status, result: g.result, reason: g.reason, drawOffer: g.drawOffer,
      ratingChange: g.ratingChange, chat: g.chat.slice(-20), rematch: g.rematch,
      clocks: g.clocks, running: g.status === 'active' && g.moves.length >= 2 ? chess.turnColor() : null,
      elapsed: now - g.lastMoveAt, abortIn: g.status === 'active' && g.moves.length < 2 ? Math.max(0, 30000 - (now - g.lastMoveAt)) : null,
      you: forId ? colorOf(g, forId) : null, nextGameId: g.nextGameId || null,
    };
  }
  async function activeGameOf(id) {
    const x = await read('ident/' + id);
    if (!x || !x.gameId) return null;
    const g = await read('games/' + x.gameId);
    return g && g.status === 'active' ? g : null;
  }

  async function createGame(a, b, tc, rated, colorPref, presetId, fen) {
    let white = a, black = b;
    if (colorPref === 'black' || (colorPref !== 'white' && Math.random() < 0.5)) { white = b; black = a; }
    const [mins, inc] = Universe.parseTc(tc, TIME_CONTROLS, true);
    const g = {
      id: presetId || randHex(6), v: 1,
      white, black, tc, base: mins * 60000, inc: inc * 1000,
      rated: !!(rated && white.userKey && black.userKey) && !fen, startFen: fen || null,
      moves: [], clocks: { w: mins * 60000, b: mins * 60000 },
      lastMoveAt: Date.now(), created: Date.now(), status: 'active',
      result: null, reason: null, drawOffer: null, ratingChange: null, chat: [], rematch: { w: false, b: false },
    };
    await store.set('games/' + g.id, g);
    // the marker carries a public summary so /api/stats can list live games without opening each one
    const pub = x => ({ name: x.name, rating: x.rating, guest: !!x.guest, tags: x.tags || [] });
    await store.set('active/' + g.id, { at: g.created, tc, rated: g.rated, white: pub(white), black: pub(black) });
    await Promise.all([white, black].map(p => store.set('ident/' + p.id, { gameId: g.id })));
    await update('seeks', s => { const list = (s && s.list) || []; const next = list.filter(x => x.id !== white.id && x.id !== black.id); return next.length === list.length ? undefined : { list: next }; });
    return g;
  }

  /** Marks the game ended inside a game mutation. Returns user updates to apply after the game is saved. */
  async function endGame(g, chess, result, reason) {
    if (g.status !== 'active') return null;
    g.status = 'ended'; g.result = result; g.reason = reason; g.drawOffer = null;
    if (g.moves.length >= 2) {
      const t = chess.turnColor();
      g.clocks[t] = Math.max(0, g.clocks[t] - (Date.now() - g.lastMoveAt));
    }
    g.lastMoveAt = Date.now();
    g.pgn = chess.pgn({ Event: 'Chess World online game', Site: 'Chess World', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'), White: g.white.name, Black: g.black.name, Result: result, TimeControl: g.tc });
    if (reason === 'aborted') return { aborted: true };
    const sw = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
    const uw = g.white.userKey ? await read('users/' + g.white.userKey) : null;
    const ub = g.black.userKey ? await read('users/' + g.black.userKey) : null;
    const after = { w: null, b: null, sw };
    if (g.rated && uw && ub) {
      const rw = uw.ratings.online, rb = ub.ratings.online;
      const nw = eloNext(rw, rb, sw, totalGames(uw.games.online));
      const nb = eloNext(rb, rw, 1 - sw, totalGames(ub.games.online));
      g.ratingChange = { w: nw - rw, b: nb - rb };
      after.w = { key: uw.key, opp: ub.username, oppRating: rb, score: sw, delta: nw - rw };
      after.b = { key: ub.key, opp: uw.username, oppRating: rw, score: 1 - sw, delta: nb - rb };
    } else {
      if (uw) after.w = { key: uw.key, opp: g.black.name, oppRating: g.black.rating, score: sw, delta: null };
      if (ub) after.b = { key: ub.key, opp: g.white.name, oppRating: g.white.rating, score: 1 - sw, delta: null };
    }
    return after;
  }
  async function applyEnd(g, after) {
    await store.del('active/' + g.id).catch(() => {});
    for (const p of [g.white, g.black]) {
      await update('ident/' + p.id, x => (x && x.gameId === g.id ? { gameId: null } : undefined));
    }
    await applyResults(g, after);
  }
  /** Adds a finished game to both players' records (and ratings, when rated). */
  async function applyResults(g, after) {
    if (!after || after.aborted) return;
    for (const r of [after.w, after.b]) {
      if (!r) continue;
      const u = await update('users/' + r.key, u => {
        if (!u) return undefined;
        const st = u.games.online;
        if (r.score === 1) st.w++; else if (r.score === 0) st.l++; else st.d++;
        if (r.delta != null) {
          u.ratings.online = Math.max(100, u.ratings.online + r.delta);
          u.peaks.online = Math.max(u.peaks.online || 0, u.ratings.online);
          u.history.online.push(u.ratings.online);
          if (u.history.online.length > 100) u.history.online.shift();
        }
        u.recent.unshift({ kind: 'online', opp: r.opp, oppRating: r.oppRating, result: r.score === 1 ? 'win' : r.score === 0 ? 'loss' : 'draw', reason: g.reason, tc: g.tc, rated: g.rated, rating: u.ratings.online, moves: g.moves.length, pgn: g.pgn, at: Date.now() });
        u.recent = u.recent.slice(0, 25);
        return u;
      });
      if (u) await updateLeaderboard(u);
    }
  }
  async function updateLeaderboard(u) {
    await update('leaderboard', lb => { lb = lb || { entries: {} }; if (u.banned) delete lb.entries[u.key]; else lb.entries[u.key] = lbEntry(u); return lb; });
  }

  /** Timeouts that would have fired on a server timer: abort window, flag, abandonment. */
  async function timeouts(g, chess) {
    if (g.status !== 'active') return null;
    const now = Date.now();
    if (g.moves.length < 2) return now - g.lastMoveAt > 30000 ? ['*', 'aborted'] : null;
    const turn = chess.turnColor();
    if (g.clocks[turn] - (now - g.lastMoveAt) <= 0) return flagResult(g, chess, turn);
    if (now - g.lastMoveAt > 90000) {
      const p = turn === 'w' ? g.white : g.black;
      if (!(await present(p.id))) return [turn === 'w' ? '0-1' : '1-0', 'abandoned'];
    }
    return null;
  }
  function flagResult(g, chess, color) {
    const other = color === 'w' ? 'b' : 'w';
    g.clocks[color] = 0;
    return chess.hasMatingMaterial(other) ? [other === 'w' ? '1-0' : '0-1', 'timeout'] : ['1/2-1/2', 'timeout vs insufficient material'];
  }

  /**
   * Safely change a game. fn(g, chess) may throw HttpError, return a [result, reason] pair to end
   * the game, return false for "no change", or anything else for "changed".
   */
  async function mutateGame(id, fn) {
    for (let attempt = 0; attempt < 12; attempt++) {
      const cur = await store.get('games/' + id);
      if (!cur) throw new HttpError(404, 'Game not found');
      const g = cur.data, chess = load(g);
      let out = await fn(g, chess);
      if (out === false) {
        const t = await timeouts(g, chess);
        if (!t) return g;
        out = t;
      }
      let after = null;
      if (Array.isArray(out)) after = await endGame(g, chess, out[0], out[1]);
      g.v = (g.v || 0) + 1;
      const spawn = g._spawn;
      delete g._spawn;
      if (await store.set('games/' + id, g, { etag: cur.etag })) {
        if (after) await applyEnd(g, after);
        if (spawn) await createGame(spawn.a, spawn.b, g.tc, g.rated, 'white', g.nextGameId, g.startFen);
        return g;
      }
      await sleep(15 + Math.random() * 40 * (attempt + 1));
    }
    throw new HttpError(503, 'The server is busy, please try again');
  }

  // ---- rated player-hosted games: they count once BOTH players report the same game
  const HOSTED_END_REASONS = ['resignation', 'timeout', 'timeout vs insufficient material', 'agreement', 'abandoned'];
  async function checkHostedReport(b) {
    if (!b || typeof b !== 'object') throw new HttpError(400, 'Bad report');
    if (typeof b.id !== 'string' || !/^[a-f0-9]{12}$/.test(b.id)) throw new HttpError(400, 'Bad game id');
    if (!Universe.parseTc(b.tc, TIME_CONTROLS, true)) throw new HttpError(400, 'Unknown time control');
    if (!['1-0', '0-1', '1/2-1/2'].includes(b.result)) throw new HttpError(400, 'Bad result');
    const wk = String(b.white || '').toLowerCase(), bk = String(b.black || '').toLowerCase();
    if (!USERNAME_RE.test(wk) || !USERNAME_RE.test(bk)) throw new HttpError(400, 'Both players need Chess World accounts');
    if (wk === bk) throw new HttpError(400, 'You cannot play a rated game against yourself');
    const [uw, ub] = await Promise.all([read('users/' + wk), read('users/' + bk)]);
    if (!uw || !ub) throw new HttpError(400, 'Both players need Chess World accounts');
    if (!Array.isArray(b.moves) || b.moves.length < 2 || b.moves.length > 1000) throw new HttpError(400, 'Too few moves for a rated game');
    if (b.fen && !Universe.isStandard(b.fen)) throw new HttpError(400, 'Custom-army games are casual');
    const chess = new Chess();
    for (const u of b.moves) if (typeof u !== 'string' || u.length > 5 || !chess.move(u)) throw new HttpError(400, 'The game contains an illegal move');
    const o = chess.outcome();
    const reason = String(b.reason || '');
    if (o.over) { if (o.result !== b.result || o.reason !== reason) throw new HttpError(400, 'The result does not match the final position'); }
    else if (!HOSTED_END_REASONS.includes(reason)) throw new HttpError(400, 'The game was not finished');
    const moves = b.moves.slice();
    const pgn = chess.pgn({ Event: 'Chess World hosted game', Site: 'Chess World', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'), White: uw.username, Black: ub.username, Result: b.result, TimeControl: b.tc });
    return { rec: { id: b.id, white: wk, black: bk, tc: b.tc, moves, result: b.result, reason, pgn }, fp: JSON.stringify([wk, bk, b.tc, moves.join(' '), b.result, reason]) };
  }

  // ---- responses
  function respond(code, data) {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
    if (cors) Object.assign(headers, { 'Access-Control-Allow-Origin': cors, 'Access-Control-Allow-Headers': 'Content-Type, Authorization', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS' });
    return new Response(code === 204 ? null : JSON.stringify(data), { status: code, headers });
  }
  async function body(req) {
    const text = await req.text();
    if (text.length > 256 * 1024) throw new HttpError(413, 'Body too large');
    try { return text ? JSON.parse(text) : {}; } catch (e) { throw new HttpError(400, 'Invalid JSON'); }
  }

  async function route(req, url, ctx) {
    const p = url.pathname.replace(/\/+$/, ''), m = req.method;
    const ip = ctx.ip || (req.headers.get('x-nf-client-connection-ip') || req.headers.get('x-forwarded-for') || '').split(',')[0].trim();

    if (p === '/api/health') return respond(200, { ok: true, name: 'Chess World', version: 1, realtime: 'poll' });
    if (p === '/api/stats') {
      if (Math.random() < 0.1) cleanup().catch(() => {});
      if (statsCache && Date.now() - statsCache.at < 8000) return respond(200, statsCache);
      return respond(200, statsCache = await liveStats());
    }

    if (p === '/api/register' && m === 'POST') {
      if (await limited(ip, 'auth', 30)) throw new HttpError(429, 'Too many attempts, try again later');
      const b = await body(req);
      const username = String(b.username || '').trim(), password = String(b.password || '');
      if (!USERNAME_RE.test(username)) throw new HttpError(400, 'Username must be 3-20 letters, numbers, _ or -');
      if (password.length < 6 || password.length > 200) throw new HttpError(400, 'Password must be at least 6 characters');
      // the site owner's name can only be registered with SENPAI_CODE, so nobody else can claim it first
      if (Universe.isSenpai(username) && !(options.senpaiCode && b.code === options.senpaiCode)) {
        if (await read('users/' + username.toLowerCase())) throw new HttpError(409, 'That username is taken');
        throw new HttpError(403, 'That username is reserved');
      }
      const salt = randHex(16);
      const u = newUserRecord(username, salt, (await hashPassword(password, salt)).toString('hex'));
      if (b.progress) mergeProgress(u, b.progress);
      if (!(await store.set('users/' + u.key, u, { onlyIfNew: true }))) throw new HttpError(409, 'That username is taken');
      const t = randHex(24);
      await store.set('sessions/' + t, { user: u.key, created: Date.now() });
      await updateLeaderboard(u);
      return respond(200, { token: t, user: publicUser(u) });
    }
    if (p === '/api/login' && m === 'POST') {
      if (await limited(ip, 'auth', 30)) throw new HttpError(429, 'Too many attempts, try again later');
      const b = await body(req);
      const key = String(b.username || '').trim().toLowerCase();
      const u = USERNAME_RE.test(key) ? await read('users/' + key) : null;
      if (!u) throw new HttpError(401, 'Wrong username or password');
      const h = await hashPassword(String(b.password || ''), u.salt);
      if (!crypto.timingSafeEqual(h, Buffer.from(u.hash, 'hex'))) throw new HttpError(401, 'Wrong username or password');
      if (u.banned) return respond(403, { error: bannedMsg(u), banned: true });
      const t = randHex(24);
      await store.set('sessions/' + t, { user: u.key, created: Date.now() });
      return respond(200, { token: t, user: publicUser(u) });
    }
    if (p === '/api/guest' && m === 'POST') {
      if (await limited(ip, 'guest', 60)) throw new HttpError(429, 'Too many requests');
      const t = randHex(24);
      const name = 'Guest' + (1000 + Math.floor(Math.random() * 9000));
      await store.set('guests/' + t, { name, created: Date.now() });
      return respond(200, { token: t, guest: { name } });
    }
    if (p === '/api/logout' && m === 'POST') {
      const sess = await sessionFrom(req, url);
      if (sess && !sess.guest) await store.del('sessions/' + sess.token);
      return respond(200, { ok: true });
    }
    if (p === '/api/leaderboard') {
      const q = url.searchParams.get('type');
      const type = ['online', 'bots', 'puzzles'].includes(q) ? q : 'online';
      const lb = (await read('leaderboard')) || { entries: {} };
      const entries = Object.values(lb.entries).filter(u => u.ratingEpoch === RATING_EPOCH && (type === 'puzzles' ? u.puzzlesSolved > 0 : u.games[type] > 0))
        .sort((a, b) => b.ratings[type] - a.ratings[type]).slice(0, 100)
        .map(u => ({ username: u.username, rating: u.ratings[type], peak: u.peaks[type], games: type === 'puzzles' ? u.puzzlesSolved : u.games[type], tags: u.tags || [] }));
      return respond(200, { type, entries });
    }
    if (p.startsWith('/api/user/')) {
      const key = decodeURIComponent(p.slice(10)).toLowerCase();
      const u = USERNAME_RE.test(key) ? await read('users/' + key) : null;
      resetRatings(u); // display only; saved on the player's next visit
      return u ? respond(200, { user: profileCard(u) }) : respond(404, { error: 'No such player' });
    }
    if (p === '/api/stream') return respond(404, { error: 'This server uses /api/poll for live updates' });

    // ---- everything below needs a session
    const sess = await sessionFrom(req, url);
    if (!sess) throw new HttpError(401, 'Please sign in or continue as guest');
    // a banned account can do nothing but sign out
    if (sess.user && sess.user.banned) return respond(403, { error: bannedMsg(sess.user), banned: true });

    // ---- senpai's admin panel: find accounts, ban and unban them
    if (p === '/api/admin/users') {
      if (!sess.user || !Universe.isSenpai(sess.user.username)) throw new HttpError(403, 'Only senpai can do that');
      const q = String(url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 20);
      const filter = url.searchParams.get('filter');
      const [keys, bans, uni, reqs, online] = await Promise.all([store.list('users/'), read('bans'), read('universe'), read('uni-requests'), onlineCount()]);
      const all = keys.map(k => k.slice(6));
      const live = l => Object.keys(l || {}).filter(k => !l[k].until || l[k].until > Date.now());
      let pick = filter === 'banned' ? Object.keys((bans && bans.list) || {}) : filter === 'universe' ? live(uni && uni.members) : filter === 'requests' ? Object.keys((reqs && reqs.list) || {}) : all;
      if (q) pick = pick.filter(k => k.includes(q)).sort((a, b) => (a === q ? -1 : b === q ? 1 : 0));
      let users = (await Promise.all(pick.slice(-50).reverse().map(k => read('users/' + k)))).filter(Boolean);
      if (filter === 'requests') users = users.filter(wantsUniverse);
      return respond(200, { users: users.map(adminView), totals: { players: all.length, banned: Object.keys((bans && bans.list) || {}).length, universe: live(uni && uni.members).length, requests: Object.keys((reqs && reqs.list) || {}).length, online } });
    }
    if (p === '/api/admin/ban' && m === 'POST') {
      if (!sess.user || !Universe.isSenpai(sess.user.username)) throw new HttpError(403, 'Only senpai can do that');
      const b = await body(req);
      const key = String(b.username || '').trim().toLowerCase();
      if (!USERNAME_RE.test(key)) throw new HttpError(404, 'No player with that username');
      if (Universe.isSenpai(key)) throw new HttpError(400, 'Senpai cannot be banned');
      const on = b.on !== false, reason = String(b.reason || '').replace(/\s+/g, ' ').trim().slice(0, 200), at = Date.now();
      const u = await update('users/' + key, u => { if (!u) return undefined; if (on) u.banned = { reason, at }; else delete u.banned; return u; });
      if (!u) throw new HttpError(404, 'No player with that username');
      await update('bans', l => { l = l || { list: {} }; if (on) l.list[key] = { username: u.username, reason, at }; else delete l.list[key]; return l; });
      await updateLeaderboard(u);
      if (on) await update('seeks', x => { const list = (x && x.list) || []; const next = list.filter(y => y.id !== 'u-' + key); return next.length === list.length ? undefined : { list: next }; });
      return respond(200, { user: adminView(u) });
    }

    if (p === '/api/poll') {
      if (url.searchParams.get('beat')) await beat(sess.id);
      const x = await read('ident/' + sess.id);
      const ids = [...new Set([url.searchParams.get('game'), x && x.gameId].filter(v => v && /^[a-f0-9]{12}$/.test(v)))];
      const out = {};
      for (const gid of ids) {
        let g;
        try { g = await mutateGame(gid, () => false); } catch (e) { if (e.code === 404) continue; throw e; }
        const v = view(g, sess.id);
        if (gid === url.searchParams.get('game')) out.game = v; else out.current = v;
      }
      return respond(200, out);
    }
    if (p === '/api/me') return sess.user ? respond(200, { user: publicUser(sess.user) }) : respond(200, { guest: { name: sess.name } });
    // ---- senpai (the site owner) gives and takes Universe; members are also listed in one 'universe' blob
    if (p === '/api/universe/members') {
      if (!sess.user || !Universe.isSenpai(sess.user.username)) throw new HttpError(403, 'Only senpai can do that');
      const list = (await read('universe')) || { members: {} };
      return respond(200, { members: Object.values(list.members).filter(x => !x.until || x.until > Date.now()) });
    }
    if (p === '/api/universe/grant' && m === 'POST') {
      if (!sess.user || !Universe.isSenpai(sess.user.username)) throw new HttpError(403, 'Only senpai can do that');
      const b = await body(req);
      const key = String(b.username || '').trim().toLowerCase();
      if (!USERNAME_RE.test(key)) throw new HttpError(404, 'No player with that username');
      if (Universe.isSenpai(key)) throw new HttpError(400, 'Senpai always has Universe');
      const on = b.on !== false, since = Date.now();
      const days = Number(b.days) > 0 ? Math.min(3650, Math.round(Number(b.days))) : null; // a month, a year, or for good
      const until = on && days ? since + days * 864e5 : null;
      const u = await update('users/' + key, u => { if (!u) return undefined; u.universe = on ? { on: true, since, until } : { on: false, since: null }; if (on) delete u.universeRequest; return u; });
      if (!u) throw new HttpError(404, 'No player with that username');
      await update('universe', l => { l = l || { members: {} }; if (on) l.members[key] = { username: u.username, since, until }; else delete l.members[key]; return l; });
      if (on) await update('uni-requests', l => { if (!l || !l.list || !l.list[key]) return undefined; delete l.list[key]; return l; });
      await updateLeaderboard(u);
      return respond(200, { username: u.username, universe: Universe.hasUniverse(u) });
    }
    // ---- players: a free trial (once per account) and asking senpai for Universe
    if (p === '/api/universe/trial' && m === 'POST') {
      if (!sess.user) throw new HttpError(403, 'Create an account to try Universe');
      let why = null;
      const until = Date.now() + Universe.TRIAL_DAYS * 864e5;
      const u = await update('users/' + sess.user.key, u => {
        if (!u) return undefined;
        if (Universe.hasUniverse(u)) { why = 'You already have Universe'; return undefined; }
        if (u.universeTrialUsed) { why = 'You have already used your free trial'; return undefined; }
        u.universe = { on: true, since: Date.now(), until, trial: true }; u.universeTrialUsed = true; return u;
      });
      if (why || !u) throw new HttpError(400, why || 'Try again');
      await update('universe', l => { l = l || { members: {} }; l.members[u.key] = { username: u.username, since: Date.now(), until, trial: true }; return l; });
      await updateLeaderboard(u);
      return respond(200, { user: publicUser(u) });
    }
    if (p === '/api/universe/request' && m === 'POST') {
      if (!sess.user) throw new HttpError(403, 'Create an account first');
      const b = await body(req);
      if (!b.cancel && Universe.hasUniverse(sess.user) && !(sess.user.universe && sess.user.universe.trial)) throw new HttpError(400, 'You already have Universe');
      const rq = { plan: b.plan === 'year' ? 'year' : 'month', at: Date.now() };
      const u = await update('users/' + sess.user.key, u => { if (!u) return undefined; if (b.cancel) delete u.universeRequest; else u.universeRequest = rq; return u; });
      await update('uni-requests', l => { l = l || { list: {} }; if (b.cancel) delete l.list[u.key]; else l.list[u.key] = { username: u.username, plan: rq.plan, at: rq.at }; return l; });
      return respond(200, { user: publicUser(u) });
    }
    if (p === '/api/progress' && m === 'POST') {
      if (!sess.user) throw new HttpError(403, 'Guests cannot save progress');
      const b = await body(req);
      const u = await update('users/' + sess.user.key, u => { if (!u) return undefined; mergeProgress(u, b); return u; });
      await updateLeaderboard(u);
      return respond(200, { user: publicUser(u) });
    }

    if (p === '/api/seek' && m === 'POST') {
      const b = await body(req);
      const tc = TIME_CONTROLS[b.tc] ? b.tc : '5+0';
      const cur = await activeGameOf(sess.id);
      if (cur) throw new HttpError(409, 'You are already in a game', { gameId: cur.id });
      await beat(sess.id);
      const rated = !!(b.rated && sess.user);
      const me = playerInfo(sess);
      const myRating = sess.user ? sess.user.ratings.online : START_RATING;
      let match = null;
      const presentCache = new Map();
      const isPresent = async id => { if (!presentCache.has(id)) presentCache.set(id, await present(id)); return presentCache.get(id); };
      await update('seeks', async s => {
        match = null;
        const now = Date.now();
        const list = [];
        for (const e of (s && s.list) || []) if (e.id !== sess.id && now - e.at < 600e3 && await isPresent(e.id)) list.push(e);
        match = list.find(e => e.tc === tc && e.rated === rated && (!rated || Math.abs(e.rating - myRating) <= 300 + (now - e.at) / 100)) || null;
        if (match) return { list: list.filter(e => e !== match) };
        list.push({ id: sess.id, tc, rated, rating: myRating, at: now, player: me });
        return { list };
      });
      if (match) {
        const g = await createGame(match.player, me, tc, rated);
        return respond(200, { status: 'matched', game: view(g, sess.id) });
      }
      return respond(200, { status: 'waiting', tc, rated });
    }
    if (p === '/api/seek/cancel' && m === 'POST') {
      await update('seeks', s => { const list = (s && s.list) || []; const next = list.filter(e => e.id !== sess.id); return next.length === list.length ? undefined : { list: next }; });
      return respond(200, { ok: true });
    }
    if (p === '/api/challenge' && m === 'POST') return respond(200, { code: (await makeChallenge(sess, await body(req))).code });

    if (p === '/api/friends' || p.startsWith('/api/friends/')) {
      if (!sess.user) throw new HttpError(403, 'Create an account to add friends');
      const meKey = sess.user.key;
      const liveInvites = u => (u.invites || []).filter(i => Date.now() - i.at < INVITE_TTL);
      const friendView = async u => ({ username: u.username, ratings: u.ratings, online: await present('u-' + u.key) });
      if (p === '/api/friends' && m === 'GET') {
        await beat(sess.id);
        const me = await ensureFriendCode(sess.user);
        const friends = (await Promise.all((me.friends || []).map(k => read('users/' + k)))).filter(Boolean);
        return respond(200, { code: me.friendCode, friends: await Promise.all(friends.map(friendView)), invites: liveInvites(me) });
      }
      if (m !== 'POST') throw new HttpError(404, 'Not found');
      const b = await body(req);
      if (p === '/api/friends/add') {
        const code = String(b.code || '').replace(/\D/g, '');
        if (!/^\d{9}$/.test(code)) throw new HttpError(400, 'Friend codes are 9 digits');
        if (await limited(ip, 'friend', 30)) throw new HttpError(429, 'Too many attempts, try again later');
        const ref = await read('codes/' + code);
        const other = ref && await read('users/' + ref.key);
        if (!other) throw new HttpError(404, 'No player has that friend code');
        if (other.key === meKey) throw new HttpError(400, 'That is your own friend code');
        if ((sess.user.friends || []).includes(other.key)) throw new HttpError(409, 'You are already friends');
        await update('users/' + meKey, u => {
          if (!u) return undefined;
          u.friends = u.friends || [];
          if (u.friends.length >= 200) throw new HttpError(400, 'Friend list is full');
          if (!u.friends.includes(other.key)) u.friends.push(other.key);
          return u;
        });
        await update('users/' + other.key, u => { if (!u) return undefined; u.friends = u.friends || []; if (u.friends.includes(meKey)) return undefined; u.friends.push(meKey); return u; });
        return respond(200, { friend: await friendView(other) });
      }
      const otherKey = String(b.username || '').toLowerCase();
      if (p === '/api/friends/remove') {
        if (USERNAME_RE.test(otherKey)) {
          await update('users/' + meKey, u => { if (!u) return undefined; u.friends = (u.friends || []).filter(k => k !== otherKey); return u; });
          await update('users/' + otherKey, u => { if (!u) return undefined; u.friends = (u.friends || []).filter(k => k !== meKey); return u; });
        }
        return respond(200, { ok: true });
      }
      if (p === '/api/friends/invite') {
        if (!(sess.user.friends || []).includes(otherKey)) throw new HttpError(404, 'Not on your friend list');
        const c = await makeChallenge(sess, b);
        await update('users/' + otherKey, u => {
          if (!u) return undefined;
          u.invites = liveInvites(u).filter(i => i.from !== sess.user.username).concat({ from: sess.user.username, code: c.code, tc: c.tc, rated: c.rated, at: Date.now() }).slice(-10);
          return u;
        });
        return respond(200, { code: c.code });
      }
      if (p === '/api/friends/dismiss') {
        await update('users/' + meKey, u => { if (!u) return undefined; u.invites = liveInvites(u).filter(i => i.code !== String(b.code || '')); return u; });
        return respond(200, { ok: true });
      }
      throw new HttpError(404, 'Not found');
    }
    const cm = /^\/api\/challenge\/([A-Za-z0-9]{1,12})(\/(accept|cancel))?$/.exec(p);
    if (cm) {
      const key = 'challenges/' + cm[1].toUpperCase();
      const c = await read(key);
      const gone = () => new HttpError(404, 'This challenge has expired or was already accepted');
      if (!c || c.taken || Date.now() - c.at > 3600e3) throw gone();
      if (!cm[3]) return respond(200, { code: c.code, tc: c.tc, fen: c.fen || null, color: c.color, rated: c.rated, creator: c.creator.name, mine: c.creator.id === sess.id });
      if (cm[3] === 'cancel') {
        if (c.creator.id !== sess.id) throw new HttpError(403, 'Not your challenge');
        await store.del(key);
        return respond(200, { ok: true });
      }
      if (c.creator.id === sess.id) throw new HttpError(400, 'Send this link to a friend — you cannot accept your own challenge');
      if (await activeGameOf(sess.id)) throw new HttpError(409, 'You are already in a game');
      let won = false;
      await update(key, cur => { if (!cur || cur.taken) { won = false; return undefined; } won = true; return Object.assign({}, cur, { taken: sess.id }); });
      if (!won) throw gone();
      const g = await createGame(c.creator, playerInfo(sess), c.tc, c.rated && !!sess.user, c.color === 'random' ? 'random' : c.color, null, c.fen);
      await store.del(key);
      return respond(200, { game: view(g, sess.id) });
    }

    // ---- player-hosted matches (signalling only; the game runs in the host's browser)
    if (p === '/api/room' && m === 'POST') {
      if (await limited(ip, 'room', 60)) throw new HttpError(429, 'Too many requests');
      const b = await body(req);
      const tc = Universe.parseTc(b.tc, TIME_CONTROLS, Universe.hasUniverse(sess.user)) ? String(b.tc) : '10+0';
      const fen = customFen(sess, b.fen);
      const r = { host: playerInfo(sess), tc, fen, color: ['white', 'black'].includes(b.color) ? b.color : 'random', rated: !!(b.rated && sess.user) && !fen, at: Date.now(), guest: null, offer: null, answer: null };
      for (let i = 0; i < 20; i++) {
        const code = crypto.randomBytes(4).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase();
        if (code.length < 5) continue;
        r.code = code;
        if (await store.set('rooms/' + code, r, { onlyIfNew: true })) return respond(200, { code });
      }
      throw new HttpError(503, 'Could not create a match, please try again');
    }
    const rm = /^\/api\/room\/([A-Za-z0-9]{1,12})(\/(join|answer|reset|cancel))?$/.exec(p);
    if (rm) {
      const key = 'rooms/' + rm[1].toUpperCase();
      const r = await read(key);
      const gone = () => new HttpError(404, 'This match has ended or the link has expired');
      if (!r || Date.now() - r.at > 3600e3) throw gone();
      const mine = r.host.id === sess.id, action = rm[3];
      if (!action) {
        if (mine) return respond(200, { code: r.code, tc: r.tc, fen: r.fen || null, color: r.color, rated: !!r.rated, mine: true, guest: r.guest ? { name: r.guest.name, rating: r.guest.rating } : null, offer: r.offer, answer: r.answer });
        const me = r.guest && r.guest.id === sess.id;
        return respond(200, { code: r.code, tc: r.tc, fen: r.fen || null, color: r.color, rated: !!r.rated, mine: false, host: r.host.name, hostRating: r.host.rating, taken: !!r.guest && !me, answer: me ? r.answer : null });
      }
      if (m !== 'POST') throw new HttpError(405, 'POST required');
      const b = await body(req);
      const sdp = v => typeof v === 'string' && v.length > 0 && v.length <= 20000;
      if (action === 'join') {
        if (mine) throw new HttpError(400, 'Send this link to a friend — you are the host');
        if (!sdp(b.offer)) throw new HttpError(400, 'Bad connection offer');
        let err = null;
        await update(key, cur => {
          if (!cur) { err = gone(); return undefined; }
          if (cur.guest && cur.guest.id !== sess.id) { err = new HttpError(409, 'Someone else already joined this match'); return undefined; }
          return Object.assign({}, cur, { guest: playerInfo(sess), offer: b.offer, answer: null, at: Date.now() });
        });
        if (err) throw err;
        return respond(200, { ok: true });
      }
      if (!mine) throw new HttpError(403, 'Only the host can do that');
      if (action === 'answer') {
        if (!sdp(b.answer)) throw new HttpError(400, 'Bad connection answer');
        let err = null;
        await update(key, cur => {
          if (!cur) { err = gone(); return undefined; }
          if (!cur.offer) { err = new HttpError(400, 'Nobody has joined yet'); return undefined; }
          return Object.assign({}, cur, { answer: b.answer, at: Date.now() });
        });
        if (err) throw err;
        return respond(200, { ok: true });
      }
      if (action === 'reset') {
        await update(key, cur => (cur ? Object.assign({}, cur, { guest: null, offer: null, answer: null, at: Date.now() }) : undefined));
        return respond(200, { ok: true });
      }
      await store.del(key);
      return respond(200, { ok: true });
    }

    if (p === '/api/hosted/report' && m === 'POST') {
      if (!sess.user) throw new HttpError(403, 'Sign in to play rated games');
      if (await limited(ip, 'hosted', 200)) throw new HttpError(429, 'Too many requests');
      const { rec, fp } = await checkHostedReport(await body(req));
      const me = sess.user.key;
      if (me !== rec.white && me !== rec.black) throw new HttpError(403, 'You did not play in this game');
      const you = me === rec.white ? 'w' : 'b';
      const key = 'hosted/' + rec.id;
      let outcome = null;
      const x = await update(key, cur => {
        if (!cur) { outcome = 'pending'; return { id: rec.id, fp, white: rec.white, black: rec.black, reports: [me], status: 'pending', at: Date.now() }; }
        if (cur.white !== rec.white || cur.black !== rec.black) { outcome = 'notyours'; return undefined; }
        if (cur.status === 'rated' || cur.status === 'disputed' || cur.status === 'rating') { outcome = cur.status; return undefined; }
        if (cur.fp !== fp) { outcome = 'disputed'; return Object.assign({}, cur, { status: 'disputed' }); }
        if (cur.reports.includes(me)) { outcome = 'pending'; return undefined; }
        outcome = 'rate';
        return Object.assign({}, cur, { reports: cur.reports.concat(me), status: 'rating' });
      });
      if (outcome === 'notyours') throw new HttpError(403, 'You did not play in this game');
      if (outcome === 'rated') return respond(200, { status: 'rated', you, ratingChange: x.ratingChange, rating: sess.user.ratings.online });
      if (outcome !== 'rate') return respond(200, { status: outcome === 'rating' ? 'pending' : outcome, you });
      // both players agree: rate it like a server game
      const [uw, ub] = await Promise.all([read('users/' + rec.white), read('users/' + rec.black)]);
      const sw = rec.result === '1-0' ? 1 : rec.result === '0-1' ? 0 : 0.5;
      const rw = uw.ratings.online, rb = ub.ratings.online;
      const nw = eloNext(rw, rb, sw, totalGames(uw.games.online));
      const nb = eloNext(rb, rw, 1 - sw, totalGames(ub.games.online));
      const g = { reason: rec.reason, tc: rec.tc, rated: true, moves: rec.moves, pgn: rec.pgn };
      await applyResults(g, {
        w: { key: uw.key, opp: ub.username, oppRating: rb, score: sw, delta: nw - rw },
        b: { key: ub.key, opp: uw.username, oppRating: rw, score: 1 - sw, delta: nb - rb },
      });
      const ratingChange = { w: nw - rw, b: nb - rb };
      await update(key, cur => Object.assign({}, cur || { id: rec.id, white: rec.white, black: rec.black, at: Date.now() }, { status: 'rated', ratingChange }));
      return respond(200, { status: 'rated', you, ratingChange, rating: you === 'w' ? nw : nb });
    }

    if (p === '/api/game/current') {
      const x = await read('ident/' + sess.id);
      let g = null;
      if (x && x.gameId) { try { g = await mutateGame(x.gameId, () => false); } catch (e) { if (e.code !== 404) throw e; } }
      return respond(200, { game: g ? view(g, sess.id) : null });
    }
    const gm = /^\/api\/game\/([a-f0-9]{12})(\/(move|resign|draw|abort|chat|rematch))?$/.exec(p);
    if (gm) {
      const gid = gm[1], action = gm[3];
      if (!action) return respond(200, { game: view(await mutateGame(gid, () => false), sess.id) });
      if (m !== 'POST') throw new HttpError(405, 'POST required');
      const b = await body(req);
      let spawned = null;
      await mutateGame(gid, async (g, chess) => {
        const color = colorOf(g, sess.id);
        if (!color) throw new HttpError(403, 'You are not playing in this game');
        const other = color === 'w' ? 'b' : 'w';
        if (action === 'move') {
          if (g.status !== 'active') throw new HttpError(400, 'Game is over', { game: view(g, sess.id) });
          if (chess.turnColor() !== color) throw new HttpError(400, 'Not your turn', { game: view(g, sess.id) });
          const now = Date.now();
          if (g.moves.length >= 2) {
            const left = g.clocks[color] - (now - g.lastMoveAt);
            if (left <= 0) return flagResult(g, chess, color);
            g.clocks[color] = left + g.inc;
          }
          const mv = chess.move(String(b.uci || ''));
          if (!mv) throw new HttpError(400, 'Illegal move', { game: view(g, sess.id) });
          g.moves.push(mv.uci);
          g.lastMoveAt = now;
          g.drawOffer = null;
          const o = chess.outcome();
          return o.over ? [o.result, o.reason] : true;
        }
        if (action === 'resign') {
          if (g.status !== 'active') throw new HttpError(400, 'Game is over');
          return g.moves.length < 2 ? ['*', 'aborted'] : [color === 'w' ? '0-1' : '1-0', 'resignation'];
        }
        if (action === 'abort') {
          if (g.status !== 'active' || g.moves.length >= 2) throw new HttpError(400, 'Too late to abort');
          return ['*', 'aborted'];
        }
        if (action === 'draw') {
          if (g.status !== 'active') throw new HttpError(400, 'Game is over');
          if (b.action === 'accept' && g.drawOffer === other) return ['1/2-1/2', 'agreement'];
          if (b.action === 'decline' && g.drawOffer === other) { g.drawOffer = null; return true; }
          if (b.action === 'offer' && !g.drawOffer && g.moves.length >= 2) { g.drawOffer = color; return true; }
          return false;
        }
        if (action === 'chat') {
          if (g.chat.length >= 200) return false;
          // Universe members may type their own message and send emotes; everyone else picks a quick-chat phrase
          if (b.emote != null) {
            if (!Universe.hasUniverse(sess.user)) throw new HttpError(403, 'Emotes are a Universe perk');
            g.chat.push({ from: color, text: Universe.EMOTES[num(b.emote, 0, Universe.EMOTES.length - 1, 0)], emote: true, at: Date.now() });
            return true;
          }
          if (b.text != null) {
            if (!Universe.hasUniverse(sess.user)) throw new HttpError(403, 'Free chat is a Universe perk');
            const text = Universe.cleanChat(b.text);
            if (!text) throw new HttpError(400, 'Empty message');
            g.chat.push({ from: color, text, free: true, at: Date.now() });
            return true;
          }
          g.chat.push({ from: color, text: QUICK_CHAT[num(b.i, 0, QUICK_CHAT.length - 1, 0)], at: Date.now() });
          return true;
        }
        if (action === 'rematch') {
          if (g.status !== 'ended') throw new HttpError(400, 'Game still running');
          if (g.nextGameId) { spawned = g.nextGameId; return false; }
          g.rematch[color] = true;
          if (g.rematch.w && g.rematch.b) {
            if ((await activeGameOf(g.white.id)) || (await activeGameOf(g.black.id))) throw new HttpError(409, 'Your opponent already started another game');
            const refresh = async pl => { const u = pl.userKey ? await read('users/' + pl.userKey) : null; return Object.assign({}, pl, { rating: u ? u.ratings.online : pl.rating }); };
            g.nextGameId = randHex(6);
            g._spawn = { a: await refresh(g.black), b: await refresh(g.white) };
          }
          return true;
        }
        return false;
      });
      if (action === 'rematch' && spawned) return respond(200, { gameId: spawned });
      return respond(200, { ok: true });
    }
    if (p.startsWith('/api/conquest/')) return conquestRoute(req, url, sess, p, m, ip);
    throw new HttpError(404, 'Unknown endpoint');
  }

  // ---- World Conquest rooms: one blob per room (conquest/<CODE>), rules and bots in public/js/conquest.js
  const cqRng = () => crypto.randomInt(0, 0x7fffffff) / 0x7fffffff;
  async function conquestRoute(req, url, sess, p, m, ip) {
    const R = Conquest.Room, who = { id: sess.id, name: sess.name };
    const wrap = fn => { try { return fn(); } catch (e) { if (e.status) throw new HttpError(e.status, e.message); throw e; } };
    const mutate = async (code, fn) => {
      const key = 'conquest/' + String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      let missing = false;
      const r = await update(key, cur => {
        if (!cur || cur.status === 'closed') { missing = true; return undefined; }
        return wrap(() => fn(cur)) === false ? undefined : cur;
      });
      if (missing || !r) throw new HttpError(404, 'No such room');
      return r;
    };
    if (p === '/api/conquest/open') {
      const keys = (await store.list('conquest/')).slice(-30);
      const rooms = (await Promise.all(keys.map(read))).filter(r => r && r.status === 'waiting' && r.seats.length < r.max && Date.now() - r.at < 3600e3)
        .sort((a, b) => b.at - a.at).slice(0, 20).map(r => ({ code: r.code, host: r.seats[0].name, seats: r.seats.length, max: r.max }));
      return respond(200, { rooms });
    }
    const rm = p.match(/^\/api\/conquest\/room\/([A-Za-z0-9]{4,8})$/);
    if (rm && m === 'GET') {
      const key = 'conquest/' + rm[1].toUpperCase();
      let r = await read(key);
      if (!r || r.status === 'closed') throw new HttpError(404, 'No such room');
      if (r.status === 'playing' && r.deadline && Date.now() > r.deadline) r = await mutate(rm[1], cur => R.tick(cur, cqRng));
      return respond(200, R.view(r, who, url.searchParams.get('seq')));
    }
    if (m !== 'POST') throw new HttpError(404, 'Not found');
    const b = await body(req);
    if (p === '/api/conquest/create') {
      if (await limited(ip, 'conquest', 30)) throw new HttpError(429, 'Too many rooms, try again later');
      for (let i = 0; i < 20; i++) {
        const code = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(0, 32)]).join('');
        const r = R.create(code, who, b);
        if (await store.set('conquest/' + code, r, { onlyIfNew: true })) return respond(200, { code });
      }
      throw new HttpError(503, 'Could not create a room, please try again');
    }
    const ops = { '/api/conquest/join': r => R.join(r, who), '/api/conquest/start': r => R.start(r, who, cqRng),
      '/api/conquest/leave': r => R.leave(r, who, cqRng), '/api/conquest/act': r => R.act(r, who, b.action, cqRng) };
    if (!ops[p]) throw new HttpError(404, 'Not found');
    const r = await mutate(b.code, ops[p]);
    return respond(200, R.view(r, who));
  }

  return async function handle(req, ctx = {}) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return respond(204);
    try {
      return await route(req, url, ctx);
    } catch (e) {
      if (e instanceof HttpError) return respond(e.code, Object.assign({ error: e.message }, e.extra || {}));
      console.error(e);
      return respond(500, { error: 'Server error' });
    }
  };
}

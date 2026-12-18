/*
 * Chess World server — zero dependencies, just `node server.js`.
 *  - Serves the web app from ./public
 *  - Accounts (scrypt-hashed passwords), sessions, progress sync
 *  - Elo ratings + leaderboards
 *  - Online play: matchmaking pool, private challenge links, server-side
 *    move validation and clocks, draw offers, resign, rematch, quick chat
 *  - Real-time updates with Server-Sent Events (works behind most proxies)
 * Data is stored in DATA_DIR/db.json (default ./data).
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Chess } = require('./public/js/chess.js');
const Conquest = require('./public/js/conquest.js');
const Universe = require('./public/js/universe.js');

const PORT = +process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PUBLIC_DIR = path.join(__dirname, 'public');
const CORS_ORIGIN = process.env.CORS_ORIGIN || '';
const START_RATING = 100;

// ---------------------------------------------------------------- storage
fs.mkdirSync(DATA_DIR, { recursive: true });
const DB_FILE = path.join(DATA_DIR, 'db.json');
let db = { users: {}, sessions: {}, hosted: {}, friendCodes: {} };
try { db = Object.assign(db, JSON.parse(fs.readFileSync(DB_FILE, 'utf8'))); } catch (e) { /* fresh database */ }
let saveTimer = null;
function save(now) {
  // A pending save is kept, not pushed back: steady traffic must not stop the file from ever being written.
  if (saveTimer && !now) return;
  if (saveTimer) clearTimeout(saveTimer);
  const write = () => {
    saveTimer = null;
    const tmp = DB_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, DB_FILE);
  };
  if (now) write(); else saveTimer = setTimeout(write, 800);
}

// ---------------------------------------------------------------- helpers
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const num = (v, lo, hi, def) => (typeof v === 'number' && isFinite(v) ? clamp(Math.round(v), lo, hi) : def);
const token = () => crypto.randomBytes(24).toString('hex');

function expected(a, b) { return 1 / (1 + Math.pow(10, (b - a) / 400)); }
function kFactor(games, rating) { return games < 30 ? 40 : rating < 2000 ? 20 : 10; }
// A draw never moves anyone's rating: only wins and losses do.
function eloNext(r, opp, score, games) { return score === 0.5 ? r : Math.max(100, Math.round(r + kFactor(games, r) * (score - expected(r, opp)))); }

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
function newUser(username, password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return {
    username, key: username.toLowerCase(), salt, ratingEpoch: RATING_EPOCH,
    hash: crypto.scryptSync(password, salt, 64).toString('hex'),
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
function totalGames(g) { return g.w + g.l + g.d; }
if (Object.values(db.users).map(resetRatings).some(Boolean)) save(true);
function publicUser(u) {
  return {
    username: u.username, created: u.created, ratings: u.ratings, peaks: u.peaks, games: u.games,
    puzzlesSolved: u.puzzlesSolved, history: u.history, recent: u.recent, progress: u.progress, ratingEpoch: u.ratingEpoch,
    universe: Universe.hasUniverse(u), senpai: Universe.isSenpai(u.username), tags: Universe.tagsOf(u), membership: Universe.membership(u),
  };
}
function profileCard(u) {
  return { username: u.username, created: u.created, ratings: u.ratings, peaks: u.peaks, games: u.games, puzzlesSolved: u.puzzlesSolved, recent: (u.recent || []).slice(0, 10), tags: Universe.tagsOf(u), banned: !!u.banned };
}

// ---------------------------------------------------------------- friends
const INVITE_TTL = 600e3;
function friendCode(u) {
  if (!u.friendCode) {
    let c;
    do { c = String(crypto.randomInt(100000000, 1000000000)); } while (db.friendCodes[c]);
    u.friendCode = c; db.friendCodes[c] = u.key; save();
  }
  return u.friendCode;
}
function friendView(u) {
  const x = idents.get('u:' + u.key);
  return { username: u.username, ratings: u.ratings, online: !!(x && x.sockets.size), tags: Universe.tagsOf(u) };
}
function liveInvites(u) { return (u.invites || []).filter(i => Date.now() - i.at < INVITE_TTL && challenges.has(i.code)); }

// ---------------------------------------------------------------- sessions / identities
const guests = new Map(); // token -> {name, created}
function sessionFrom(req, url) {
  let t = '';
  const auth = req.headers.authorization || '';
  if (auth.startsWith('Bearer ')) t = auth.slice(7).trim();
  if (!t && url) t = url.searchParams.get('token') || '';
  if (!t) return null;
  const s = db.sessions[t];
  if (s && db.users[s.user]) return { token: t, user: db.users[s.user], id: 'u:' + s.user, name: db.users[s.user].username };
  const g = guests.get(t);
  if (g) return { token: t, guest: true, id: 'g:' + t, name: g.name };
  return null;
}

/** identity id -> { sockets:Set, gameId, disconnectedAt } */
const idents = new Map();
function ident(id) {
  let x = idents.get(id);
  if (!x) { x = { sockets: new Set(), gameId: null, disconnectedAt: Date.now() }; idents.set(id, x); }
  return x;
}
function send(id, type, data) {
  const x = idents.get(id);
  if (!x) return;
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of x.sockets) { try { res.write(msg); } catch (e) { /* ignore */ } }
}
function onlineCount() { let n = 0; for (const x of idents.values()) if (x.sockets.size) n++; return n; }

// ---------------------------------------------------------------- rate limiting
const hits = new Map();
function limited(req, bucket, max, windowMs) {
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  const k = bucket + ':' + ip, now = Date.now();
  let h = hits.get(k);
  if (!h || now - h.start > windowMs) { h = { start: now, n: 0 }; hits.set(k, h); }
  return ++h.n > max;
}
setInterval(() => { const now = Date.now(); for (const [k, h] of hits) if (now - h.start > 3600e3) hits.delete(k); }, 600e3).unref();

// ---------------------------------------------------------------- online games
const TIME_CONTROLS = { '1+0': [1, 0], '2+1': [2, 1], '3+0': [3, 0], '3+2': [3, 2], '5+0': [5, 0], '5+3': [5, 3], '10+0': [10, 0], '10+5': [10, 5], '15+10': [15, 10], '30+0': [30, 0] };
const QUICK_CHAT = ['Hello!', 'Good luck!', 'Have fun!', 'Nice move!', 'Oops!', 'Thanks!', 'Good game!', 'Well played!', 'Rematch?'];
const games = new Map();
let seeks = []; // {id, tc, rated, rating, name, at}
const challenges = new Map();
/** a custom starting army/position (Universe perk) or null for the standard start; throws a 403 error */
function customFen(sess, fen) {
  if (!fen || Universe.isStandard(fen)) return null;
  if (!Universe.hasUniverse(sess.user)) throw Object.assign(new Error('Custom armies are a Universe perk'), { status: 403 });
  const r = Universe.checkSetup(fen, Chess);
  if (r.error) throw Object.assign(new Error(r.error), { status: 400 });
  return Universe.isStandard(r.fen) ? null : r.fen;
}
/** asked senpai for Universe and doesn't have it yet (or is only on the free trial) */
const wantsUniverse = u => !!u.universeRequest && (!Universe.hasUniverse(u) || !!(u.universe && u.universe.trial));
function bannedMsg(u) { return 'This account has been banned' + (u.banned && u.banned.reason ? ': ' + u.banned.reason : '.'); }
/** what the admin panel shows about an account */
function adminView(u) {
  return { username: u.username, created: u.created || null, ratings: u.ratings, games: totalGames(u.games.online) + totalGames(u.games.bots), puzzles: u.puzzlesSolved || 0,
    universe: Universe.hasUniverse(u), senpai: Universe.isSenpai(u.username), banned: u.banned || null, tags: Universe.tagsOf(u), membership: Universe.membership(u) };
}
function makeChallenge(sess, b) {
  const tc = Universe.parseTc(b.tc, TIME_CONTROLS, Universe.hasUniverse(sess.user)) ? String(b.tc) : '10+0';
  let code;
  do { code = crypto.randomBytes(4).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase(); } while (code.length < 5 || challenges.has(code));
  const fen = customFen(sess, b.fen);
  challenges.set(code, { code, creator: playerInfo(sess), tc, fen, color: ['white', 'black'].includes(b.color) ? b.color : 'random', rated: !!(b.rated && sess.user) && !fen, at: Date.now() });
  return code;
}
// Player-hosted matches: the server only passes WebRTC connection details between the two browsers.
// A rated hosted game counts once BOTH players' browsers report the same game (see /api/hosted/report).
let lastHostedSweep = 0;
const HOSTED_END_REASONS = ['resignation', 'timeout', 'timeout vs insufficient material', 'agreement', 'abandoned'];
/** Checks a hosted-game report by replaying its moves. Returns {error} or {rec, fp}. */
function checkHostedReport(b) {
  if (!b || typeof b !== 'object') return { error: 'Bad report' };
  if (typeof b.id !== 'string' || !/^[a-f0-9]{12}$/.test(b.id)) return { error: 'Bad game id' };
  if (!Universe.parseTc(b.tc, TIME_CONTROLS, true)) return { error: 'Unknown time control' };
  if (!['1-0', '0-1', '1/2-1/2'].includes(b.result)) return { error: 'Bad result' };
  const uw = db.users[String(b.white || '').toLowerCase()], ub = db.users[String(b.black || '').toLowerCase()];
  if (!uw || !ub) return { error: 'Both players need Chess World accounts' };
  if (uw === ub) return { error: 'You cannot play a rated game against yourself' };
  if (!Array.isArray(b.moves) || b.moves.length < 2 || b.moves.length > 1000) return { error: 'Too few moves for a rated game' };
  if (b.fen && !Universe.isStandard(b.fen)) return { error: 'Custom-army games are casual' };
  const chess = new Chess();
  for (const u of b.moves) if (typeof u !== 'string' || u.length > 5 || !chess.move(u)) return { error: 'The game contains an illegal move' };
  const o = chess.outcome();
  const reason = String(b.reason || '');
  if (o.over) { if (o.result !== b.result || o.reason !== reason) return { error: 'The result does not match the final position' }; }
  else if (!HOSTED_END_REASONS.includes(reason)) return { error: 'The game was not finished' };
  const moves = b.moves.slice();
  const rec = { id: b.id, white: uw.key, black: ub.key, tc: b.tc, moves, result: b.result, reason };
  rec.pgn = chess.pgn({ Event: 'Chess World hosted game', Site: 'Chess World', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'), White: uw.username, Black: ub.username, Result: b.result, TimeControl: b.tc });
  return { rec, fp: JSON.stringify([rec.white, rec.black, rec.tc, moves.join(' '), rec.result, reason]) };
}
const rooms = new Map(); // code -> {code, host, tc, color, at, guest, offer, answer}
const SDP_MAX = 20000;

/** Public activity summary: who is queuing for which time control, which games are on, World Conquest tables. */
function liveStats() {
  const now = Date.now();
  const active = [...games.values()].filter(g => g.status === 'active');
  const queues = {};
  for (const tc of Object.keys(TIME_CONTROLS)) queues[tc] = { seeking: 0, playing: 0 };
  for (const sk of seeks) if (queues[sk.tc]) queues[sk.tc].seeking++;
  for (const g of active) if (queues[g.tc]) queues[g.tc].playing += 2;
  const pub = x => ({ name: x.name, rating: x.rating, guest: !!x.guest, tags: x.tags || [] });
  const live = active.sort((a, b) => ((b.white.rating || 0) + (b.black.rating || 0)) - ((a.white.rating || 0) + (a.black.rating || 0))).slice(0, 8)
    .map(g => ({ id: g.id, tc: g.tc, rated: g.rated, white: pub(g.white), black: pub(g.black), moves: g.moves.length, since: g.created }));
  const hostedRooms = [...rooms.values()].filter(r => now - r.at < 3600e3);
  const hosted = { waiting: hostedRooms.filter(r => !r.guest).length, playing: hostedRooms.filter(r => r.guest && r.answer).length };
  const cq = [...cqRooms.values()].filter(r => now - r.at < 3600e3);
  const conquest = {
    waiting: cq.filter(r => r.status === 'waiting').length,
    playing: cq.filter(r => r.status === 'playing').length,
    players: cq.filter(r => r.status === 'waiting' || r.status === 'playing').reduce((n, r) => n + r.seats.length, 0),
  };
  return { online: onlineCount(), playing: active.length * 2, players: Object.keys(db.users).length, seeking: seeks.length, queues, live, hosted, conquest, at: now };
}
function playerInfo(sess, tcKey) {
  return { id: sess.id, name: sess.name, guest: !!sess.guest, rating: sess.user ? sess.user.ratings.online : null, userKey: sess.user ? sess.user.key : null, tags: sess.user ? Universe.tagsOf(sess.user) : [] };
}

function createGame(a, b, tc, rated, colorPref, fen) {
  let white = a, black = b;
  if (colorPref === 'black' || (colorPref !== 'white' && Math.random() < 0.5)) { white = b; black = a; }
  const [mins, inc] = Universe.parseTc(tc, TIME_CONTROLS, true);
  const g = {
    id: crypto.randomBytes(6).toString('hex'),
    white, black, tc, base: mins * 60000, inc: inc * 1000,
    rated: !!(rated && white.userKey && black.userKey) && !fen, startFen: fen || null,
    chess: new Chess(fen || undefined), moves: [], clocks: { w: mins * 60000, b: mins * 60000 },
    lastMoveAt: Date.now(), created: Date.now(), status: 'active',
    result: null, reason: null, drawOffer: null, ratingChange: null, chat: [], rematch: { w: false, b: false },
  };
  games.set(g.id, g);
  ident(white.id).gameId = g.id;
  ident(black.id).gameId = g.id;
  seeks = seeks.filter(s => s.id !== white.id && s.id !== black.id);
  broadcast(g);
  return g;
}

function colorOf(g, id) { return g.white.id === id ? 'w' : g.black.id === id ? 'b' : null; }

function view(g, forId) {
  const now = Date.now();
  return {
    id: g.id, tc: g.tc, rated: g.rated, startFen: g.startFen || null,
    white: { name: g.white.name, rating: g.white.rating, guest: g.white.guest, tags: g.white.tags || [] },
    black: { name: g.black.name, rating: g.black.rating, guest: g.black.guest, tags: g.black.tags || [] },
    moves: g.moves, fen: g.chess.fen(), turn: g.chess.turnColor(),
    status: g.status, result: g.result, reason: g.reason, drawOffer: g.drawOffer,
    ratingChange: g.ratingChange, chat: g.chat.slice(-20), rematch: g.rematch,
    clocks: g.clocks, running: g.status === 'active' && g.moves.length >= 2 ? g.chess.turnColor() : null,
    elapsed: now - g.lastMoveAt, abortIn: g.status === 'active' && g.moves.length < 2 ? Math.max(0, 30000 - (now - g.lastMoveAt)) : null,
    you: forId ? colorOf(g, forId) : null, nextGameId: g.nextGameId || null,
  };
}
function broadcast(g) {
  send(g.white.id, 'game', view(g, g.white.id));
  send(g.black.id, 'game', view(g, g.black.id));
}

function recordResult(u, kind, opp, oppRating, score, newRating, g) {
  const st = u.games[kind];
  if (score === 1) st.w++; else if (score === 0) st.l++; else st.d++;
  if (newRating != null) {
    u.ratings[kind] = newRating;
    u.peaks[kind] = Math.max(u.peaks[kind] || 0, newRating);
    u.history[kind].push(newRating);
    if (u.history[kind].length > 100) u.history[kind].shift();
  }
  u.recent.unshift({ kind, opp, oppRating, result: score === 1 ? 'win' : score === 0 ? 'loss' : 'draw', reason: g.reason, tc: g.tc, rated: g.rated, rating: u.ratings[kind], moves: g.moves.length, pgn: g.pgn, at: Date.now() });
  u.recent = u.recent.slice(0, 25);
}

function endGame(g, result, reason) {
  if (g.status !== 'active') return;
  g.status = 'ended'; g.result = result; g.reason = reason; g.drawOffer = null;
  if (g.moves.length >= 2 && g.clocks) {
    // freeze clock of side to move
    const t = g.chess.turnColor();
    g.clocks[t] = Math.max(0, g.clocks[t] - (Date.now() - g.lastMoveAt));
  }
  g.lastMoveAt = Date.now();
  const aborted = reason === 'aborted';
  g.pgn = g.chess.pgn({ Event: 'Chess World online game', Site: 'Chess World', Date: new Date().toISOString().slice(0, 10).replace(/-/g, '.'), White: g.white.name, Black: g.black.name, Result: result, TimeControl: g.tc });
  const sw = result === '1-0' ? 1 : result === '0-1' ? 0 : 0.5;
  const uw = g.white.userKey && db.users[g.white.userKey];
  const ub = g.black.userKey && db.users[g.black.userKey];
  if (!aborted) {
    if (g.rated && uw && ub) {
      const rw = uw.ratings.online, rb = ub.ratings.online;
      const nw = eloNext(rw, rb, sw, totalGames(uw.games.online));
      const nb = eloNext(rb, rw, 1 - sw, totalGames(ub.games.online));
      g.ratingChange = { w: nw - rw, b: nb - rb };
      recordResult(uw, 'online', ub.username, rb, sw, nw, g);
      recordResult(ub, 'online', uw.username, rw, 1 - sw, nb, g);
    } else {
      if (uw) recordResult(uw, 'online', g.black.name, g.black.rating, sw, null, g);
      if (ub) recordResult(ub, 'online', g.white.name, g.white.rating, 1 - sw, null, g);
    }
    save();
  }
  for (const p of [g.white, g.black]) { const x = idents.get(p.id); if (x && x.gameId === g.id) x.gameId = null; }
  broadcast(g);
  setTimeout(() => games.delete(g.id), 30 * 60000).unref();
}

function applyMove(g, id, uci) {
  if (g.status !== 'active') return 'Game is over';
  const color = colorOf(g, id);
  if (!color) return 'Not your game';
  if (g.chess.turnColor() !== color) return 'Not your turn';
  const now = Date.now();
  if (g.moves.length >= 2) {
    const left = g.clocks[color] - (now - g.lastMoveAt);
    if (left <= 0) { flag(g, color); return 'Time is up'; }
    g.clocks[color] = left + g.inc;
  }
  const mv = g.chess.move(String(uci || ''));
  if (!mv) return 'Illegal move';
  g.moves.push(mv.uci);
  g.lastMoveAt = now;
  g.drawOffer = null;
  const o = g.chess.outcome();
  if (o.over) endGame(g, o.result, o.reason);
  else broadcast(g);
  return null;
}

function flag(g, color) {
  const other = color === 'w' ? 'b' : 'w';
  g.clocks[color] = 0;
  if (g.chess.hasMatingMaterial(other)) endGame(g, other === 'w' ? '1-0' : '0-1', 'timeout');
  else endGame(g, '1/2-1/2', 'timeout vs insufficient material');
}

setInterval(() => {
  const now = Date.now();
  for (const g of games.values()) {
    if (g.status !== 'active') continue;
    const turn = g.chess.turnColor();
    if (g.moves.length < 2) {
      if (now - g.lastMoveAt > 30000) endGame(g, '*', 'aborted');
      continue;
    }
    if (g.clocks[turn] - (now - g.lastMoveAt) <= 0) { flag(g, turn); continue; }
    // Abandonment: a player gone for 90 seconds loses.
    for (const c of ['w', 'b']) {
      const p = c === 'w' ? g.white : g.black;
      const x = idents.get(p.id);
      if (x && !x.sockets.size && now - x.disconnectedAt > 90000) {
        endGame(g, c === 'w' ? '0-1' : '1-0', 'abandoned');
        break;
      }
    }
  }
  // drop seeks from disconnected players, expired challenges
  seeks = seeks.filter(s => { const x = idents.get(s.id); return x && (x.sockets.size || now - x.disconnectedAt < 15000); });
  for (const [code, c] of challenges) if (now - c.at > 3600e3) challenges.delete(code);
  for (const [code, r] of rooms) if (now - r.at > 3600e3) rooms.delete(code);
  if (now - lastHostedSweep > 600e3) {
    lastHostedSweep = now;
    for (const [id, x] of Object.entries(db.hosted)) if (now - x.at > 7 * 864e5) delete db.hosted[id];
  }
}, 500).unref();

// ---------------------------------------------------------------- HTTP plumbing
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8' };

function setCors(req, res) {
  if (!CORS_ORIGIN) return;
  res.setHeader('Access-Control-Allow-Origin', CORS_ORIGIN === '*' ? '*' : CORS_ORIGIN);
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
}
function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > 256 * 1024) { reject(new Error('Body too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(new Error('Invalid JSON')); } });
    req.on('error', reject);
  });
}
function serveStatic(req, res, pathname) {
  let p = decodeURIComponent(pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end('Forbidden'); }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      if (path.extname(p)) { res.writeHead(404); return res.end('Not found'); }
      return serveStatic(req, res, '/index.html');
    }
    const ext = path.extname(file);
    const noCache = ext === '.html' || file.endsWith('sw.js') || file.endsWith('config.js');
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': noCache ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
}

// ---------------------------------------------------------------- API
const USERNAME_RE = /^[A-Za-z0-9_-]{3,20}$/;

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
    // keep online games, replace bot games with the client's list
    const online = u.recent.filter(x => x.kind === 'online');
    const bots = body.recentBots.slice(0, 25).filter(x => x && typeof x === 'object').map(x => ({
      kind: 'bots', opp: String(x.opp || '').slice(0, 40), oppRating: num(x.oppRating, 0, 4000, 0),
      result: ['win', 'loss', 'draw'].includes(x.result) ? x.result : 'draw', reason: String(x.reason || '').slice(0, 40),
      rated: !!x.rated, rating: num(x.rating, 100, 3500, null), moves: num(x.moves, 0, 1000, 0), pgn: String(x.pgn || '').slice(0, 8000), at: num(x.at, 0, 1e14, Date.now()),
    }));
    u.recent = online.concat(bots).sort((a, b) => b.at - a.at).slice(0, 25);
  }
}

async function api(req, res, url) {
  const p = url.pathname, m = req.method;
  const sess = sessionFrom(req, url);

  if (p === '/api/health') return json(res, 200, { ok: true, name: 'Chess World', version: 1 });
  // a banned account can do nothing but sign out
  if (sess && sess.user && sess.user.banned && p !== '/api/logout') return json(res, 403, { error: bannedMsg(sess.user), banned: true });
  if (p === '/api/stats') return json(res, 200, liveStats());

  if (p === '/api/register' && m === 'POST') {
    if (limited(req, 'auth', 30, 600e3)) return json(res, 429, { error: 'Too many attempts, try again later' });
    const b = await readBody(req);
    const username = String(b.username || '').trim(), password = String(b.password || '');
    if (!USERNAME_RE.test(username)) return json(res, 400, { error: 'Username must be 3-20 letters, numbers, _ or -' });
    if (password.length < 6 || password.length > 200) return json(res, 400, { error: 'Password must be at least 6 characters' });
    if (db.users[username.toLowerCase()]) return json(res, 409, { error: 'That username is taken' });
    // the site owner's name can only be registered with SENPAI_CODE, so nobody else can claim it first
    if (Universe.isSenpai(username) && !(process.env.SENPAI_CODE && b.code === process.env.SENPAI_CODE)) return json(res, 403, { error: 'That username is reserved' });
    const u = newUser(username, password);
    if (b.progress) mergeProgress(u, b.progress);
    db.users[u.key] = u;
    const t = token();
    db.sessions[t] = { user: u.key, created: Date.now() };
    save();
    return json(res, 200, { token: t, user: publicUser(u) });
  }
  if (p === '/api/login' && m === 'POST') {
    if (limited(req, 'auth', 30, 600e3)) return json(res, 429, { error: 'Too many attempts, try again later' });
    const b = await readBody(req);
    const u = db.users[String(b.username || '').trim().toLowerCase()];
    const pw = String(b.password || '');
    if (!u) return json(res, 401, { error: 'Wrong username or password' });
    const h = crypto.scryptSync(pw, u.salt, 64);
    if (!crypto.timingSafeEqual(h, Buffer.from(u.hash, 'hex'))) return json(res, 401, { error: 'Wrong username or password' });
    if (u.banned) return json(res, 403, { error: bannedMsg(u), banned: true });
    const t = token();
    db.sessions[t] = { user: u.key, created: Date.now() };
    save();
    return json(res, 200, { token: t, user: publicUser(u) });
  }
  if (p === '/api/guest' && m === 'POST') {
    if (limited(req, 'guest', 60, 600e3)) return json(res, 429, { error: 'Too many requests' });
    const t = token();
    guests.set(t, { name: 'Guest' + (1000 + Math.floor(Math.random() * 9000)), created: Date.now() });
    return json(res, 200, { token: t, guest: { name: guests.get(t).name } });
  }
  if (p === '/api/logout' && m === 'POST') {
    if (sess && db.sessions[sess.token]) { delete db.sessions[sess.token]; save(); }
    return json(res, 200, { ok: true });
  }
  if (p === '/api/leaderboard') {
    const type = ['online', 'bots', 'puzzles'].includes(url.searchParams.get('type')) ? url.searchParams.get('type') : 'online';
    const list = Object.values(db.users).filter(u => !u.banned).filter(u => type === 'puzzles' ? u.puzzlesSolved > 0 : totalGames(u.games[type]) > 0)
      .sort((a, b) => b.ratings[type] - a.ratings[type]).slice(0, 100)
      .map(u => ({ username: u.username, rating: u.ratings[type], peak: u.peaks[type], games: type === 'puzzles' ? u.puzzlesSolved : totalGames(u.games[type]), tags: Universe.tagsOf(u) }));
    return json(res, 200, { type, entries: list });
  }
  if (p.startsWith('/api/user/')) {
    const u = db.users[decodeURIComponent(p.slice(10)).toLowerCase()];
    return u ? json(res, 200, { user: profileCard(u) }) : json(res, 404, { error: 'No such player' });
  }

  // ---- everything below needs a session
  if (p === '/api/stream') {
    if (!sess) { res.writeHead(401); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write('retry: 2000\n\n');
    const x = ident(sess.id);
    x.sockets.add(res);
    send(sess.id, 'hello', { name: sess.name, guest: !!sess.guest, online: onlineCount() });
    if (x.gameId && games.has(x.gameId)) res.write(`event: game\ndata: ${JSON.stringify(view(games.get(x.gameId), sess.id))}\n\n`);
    const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (e) { /* closed */ } }, 20000);
    req.on('close', () => { clearInterval(ping); x.sockets.delete(res); if (!x.sockets.size) x.disconnectedAt = Date.now(); });
    return;
  }
  if (!sess) return json(res, 401, { error: 'Please sign in or continue as guest' });

  if (p === '/api/me') return sess.user ? json(res, 200, { user: publicUser(sess.user) }) : json(res, 200, { guest: { name: sess.name } });
  // ---- senpai's admin panel: find accounts, ban and unban them
  if (p === '/api/admin/users') {
    if (!sess || !sess.user || !Universe.isSenpai(sess.user.username)) return json(res, 403, { error: 'Only senpai can do that' });
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase().slice(0, 20);
    const all = Object.values(db.users);
    const filter = url.searchParams.get('filter');
    const hits = all.filter(u => (!q || u.key.includes(q)) && (filter !== 'banned' || u.banned) && (filter !== 'universe' || Universe.hasUniverse(u)) && (filter !== 'requests' || wantsUniverse(u)))
      .sort((a, b) => (q ? (a.key === q ? -1 : b.key === q ? 1 : 0) : 0) || (b.created || 0) - (a.created || 0)).slice(0, 50).map(adminView);
    return json(res, 200, { users: hits, totals: { players: all.length, banned: all.filter(u => u.banned).length, universe: all.filter(u => Universe.hasUniverse(u)).length, requests: all.filter(wantsUniverse).length, online: onlineCount() } });
  }
  if (p === '/api/admin/ban' && m === 'POST') {
    if (!sess || !sess.user || !Universe.isSenpai(sess.user.username)) return json(res, 403, { error: 'Only senpai can do that' });
    const b = await readBody(req);
    const u = db.users[String(b.username || '').trim().toLowerCase()];
    if (!u) return json(res, 404, { error: 'No player with that username' });
    if (Universe.isSenpai(u.username)) return json(res, 400, { error: 'Senpai cannot be banned' });
    if (b.on === false) delete u.banned;
    else {
      u.banned = { reason: String(b.reason || '').replace(/\s+/g, ' ').trim().slice(0, 200), at: Date.now() };
      seeks = seeks.filter(x => x.id !== 'u:' + u.key);
      send('u:' + u.key, 'banned', { reason: u.banned.reason });
    }
    save();
    return json(res, 200, { user: adminView(u) });
  }
  // ---- senpai (the site owner) gives and takes Universe
  if (p === '/api/universe/members') {
    if (!sess.user || !Universe.isSenpai(sess.user.username)) return json(res, 403, { error: 'Only senpai can do that' });
    const members = Object.values(db.users).filter(u => !Universe.isSenpai(u.username) && Universe.hasUniverse(u)).map(u => ({ username: u.username, since: u.universe.since, until: u.universe.until || null, trial: !!u.universe.trial }));
    return json(res, 200, { members });
  }
  if (p === '/api/universe/grant' && m === 'POST') {
    if (!sess.user || !Universe.isSenpai(sess.user.username)) return json(res, 403, { error: 'Only senpai can do that' });
    const b = await readBody(req);
    const u = db.users[String(b.username || '').trim().toLowerCase()];
    if (!u) return json(res, 404, { error: 'No player with that username' });
    if (Universe.isSenpai(u.username)) return json(res, 400, { error: 'Senpai always has Universe' });
    const days = Number(b.days) > 0 ? Math.min(3650, Math.round(Number(b.days))) : null; // a month, a year, or for good
    u.universe = b.on === false ? { on: false, since: null } : { on: true, since: Date.now(), until: days ? Date.now() + days * 864e5 : null };
    if (b.on !== false) delete u.universeRequest;
    save();
    return json(res, 200, { username: u.username, universe: Universe.hasUniverse(u) });
  }
  // ---- players: a free trial (once per account) and asking senpai for Universe
  if (p === '/api/universe/trial' && m === 'POST') {
    if (!sess || !sess.user) return json(res, 403, { error: 'Create an account to try Universe' });
    const u = sess.user;
    if (Universe.hasUniverse(u)) return json(res, 400, { error: 'You already have Universe' });
    if (u.universeTrialUsed) return json(res, 400, { error: 'You have already used your free trial' });
    u.universe = { on: true, since: Date.now(), until: Date.now() + Universe.TRIAL_DAYS * 864e5, trial: true };
    u.universeTrialUsed = true;
    save();
    return json(res, 200, { user: publicUser(u) });
  }
  if (p === '/api/universe/request' && m === 'POST') {
    if (!sess || !sess.user) return json(res, 403, { error: 'Create an account first' });
    const b = await readBody(req), u = sess.user;
    if (b.cancel) delete u.universeRequest;
    else {
      if (Universe.hasUniverse(u) && !(u.universe && u.universe.trial)) return json(res, 400, { error: 'You already have Universe' });
      u.universeRequest = { plan: b.plan === 'year' ? 'year' : 'month', at: Date.now() };
    }
    save();
    return json(res, 200, { user: publicUser(u) });
  }
  if (p === '/api/progress' && m === 'POST') {
    if (!sess.user) return json(res, 403, { error: 'Guests cannot save progress' });
    mergeProgress(sess.user, await readBody(req));
    save();
    return json(res, 200, { user: publicUser(sess.user) });
  }

  if (p === '/api/friends' || p.startsWith('/api/friends/')) {
    if (!sess.user) return json(res, 403, { error: 'Create an account to add friends' });
    const me = sess.user;
    me.friends = me.friends || [];
    if (p === '/api/friends' && m === 'GET') {
      return json(res, 200, { code: friendCode(me), friends: me.friends.map(k => db.users[k]).filter(Boolean).map(friendView), invites: liveInvites(me) });
    }
    if (m !== 'POST') return json(res, 404, { error: 'Not found' });
    const b = await readBody(req);
    if (p === '/api/friends/add') {
      const code = String(b.code || '').replace(/\D/g, '');
      if (!/^\d{9}$/.test(code)) return json(res, 400, { error: 'Friend codes are 9 digits' });
      if (limited(req, 'friend', 30, 600e3)) return json(res, 429, { error: 'Too many attempts, try again later' });
      const other = db.users[db.friendCodes[code]];
      if (!other) return json(res, 404, { error: 'No player has that friend code' });
      if (other.key === me.key) return json(res, 400, { error: 'That is your own friend code' });
      if (me.friends.includes(other.key)) return json(res, 409, { error: 'You are already friends' });
      if (me.friends.length >= 200) return json(res, 400, { error: 'Friend list is full' });
      me.friends.push(other.key);
      other.friends = other.friends || [];
      if (!other.friends.includes(me.key)) other.friends.push(me.key);
      save();
      return json(res, 200, { friend: friendView(other) });
    }
    const other = db.users[String(b.username || '').toLowerCase()];
    if (p === '/api/friends/remove') {
      if (other) other.friends = (other.friends || []).filter(k => k !== me.key);
      me.friends = me.friends.filter(k => !other || k !== other.key);
      save();
      return json(res, 200, { ok: true });
    }
    if (p === '/api/friends/invite') {
      if (!other || !me.friends.includes(other.key)) return json(res, 404, { error: 'Not on your friend list' });
      const code = makeChallenge(sess, b);
      other.invites = liveInvites(other).filter(i => i.from !== me.username).concat({ from: me.username, code, tc: challenges.get(code).tc, rated: challenges.get(code).rated, at: Date.now() }).slice(-10);
      save();
      send('u:' + other.key, 'invite', { from: me.username, code });
      return json(res, 200, { code });
    }
    if (p === '/api/friends/dismiss') {
      me.invites = liveInvites(me).filter(i => i.code !== String(b.code || ''));
      save();
      return json(res, 200, { ok: true });
    }
    return json(res, 404, { error: 'Not found' });
  }

  if (p === '/api/seek' && m === 'POST') {
    const b = await readBody(req);
    const tc = TIME_CONTROLS[b.tc] ? b.tc : '5+0';
    const x = ident(sess.id);
    if (x.gameId && games.get(x.gameId) && games.get(x.gameId).status === 'active') return json(res, 409, { error: 'You are already in a game', gameId: x.gameId });
    const rated = !!(b.rated && sess.user);
    seeks = seeks.filter(s => s.id !== sess.id);
    const me = playerInfo(sess);
    const myRating = sess.user ? sess.user.ratings.online : START_RATING;
    const now = Date.now();
    const match = seeks.find(s => s.tc === tc && s.rated === rated && s.id !== sess.id &&
      (!rated || Math.abs(s.rating - myRating) <= 300 + (now - s.at) / 100));
    if (match) {
      seeks = seeks.filter(s => s !== match);
      const g = createGame(match.player, me, tc, rated);
      return json(res, 200, { status: 'matched', game: view(g, sess.id) });
    }
    seeks.push({ id: sess.id, tc, rated, rating: myRating, at: now, player: me });
    return json(res, 200, { status: 'waiting', tc, rated });
  }
  if (p === '/api/seek/cancel' && m === 'POST') {
    seeks = seeks.filter(s => s.id !== sess.id);
    return json(res, 200, { ok: true });
  }
  if (p === '/api/challenge' && m === 'POST') return json(res, 200, { code: makeChallenge(sess, await readBody(req)) });
  const cm = /^\/api\/challenge\/([A-Za-z0-9]+)(\/(accept|cancel))?$/.exec(p);
  if (cm) {
    const c = challenges.get(cm[1].toUpperCase());
    if (!c) return json(res, 404, { error: 'This challenge has expired or was already accepted' });
    if (!cm[3]) return json(res, 200, { code: c.code, tc: c.tc, fen: c.fen || null, color: c.color, rated: c.rated, creator: c.creator.name, mine: c.creator.id === sess.id });
    if (cm[3] === 'cancel') {
      if (c.creator.id !== sess.id) return json(res, 403, { error: 'Not your challenge' });
      challenges.delete(c.code);
      return json(res, 200, { ok: true });
    }
    if (c.creator.id === sess.id) return json(res, 400, { error: 'Send this link to a friend — you cannot accept your own challenge' });
    const x = ident(sess.id);
    if (x.gameId && games.get(x.gameId) && games.get(x.gameId).status === 'active') return json(res, 409, { error: 'You are already in a game' });
    challenges.delete(c.code);
    const pref = c.color === 'random' ? 'random' : c.color;
    const g = createGame(c.creator, playerInfo(sess), c.tc, c.rated && !!sess.user, pref, c.fen);
    return json(res, 200, { game: view(g, sess.id) });
  }

  // ---- player-hosted matches (signalling only; the game runs in the host's browser)
  if (p === '/api/room' && m === 'POST') {
    if (limited(req, 'room', 60, 600e3)) return json(res, 429, { error: 'Too many requests' });
    const b = await readBody(req);
    const tc = Universe.parseTc(b.tc, TIME_CONTROLS, Universe.hasUniverse(sess.user)) ? String(b.tc) : '10+0';
    let code;
    do { code = crypto.randomBytes(4).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 6).toUpperCase(); } while (code.length < 5 || rooms.has(code) || challenges.has(code));
    const fen = customFen(sess, b.fen);
    rooms.set(code, { code, host: playerInfo(sess), tc, fen, color: ['white', 'black'].includes(b.color) ? b.color : 'random', rated: !!(b.rated && sess.user) && !fen, at: Date.now(), guest: null, offer: null, answer: null });
    return json(res, 200, { code });
  }
  const rm = /^\/api\/room\/([A-Za-z0-9]{1,12})(\/(join|answer|reset|cancel))?$/.exec(p);
  if (rm) {
    const r = rooms.get(rm[1].toUpperCase());
    if (!r || Date.now() - r.at > 3600e3) return json(res, 404, { error: 'This match has ended or the link has expired' });
    const mine = r.host.id === sess.id, action = rm[3];
    if (!action) {
      if (mine) return json(res, 200, { code: r.code, tc: r.tc, fen: r.fen || null, color: r.color, rated: r.rated, mine: true, guest: r.guest ? { name: r.guest.name, rating: r.guest.rating } : null, offer: r.offer, answer: r.answer });
      const me = r.guest && r.guest.id === sess.id;
      return json(res, 200, { code: r.code, tc: r.tc, fen: r.fen || null, color: r.color, rated: r.rated, mine: false, host: r.host.name, hostRating: r.host.rating, taken: !!r.guest && !me, answer: me ? r.answer : null });
    }
    if (m !== 'POST') return json(res, 405, { error: 'POST required' });
    const b = await readBody(req);
    if (action === 'join') {
      if (mine) return json(res, 400, { error: 'Send this link to a friend — you are the host' });
      if (r.guest && r.guest.id !== sess.id) return json(res, 409, { error: 'Someone else already joined this match' });
      if (typeof b.offer !== 'string' || !b.offer || b.offer.length > SDP_MAX) return json(res, 400, { error: 'Bad connection offer' });
      r.guest = playerInfo(sess); r.offer = b.offer; r.answer = null; r.at = Date.now();
      return json(res, 200, { ok: true });
    }
    if (!mine) return json(res, 403, { error: 'Only the host can do that' });
    if (action === 'answer') {
      if (!r.offer) return json(res, 400, { error: 'Nobody has joined yet' });
      if (typeof b.answer !== 'string' || !b.answer || b.answer.length > SDP_MAX) return json(res, 400, { error: 'Bad connection answer' });
      r.answer = b.answer; r.at = Date.now();
      return json(res, 200, { ok: true });
    }
    if (action === 'reset') { r.guest = null; r.offer = null; r.answer = null; r.at = Date.now(); return json(res, 200, { ok: true }); }
    rooms.delete(r.code);
    return json(res, 200, { ok: true });
  }

  if (p === '/api/hosted/report' && m === 'POST') {
    if (!sess.user) return json(res, 403, { error: 'Sign in to play rated games' });
    if (limited(req, 'hosted', 200, 600e3)) return json(res, 429, { error: 'Too many requests' });
    const { error, rec, fp } = checkHostedReport(await readBody(req));
    if (error) return json(res, 400, { error });
    const me = sess.user.key;
    if (me !== rec.white && me !== rec.black) return json(res, 403, { error: 'You did not play in this game' });
    const you = me === rec.white ? 'w' : 'b';
    let x = db.hosted[rec.id];
    if (!x) {
      x = db.hosted[rec.id] = { id: rec.id, fp, white: rec.white, black: rec.black, reports: [me], status: 'pending', at: Date.now() };
      save();
      return json(res, 200, { status: 'pending', you });
    }
    if (x.white !== rec.white || x.black !== rec.black) return json(res, 403, { error: 'You did not play in this game' });
    if (x.status !== 'rated' && x.fp !== fp) { x.status = 'disputed'; save(); }
    if (x.status === 'disputed') return json(res, 200, { status: 'disputed', you });
    if (x.status === 'rated') return json(res, 200, { status: 'rated', you, ratingChange: x.ratingChange, rating: sess.user.ratings.online });
    if (x.reports.includes(me)) return json(res, 200, { status: 'pending', you });
    // both players agree: rate it like a server game
    x.reports.push(me);
    const uw = db.users[rec.white], ub = db.users[rec.black];
    const sw = rec.result === '1-0' ? 1 : rec.result === '0-1' ? 0 : 0.5;
    const rw = uw.ratings.online, rb = ub.ratings.online;
    const nw = eloNext(rw, rb, sw, totalGames(uw.games.online));
    const nb = eloNext(rb, rw, 1 - sw, totalGames(ub.games.online));
    const g = { reason: rec.reason, tc: rec.tc, rated: true, moves: rec.moves, pgn: rec.pgn };
    recordResult(uw, 'online', ub.username, rb, sw, nw, g);
    recordResult(ub, 'online', uw.username, rw, 1 - sw, nb, g);
    x.status = 'rated'; x.ratingChange = { w: nw - rw, b: nb - rb };
    save();
    return json(res, 200, { status: 'rated', you, ratingChange: x.ratingChange, rating: sess.user.ratings.online });
  }

  if (p === '/api/game/current') {
    const x = ident(sess.id);
    const g = x.gameId && games.get(x.gameId);
    return json(res, 200, { game: g ? view(g, sess.id) : null });
  }
  const gm = /^\/api\/game\/([a-f0-9]+)(\/(move|resign|draw|abort|chat|rematch))?$/.exec(p);
  if (gm) {
    const g = games.get(gm[1]);
    if (!g) return json(res, 404, { error: 'Game not found' });
    const color = colorOf(g, sess.id);
    const action = gm[3];
    if (!action) return json(res, 200, { game: view(g, sess.id) });
    if (m !== 'POST') return json(res, 405, { error: 'POST required' });
    if (!color) return json(res, 403, { error: 'You are not playing in this game' });
    const b = await readBody(req);
    if (action === 'move') {
      const err = applyMove(g, sess.id, b.uci);
      return err ? json(res, 400, { error: err, game: view(g, sess.id) }) : json(res, 200, { ok: true });
    }
    if (action === 'resign') {
      if (g.status !== 'active') return json(res, 400, { error: 'Game is over' });
      if (g.moves.length < 2) endGame(g, '*', 'aborted');
      else endGame(g, color === 'w' ? '0-1' : '1-0', 'resignation');
      return json(res, 200, { ok: true });
    }
    if (action === 'abort') {
      if (g.status !== 'active' || g.moves.length >= 2) return json(res, 400, { error: 'Too late to abort' });
      endGame(g, '*', 'aborted');
      return json(res, 200, { ok: true });
    }
    if (action === 'draw') {
      if (g.status !== 'active') return json(res, 400, { error: 'Game is over' });
      const other = color === 'w' ? 'b' : 'w';
      if (b.action === 'accept' && g.drawOffer === other) endGame(g, '1/2-1/2', 'agreement');
      else if (b.action === 'decline' && g.drawOffer === other) { g.drawOffer = null; broadcast(g); }
      else if (b.action === 'offer' && !g.drawOffer && g.moves.length >= 2) { g.drawOffer = color; broadcast(g); }
      return json(res, 200, { ok: true });
    }
    if (action === 'chat') {
      // Universe members may type their own message; everyone else picks a quick-chat phrase
      let text = QUICK_CHAT[num(b.i, 0, QUICK_CHAT.length - 1, 0)], free = false;
      let emote = false;
      if (b.emote != null) {
        if (!Universe.hasUniverse(sess.user)) return json(res, 403, { error: 'Emotes are a Universe perk' });
        if (limited(req, 'chat', 40, 60e3)) return json(res, 429, { error: 'Slow down a little' });
        text = Universe.EMOTES[num(b.emote, 0, Universe.EMOTES.length - 1, 0)]; emote = true;
      } else if (b.text != null) {
        if (!Universe.hasUniverse(sess.user)) return json(res, 403, { error: 'Free chat is a Universe perk' });
        if (limited(req, 'chat', 40, 60e3)) return json(res, 429, { error: 'Slow down a little' });
        text = Universe.cleanChat(b.text); free = true;
        if (!text) return json(res, 400, { error: 'Empty message' });
      }
      if (g.chat.length < 200) g.chat.push(emote ? { from: color, text, emote: true, at: Date.now() } : { from: color, text, free, at: Date.now() });
      broadcast(g);
      return json(res, 200, { ok: true });
    }
    if (action === 'rematch') {
      if (g.status !== 'ended') return json(res, 400, { error: 'Game still running' });
      if (g.nextGameId) return json(res, 200, { gameId: g.nextGameId });
      g.rematch[color] = true;
      if (g.rematch.w && g.rematch.b) {
        const busy = [g.white, g.black].some(pl => { const x = idents.get(pl.id); return x && x.gameId && games.get(x.gameId) && games.get(x.gameId).status === 'active'; });
        if (busy) return json(res, 409, { error: 'Your opponent already started another game' });
        const refresh = pl => { const u = pl.userKey && db.users[pl.userKey]; return Object.assign({}, pl, { rating: u ? u.ratings.online : pl.rating }); };
        const ng = createGame(refresh(g.black), refresh(g.white), g.tc, g.rated, 'white', g.startFen);
        g.nextGameId = ng.id;
      }
      broadcast(g);
      return json(res, 200, { ok: true });
    }
  }
  if (p.startsWith('/api/conquest/')) return conquestApi(req, res, url, sess);
  return json(res, 404, { error: 'Unknown endpoint' });
}

// ---------------------------------------------------------------- World Conquest rooms (in memory)
const cqRooms = new Map();
const cqRng = () => crypto.randomInt(0, 0x7fffffff) / 0x7fffffff;
function cqCode() {
  for (;;) {
    const c = Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[crypto.randomInt(0, 32)]).join('');
    if (!cqRooms.has(c)) return c;
  }
}
async function conquestApi(req, res, url, sess) {
  const p = url.pathname, R = Conquest.Room, who = { id: sess.id, name: sess.name };
  const room = code => { const r = cqRooms.get(String(code || '').toUpperCase()); if (!r || r.status === 'closed') throw Object.assign(new Error('No such room'), { status: 404 }); return r; };
  try {
    if (p === '/api/conquest/open') {
      const rooms = [...cqRooms.values()].filter(r => r.status === 'waiting' && r.seats.length < r.max && Date.now() - r.at < 3600e3)
        .slice(-20).reverse().map(r => ({ code: r.code, host: r.seats[0].name, seats: r.seats.length, max: r.max }));
      return json(res, 200, { rooms });
    }
    const m = p.match(/^\/api\/conquest\/room\/([A-Za-z0-9]{4,8})$/);
    if (m && req.method === 'GET') {
      const r = room(m[1]);
      R.tick(r, cqRng);
      return json(res, 200, R.view(r, who, url.searchParams.get('seq')));
    }
    if (req.method !== 'POST') return json(res, 404, { error: 'Not found' });
    const b = await readBody(req);
    if (p === '/api/conquest/create') {
      if (limited(req, 'conquest', 30, 3600e3)) return json(res, 429, { error: 'Too many rooms, try again later' });
      const r = R.create(cqCode(), who, b);
      cqRooms.set(r.code, r);
      return json(res, 200, { code: r.code });
    }
    const r = room(b.code);
    if (p === '/api/conquest/join') R.join(r, who);
    else if (p === '/api/conquest/start') R.start(r, who, cqRng);
    else if (p === '/api/conquest/leave') R.leave(r, who, cqRng);
    else if (p === '/api/conquest/act') R.act(r, who, b.action, cqRng);
    else return json(res, 404, { error: 'Not found' });
    return json(res, 200, R.view(r, who));
  } catch (e) {
    if (e.status) return json(res, e.status, { error: e.message });
    throw e;
  }
}
setInterval(() => { for (const [c, r] of cqRooms) if (Date.now() - r.at > 2 * 3600e3 || r.status === 'closed') cqRooms.delete(c); }, 600e3).unref();

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  setCors(req, res);
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (url.pathname.startsWith('/api/')) {
    try { await api(req, res, url); }
    catch (e) { if (!res.headersSent) json(res, e.status || 400, { error: e.message || 'Bad request' }); }
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  serveStatic(req, res, url.pathname);
});

// expire old sessions (60 days)
for (const [t, s] of Object.entries(db.sessions)) if (Date.now() - s.created > 60 * 864e5) delete db.sessions[t];

server.listen(PORT, HOST, () => console.log(`♞ Chess World running on http://localhost:${PORT}  (data: ${DB_FILE})`));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { try { save(true); } catch (e) { /* ignore */ } process.exit(0); });

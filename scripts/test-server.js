// End-to-end server test: accounts, progress sync, leaderboard, matchmaking, moves, clocks, resign, Elo, challenges.
// `node scripts/test-server.js` tests server.js; add --netlify to test the Netlify Functions + Blobs backend.
const { spawn } = require('child_process');
const NETLIFY = process.argv.includes('--netlify');
const fs = require('fs'), os = require('os'), path = require('path');
const PORT = 3900 + Math.floor(Math.random() * 90);
const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'cw-test-'));
const base = `http://127.0.0.1:${PORT}`;
const srv = spawn(process.execPath, [path.join(__dirname, '..', NETLIFY ? 'scripts/netlify-local.mjs' : 'server.js')], { env: Object.assign({}, process.env, { PORT, DATA_DIR: DATA, BLOBS_DIR: DATA, HOST: '127.0.0.1', SENPAI_CODE: 'test-senpai' }), stdio: 'pipe' });
let failures = 0;
const ok = (cond, msg) => { if (cond) console.log('  ✓', msg); else { failures++; console.log('  ✗', msg); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function api(p, body, token) {
  const r = await fetch(base + p, { method: body ? 'POST' : 'GET', headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}), body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  return { status: r.status, ...j };
}
function poller(token) {
  // Netlify mode: live updates come from GET /api/poll
  const events = [], seen = {};
  let stop = false;
  (async () => {
    while (!stop) {
      const d = await api('/api/poll?beat=1', null, token).catch(() => ({}));
      for (const g of [d.game, d.current]) if (g && seen[g.id] !== g.v) { seen[g.id] = g.v; events.push({ type: 'game', data: g }); }
      await sleep(150);
    }
  })();
  return { events, close: () => { stop = true; }, last: type => events.filter(e => e.type === type).slice(-1)[0] };
}
function stream(token) {
  if (NETLIFY) return poller(token);
  const events = [];
  const ctrl = new AbortController();
  fetch(base + '/api/stream?token=' + token, { signal: ctrl.signal }).then(async r => {
    const dec = new TextDecoder(); let buf = '';
    for await (const chunk of r.body) {
      buf += dec.decode(chunk, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i + 2);
        const ev = /event: (\w+)/.exec(block), data = /data: (.*)/.exec(block);
        if (ev && data) events.push({ type: ev[1], data: JSON.parse(data[1]) });
      }
    }
  }).catch(() => {});
  return { events, close: () => ctrl.abort(), last: type => events.filter(e => e.type === type).slice(-1)[0] };
}
(async () => {
  for (let i = 0; i < 50; i++) { try { await fetch(base + '/api/health'); break; } catch (e) { await sleep(100); } }
  console.log(NETLIFY ? 'Netlify backend test on' : 'Server test on', base);
  const h = await api('/api/health'); ok(h.name === 'Chess World', 'health');
  const page = await fetch(base + '/'); ok(page.status === 200 && (await page.text()).includes('Chess World'), 'serves index.html');
  const trav = await fetch(base + '/../server.js'); ok(trav.status !== 200 || !(await trav.text()).includes('createServer'), 'no path traversal');

  const a = await api('/api/register', { username: 'Alice', password: 'secret1', progress: { ratingEpoch: 2, ratings: { bots: 950, puzzles: 1000 }, peaks: { bots: 1010 }, games: { bots: { w: 3, l: 1, d: 0 } } } });
  ok(a.token && a.user.ratings.bots === 950 && a.user.peaks.bots === 1010, 'register with guest progress');
  const dup = await api('/api/register', { username: 'alice', password: 'secret1' }); ok(dup.status === 409, 'duplicate username rejected');
  const bad = await api('/api/login', { username: 'Alice', password: 'nope' }); ok(bad.status === 401, 'wrong password rejected');
  const a2 = await api('/api/login', { username: 'ALICE', password: 'secret1' }); ok(!!a2.token, 'login case-insensitive');
  const b = await api('/api/register', { username: 'Bob', password: 'secret2' }); ok(!!b.token, 'register Bob');
  ok(b.user.ratings.online === 100 && b.user.ratings.puzzles === 100, 'new players start at 100');
  const stale = await api('/api/progress', { ratings: { puzzles: 2222 }, history: { puzzles: [2222] } }, a.token);
  ok(stale.user.ratings.puzzles === 1000 && stale.user.ratingEpoch === 2, 'progress from a client before the reset is ignored');
  const prog = await api('/api/progress', { ratingEpoch: 2, ratings: { puzzles: 1234 }, puzzlesSolved: 7, progress: { lessons: { 'basics/rook': 1 } } }, a.token);
  ok(prog.user.ratings.puzzles === 1234 && prog.user.progress.lessons['basics/rook'], 'progress sync');
  const lbp = await api('/api/leaderboard?type=puzzles'); ok(lbp.entries[0].username === 'Alice', 'puzzle leaderboard');

  // matchmaking (rated)
  const sa = stream(a.token), sb = stream(b.token);
  await sleep(300);
  const s1 = await api('/api/seek', { tc: '3+2', rated: true }, a.token); ok(s1.status === 'waiting', 'seek waiting');
  const s2 = await api('/api/seek', { tc: '3+2', rated: true }, b.token); ok(s2.status === 'matched', 'seek matched');
  const g = s2.game; ok(g.rated && g.tc === '3+2', 'rated 3+2 game created');
  await sleep(NETLIFY ? 800 : 200);
  ok(sa.last('game') && sa.last('game').data.id === g.id, NETLIFY ? 'opponent notified by polling' : 'opponent notified over SSE');
  const tokens = { w: g.white.name === 'Alice' ? a.token : b.token, b: g.white.name === 'Alice' ? b.token : a.token };
  // Scholar's mate: white wins
  const seq = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'];
  for (let i = 0; i < seq.length; i++) { const r = await api(`/api/game/${g.id}/move`, { uci: seq[i] }, tokens[i % 2 ? 'b' : 'w']); if (r.status !== 200) ok(false, 'move ' + seq[i] + ' ' + r.error); }
  const wrongTurn = await api(`/api/game/${g.id}/move`, { uci: 'a7a6' }, tokens.b); ok(wrongTurn.status === 400, 'out-of-turn move rejected');
  const illegal = await api(`/api/game/${g.id}/move`, { uci: 'h5h8' }, tokens.w); ok(illegal.status === 400, 'illegal move rejected');
  await api(`/api/game/${g.id}/move`, { uci: 'h5f7' }, tokens.w);
  await sleep(200);
  const fin = (await api('/api/game/' + g.id, null, a.token)).game;
  ok(fin.status === 'ended' && fin.result === '1-0' && fin.reason === 'checkmate', 'checkmate detected server-side');
  ok(fin.ratingChange && fin.ratingChange.w > 0 && fin.ratingChange.b === 0, `Elo updated (${fin.ratingChange.w}/${fin.ratingChange.b})`);
  const lbo = await api('/api/leaderboard?type=online'); ok(lbo.entries.length === 2 && lbo.entries[0].username === g.white.name, 'online leaderboard ordered');
  // rematch
  await api(`/api/game/${g.id}/rematch`, {}, a.token);
  await api(`/api/game/${g.id}/rematch`, {}, b.token);
  await sleep(200);
  const after = (await api('/api/game/' + g.id, null, a.token)).game;
  ok(!!after.nextGameId, 'rematch created');
  const rg = (await api('/api/game/' + after.nextGameId, null, a.token)).game;
  ok(rg.white.name === g.black.name, 'rematch swaps colors');
  // draw offer + accept in rematch
  const rt = { w: rg.white.name === 'Alice' ? a.token : b.token, b: rg.white.name === 'Alice' ? b.token : a.token };
  await api(`/api/game/${rg.id}/move`, { uci: 'd2d4' }, rt.w); await api(`/api/game/${rg.id}/move`, { uci: 'd7d5' }, rt.b);
  await api(`/api/game/${rg.id}/draw`, { action: 'offer' }, rt.w);
  await api(`/api/game/${rg.id}/draw`, { action: 'accept' }, rt.b);
  const dr = (await api('/api/game/' + rg.id, null, a.token)).game; ok(dr.result === '1/2-1/2' && dr.reason === 'agreement', 'draw by agreement');

  // friends via 9-digit code
  const fa = await api('/api/friends', null, a.token), fb = await api('/api/friends', null, b.token);
  ok(/^\d{9}$/.test(fa.code) && /^\d{9}$/.test(fb.code) && fa.code !== fb.code, 'unique 9-digit friend codes');
  ok((await api('/api/friends', null, a.token)).code === fa.code, 'friend code is stable');
  ok((await api('/api/friends/add', { code: '12345' }, a.token)).status === 400, 'short friend code rejected');
  ok((await api('/api/friends/add', { code: fa.code }, a.token)).status === 400, 'own friend code rejected');
  const add = await api('/api/friends/add', { code: fb.code.replace(/(\d{3})/g, '$1 ') }, a.token); ok(add.friend && add.friend.username === 'Bob', 'add friend by code (spaces ok)');
  ok((await api('/api/friends/add', { code: fb.code }, a.token)).status === 409, 'duplicate friend rejected');
  ok((await api('/api/friends', null, b.token)).friends.some(f => f.username === 'Alice'), 'friendship is mutual');
  const inv = await api('/api/friends/invite', { username: 'Bob', tc: '5+0' }, a.token); ok(!!inv.code, 'challenge a friend');
  const bInv = (await api('/api/friends', null, b.token)).invites; ok(bInv.length === 1 && bInv[0].from === 'Alice' && bInv[0].code === inv.code, 'friend sees the challenge');
  await api('/api/friends/dismiss', { code: inv.code }, b.token); ok(!(await api('/api/friends', null, b.token)).invites.length, 'challenge dismissed');
  await api('/api/challenge/' + inv.code + '/cancel', {}, a.token);
  const gf = await api('/api/guest', {}); ok((await api('/api/friends', null, gf.token)).status === 403, 'guests cannot use friends');
  await api('/api/friends/remove', { username: 'Bob' }, a.token); ok(!(await api('/api/friends', null, b.token)).friends.length, 'remove friend (both sides)');

  // guests + challenge link
  const ga = await api('/api/guest', {}), gb = await api('/api/guest', {});
  ok(ga.token && gb.token, 'guest sessions');
  const ch = await api('/api/challenge', { tc: '1+0', color: 'white', rated: true }, ga.token); ok(!!ch.code, 'challenge created');
  const info = await api('/api/challenge/' + ch.code, null, gb.token); ok(info.tc === '1+0' && !info.rated, 'guest challenge is unrated');
  const acc = await api(`/api/challenge/${ch.code}/accept`, {}, gb.token); ok(acc.game && acc.game.white.name === ga.guest.name, 'challenge accepted, creator plays white');
  // timeout: 1+0 game, play two moves then let white's clock run? Too slow — test resign instead
  await api(`/api/game/${acc.game.id}/move`, { uci: 'e2e4' }, ga.token); await api(`/api/game/${acc.game.id}/move`, { uci: 'e7e5' }, gb.token);
  await api(`/api/game/${acc.game.id}/resign`, {}, ga.token);
  const rs = (await api('/api/game/' + acc.game.id, null, ga.token)).game; ok(rs.result === '0-1' && rs.reason === 'resignation', 'resignation');

  // Universe: senpai (mouseno0o) gives it out; it unlocks free chat and custom clocks
  {
    ok((await api('/api/register', { username: 'mouseno0o', password: 'secret9' })).status === 403, 'senpai name is reserved');
    const sp = await api('/api/register', { username: 'mouseno0o', password: 'secret9', code: 'test-senpai' });
    ok(sp.user && sp.user.senpai && sp.user.universe && sp.user.tags.includes('senpai'), 'senpai registers with the setup code and has Universe');
    ok((await api('/api/universe/grant', { username: 'Bob' }, a.token)).status === 403, 'only senpai can give Universe');
    const plain = await api('/api/challenge', { tc: '7+4' }, a.token);
    ok((await api('/api/challenge/' + plain.code, null, b.token)).tc === '10+0', 'custom clock needs Universe');
    await api('/api/challenge/' + plain.code + '/cancel', {}, a.token);
    const gr = await api('/api/universe/grant', { username: 'alice' }, sp.token);
    ok(gr.universe === true && gr.username === 'Alice', 'senpai gives Alice Universe');
    const me = (await api('/api/me', null, a.token)).user;
    ok(me.universe && me.tags.includes('universe') && !me.tags.includes('senpai'), 'Alice has the Universe tag');
    ok((await api('/api/universe/members', null, sp.token)).members.some(x => x.username === 'Alice'), 'senpai sees the member list');
    const cu = await api('/api/challenge', { tc: '7+4' }, a.token);
    ok((await api('/api/challenge/' + cu.code, null, b.token)).tc === '7+4', 'Universe custom clock');
    const ug = await api(`/api/challenge/${cu.code}/accept`, {}, b.token);
    ok(ug.game && ug.game.tc === '7+4' && ug.game.clocks.w === 7 * 60000, 'custom-clock game starts');
    const gid = ug.game.id;
    ok((await api(`/api/game/${gid}/chat`, { text: 'hi' }, b.token)).status === 403, 'free chat needs Universe');
    await api(`/api/game/${gid}/chat`, { text: '  gl\u0007 hf <b>!</b>  ' }, a.token);
    const gv = (await api('/api/game/' + gid, null, a.token)).game;
    const last = gv.chat[gv.chat.length - 1];
    ok(last && last.free && last.text === 'gl hf <b>!</b>', 'Universe free chat (cleaned, shown as text)');
    ok([gv.white, gv.black].some(p => p.tags && p.tags.includes('universe')), 'game shows the Universe tag');
    await api(`/api/game/${gid}/resign`, {}, a.token);
    // custom armies: all queens vs a classic army, always casual; rematches keep the army
    const U = require('../public/js/universe.js');
    const qfen = U.armyFen('queens', 'classic');
    const plainArmy = await api('/api/challenge', { tc: '5+0', fen: qfen }, b.token);
    ok(plainArmy.status === 403, 'custom armies need Universe');
    const bad = await api('/api/challenge', { tc: '5+0', fen: '4k3/8/8/8/8/8/8/4K2K w - - 0 1' }, a.token);
    ok(bad.status === 400, 'a broken army is refused');
    const ar = await api('/api/challenge', { tc: '5+0', fen: qfen, rated: true }, a.token);
    const arv = await api('/api/challenge/' + ar.code, null, b.token);
    ok(arv.fen === qfen && arv.rated === false, 'army challenge shows its position and is casual');
    const ag = await api(`/api/challenge/${ar.code}/accept`, {}, b.token);
    ok(ag.game && ag.game.startFen === qfen && ag.game.fen === qfen && !ag.game.rated, 'army game starts from the custom position');
    const wTok = ag.game.you === 'w' ? b.token : a.token;
    await api(`/api/game/${ag.game.id}/move`, { uci: 'a2a5' }, wTok);
    const mvg = (await api('/api/game/' + ag.game.id, null, wTok)).game;
    ok(mvg && mvg.moves.length === 1 && mvg.startFen === qfen, 'a queen moves like a queen from the custom start');
    await api(`/api/game/${ag.game.id}/resign`, {}, wTok);
    // Universe skins are shown to others (tag skin:<id>)
    await api('/api/progress', { ratingEpoch: 2, progress: { settings: { skin: 'nebula' } } }, a.token);
    ok((await api('/api/user/alice')).user.tags.includes('skin:nebula'), 'a Universe member\'s animated skin is public');
    const rv = await api('/api/universe/grant', { username: 'alice', on: false }, sp.token);
    ok(rv.universe === false, 'senpai can take Universe back');
    ok(!(await api('/api/user/alice')).user.tags.includes('skin:nebula'), 'without Universe the skin is private again');
    // free trial, plan requests and timed grants
    const tr = await api('/api/universe/trial', {}, b.token);
    ok(tr.user && tr.user.universe && tr.user.membership.trial && tr.user.membership.until > Date.now() + 6 * 864e5, 'Bob starts a 7-day free trial');
    ok((await api('/api/universe/trial', {}, b.token)).status === 400, 'the trial is once per account');
    const rq = await api('/api/universe/request', { plan: 'year' }, b.token);
    ok(rq.user && rq.user.membership.request && rq.user.membership.request.plan === 'year', 'Bob asks for the yearly plan');
    const reqs = await api('/api/admin/users?filter=requests', null, sp.token);
    ok(reqs.users && reqs.users.some(x => x.username === 'Bob' && x.membership.request.plan === 'year') && reqs.totals.requests >= 1, 'senpai sees the request in the admin panel');
    const tg = await api('/api/universe/grant', { username: 'bob', days: 30 }, sp.token);
    ok(tg.universe === true, 'senpai gives Bob a month');
    const bm = (await api('/api/me', null, b.token)).user.membership;
    ok(bm.on && !bm.trial && !bm.request && bm.until > Date.now() + 29 * 864e5 && bm.until < Date.now() + 31 * 864e5, 'a month of Universe, the request cleared');
    ok((await api('/api/universe/request', { plan: 'month' }, b.token)).status === 400, 'members cannot ask again');
    ok((await api('/api/universe/members', null, sp.token)).members.some(x => x.username === 'Bob' && x.until), 'the member list shows when it ends');
    await api('/api/universe/grant', { username: 'bob', on: false }, sp.token);
    // admin panel: senpai bans and unbans accounts
    const vic = await api('/api/register', { username: 'Troll', password: 'secret7' });
    ok((await api('/api/admin/users', null, a.token)).status === 403, 'only senpai sees the admin panel');
    const found = await api('/api/admin/users?q=trol', null, sp.token);
    ok(found.users && found.users[0].username === 'Troll' && found.totals.players >= 4, 'admin search finds accounts');
    ok((await api('/api/admin/ban', { username: 'troll' }, a.token)).status === 403, 'only senpai can ban');
    ok((await api('/api/admin/ban', { username: 'mouseno0o' }, sp.token)).status === 400, 'senpai cannot be banned');
    const bn = await api('/api/admin/ban', { username: 'troll', reason: 'Spam' }, sp.token);
    ok(bn.user && bn.user.banned && bn.user.banned.reason === 'Spam', 'senpai bans an account');
    const after = await api('/api/me', null, vic.token);
    ok(after.status === 403 && after.banned && /Spam/.test(after.error), 'a banned account is locked out');
    ok((await api('/api/login', { username: 'Troll', password: 'secret7' })).status === 403, 'a banned account cannot sign in');
    ok((await api('/api/admin/users?filter=banned', null, sp.token)).users.some(u => u.username === 'Troll'), 'banned filter lists them');
    await api('/api/admin/ban', { username: 'troll', on: false }, sp.token);
    ok(!!(await api('/api/login', { username: 'Troll', password: 'secret7' })).token, 'unbanned accounts can sign in again');
  }

  // World Conquest rooms
  {
    const C = require('../public/js/conquest.js');
    const qa = await api('/api/guest', {}), qb = await api('/api/guest', {});
    const classic = await api('/api/conquest/create', { max: 2, bots: 'easy' }, qa.token);
    const cst = await api('/api/conquest/start', { code: classic.code }, qa.token);
    ok(cst.state && cst.state.owner.every(o => o >= 0) && cst.room.deal === 'random', 'rooms deal territories out at random');
    await api('/api/conquest/leave', { code: classic.code }, qa.token);
    const made = await api('/api/conquest/create', { max: 3, bots: 'easy', deal: 'random' }, qa.token);
    ok(/^[A-Z0-9]{5}$/.test(made.code || ''), 'conquest room created');
    const open = await api('/api/conquest/open', null, qb.token);
    ok(open.rooms && open.rooms.some(r => r.code === made.code), 'room is listed as open');
    const live = await api('/api/stats');
    ok(live.queues && live.queues['5+0'] && Array.isArray(live.live) && live.conquest && live.conquest.waiting >= 1 && live.hosted, `live stats list queues, games and conquest tables (${live.conquest && live.conquest.waiting} waiting)`);
    const j = await api('/api/conquest/join', { code: made.code }, qb.token);
    ok(j.room && j.room.me === 1 && j.room.seats.length === 2, 'second player joins');
    ok((await api('/api/conquest/start', { code: made.code }, qb.token)).status === 403, 'only the host can start');
    const st = await api('/api/conquest/start', { code: made.code }, qa.token);
    ok(st.room.status === 'playing' && st.state.players.length === 3 && st.state.players[2].bot === 'easy', 'game starts with a bot in the empty seat');
    ok(st.state.players[1].cards.every(c => c === null), 'other hands are hidden');
    const tok = [qa.token, qb.token];
    let state = st.state, acts = 0, bad = null;
    for (let i = 0; i < 300 && acts < 80 && state.phase !== 'over'; i++) {
      const me = state.turn;
      if (me > 1) { state = (await api(`/api/conquest/room/${made.code}`, null, qa.token)).state || state; continue; }
      if (bad == null) bad = await api('/api/conquest/act', { code: made.code, action: { type: 'place', t: state.owner.findIndex(o => o !== me), n: 1 } }, tok[me]);
      const r = await api('/api/conquest/act', { code: made.code, action: C.botAction(state) }, tok[me]);
      if (r.status !== 200) { ok(false, 'legal action accepted: ' + r.error); break; }
      state = r.state; acts++;
    }
    ok(bad && bad.status === 400, 'illegal action refused');
    ok(acts >= 20 && state.armies.every((x, t) => x >= 1 || (state.occupy && state.occupy.to === t)), `players take turns online (${acts} actions, round ${state.round})`);
    const left = await api('/api/conquest/leave', { code: made.code }, qb.token);
    ok(left.state === null || left.room.status !== 'waiting', 'leaving a running game works');
    const after = await api(`/api/conquest/room/${made.code}`, null, qa.token);
    ok(after.state && after.state.players[1].left, 'a bot takes over for a player who left');
  }

  // player-hosted match: the server only relays the connection offer and answer
  const room = await api('/api/room', { tc: '5+0', color: 'black' }, ga.token); ok(!!room.code, 'hosted match room created');
  const rv = await api('/api/room/' + room.code, null, gb.token); ok(rv.host === ga.guest.name && rv.tc === '5+0' && !rv.mine && !rv.taken, 'guest sees hosted match');
  ok((await api(`/api/room/${room.code}/join`, { offer: 'v=0 offer' }, ga.token)).status === 400, 'host cannot join own match');
  ok((await api(`/api/room/${room.code}/join`, { offer: 'v=0 offer' }, gb.token)).ok, 'guest joins with an offer');
  const gc = await api('/api/guest', {});
  ok((await api(`/api/room/${room.code}/join`, { offer: 'x' }, gc.token)).status === 409, 'second guest refused');
  ok((await api(`/api/room/${room.code}/answer`, { answer: 'y' }, gb.token)).status === 403, 'only host may answer');
  const hv = await api('/api/room/' + room.code, null, ga.token); ok(hv.mine && hv.offer === 'v=0 offer' && hv.guest.name === gb.guest.name, 'host receives the offer');
  await api(`/api/room/${room.code}/answer`, { answer: 'v=0 answer' }, ga.token);
  ok((await api('/api/room/' + room.code, null, gb.token)).answer === 'v=0 answer', 'guest receives the answer');
  ok((await api('/api/room/' + room.code, null, gc.token)).answer == null, 'answer hidden from others');
  await api(`/api/room/${room.code}/cancel`, {}, ga.token);
  ok((await api('/api/room/' + room.code, null, gb.token)).status === 404, 'room closed after cancel');
  const me = await api('/api/me', null, a.token); ok(me.user.games.online.w + me.user.games.online.l + me.user.games.online.d === 2, 'stats recorded on account');

  // rated player-hosted game: counts only once both players report the same game
  const before = { a: (await api('/api/me', null, a.token)).user.ratings.online, b: (await api('/api/me', null, b.token)).user.ratings.online };
  const fools = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
  const rep = (over) => Object.assign({ id: 'abcdef012345', white: 'Bob', black: 'alice', tc: '5+0', moves: fools, result: '0-1', reason: 'checkmate' }, over || {});
  ok((await api('/api/hosted/report', rep(), ga.token)).status === 403, 'hosted report needs an account');
  ok((await api('/api/hosted/report', rep({ moves: ['f2f3', 'e7e5', 'g2g5'] }), a.token)).status === 400, 'hosted report with an illegal move refused');
  ok((await api('/api/hosted/report', rep({ result: '1-0' }), a.token)).status === 400, 'hosted report must match a finished position');
  const cr = await api('/api/register', { username: 'Carol', password: 'secret3' });
  ok((await api('/api/hosted/report', rep(), cr.token)).status === 403, 'outsider cannot report a hosted game');
  const r1 = await api('/api/hosted/report', rep(), a.token); ok(r1.status === 'pending' && r1.you === 'b', 'first hosted report waits for the opponent');
  ok((await api('/api/hosted/report', rep(), a.token)).status === 'pending', 'repeat report still pending');
  ok((await api('/api/me', null, a.token)).user.ratings.online === before.a, 'no rating change from one report');
  const r2 = await api('/api/hosted/report', rep(), b.token);
  ok(r2.status === 'rated' && r2.ratingChange.b > 0 && r2.ratingChange.w <= 0, `both reports agree: rated (${r2.ratingChange && r2.ratingChange.w}/${r2.ratingChange && r2.ratingChange.b})`);
  const aft = { a: (await api('/api/me', null, a.token)).user, b: (await api('/api/me', null, b.token)).user };
  ok(aft.a.ratings.online === before.a + r2.ratingChange.b && aft.b.ratings.online === before.b + r2.ratingChange.w, 'ratings saved on both accounts');
  ok(aft.a.recent[0].opp === 'Bob' && aft.a.recent[0].rated, 'hosted game in recent games');
  const r3 = await api('/api/hosted/report', rep(), a.token); ok(r3.status === 'rated' && r3.ratingChange.b === r2.ratingChange.b, 'first reporter learns the rating change');
  ok((await api('/api/hosted/report', rep(), b.token)).status === 'rated' && (await api('/api/me', null, b.token)).user.ratings.online === aft.b.ratings.online, 'a game is only rated once');
  // disagreement: never rated
  const res2 = { id: '0123456789ab', white: 'alice', black: 'Bob', tc: '5+0', moves: ['e2e4', 'e7e5'], reason: 'resignation' };
  await api('/api/hosted/report', Object.assign({ result: '1-0' }, res2), a.token);
  const d2 = await api('/api/hosted/report', Object.assign({ result: '0-1' }, res2), b.token);
  ok(d2.status === 'disputed' && (await api('/api/me', null, a.token)).user.ratings.online === aft.a.ratings.online, 'conflicting reports are not rated');
  const rr = await api('/api/room', { tc: '3+0', rated: true }, a.token);
  ok((await api('/api/room/' + rr.code, null, b.token)).rated === true, 'rated hosted match visible to guest');
  sa.close(); sb.close();
  srv.kill('SIGTERM');
  await sleep(300);
  if (NETLIFY) {
    const files = []; const walk = d => { for (const f of fs.readdirSync(d)) { const q = path.join(d, f); if (fs.statSync(q).isDirectory()) walk(q); else files.push(q); } };
    walk(DATA);
    const all = files.map(f => fs.readFileSync(f, 'utf8')).join('\n');
    ok(files.some(f => /users[\\/]alice$/.test(f)) && !all.includes('secret1'), 'blobs persisted, passwords hashed');
    const st = await (async () => { const s2 = spawn(process.execPath, [path.join(__dirname, 'netlify-local.mjs')], { env: Object.assign({}, process.env, { PORT: PORT + 1, BLOBS_DIR: DATA, HOST: '127.0.0.1' }), stdio: 'pipe' });
      for (let i = 0; i < 50; i++) { try { const r = await fetch(`http://127.0.0.1:${PORT + 1}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: 'alice', password: 'secret1' }) }); s2.kill(); return r.status; } catch (e) { await sleep(100); } } s2.kill(); return 0; })();
    ok(st === 200, 'data survives a restart');
  } else {
    const saved = JSON.parse(fs.readFileSync(path.join(DATA, 'db.json'), 'utf8'));
    ok(saved.users.alice && !JSON.stringify(saved).includes('secret1'), 'database persisted, passwords hashed');
  }
  console.log(failures ? `${failures} FAILED` : 'All server tests passed ✓');
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); srv.kill(); process.exit(1); });

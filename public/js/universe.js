/* Chess World — Universe membership rules, shared by the browser, server.js and the Netlify backend.
 *
 * Universe is the premium membership. The site owner ("senpai") gives it to players from the
 * Universe page; senpai always has every Universe perk. What it unlocks:
 *   - animated piece skins and Universe board themes
 *   - page backgrounds
 *   - kill animations (the capturing piece attacks the captured one)
 *   - free-text chat in online games (everyone else has the quick-chat phrases)
 *   - custom rounds: any clock (minutes + increment) and any starting army or position
 *     (all queens, all bishops, a lone king...) for friend challenges, hosted matches, bots and
 *     pass & play. Custom-position games are always casual.
 *   - a "Universe" name tag
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Universe = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SENPAI = 'mouseno0o'; // the site owner's username (case-insensitive)

  const isSenpai = name => typeof name === 'string' && name.toLowerCase() === SENPAI;
  /** does this stored user record have Universe? (a grant or trial can have an end date: until) */
  const hasUniverse = u => !!u && (isSenpai(u.username) || !!(u.universe && u.universe.on && (!u.universe.until || u.universe.until > Date.now())));
  /** the price shown on the Universe page (senpai switches Universe on when a player has paid) */
  const PRICE = { month: '$2.99', year: '$24', yearSaves: '33%' };
  const TRIAL_DAYS = 7;
  /** what a player's own profile says about their membership */
  function membership(u) {
    const x = (u && u.universe) || {};
    return { on: hasUniverse(u), until: hasUniverse(u) && !isSenpai(u.username) ? x.until || null : null, trial: !!(x.trial && hasUniverse(u)),
      trialUsed: !!(u && u.universeTrialUsed), request: (u && u.universeRequest) || null };
  }
  /** the name tags shown next to a player's name */
  /** the animated (Universe) piece skins; a member's equipped one is shown to everyone */
  const UNIVERSE_SKINS = ['nebula', 'plasma', 'molten', 'hologram', 'diamond', 'spectrum', 'borealis', 'glacier', 'reactor', 'eclipse', 'starlight', 'synthwave'];
  function tagsOf(u) {
    if (!u) return [];
    const t = [];
    if (isSenpai(u.username)) t.push('senpai');
    if (hasUniverse(u)) {
      t.push('universe');
      const skin = u.progress && u.progress.settings && u.progress.settings.skin;
      if (UNIVERSE_SKINS.includes(skin)) t.push('skin:' + skin); // others see your animated pieces and icon
    }
    return t;
  }
  /** the Universe skin in a list of tags, or null */
  const skinOfTags = tags => { const t = (tags || []).find(x => typeof x === 'string' && x.startsWith('skin:')); const id = t && t.slice(5); return UNIVERSE_SKINS.includes(id) ? id : null; };

  /** Clock "M+I": a standard one from `standard`, or (custom) 1-180 minutes with a 0-60 s increment.
   * Returns [minutes, increment] or null. */
  function parseTc(tc, standard, custom) {
    if (standard && standard[tc]) return standard[tc];
    if (!custom) return null;
    const m = /^(\d{1,3})\+(\d{1,2})$/.exec(String(tc || ''));
    if (!m) return null;
    const mins = +m[1], inc = +m[2];
    if (mins < 1 || mins > 180 || inc > 60) return null;
    return [mins, inc];
  }

  /** Free chat text: one line, no control characters, at most 140 characters. */
  function cleanChat(text) {
    const t = String(text == null ? '' : text).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim();
    return t.slice(0, 140);
  }

  // ---------------------------------------------------------------- custom armies
  /** what fills each side's back rank (rank 1 for white) and front rank (rank 2) */
  const BACK = {
    classic: { name: 'Classic', row: 'rnbqkbnr' },
    q: { name: 'Queens', row: 'qqqqkqqq' }, r: { name: 'Rooks', row: 'rrrrkrrr' },
    b: { name: 'Bishops', row: 'bbbbkbbb' }, n: { name: 'Knights', row: 'nnnnknnn' },
    empty: { name: 'Empty', row: '....k...' },
  };
  const FRONT = {
    p: { name: 'Pawns', row: 'pppppppp' }, q: { name: 'Queens', row: 'qqqqqqqq' }, r: { name: 'Rooks', row: 'rrrrrrrr' },
    b: { name: 'Bishops', row: 'bbbbbbbb' }, n: { name: 'Knights', row: 'nnnnnnnn' }, empty: { name: 'Empty', row: '........' },
  };
  /** ready-made armies: [back rank, front rank] */
  const ARMIES = [
    { id: 'classic', name: 'Classic', icon: '♟', back: 'classic', front: 'p' },
    { id: 'queens', name: 'All queens', icon: '♛', back: 'q', front: 'q' },
    { id: 'bishops', name: 'All bishops', icon: '♝', back: 'b', front: 'b' },
    { id: 'knights', name: 'All knights', icon: '♞', back: 'n', front: 'n' },
    { id: 'rooks', name: 'All rooks', icon: '♜', back: 'r', front: 'r' },
    { id: 'pawns', name: 'Pawns only', icon: '♙', back: 'empty', front: 'p' },
    { id: 'court', name: 'Royal court', icon: '👑', back: 'q', front: 'p' },
    { id: 'cavalry', name: 'Cavalry charge', icon: '🐎', back: 'classic', front: 'n' },
    { id: 'lone', name: 'Lone king', icon: '♚', back: 'empty', front: 'empty' },
  ];
  const armyById = id => ARMIES.find(a => a.id === id) || ARMIES[0];
  /** the 8 ranks (top = rank 8) of a position where white plays army `w` and black plays army `b`.
   * An army is an ARMIES id or {back, front}. */
  function armyFen(w, b, turn) {
    const spec = a => typeof a === 'string' ? armyById(a) : { back: BACK[a && a.back] ? a.back : 'classic', front: FRONT[a && a.front] ? a.front : 'p' };
    const W = spec(w), B = spec(b);
    const pack = row => row.replace(/\.+/g, m => String(m.length));
    const rows = [pack(BACK[B.back].row), pack(FRONT[B.front].row), '8', '8', '8', '8',
      pack(FRONT[W.front].row.toUpperCase()), pack(BACK[W.back].row.toUpperCase())];
    const castle = (W.back === 'classic' ? 'KQ' : '') + (B.back === 'classic' ? 'kq' : '');
    return rows.join('/') + ' ' + (turn === 'b' ? 'b' : 'w') + ' ' + (castle || '-') + ' - 0 1';
  }
  const STANDARD_BOARD = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR';
  const isStandard = fen => !fen || String(fen).split(' ')[0] === STANDARD_BOARD && String(fen).split(' ')[1] !== 'b';
  /** Checks a custom starting position with the chess engine class `Chess`.
   * Returns { fen } (normalised) or { error }. */
  function checkSetup(fen, Chess) {
    fen = String(fen || '').trim().replace(/\s+/g, ' ');
    if (!fen || fen.length > 100) return { error: 'Not a valid position' };
    const parts = fen.split(' ');
    if (parts.length === 1) fen += ' w - - 0 1';
    else if (parts.length < 4) fen = parts.slice(0, 2).concat(['-', '-']).join(' ');
    const board = fen.split(' ')[0];
    const count = ch => board.split(ch).length - 1;
    if (count('K') !== 1 || count('k') !== 1) return { error: 'Each side needs exactly one king' };
    const rows = board.split('/');
    if (rows.length === 8 && /[pP]/.test(rows[0] + rows[7])) return { error: 'Pawns cannot stand on the first or last rank' };
    let c;
    try { c = new Chess(fen); } catch (e) { return { error: e.message || 'Not a valid position' }; }
    // the side that just "moved" must not be left in check
    const other = c.fen().split(' '); other[1] = other[1] === 'w' ? 'b' : 'w'; other[3] = '-';
    try { if (new Chess(other.join(' ')).inCheck()) return { error: 'The side not to move is in check' }; } catch (e) { return { error: 'Not a valid position' }; }
    if (c.isGameOver()) return { error: 'That position is already over' };
    return { fen: c.fen() };
  }

  /** animated emote reactions Universe members can send in online games (both players see them) */
  const EMOTES = ['🔥', '😂', '😱', '👑', '💀', '🎉', '😎', '🤯', '🫡', '🐐'];

  const PERKS = [
    { icon: '✨', name: 'Animated skins everyone sees', demo: 'skin', desc: 'Piece sets that shimmer, pulse, twinkle and shift colour. Your opponents see them on your pieces, and your animated king icon shows next to your name.' },
    { icon: '💥', name: 'Kill animations', demo: 'kills', desc: 'Pawns shoot, knights leap and stomp, bishops slice pieces in half, rooks smash them to rubble, queens burn them to ash, kings punch them off the board. With sound.' },
    { icon: '🎆', name: 'Victory finisher', demo: 'finisher', desc: 'Checkmate topples the enemy king with a CHECKMATE stamp, and every win ends in fireworks. Your opponent sees it too.' },
    { icon: '🌠', name: 'Move trails', demo: 'trails', desc: 'Your moves leave a glowing streak of sparks across the board.' },
    { icon: '🔥', name: 'Emote reactions', desc: 'Send animated emotes that burst over the board in online games.' },
    { icon: '💬', name: 'Free chat', desc: 'Type your own messages in online games instead of only quick phrases.' },
    { icon: '♛', name: 'Custom rounds', desc: 'Any clock and any army: all queens, all bishops, a lone king against a full army, or build a position square by square. Against bots, friends, hosted matches and pass & play.' },
    { icon: '🌌', name: 'Backgrounds & boards', desc: 'Animated page backgrounds and exclusive Universe board themes.' },
    { icon: '🏷', name: 'Universe name tag', desc: 'A Universe tag next to your name on the board, leaderboard and profile.' },
  ];


  return { SENPAI, PRICE, TRIAL_DAYS, membership, UNIVERSE_SKINS, EMOTES, skinOfTags, isSenpai, hasUniverse, tagsOf, parseTc, cleanChat, PERKS, BACK, FRONT, ARMIES, armyFen, isStandard, checkSetup, STANDARD_BOARD };
});

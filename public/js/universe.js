/* Chess World — Universe membership rules, shared by the browser, server.js and the Netlify backend.
 *
 * Universe is the premium membership. The site owner ("senpai") gives it to players from the
 * Universe page; senpai always has every Universe perk. What it unlocks:
 *   - animated piece skins and Universe board themes
 *   - page backgrounds
 *   - kill animations (the capturing piece attacks the captured one)
 *   - free-text chat in online games (everyone else has the quick-chat phrases)
 *   - custom rounds: any clock (minutes + increment) for friend challenges, hosted matches,
 *     bots and pass & play, and a custom starting position offline
 *   - a "Universe" name tag
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Universe = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const SENPAI = 'mouseno0o'; // the site owner's username (case-insensitive)

  const isSenpai = name => typeof name === 'string' && name.toLowerCase() === SENPAI;
  /** does this stored user record have Universe? */
  const hasUniverse = u => !!u && (isSenpai(u.username) || !!(u.universe && u.universe.on));
  /** the name tags shown next to a player's name */
  function tagsOf(u) {
    if (!u) return [];
    const t = [];
    if (isSenpai(u.username)) t.push('senpai');
    if (hasUniverse(u)) t.push('universe');
    return t;
  }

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

  const PERKS = [
    { icon: '✨', name: 'Animated skins', desc: 'Piece sets that shimmer, pulse, twinkle and shift colour.' },
    { icon: '💥', name: 'Kill animations', desc: 'Captures come alive: pawns shoot, knights stomp, bishops slash, rooks smash, queens strike with lightning.' },
    { icon: '🌌', name: 'Backgrounds', desc: 'Animated page backgrounds: nebula, aurora, ocean, sunset and more.' },
    { icon: '💬', name: 'Free chat', desc: 'Type your own messages in online games instead of only quick phrases.' },
    { icon: '⏱', name: 'Custom rounds', desc: 'Any clock you like for friend challenges, hosted matches, bots and pass & play, plus custom starting positions offline.' },
    { icon: '🏷', name: 'Universe name tag', desc: 'A Universe tag next to your name on the board, leaderboard and profile.' },
    { icon: '🎨', name: 'Universe boards', desc: 'Exclusive board themes.' },
  ];

  return { SENPAI, isSenpai, hasUniverse, tagsOf, parseTc, cleanChat, PERKS };
});

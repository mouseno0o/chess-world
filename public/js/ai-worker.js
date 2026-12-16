/* Chess World — runs the bot engine off the main thread. */
importScripts('chess.js', 'ai.js');
const engine = new self.ChessAI.Engine();
self.onmessage = function (e) {
  const { id, startFen, moves, opts } = e.data;
  try {
    const s = self.ChessAI.setup(startFen, moves);
    const o = Object.assign({}, opts, { gameHashes: s.hashes });
    if (opts && opts.analysis) o.onInfo = info => self.postMessage({ id, info });
    const result = engine.search(s.pos, o);
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: String(err && err.message || err) });
  }
};

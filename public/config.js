/*
 * Chess World client configuration.
 * apiBase: where the Chess World server lives. Leave '' when server.js serves
 * this folder (the normal setup). If you host these files on a static host
 * (GitHub Pages, Netlify…) and run the server elsewhere, put its URL here,
 * e.g. 'https://chess-world-api.example.com', and start the server with
 * CORS_ORIGIN set to your static site's origin.
 * With no server at all, the app runs in offline mode: bots, pass & play,
 * puzzles, classes and skins all work; progress is saved on the device.
 *
 * iceServers (optional): used by player-hosted matches to find a direct route
 * between the two players' browsers. By default Chess World uses free public
 * STUN servers from Google and Cloudflare. Players on strict networks may need
 * a TURN relay; add yours here, for example:
 *   iceServers: [{ urls: 'stun:stun.l.google.com:19302' },
 *                { urls: 'turn:turn.example.com:3478', username: 'user', credential: 'pass' }]
 */
window.CW_CONFIG = { apiBase: '' };

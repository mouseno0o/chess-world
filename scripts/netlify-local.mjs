/*
 * Run the Netlify version of Chess World on your own computer, without the Netlify CLI:
 *   npm install && npm run start:netlify-local
 * It serves ./public and sends /api/* to the same code the Netlify Function runs,
 * with a local stand-in for Netlify Blobs (data in .netlify-local/ by default).
 * Env: PORT (default 8888), HOST, BLOBS_DIR.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getStore } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';
import { createApi, blobsAdapter } from '../netlify/lib/api.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const PORT = +process.env.PORT || 8888;
const HOST = process.env.HOST || '127.0.0.1';
const BLOBS_DIR = process.env.BLOBS_DIR || path.join(ROOT, '.netlify-local');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml', '.png': 'image/png' };

const TOKEN = 'local-dev-token';
const blobs = new BlobsServer({ directory: BLOBS_DIR, token: TOKEN });
const { port: blobsPort } = await blobs.start();
const blobsURL = `http://127.0.0.1:${blobsPort}`;
const raw = blobsAdapter(getStore({ name: 'chess-world', siteID: 'local-site', token: TOKEN, edgeURL: blobsURL, uncachedEdgeURL: blobsURL, consistency: 'strong' }));
// The local Blobs stand-in checks ETags and writes in separate steps, so two writes can race.
// Real Netlify Blobs does conditional writes atomically; here we queue writes to get the same behaviour.
let queue = Promise.resolve();
const serial = fn => (...args) => { const run = queue.then(() => fn(...args)); queue = run.catch(() => {}); return run; };
const store = Object.assign({}, raw, { set: serial(raw.set), del: serial(raw.del) });
const handle = createApi(store, { corsOrigin: process.env.CORS_ORIGIN || '', feedbackUrl: process.env.FEEDBACK_WEBHOOK_URL || '' });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (url.pathname.startsWith('/api/')) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(url, { method: req.method, headers: req.headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    const response = await handle(request, { ip: req.socket.remoteAddress });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    return res.end(Buffer.from(await response.arrayBuffer()));
  }
  let p = decodeURIComponent(url.pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, p));
  if (!file.startsWith(PUBLIC_DIR) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); return res.end('Not found'); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
});
server.listen(PORT, HOST, () => console.log(`♞ Chess World (Netlify mode) on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}  (blobs: ${BLOBS_DIR})`));
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, async () => { server.close(); await blobs.stop().catch(() => {}); process.exit(0); });

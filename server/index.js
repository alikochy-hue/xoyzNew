import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { Lobby } from './rooms.js';
import { connectDb } from './db.js';
import { attach, supabaseFrom, publicConfig } from './conn.js';

const ROOT = fileURLToPath(new URL('../public', import.meta.url));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};
const headersFor = (config) => ({
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ws: wss:${config ? ' ' + new URL(config.url).origin : ''}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'`,
});

const serveWith = (config, HEADERS) => async (req, res) => {
  const end = (code, body = '', head = {}) => { res.writeHead(code, { ...HEADERS, ...head }); res.end(req.method === 'HEAD' ? undefined : body); };
  if (req.method !== 'GET' && req.method !== 'HEAD') return end(405);
  let path;
  try { path = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { return end(400); }
  if (path === '/health') return end(200, 'ok', { 'Content-Type': 'text/plain' });
  // المفتاح العام فقط. المفتاح السري لا يغادر الخادم.
  if (path === '/api/config') return end(200, JSON.stringify({ auth: config }), { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' });
  if (path === '/play') return end(301, '', { Location: '/play/' });
  if (path.endsWith('/')) path += 'index.html';
  const file = normalize(join(ROOT, path));
  if (!file.startsWith(ROOT + sep) || path.includes('\0')) return end(404);
  try {
    const info = await stat(file);
    if (!info.isFile()) return end(404);
    const etag = `"${info.size.toString(36)}-${Math.floor(info.mtimeMs).toString(36)}"`;
    const head = { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: etag };
    if (req.headers['if-none-match'] === etag) return end(304, '', head);
    end(200, await readFile(file), head);
  } catch { end(404, 'غير موجود', { 'Content-Type': 'text/plain; charset=utf-8' }); }
};

// supabase: { url, publicKey, secret } أو null، وعندها تعمل الغرف بلا حسابات.
export function createServer({ supabase = null, ...options } = {}) {
  const config = publicConfig(supabase);
  const lobby = new Lobby({ ...options, db: supabase && connectDb(supabase) });
  const server = http.createServer(serveWith(config, headersFor(config)));
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 10_000 });

  wss.on('connection', (ws, req) => {
    ws.alive = true;
    const conn = attach(lobby, {
      ip: req.socket.remoteAddress,
      send: (text) => { if (ws.readyState === ws.OPEN) ws.send(text); },
      close: (code, why) => ws.close(code, why),
    });
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (raw) => conn.message(raw));
    ws.on('close', () => conn.closed());
  });

  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false; ws.ping();
    }
  }, 25_000);
  server.on('close', () => clearInterval(beat));
  return { server, lobby, wss };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT) || 3000;
  const supabase = supabaseFrom(process.env);
  const { server, wss } = createServer({ supabase });
  console.log(supabase ? 'الحسابات والتصنيف العالمي: مفعّلة' : 'الحسابات والتصنيف العالمي: غير مفعّلة');
  server.listen(port, () => console.log(`X·O·Y·Z يعمل على http://localhost:${port}`));
  process.on('SIGTERM', () => { wss.clients.forEach((c) => c.close(1012)); server.close(() => process.exit(0)); });
}

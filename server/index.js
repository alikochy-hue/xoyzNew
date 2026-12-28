import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { WebSocketServer } from 'ws';
import { Lobby } from './rooms.js';
import { connectDb } from './db.js';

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
  const config = supabase && { url: supabase.url.replace(/\/+$/, ''), key: supabase.publicKey };
  const lobby = new Lobby({ ...options, db: supabase && connectDb(supabase) });
  const server = http.createServer(serveWith(config, headersFor(config)));
  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 10_000 });

  wss.on('connection', (ws) => {
    let player = null, count = 0, windowAt = Date.now(), misses = [];
    ws.alive = true;
    const send = (m) => {
      if (m === null) return ws.close(4001, 'replaced');
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(m));
    };
    const hello = setTimeout(() => { if (!player) ws.close(4000); }, 10_000);
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', (raw) => {
      const now = Date.now();
      if (now - windowAt > 10_000) { windowAt = now; count = 0; }
      if (++count > 60) return ws.close(4008, 'rate');
      let m;
      try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'ping') return send({ t: 'pong' });
      if (!player) { if (m.t === 'hello') player = lobby.connect(m.token, m.name, send); return; }
      if (player.send !== send) return;
      if (m.t === 'join') { // يصعّب تخمين رموز الغرف
        misses = misses.filter((t) => now - t < 60_000);
        if (misses.length >= 8) return send({ t: 'error', code: 'slow' });
      }
      try { if (lobby.handle(player, m) === 'miss') misses.push(now); }
      catch (err) { console.error('message failed', err); }
    });
    ws.on('close', () => { clearTimeout(hello); if (player) lobby.disconnect(player, send); });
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

const isSecret = (key) => {
  if (key.startsWith('sb_secret_')) return true;
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'service_role'; } catch { return false; }
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const port = Number(process.env.PORT) || 3000;
  const env = { url: process.env.SUPABASE_URL, publicKey: process.env.SUPABASE_PUBLISHABLE_KEY, secret: process.env.SUPABASE_SECRET_KEY };
  const set = Object.values(env).filter(Boolean).length;
  if (set && set < 3) console.warn('إعداد Supabase ناقص: يلزم SUPABASE_URL وSUPABASE_PUBLISHABLE_KEY وSUPABASE_SECRET_KEY معاً. تعمل اللعبة الآن بلا حسابات.');
  // خطأ شائع وخطير: وضع المفتاح السري مكان العام، فيصل إلى كل متصفح.
  const leaked = set === 3 && (isSecret(env.publicKey) || env.publicKey === env.secret);
  if (leaked) console.error('SUPABASE_PUBLISHABLE_KEY يحتوي المفتاح السري! أوقفت الحسابات حتى تصححه.');
  const supabase = set === 3 && !leaked ? env : null;
  const { server, wss } = createServer({ supabase });
  console.log(supabase ? 'الحسابات والتصنيف العالمي: مفعّلة' : 'الحسابات والتصنيف العالمي: غير مفعّلة');
  server.listen(port, () => console.log(`X·O·Y·Z يعمل على http://localhost:${port}`));
  process.on('SIGTERM', () => { wss.clients.forEach((c) => c.close(1012)); server.close(() => process.exit(0)); });
}

// تشغيل اللعبة على Cloudflare: ملفات الموقع ثابتة، وكل الغرف في كائن واحد (Durable Object) في الذاكرة.
import { DurableObject } from 'cloudflare:workers';
import { Lobby } from './rooms.js';
import { connectDb } from './db.js';
import { attach, supabaseFrom, publicConfig } from './conn.js';

const ALG = { name: 'ECDSA', namedCurve: 'P-256' };
const SILENT = 50_000; // المتصفح يرسل ping كل 15 ثانية، فالصمت أطول من هذا اتصال ميت

export class GameServer extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const supabase = supabaseFrom(env, { signed: true });
    const store = { put: (code, data) => ctx.storage.put('room:' + code, data), delete: (code) => ctx.storage.delete('room:' + code) };
    this.lobby = new Lobby({ store, db: supabase && connectDb({ ...supabase, fetch: (...a) => fetch(...a), sign: (text) => this.sign(text) }) });
    // مفتاح التوقيع يُولَّد هنا مرة واحدة ولا يغادر هذا الكائن. نصفه العام وحده يُنشر في /api/key.
    ctx.blockConcurrencyWhile(async () => {
      let jwk = await ctx.storage.get('key');
      if (!jwk) {
        jwk = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey(ALG, true, ['sign', 'verify'])).privateKey);
        await ctx.storage.put('key', jwk);
      }
      this.key = await crypto.subtle.importKey('jwk', jwk, ALG, false, ['sign']);
      this.lobby.restore([...(await ctx.storage.list({ prefix: 'room:' })).values()]); // غرف كانت مفتوحة قبل تحديث الخادم أو توقفه
      this.publicKey = { kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y };
    });
    this.live = new Map(); // ws -> { conn, seen }
  }
  async sign(text) {
    return Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, this.key, new TextEncoder().encode(text))).toString('base64url');
  }
  fetch(req) {
    if (new URL(req.url).pathname === '/api/key') return Response.json(this.publicKey, { headers: { 'Cache-Control': 'no-store' } });
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const drop = () => { const c = this.live.get(ws); if (c) { this.live.delete(ws); c.conn.closed(); } this.sweep(); };
    const close = (code, why) => { try { ws.close(code, why); } catch { /* مغلق أصلاً */ } drop(); };
    const conn = attach(this.lobby, { close, ip: req.headers.get('CF-Connecting-IP') ?? '', send: (text) => { try { ws.send(text); } catch { /* أُغلق للتو */ } } });
    const state = { conn, seen: Date.now(), close };
    this.live.set(ws, state);
    ws.addEventListener('message', (e) => {
      state.seen = Date.now();
      if (typeof e.data !== 'string' || e.data.length > 10_000) return close(1009, 'big');
      if (this.live.has(ws)) conn.message(e.data);
    });
    ws.addEventListener('close', () => close(1000, ''));
    ws.addEventListener('error', drop);
    this.sweep();
    return new Response(null, { status: 101, webSocket: client });
  }
  sweep() {
    if (!this.live.size) { clearInterval(this.beat); this.beat = null; return; }
    this.beat ??= setInterval(() => {
      for (const c of [...this.live.values()]) if (Date.now() - c.seen > SILENT) c.close(4002, 'silent');
    }, 15_000);
  }
}

const game = (env) => env.GAME.get(env.GAME.idFromName('main'), { locationHint: 'eeur' });

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname === '/health') return new Response('ok');
    if (pathname === '/api/config') {
      return Response.json({ auth: publicConfig(supabaseFrom(env, { signed: true })) }, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
    }
    if (pathname === '/api/key') return game(env).fetch(req);
    if (pathname === '/ws') {
      if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket فقط', { status: 426 });
      return game(env).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};

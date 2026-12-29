// تشغيل اللعبة على Cloudflare: ملفات الموقع ثابتة، وكل الغرف في كائن واحد (Durable Object) في الذاكرة.
import { DurableObject } from 'cloudflare:workers';
import { Lobby } from './rooms.js';
import { connectDb } from './db.js';
import { attach, supabaseFrom, publicConfig } from './conn.js';

const SILENT = 50_000; // المتصفح يرسل ping كل 15 ثانية، فالصمت أطول من هذا اتصال ميت

export class GameServer extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const supabase = supabaseFrom(env);
    this.lobby = new Lobby({ db: supabase && connectDb({ ...supabase, fetch: (...a) => fetch(...a) }) });
    this.live = new Map(); // ws -> { conn, seen }
  }
  fetch() {
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    const drop = () => { const c = this.live.get(ws); if (c) { this.live.delete(ws); c.conn.closed(); } this.sweep(); };
    const close = (code, why) => { try { ws.close(code, why); } catch { /* مغلق أصلاً */ } drop(); };
    const conn = attach(this.lobby, { close, send: (text) => { try { ws.send(text); } catch { /* أُغلق للتو */ } } });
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

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (pathname === '/health') return new Response('ok');
    if (pathname === '/api/config') {
      return Response.json({ auth: publicConfig(supabaseFrom(env)) }, { headers: { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' } });
    }
    if (pathname === '/ws') {
      if (req.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return new Response('WebSocket فقط', { status: 426 });
      return env.GAME.get(env.GAME.idFromName('main'), { locationHint: 'eeur' }).fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};

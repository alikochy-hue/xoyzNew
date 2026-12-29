// بديل محلي لـ Supabase: نفس مسارات HTTP، وقاعدة Postgres حقيقية تشغّل supabase/schema.sql كما هو.
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { makeHandler } from '../supabase/functions/xoyz/handler.js';

export const SECRET = 'sb_secret_test', PUBLIC = 'sb_publishable_test';
export async function fakeSupabase() {
  const pg = new PGlite();
  await pg.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema auth; create table auth.users (id uuid primary key, email text unique);');
  const sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  await pg.exec(sql); await pg.exec(sql); // التشغيل مرتين يجب أن يكون آمناً
  const sessions = new Map(), codes = new Map(), passwords = new Map(), emails = new Map();
  const userFor = async (email) => {
    const r = await pg.query('select id from auth.users where email = $1', [email]);
    if (r.rows[0]) return r.rows[0].id;
    const id = randomUUID(); await pg.query('insert into auth.users values ($1, $2)', [id, email]); return id;
  };
  let edge = null; // دالة Supabase الحقيقية، موصولة بهذا البديل
  const issue = async (email) => { const t = 'jwt-' + randomUUID(); sessions.set(t, await userFor(email)); emails.set(t, email); return { access_token: t, refresh_token: 'r:' + email, expires_in: 3600, token_type: 'bearer', user: { email } }; };
  let nextGoogle = 'google@test';
  const server = http.createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'), cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*' };
    const end = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', ...cors }); res.end(body === undefined ? '' : JSON.stringify(body)); };
    if (req.method === 'OPTIONS') return end(204);
    let raw = ''; for await (const c of req) raw += c;
    const body = raw ? JSON.parse(raw) : {}, key = req.headers.apikey, jwt = (req.headers.authorization ?? '').replace('Bearer ', '');
    try {
      if (u.pathname === '/auth/v1/authorize') {
        const code = randomUUID(); codes.set(code, { email: nextGoogle, challenge: u.searchParams.get('code_challenge') });
        const to = new URL(u.searchParams.get('redirect_to')); to.searchParams.set('code', code);
        res.writeHead(302, { Location: to.href }); return res.end();
      }
      if (u.pathname === '/functions/v1/xoyz' && edge) {
        const r = await edge(new Request(u, { method: 'POST', body: raw, headers: { 'x-xoyz-time': req.headers['x-xoyz-time'] ?? '', 'x-xoyz-sig': req.headers['x-xoyz-sig'] ?? '' } }));
        const text = await r.text(); return end(r.status, text ? JSON.parse(text) : undefined);
      }
      if (![SECRET, PUBLIC].includes(key)) return end(401, { message: 'no key' });
      if (u.pathname === '/auth/v1/user' && req.method === 'PUT') { if (!sessions.has(jwt)) return end(403, {}); if (passwords.get(emails.get(jwt)) === body.password) return end(422, { error_code: 'same_password' }); passwords.set(emails.get(jwt), body.password); return end(200, {}); }
      if (u.pathname === '/auth/v1/user') return sessions.has(jwt) ? end(200, { id: sessions.get(jwt) }) : end(403, {});
      if (u.pathname === '/auth/v1/settings') return end(200, { external: { google: true } });
      if (u.pathname === '/auth/v1/logout') { sessions.delete(jwt); return end(204); }
      if (u.pathname === '/auth/v1/token') {
        if (u.searchParams.get('grant_type') === 'password') return passwords.has(body.email) && passwords.get(body.email) === body.password ? end(200, await issue(body.email)) : end(400, { error_code: 'invalid_credentials' });
        if (u.searchParams.get('grant_type') === 'refresh_token') return end(200, await issue(body.refresh_token.slice(2)));
        const c = codes.get(body.auth_code); codes.delete(body.auth_code);
        const hash = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.code_verifier))).toString('base64url');
        return c && hash === c.challenge ? end(200, await issue(c.email)) : end(400, {});
      }
      if (key !== SECRET) return end(401, { message: 'secret only' });
      if (u.pathname === '/auth/v1/admin/users' && req.method === 'POST') {
        if (passwords.has(body.email)) return end(422, { error_code: 'email_exists' });
        passwords.set(body.email, body.password); return end(200, { id: await userFor(body.email) });
      }
      if (u.pathname.startsWith('/auth/v1/admin/users/') && req.method === 'PUT') { const r = await pg.query('select email from auth.users where id = $1', [u.pathname.split('/').pop()]); passwords.set(r.rows[0].email, body.password); return end(200, {}); }
      if (u.pathname.startsWith('/auth/v1/admin/users/')) { await pg.query('delete from auth.users where id = $1', [u.pathname.split('/').pop()]); return end(200, {}); }
      const fn = u.pathname.match(/^\/rest\/v1\/rpc\/(xoyz_[a-z_]+)$/)?.[1];
      if (fn) {
        const ks = Object.keys(body);
        const r = await pg.transaction(async (tx) => { // نفس الدور الذي يستعمله PostgREST مع المفتاح السري
          await tx.query('set local role service_role');
          return tx.query(`select public.${fn}(${ks.map((k, i) => `${k} => $${i + 1}`).join(', ')}) as v`, Object.values(body));
        });
        return end(200, r.rows[0].v ?? null);
      }
      end(404, {});
    } catch (e) { end(400, { message: e.message }); }
  });
  await new Promise((r) => server.listen(0, r));
  const url = `http://localhost:${server.address().port}`;
  return { url, pg, issue, passwords, useEdge: (keyUrl) => { edge = makeHandler({ url, secret: SECRET, keyUrl }); }, google: (e) => { nextGoogle = e; }, close: async () => { server.closeAllConnections(); server.close(); await pg.close(); } };
}

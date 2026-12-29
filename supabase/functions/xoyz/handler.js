// تقبل الطلبات الموقّعة من خادم اللعبة وحده. الخادم يولّد مفتاحه بنفسه وينشر نصفه العام في /api/key،
// فلا يوجد سر مشترك يُنسخ أو يُكتب في مكان ما.
import { ops } from './ops.js';

const ALG = { name: 'ECDSA', namedCurve: 'P-256' }, FRESH = 120_000, REFETCH = 10_000;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function makeHandler({ url, secret, keyUrl, fetch = globalThis.fetch }) {
  const run = ops({ url, secret, fetch });
  let key = null, at = 0;
  const load = async () => {
    at = Date.now();
    const res = await fetch(keyUrl, { signal: AbortSignal.timeout(5000), redirect: 'error' });
    if (!res.ok) throw new Error('key ' + res.status);
    const { kty, crv, x, y } = await res.json();
    key = await crypto.subtle.importKey('jwk', { kty, crv, x, y }, ALG, false, ['verify']);
  };
  const valid = async (sig, text) => !!key && crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, bytes(sig), new TextEncoder().encode(text));

  return async (req) => {
    const time = req.headers.get('x-xoyz-time') ?? '', sig = req.headers.get('x-xoyz-sig') ?? '';
    if (req.method !== 'POST' || !/^\d{13}$/.test(time) || Math.abs(Date.now() - time) > FRESH || !/^[\w-]{86}$/.test(sig)) return new Response(null, { status: 401 });
    const body = await req.text();
    if (body.length > 10_000) return new Response(null, { status: 413 });
    try {
      let ok = await valid(sig, `${time}.${body}`);
      if (!ok && (!key || Date.now() - at > REFETCH)) { await load(); ok = await valid(sig, `${time}.${body}`); } // تغيّر مفتاح الخادم
      if (!ok) return new Response(null, { status: 401 });
      const { op, args } = JSON.parse(body);
      return Response.json({ data: (await run(op, args)) ?? null });
    } catch (e) {
      console.error(e.message);
      return new Response(null, { status: 502 });
    }
  };
}

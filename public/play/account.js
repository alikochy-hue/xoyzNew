// الدخول عبر Supabase Auth مباشرة: Google أو رابط يصل بالبريد. بلا مكتبات.
import { auth as saved } from './store.js';
import { base, available } from './net.js';

let conf = null;
export const enabled = () => !!conf;
export const signedIn = () => !!saved.load();

const api = async (path, { body, jwt, method = 'POST' } = {}) => {
  const res = await fetch(`${conf.url}/auth/v1/${path}`, {
    method, body: body && JSON.stringify(body),
    headers: { apikey: conf.key, 'Content-Type': 'application/json', ...(jwt && { Authorization: `Bearer ${jwt}` }) },
  });
  if (!res.ok) throw Object.assign(new Error('auth ' + res.status), { status: res.status });
  return res.status === 204 ? null : res.json().catch(() => null);
};
const keep = (s) => saved.save({ access: s.access_token, refresh: s.refresh_token, until: Date.now() + (Number(s.expires_in) || 3600) * 1000 });
const here = () => location.origin + location.pathname;

// يقرأ الإعداد من الخادم، ويلتقط العودة من Google أو من رابط البريد.
export async function init() {
  if (!available) return { ok: false };
  try { conf = (await (await fetch(base() + '/api/config')).json()).auth; } catch { return { ok: false }; }
  if (!conf) return { ok: false };
  const q = new URLSearchParams(location.search), h = new URLSearchParams(location.hash.slice(1));
  const failed = q.get('error') || h.get('error');
  try {
    if (q.get('code')) {
      const verifier = localStorage.getItem('xoyz_pkce');
      history.replaceState(null, '', here());
      localStorage.removeItem('xoyz_pkce');
      keep(await api('token?grant_type=pkce', { body: { auth_code: q.get('code'), code_verifier: verifier } }));
      return { ok: true, fresh: true };
    }
    if (h.get('access_token')) {
      keep(Object.fromEntries(h)); history.replaceState(null, '', here());
      return { ok: true, fresh: true };
    }
  } catch { return { ok: true, failed: true }; }
  if (failed) { history.replaceState(null, '', here()); return { ok: true, failed: true }; }
  return { ok: true };
}

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export async function google() {
  const verifier = b64(crypto.getRandomValues(new Uint8Array(48)));
  localStorage.setItem('xoyz_pkce', verifier);
  const challenge = b64(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  location.href = `${conf.url}/auth/v1/authorize?provider=google&redirect_to=${encodeURIComponent(here())}&code_challenge=${challenge}&code_challenge_method=s256`;
}
export const email = (address) => api('otp?redirect_to=' + encodeURIComponent(here()), { body: { email: address, create_user: true } });

// رمز صالح للخادم، يُجدَّد عند اقتراب انتهائه. الانقطاع المؤقت لا يُخرج اللاعب من حسابه.
export async function token() {
  const s = saved.load();
  if (!conf || !s) return null;
  if (s.until - Date.now() > 60_000) return s.access;
  try { keep(await api('token?grant_type=refresh_token', { body: { refresh_token: s.refresh } })); }
  catch (e) { if (e.status >= 400 && e.status < 500 && e.status !== 429) saved.clear(); return null; }
  return saved.load()?.access ?? null;
}
export function signOut() {
  const s = saved.load();
  saved.clear();
  if (s && conf) api('logout?scope=local', { jwt: s.access }).catch(() => {});
}

// ما يشترك فيه خادم Node وخادم Cloudflare: معالجة اتصال لاعب واحد، وقراءة إعداد Supabase.
export function attach(lobby, { send: raw, close, ip = '' }) {
  let player = null, count = 0, windowAt = Date.now(), misses = [];
  const send = (m) => (m === null ? close(4001, 'replaced') : raw(JSON.stringify(m)));
  const hello = setTimeout(() => { if (!player) close(4000, 'hello'); }, 10_000);
  return {
    message(text) {
      const now = Date.now();
      if (now - windowAt > 10_000) { windowAt = now; count = 0; }
      if (++count > 60) return close(4008, 'rate');
      let m;
      try { m = JSON.parse(text); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (m.t === 'ping') return send({ t: 'pong' });
      if (!player) { if (m.t === 'hello') { player = lobby.connect(m.token, m.name, send, m.ask === true); player.ip = ip; } return; }
      if (player.send !== send) return;
      if (m.t === 'join') { // يصعّب تخمين رموز الغرف
        misses = misses.filter((t) => now - t < 60_000);
        if (misses.length >= 8) return send({ t: 'error', code: 'slow' });
      }
      try { if (lobby.handle(player, m) === 'miss') misses.push(now); }
      catch (err) { console.error('message failed', err); }
    },
    closed() { clearTimeout(hello); if (player) lobby.disconnect(player, send); },
  };
}

const isSecret = (key) => {
  if (key.startsWith('sb_secret_')) return true;
  try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'service_role'; } catch { return false; }
};
// يعيد { url, publicKey, secret } أو null، وعندها تعمل الغرف بلا حسابات.
// signed: الخادم يوقّع طلباته إلى دالة Supabase، فلا يحتاج المفتاح السري.
export function supabaseFrom(vars, { signed = false } = {}) {
  const env = { url: vars.SUPABASE_URL, publicKey: vars.SUPABASE_PUBLISHABLE_KEY, secret: signed ? undefined : vars.SUPABASE_SECRET_KEY?.trim() };
  const need = signed ? 2 : 3, set = Object.values(env).filter(Boolean).length;
  if (set && set < need) console.warn('إعداد Supabase ناقص. تعمل اللعبة الآن بلا حسابات. راجع DEPLOY.md');
  if (set < need) return null;
  // خطأ شائع وخطير: وضع المفتاح السري مكان العام، فيصل إلى كل متصفح.
  if (!isSecret(env.publicKey) && env.publicKey !== env.secret) return env;
  console.error('SUPABASE_PUBLISHABLE_KEY يحتوي المفتاح السري! أوقفت الحسابات حتى تصححه.');
  return null;
}
export const publicConfig = (s) => s && { url: s.url.replace(/\/+$/, ''), key: s.publicKey };

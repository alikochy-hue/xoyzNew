// اتصال الخادم بـ Supabase عبر HTTP مباشرة، بلا مكتبات.
// مع مفتاح سري (خادم Node) ينفذ العمليات بنفسه، ومن دونه (Cloudflare) يرسلها موقّعة إلى دالة supabase/functions/xoyz.
import { ops } from '../supabase/functions/xoyz/ops.js';

const remote = ({ url, sign, fetch }) => async (op, args) => {
  const body = JSON.stringify({ op, args }), time = String(Date.now());
  const res = await fetch(`${url}/functions/v1/xoyz`, {
    method: 'POST', body, signal: AbortSignal.timeout(10_000),
    headers: { 'Content-Type': 'application/json', 'x-xoyz-time': time, 'x-xoyz-sig': await sign(`${time}.${body}`) },
  });
  if (!res.ok) throw new Error(`دالة Supabase ${res.status} ${op}`);
  return (await res.json()).data;
};

export function connectDb({ url: raw, publicKey, secret, sign, fetch = globalThis.fetch }) {
  const url = raw.replace(/\/+$/, ''), run = secret ? ops({ url, secret, fetch }) : remote({ url, sign, fetch });
  return {
    // يتحقق من هوية اللاعب لدى Supabase نفسه، ولا يثق بما يرسله المتصفح.
    async verify(jwt) {
      if (typeof jwt !== 'string' || jwt.length > 8000 || !/^[\w.~+/=-]+$/.test(jwt)) return null;
      const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: publicKey, Authorization: `Bearer ${jwt}` }, signal: AbortSignal.timeout(8000) });
      if (res.status === 401 || res.status === 403) return null;
      if (!res.ok) throw new Error(`Supabase ${res.status} user`);
      return (await res.json())?.id ?? null;
    },
    signup: (email, password) => run('signup', { email, password }), // 'ok' أو 'taken' أو 'weak'
    setRecovery: (uid, code_hash) => run('set_recovery', { uid, code_hash }), // false لمن دخل بـ Google
    recover: (email, hash, password) => run('recover', { email, hash, password }), // 'ok' أو 'bad' أو 'weak' أو 'slow'
    login: (uid, wanted) => run('login', { uid, wanted }),
    me: (uid) => run('me', { uid }),
    rename: (uid, new_name) => run('rename', { uid, new_name }),
    record: (r) => run('record', r),
    tally: (match_id, rows) => run('tally', { match_id, rows }), // إحصاءات مباراة لكل حساب فيها
    sync: (uid, device, stats) => run('sync', { uid, device, stats }),
    top: () => run('top', {}),
    friends: (uid) => run('friends_of', { uid }),
    befriend: (uid, other_tag) => run('befriend', { uid, other_tag }),
    unfriend: (uid, other_tag) => run('unfriend', { uid, other_tag }),
    find: (uid, other_tag) => run('find', { uid, other_tag }),
    send: (uid, other_tag, txt, room_code) => run('send', { uid, other_tag, txt, room_code }), // code: 'ok' أو 'notag' أو 'blocked' أو 'wait'
    talk: (uid, other_tag) => run('talk', { uid, other_tag }),
    seen: (uid, other_tag) => run('seen', { uid, other_tag }), // يعيد ما بقي غير مقروء
    block: (uid, other_tag, yes) => run('block', { uid, other_tag, yes }),
    remove: (uid) => run('remove', { uid }),
  };
}

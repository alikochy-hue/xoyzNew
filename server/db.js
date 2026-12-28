// اتصال الخادم بـ Supabase عبر HTTP مباشرة، بلا مكتبات.
export function connectDb({ url, secret, fetch = globalThis.fetch }) {
  const base = url.replace(/\/+$/, '');
  // المفاتيح الجديدة sb_ تُرسل في apikey فقط، والقديمة (JWT) تحتاج Authorization أيضاً.
  const auth = secret.startsWith('sb_') ? { apikey: secret } : { apikey: secret, Authorization: `Bearer ${secret}` };
  const call = async (path, init) => {
    const res = await fetch(base + path, { ...init, signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw Object.assign(new Error(`Supabase ${res.status} ${path.split('?')[0]}`), { status: res.status });
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };
  const rpc = (fn, args) => call(`/rest/v1/rpc/xoyz_${fn}`, {
    method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(args),
  });
  return {
    // يتحقق من هوية اللاعب لدى Supabase نفسه، ولا يثق بما يرسله المتصفح.
    async verify(jwt) {
      if (typeof jwt !== 'string' || jwt.length > 8000 || !/^[\w.~+/=-]+$/.test(jwt)) return null;
      try { return (await call('/auth/v1/user', { headers: { apikey: secret, Authorization: `Bearer ${jwt}` } }))?.id ?? null; }
      catch (e) { if (e.status === 401 || e.status === 403) return null; throw e; }
    },
    login: (uid, wanted) => rpc('login', { uid, wanted }),
    me: (uid) => rpc('me', { uid }),
    rename: (uid, new_name) => rpc('rename', { uid, new_name }),
    record: (r) => rpc('record', r),
    medals: (uid, n, p) => rpc('medals', { uid, n, p }),
    top: () => rpc('top', {}),
    friends: (uid) => rpc('friends_of', { uid }),
    befriend: (uid, other_tag) => rpc('befriend', { uid, other_tag }),
    unfriend: (uid, other_tag) => rpc('unfriend', { uid, other_tag }),
    remove: (uid) => call(`/auth/v1/admin/users/${uid}`, { method: 'DELETE', headers: auth }),
  };
}

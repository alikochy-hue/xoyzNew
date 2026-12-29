// العمليات الوحيدة المسموحة على قاعدة البيانات. تستعملها دالة Supabase، ويستعملها خادم Node مباشرة إن كان معه المفتاح السري.
const RPC = new Set(['login', 'me', 'rename', 'record', 'tally', 'sync', 'set_recovery', 'top', 'friends_of', 'befriend', 'unfriend', 'find', 'send', 'talk', 'seen', 'block']);
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function ops({ url, secret, fetch }) {
  // المفاتيح الجديدة sb_ تُرسل في apikey فقط، والقديمة (JWT) تحتاج Authorization أيضاً.
  const headers = { apikey: secret, 'Content-Type': 'application/json', ...(!secret.startsWith('sb_') && { Authorization: `Bearer ${secret}` }) };
  const call = async (method, path, body) => {
    const res = await fetch(url + path, { method, headers, body: body && JSON.stringify(body), signal: AbortSignal.timeout(8000) });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* رد غير متوقع */ }
    if (!res.ok) throw Object.assign(new Error(`Supabase ${res.status} ${path.split('?')[0]}`), { status: res.status, code: data?.error_code });
    return data;
  };
  return async (op, args) => {
    if (RPC.has(op)) return call('POST', `/rest/v1/rpc/xoyz_${op}`, args);
    if (op === 'remove' && UUID.test(args.uid)) return void await call('DELETE', `/auth/v1/admin/users/${args.uid}`);
    if (op === 'recover') { // كلمة سر جديدة لمن معه رمز الاسترجاع
      const uid = await call('POST', '/rest/v1/rpc/xoyz_recover', { login_email: args.email, code_hash: args.hash });
      if (!UUID.test(uid)) return uid === 'slow' ? 'slow' : 'bad';
      try { await call('PUT', `/auth/v1/admin/users/${uid}`, { password: args.password }); return 'ok'; }
      catch (e) { if (e.code === 'weak_password') return 'weak'; throw e; }
    }
    if (op === 'signup') {
      try { await call('POST', '/auth/v1/admin/users', { email: args.email, password: args.password, email_confirm: true }); return 'ok'; }
      catch (e) {
        if (e.code === 'email_exists' || e.code === 'user_already_exists') return 'taken';
        if (e.code === 'weak_password') return 'weak';
        throw e;
      }
    }
    throw Object.assign(new Error('عملية غير معروفة'), { status: 400 });
  };
}

// الدخول باسم وكلمة سر. Supabase يعرف الحسابات ببريد، فنشتق من الاسم عنواناً داخلياً لا يستقبل رسائل.
export const MIN_PASS = 6, MAX_PASS = 60;

// «أحمد» و«احمد»، وحروف لوحات المفاتيح العربية والكردية والفارسية، تُعد اسماً واحداً.
const SAME = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ک': 'ك', 'ة': 'ه', 'ە': 'ه', 'ھ': 'ه' };
export const canonical = (name) => String(name ?? '').normalize('NFKC').toLowerCase()
  .replace(/[\p{Mn}\p{Cc}\p{Cf}\u0640]/gu, '').replace(/[أإآٱىیکةەھ]/g, (c) => SAME[c])
  .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0)
  .replace(/\s+/g, ' ').trim();

export const goodName = (name) => /^[\p{L}\p{N} ._-]{2,14}$/u.test(canonical(name));
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const loginEmail = async (name) => `u-${(await sha(canonical(name))).slice(0, 32)}@players.xoyz.invalid`;

// رمز الاسترجاع: 12 خانة بلا حروف متشابهة، مثل K7PQ-M2XD-9RTA
const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const newRecovery = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b, i) => (i && i % 4 === 0 ? '-' : '') + ABC[b % 32]).join('');
const bareCode = (code) => String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const goodRecovery = (code) => bareCode(code).length === 12;
export const recoveryHash = (code) => sha('xoyz:' + bareCode(code));

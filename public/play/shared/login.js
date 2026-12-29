// الدخول باسم وكلمة سر. Supabase يعرف الحسابات ببريد، فنشتق من الاسم عنواناً داخلياً لا يستقبل رسائل.
export const MIN_PASS = 6, MAX_PASS = 60;

// «أحمد» و«احمد»، وحروف لوحات المفاتيح العربية والكردية والفارسية، تُعد اسماً واحداً.
const SAME = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ی': 'ي', 'ک': 'ك', 'ة': 'ه', 'ە': 'ه', 'ھ': 'ه' };
export const canonical = (name) => String(name ?? '').normalize('NFKC').toLowerCase()
  .replace(/[\p{Mn}\p{Cc}\p{Cf}\u0640]/gu, '').replace(/[أإآٱىیکةەھ]/g, (c) => SAME[c])
  .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0)
  .replace(/\s+/g, ' ').trim();

export const goodName = (name) => /^[\p{L}\p{N} ._-]{2,14}$/u.test(canonical(name));
export async function loginEmail(name) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(name))));
  return `u-${[...h.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')}@players.xoyz.invalid`;
}

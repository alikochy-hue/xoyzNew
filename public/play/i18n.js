// لغة الواجهة: تخص هذا الجهاز وحده ولا تُرسل إلى أحد. النص العربي هو المفتاح، والترجمات في lang.js.
import { TABLE } from './lang.js';

export const LANGS = { ar: 'العربية', fa: 'فارسی', en: 'English' };
export const CHOOSE = { ar: 'اختر لغتك', fa: 'زبان خود را انتخاب کنید', en: 'Choose your language' }; // تُعرض الثلاث معاً قبل أول بداية
const DICT = { en: new Map(TABLE.map((r) => [r[0], r[1]])), fa: new Map(TABLE.map((r) => [r[0], r[2]])) };
let lang = 'ar';
export const setLang = (l) => { lang = Object.hasOwn(LANGS, l) ? l : 'ar'; };
export const dir = () => (lang === 'en' ? 'ltr' : 'rtl');
export const locale = () => ({ ar: 'ar-u-nu-latn', fa: 'fa-u-nu-latn', en: 'en-GB' }[lang]);

// tr('فاز {0}', name). ما بعد | في المفتاح يميّز معنيين لنص عربي واحد ولا يظهر.
const say = (l, key, a) => (DICT[l]?.get(key) ?? key.replace(/\|.*$/, '')).replace(/\{(\d)\}/g, (_, i) => a[i]);
export const tr = (key, ...a) => say(lang, key, a);

// العدد مع المعدود: هدف، هدفان، 4 أهداف، 13 هدفاً
const UNITS = {
  goal: { ar: ['هدف', 'هدفان', 'أهداف', 'هدفاً'], en: ['goal', 'goals'], fa: 'گل' },
  match: { ar: ['مباراة', 'مباراتان', 'مباريات', 'مباراة'], en: ['match', 'matches'], fa: 'بازی' },
  second: { ar: ['ثانية', 'ثانيتين', 'ثوانٍ', 'ثانية'], en: ['second', 'seconds'], fa: 'ثانیه' },
};
export function count(n, unit) {
  const u = UNITS[unit][lang];
  if (lang === 'fa') return `${n} ${u}`;
  if (lang === 'en') return `${n} ${u[n === 1 ? 0 : 1]}`;
  return n === 1 ? u[0] : n === 2 ? u[1] : `${n} ${u[n === 0 || (n % 100 >= 3 && n % 100 <= 10) ? 2 : 3]}`;
}

// أسماء تلقائية مثل «روبوت 2» تُحفظ وتنتقل بالعربية، ويراها كل لاعب بلغته.
export const showName = (s) => { const m = /^(روبوت|لاعب)(?: (\d))?$/.exec(s ?? ''); return m ? tr(m[1]) + (m[2] ? ' ' + m[2] : '') : s; };
export const keepName = (s) => {
  for (const l of Object.keys(LANGS)) for (const k of ['روبوت', 'لاعب']) {
    const w = say(l, k, []);
    if (s === w || (s.startsWith(w + ' ') && /^\d$/.test(s.slice(w.length + 1)))) return k + s.slice(w.length);
  }
  return s;
};

// المختارة سابقاً، ثم العربية لمن لعب قبل وجود اللغات، ثم لغة المتصفح.
export function pickLang() {
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)) ?? {}; } catch { return {}; } };
  const saved = get('xoyz_prefs').lang;
  if (typeof saved === 'string' && Object.hasOwn(LANGS, saved)) return saved;
  if (get('xoyz_profile').name) return 'ar';
  return (navigator.languages ?? [navigator.language ?? 'ar']).map((l) => l.slice(0, 2).toLowerCase()).find((l) => Object.hasOwn(LANGS, l)) ?? 'en';
}

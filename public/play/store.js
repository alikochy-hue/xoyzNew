import { EMBLEMS, dress } from './shared/themes.js';
import { FIELDS, sum, clean } from './shared/stats.js';

// الحفظ المحلي، بنفس مفاتيح النسخة السابقة وحقولها.
const mem = {};
const read = (k, def) => {
  let v;
  try { v = localStorage.getItem(k); } catch { return mem[k] ?? def; }
  if (!v) return mem[k] ?? def;
  try { return JSON.parse(v); } catch { return def; }
};
const write = (k, v) => { mem[k] = v; try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* تصفح خاص أو مساحة ممتلئة */ } };
const drop = (k) => { delete mem[k]; try { localStorage.removeItem(k); } catch { /* نفس السبب */ } };

const num = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
const random = (n) => Array.from({ length: n }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

export function profile() {
  books(); // قبل إعادة كتابة ملف قديم فيه مجاميع
  const p = read('xoyz_profile', {}) ?? {};
  const out = {
    name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 14) : '',
    id: /^#[A-Z0-9]{5}$/.test(p.id) ? p.id : '#' + random(5),
  };
  if (out.id !== p.id) write('xoyz_profile', out);
  return out;
}
export const saveProfile = (patch) => write('xoyz_profile', { ...profile(), ...patch });

// أرقام ما لُعب على هذا الجهاز: سجل لكل حساب استعمله، و'' لمن يلعب بلا حساب.
// كل سجل { dev, kinds, sent }: مجاميع كل نوع لعب، وآخر ما استلمه الخادم منها.
const usable = (b) => b && typeof b === 'object' && !Array.isArray(b);
function books() {
  const b = read('xoyz_stats', null);
  if (usable(b)) return b;
  const p = read('xoyz_profile', {}) ?? {}; // مجاميع النسخ السابقة كانت في الملف بلا تفصيل
  const old = sum({ matches: num(p.matches), wins: num(p.wins), payag: num(p.payag), namdar: num(p.namdar), pahlawan: num(p.pahlawan) });
  const first = { '': { dev: random(8), kinds: FIELDS.some((f) => old[f]) ? { old } : {}, sent: {} } };
  write('xoyz_stats', first);
  return first;
}
const kindsOf = (x) => clean(x?.kinds) ?? {};
export const stats = {
  add(tag, kind, row) {
    const b = books(), x = usable(b[tag]) ? b[tag] : { dev: random(8), sent: {} };
    const kinds = kindsOf(x);
    write('xoyz_stats', { ...b, [tag]: { ...x, kinds: { ...kinds, [kind]: sum(kinds[kind], row) } } });
  },
  // ما لُعب بلا حساب ينتقل إلى أول حساب يدخل من هذا الجهاز.
  claim(tag) {
    const { '': guest, ...b } = books(), kinds = kindsOf(guest);
    if (!Object.keys(kinds).length) return;
    write('xoyz_stats', b[tag] ? b : { ...b, [tag]: { ...guest, kinds: {} } });
    for (const k in kinds) stats.add(tag, k, kinds[k]);
  },
  pending(tag) {
    const x = books()[tag], kinds = kindsOf(x);
    return x && JSON.stringify(kinds) !== JSON.stringify(clean(x.sent) ?? {}) ? { device: x.dev, stats: kinds } : null;
  },
  sent(tag, kinds) { const b = books(); if (b[tag]) write('xoyz_stats', { ...b, [tag]: { ...b[tag], sent: kinds } }); },
  move(from, to) { const { [from]: x, ...b } = books(); if (from && x && !b[to]) write('xoyz_stats', { ...b, [to]: x }); }, // تغيّر المعرّف نفسه
  drop(tag) { const { [tag]: _, ...b } = books(); write('xoyz_stats', b); },
  // ما في الخادم، وفوقه ما لم يصله من هذا الجهاز بعد.
  view(tag, server = {}) {
    const x = books()[tag], kinds = kindsOf(x), sent = clean(x?.sent) ?? {}, out = { ...server };
    for (const k in kinds) out[k] = Object.fromEntries(FIELDS.map((f) => [f, (server[k]?.[f] ?? 0) + kinds[k][f] - (sent[k]?.[f] ?? 0)]));
    return out;
  },
};
// آخر نسخة من الحساب، لتظهر بلا إنترنت.
export const account = { load: () => read('xoyz_me', null), save: (v) => write('xoyz_me', v), clear: () => drop('xoyz_me') };

export const board = () => {
  const l = read('xoyz_lb', []);
  return Array.isArray(l) ? l.filter((e) => e && Number.isFinite(e.score)).sort((a, b) => b.score - a.score).slice(0, 20) : [];
};
export const addScores = (entries) =>
  write('xoyz_lb', [...board(), ...entries.map((e) => ({ ...e, date: new Date().toISOString() }))].sort((a, b) => b.score - a.score).slice(0, 20));

export const prefs = () => ({ sound: true, lastMid: null, look: 'auto', theme: 'classic', ems: [], roomMode: '2', ...read('xoyz_prefs', {}) });
export const savePrefs = (p) => write('xoyz_prefs', { ...prefs(), ...p });

// رمز حُذف من اللعبة وما زال في مباراة محفوظة يُستبدل بآخر من نوعه لا يستعمله أحد فيها.
const redress = (saved, key) => {
  const list = saved?.[key];
  if (!Array.isArray(list) || list.every((x) => !x?.em || Object.hasOwn(EMBLEMS, x.em))) return saved;
  const ems = dress(list.some((x) => x?.em?.startsWith?.('p-')) ? 'people' : 'nations', list.map((x) => x.em));
  return { ...saved, [key]: list.map((x, i) => ({ ...x, em: ems[i] })) };
};
export const game = { load: () => redress(read('xoyz_current', null), 'seats'), save: (v) => write('xoyz_current', v), clear: () => drop('xoyz_current') };
export const league = { load: () => redress(read('xoyz_league', null), 'players'), save: (v) => write('xoyz_league', v), clear: () => drop('xoyz_league') };
export const net = { token: () => read('xoyz_token', null), save: (t) => write('xoyz_token', t) };
export const auth = { load: () => read('xoyz_auth', null), save: (v) => write('xoyz_auth', v), clear: () => drop('xoyz_auth') };

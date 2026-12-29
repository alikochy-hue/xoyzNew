import { EMBLEMS, dress } from './shared/themes.js';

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
const makeId = () => '#' + Array.from({ length: 5 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join('');

export function profile() {
  const p = read('xoyz_profile', {}) ?? {};
  const out = {
    name: typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 14) : '',
    id: /^#[A-Z0-9]{5}$/.test(p.id) ? p.id : makeId(),
    payag: num(p.payag), namdar: num(p.namdar), pahlawan: num(p.pahlawan), wins: num(p.wins), matches: num(p.matches),
  };
  if (out.id !== p.id) write('xoyz_profile', out);
  return out;
}
export const saveProfile = (patch) => write('xoyz_profile', { ...profile(), ...patch });
export function bump(add) {
  const p = profile();
  for (const k in add) p[k] += add[k];
  write('xoyz_profile', p);
}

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

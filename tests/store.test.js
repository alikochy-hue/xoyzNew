import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { sum } from '../public/play/shared/stats.js';
import { THEMES, EMBLEMS } from '../public/play/shared/themes.js';

const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
const s = await import('../public/play/store.js');

const row = (o) => sum(o);
test('ملف من نسخة سابقة: الاسم والمعرّف باقيان، ومجاميعه القديمة في سطر مستقل', () => {
  data.set('xoyz_profile', JSON.stringify({ name: 'علي', id: '#XZ892', payag: 12, namdar: 1, pahlawan: 0, wins: 0, matches: 7 }));
  assert.deepEqual(s.profile(), { name: 'علي', id: '#XZ892' }); s.saveProfile({ name: 'سليم' });
  assert.deepEqual(s.stats.view(''), { old: row({ matches: 7, payag: 12, namdar: 1 }) });
});
test('أرقام الجهاز: بلا حساب، ثم تنتقل إلى أول حساب، ولا تُعرض مرتين بعد وصولها إلى الخادم', () => {
  data.set('xoyz_stats', '{}');
  const win = row({ matches: 1, wins: 1, payag: 4 });
  s.stats.add('', 'bots', win); s.stats.add('', 'bots', win); assert.equal(s.stats.view('').bots.wins, 2); assert.equal(s.stats.pending('#A'), null);
  s.stats.claim('#A'); assert.deepEqual(s.stats.view(''), {});
  const p = s.stats.pending('#A'); assert.match(p.device, /^[A-Z0-9]{8}$/); assert.deepEqual(p.stats, { bots: row({ matches: 2, wins: 2, payag: 8 }) });
  s.stats.add('#A', 'bots', win); assert.equal(s.stats.view('#A', {}).bots.wins, 3); // لعب أثناء الإرسال
  s.stats.sent('#A', p.stats); assert.equal(s.stats.view('#A', { ...p.stats, room: win }).bots.wins, 3); assert.equal(s.stats.pending('#A').device, p.device);
  s.stats.sent('#A', s.stats.pending('#A').stats); assert.equal(s.stats.pending('#A'), null);
  s.stats.add('', 'device', win); s.stats.claim('#A'); assert.equal(s.stats.pending('#A').stats.device.wins, 1); assert.equal(s.stats.pending('#A').stats.bots.wins, 3);
  s.stats.add('#B', 'bots', win); assert.equal(s.stats.pending('#A').stats.bots.wins, 3); s.stats.drop('#B'); assert.deepEqual(s.stats.view('#B'), {});
  for (const bad of ['[]', '{"":5}', '{"":{"kinds":{"bots":{"wins":"9"}}}}']) { data.set('xoyz_stats', bad); assert.deepEqual(s.stats.view(''), {}); s.stats.add('', 'bots', win); assert.equal(s.stats.view('').bots.wins, 1); }
});
test('بيانات تالفة لا تكسر اللعبة، والمعرّف يثبت بعد توليده', () => {
  for (const bad of ['{', 'null', '[]', '"x"', '{"payag":"9","id":5}']) {
    data.set('xoyz_profile', bad); const p = s.profile();
    assert.match(p.id, /^#[A-Z0-9]{5}$/); assert.equal(s.profile().id, p.id);
  }
  data.set('xoyz_lb', '{"a":1}'); assert.deepEqual(s.board(), []);
});
test('الصدارة: ترتيب تنازلي وحد 20', () => {
  for (let i = 0; i < 25; i++) s.addScores([{ name: 'p' + i, score: (i * 7) % 25 }]);
  const l = s.board(); assert.equal(l.length, 20);
  assert.deepEqual(l.map((e) => e.score), Array.from({ length: 20 }, (_, i) => 24 - i));
});
test('امتلاء التخزين لا يوقف اللعب', () => {
  const set = localStorage.setItem; localStorage.setItem = () => { throw new Error('quota'); };
  s.game.save({ kind: 'local' }); assert.deepEqual(s.game.load(), { kind: 'local' }); localStorage.setItem = set;
});
test('علم حُذف من اللعبة: المباراة والدوري المحفوظان يأخذان علماً آخر غير مستعمل', () => {
  const seats = ['kurdistan', 'ahwaz', 'us'].map((em, i) => ({ name: 'p' + i, em }));
  s.game.save({ kind: 'local', seats, state: { x: 1 } }); s.league.save({ players: seats });
  for (const l of [s.game.load().seats, s.league.load().players]) { assert.deepEqual(l.map((x) => x.em), ['kurdistan', 'ir', 'us']); assert.equal(l[1].name, 'p1'); }
  assert.deepEqual(s.game.load().state, { x: 1 });
  s.game.save({ kind: 'local', seats: [{ em: 'p-omar' }, { em: 'p-azad' }] }); assert.deepEqual(s.game.load().seats.map((x) => x.em), ['p-kourosh', 'p-azad']);
  s.game.save({ kind: 'local', seats: [{ em: 'rma' }, { em: 'X' }, { em: null }] }); assert.deepEqual(s.game.load().seats.map((x) => x.em), ['rma', 'X', null]);
});
test('قائمة الشخصيات المعتمدة: 15 ذكراً و5 إناث، بثلاث لغات ومعرّفات ثابتة', () => {
  const l = JSON.parse(readFileSync(new URL('../data/characters.json', import.meta.url)));
  assert.deepEqual([l.filter((c) => c.sex === 'm').length, l.filter((c) => c.sex === 'f').length, new Set(l.map((c) => c.id)).size], [15, 5, 20]);
  assert.deepEqual(THEMES.people.list, l.map((c) => [c.id, c.ar])); // ما تعرضه اللعبة هو القائمة المعتمدة نفسها
  for (const id of Object.keys(EMBLEMS)) if (id.length > 1) assert.ok(existsSync(new URL(`../public/play/emblems/${id}.svg`, import.meta.url)), id);
  for (const c of l) { assert.equal(c.id, 'p-' + c.en.toLowerCase()); assert.match(c.fa, /^[آ-ی]+$/); assert.doesNotMatch(c.fa, /[يكة]/); assert.match(c.ar, /^[آ-ی]+$/); assert.match(c.en, /^[A-Z][a-z]+$/); }
});

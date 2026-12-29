import test from 'node:test';
import assert from 'node:assert/strict';
import { LEAGUE_MODES } from '../public/play/shared/engine.js';
import * as L from '../public/play/shared/league.js';

const P = ['A', 'B', 'C', 'D'].map((name) => ({ name, bot: 0 }));
const rec = (l, score, fives = [0, 0]) => L.record(l, { totals: score, fives });
// score(a,b) يعيد نتيجة المباراة حسب اللاعبين
const groups = (fn, fives) => { let l = L.createLeague(P); while (L.next(l).type === 'group') { const { p } = L.next(l); l = rec(l, fn(...p), fives?.(...p)); } return l; };

test('12 مباراة: كل زوج مرتين والبادئ يتبدل', () => {
  const m = L.createLeague(P).matches.map((x) => x.p.join());
  assert.equal(m.length, 12); assert.equal(new Set(m).size, 12);
});
test('Payag: فوز 4 وتعادل 1 وخسارة 0', () => {
  let l = rec(L.createLeague(P), [10, 6]); l = rec(l, [5, 5]);
  const by = Object.fromEntries(L.table(l).rows.map((r) => [r.id, r]));
  assert.deepEqual([by[0].payag, by[1].payag, by[2].payag, by[3].payag, by[1].points], [4, 0, 1, 1, 6]);
});
test('الترتيب ثم النهائي ثم الأوسمة', () => {
  let l = groups((a, b) => [10 - a, 10 - b], (a) => [a === 2 ? 1 : 0, 0]);
  assert.deepEqual(L.table(l).rows.map((r) => [r.id, r.payag]), [[0, 24], [1, 16], [2, 8], [3, 0]]);
  assert.deepEqual(L.next(l), { type: 'final', p: [0, 1] });
  assert.equal(L.awards(l), null);
  l = rec(l, [12, 30], [0, 1]);
  const a = L.awards(l);
  assert.equal(L.next(l).type, 'done');
  assert.deepEqual([a.champion, a.runnerUp, a.namdar], [1, 0, [2]]);
  assert.deepEqual([a.points, a.pahlawan], [[72, 84, 48, 42], [1]]);
});
test('كسر التعادل بمجموع النقاط', () => {
  // كل مضيف يفوز، فيتساوى الجميع في Payag، ويتفوق C في النقاط
  const l = groups((a, b) => [a === 2 ? 15 : 10, 5]);
  assert.equal(L.table(l).rows[0].id, 2);
});
test('تساوٍ تام على التأهل يفرض فواصل بالإقصاء حتى يبقى اثنان', () => {
  let l = groups(() => [5, 5]), n = 0;
  while (L.next(l).type === 'playoff') { l = rec(l, [7, 3]); n++; }
  assert.equal(n, 2);
  assert.deepEqual(L.next(l).p.sort(), [0, 2]);
});
test('لا خماسيات = لا وسام نامدار', () => {
  assert.deepEqual(L.awards(rec(groups((a, b) => [10 - a, 10 - b]), [5, 3])).namdar, []);
});
test('دوري الثلاثة: 6 مباريات، كل زوج مرتين والبادئ يتبدل، ثم نهائي بجولتين', () => {
  let l = L.createLeague(P.slice(0, 3));
  assert.equal(new Set(l.matches.map((x) => x.p.join())).size, 6);
  assert.equal(L.wave(l).length, 1);
  while (L.next(l).type === 'group') l = rec(l, L.next(l).p.map((i) => 10 - i));
  assert.deepEqual(L.wave(l), [{ type: 'final', index: null, p: [0, 1] }]);
  assert.equal(LEAGUE_MODES.final.rounds, 2);
});
test('أربعة لاعبين: مباراتان معاً في كل مرة', () => {
  let l = L.createLeague(P);
  for (let i = 0; i < 6; i++) { const w = L.wave(l); assert.equal(w.length, 2); for (const m of w) l = L.record(l, { totals: [5, 3], fives: [0, 0] }, m.index); }
  assert.notEqual(L.next(l).type, 'group');
});

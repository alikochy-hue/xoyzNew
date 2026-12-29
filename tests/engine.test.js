import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../public/play/shared/engine.js';
import { seeded } from './helpers.js';

const seq = (size, cells) => { // يضع خانات اللاعب 0 بالترتيب ويعيد نقاط كل حركة
  const b = Array(size * size).fill(null);
  return cells.map((c) => { b[c] = 0; return E.scoreMove(b, size, c, 0).points; });
};

const dirs = { 'أفقي': [0, 1, 2, 3, 4], 'عمودي': [0, 5, 10, 15, 20], 'قطر رئيسي': [0, 6, 12, 18, 24], 'قطر معاكس': [4, 8, 12, 16, 20] };
for (const [name, c] of Object.entries(dirs))
  test(`${name}: 3 ثم 4 ثم 5 تعطي 2 ثم 4 ثم 7 (المجموع 13)`, () => assert.deepEqual(seq(5, c), [0, 0, 2, 4, 7]));

test('سد الفجوة يعطي قيمة الخط كاملة', () => {
  assert.deepEqual(seq(5, [0, 1, 3, 4, 2]), [0, 0, 0, 0, 7]);
  assert.deepEqual(seq(5, [0, 1, 3, 2]), [0, 0, 0, 4]);
  assert.deepEqual(seq(6, [0, 1, 2, 4, 5, 3]), [0, 0, 2, 0, 0, 10]);
});
test('خط من 6 يضيف 10', () => assert.deepEqual(seq(6, [0, 1, 2, 3, 4, 5]), [0, 0, 2, 4, 7, 10]));
test('مثال الوثيقة: ثلاثي أفقي مع رباعي عمودي = 6', () => assert.equal(seq(5, [0, 10, 15, 6, 7, 5]).at(-1), 6));
test('أربعة خطوط في حركة واحدة = 8', () => assert.equal(seq(5, [6, 7, 8, 11, 13, 16, 17, 18, 12]).at(-1), 8));
test('لا التفاف حول حافة اللوحة', () => assert.deepEqual(seq(5, [3, 4, 5]), [0, 0, 0]));
test('رموز الخصم تقطع الخط', () => {
  const b = Array(25).fill(null); b[0] = 0; b[1] = 1; b[2] = 0; b[3] = 0;
  assert.equal(E.scoreMove(b, 5, 3, 0).points, 0);
});

test('المجموع يساوي قيم كل الخطوط لحظة تكوّنها (800 جولة عشوائية)', () => {
  const rng = seeded(7);
  for (let g = 0; g < 800; g++) {
    const cfg = E.MODES[Object.keys(E.MODES)[g % 7]];
    let s = E.createMatch(cfg);
    const n = cfg.size, want = Array(cfg.players).fill(0);
    while (s.phase === 'play') {
      const free = s.board.flatMap((v, i) => (v === null ? [i] : []));
      const cell = free[Math.floor(rng() * free.length)], p = s.turn;
      s = E.place(s, cell).state;
      const at = (y, x) => (y < 0 || x < 0 || y >= n || x >= n ? -1 : s.board[y * n + x]);
      // حساب مستقل: من كل بداية خط، هل يمر بالخانة الجديدة؟
      for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]])
        for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
          if (at(r, c) !== p || at(r - dr, c - dc) === p) continue;
          let len = 0, hit = false;
          while (at(r + dr * len, c + dc * len) === p) { hit ||= (r + dr * len) * n + c + dc * len === cell; len++; }
          if (hit) want[p] += { 3: 2, 4: 4, 5: 7, 6: 10 }[len] ?? 0;
        }
    }
    assert.deepEqual(s.totals, want);
  }
});

const fill = (s) => { while (s.phase === 'play') s = E.place(s, s.board.indexOf(null)).state; return s; };
test('الأوضاع: اللوحة وعدد الجولات وتناوب البداية', () => {
  for (const [k, size, rounds, players] of [['2', 5, 3, 2], ['3', 5, 3, 3], ['3b', 6, 3, 3], ['4', 5, 4, 4], ['4b', 6, 4, 4], ['4t', 5, 4, 4], ['4tb', 6, 4, 4]]) {
    let s = E.createMatch(E.MODES[k]);
    assert.equal(s.board.length, size * size);
    for (let r = 0; r < rounds; r++) {
      assert.equal(s.turn, r % players);
      s = fill(s);
      assert.equal(s.phase, r === rounds - 1 ? 'matchEnd' : 'roundEnd');
      if (s.phase === 'roundEnd') s = E.nextRound(s);
    }
  }
});
test('الخانة المشغولة وغير الصالحة مرفوضة', () => {
  const s = E.place(E.createMatch(E.MODES['2']), 3).state;
  for (const bad of [3, -1, 25, 1.5, '4', null, undefined]) assert.equal(E.place(s, bad), null);
});
test('التخطي ينقل الدور ويزيد الخمول، والحركة تصفّره', () => {
  let s = E.createMatch(E.MODES['2']);
  s = E.skip(s).state; assert.deepEqual([s.turn, s.idle[0]], [1, 1]);
  s = E.place(s, 0).state; s = E.place(s, 1).state; assert.equal(s.idle[0], 0);
});
test('إعادة الجولة تعيد المجموع إلى ما قبلها', () => {
  let s = E.nextRound(fill(E.createMatch(E.MODES['2'])));
  const before = s.totals;
  assert.ok(before.some(Boolean));
  for (const c of [0, 5, 1, 6, 2]) s = E.place(s, c).state;
  assert.notDeepEqual(s.totals, before);
  assert.deepEqual(E.restartRound(s).totals, before);
});
test('الفريقان: X+Y ضد O+Z، والـ MVP قد يكون من الخاسر', () => {
  const r = E.results({ cfg: E.MODES['4t'], totals: [5, 12, 9, 1] });
  assert.deepEqual([r.teams, r.winners, r.mvp, r.draw], [[14, 13], [0, 2], [1], false]);
});
test('التساوي يعطي مراكز مشتركة', () => {
  const r = E.results({ cfg: E.MODES['3'], totals: [6, 6, 2] });
  assert.deepEqual([r.ranking.map((x) => x.rank), r.draw], [[1, 1, 3], true]);
});

test('الجولات المكسوبة: للأعلى في الجولة أو لفريقه، والتعادل بلا فائز، وإعادة الجولة لا تغيّرها', () => {
  const run = (mode, scores) => { const s = E.createMatch(E.MODES[mode]), n = s.board.length; return E.place({ ...s, board: s.board.map((_, i) => (i ? i % 2 ? 7 : 8 : null)), roundScores: scores, totals: scores }, 0).state; };
  assert.deepEqual(run('2', [2, 4]).won, [0, 1]); assert.deepEqual(run('3', [4, 4, 2]).won, [0, 0, 0]); assert.deepEqual(run('4t', [2, 6, 6, 0]).won, [1, 0, 1, 0]); assert.deepEqual(run('4t', [2, 6, 4, 0]).won, [0, 0, 0, 0]);
  const second = E.nextRound(run('2', [2, 4])); assert.deepEqual([second.won, E.restartRound({ ...second, won: [9, 9] }).won], [[0, 1], [0, 1]]);
});

test('الكلاسيكي 3×3: ثلاثي ينهي الجولة، والامتلاء تعادل، والحسم المبكر بعد فوزين', () => {
  const run = (s, cells) => cells.reduce((x, c) => E.place(x, c).state, s), cfg = E.MODES['x3'];
  const one = run(E.createMatch(cfg), [4, 0, 2, 1, 6]);
  assert.deepEqual([one.phase, one.totals, one.won, [...one.scored].sort()], ['roundEnd', [1, 0], [1, 0], [2, 4, 6]]);
  const draw = run(E.nextRound(one), [4, 0, 8, 2, 1, 7, 6, 3, 5]);
  assert.deepEqual([draw.phase, draw.totals, draw.board.includes(null)], ['roundEnd', [1, 0], false]);
  const two = run(E.nextRound(one), [3, 0, 4, 1, 8, 2]);
  assert.deepEqual([two.phase, two.totals, E.results(two).winners], ['matchEnd', [2, 0], [0]]);
  const both = run(E.createMatch(cfg), [0, 3, 2, 4, 6, 5]); assert.deepEqual(both.totals, [0, 1]);
  const twin = run(E.createMatch(cfg), [0, 1, 2, 3, 6, 5, 8, 7, 4]); assert.deepEqual(twin.totals, [1, 0]); // خطان معاً جولة واحدة
});

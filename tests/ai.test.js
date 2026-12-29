import test from 'node:test';
import assert from 'node:assert/strict';
import { MODES, createMatch, place } from '../public/play/shared/engine.js';
import { chooseMove } from '../public/play/shared/ai.js';
import { simulate } from '../public/play/shared/session.js';
import { seeded } from './helpers.js';

test('كل مستوى يختار خانة فارغة دائماً في كل الأوضاع', () => {
  const rng = seeded(5);
  for (const k of ['2', '3', '3b', '4b', '4tb']) for (const l of [1, 2, 3, 4]) {
    let s = createMatch(MODES[k]);
    while (s.phase === 'play') { const r = place(s, chooseMove(s, l, rng)); assert.ok(r); s = r.state; }
  }
});
test('القوي والممتاز يكملان الخماسي ولا يتركانه', () => {
  for (const l of [3, 4]) {
    const s = { ...createMatch(MODES['2']) };
    s.board = s.board.slice(); [0, 1, 3, 4].forEach((i) => (s.board[i] = 0)); [10, 16, 23].forEach((i) => (s.board[i] = 1));
    assert.equal(chooseMove(s, l, seeded(1)), 2);
  }
});
test('الممتاز يفتتح من الوسط', () => {
  for (let i = 0; i < 20; i++) assert.equal(chooseMove(createMatch(MODES['2']), 4, seeded(i)), 12);
});
test('كل مستوى يغلب الأدنى منه بوضوح', () => {
  for (const [hi, lo, N] of [[2, 1, 120], [3, 2, 120], [4, 3, 40]]) {
    const rng = seeded(42); let win = 0, loss = 0;
    for (let i = 0; i < N; i++) {
      const flip = i % 2, m = simulate(MODES['2'], flip ? [lo, hi] : [hi, lo], rng).totals;
      const d = flip ? m[1] - m[0] : m[0] - m[1];
      if (d > 0) win++; else if (d < 0) loss++;
    }
    console.log(`المستوى ${hi} ضد ${lo}: فوز ${win}، خسارة ${loss}، تعادل ${N - win - loss}`);
    assert.ok(win > loss * 1.6, `${hi} ضد ${lo}: ${win}-${loss}`);
  }
});
test('أبطأ حركة للممتاز أقل من ثانية', () => {
  let max = 0; const rng = seeded(2);
  for (const k of ['2', '3', '3b', '4b', '4tb']) {
    let s = createMatch(MODES[k]);
    while (s.phase === 'play') { const t = performance.now(); const c = chooseMove(s, 4, rng); max = Math.max(max, performance.now() - t); s = place(s, c).state; }
  }
  console.log(`أبطأ حركة: ${max.toFixed(0)}ms`); assert.ok(max < 1000);
});

test('الكلاسيكي 3×3: الممتاز لا يخسر أبداً، والمستويات تتدرج', () => {
  const lost = (lvl) => {
    const rng = seeded(5); let n = 0;
    for (let g = 0; g < 150; g++) {
      let s = createMatch(MODES['x3']); const me = g % 2;
      while (s.phase === 'play') s = place(s, chooseMove(s, s.turn === me ? lvl : 3, rng)).state;
      n += s.totals[1 - me];
    }
    return n;
  };
  const n = [1, 2, 3, 4].map(lost);
  assert.equal(n[3], 0); assert.ok(n[0] > n[1] && n[1] > n[2] && n[2] > 0, n.join());
});

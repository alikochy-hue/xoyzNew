import test from 'node:test';
import assert from 'node:assert/strict';

const data = new Map();
globalThis.localStorage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
const s = await import('../public/play/store.js');

test('ملف قديم من v4 يُقرأ كما هو', () => {
  data.set('xoyz_profile', JSON.stringify({ name: 'علي', id: '#XZ892', payag: 12, namdar: 1, pahlawan: 0, wins: 0, matches: 7 }));
  assert.deepEqual(s.profile(), { name: 'علي', id: '#XZ892', payag: 12, namdar: 1, pahlawan: 0, wins: 0, matches: 7 });
  s.bump({ wins: 1, matches: 1 });
  assert.deepEqual([s.profile().wins, s.profile().matches, s.profile().id], [1, 8, '#XZ892']);
});
test('بيانات تالفة لا تكسر اللعبة، والمعرّف يثبت بعد توليده', () => {
  for (const bad of ['{', 'null', '[]', '"x"', '{"payag":"9","id":5}']) {
    data.set('xoyz_profile', bad); const p = s.profile();
    assert.match(p.id, /^#[A-Z0-9]{5}$/); assert.equal(p.payag, 0); assert.equal(s.profile().id, p.id);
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

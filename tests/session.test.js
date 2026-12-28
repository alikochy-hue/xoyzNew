import test from 'node:test';
import assert from 'node:assert/strict';
import { MODES, LEAGUE_MODES } from '../public/play/shared/engine.js';
import { Session, simulate } from '../public/play/shared/session.js';
import { FakeClock, seeded } from './helpers.js';

const make = (bots, extra = {}) => {
  const clock = new FakeClock(), events = [];
  const s = new Session({ cfg: MODES[bots.length], seats: bots.map((bot, i) => ({ name: 'p' + i, bot })), clock, rng: seeded(3), onChange: (e) => events.push(e), ...extra });
  s.start();
  return { s, clock, events };
};
const used = (s) => s.state.board.filter((v) => v !== null).length;

test('انتهاء 40 ثانية يتخطى الدور', () => {
  const { s, clock } = make([0, 0]);
  clock.advance(39999); assert.equal(s.state.turn, 0);
  clock.advance(1); assert.equal(s.state.turn, 1);
  assert.equal(s.remaining(), 40000);
});
test('ثلاثة تخطيات متتالية محلياً: تحذير ثم تصفير', () => {
  const { s, clock, events } = make([0, 0]);
  clock.advance(40000 * 5);
  assert.equal(events.filter((e) => e.warn).length, 1);
  assert.equal(s.state.idle[0], 0);
});
test('الروبوت يلعب مرة واحدة ثم يعود الدور', () => {
  const { s, clock } = make([0, 3]);
  s.place(0); clock.advance(3000);
  assert.deepEqual([used(s), s.state.turn], [2, 0]);
});
test('الإنسان لا يلعب بدل الروبوت', () => {
  const { s } = make([0, 3]);
  s.place(0); assert.equal(s.place(1), false);
});
test('الإيقاف يحفظ الوقت، والاستئناف أثناء دور الروبوت لا يجمّده', () => {
  const { s, clock } = make([0, 3]);
  clock.advance(10000); s.pause(); clock.advance(99999);
  assert.equal(s.remaining(), 30000); s.resume(); assert.equal(s.remaining(), 30000);
  s.place(0); clock.advance(100); s.pause();
  clock.advance(60000); assert.equal(used(s), 1);
  assert.equal(s.place(5), false);
  s.resume(); clock.advance(1000); assert.equal(used(s), 2);
});
test('التراجع ضد الروبوت يعيد الدور للإنسان ويثبت', () => {
  const { s, clock } = make([0, 3]);
  s.place(0); clock.advance(1000); s.place(s.state.board.indexOf(null)); clock.advance(1000);
  s.undo(); assert.equal(used(s), 2);
  clock.advance(5000); assert.deepEqual([used(s), s.state.turn], [2, 0]);
  s.undo(); assert.equal(used(s), 0); assert.equal(s.canUndo(), false);
});
test('التراجع أثناء تفكير الروبوت يلغي حركته', () => {
  const { s, clock } = make([0, 3]);
  s.place(0); s.undo(); clock.advance(5000); assert.equal(used(s), 0);
});
test('حين يبدأ الروبوت الجولة لا يتجاوز التراجع أول دور بشري', () => {
  const { s, clock } = make([3, 0]);
  clock.advance(1000); s.place(s.state.board.indexOf(null)); clock.advance(1000);
  s.undo(); clock.advance(5000); assert.deepEqual([used(s), s.state.turn], [1, 1]);
});
test('التراجع غير محدود ويعيد النقاط، حتى عبر الجولات', () => {
  const { s } = make([0, 0]);
  while (s.state.phase === 'play') s.place(s.state.board.indexOf(null));
  assert.ok(s.state.totals.some(Boolean));
  s.nextRound(); s.place(0);
  let n = 0; while (s.undo()) n++;
  assert.equal(n, 27 - 1); // 25 حركة + حركة في الجولة الثانية
  assert.deepEqual([s.state.round, s.state.totals, used(s)], [0, [0, 0], 0]);
});
test('الأونلاين بلا إيقاف ولا تراجع', () => {
  const { s } = make([0, 0], { online: true });
  s.place(0); assert.equal(s.pause(), false); assert.equal(s.undo(), false);
});
test('بعد الإنهاء لا يبقى أي مؤقت', () => {
  const { s, clock } = make([3, 3]);
  s.destroy(); assert.equal(clock.q.size, 0);
});
test('حفظ واستعادة مباراة جارية', () => {
  const { s, clock } = make([0, 0]);
  s.place(0); s.place(1); clock.advance(5000);
  const saved = JSON.parse(JSON.stringify(s.save()));
  const t = new Session({ ...saved, saved, clock: new FakeClock() }); t.start();
  assert.deepEqual(t.state, s.state); assert.equal(t.remaining(), 35000);
  t.undo(); assert.equal(used(t), 1);
});
test('مباراة أربعة روبوتات تكتمل بأربع جولات', () => {
  const { s, clock } = make([1, 2, 3, 3]);
  for (let r = 0; r < 4; r++) { clock.advance(36 * 1000); s.nextRound(); }
  assert.equal(s.state.phase, 'matchEnd'); assert.equal(s.state.round, 3);
});
test('النهائي لا ينتهي بتعادل', () => {
  const rng = seeded(11);
  for (let i = 0; i < 60; i++) {
    const m = simulate(LEAGUE_MODES.playoff, [2, 2], rng);
    assert.notEqual(m.totals[0], m.totals[1]);
  }
});

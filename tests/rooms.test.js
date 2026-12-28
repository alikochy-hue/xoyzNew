import test from 'node:test';
import assert from 'node:assert/strict';
import { Lobby, T, cleanName } from '../server/rooms.js';
import { FakeClock, seeded } from './helpers.js';

const setup = () => {
  const clock = new FakeClock();
  const lobby = new Lobby({ clock, rng: seeded(9) });
  const user = (name, token) => {
    const inbox = [];
    const send = (m) => inbox.push(m);
    const p = lobby.connect(token, name, send);
    return {
      p, inbox, do: (t, x = {}) => lobby.handle(p, { t, ...x }), drop: () => lobby.disconnect(p, send),
      get room() { return inbox.filter((m) => m?.t === 'room').at(-1); }, get last() { return inbox.at(-1); },
    };
  };
  return { clock, lobby, user };
};
const pair = (mode = '2') => {
  const e = setup(), a = e.user('علي'), b = e.user('سارة');
  a.do('create', { mode }); b.do('join', { code: a.room.code });
  return { ...e, a, b };
};
const play = ({ a, b }) => { // يكمل الجولة الحالية
  while (a.room.match?.phase === 'play') (a.room.match.turn === a.room.you ? a : b).do('place', { cell: a.room.match.board.indexOf(null) });
};

test('غرفة خاصة برمز من 5 أرقام، وصديق ينضم ويبدأ المضيف فقط', () => {
  const { a, b } = pair();
  assert.match(a.room.code, /^\d{5}$/);
  assert.deepEqual([a.room.you, b.room.you, a.room.host], [0, 1, 0]);
  b.do('start'); assert.equal(b.room.phase, 'lobby');
  a.do('start'); assert.equal(b.room.phase, 'play');
});
test('الخادم يرفض اللعب خارج الدور والخانات غير الصالحة', () => {
  const { a, b } = pair(); a.do('start');
  b.do('place', { cell: 0 }); assert.equal(a.room.match.board[0], null);
  a.do('place', { cell: 0 }); a.do('place', { cell: 1 });
  b.do('place', { cell: 0 }); b.do('place', { cell: 'x' }); b.do('place', {});
  assert.deepEqual(a.room.match.board.filter((v) => v !== null), [0]);
  assert.deepEqual(a.room.match, b.room.match);
});
test('مباراة كاملة ثم إعادة بموافقة الجميع', () => {
  const g = pair(); g.a.do('start');
  play(g); assert.equal(g.a.room.match.phase, 'roundEnd');
  g.clock.advance(T.nextRound); assert.equal(g.a.room.match.turn, 1);
  play(g); assert.equal(g.a.room.phase, 'over');
  g.a.do('rematch', { yes: true }); assert.equal(g.b.room.phase, 'over');
  g.b.do('rematch', { yes: true }); assert.equal(g.b.room.phase, 'play');
  assert.deepEqual(g.a.room.match.totals, [0, 0]);
});
test('انتهاء 15 ثانية دون موافقة يعيد الغرفة للانتظار', () => {
  const g = pair(); g.a.do('start'); play(g); g.clock.advance(T.nextRound); play(g);
  g.a.do('rematch', { yes: true }); g.clock.advance(T.rematch);
  assert.deepEqual([g.a.room.phase, g.a.room.seats.filter((s) => s.id).length], ['lobby', 2]);
});
test('ثلاث مرات انتهاء وقت متتالية: روبوت بديل، ثم يعود اللاعب', () => {
  const g = pair(); g.a.do('start');
  for (let i = 0; i < 3; i++) { g.a.do('place', { cell: g.a.room.match.board.indexOf(null) }); g.clock.advance(40000); }
  assert.equal(g.a.room.seats[1].away, true);
  g.b.do('back'); assert.equal(g.a.room.seats[1].away, false);
});
test('انقطاع قصير: يعود اللاعب لمقعده بنفس الرمز السري', () => {
  const g = pair(); g.a.do('start'); g.a.do('place', { cell: 3 }); g.b.drop();
  assert.equal(g.a.room.seats[1].on, false);
  g.clock.advance(5000);
  const b2 = g.user('سارة', g.b.p.token);
  assert.deepEqual([b2.room.you, b2.room.match.board[3], b2.room.match.turn], [1, 0, 1]);
  assert.equal(b2.room.left, 35000);
});
test('انقطاع طويل: روبوت يكمل، والعودة تستعيد المقعد', () => {
  const g = pair(); g.a.do('start'); g.a.do('place', { cell: 3 }); g.b.drop();
  g.clock.advance(T.playGrace + 2000);
  assert.equal(g.a.room.match.turn, 0);
  assert.equal(g.user('سارة', g.b.p.token).room.seats[1].away, false);
});
test('مغادرة لاعب أثناء اللعب لا توقف الباقي', () => {
  const g = pair(); g.a.do('start'); g.a.do('leave');
  assert.equal(g.b.room.host, 1);
  g.clock.advance(1000); assert.equal(g.b.room.match.turn, 1);
});
test('الغرفة تُحذف حين يغادر الجميع أو ينقطعون طويلاً', () => {
  const g = pair(); g.a.do('leave'); g.b.do('leave'); assert.equal(g.lobby.rooms.size, 0);
  const h = pair(); h.a.do('start'); h.a.drop(); h.b.drop(); h.clock.advance(T.emptyRoom + 1);
  assert.deepEqual([h.lobby.rooms.size, h.lobby.players.size, h.clock.q.size], [0, 0, 0]);
});
test('المطابقة العشوائية تجمع لاعبين وتبدأ وحدها', () => {
  const e = setup(), a = e.user('a'), b = e.user('b');
  a.do('quick', { mode: '2' }); b.do('quick', { mode: '2' });
  assert.equal(a.room.code, b.room.code); e.clock.advance(T.autoStart); assert.equal(b.room.phase, 'play');
});
test('المطابقة العشوائية لا تُدخل أحداً غرفة خاصة', () => {
  const e = setup(), a = e.user('a'), b = e.user('b');
  a.do('create', { mode: '2' }); b.do('quick', { mode: '2' }); assert.notEqual(a.room.code, b.room.code);
});
test('المضيف يضيف روبوتات ويغيّر الوضع، ولا يفعل غيره', () => {
  const { a, b } = pair('4t');
  b.do('bot', { seat: 2, level: 4 }); assert.equal(a.room.seats[2].bot, 0);
  a.do('start'); assert.equal(a.last.code, 'empty');
  a.do('bot', { seat: 2, level: 4 }); a.do('bot', { seat: 3, level: 1 });
  a.do('mode', { mode: '2' }); assert.equal(a.last.code, 'crowded');
  a.do('bot', { seat: 2, level: 0 }); a.do('bot', { seat: 3, level: 0 });
  a.do('mode', { mode: '2' }); assert.equal(b.room.seats.length, 2);
});
test('اختيار المقعد للعب في فريق واحد', () => {
  const { a, b } = pair('4t'); b.do('sit', { seat: 2 });
  assert.equal(b.room.you, 2); b.do('sit', { seat: 0 }); assert.equal(b.room.you, 2); assert.equal(a.room.you, 0);
});
test('القادم إلى غرفة ممتلئة يشاهد ولا يلعب', () => {
  const g = pair(); g.a.do('start'); const c = g.user('c'); c.do('join', { code: g.a.room.code });
  assert.equal(c.room.you, -1); c.do('place', { cell: 0 }); assert.equal(g.a.room.match.board[0], null);
});
test('الطرد من غرفة الانتظار للمضيف فقط', () => {
  const { a, b } = pair(); b.do('kick', { seat: 0 }); assert.equal(a.room.seats[0].id !== null, true);
  a.do('kick', { seat: 1 }); assert.equal(b.p.room, null); assert.equal(b.last.kicked, true);
});
test('الدردشة الجاهزة فقط ومحدودة السرعة', () => {
  const { a, b, clock } = pair();
  a.do('chat', { k: 0 }); a.do('chat', { k: 1 }); clock.advance(1000); a.do('chat', { k: 99 }); a.do('chat', { k: 'نص حر' });
  assert.equal(b.inbox.filter((m) => m.t === 'chat').length, 1);
});
test('الرمز السري لا يصل إلى لاعب آخر، والأسماء تُنظّف', () => {
  const { a, b } = pair();
  assert.ok(!JSON.stringify(b.inbox).includes(a.p.token));
  assert.equal(cleanName('  <b>علي\u202e\n  كوجي</b>طويل جداً '), 'bعلي كوجي/bطوي');
  assert.equal(cleanName(null), 'لاعب');
});
test('رسائل مشوهة لا تُسقط الخادم', () => {
  const { a } = pair(); a.do('start');
  for (const m of [null, {}, { t: 'mode', mode: '__proto__' }, { t: 'sit', seat: '__proto__' }, { t: 'kick', seat: {} }, { t: 'bot', seat: 99, level: 1 }, { t: 'join' }])
    a.p.room.lobby.handle(a.p, m);
  assert.equal(a.room.phase, 'play');
});

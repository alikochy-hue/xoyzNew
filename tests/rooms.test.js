import { readFileSync } from 'node:fs';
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
  play(g); g.clock.advance(T.nextRound); play(g); assert.equal(g.a.room.phase, 'over');
  g.a.do('rematch', { yes: true }); assert.equal(g.b.room.phase, 'over');
  g.b.do('rematch', { yes: true }); assert.equal(g.b.room.phase, 'play');
  assert.deepEqual(g.a.room.match.totals, [0, 0]);
});
test('انتهاء 15 ثانية دون موافقة يعيد الغرفة للانتظار', () => {
  const g = pair(); g.a.do('start'); play(g); for (const _ of [1, 2]) { g.clock.advance(T.nextRound); play(g); }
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
  assert.equal(b2.room.left, 40000); // الوقت توقف في غيابه
});
test('غرفة الأصدقاء تنتظر الغائب 5 دقائق، ثم روبوت مكانه، والعودة تستعيد المقعد', () => {
  const g = pair(); g.a.do('start'); g.a.do('place', { cell: 3 }); g.b.drop();
  assert.deepEqual([g.a.room.frozen, g.a.room.wait], [true, T.wait]);
  g.clock.advance(T.wait - 1); assert.deepEqual([g.a.room.match.turn, g.a.room.match.board.filter((v) => v !== null).length], [1, 1]);
  g.clock.advance(2000); assert.deepEqual([g.a.room.frozen, g.a.room.match.turn], [false, 0]);
  assert.equal(g.user('سارة', g.b.p.token).room.seats[1].away, false);
});
test('الغرفة العامة لا تنتظر: روبوت بعد نصف دقيقة حتى يعود', () => {
  const g = pair(); g.a.do('open', { open: true }); g.a.do('start'); g.a.do('place', { cell: 3 }); g.b.drop();
  assert.equal(g.a.room.frozen, false); g.clock.advance(T.playGrace + 2000); assert.equal(g.a.room.match.turn, 0);
});
test('الخروج يحفظ المقعد والمباراة، ثم يكملها من يعود', () => {
  const g = pair(); g.a.do('start'); g.a.do('place', { cell: 3 }); g.b.do('out');
  assert.equal(g.a.room.frozen, true); assert.equal(g.a.room.seats[1].on, false);
  const n = g.b.inbox.length; g.a.do('chat', { k: 0 }); g.a.do('place', { cell: 4 });
  assert.equal(g.b.inbox.slice(n).filter((m) => m.t === 'room').length, 0);
  g.b.do('create', { mode: '2' }); assert.deepEqual([g.b.last.t, g.b.last.busy, g.b.last.game.match.board[3]], ['held', true, 0]);
  g.b.do('resume'); assert.deepEqual([g.b.room.you, g.b.room.match.board[3], g.a.room.frozen], [1, 0, false]);
  g.b.do('place', { cell: 5 }); assert.equal(g.a.room.match.board[5], 1);
});
test('من يفتح اللعبة من جديد يُسأل قبل أن يعود: يكمل أو يلغي', () => {
  const g = pair(); g.a.do('start'); g.a.do('place', { cell: 3 }); g.b.drop();
  const inbox = [], send = (m) => inbox.push(m), p = g.lobby.connect(g.b.p.token, 'سارة', send, true);
  assert.deepEqual(inbox.map((m) => m.t), ['welcome', 'held']); assert.equal(inbox[1].game.match.board[3], 0); assert.equal(g.a.room.frozen, true);
  g.lobby.handle(p, { t: 'leave' }); assert.deepEqual([p.room, g.a.room.frozen, g.a.room.seats[1].bot > 0], [null, false, true]);
  g.lobby.handle(p, { t: 'resume' }); assert.deepEqual(inbox.at(-1), { t: 'held', busy: false, game: null });
  const c = [], q = g.lobby.connect(null, 'جديد', (m) => c.push(m), true); assert.equal(c.at(-1).game, null); assert.equal(q.room, null);
});
test('خرج الجميع: تبقى المباراة كما هي نصف ساعة ثم تُحذف', () => {
  const g = pair(); g.a.do('start'); g.a.do('place', { cell: 3 }); g.a.do('out'); g.b.drop();
  g.clock.advance(T.held - 1000); g.a.do('resume'); assert.deepEqual([g.a.room.match.board.filter((v) => v !== null).length, g.a.room.frozen], [1, true]);
  g.a.do('out'); g.clock.advance(T.held + 1); assert.equal(g.lobby.rooms.size, 0); assert.equal(g.a.last.t, 'left');
});
test('من لا يريد الانتظار يكمل مع روبوت، والغائب يعود متى شاء', () => {
  const g = pair(); g.a.do('start'); g.a.do('place', { cell: 3 }); g.b.do('out'); g.a.do('go-on');
  assert.deepEqual([g.a.room.frozen, g.a.room.seats[1].away], [false, true]);
  g.b.do('resume'); assert.equal(g.a.room.seats[1].away, false);
});
test('الغرف المحفوظة تعود بعد إعادة تشغيل الخادم: مباراة ودوري وغرفة انتظار', async () => {
  const disk = new Map(), store = { put: async (k, v) => { disk.set(k, structuredClone(v)); }, delete: async (k) => { disk.delete(k); } };
  const run = (clock) => new Lobby({ clock, store, rng: seeded(2) });
  const join = (lobby, token, name, ask) => { const inbox = [], p = lobby.connect(token, name, (m) => inbox.push(m), ask); return { p, inbox, do: (t, x) => lobby.handle(p, { t, ...x }), get room() { return inbox.filter((m) => m?.t === 'room').at(-1); }, get last() { return inbox.at(-1); } }; };
  for (const mode of ['2', 'league3']) {
    disk.clear();
    const clock = new FakeClock(), one = run(clock), us = ['a', 'b', 'c'].slice(0, mode === '2' ? 2 : 3).map((n) => join(one, null, n));
    us[0].do('create', { mode }); us.slice(1).forEach((u) => u.do('join', { code: us[0].room.code })); us[0].do('start');
    us[0].do('place', { cell: 7 }); clock.advance(T.save); assert.equal(disk.size, 1);
    const later = new FakeClock(); later.advance(clock.now() + 5000);
    const two = run(later); two.restore([...disk.values()]);
    const back = us.map((u, i) => join(two, u.p.token, 'abc'[i], i === 0));
    assert.equal(back[0].inbox.at(-1).game.match.board[7], 0); back[0].do('resume');
    assert.deepEqual([back[1].room.code, back[1].room.match.board[7], back[1].room.match.turn, back[1].room.frozen], [us[0].room.code, 0, 1, false]);
    back[1].do('place', { cell: 8 }); assert.equal(back[0].room.match.board[8], 1);
    back.forEach((u) => u.do('leave')); later.advance(T.save); assert.equal(disk.size, 0);
  }
  const old = run(new FakeClock()); old.log = () => {}; old.clock.advance(T.held * 3); disk.set('1', { at: 0, code: '1' }); old.restore([{ at: 0, code: '1' }, { at: old.clock.now(), code: '2', mode: 'x' }, { at: old.clock.now(), code: '3', mode: '2', seats: [{ p: { token: 't', id: 'i' } }, null] }]);
  old.clock.advance(T.save); assert.deepEqual([old.rooms.size, old.players.size, disk.size], [0, 0, 0]); // القديم والتالف يُحذفان
});
test('نظام الكلاسيكي الثنائي أونلاين: ثلاثة على خط تنهي الجولة، ونوعه في الإحصاءات مستقل', () => {
  const g = pair('x3'); g.a.do('start'); assert.deepEqual([g.a.room.kind, g.a.room.match.board.length], ['classic', 9]);
  const win = (x, y) => { for (const [p, c] of [[x, 0], [y, 3], [x, 1], [y, 4], [x, 2]]) p.do('place', { cell: c }); };
  win(g.a, g.b); assert.deepEqual([g.a.room.match.phase, g.a.room.match.totals], ['roundEnd', [1, 0]]);
  g.clock.advance(T.nextRound); win(g.b, g.a); g.clock.advance(T.nextRound); win(g.a, g.b);
  assert.deepEqual([g.b.room.phase, g.b.room.match.totals], ['over', [2, 1]]);
});
test('مغادرة لاعب أثناء اللعب لا توقف الباقي', () => {
  const g = pair(); g.a.do('start'); g.a.do('leave');
  assert.equal(g.b.room.host, 1);
  g.clock.advance(1000); assert.equal(g.b.room.match.turn, 1);
});
test('الغرفة تُحذف حين يغادر الجميع أو ينقطعون طويلاً', () => {
  const g = pair(); g.a.do('leave'); g.b.do('leave'); assert.equal(g.lobby.rooms.size, 0);
  const h = pair(); h.a.do('start'); h.a.drop(); h.b.drop(); h.clock.advance(T.held + 1);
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

test('المضيف يختار الطقم، وكل لاعب رمزه، ولا يتكرر رمز', () => {
  const { a, b } = pair();
  b.do('theme', { theme: 'clubs' }); assert.equal(a.room.theme, 'classic');
  assert.deepEqual(a.room.seats.map((s) => s.em), ['X', 'O']);
  a.do('theme', { theme: 'clubs' }); assert.deepEqual(b.room.seats.map((s) => s.em), ['rma', 'juv']);
  b.do('emblem', { em: 'rma' }); assert.equal(b.last.code, 'taken');
  b.do('emblem', { em: 'bar' }); assert.equal(a.room.seats[1].em, 'bar');
  b.do('emblem', { em: 'liv', seat: 0 }); b.do('emblem', { em: 'us' }); b.do('emblem', { em: '__proto__' });
  assert.deepEqual(a.room.seats.map((s) => s.em), ['rma', 'bar']);
  a.do('start'); b.do('emblem', { em: 'liv' }); assert.equal(a.room.seats[1].em, 'bar');
  assert.equal(b.p.room.tables[0].session.seats[1].em, 'bar');
});
test('الرمز ينتقل مع اللاعب، والمضيف يختار رموز الروبوتات', () => {
  const { a, b } = pair('4t');
  a.do('theme', { theme: 'nations' }); b.do('emblem', { em: 'iq' }); b.do('sit', { seat: 3 });
  assert.equal(a.room.seats[3].em, 'iq');
  a.do('bot', { seat: 1, level: 2 }); a.do('emblem', { em: 'jp', seat: 1 }); a.do('bot', { seat: 1, level: 3 });
  assert.equal(a.room.seats[1].em, 'jp');
  b.do('emblem', { em: 'fr', seat: 1 }); assert.equal(a.room.seats[1].em, 'jp');
  a.do('theme', { theme: 'classic' }); assert.deepEqual(a.room.seats.map((s) => s.em), ['X', 'O', 'Y', 'Z']);
});
test('الغرف العامة تظهر في القائمة ما دام فيها مقعد', () => {
  const { a, b, user } = pair('3'), c = user('زائر');
  const list = () => { c.do('rooms'); return c.last.list; };
  assert.deepEqual(list(), []);
  b.do('open', { open: true }); assert.deepEqual(list(), []);
  a.do('open', { open: true });
  assert.deepEqual(list(), [{ code: a.room.code, host: 'علي', mode: '3', theme: 'classic', taken: 2, seats: 3 }]);
  c.do('join', { code: a.room.code }); assert.equal(c.room.you, 2);
  b.do('rooms'); assert.deepEqual(b.last.list, []);
});
test('دوري الثلاثة أونلاين: مباراة واحدة كل مرة والثالث يشاهد، حتى التتويج', () => {
  const e = setup(), us = ['a', 'b', 'c'].map((n) => e.user(n));
  us[0].do('create', { mode: 'league3', theme: 'clubs' }); us.slice(1).forEach((u) => u.do('join', { code: us[0].room.code }));
  us[0].do('start');
  const room = us[0].p.room;
  assert.deepEqual([room.tables.length, us[2].room.you], [1, -1]);
  let seen = 0;
  for (let i = 0; i < 4000 && room.phase !== 'over'; i++) {
    const t = room.tables.find((x) => !x.done);
    if (!t || t.session.state.phase !== 'play') { e.clock.advance(1000); continue; }
    assert.equal(room.tables.length, 1);
    us[t.seats[t.session.state.turn]].do('place', { cell: t.session.state.board.indexOf(null) }); seen++;
  }
  assert.equal(room.phase, 'over'); assert.ok(seen >= 8 * 25);
  assert.equal(us[1].room.league.matches.filter((m) => m.score).length, 6);
  assert.deepEqual(us[1].room.league.players.map((p) => p.em), ['rma', 'juv', 'bar']);
});
test('الغرف تعمل خارج الخادم: لا تستورد شيئاً من Node (docs/nearby.md)', () => {
  const seen = new Set(), walk = (u) => {
    if (seen.has(u.href)) return; seen.add(u.href);
    const s = readFileSync(u, 'utf8'); assert.doesNotMatch(s, /\bprocess\./, u.pathname);
    for (const [, dep] of s.matchAll(/^(?:import|export)[^'\n]*from '([^']+)'/gm)) { assert.match(dep, /^\./, `${u.pathname}: ${dep}`); walk(new URL(dep, u)); }
  };
  for (const f of ['../server/rooms.js', '../server/conn.js']) walk(new URL(f, import.meta.url));
  assert.ok(seen.size >= 7);
});

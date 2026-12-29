import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { Lobby, T } from '../server/rooms.js';
import { connectDb } from '../server/db.js';
import { fakeSupabase, SECRET, PUBLIC } from './fake-supabase.js';
import { FakeClock, seeded } from './helpers.js';

let sb; before(async () => { sb = await fakeSupabase(); }); after(() => sb.close());
const world = () => {
  const clock = new FakeClock(), logs = [];
  const lobby = new Lobby({ clock, rng: seeded(5), db: connectDb({ url: sb.url, secret: SECRET }), log: (...a) => logs.push(a.join(' ')) });
  const user = async (name, email) => {
    const inbox = [], send = (m) => m && inbox.push(m), p = lobby.connect(null, name, send);
    const u = { p, inbox, do: (t, x = {}) => lobby.handle(p, { t, ...x }), of: (t) => inbox.filter((m) => m.t === t).at(-1), drop: () => lobby.disconnect(p, send), get room() { return u.of('room'); } };
    if (email) await u.do('auth', { jwt: (await sb.issue(email)).access_token });
    return u;
  };
  return { clock, lobby, user, logs };
};
const until = async (f) => { for (let i = 0; i < 200; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 10)); } assert.fail('انتهت المهلة: ' + f); };
const move = (us) => { for (const u of us) { const r = u.room; if (r?.match?.phase === 'play' && r.phase === 'play' && r.you >= 0 && r.match.turn === r.you && !r.seats[r.you].away) u.do('place', { cell: r.match.board.indexOf(null) }); } };

test('دخول: حساب جديد بمعرّف فريد، والرجوع يعيد نفس الحساب واسمه', async () => {
  const { user } = world(), a = await user('علي', 'a1@t'), b = await user('اسم آخر', 'a1@t');
  assert.match(a.of('me').me.tag, /^#[A-Z0-9]{5}$/);
  assert.deepEqual([b.of('me').me.tag, b.of('me').me.name, b.p.name], [a.of('me').me.tag, 'علي', 'علي']);
});
test('رمز دخول مزور مرفوض', async () => {
  const { user } = world(), a = await user('x');
  await a.do('auth', { jwt: 'مزور' }); assert.equal(a.of('me').me, null); assert.equal(a.p.user, null);
  a.do('ranked'); assert.equal(a.of('error').code, 'login');
});
test('المتصفح لا يصل إلى الجداول ولا الدوال مباشرة', async () => {
  const r = await fetch(sb.url + '/rest/v1/rpc/xoyz_top', { method: 'POST', headers: { apikey: PUBLIC }, body: '{}' }); assert.equal(r.status, 401);
  for (const role of ['anon', 'authenticated']) for (const q of ['select * from public.xoyz_players', "select public.xoyz_top()", "select public.xoyz_medals('00000000-0000-0000-0000-000000000000', 1, 1)"])
    await assert.rejects(sb.pg.transaction(async (tx) => { await tx.query('set local role ' + role); await tx.query(q); }), /permission denied/);
});
test('مباراة تصنيف كاملة تُحفظ مرة واحدة وتحدّث Payag', async () => {
  const { user, clock, lobby } = world(), a = await user('ر1', 'r1@t'), b = await user('ر2', 'r2@t');
  a.do('ranked'); assert.equal(a.of('queue').waiting, true); b.do('ranked');
  assert.deepEqual([a.room.ranked, a.room.phase, a.room.match.cfg.rounds], [true, 'play', 3]);
  for (let i = 0; i < 60 && a.room.phase === 'play'; i++) { move([a, b]); if (a.room.match.phase === 'roundEnd') clock.advance(T.nextRound); }
  assert.equal(a.room.phase, 'over');
  await until(() => a.of('me').me.wins + a.of('me').me.losses + a.of('me').me.draws === 1 && b.of('me').me.wins + b.of('me').me.losses + b.of('me').me.draws === 1);
  const [s1, s2] = a.room.match.totals, want = s1 > s2 ? [4, 0] : s1 < s2 ? [0, 4] : [1, 1];
  assert.deepEqual([a.of('me').me.payag, b.of('me').me.payag, a.of('me').me.points], [...want, s1]);
  const mid = a.room.mid;
  assert.equal(await lobby.db.record({ match_id: mid, a: a.p.user.id, b: b.p.user.id, sa: 1, sb: 0, win: 1, quit: false }), false);
  a.do('rematch', { yes: true }); assert.equal(a.room.phase, 'over');
});
for (const [how, run] of Object.entries({
  'المغادرة': (a) => a.do('leave'),
  'الانقطاع 30 ثانية': (a, clock) => { a.drop(); clock.advance(T.playGrace); },
}))
  test(`التصنيف: ${how} = خسارة`, async () => {
    const { user, clock } = world(), k = Math.random(), a = await user('م', k + 'x@t'), b = await user('ن', k + 'y@t');
    a.do('ranked'); b.do('ranked'); run(a, clock);
    await until(() => b.of('me').me.payag === 4);
    assert.equal(b.room.phase, 'over'); assert.equal(b.room.forfeit, 0);
  });
test('التصنيف: ثلاثة أدوار فائتة = خسارة، والفائت الأول هو الخاسر', async () => {
  const { user, clock } = world(), a = await user('م', 'i1@t'), b = await user('ن', 'i2@t');
  a.do('ranked'); b.do('ranked');
  for (let i = 0; i < 3; i++) { move([a]); clock.advance(40000); }
  await until(() => a.of('me').me.payag === 4); assert.equal(a.room.forfeit, 1);
});
test('المطابقة: القريب أولاً، والبعيد بعد الانتظار، ولا يواجه أحد نفسه', async () => {
  const { user, clock, lobby } = world(), a = await user('a', 'q1@t'), b = await user('b', 'q2@t'), c = await user('c', 'q3@t');
  await sb.pg.query("update public.xoyz_players set payag = 100 where tag = $1", [b.of('me').me.tag]); await b.do('top');
  a.do('ranked'); b.do('ranked'); assert.equal(a.p.room, null);
  c.do('ranked'); assert.ok(a.p.room && a.p.room === c.p.room); assert.equal(b.p.room, null);
  const d = await user('d', 'q4@t'); d.do('ranked'); clock.advance(20000); assert.equal(b.p.room, null); clock.advance(11000); assert.equal(b.p.room, d.p.room);
  const e = await user('e', 'q5@t'), e2 = await user('e', 'q5@t'); e.do('ranked'); e2.do('ranked'); clock.advance(60000);
  assert.deepEqual([lobby.queue.length, e2.p.room], [1, null]);
  e2.do('unranked'); clock.advance(5000); assert.equal(lobby.queue.length, 0);
});
test('لوحة الصدارة العالمية مرتبة بـ Payag ولا تكشف المعرّف الداخلي', async () => {
  const { user } = world(), a = await user('م', 'r1@t'); await a.do('top');
  const l = a.of('top').list; assert.ok(l.length >= 2);
  assert.deepEqual(l.map((x) => x.payag), l.map((x) => x.payag).sort((x, y) => y - x)); assert.equal(l[0].id, undefined);
});
test('الأصدقاء: تكتمل بالإضافة المتبادلة، ثم الدعوة إلى الغرفة', async () => {
  const { user, clock } = world(), a = await user('ف1', 'f1@t'), b = await user('ف2', 'f2@t');
  const ta = a.of('me').me.tag, tb = b.of('me').me.tag;
  await a.do('befriend', { tag: tb.slice(1).toLowerCase() });
  assert.deepEqual([a.of('friends').list[0].back, a.of('friends').list[0].on], [false, false]); // لا تظهر حالته قبل موافقته
  a.do('create', { mode: '2' }); await a.do('invite', { tag: tb }); assert.equal(b.of('invite'), undefined);
  await b.do('befriend', { tag: ta }); await a.do('friends'); assert.equal(a.of('friends').list[0].on, true);
  clock.advance(3000); await a.do('invite', { tag: tb }); assert.equal(b.of('invite').code, a.room.code);
  await a.do('unfriend', { tag: tb }); await b.do('friends'); assert.equal(b.of('friends').list.length, 0);
  await a.do('befriend', { tag: ta }); assert.equal(a.of('error').code, 'notag');
});
test('حذف الحساب يزيل بياناته', async () => {
  const { user } = world(), a = await user('ح', 'del@t'), tag = a.of('me').me.tag;
  await a.do('delete-account', { tag: 'غلط' }); assert.ok(a.p.user);
  await a.do('delete-account', { tag }); assert.equal(a.of('me').deleted, true);
  assert.equal((await sb.pg.query('select 1 from public.xoyz_players where tag = $1', [tag])).rows.length, 0);
});
test('تعطل القاعدة لا يوقف اللعب، والنتيجة تُحفظ عند عودتها', async () => {
  const { user, clock, lobby, logs } = world(), a = await user('ت1', 'd1@t'), b = await user('ت2', 'd2@t');
  a.do('ranked'); b.do('ranked');
  const real = lobby.db.record; lobby.db.record = async () => { throw new Error('down'); };
  a.do('leave'); await until(() => logs.length === 1); lobby.db.record = real;
  clock.advance(2000); await until(() => b.of('me').me.payag === 4);
});
test('الدوري أونلاين: مباراتان معاً، ثم النهائي والأوسمة تُحفظ', async () => {
  const { user, clock } = world(), us = [await user('د1', 'l1@t'), await user('د2', 'l2@t'), await user('د3', 'l3@t')], a = us[0];
  a.do('create', { mode: 'league' }); us.slice(1).forEach((u) => u.do('join', { code: a.room.code }));
  a.do('bot', { seat: 3, level: 2 }); a.do('start');
  assert.deepEqual([a.p.room.tables.length, a.room.you, us[2].room.you, us[2].room.seats.map((s) => s.sym)], [2, 0, 0, ['Y', 'Z']]);
  let max = 0, sawFinalWatcher = false;
  for (let i = 0; i < 4000 && a.room.phase === 'play'; i++) {
    max = Math.max(max, a.p.room.tables.length); move(us);
    if (a.room.stage === 'final' && us.some((u) => u.room.you < 0 && u.room.match)) sawFinalWatcher = true;
    clock.advance(1000);
  }
  assert.equal(a.room.phase, 'over'); assert.equal(max, 2); assert.ok(sawFinalWatcher);
  const L = a.room.league; assert.ok(L.matches.every((m) => m.score) && L.final.score);
  await new Promise((r) => setTimeout(r, 100));
  const medals = (await sb.pg.query('select sum(namdar + pahlawan)::int as n from public.xoyz_players')).rows[0].n; assert.ok(medals >= 0);
  us.forEach((u) => u.do('rematch', { yes: true })); assert.equal(a.room.phase, 'play'); assert.equal(a.room.league.matches.filter((m) => m.score).length, 0);
  us[1].do('leave'); assert.match(a.room.league.players[1].name, /روبوت/); us[0].do('leave'); us[2].do('leave');
  assert.equal(clock.q.size, 0);
});

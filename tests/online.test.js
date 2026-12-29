import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Lobby, T } from '../server/rooms.js';
import { connectDb } from '../server/db.js';
import { fakeSupabase, SECRET, PUBLIC } from './fake-supabase.js';
import { FakeClock, seeded } from './helpers.js';
import { makeHandler } from '../supabase/functions/xoyz/handler.js';
import { tally, sum } from '../public/play/shared/stats.js';
import * as League from '../public/play/shared/league.js';
import { loginEmail } from '../public/play/shared/login.js';

let sb; before(async () => { sb = await fakeSupabase(); }); after(() => sb.close());
const world = () => {
  const clock = new FakeClock(), logs = [];
  const lobby = new Lobby({ clock, rng: seeded(5), db: connectDb({ url: sb.url, publicKey: PUBLIC, secret: SECRET }), log: (...a) => logs.push(a.join(' ')) });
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
  assert.match(a.of('me').me.tag, /^[1-9]\d{7}$/);
  assert.deepEqual([b.of('me').me.tag, b.of('me').me.name, b.p.name], [a.of('me').me.tag, 'علي', 'علي']);
});
test('رمز دخول مزور مرفوض', async () => {
  const { user } = world(), a = await user('x');
  await a.do('auth', { jwt: 'مزور' }); assert.equal(a.of('me').me, null); assert.equal(a.p.user, null);
  a.do('ranked'); assert.equal(a.of('error').code, 'login');
});
test('حساب باسم وكلمة سر: إنشاء ودخول، والاسم محجوز مهما اختلفت لوحة المفاتيح', async () => {
  const { user, logs } = world(), a = await user('علي'), pass = 'سر-طويل-1';
  await a.do('signup', { name: 'أحمد ٧', pass }); assert.equal(a.of('signup').code, 'ok');
  await a.do('signup', { name: 'احمد 7', pass: 'xxxxxxx' }); assert.equal(a.of('signup').code, 'taken');
  for (const bad of [{ name: 'أ', pass }, { name: '<b>', pass }, { name: 'سليم', pass: '123' }, { name: 'سليم' }, { pass }]) { await a.do('signup', bad); assert.equal(a.of('signup').code, 'bad'); }
  const enter = async (name, password) => (await fetch(sb.url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: PUBLIC }, body: JSON.stringify({ email: await loginEmail(name), password }) }));
  assert.equal((await enter('احمد 7', 'غلط')).status, 400);
  await a.do('auth', { jwt: (await (await enter('آحمد 7', pass)).json()).access_token });
  assert.equal(a.of('me').me.name, 'علي'); assert.ok(!logs.join().includes(pass));
});
test('إنشاء الحسابات محدود: 10 في الساعة من شبكة واحدة', async () => {
  const { user, clock } = world(), tryOne = async (i, ip) => { const u = await user('x'); u.p.ip = ip; await u.do('signup', { name: 'لاعب' + i, pass: '123456' }); return u.of('signup').code; };
  assert.deepEqual(new Set(await Promise.all(Array.from({ length: 10 }, (_, i) => tryOne(i, 'A')))), new Set(['ok']));
  assert.equal(await tryOne(11, 'A'), 'slow'); assert.equal(await tryOne(12, 'B'), 'ok');
  clock.advance(3_600_001); assert.equal(await tryOne(13, 'A'), 'ok');
});
test('رمز الاسترجاع: كلمة سر جديدة بالرمز الصحيح وحده، وخمس محاولات خاطئة توقفه ساعة', async () => {
  const w = world(), enter = async (name, password) => (await fetch(sb.url + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: PUBLIC }, body: JSON.stringify({ email: await loginEmail(name), password }) }));
  const a = await w.user('نسيان'), name = 'نسيان 1';
  await a.do('signup', { name, pass: 'old-pass' }); await a.do('recovery'); assert.equal(a.of('error').code, 'login'); // قبل الدخول
  await a.do('auth', { jwt: (await (await enter(name, 'old-pass')).json()).access_token }); assert.equal(a.of('me').me.recovery, false);
  await a.do('recovery'); const { code } = a.of('recovery'); assert.match(code, /^([A-Z2-9]{4}-){2}[A-Z2-9]{4}$/); assert.equal(a.of('me').me.recovery, true);
  const kept = (await sb.pg.query('select hash from xoyz_recovery')).rows.map((r) => r.hash); assert.ok(kept.every((h) => !h.includes(code)));
  const b = await w.user('غريب'), tryIt = async (m) => { await b.do('recover', { name, code, pass: 'new-pass', ...m }); return b.of('recover').code; };
  assert.equal(await tryIt({ code: 'AAAA-AAAA-AAAA' }), 'bad'); assert.equal(await tryIt({ name: 'شخص آخر' }), 'bad'); assert.equal(await tryIt({ code: '123' }), 'bad'); assert.equal(await tryIt({ pass: '1' }), 'bad');
  assert.equal((await enter(name, 'old-pass')).status, 200);
  assert.equal(await tryIt({ code: code.toLowerCase().replaceAll('-', ' ') }), 'ok'); // بلا شرطات وبحروف صغيرة
  assert.equal((await enter(name, 'old-pass')).status, 400); assert.equal((await enter(name, 'new-pass')).status, 200);
  await a.do('recovery'); const next = a.of('recovery').code; assert.equal(await tryIt({}), 'bad'); // الرمز الجديد أبطل القديم
  for (let i = 0; i < 4; i++) assert.equal(await tryIt({ code: 'BBBB-BBBB-BBBB' }), 'bad');
  assert.equal(await tryIt({ code: next }), 'slow');
  await sb.pg.query("update xoyz_recovery set tried_at = now() - interval '61 minutes'"); assert.equal(await tryIt({ code: next, pass: 'third-pass' }), 'ok');
  // حساب Google ليست له كلمة سر
  const g = await w.user('جوجل'); await g.do('auth', { jwt: (await sb.issue('someone@gmail.test')).access_token }); await g.do('recovery'); assert.equal(g.of('error').code, 'bad'); assert.equal(g.of('recovery'), undefined);
});
test('دالة Supabase تقبل توقيع الخادم وحده', async () => {
  const pair = () => crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  let served = await pair(), good = served; const other = await pair();
  const real = globalThis.fetch, hit = [];
  const fetch = async (u, o) => { if (u !== 'https://game/api/key') return real(u, o); hit.push(1); return Response.json(await crypto.subtle.exportKey('jwk', served.publicKey)); };
  const h = makeHandler({ url: sb.url, secret: SECRET, keyUrl: 'https://game/api/key', fetch });
  const ask = async (k, op, args = {}, { time = Date.now(), tamper = '' } = {}) => {
    const body = JSON.stringify({ op, args }), sig = Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, new TextEncoder().encode(`${time}.${body}`))).toString('base64url');
    return h(new Request('https://f/', { method: 'POST', body: body + tamper, headers: { 'x-xoyz-time': String(time), 'x-xoyz-sig': sig } }));
  };
  const ok = await ask(good, 'top'); assert.equal(ok.status, 200); assert.ok(Array.isArray((await ok.json()).data));
  assert.equal((await ask(other, 'top')).status, 401);
  assert.equal((await ask(good, 'top', {}, { time: Date.now() - 200_000 })).status, 401);
  assert.equal((await ask(good, 'top', {}, { tamper: ' ' })).status, 401);
  assert.equal((await h(new Request('https://f/', { method: 'POST', body: '{"op":"top"}' }))).status, 401);
  assert.equal(hit.length, 1); // التوقيع الخطأ لا يُغرق خادم اللعبة بطلبات المفتاح
  for (const [op, args] of [['drop', {}], ['remove', { uid: '../x' }], ['rank', {}]]) assert.equal((await ask(good, op, args)).status, 502);
});
test('المتصفح لا يصل إلى الجداول ولا الدوال مباشرة', async () => {
  const r = await fetch(sb.url + '/rest/v1/rpc/xoyz_top', { method: 'POST', headers: { apikey: PUBLIC }, body: '{}' }); assert.equal(r.status, 401);
  for (const role of ['anon', 'authenticated']) for (const q of ['select * from public.xoyz_players', "select public.xoyz_top()", "select public.xoyz_tally('x', '[]')", 'select * from public.xoyz_stats'])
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
  await until(() => a.of('me').me.stats.ranked); assert.equal(a.of('me').me.stats.ranked.payag, want[0]);
  const mid = a.room.mid;
  assert.equal(await lobby.db.record({ match_id: mid, a: a.p.user.id, b: b.p.user.id, sa: 1, sb: 0, win: 1, quit: false }), false);
  a.do('rematch', { yes: true }); assert.equal(a.room.phase, 'over');
});
for (const [how, run] of Object.entries({
  'المغادرة': (a) => a.do('leave'),
  'الانقطاع أطول من المهلة': (a, clock) => { a.drop(); clock.advance(T.rankedGrace); },
  'الخروج دون عودة': (a, clock) => { a.do('out'); clock.advance(T.rankedGrace); },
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
const row = (o) => sum(o);
const playOut = (us, clock, a = us[0]) => { for (let i = 0; i < 200 && a.room.phase === 'play'; i++) { move(us); if (a.room.match.phase === 'roundEnd') clock.advance(T.nextRound); } };
test('الإحصاءات: لكل نوع لعب أرقامه، والمباراة لا تُحسب مرتين', async () => {
  const { user, clock, lobby } = world(), a = await user('س1', 's1@t'), b = await user('س2', 's2@t'), guest = await user('ضيف');
  a.do('create', { mode: '2' }); b.do('join', { code: a.room.code }); a.do('start'); assert.equal(a.room.kind, 'room'); playOut([a, b], clock);
  await until(() => a.of('me').me.stats.room && b.of('me').me.stats.room);
  const st = a.room.match, x = a.of('me').me.stats.room, y = b.of('me').me.stats.room;
  assert.deepEqual([x, y], [tally(st, 0), tally(st, 1)]); assert.equal(x.rounds, 3); assert.equal(x.payag, 4 * x.wins + x.draws);
  assert.equal(await lobby.db.tally(a.room.mid, [{ uid: a.p.user.id, kind: 'room', ...x }]), false);
  assert.equal(a.of('me').me.payag, 0); // رصيد التصنيف العالمي من مباريات التصنيف وحدها
  a.do('leave'); b.do('leave');
  a.do('create', { mode: '2', open: true }); guest.do('join', { code: a.room.code }); a.do('start'); assert.equal(guest.room.kind, 'public'); playOut([a, guest], clock);
  await until(() => a.of('me').me.stats.public); assert.equal(a.of('me').me.stats.room.matches, 1); assert.equal(guest.of('me'), undefined);
  a.do('leave'); a.do('create', { mode: '2' }); a.do('bot', { seat: 1, level: 1 }); a.do('start'); assert.equal(a.room.kind, 'bots');
  a.do('leave'); await new Promise((r) => setTimeout(r, 60)); assert.equal((await lobby.db.me(a.p.user.id)).stats.bots, undefined); // ترك روبوت ليس خسارة
});
test('الإحصاءات: من يغادر مباراة وفيها غيره يخسرها، ومن يبقى يكملها', async () => {
  const { user, clock } = world(), a = await user('غ1', 'w1@t'), b = await user('غ2', 'w2@t'), c = await user('غ3', 'w3@t');
  a.do('create', { mode: '3' }); b.do('join', { code: a.room.code }); c.do('join', { code: a.room.code }); a.do('start'); move([a]);
  b.do('leave'); await until(() => b.of('me').me.stats.room); assert.deepEqual([b.of('me').me.stats.room.losses, b.of('me').me.stats.room.rounds], [1, 0]);
  for (let i = 0; i < 400 && a.room.phase === 'play'; i++) { move([a, c]); clock.advance(700); if (a.room.match.phase === 'roundEnd') clock.advance(T.nextRound); }
  await until(() => a.of('me').me.stats.room && c.of('me').me.stats.room); assert.equal(a.of('me').me.stats.room.matches, 1);
});
test('أرقام اللعب على الجهاز: تُرسل مجاميع، وإعادتها لا تضاعفها، والتصنيف لا يُقبل من الجهاز', async () => {
  const { user } = world(), a = await user('ج', 'dev@t'), bots = row({ matches: 3, wins: 2, losses: 1, rounds: 9, rounds_won: 5, payag: 8 });
  for (const n of [1, 2]) { await a.do('sync', { device: 'Phone001', n, stats: { bots, ranked: bots } }); assert.equal(a.of('me').synced, n); assert.deepEqual(a.of('me').me.stats, { bots }); }
  await a.do('sync', { device: 'Phone002', n: 3, stats: { bots, device: bots } }); assert.deepEqual([a.of('me').me.stats.bots.wins, a.of('me').me.stats.device.wins, a.of('me').me.payag], [4, 2, 0]);
  for (const bad of [{ bots: { wins: -1 } }, { bots: { wins: 1.5 } }, { bots: { wins: 1e9 } }]) { await a.do('sync', { device: 'Phone001', n: 9, stats: bad }); assert.equal(a.of('error').code, 'bad'); }
  await a.do('sync', { device: "x'; drop", n: 9, stats: { bots } }); assert.notEqual(a.of('me').synced, 9);
  const b = await user('بلا'); await b.do('sync', { device: 'Phone001', n: 1, stats: { bots } }); assert.equal(b.of('error').code, 'login');
});
test('لوحة الصدارة العالمية مرتبة بـ Payag ولا تكشف المعرّف الداخلي', async () => {
  const { user } = world(), a = await user('م', 'r1@t'); await a.do('top');
  const l = a.of('top').list; assert.ok(l.length >= 2);
  assert.deepEqual(l.map((x) => x.payag), l.map((x) => x.payag).sort((x, y) => y - x)); assert.equal(l[0].id, undefined);
});
test('الأصدقاء: تكتمل بالإضافة المتبادلة، ويصل الطلب والقبول فوراً', async () => {
  const { user } = world(), a = await user('ف1', 'f1@t'), b = await user('ف2', 'f2@t');
  const ta = a.of('me').me.tag, tb = b.of('me').me.tag;
  await a.do('befriend', { tag: tb });
  assert.deepEqual([a.of('friends').list[0].back, a.of('friends').list[0].on, a.of('friends').list[0].id], [false, false, undefined]); // لا تظهر حالته قبل موافقته
  assert.deepEqual([b.of('asked').name, b.of('asked').pals, b.of('unread').n, b.of('friends').list[0].back], ['ف1', false, 1, true]);
  await b.do('befriend', { tag: ta }); assert.deepEqual([a.of('asked').pals, a.of('friends').list[0].on, b.of('unread').n], [true, true, 0]);
  await a.do('unfriend', { tag: tb }); await b.do('friends'); assert.equal(b.of('friends').list.length, 0);
  for (const tag of [ta, '#XZ892', '00000000', 5, null, [tb]]) { a.inbox.length = 0; await a.do('befriend', { tag }); assert.equal(a.of('error').code, 'notag'); }
});
test('البحث بالمعرّف: بطاقة لاعب بلا بيانات خاصة، ولا يظهر اتصاله لغير صديق', async () => {
  const { user } = world(), a = await user('ب1', 'find1@t'), b = await user('ب2', 'find2@t'), guest = await user('ضيف');
  await a.do('find', { tag: b.of('me').me.tag });
  assert.deepEqual(a.of('player').player, { tag: b.of('me').me.tag, name: 'ب2', payag: 0, rank: null, matches: 0, wins: 0, mine: false, back: false, blocked: false, on: false });
  await a.do('find', { tag: a.of('me').me.tag }); assert.equal(a.of('error').code, 'notag');
  for (const [t, x] of [['find', {}], ['dm', { text: 'x' }], ['talk', {}], ['invite', {}], ['block', { on: true }]]) { guest.inbox.length = 0; await guest.do(t, { tag: b.of('me').me.tag, ...x }); assert.equal(guest.of('error').code, 'login', t); }
});
test('الرسائل: تصل فوراً وتنتظر الغائب، وغير الصديق يرسل 3 حتى يُرد عليه', async () => {
  const { user, clock } = world(), a = await user('ر1', 'm1@t'), b = await user('ر2', 'm2@t'), b2 = await user('ر2', 'm2@t');
  const ta = a.of('me').me.tag, tb = b.of('me').me.tag, say = (u, tag, text) => u.do('dm', { tag, text });
  await say(a, tb, '  سلام\u202e\nمی\u200cخواهم <b>  ');
  for (const u of [b, b2]) assert.deepEqual([u.of('dm').tag, u.of('dm').name, u.of('dm').msg.body, u.of('dm').msg.mine, u.of('unread').n], [ta, 'ر1', 'سلام می\u200cخواهم <b>', false, 1]);
  assert.deepEqual([a.of('dm').tag, a.of('dm').msg.mine], [tb, true]);
  await say(a, tb, '   '); assert.equal(b.inbox.filter((m) => m.t === 'dm').length, 1);
  await say(a, tb, '😀'.repeat(400)); assert.equal([...b.of('dm').msg.body].length, 300);
  a.do('create', { mode: '2' }); await a.do('invite', { tag: tb }); // الدعوة رسالة ثالثة، وتصل لغير صديق
  assert.deepEqual([b.of('invite').code, b.of('invite').tag, b.of('dm').msg.room, a.of('invited').on], [a.room.code, ta, a.room.code, null]);
  await say(a, tb, 'رابعة'); assert.equal(a.of('error').code, 'wait');
  await b.do('talk', { tag: ta }); assert.deepEqual([b.of('talk').list.length, b.of('talk').list[0].mine, b.of('talk').player.name, b2.of('unread').n], [3, false, 'ر1', 0]);
  await say(b, ta, 'أهلاً'); await say(a, tb, 'رابعة'); assert.equal(b.of('dm').msg.body, 'رابعة');
  await b.do('seen', { tag: ta }); assert.equal(b.of('unread').n, 0);
  b.drop(); b2.drop(); await say(a, tb, 'وأنت غائب'); clock.advance(3000); await a.do('invite', { tag: tb }); assert.equal(a.of('invited').on, null);
  const back = await user('ر2', 'm2@t'); assert.equal(back.of('me').me.unread, 2); await back.do('friends');
  assert.deepEqual([back.of('friends').list[0].tag, back.of('friends').list[0].unread, back.of('friends').list[0].room], [ta, 2, a.room.code]);
  await back.do('friends', { seen: ta }); assert.deepEqual([back.of('friends').list[0].unread, back.of('unread').n], [0, 0]);
});
test('الحظر: ينهي الصداقة ويمنع الرسائل والدعوات والطلبات، ورفعه يعيدها', async () => {
  const { user } = world(), a = await user('ح1', 'k1@t'), b = await user('ح2', 'k2@t'), ta = a.of('me').me.tag, tb = b.of('me').me.tag;
  await a.do('befriend', { tag: tb }); await b.do('befriend', { tag: ta }); await a.do('dm', { tag: tb, text: 'x' });
  await b.do('block', { tag: ta, on: true }); assert.deepEqual([b.of('friends').list[0].blocked, b.of('friends').list[0].mine, b.of('unread').n], [true, false, 0]);
  b.inbox.length = 0; await a.do('dm', { tag: tb, text: 'y' }); assert.equal(a.of('error').code, 'blocked');
  a.do('create', { mode: '2' }); await a.do('invite', { tag: tb }); await a.do('befriend', { tag: tb }); assert.deepEqual(b.inbox, []);
  await b.do('friends'); assert.equal(b.of('unread').n, 0);
  await b.do('block', { tag: ta, on: false }); await a.do('dm', { tag: tb, text: 'z' }); assert.equal(b.of('dm').msg.body, 'z');
});
test('المعرّفات القديمة تصير أرقاماً مرة واحدة، والقديم من الرسائل يُحذف', async () => {
  const { user } = world(), a = await user('ق1', 'old1@t'), b = await user('ق2', 'old2@t'), id = a.p.user.id, sql = readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8');
  await sb.pg.exec("alter table xoyz_players drop constraint xoyz_players_tag_digits; alter table xoyz_players add constraint xoyz_players_tag_check check (true)");
  await sb.pg.query("update xoyz_players set tag = '#HDX9C', payag = 7 where id = $1", [id]);
  const others = async () => (await sb.pg.query('select id, tag from xoyz_players where id <> $1 order by id', [id])).rows, before = await others();
  await sb.pg.exec(sql); const read = async () => (await sb.pg.query('select tag, payag from xoyz_players where id = $1', [id])).rows[0], now = await read();
  assert.match(now.tag, /^[1-9]\d{7}$/); assert.equal(now.payag, 7); assert.deepEqual(await others(), before);
  await sb.pg.exec(sql); assert.deepEqual(await read(), now);
  await a.do('dm', { tag: b.of('me').me.tag, text: 'قديمة' }); await sb.pg.exec("update xoyz_messages set at = now() - interval '91 days' where body = 'قديمة'");
  await b.do('dm', { tag: now.tag, text: 'جديدة' }); await b.do('talk', { tag: now.tag }); assert.deepEqual(b.of('talk').list.map((m) => m.body), ['جديدة']);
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
  const played = (i) => [...L.matches, ...L.playoffs, L.final].filter((m) => m.p.includes(i)), league = (u) => u.of('me').me.stats.league;
  await until(() => us.every((u, i) => league(u)?.matches === played(i).length));
  const a2 = League.awards(L), { rows } = League.table(L);
  await until(() => us.every((u, i) => league(u).namdar === +a2.namdar.includes(i) && league(u).pahlawan === +a2.pahlawan.includes(i)));
  us.forEach((u, i) => { // المجموعات وحدها تمنح Payag، والأهداف والمباريات كلها محسوبة
    assert.equal(league(u).payag, rows.find((r) => r.id === i).payag);
    assert.equal(league(u).goals, played(i).reduce((n, m) => n + m.score[m.p.indexOf(i)], 0));
    assert.deepEqual(Object.keys(u.of('me').me.stats), ['league']);
  });
  us.forEach((u) => u.do('rematch', { yes: true })); assert.equal(a.room.phase, 'play'); assert.equal(a.room.league.matches.filter((m) => m.score).length, 0);
  us[1].do('leave'); assert.match(a.room.league.players[1].name, /روبوت/); us[0].do('leave'); us[2].do('leave');
  assert.equal(clock.q.size, 0);
});

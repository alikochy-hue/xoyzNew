// اختبار المتصفح الكامل: node tests/e2e.mjs [مجلد اللقطات]
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from '../server/index.js';
import { T } from '../server/rooms.js';
import { fakeSupabase, SECRET, PUBLIC } from './fake-supabase.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2];

Object.assign(T, { nextRound: 1500, hold: 900, wave: 1200 }); // مهل أقصر لتسريع الاختبار
const sb = await fakeSupabase();
// CF=1 يشغّل نفس السيناريوهات على خادم Cloudflare المحلي (wrangler dev)
let base, stop, live;
if (process.env.CF) {
  const port = 8700 + Math.floor(Math.random() * 200);
  base = `http://localhost:${port}`;
  sb.useEdge(base + '/api/key'); // نفس دالة Supabase المنشورة، وتطلب المفتاح من الخادم المحلي
  const dev = spawn('node_modules/.bin/wrangler', ['dev', '--port', port, '--inspector-port', port + 300, '--persist-to', `.wrangler/e2e-${port}`, '--var', `SUPABASE_URL:${sb.url}`, '--var', `SUPABASE_PUBLISHABLE_KEY:${PUBLIC}`],
    { env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: process.env.DEBUG ? 'inherit' : 'ignore' });
  stop = () => dev.kill();
  for (let i = 0; i < 60; i++) { if (await fetch(base + '/health').then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 500)); }
} else {
  const { server, wss } = createServer({ aiDelay: 60, supabase: { url: sb.url, publicKey: PUBLIC, secret: SECRET } });
  await new Promise((r) => server.listen(0, r));
  base = `http://localhost:${server.address().port}`;
  live = () => [...wss.clients];
  stop = () => { wss.clients.forEach((c) => c.terminate()); server.close(); };
}
const video = `${mkdtempSync(join(tmpdir(), 'xoyz-'))}/qr.y4m`; // كاميرا وهمية تعرض رمز QR
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`] });
const errors = [];
const device = async (w, h, opts = {}) => {
  const { first, ...ctx } = opts; // first: أول فتح للعبة على هذا الجهاز
  const c = await browser.newContext({ viewport: { width: w, height: h }, locale: 'ar', serviceWorkers: 'block', bypassCSP: !!process.env.CF, ...ctx });
  if (!opts.first) await c.addInitScript((lang) => { localStorage.xoyz_prefs ??= JSON.stringify({ lang, picked: true }); }, (opts.locale ?? 'ar').slice(0, 2)); // من اختار لغته سابقاً
  const p = await c.newPage(); p.setDefaultTimeout(8000);
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => m.type() === 'error' && !errors.expect?.test(m.text()) && !(c.offline && /ERR_(INTERNET_DISCONNECTED|FAILED)/.test(m.text())) && errors.push(m.text()));
  p.on('requestfailed', (r) => process.env.DEBUG && console.log('فشل', r.method(), r.url().slice(0, 120), r.failure()?.errorText));
  return p;
};
const shot = async (p, name) => { if (out) { await p.waitForTimeout(500); await p.screenshot({ path: `${out}/${name}.png` }); } };
const act = (p, a) => p.locator(`[data-a="${a}"]`).first().click();
const SIZES = [[360, 640], [640, 360], [390, 844], [844, 390], [768, 1366], [1366, 768], [1080, 1920], [1920, 1080]];

// يلعب الجميع أول خانة فارغة حتى تظهر شاشة النهاية
const finish = async (ps, stop, each) => {
  const end = Date.now() + (process.env.CF ? 280000 : 55000); // المُهل هناك حقيقية
  while (Date.now() < end && !(await stop.count())) {
    for (const p of ps) await p.evaluate(() => document.querySelector('.board.ready .cell[data-s=""]')?.click());
    await each?.(); await ps[0].waitForTimeout(20);
  }
  await stop.waitFor();
};
const parts = {
  async 'اللوحة والأزرار كاملة على كل المقاسات'() {
    const p = await device(390, 844);
    for (const [mode, big] of [['x3'], ['2'], ['3'], ['4t', '4tb']]) {
      await p.setViewportSize({ width: 390, height: 844 });
      await p.goto(base + '/play/'); if (mode !== 'x3') await p.locator('dialog [data-a=saved-drop]').click(); await act(p, 'local');
      for (const m of [mode, big]) if (m) await p.locator(`[data-a="mode"][data-v="${m}"]`).first().click(); await act(p, 'start-local');
      for (const c of [0, 1]) { await p.locator('.cell[data-s=""]').nth(c).click().catch(() => {}); await p.waitForTimeout(900); }
      for (const [w, h] of SIZES) {
        await p.setViewportSize({ width: w, height: h });
        const bad = await p.evaluate(() => {
          const all = [...document.querySelectorAll('.gbar button,.timer,.card,.team,.cell,.status')], bad = [];
          for (const e of all) { const r = e.getBoundingClientRect(); if (r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5 || !r.width) bad.push(e.className + ' ' + JSON.stringify(r)); }
          for (const c of document.querySelectorAll('.card')) for (const k of c.querySelectorAll('.rs,.ts')) if (k.getBoundingClientRect().right > c.getBoundingClientRect().right + 1 || k.getBoundingClientRect().bottom > c.getBoundingClientRect().bottom + 1 || k.scrollWidth > k.clientWidth + 1) bad.push('card overflow ' + k.className);
          const t = document.querySelector('.timer').getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(document.querySelector('.gtitle b'));
          const x = g.getBoundingClientRect(), u = [...document.querySelectorAll('.gbar button')].at(-1).getBoundingClientRect(); if (x.left < t.right || x.right > u.left) bad.push('title overlap');
          const a = document.getElementById('app'); if (a.scrollHeight > a.clientHeight + 1) bad.push('scroll');
          const cell = document.querySelector('.cell').getBoundingClientRect().width; if (cell < 38) bad.push('cell ' + cell);
          return bad;
        });
        assert.deepEqual(bad, [], `${mode} ${w}x${h}`);
        await shot(p, `game-${mode}-${w}x${h}`);
      }
      assert.equal(await p.locator('.teams').count(), mode === '4t' ? 1 : 0);
      assert.equal(await p.getByText('من 12').count(), 0);
    }
  },
  async 'لعبة محلية: تسجيل وتراجع وإيقاف وحفظ ونتيجة'() {
    const p = await device(390, 844);
    await p.goto(base + '/play/'); await shot(p, 'home');
    await act(p, 'local'); await p.locator('#b1').selectOption('0'); await shot(p, 'setup'); await act(p, 'start-local');
    const put = (i) => p.locator('.cell').nth(i).click();
    for (const i of [0, 5, 1, 6, 2]) await put(i);
    const score = (i) => p.locator('.card .rs b').nth(i).textContent();
    assert.equal(await score(0), '2');
    await put(10); await put(3); assert.equal(await score(0), '6');
    await put(11); await put(4); assert.equal(await score(0), '13');
    assert.ok(await p.locator('.five').isVisible()); await p.waitForTimeout(350); await shot(p, 'five');
    await act(p, 'undo'); assert.equal(await score(0), '6');
    await act(p, 'pause'); assert.ok(await p.locator('.cover').isVisible()); await shot(p, 'pause'); await act(p, 'resume');
    await act(p, 'menu'); await shot(p, 'menu'); await act(p, 'm-round'); await act(p, 'close'); assert.equal(await score(0), '6'); // إلغاء
    await p.reload(); await p.locator('dialog [data-a=continue]').waitFor(); await shot(p, 'saved'); await p.locator('dialog [data-a=continue]').click(); assert.equal(await score(0), '6');
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 25; k++) { const c = p.locator('.cell[data-s=""]'); if (!(await c.count())) break; await c.first().click(); }
      if (r < 2) { await p.locator('.sheet').waitFor(); await p.waitForTimeout(900); await shot(p, 'round-end'); await act(p, 'next-round'); }
      if (!r) { await put(0); await act(p, 'menu'); await act(p, 'm-round'); await act(p, 'yes'); assert.equal(await p.locator('.cell[data-s=""]').count(), 25); }
    }
    await p.locator('.podium').waitFor(); await shot(p, 'result');
    await act(p, 'home'); await act(p, 'ranks'); await p.locator('[data-a=tab][data-v=local]').click(); assert.equal(await p.locator('.ranks li').count(), 2); await shot(p, 'ranks');
    const [mine] = await p.evaluate(() => Object.values(JSON.parse(localStorage.xoyz_stats))); // خصم بشري على نفس الجهاز
    assert.deepEqual([Object.keys(mine.kinds), mine.kinds.device.matches, mine.kinds.device.rounds], [['device'], 1, 3]);
    await act(p, 'home'); await act(p, 'profile'); await p.locator('.plays summary').click(); await shot(p, 'profile-guest');
    assert.equal(await p.locator('.plays details').count(), 1); assert.equal(await p.locator('.plays .none').count(), 7);
  },
  async 'الكلاسيكي 3×3: جولات ونتيجة، ثم إلغاء مباراة محفوظة'() {
    const p = await device(390, 844), put = (i) => p.locator('.cell').nth(i).click();
    await p.goto(base + '/play/'); await act(p, 'local'); await p.locator('[data-a=mode][data-v=x3]').click(); await p.locator('#b1').selectOption('0'); assert.equal(await p.locator('.seat').count(), 2); await shot(p, 'classic-setup'); await act(p, 'start-local');
    assert.equal(await p.locator('.cell').count(), 9); await put(4); await put(0); await shot(p, 'classic-game'); for (const c of [2, 1, 6]) await put(c);
    await p.locator('.sheet').waitFor(); assert.equal(await p.locator('.cell.scored').count(), 3); await p.waitForTimeout(900); await shot(p, 'classic-round'); await act(p, 'next-round');
    for (const c of [3, 0, 4, 1, 8, 2]) await put(c); // اللاعب الثاني يبدأ ويخسر: 2-0 تحسم المباراة
    await p.locator('.podium').waitFor(); assert.deepEqual(await p.locator('.podium b').allInnerTexts().then((l) => l.map((t) => t.match(/\d/)[0])), ['2', '0']); await shot(p, 'classic-result');
    assert.deepEqual(await p.evaluate(() => { const k = JSON.parse(localStorage.xoyz_stats)[''].kinds; return [Object.keys(k), k.classic.wins, k.classic.goals]; }), [['classic'], 1, 0]);
    await act(p, 'local'); await act(p, 'start-local'); await put(3); await act(p, 'menu'); await act(p, 'm-home'); await act(p, 'yes'); await p.locator('.held').waitFor(); await shot(p, 'home-held');
    await p.reload(); await p.locator('dialog [data-a=saved-drop]').click(); await p.locator('.held').waitFor({ state: 'detached' }); await p.reload(); await p.locator('.home').waitFor(); assert.equal(await p.locator('dialog[open]').count(), 0);
  },
  async 'الخروج والانقطاع: المباراة محفوظة، ويختار الإكمال أو الإلغاء'() {
    const a = await device(390, 844), b = await device(360, 640), seen = (p, i, s) => p.locator('.cell').nth(i).and(p.locator(`[data-s=${s}]`)).waitFor(), turn = (p, i) => p.locator('.board.ready .cell').nth(i).click();
    await a.goto(base + '/play/'); await act(a, 'online'); await a.fill('#oname', 'علي'); await act(a, 'create'); await a.locator('.code b').waitFor();
    await a.locator('[data-a=rmode][data-v=x3]').click(); await shot(a, 'classic-lobby'); const code = (await a.locator('.code b').textContent()).trim();
    await b.goto(`${base}/play/?room=${code}`); await b.fill('#oname', 'سارة'); await b.locator('.joinbox .btn').click(); await b.locator('.code').waitFor(); await act(a, 'start-room');
    await turn(a, 4); await turn(b, 0); await seen(a, 0, 'O');
    // خرج بنفسه: الآخر ينتظر، والرئيسية تعرض الإكمال
    await act(b, 'menu'); await act(b, 'leave'); await shot(b, 'leave'); await b.locator('dialog [data-a=out]').click(); await b.locator('.held').waitFor(); await shot(b, 'held');
    await a.locator('.cover.wait').waitFor(); await a.waitForTimeout(1200); await shot(a, 'waiting'); assert.equal(await a.locator('.board.ready').count(), 0);
    await b.locator('.held [data-a=held-go]').click(); await seen(b, 4, 'X'); await a.locator('.cover').waitFor({ state: 'hidden' }); await turn(a, 1); await seen(b, 1, 'X');
    // أغلق اللعبة وفتحها من جديد
    await b.goto(base + '/privacy.html'); await a.locator('.cover.wait').waitFor(); await b.goto(base + '/play/'); await b.locator('dialog [data-a=held-go]').waitFor(); await shot(b, 'held-ask'); await b.waitForTimeout(400); assert.equal(await b.locator('.board .cell[data-a]').count(), 0);
    await b.locator('dialog [data-a=held-go]').click(); await turn(b, 7); await seen(a, 7, 'O');
    // انقطع الإنترنت ثم عاد والصفحة مفتوحة: يكمل وحده
    if (!process.env.CF) { const back = [a, b].map((p) => p.waitForFunction(() => document.body.classList.contains('offline')).then(() => p.waitForFunction(() => !document.body.classList.contains('offline')))); live().forEach((c) => c.terminate()); await Promise.all(back); await a.locator('.cover').waitFor({ state: 'hidden' }); await seen(b, 7, 'O'); await turn(a, 2); await seen(b, 2, 'X'); await turn(b, 6); await seen(a, 6, 'O'); }
    // فتحها وألغى: خسارة عليه، والآخر يكمل
    await b.reload(); await b.locator('dialog [data-a=held-drop]').click(); await b.locator('.held').waitFor({ state: 'detached' }); await a.locator('.card .name', { hasText: 'روبوت' }).waitFor(); await a.locator('.cover').waitFor({ state: 'hidden' });
    assert.equal(await b.evaluate(() => JSON.parse(localStorage.xoyz_stats)[''].kinds.classic.losses), 1);
    await b.reload(); await b.locator('.home').waitFor(); await b.waitForTimeout(700); assert.equal(await b.locator('dialog[open], .held').count(), 0);
  },
  async 'الدوري كاملاً حتى الأوسمة'() {
    const p = await device(390, 844);
    await p.goto(base + '/play/'); await act(p, 'league'); await act(p, 'league-local');
    await p.locator('#b0').selectOption('3'); await act(p, 'start-league');
    for (let i = 0; i < 20 && !(await p.locator('.champ').count()); i++) { await act(p, 'sim-league'); if (i === 4) await shot(p, 'league'); }
    assert.equal(await p.locator('.fixtures li.done').count() >= 13, true);
    await shot(p, 'league-end');
    assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.xoyz_stats)[''].kinds), {}); // لا «هذا أنا» = لا تغيير
  },
  async 'أونلاين: هاتفان في غرفة خاصة حتى النتيجة وإعادة المباراة'() {
    const a = await device(390, 844), b = await device(360, 640);
    await a.goto(base + '/play/'); await act(a, 'online'); await a.fill('#oname', 'علي'); await shot(a, 'online'); await act(a, 'create'); await a.locator('.code b').waitFor();
    const code = (await a.locator('.code b').textContent()).trim();
    await b.goto(`${base}/play/?room=${code}`); await b.fill('#oname', 'سارة'); await b.locator('.joinbox .btn').click();
    await b.locator('.code').waitFor(); await a.getByText('سارة').waitFor(); await shot(a, 'lobby');
    await act(a, 'start-room'); await b.locator('.board').waitFor();
    await a.locator('.board.ready').waitFor();
    await a.locator('.cell').nth(12).click(); await b.locator('.cell[data-s=X]').waitFor();
    await b.locator('.cell').nth(12).click({ force: true }); assert.equal(await b.locator('.cell[data-s=O]').count(), 0);
    await act(b, 'chat'); await b.locator('[data-a=say]').nth(1).click(); await a.locator('.bubble').waitFor(); await shot(a, 'online-game');
    await b.reload(); await b.locator('dialog [data-a=held-go]').click(); await b.locator('.game .cell[data-s=X]').waitFor(); // يُسأل بعد تحديث الصفحة، ثم يعود لمقعده
    await finish([a, b], a.locator('.podium'));
    await a.locator('.podium').waitFor(); await b.locator('.podium').waitFor(); await shot(b, 'online-result');
    await act(a, 'rematch'); await act(b, 'rematch'); await a.locator('.board').waitFor(); await b.locator('.board').waitFor();
    assert.equal(await a.evaluate(() => JSON.parse(localStorage.xoyz_stats)[''].kinds.room.matches), 1);
    await act(b, 'menu'); await act(b, 'leave'); await b.locator('dialog [data-a=drop]').click(); await b.locator('.home').waitFor();
    assert.deepEqual(await b.evaluate(() => { const k = JSON.parse(localStorage.xoyz_stats)[''].kinds; return [Object.keys(k), k.room.matches, k.room.losses >= 1]; }), [['room'], 2, true]); // المغادرة خسارة
    await a.locator('.card .name', { hasText: 'روبوت' }).waitFor();
    // مغادرة ثم إنشاء غرفة فوراً: الاتصال القديم لا يُسقط الجديد
    await act(b, 'league'); await act(b, 'league-room'); await b.locator('.code').waitFor(); await b.waitForTimeout(700); assert.equal(await b.locator('.code').count(), 1);
    await b.locator('[data-a=r-theme][data-v=people]').click(); await b.locator('[data-a=em-all]').waitFor(); await shot(b, 'lobby-people');
  },
  async 'الحسابات: Google ثم تصنيف وصدارة وأصدقاء ودعوة'() {
    const a = await device(390, 844), b = await device(390, 844);
    const login = async (p, mail, name) => {
      await p.goto(base + '/play/'); await p.locator('[data-a=friends]').waitFor();
      await act(p, 'profile'); await p.fill('#pname', name); await act(p, 'save-profile');
      await act(p, 'profile'); await act(p, 'login'); await shot(p, 'login'); sb.google(mail); await act(p, 'google');
      await p.locator('.me small', { hasText: /^ID [1-9]\d{7}$/ }).waitFor(); await p.waitForFunction(() => localStorage.xoyz_auth && !location.search);
      await p.getByText('أهلاً').waitFor();
    };
    await login(a, 'g1@t', 'علي'); await login(b, 'g2@t', 'سارة');
    for (const p of [a, b]) { await act(p, 'online'); if (p === a) await shot(p, 'online-account'); await act(p, 'ranked'); }
    await a.locator('.board').waitFor(); await b.locator('.board').waitFor(); await shot(a, 'ranked');
    await finish([a, b], a.locator('.podium'));
    await b.locator('.podium').waitFor();
    await a.waitForFunction(() => /ترتيبك/.test(document.getElementById('payag')?.textContent)); await shot(a, 'ranked-result');
    await act(a, 'leave'); await act(a, 'ranks'); await a.locator('.ranks .mine').waitFor(); await shot(a, 'world');
    await act(a, 'home'); await act(b, 'leave');
    const tag = (await b.locator('.me small').first().textContent()).slice(3);
    const ar = tag.replace(/\d/g, (d) => String.fromCharCode(0x660 + +d)), msg = (p, t) => p.locator('.msgs li p', { hasText: t }).last().waitFor(), say = async (p, t) => { await p.fill('#dm', t); await p.locator('.say .btn.main').click(); await msg(p, t); assert.equal(await p.inputValue('#dm'), ''); };
    // يبحث بالمعرّف، ولو بأرقام عربية، فيراسله قبل أي صداقة
    await act(a, 'friends'); await a.fill('#ftag', '123'); await a.locator('.joinbox .btn').click(); await a.getByText('المعرّف 8 أرقام').waitFor();
    await a.fill('#ftag', ar); await a.locator('.joinbox .btn').click(); await a.locator('dialog .pid').waitFor(); await shot(a, 'player-card');
    await a.locator('dialog [data-a=talk]').click(); await say(a, 'سلام، نلعب؟ <i>x</i>');
    await b.locator('.links .badge').waitFor(); assert.equal(await b.locator('.links .badge').textContent(), '1'); await shot(b, 'unread');
    await act(b, 'friends'); await b.locator('.flist .badge').waitFor(); await b.locator('.flist [data-a=talk]').click(); await msg(b, '<i>x</i>'); await say(b, 'أكيد، أرسل دعوة'); await msg(a, 'أرسل دعوة'); await say(a, 'ها هي'); await msg(b, 'ها هي'); await shot(b, 'chat');
    // صداقة من بطاقة اللاعب، ثم دعوة
    await act(a, 'find'); await a.locator('dialog [data-a=befriend]').click(); await b.getByText('طلب صداقة من').waitFor(); await act(b, 'friends'); await b.locator('.flist .badge').waitFor({ state: 'detached' }); await shot(b, 'friends-ask'); await b.locator('[data-a=befriend]').click(); await b.locator('.flist [data-a=invite]').waitFor(); await b.waitForTimeout(300); await shot(b, 'friends');
    await act(b, 'invite'); await a.locator('dialog [data-a=join-invite]').waitFor(); await shot(a, 'invite'); await a.locator('dialog [data-a=join-invite]').click(); await a.locator('.code').waitFor(); await b.getByText('علي').first().waitFor();
    await a.reload(); await a.locator('.code').waitFor(); // الجلسة والغرفة باقيتان بعد التحديث
    // الحظر يقطع الرسائل، ورفعه يعيدها
    await act(b, 'leave'); await act(b, 'friends'); await b.locator('.flist [data-a=talk]').first().click(); await act(b, 'find'); await b.locator('dialog [data-a=block]').click(); await act(b, 'yes'); await b.getByText('المحظورون').waitFor(); await shot(b, 'blocked');
    await act(a, 'leave'); await act(a, 'friends'); await a.locator('.flist [data-a=talk]').first().click(); await a.locator('.msgs li').nth(2).waitFor(); await a.fill('#dm', 'هل تسمعني'); await a.locator('.say .btn.main').click(); await a.getByText('لا يمكن مراسلة').waitFor(); assert.equal(await a.inputValue('#dm'), 'هل تسمعني');
    await act(b, 'unblock'); await b.getByText('المحظورون').waitFor({ state: 'detached' }); await a.waitForTimeout(300); await a.locator('.say .btn.main').click(); await msg(a, 'هل تسمعني');
    await act(a, 'friends'); await act(a, 'home'); await act(a, 'profile'); await shot(a, 'profile');
    for (const [p, l] of [[b, 'en'], [b, 'fa']]) { await act(p, 'home'); await act(p, 'settings'); await p.locator(`[data-a=lang][data-v=${l}]`).click(); await act(p, 'close'); await act(p, 'friends'); await p.locator('.flist li').waitFor(); await shot(p, l + '-friends'); assert.ok(await p.evaluate(() => document.getElementById('app').scrollWidth <= innerWidth)); await p.locator('.flist [data-a=talk]').first().click(); await p.locator('.msgs li').nth(2).waitFor(); await act(p, 'find'); await p.locator('dialog .pid').waitFor(); await shot(p, l + '-card'); await act(p, 'close'); await shot(p, l + '-chat'); await act(p, 'friends'); } await act(a, 'delete-account'); await act(a, 'yes'); await a.getByText('حُذف حسابك').waitFor();
    assert.equal(await a.evaluate(() => localStorage.getItem('xoyz_auth')), null);
  },
  async 'حساب باسم وكلمة سر: إنشاء، واسم محجوز، ودخول من جهاز آخر'() {
    const a = await device(390, 844), b = await device(360, 640);
    const fill = async (p, name, pass) => { await p.fill('#lname', name); await p.fill('#lpass', pass); await p.locator('[data-f=login] .btn.main').click(); };
    const open = async (p) => { await p.goto(base + '/play/'); await p.locator('[data-a=friends]').click(); await p.locator('#lname').waitFor(); };
    await open(a); await act(a, 'peek'); await a.fill('#lname', 'هێڤی'); await a.fill('#lpass', 'gul-1234'); await shot(a, 'signup');
    await fill(a, 'هێڤی', '123'); await a.getByText('خانات على الأقل').waitFor();
    await fill(a, 'هێڤی', 'gul-1234'); await a.getByText('حسابك جاهز').waitFor(); const code = await a.locator('#rcode').textContent(); assert.match(code, /^([A-Z2-9]{4}-){2}[A-Z2-9]{4}$/); await shot(a, 'recovery-code'); await act(a, 'close'); await a.locator('#ftag').waitFor(); // عاد إلى ما طلبه
    await open(b); await fill(b, 'هێڤی', 'another1'); await b.getByText('محجوز').waitFor();
    await b.locator('[data-a=login-tab][data-v=old]').click(); assert.equal(await b.inputValue('#lname'), 'هێڤی'); await shot(b, 'login-old');
    errors.expect = /400/; await fill(b, 'هێڤی', 'wrong-pass'); await b.getByText('غير صحيحة').waitFor();
    await fill(b, 'هێڤی', 'gul-1234'); await b.locator('#ftag').waitFor();
    const tag = (p) => p.locator('.me small').first().textContent();
    await act(a, 'home'); await act(b, 'home'); assert.equal(await tag(a), await tag(b));
    await act(b, 'profile'); await act(b, 'signout'); await act(b, 'profile'); await act(b, 'login'); assert.equal(await b.locator('[data-f=login]').getAttribute('data-new'), '');
    // نسي كلمة السر: الاسم والرمز يعيدانه، ويأخذ رمزاً جديداً
    await act(b, 'forgot'); assert.equal(await b.inputValue('#lname'), 'هێڤی'); await b.fill('#lcode', 'AAAA-AAAA-AAAA'); await b.fill('#lpass', 'gul-5678'); await b.locator('[data-f=recover] .btn.main').click(); await b.getByText('رمز الاسترجاع غير صحيح').waitFor(); await shot(b, 'forgot');
    await b.fill('#lcode', code); await b.locator('[data-f=recover] .btn.main').click(); await b.getByText('عاد إليك حسابك').waitFor(); assert.notEqual(await b.locator('#rcode').textContent(), code); await act(b, 'close');
    // تغيير كلمة السر من الملف الشخصي
    await act(b, 'home'); await act(b, 'profile'); await b.locator('[data-a=password]').scrollIntoViewIfNeeded(); await shot(b, 'security'); await act(b, 'password'); await b.fill('#lpass', 'gul-9999'); await b.locator('[data-f=password] .btn.main').click(); await b.getByText('تغيرت كلمة السر').waitFor();
    await act(b, 'signout'); await act(b, 'profile'); await act(b, 'login'); await fill(b, 'هێڤی', 'gul-9999'); await b.locator('[data-a=password]').waitFor();
  },
  async 'الأعلام: غرفة عامة، ومسح QR بالكاميرا، ورموز لا تتكرر'() {
    const a = await device(390, 844), b = await device(390, 844), c = await device(390, 844);
    await a.goto(base + '/play/'); await act(a, 'online'); await a.fill('#oname', 'علي'); await act(a, 'create'); await a.locator('.code b').waitFor();
    const code = (await a.locator('.code b').textContent()).trim();
    for (const m of ['3']) await a.locator(`[data-a=rmode][data-v="${m}"]`).click();
    await a.locator('[data-a=r-theme][data-v=nations]').click(); await a.locator('[data-a=open][data-v="1"]').click();
    assert.match(await a.locator('.code a').getAttribute('href'), new RegExp(`^https://wa.me/.*${code}`));
    // فيديو للكاميرا من رمز QR المعروض نفسه
    const S = 400, px = await a.evaluate(async (S) => {
      const v = document.querySelector('.qr svg').cloneNode(true); v.setAttribute('width', S); v.setAttribute('height', S); v.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      const i = new Image(); i.src = 'data:image/svg+xml,' + encodeURIComponent(v.outerHTML); await i.decode();
      const k = document.createElement('canvas'); k.width = k.height = S; const g = k.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); g.drawImage(i, 30, 30, S - 60, S - 60);
      return [...g.getImageData(0, 0, S, S).data].filter((_, n) => n % 4 === 0);
    }, S);
    const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(px), Buffer.alloc((S * S) / 2, 128)]);
    writeFileSync(video, Buffer.concat([Buffer.from(`YUV4MPEG2 W${S} H${S} F10:1 Ip A1:1 C420jpeg\n`), ...Array(10).fill(frame)]));
    await b.goto(base + '/play/'); await act(b, 'online'); await b.fill('#oname', 'سارة'); await act(b, 'scan'); await b.locator('.code').waitFor();
    await c.goto(base + '/play/'); await act(c, 'online'); await c.fill('#oname', 'كارو'); await c.locator('#rooms li').first().waitFor(); await shot(c, 'public'); await c.locator(`[data-a=join-room][data-v="${code}"]`).click();
    await c.locator('.code').waitFor(); await act(c, 'em-all'); await shot(c, 'all-flags'); await c.locator('[data-a=all-r-em][data-v=jp]').click();
    await a.locator('.seat > img[src*="/jp."]').waitFor(); assert.ok(await a.locator('[data-a=r-em][data-v=jp]').isDisabled()); await shot(a, 'lobby-flags');
    await act(a, 'start-room'); await a.locator('.cell').nth(12).click(); await b.locator('.cell[data-s=X] img[src*="kurdistan"]').waitFor();
    await c.locator('.card img[src*="/jp."]').waitFor();
  },
  async 'دوري الثلاثة بالأندية، والمظهر الداكن يُحفظ'() {
    const p = await device(390, 844);
    await p.goto(base + '/play/'); await act(p, 'settings'); await p.locator('[data-a=look][data-v=dark]').click(); await act(p, 'close');
    await act(p, 'league'); await act(p, 'league-local'); await p.locator('[data-a=mode][data-v=league3]').click(); await p.locator('[data-a=theme][data-v=clubs]').click();
    await p.locator('[data-a=em][data-v="0:liv"]').click(); await shot(p, 'setup-league3');
    await act(p, 'start-league'); assert.equal(await p.locator('.fixtures li').count(), 6); await act(p, 'play-league');
    for (let k = 0; k < 400 && !(await p.locator('.podium').count()); k++) { await p.evaluate(() => document.querySelector('.board.ready .cell[data-s=""]')?.click()); await p.waitForTimeout(60); }
    await p.getByText('Payag').first().waitFor(); await shot(p, 'league-match'); await act(p, 'league-table'); await shot(p, 'league3');
    await p.reload(); assert.equal(await p.evaluate(() => document.documentElement.dataset.look), 'dark');
    assert.ok(await p.locator('.hboard img[src*="/liv."]').count());
  },
  async 'أول فتح: اللغة ثم الحساب ثم الرئيسية'() {
    // لغة الهاتف عربية واللاعب إنجليزي: يرى اسم لغته قبل أي شيء
    const p = await device(390, 844, { first: true }); await p.goto(base + '/play/');
    assert.deepEqual(await p.locator('.gate .btn').allTextContents(), ['العربية', 'فارسی', 'English']); await shot(p, 'first-lang');
    await p.locator('.gate .btn[data-v=en]').click(); await p.getByRole('button', { name: 'Create account' }).waitFor(); await shot(p, 'first-account');
    await p.locator('.gate .seg [data-v=fa]').click(); await p.getByText('حساب خود را بسازید').waitFor(); await shot(p, 'first-account-fa'); await p.locator('.gate .seg [data-v=en]').click(); await p.getByText('Set up your account').waitFor();
    await p.locator('[data-a=login][data-v=new]').click(); await p.fill('#lname', 'Emma'); await p.fill('#lpass', 'pass-123'); await p.locator('[data-f=login] .btn.main').click();
    await p.getByText('Your account is ready').waitFor(); assert.match(await p.locator('.acct').innerText(), /Emma[^]*\n[1-9]\d{7}\n/); await shot(p, 'first-ready');
    await act(p, 'close'); assert.equal(await p.locator('.hbar [data-a=login]').count(), 0); await p.reload(); await p.locator('.home .stats').waitFor(); // لا يُسأل مرة ثانية
    // بلا حساب: زر الحساب يبقى ظاهراً في الرئيسية والإعدادات
    for (const [w, h] of [[360, 640], [640, 360], [1366, 768]]) {
      const q = await device(w, h, { first: true }); await q.goto(base + '/play/'); await q.locator('.gate').waitFor();
      const fits = () => q.evaluate(() => [...document.querySelectorAll('.btn, .ib, .me')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && e.scrollWidth <= e.clientWidth + 1; }) && document.getElementById('app').scrollWidth <= innerWidth);
      for (const l of ['en', 'fa', 'ar']) { assert.ok(await fits()); await q.locator(`[data-a=start-lang][data-v=${l}]`).click(); await q.locator('[data-a=login]').first().waitFor(); assert.ok(await fits(), l + w); await act(q, 'home'); assert.ok(await fits(), 'home ' + l + w); if (w === 360) await shot(q, 'first-home-' + l); await q.evaluate(() => { const x = JSON.parse(localStorage.xoyz_prefs); delete x.picked; localStorage.xoyz_prefs = JSON.stringify(x); }); await q.reload(); await q.locator('.ask').waitFor(); }
      await q.locator('[data-a=start-lang][data-v=ar]').click(); await act(q, 'home'); await act(q, 'settings'); await q.locator('dialog [data-a=login]').click(); await q.locator('#lname').waitFor();
    }
    // من رابط دعوة: اللغة ثم الغرفة مباشرة
    const host = await device(390, 844); await host.goto(base + '/play/'); await act(host, 'online'); await host.fill('#oname', 'علي'); await act(host, 'create'); const code = (await host.locator('.code b').textContent()).trim();
    const g = await device(390, 844, { first: true }); await g.goto(`${base}/play/?room=${code}`); await g.locator('.gate [data-v=fa]').click(); await g.fill('#oname', 'مهسا'); await g.locator('.joinbox .btn').click(); await host.getByText('مهسا').waitFor();
    // تعليمات التثبيت حسب الهاتف
    const ios = await device(390, 844, { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' }); await ios.goto(base + '/play/'); await act(ios, 'install'); assert.equal(await ios.locator('.steps').count(), 1); assert.equal(await ios.locator('.steps li').count(), 4); await shot(ios, 'install-ios');
  },
  async 'زر الرجوع في الهاتف: يغلق النافذة ثم القائمة ثم الشاشة'() {
    const p = await device(390, 844), scr = () => p.evaluate(() => document.body.dataset.screen), back = async () => { await p.evaluate(() => history.back()); await p.waitForTimeout(150); };
    await p.goto(base + '/play/'); await act(p, 'settings'); await back(); assert.deepEqual([await p.locator('dialog[open]').count(), await scr()], [0, 'home']); await act(p, 'local'); await p.locator('[data-a=theme][data-v=clubs]').click(); await act(p, 'em-all'); assert.ok(await p.locator('dialog[open]').count()); await back(); assert.equal(await p.locator('dialog[open]').count(), 0); assert.equal(await scr(), 'setup');
    await back(); assert.equal(await scr(), 'home');
    await act(p, 'local'); await act(p, 'start-local'); await p.locator('.cell').nth(12).click(); await back(); assert.equal(await scr(), 'game'); await p.locator('dialog[open] [data-a=m-round]').waitFor(); // المباراة لا تضيع
    await back(); assert.equal(await p.locator('dialog[open]').count(), 0); assert.equal(await p.locator('.cell').nth(12).getAttribute('data-s'), 'X');
    await act(p, 'menu'); await act(p, 'm-home'); await act(p, 'yes'); assert.equal(await scr(), 'home');
    await act(p, 'online'); await p.fill('#oname', 'علي'); await act(p, 'create'); await p.locator('.code b').waitFor(); assert.match(p.url(), /room=\d{5}/); await back(); await p.locator('.home, dialog[open]').first().waitFor();
  },
  async 'اللغات: كل لاعب بلغته في الغرفة نفسها، والأرقام تنتقل إلى الحساب'() {
    const a = await device(390, 844, { locale: 'en-US' }), b = await device(390, 844, { locale: 'fa-IR' });
    for (const p of [a, b]) await p.addInitScript(() => { const wait = setTimeout; window.setTimeout = (f, ms, ...x) => wait(f, ms > 700 ? ms : ms / 10, ...x); }); // روبوت أسرع
    const bare = (p, re) => p.evaluate((re) => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), out = []; while (w.nextNode()) if (new RegExp(re).test(w.currentNode.data) && !w.currentNode.parentElement.closest('script,[data-a=lang],.name,.seat,.podium,.status')) out.push(w.currentNode.data); return out; }, re);
    const clean = async (p) => { const en = p === a; assert.deepEqual(await bare(p, en ? '[\u0600-\u06FF]' : '[يىكةأإؤ٠-٩۰-۹]'), []); assert.ok(await p.evaluate(() => document.getElementById('app').scrollWidth <= innerWidth)); };
    for (const p of [a, b]) {
      const n = p === a ? 'en' : 'fa';
      await p.goto(base + '/play/'); assert.deepEqual(await p.evaluate(() => [document.documentElement.lang, document.documentElement.dir]), p === a ? ['en', 'ltr'] : ['fa', 'rtl']);
      await shot(p, n + '-home'); await clean(p);
      for (const [open, name] of [['rules', 'rules'], ['settings', 'settings'], ['install', 'install'], ['league', 'league-choice']]) { await act(p, open); if (name !== 'install' && name !== 'league-choice') await shot(p, `${n}-${name}`); await clean(p); await act(p, 'close'); }
      await act(p, 'ranks'); await clean(p); await act(p, 'home');
      await act(p, 'local'); for (const v of ['clubs', 'nations', 'people']) { await p.locator(`[data-a=theme][data-v=${v}]`).click(); await clean(p); } await shot(p, n + '-setup');
      await act(p, 'start-local'); for (let k = 0; k < 900 && !(await p.locator('.podium').count()); k++) { await p.evaluate(() => (document.querySelector('.sheet:not([hidden]) [data-a=next-round]') ?? document.querySelector('.board.ready .cell[data-s=""]'))?.click()); await p.waitForTimeout(30); if (k === 14) { await shot(p, n + '-game'); await clean(p); } }
      await shot(p, n + '-result'); await clean(p); await act(p, 'home');
    }
    // ما لعبه بلا حساب ينتقل إلى الحساب الجديد، ثم يظهر على جهاز آخر
    await act(a, 'friends'); await a.fill('#lname', 'Sam 1'); await a.fill('#lpass', 'pass-123'); await shot(a, 'en-login'); await clean(a); await a.locator('[data-f=login] .btn.main').click(); await a.locator('.acct').waitFor(); await clean(a); await act(a, 'close'); await a.locator('#ftag').waitFor(); await clean(a);
    await act(a, 'home'); await act(a, 'profile'); await a.locator('.plays summary').first().click(); await shot(a, 'en-profile'); await clean(a);
    await act(b, 'online'); await b.fill('#oname', 'مهسا'); await shot(b, 'fa-online'); await clean(b); await act(b, 'create'); await b.locator('.code b').waitFor(); await b.locator('[data-a=rmode][data-v="3"]').click(); await b.locator('#r2').selectOption('1'); await shot(b, 'fa-lobby'); await clean(b);
    const code = (await b.locator('.code b').textContent()).trim();
    await act(a, 'home'); await a.goto(`${base}/play/?room=${code}`); await a.locator('.code').waitFor(); await a.getByText('Bot 3').waitFor(); await b.getByText('ربات 3').waitFor();
    await act(b, 'start-room'); await finish([a, b], a.locator('.podium'), async () => { if (Math.random() < 0.02) { await clean(b); } }); await b.locator('.podium').waitFor(); await shot(b, 'fa-online-result'); await clean(b);
    await act(a, 'leave'); await act(b, 'leave');
    await a.waitForFunction(() => JSON.parse(localStorage.xoyz_me).stats?.room?.matches === 1); // حسبها الخادم
    assert.equal(await b.evaluate(() => JSON.parse(localStorage.xoyz_stats)[''].kinds.room.matches), 1); // وحسبها الجهاز لمن بلا حساب
    const c = await device(390, 844); await c.goto(base + '/play/'); await act(c, 'friends'); await c.locator('[data-a=login-tab][data-v=old]').click(); await c.fill('#lname', 'sam 1'); await c.fill('#lpass', 'pass-123'); await c.locator('[data-f=login] .btn.main').click(); await c.locator('#ftag').waitFor();
    await act(c, 'home'); await act(c, 'profile'); assert.deepEqual(await c.locator('.plays details').evaluateAll((l) => l.map((e) => e.dataset.k)), ['room', 'bots']); await shot(c, 'ar-profile');
    // تغيير اللغة وسط مباراة لا يقطعها
    await act(b, 'local'); await act(b, 'start-local'); await b.locator('.cell').nth(12).click(); await act(b, 'menu'); await act(b, 'settings'); await b.locator('[data-a=lang][data-v=en]').click(); await act(b, 'close');
    assert.equal(await b.locator('.cell').nth(12).getAttribute('data-s'), 'X'); await b.getByText('Bot 2').waitFor(); await b.reload(); assert.equal(await b.evaluate(() => document.documentElement.lang), 'en');
  },
  async 'الدوري أونلاين: لاعبان وروبوتان حتى التتويج'() {
    const a = await device(390, 844), b = await device(390, 844);
    await a.goto(base + '/play/'); await act(a, 'league'); await a.fill('#oname', 'علي'); await shot(a, 'league-choice'); await a.locator('[data-a=league-room][data-v=league]').click(); await a.locator('.seat').nth(3).waitFor();
    const code = (await a.locator('.code b').textContent()).trim();
    await b.goto(`${base}/play/?room=${code}`); await b.fill('#oname', 'سارة'); await shot(b, 'invited'); await b.locator('.joinbox .btn').click(); await a.getByText('سارة').waitFor();
    for (const i of [2, 3]) { await a.locator('#r' + i).selectOption('1'); await a.locator(`#r${i} option[value="1"][selected]`).waitFor({ state: 'attached' }); }
    await act(a, 'start-room'); await a.locator('.board').waitFor();
    let seen = false;
    const tap = async () => { if (!seen && await a.locator('#wave').count()) { seen = true; await shot(a, 'online-league'); } };
    await finish([a, b], a.locator('.champ'), tap); assert.ok(seen); await b.locator('.champ').waitFor(); await shot(b, 'online-champ');
    assert.equal(await a.locator('.fixtures li.done').count() >= 13, true);
  },
  async 'بلا إنترنت: اللعبة تفتح وتُلعب من الذاكرة'() {
    const p = await device(390, 844, { serviceWorkers: 'allow' });
    await p.goto(base + '/play/'); await p.evaluate(() => navigator.serviceWorker.ready);
    await p.reload(); await p.waitForFunction(() => navigator.serviceWorker.controller);
    await p.context().setOffline(true); p.context().offline = true;
    await p.reload(); await act(p, 'local'); await act(p, 'start-local');
    await p.locator('.cell').nth(12).click(); await p.locator('.cell[data-s=O]').waitFor({ timeout: 4000 });
    assert.ok(await p.evaluate(() => document.fonts.check('600 20px Rubik', 'اپ')));
  },
  async 'صفحة الموقع بلا تمرير جانبي'() {
    const p = await device(1366, 768);
    for (const [path, l] of [['/en/', 'en'], ['/fa/', 'fa']]) {
      await p.goto(base + path); if (out) { await p.setViewportSize({ width: 390, height: 844 }); await p.screenshot({ path: `${out}/site-${l}.png`, fullPage: true }); await p.setViewportSize({ width: 1366, height: 768 }); await shot(p, `site-${l}-desktop`); }
      for (const w of [360, 700, 1366]) { await p.setViewportSize({ width: w, height: 760 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), l + ' عرض ' + w); }
      await p.goto(`${base}${path}privacy.html`); assert.equal(await p.locator('.langs a').count(), 3);
    }
    const f = await device(390, 844, { locale: 'fa-IR' }); await f.goto(base + '/'); await f.waitForURL('**/fa/'); await f.locator('[data-lang=en]').click(); await f.waitForURL('**/en/'); await f.locator('.pitch .btn').click(); await f.locator('.home').waitFor(); assert.equal(await f.evaluate(() => document.documentElement.lang), 'en');
    await p.goto(base + '/'); await shot(p, 'site-desktop');
    if (out) await p.screenshot({ path: `${out}/site-full.png`, fullPage: true });
    for (const w of [360, 700, 1366]) { await p.setViewportSize({ width: w, height: 760 }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'عرض ' + w); }
    await p.setViewportSize({ width: 390, height: 844 }); if (out) await p.screenshot({ path: `${out}/site-mobile.png`, fullPage: true });
    await p.locator('.pitch .btn').click(); await p.locator('.home').waitFor();
  },
};
const only = process.argv[3]; // جزء من اسم اختبار لتشغيله وحده
if (only) for (const k in parts) if (!k.includes(only)) delete parts[k];
const done = await Promise.allSettled(Object.entries(parts).map(async ([name, fn]) => { await fn(); return name; }));
Object.keys(parts).forEach((n, i) => console.log(done[i].status === 'fulfilled' ? '✓' : '✗', n, done[i].reason?.message?.slice(0, 600) ?? ''));
if (errors.length) console.log('أخطاء console:', [...new Set(errors)]);
await browser.close(); stop(); await sb.close();
process.exit(errors.length || done.some((d) => d.status === 'rejected') ? 1 : 0);

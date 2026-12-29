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
let base, stop;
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
  stop = () => { wss.clients.forEach((c) => c.terminate()); server.close(); };
}
const video = `${mkdtempSync(join(tmpdir(), 'xoyz-'))}/qr.y4m`; // كاميرا وهمية تعرض رمز QR
const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${video}`] });
const errors = [];
const device = async (w, h, opts = {}) => {
  const c = await browser.newContext({ viewport: { width: w, height: h }, serviceWorkers: 'block', bypassCSP: !!process.env.CF, ...opts });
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
    for (const [mode, big] of [['2'], ['3'], ['4t', '4tb']]) {
      await p.setViewportSize({ width: 390, height: 844 });
      await p.goto(base + '/play/'); await act(p, 'local');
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
    await p.reload(); await act(p, 'continue'); assert.equal(await score(0), '6');
    for (let r = 0; r < 3; r++) {
      for (let k = 0; k < 25; k++) { const c = p.locator('.cell[data-s=""]'); if (!(await c.count())) break; await c.first().click(); }
      if (r < 2) { await p.locator('.sheet').waitFor(); await p.waitForTimeout(900); await shot(p, 'round-end'); await act(p, 'next-round'); }
      if (!r) { await put(0); await act(p, 'menu'); await act(p, 'm-round'); await act(p, 'yes'); assert.equal(await p.locator('.cell[data-s=""]').count(), 25); }
    }
    await p.locator('.podium').waitFor(); await shot(p, 'result');
    await act(p, 'home'); await act(p, 'ranks'); await p.locator('[data-a=tab][data-v=local]').click(); assert.equal(await p.locator('.ranks li').count(), 2); await shot(p, 'ranks');
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.xoyz_profile).matches), 1);
  },
  async 'الدوري كاملاً حتى الأوسمة'() {
    const p = await device(390, 844);
    await p.goto(base + '/play/'); await act(p, 'league'); await act(p, 'league-local');
    await p.locator('#b0').selectOption('3'); await act(p, 'start-league');
    for (let i = 0; i < 20 && !(await p.locator('.champ').count()); i++) { await act(p, 'sim-league'); if (i === 4) await shot(p, 'league'); }
    assert.equal(await p.locator('.fixtures li.done').count() >= 13, true);
    await shot(p, 'league-end');
    assert.deepEqual(await p.evaluate(() => { const x = JSON.parse(localStorage.xoyz_profile); return [x.payag, x.matches]; }), [0, 0]); // لا «هذا أنا» = لا تغيير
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
    await b.reload(); await b.locator('.cell[data-s=X]').waitFor(); // يعود لمقعده بعد تحديث الصفحة
    await finish([a, b], a.locator('.podium'));
    await a.locator('.podium').waitFor(); await b.locator('.podium').waitFor(); await shot(b, 'online-result');
    await act(a, 'rematch'); await act(b, 'rematch'); await a.locator('.board').waitFor(); await b.locator('.board').waitFor();
    assert.equal(await a.evaluate(() => JSON.parse(localStorage.xoyz_profile).matches), 1);
    await act(b, 'menu'); await act(b, 'leave'); await b.locator('[data-a=yes]').click(); await b.locator('.home').waitFor();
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
      await p.locator('.me small', { hasText: '#' }).waitFor(); await p.waitForFunction(() => localStorage.xoyz_auth && !location.search);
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
    const tag = await b.locator('.me small').first().textContent(), mine = await a.locator('.me small').first().textContent();
    await act(a, 'friends'); await a.fill('#ftag', tag.trim()); await a.locator('.joinbox .btn').click(); await a.locator('.flist li').waitFor();
    await act(b, 'friends'); await b.locator('[data-a=befriend]').click(); await b.locator('[data-a=invite]').waitFor(); await shot(b, 'friends');
    await act(b, 'invite'); await a.locator('[data-a=join-invite]').click(); await a.locator('.code').waitFor(); await b.getByText('علي').first().waitFor();
    assert.match(mine, /#/);
    await a.reload(); await a.locator('.code').waitFor(); // الجلسة والغرفة باقيتان بعد التحديث
    await act(a, 'leave'); await act(a, 'profile'); await shot(a, 'profile'); await act(a, 'delete-account'); await act(a, 'yes'); await a.getByText('حُذف حسابك').waitFor();
    assert.equal(await a.evaluate(() => localStorage.getItem('xoyz_auth')), null);
  },
  async 'حساب باسم وكلمة سر: إنشاء، واسم محجوز، ودخول من جهاز آخر'() {
    const a = await device(390, 844), b = await device(360, 640);
    const fill = async (p, name, pass) => { await p.fill('#lname', name); await p.fill('#lpass', pass); await p.locator('[data-f=login] .btn.main').click(); };
    const open = async (p) => { await p.goto(base + '/play/'); await p.locator('[data-a=friends]').click(); await p.locator('#lname').waitFor(); };
    await open(a); await act(a, 'peek'); await a.fill('#lname', 'هێڤی'); await a.fill('#lpass', 'gul-1234'); await shot(a, 'signup');
    await fill(a, 'هێڤی', '123'); await a.getByText('خانات على الأقل').waitFor();
    await fill(a, 'هێڤی', 'gul-1234'); await a.getByText('أهلاً هێڤی').waitFor(); await a.locator('#ftag').waitFor(); // عاد إلى ما طلبه
    await open(b); await fill(b, 'هێڤی', 'another1'); await b.getByText('محجوز').waitFor();
    await b.locator('[data-a=login-tab][data-v=old]').click(); assert.equal(await b.inputValue('#lname'), 'هێڤی'); await shot(b, 'login-old');
    errors.expect = /400/; await fill(b, 'هێڤی', 'wrong-pass'); await b.getByText('غير صحيحة').waitFor();
    await fill(b, 'هێڤی', 'gul-1234'); await b.locator('#ftag').waitFor();
    const tag = (p) => p.locator('.me small').first().textContent();
    await act(a, 'home'); await act(b, 'home'); assert.equal(await tag(a), await tag(b));
    await act(b, 'profile'); await act(b, 'signout'); await act(b, 'profile'); await act(b, 'login'); assert.equal(await b.locator('[data-f=login]').getAttribute('data-new'), '');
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

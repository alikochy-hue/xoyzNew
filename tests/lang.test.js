import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TABLE } from '../public/play/lang.js';
import { tr, count, setLang, showName, keepName, pickLang, dir } from '../public/play/i18n.js';
import { build, PAGES } from '../tools/site.mjs';

const AR = /[\u0600-\u06FF]/;
const read = (f) => readFileSync(new URL('../public/play/' + f, import.meta.url), 'utf8').replace(/^\s*\/\/.*$/gm, '').replace(/ \/\/ .*$/gm, '');
const keys = new Set(), loose = [];
for (const f of ['main.js', 'game.js', 'shared/themes.js', 'shared/chat.js', 'shared/ai.js']) {
  const rest = read(f).replace(/'((?:[^'\\\n]|\\.)*)'/g, (_, s) => { if (AR.test(s)) keys.add(s); return ''; });
  for (const m of rest.matchAll(/[^\n]{0,30}[\u0600-\u06FF]+[^\n]{0,20}/g)) if (!/`(روبوت|لاعب) \$\{|AUTO|\[[٠۰]-[٩۹]\]/.test(m[0])) loose.push(f + ': ' + m[0]);
}
['هدف'].forEach((k) => keys.delete(k));

test('كل نص في اللعبة يمر بالترجمة، ولكل نص ترجمتان', () => {
  assert.deepEqual(loose, []);
  const has = new Set(TABLE.map((r) => r[0]));
  assert.equal(has.size, TABLE.length, 'مفتاح مكرر');
  assert.deepEqual([...keys].filter((k) => !has.has(k)), [], 'بلا ترجمة');
  assert.deepEqual([...has].filter((k) => !keys.has(k) && !['Payag', 'لاعب', 'روبوت'].includes(k)), [], 'ترجمة بلا استعمال');
});
test('الترجمة سليمة: نفس الفراغات، وحروف كل لغة، والأرقام 1 2 3', () => {
  const slots = (s) => (s.match(/\{\d\}/g) ?? []).sort().join();
  for (const r of TABLE) {
    assert.equal(r.length, 3); const [ar, en, fa] = r;
    assert.ok(en.trim() && fa.trim(), ar);
    assert.equal(slots(en), slots(ar), en); assert.equal(slots(fa), slots(ar), fa);
    assert.doesNotMatch(en, AR, en);
    assert.doesNotMatch(fa, /[يىكةأإؤ٠-٩۰-۹]/, fa); // حروف عربية لا تُستعمل في الفارسية، وأرقام غير لاتينية
    assert.doesNotMatch(ar, /[٠-٩۰-۹]/, ar);
  }
});
test('أسماء الشخصيات بالفارسية والإنجليزية من القائمة المعتمدة', () => {
  const by = new Map(TABLE.map((r) => [r[0], r]));
  for (const c of JSON.parse(readFileSync(new URL('../data/characters.json', import.meta.url)))) assert.deepEqual(by.get(c.ar), [c.ar, c.en, c.fa]);
});
test('العدد مع المعدود في كل لغة', () => {
  const all = (l, u) => { setLang(l); return [0, 1, 2, 4, 13, 103].map((n) => count(n, u)); };
  assert.deepEqual(all('ar', 'goal'), ['0 أهداف', 'هدف', 'هدفان', '4 أهداف', '13 هدفاً', '103 أهداف']);
  assert.deepEqual(all('en', 'match'), ['0 matches', '1 match', '2 matches', '4 matches', '13 matches', '103 matches']);
  assert.deepEqual(all('fa', 'goal')[3], '4 گل'); setLang('ar');
});
test('الأسماء التلقائية تُحفظ بالعربية ويراها كل لاعب بلغته، وأسماء الناس لا تتغير', () => {
  for (const [l, bot, me] of [['en', 'Bot 2', 'Player'], ['fa', 'ربات 2', 'بازیکن'], ['ar', 'روبوت 2', 'لاعب']]) {
    setLang(l); assert.equal(showName('روبوت 2'), bot); assert.equal(showName('لاعب'), me);
    for (const name of ['روبوت 2', 'لاعب']) assert.equal(keepName(showName(name)), name);
  }
  for (const n of ['علي', 'Player One', 'Botan', 'روبوت آلي', '']) { assert.equal(showName(n), n); assert.equal(keepName(n), n); }
  setLang('en'); assert.equal(dir(), 'ltr'); assert.equal(tr('فاز {0}', '$&'), '$& wins'); setLang('zz'); assert.equal(dir(), 'rtl');
});
test('اللغة الأولى: المختارة، ثم العربية للاعب قديم، ثم لغة المتصفح', () => {
  const data = {}; globalThis.localStorage = { getItem: (k) => data[k] ?? null };
  const nav = (...l) => Object.defineProperty(globalThis, 'navigator', { value: { languages: l }, configurable: true });
  nav('fa-IR', 'en'); assert.equal(pickLang(), 'fa'); nav('de-DE', 'ar-IQ'); assert.equal(pickLang(), 'ar'); nav('de'); assert.equal(pickLang(), 'en');
  data.xoyz_profile = '{"name":"علي"}'; assert.equal(pickLang(), 'ar'); data.xoyz_prefs = '{"lang":"fa"}'; assert.equal(pickLang(), 'fa'); data.xoyz_prefs = '{'; assert.equal(pickLang(), 'ar');
});
test('صفحات الموقع بالفارسية والإنجليزية محدّثة (شغّل npm run stamp إن فشل)', () => {
  for (const p of PAGES) for (const l of ['en', 'fa']) {
    const html = build(p, l);
    assert.equal(readFileSync(new URL(`../public/${l}/${p}`, import.meta.url), 'utf8'), html, l + '/' + p);
    const text = html.replace(/<nav class="langs".*?<\/nav>/s, '');
    if (l === 'en') assert.doesNotMatch(text, AR); else assert.doesNotMatch(text, /[يىكةأإؤ٠-٩۰-۹]/);
  }
});

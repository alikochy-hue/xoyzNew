import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { build, TARGET } from '../tools/stamp.mjs';

const dir = new URL('../public/play/', import.meta.url);
test('sw.js محدّث (شغّل npm run stamp إن فشل)', () => assert.equal(readFileSync(TARGET, 'utf8'), build()));
test('أيقونات الـ manifest موجودة وبالمقاس المعلن', () => {
  const m = JSON.parse(readFileSync(new URL('manifest.webmanifest', dir)));
  for (const i of m.icons) {
    const png = readFileSync(new URL(i.src, dir));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, i.sizes);
  }
  assert.ok(existsSync(new URL('icons/apple-touch-icon.png', dir)));
  for (const f of ['manifest.webmanifest', 'manifest.fa.webmanifest', 'manifest.en.webmanifest']) for (const s of JSON.parse(readFileSync(new URL(f, dir))).screenshots) assert.ok(existsSync(new URL(s.src, dir)), s.src);
});
// يشغّل sw.js الحقيقي على ملفات القرص، مع إمكانية إفساد ملف كما يحدث أثناء انتشار نسخة جديدة
const install = async (stale) => {
  const on = {}, saved = new Map();
  const env = {
    self: { addEventListener: (k, f) => (on[k] = f), registration: {} }, location: { origin: 'https://x' }, crypto, Uint8Array, Promise, Object, Error,
    Request: class { constructor(url) { this.url = url; } },
    fetch: async ({ url }) => new Response(url === stale ? 'قديم' : readFileSync(new URL(url === './' ? 'index.html' : url, dir))),
    caches: { open: async () => ({ put: async (k, r) => saved.set(k, r) }) },
  };
  vm.runInNewContext(readFileSync(TARGET, 'utf8'), env);
  let done; on.install({ waitUntil: (p) => (done = p) });
  await done;
  return saved;
};
test('عامل الخدمة يحفظ النسخة كاملة، ويرفض نسخة مختلطة من ملفات قديمة وجديدة', async () => {
  const all = await install();
  assert.ok(all.has('./') && all.has('main.js') && all.has('emblems/kurdistan.svg'));
  await assert.rejects(install('shared/themes.js'), /مختلطة/);
  await assert.rejects(install('./'), /مختلطة/);
});

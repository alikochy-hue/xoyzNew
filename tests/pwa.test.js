import test from 'node:test';
import assert from 'node:assert/strict';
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
});

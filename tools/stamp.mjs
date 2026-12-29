// يكتب sw.js بقائمة الملفات وبصمة محتواها. شغّله بعد أي تعديل: npm run stamp
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { write as writeSite } from './site.mjs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = fileURLToPath(new URL('../public/play/', import.meta.url));
export function build() {
  const files = readdirSync(DIR, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile()).map((e) => (e.parentPath + '/' + e.name).replaceAll('\\', '/').slice(DIR.length).replace(/^\//, ''))
    .filter((f) => f !== 'sw.js' && !f.endsWith('.txt') && !f.startsWith('shots/')).sort();
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(DIR + f));
  return `// ملف مولّد بـ npm run stamp، لا تعدّله يدوياً.
const VERSION = 'xoyz-${hash.digest('hex').slice(0, 12)}';
const FILES = ${JSON.stringify(Object.fromEntries(files.map((f) => [f === 'index.html' ? './' : f, createHash('sha256').update(readFileSync(DIR + f)).digest('hex').slice(0, 16)])))};

// أثناء النشر قد يصل ملف قديم مع ملفات جديدة. لا تُحفظ النسخة إلا إذا طابقت بصمة كل ملف، وإلا يعيد المتصفح المحاولة لاحقاً.
async function get(f) {
  const r = await fetch(new Request(f, { cache: 'reload' }));
  const sum = new Uint8Array(await crypto.subtle.digest('SHA-256', await r.clone().arrayBuffer()));
  if (!r.ok || [...sum.slice(0, 8)].map((b) => b.toString(16).padStart(2, '0')).join('') !== FILES[f]) throw new Error('نسخة مختلطة: ' + f);
  return r;
}

self.addEventListener('install', (e) => e.waitUntil(
  Promise.all(Object.keys(FILES).map(async (f) => [f, await get(f)]))
    .then((all) => caches.open(VERSION).then((c) => Promise.all(all.map(([f, r]) => c.put(f, r)))))));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('xoyz-') && k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('message', (e) => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  const key = e.request.mode === 'navigate' ? './' : e.request;
  e.respondWith(caches.open(VERSION).then((c) => c.match(key, { ignoreSearch: true })).then((r) => r || fetch(e.request)));
});
`;
}
export const TARGET = DIR + 'sw.js';
if (import.meta.url === pathToFileURL(process.argv[1]).href) { writeSite(); writeFileSync(TARGET, build()); console.log('تم تحديث sw.js'); }

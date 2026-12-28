// يكتب sw.js بقائمة الملفات وبصمة محتواها. شغّله بعد أي تعديل: npm run stamp
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DIR = fileURLToPath(new URL('../public/play/', import.meta.url));
export function build() {
  const files = readdirSync(DIR, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile()).map((e) => (e.parentPath + '/' + e.name).replaceAll('\\', '/').slice(DIR.length).replace(/^\//, ''))
    .filter((f) => f !== 'sw.js' && !f.endsWith('.txt')).sort();
  const hash = createHash('sha256');
  for (const f of files) hash.update(f).update(readFileSync(DIR + f));
  return `// ملف مولّد بـ npm run stamp، لا تعدّله يدوياً.
const VERSION = 'xoyz-${hash.digest('hex').slice(0, 12)}';
const FILES = ${JSON.stringify(['./', ...files.filter((f) => f !== 'index.html')])};

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(VERSION).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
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
if (import.meta.url === pathToFileURL(process.argv[1]).href) { writeFileSync(TARGET, build()); console.log('تم تحديث sw.js'); }

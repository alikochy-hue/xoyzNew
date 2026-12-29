// ملف مولّد بـ npm run stamp، لا تعدّله يدوياً.
const VERSION = 'xoyz-9bc95283951a';
const FILES = ["./","account.js","audio.js","emblems/ahwaz.svg","emblems/ar.svg","emblems/ars.svg","emblems/atm.svg","emblems/bar.svg","emblems/bay.svg","emblems/br.svg","emblems/bvb.svg","emblems/che.svg","emblems/cn.svg","emblems/de.svg","emblems/es.svg","emblems/fr.svg","emblems/il.svg","emblems/iq.svg","emblems/ir.svg","emblems/jp.svg","emblems/juv.svg","emblems/kurdistan.svg","emblems/liv.svg","emblems/mci.svg","emblems/mun.svg","emblems/psg.svg","emblems/pt.svg","emblems/rma.svg","emblems/ru.svg","emblems/sy.svg","emblems/tr.svg","emblems/us.svg","fonts/fonts.css","fonts/rubik-arabic-wght-normal.woff2","fonts/rubik-latin-wght-normal.woff2","game.js","glyphs.js","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon.svg","icons/maskable-512.png","main.js","manifest.webmanifest","net.js","shared/ai.js","shared/chat.js","shared/engine.js","shared/league.js","shared/session.js","shared/themes.js","store.js","style.css","vendor/jsqr.js","vendor/qrcode.js"];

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

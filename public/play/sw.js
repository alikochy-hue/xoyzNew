// ملف مولّد بـ npm run stamp، لا تعدّله يدوياً.
const VERSION = 'xoyz-98ef67c7e6fe';
const FILES = ["./","account.js","audio.js","emblems/ae.svg","emblems/ahwaz.svg","emblems/aja.svg","emblems/ar.svg","emblems/ars.svg","emblems/atm.svg","emblems/bar.svg","emblems/bay.svg","emblems/be.svg","emblems/ben.svg","emblems/br.svg","emblems/bvb.svg","emblems/che.svg","emblems/cn.svg","emblems/de.svg","emblems/dz.svg","emblems/eg.svg","emblems/eng.svg","emblems/es.svg","emblems/fen.svg","emblems/fr.svg","emblems/gal.svg","emblems/hr.svg","emblems/il.svg","emblems/int.svg","emblems/iq.svg","emblems/ir.svg","emblems/it.svg","emblems/jo.svg","emblems/jp.svg","emblems/juv.svg","emblems/kr.svg","emblems/kurdistan.svg","emblems/liv.svg","emblems/ma.svg","emblems/mci.svg","emblems/mil.svg","emblems/mun.svg","emblems/nap.svg","emblems/new.svg","emblems/nl.svg","emblems/p-azad.svg","emblems/p-dilan.svg","emblems/p-hevi.svg","emblems/p-jaddo.svg","emblems/p-kawa.svg","emblems/p-leyla.svg","emblems/p-nana.svg","emblems/p-noor.svg","emblems/p-omar.svg","emblems/p-reem.svg","emblems/p-salim.svg","emblems/p-sami.svg","emblems/por.svg","emblems/psg.svg","emblems/pt.svg","emblems/qa.svg","emblems/rma.svg","emblems/rom.svg","emblems/ru.svg","emblems/sa.svg","emblems/spo.svg","emblems/sy.svg","emblems/tot.svg","emblems/tr.svg","emblems/us.svg","fonts/fonts.css","fonts/rubik-arabic-wght-normal.woff2","fonts/rubik-latin-wght-normal.woff2","game.js","glyphs.js","icons/apple-touch-icon.png","icons/icon-192.png","icons/icon-512.png","icons/icon.svg","icons/maskable-512.png","main.js","manifest.webmanifest","net.js","shared/ai.js","shared/chat.js","shared/engine.js","shared/league.js","shared/session.js","shared/themes.js","store.js","style.css","vendor/jsqr.js","vendor/qrcode.js"];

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

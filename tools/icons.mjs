// يولّد أيقونات PNG من icon.svg. يحتاج Playwright مثبتاً على الجهاز.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const dir = new URL('../public/play/icons/', import.meta.url).pathname;
const svg = readFileSync(dir + 'icon.svg', 'utf8');
const b = await chromium.launch(), p = await b.newPage();
for (const [name, size, pad, round] of [['icon-192', 192, 0, true], ['icon-512', 512, 0, true], ['maskable-512', 512, 0.1, false], ['apple-touch-icon', 180, 0.04, false]]) {
  await p.setViewportSize({ width: size, height: size });
  const s = round ? svg : svg.replace('rx="110"', 'rx="0"');
  await p.setContent(`<style>*{margin:0}body{background:${round ? 'transparent' : '#8ca294'};display:grid;place-items:center;height:100vh}svg{display:block;width:${100 - pad * 200}%;height:${100 - pad * 200}%}</style>${s}`);
  await p.screenshot({ path: `${dir}${name}.png`, omitBackground: round });
}
await b.close();

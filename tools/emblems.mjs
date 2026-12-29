// يرسم شعارات الأندية المبسّطة وعلمَي كردستان وعربستان. تصاميم خاصة باللعبة: ألوان النادي واختصاره، وليست الشعار الرسمي.
import { writeFileSync } from 'node:fs';
const dir = new URL('../public/play/emblems/', import.meta.url).pathname;
const save = (id, body) => writeFileSync(`${dir}${id}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">${body}</svg>\n`);

const SHAPE = { shield: '<path d="M10 7H90V52C90 75 73 89 50 97 27 89 10 75 10 52z"/>', round: '<circle cx="50" cy="50" r="46"/>' };
const text = (t, y, fill, size = 31) => `<text x="50" y="${y}" fill="${fill}" font-family="Arial,Helvetica,sans-serif" font-weight="900" font-size="${size}" text-anchor="middle" textLength="${t.length * size * 0.7}" lengthAdjust="spacingAndGlyphs">${t}</text>`;
const stripes = (a, b, n) => Array.from({ length: n }, (_, i) => `<path fill="${i % 2 ? b : a}" d="M${(i * 100) / n} 0h${100 / n + 0.3}v100h-${100 / n + 0.3}z"/>`).join('');
const fill = (c) => `<path fill="${c}" d="M0 0h100v100H0z"/>`;
const band = (c, y, h) => `<path fill="${c}" d="M0 ${y}h100v${h}H0z"/>`;
const club = (id, shape, edge, art) => save(id, `<clipPath id="c">${SHAPE[shape]}</clipPath><g clip-path="url(#c)">${art}</g><g fill="none" stroke="${edge}" stroke-width="6">${SHAPE[shape]}</g>`);

club('rma', 'round', '#d8a937', fill('#fbfaf5') + '<path fill="#6a5aa8" d="M0 78 78 0H100V14L14 100H0z" opacity=".32"/>' + text('RMA', 61, '#22356f'));
club('juv', 'shield', '#a3aaa6', stripes('#fff', '#16181a', 7) + band('#16181a', 34, 34) + text('JUV', 62, '#fff'));
club('bar', 'shield', '#e3b23a', stripes('#1d4796', '#9c1f45', 5) + band('#e3b23a', 14, 32) + text('BAR', 41, '#1d2c5c', 29));
club('atm', 'shield', '#1f3f82', stripes('#cf2e3a', '#fff', 7) + band('#1f3f82', 0, 44) + text('ATM', 38, '#fff', 29));
club('psg', 'round', '#d9c9a0', fill('#12305f') + '<path fill="#fff" d="M32 0h36v100H32z"/><path fill="#d0303f" d="M37 0h26v100H37z"/>' + band('#12305f', 34, 32) + text('PSG', 61, '#fff'));
club('bay', 'round', '#c62f3c', fill('#c62f3c') + '<path fill="#fff" d="M0 66h100v34H0z"/><path fill="#2f73b8" d="M20 66h15l-8 17zM45 66h15l-8 17zM70 66h15l-8 17zM33 83h14l-7 14zM57 83h14l-7 14z"/>' + text('BAY', 54, '#fff'));
club('bvb', 'round', '#17181a', fill('#f6d92f') + text('BVB', 61, '#17181a'));
club('che', 'round', '#f3f3ee', fill('#1f4fa3') + '<circle cx="50" cy="50" r="34" fill="none" stroke="#d6ae48" stroke-width="3"/>' + text('CHE', 60, '#fff', 27));
club('liv', 'shield', '#1d7f6d', fill('#bf2434') + band('#fff', 72, 5) + text('LIV', 58, '#fff', 34));
club('ars', 'shield', '#c9a24a', fill('#cf2734') + '<path fill="#fff" d="M0 0h20v100H0zM80 0h20v100H80z"/>' + band('#24365f', 60, 9) + text('ARS', 53, '#fff', 27));
club('mci', 'round', '#1f3563', fill('#8fc3e6') + band('#fff', 70, 30) + text('MCI', 60, '#1f3563'));
club('mun', 'shield', '#f2c832', fill('#c9252f') + band('#f2c832', 0, 30) + band('#1b1b1d', 72, 28) + text('MUN', 63, '#fff', 28));

const flag = (id, art) => save(id, `<clipPath id="c"><circle cx="50" cy="50" r="50"/></clipPath><g clip-path="url(#c)">${art}</g>`);
const star = (n, R, r, turn = 0) => Array.from({ length: n * 2 }, (_, i) => { const a = turn - Math.PI / 2 + (i * Math.PI) / n, k = i % 2 ? r : R; return `${(50 + k * Math.cos(a)).toFixed(2)} ${(50 + k * Math.sin(a)).toFixed(2)}`; }).join('L');
// شمس كردستان: 21 شعاعاً
flag('kurdistan', band('#e02b2f', 0, 33.4) + band('#fff', 33.4, 33.2) + band('#278e43', 66.6, 33.4) + `<path fill="#fdbd10" d="M${star(21, 27, 15)}z"/><circle cx="50" cy="50" r="14" fill="#fdbd10"/>`);
flag('ahwaz', band('#ce2230', 0, 33.4) + band('#fff', 33.4, 33.2) + band('#1d1d1b', 66.6, 33.4) + `<circle cx="50" cy="50" r="14" fill="#fff" stroke="#1c7f3f" stroke-width="3.6"/><path fill="#1c7f3f" d="M${star(8, 10, 5)}z"/>`);

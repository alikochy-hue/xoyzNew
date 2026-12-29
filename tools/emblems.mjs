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

// أندية أوروبية أخرى
const vstripes = (x, w, c) => `<path fill="${c}" d="M${x} 0h${w}v100H${x}z"/>`;
club('int', 'round', '#d6ae48', stripes('#1f58a8', '#17191c', 6) + band('#17191c', 34, 32) + text('INT', 61, '#fff'));
club('mil', 'round', '#d9d4c6', stripes('#c8242f', '#17191c', 6) + band('#fff', 34, 32) + text('MIL', 61, '#c8242f'));
club('nap', 'round', '#12305f', fill('#2f9ad6') + '<circle cx="50" cy="50" r="36" fill="none" stroke="#fff" stroke-width="4"/>' + text('NAP', 60, '#fff', 27));
club('rom', 'shield', '#e0a43a', fill('#8f1f33') + band('#e0a43a', 0, 42) + text('ROM', 36, '#8f1f33', 27) + `<circle cx="50" cy="66" r="13" fill="none" stroke="#e0a43a" stroke-width="5"/>`);
club('aja', 'round', '#c8242f', fill('#fff') + vstripes(30, 40, '#c8242f') + band('#fff', 35, 30) + text('AJA', 61, '#17191c'));
club('por', 'shield', '#d6ae48', stripes('#1f58a8', '#fff', 5) + band('#1f58a8', 30, 34) + text('POR', 58, '#fff'));
club('ben', 'round', '#d6ae48', fill('#d42a36') + '<path fill="#fff" d="M0 68h100v32H0z"/>' + text('BEN', 59, '#fff'));
club('spo', 'shield', '#e3c14b', fill('#1c7a4d') + band('#fff', 66, 7) + band('#fff', 80, 7) + text('SCP', 53, '#fff'));
club('tot', 'round', '#1b2a52', fill('#fbfbf8') + `<circle cx="50" cy="27" r="11" fill="none" stroke="#1b2a52" stroke-width="4"/><path d="M39 27h22M50 16v22" stroke="#1b2a52" stroke-width="3"/>` + text('TOT', 72, '#1b2a52'));
club('new', 'shield', '#3aa0d8', stripes('#17191c', '#fff', 7) + band('#17191c', 32, 34) + text('NEW', 60, '#fff', 29));
club('gal', 'round', '#d9d4c6', '<path fill="#f0a62b" d="M0 0h100L0 100z"/><path fill="#a5212f" d="M100 0v100H0z"/>' + text('GAL', 61, '#fff'));
club('fen', 'round', '#fff', stripes('#1d3570', '#f4d638', 5) + band('#1d3570', 34, 32) + text('FEN', 61, '#fff'));

// شخصيات كرتونية من خيالنا، لا تمثل أشخاصاً حقيقيين
const eye = (x) => `<ellipse cx="${x}" cy="47" rx="2.5" ry="3.200" fill="#26201d"/>`;
const smile = '<path d="M43 56q7 6.500 14 0" fill="none" stroke="#7d3b33" stroke-width="2.600" stroke-linecap="round"/>';
const grin = '<path d="M42 55h16q-1.500 8-8 8t-8-8z" fill="#fff" stroke="#7d3b33" stroke-width="1.800" stroke-linejoin="round"/>';
const brows = (c, y = 41) => `<path d="M38 ${y}q4-2.500 8 0M54 ${y}q4-2.500 8 0" fill="none" stroke="${c}" stroke-width="2.400" stroke-linecap="round"/>`;
const specs = (c) => `<g fill="none" stroke="${c}" stroke-width="2.400"><circle cx="42" cy="47" r="6.500"/><circle cx="58" cy="47" r="6.500"/><path d="M48.500 46.500q1.500-1 3 0"/></g>`;
const person = (id, { bg, skin, shirt, back = '', front = '', hair = '#2b211d', mouth = smile, extra = '', ears = true }) => save(id, `<clipPath id="c"><circle cx="50" cy="50" r="50"/></clipPath><g clip-path="url(#c)">${fill(bg)}${back}<path fill="${shirt}" d="M14 104c0-19 14-27 36-27s36 8 36 27z"/><path fill="${skin}" d="M42 62h16v15q-8 8-16 0z"/><path fill="#0002" d="M42 66q8 6 16 0v5q-8 6-16 0z"/>${ears ? `<circle cx="30.500" cy="48" r="4.500" fill="${skin}"/><circle cx="69.500" cy="48" r="4.500" fill="${skin}"/>` : ''}<path fill="${skin}" d="M31 42c0-14 8-21 19-21s19 7 19 21v5c0 13-8 22-19 22S31 60 31 47z"/>${front}${brows(hair)}${eye(42)}${eye(58)}<path d="M50 48.500q2.500 3 0 4" fill="none" stroke="#0003" stroke-width="1.800" stroke-linecap="round"/>${mouth}${extra}</g>`);
const S1 = '#f3cfae', S2 = '#e2ae84', S3 = '#c48a5f', S4 = '#8a5a3c';
const shortHair = (c) => `<path fill="${c}" d="M29 44c-2-18 8-27 21-27s24 8 21 27c-3-3-4-8-6-12-8 2-21 2-29-2-3 4-4 9-7 14z"/>`;
const longBack = (c) => `<path fill="${c}" d="M24 82c-2-14 2-26 2-38 0-18 10-28 24-28s24 10 24 28c0 12 4 24 2 38-16 5-36 5-52 0z"/>`;
const fringe = (c) => `<path fill="${c}" d="M29 45c-1-19 8-28 21-28s22 9 21 28c-3-7-7-12-13-15-6 6-18 8-24 8-2 2-4 4-5 7z"/>`;
const beard = (c) => `<path fill="${c}" d="M31 47c2 5 5 6 9 5 5-3 15-3 20 0 4 1 7 0 9-5 1 14-7 25-19 25S30 61 31 47z"/>`;
const stash = (c) => `<path fill="${c}" d="M50 53c-4-2.500-9-1-12 3 5 1.500 9 1.500 12-.5 3 2 7 2 12 .5-3-4-8-5.500-12-3z"/>`;

// آزاد: جمداني كردي وشارب
person('p-azad', { bg: '#a9c7b4', skin: S2, shirt: '#8a7350', front: '<path fill="#f4f1ea" d="M25 37c0-15 11-23 25-23s25 8 25 23c-15-6-35-6-50 0z"/><path d="M27 31q23-11 46 0M30 25q20-9 40 0M36 19l-7 16M50 16v17M64 19l7 16" fill="none" stroke="#2a2a2a" stroke-width="2.200"/><path fill="#2a2a2a" d="M25 37c15-7 35-7 50 0l-1 3c-15-6-33-6-48 0z"/>', extra: stash('#2b211d'), mouth: '' });
person('p-leyla', { bg: '#eac3b4', skin: S1, shirt: '#b3475c', hair: '#4a2a1c', back: longBack('#4a2a1c'), front: fringe('#4a2a1c'), ears: false });
person('p-salim', { bg: '#e8d7a6', skin: S3, shirt: '#f6f3ec', back: '<path fill="#fbfaf6" d="M22 84c-1-14 3-28 3-42 0-17 11-26 25-26s25 9 25 26c0 14 4 28 3 42z"/>', front: '<path fill="#fbfaf6" d="M27 42c0-18 10-27 23-27s23 9 23 27c-13-9-33-9-46 0z"/><path d="M27 36q23-12 46 0M28 31q22-11 44 0" fill="none" stroke="#26221f" stroke-width="3"/>', extra: beard('#2b211d') + '<path d="M44 57.500q6 4 12 0" stroke="#d98f7f" stroke-width="2.600" fill="none" stroke-linecap="round"/>', mouth: '', ears: false });
person('p-noor', { bg: '#bfd3e6', skin: S1, shirt: '#33658a', hair: '#5a3a28', back: '<path fill="#3f7d9c" d="M22 88c0-12 4-26 4-42 0-19 10-30 24-30s24 11 24 30c0 16 4 30 4 42z"/>', front: '<path fill="#3f7d9c" fill-rule="evenodd" d="M27 48c0-21 9-32 23-32s23 11 23 32c0 18-10 26-23 26S27 66 27 48zm6 0c0 13 7 20 17 20s17-7 17-20c0-14-7-21-17-21s-17 7-17 21z"/><path fill="#356c88" d="M30 66c12 9 28 9 40 0l3 10c-14 8-32 8-46 0z"/>', ears: false });
person('p-omar', { bg: '#f0c989', skin: S2, shirt: '#2f5d8c', front: '<path fill="#2b211d" d="M30 45l-1-8h42l-1 8-4-6H34z"/><path fill="#c8453c" d="M28 37c0-14 9-21 22-21s22 7 22 21z"/><path fill="#9f322b" d="M26 35h36c6 0 13 2 16 5-9 1-35 1-52-1z"/><circle cx="50" cy="16" r="2.500" fill="#9f322b"/>', mouth: grin });
person('p-hevi', { bg: '#cfc0df', skin: S3, shirt: '#e0a83c', hair: '#2a1b16', back: '<g fill="#2a1b16"><circle cx="28" cy="34" r="13"/><circle cx="72" cy="34" r="13"/><circle cx="24" cy="52" r="12"/><circle cx="76" cy="52" r="12"/><circle cx="28" cy="68" r="10"/><circle cx="72" cy="68" r="10"/><circle cx="40" cy="22" r="13"/><circle cx="60" cy="22" r="13"/></g>', front: '<g fill="#2a1b16"><circle cx="36" cy="28" r="7"/><circle cx="46" cy="24" r="7"/><circle cx="56" cy="24" r="7"/><circle cx="65" cy="29" r="7"/></g>', mouth: grin, ears: false });
person('p-jaddo', { bg: '#b9cfc0', skin: S1, shirt: '#5d6b52', hair: '#e9e7e1', front: '<path fill="#e9e7e1" d="M28 50c-3-9-1-17 3-21 1 5 2 10 2 15zM72 50c3-9 1-17-3-21-1 5-2 10-2 15z"/>', extra: beard('#f1efe9') + stash('#dedbd3') + specs('#5b5148'), mouth: '' });
person('p-reem', { bg: '#f1cfd0', skin: S2, shirt: '#2f7d6d', hair: '#6b3f22', back: '<circle cx="50" cy="13" r="10" fill="#6b3f22"/>', front: shortHair('#6b3f22'), extra: specs('#33413c') });
person('p-kawa', { bg: '#c7d7a8', skin: S2, shirt: '#3b3f46', hair: '#5a2f18', front: shortHair('#5a2f18'), extra: beard('#5a2f18') + '<path fill="#fff" d="M43 56.500h14q-1.500 5.500-7 5.500t-7-5.500z"/>', mouth: '' });
person('p-dilan', { bg: '#b8dcd8', skin: S1, shirt: '#d2703f', hair: '#a4562a', back: '<path fill="#a4562a" d="M20 52q-5 16 1 32h9q3-16 0-32zM80 52q5 16-1 32h-9q-3-16 0-32z"/><path fill="#c24458" d="M20 72h11v5H20zM69 72h11v5H69z"/>', front: fringe('#a4562a'), extra: '<g fill="#d98f6a"><circle cx="38" cy="54" r="1"/><circle cx="35.500" cy="51.500" r="1"/><circle cx="62" cy="54" r="1"/><circle cx="64.500" cy="51.500" r="1"/></g>', mouth: grin });
person('p-sami', { bg: '#a8bfe0', skin: S4, shirt: '#e6e2d6', hair: '#1b1412', front: '<path fill="#1b1412" d="M30 41c-1-15 8-23 20-23s21 8 20 23c-3-6-6-9-9-10H39c-3 1-6 4-9 10z"/>', extra: '<path d="M27 46C25 25 36 12 50 12s25 13 23 34" fill="none" stroke="#2f3b46" stroke-width="4.500"/><rect x="22" y="41" width="9" height="15" rx="4" fill="#d9533f"/><rect x="69" y="41" width="9" height="15" rx="4" fill="#d9533f"/>', mouth: grin });
person('p-nana', { bg: '#ead9b9', skin: S2, shirt: '#7a4b86', hair: '#d9d6d0', back: '<circle cx="50" cy="15" r="11" fill="#d9d6d0"/>', front: '<path fill="#d9d6d0" d="M29 46c-2-19 8-28 21-28s23 9 21 28c-3-8-9-15-21-16-12 1-18 8-21 16z"/>', extra: specs('#8a3b52') });

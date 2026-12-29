// يرسم شعارات الأندية المبسّطة وعلم كردستان. تصاميم خاصة باللعبة: ألوان النادي واختصاره، وليست الشعار الرسمي.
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
const teenEye = (x) => `<ellipse cx="${x}" cy="47.500" rx="3" ry="3.900" fill="#26201d"/><circle cx="${x + 1}" cy="46" r="1" fill="#fff"/>`;
const blush = '<g fill="#d9583f" opacity=".22"><circle cx="37" cy="54.500" r="3.600"/><circle cx="63" cy="54.500" r="3.600"/></g>';
// coat: تفاصيل الثوب فوق القميص. teen: عينان أوسع ووجنتان، بلا لحية.
const person = (id, { bg, skin, shirt, coat = '', teen = false, back = '', front = '', hair = '#2b211d', mouth = smile, extra = '', ears = true }) => save(id, `<clipPath id="c"><circle cx="50" cy="50" r="50"/></clipPath><g clip-path="url(#c)">${fill(bg)}${back}<path fill="${shirt}" d="M14 104c0-19 14-27 36-27s36 8 36 27z"/><path fill="${skin}" d="M42 62h16v15q-8 8-16 0z"/><path fill="#0002" d="M42 66q8 6 16 0v5q-8 6-16 0z"/>${coat}${ears ? `<circle cx="30.500" cy="48" r="4.500" fill="${skin}"/><circle cx="69.500" cy="48" r="4.500" fill="${skin}"/>` : ''}<path fill="${skin}" d="M31 42c0-14 8-21 19-21s19 7 19 21v5c0 13-8 22-19 22S31 60 31 47z"/>${teen ? blush : ''}${front}${brows(hair)}${(teen ? teenEye : eye)(42)}${(teen ? teenEye : eye)(58)}<path d="M50 48.500q2.500 3 0 4" fill="none" stroke="#0003" stroke-width="1.800" stroke-linecap="round"/>${mouth}${extra}</g>`);
const S1 = '#f3cfae', S2 = '#e2ae84', S3 = '#c48a5f', S4 = '#8a5a3c';
const shortHair = (c) => `<path fill="${c}" d="M29 44c-2-18 8-27 21-27s24 8 21 27c-3-3-4-8-6-12-8 2-21 2-29-2-3 4-4 9-7 14z"/>`;
const fringe = (c) => `<path fill="${c}" d="M29 45c-1-19 8-28 21-28s22 9 21 28c-3-7-7-12-13-15-6 6-18 8-24 8-2 2-4 4-5 7z"/>`;
const beard = (c) => `<path fill="${c}" d="M31 47c2 5 5 6 9 5 5-3 15-3 20 0 4 1 7 0 9-5 1 14-7 25-19 25S30 61 31 47z"/>`;
const stash = (c) => `<path fill="${c}" d="M50 53c-4-2.500-9-1-12 3 5 1.500 9 1.500 12-.5 3 2 7 2 12 .5-3-4-8-5.500-12-3z"/>`;

const G = '#e0ac3a', G2 = '#b9822a', INK = '#2b211d';
const P = (fill, d, more = '') => `<path fill="${fill}" d="${d}"${more}/>`;
const L = (stroke, d, w = 2.4) => `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const dots = (fill, r, ...xy) => `<g fill="${fill}">${xy.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="${r}"/>`).join('')}</g>`;
const smirk = L('#d98f7f', 'M44 57.500q6 4 12 0', 2.6);
// لحية ملكية مجعدة طويلة، كما في نقوش تخت جمشيد
const royalBeard = (c, dark, len) => P(c, `M31 47c2 5 5 6 9 5 5-3 15-3 20 0 4 1 7 0 9-5 1 9 0 ${len - 58} -3 ${len - 50}q-16 7-32 0C31 ${len - 4} 30 56 31 47z`) + L(dark, `M36 60q3.500 3 7 0 3.500 3 7 0 3.500 3 7 0 3.500 3 7 0M36 67q3.500 3 7 0 3.500 3 7 0 3.500 3 7 0 3.500 3 7 0${len > 80 ? 'M37 74q3.250 3 6.500 0 3.250 3 6.500 0 3.250 3 6.500 0 3.250 3 6.500 0' : ''}`, 1.8);
const sideHair = (c) => dots(c, 6.5, [29, 45], [27, 54], [29, 63], [71, 45], [73, 54], [71, 63]);
// جمداني كردي: عمامة ملفوفة بنقش شبكي
const jamadani = (cloth, line, band) => P(cloth, 'M23 38c-1-17 11-26 27-26s28 9 27 26c-16-7-38-7-54 0z') + L(line, 'M26 31q24-12 48 0M29 23q21-10 42 0M36 16l-8 18M50 12v20M64 16l8 18M43 13l-5 18M57 13l5 18', 1.7) + P(band, 'M22 39c17-9 39-9 56 0l-2 4c-16-7-36-7-52 0z') + P(cloth, 'M75 33c7 3 9 11 7 21-4-2-8-8-9-15z') + L(line, 'M77 38l4 9M80 37l-5 6', 1.4);
// صدرية كردية (كوا) مفتوحة فوق قميص، وحزام قماش عريض
const kurdishVest = (c, sash) => P(c, 'M12 104c0-19 13-26 29-27l5 27zM88 104c0-19-13-26-29-27l-5 27z') + P(sash, 'M38 92h24v12H38z') + L('#0003', 'M38 96h24M38 100h24', 1.4);
const persianRobe = (trim) => L(trim, 'M36 79l14 20 14-20', 5) + L(trim, 'M20 89q6-7 12-9M80 89q-6-7-12-9', 3);

// ---------- الرجال ----------
person('p-azad', { bg: '#a9c7b4', skin: S2, shirt: '#e9dfc8', coat: kurdishVest('#8a7350', '#a33d3d'), front: jamadani('#f4f1ea', '#2a2a2a', '#2a2a2a'), extra: stash(INK), mouth: '' });
person('p-kourosh', { bg: '#e6c9a0', skin: S2, shirt: '#6c2a57', coat: persianRobe(G), back: sideHair('#241a16'), front: P('#241a16', 'M29 36c0-12 8-17 21-17s21 5 21 17z') + P(G, 'M27 38V20l7.500 7L42 15l8 10 8-10 7.500 12 7.500-7v18q-23-8-46 0z') + dots('#b3303d', 2.4, [50, 31]) + dots('#2f7d8c', 2, [37, 33], [63, 33]), extra: royalBeard('#241a16', '#5a463c', 80) + smirk, mouth: '', ears: false });
person('p-qobad', { bg: '#b9c4d6', skin: S1, shirt: '#2f3b4c', coat: P('#fff', 'M41 77l9 25 9-25-9 6z') + P('#b3303d', 'M47.500 84h5l2.500 20h-10z') + L('#1f2834', 'M40 77l8 26M60 77l-8 26', 3), front: shortHair('#3a2a20'), extra: beard('#3a2a20') + specs('#20262c') + P('#fff', 'M43 56.500h14q-1.500 5-7 5t-7-5z'), hair: '#3a2a20', mouth: '' });
person('p-darius', { bg: '#8fb7c9', skin: S3, shirt: '#1f4d7a', coat: persianRobe(G), back: sideHair('#17110f'), front: P(G, 'M27 38 25 9q25-7 50 0l-2 29q-23-8-46 0z') + L(G2, 'M33 9v23M39.500 7.500v22M46 7v22M54 7v22M60.500 7.500v22M67 9v23', 2) + P('#1f4d7a', 'M27 38l-.5-6q23.500-8 47 0l-.5 6q-23-8-46 0z'), extra: royalBeard('#17110f', '#54443b', 88) + smirk, mouth: '', ears: false });
person('p-ardeshir', { bg: '#d9b3a6', skin: S2, shirt: '#59636b', coat: L('#8f9aa2', 'M22 88q7 5 14 0 7 5 14 0 7 5 14 0 7 5 14 0M20 95q7.500 5 15 0 7.500 5 15 0 7.500 5 15 0 7.500 5 15 0', 2.4), back: P('#8f9aa2', 'M25 42h50l3 34q-28 8-56 0z') + L('#6d7880', 'M24 54h52M24 64h52', 2), front: P('#b9c3c9', 'M27 41c-1-17 9-26 23-26s24 9 23 26c-14-6-32-6-46 0z') + P(G, 'M26 42c15-8 33-8 48 0v-6c-15-7-33-7-48 0zM47 15h6v26h-6z') + `<circle cx="50" cy="10" r="6" fill="#b3303d"/>`, extra: beard('#3f2a1e') + smirk, hair: '#3f2a1e', mouth: '', ears: false });
person('p-bahram', { bg: '#cddba6', skin: S3, shirt: '#f0ead9', coat: kurdishVest('#39424a', '#3c7a56'), front: jamadani('#f7f1ec', '#c0303a', '#c0303a'), extra: beard(INK) + smirk, mouth: '' });
person('p-siavash', { bg: '#a7d3cf', skin: S1, teen: true, shirt: '#4a5fa5', coat: P('#3c4e8a', 'M33 79q17 16 34 0l5 5q-22 21-44 0z') + L('#fff', 'M44 91v8M56 91v8', 2), hair: '#4f2f1a', front: P('#4f2f1a', 'M30 45c-3-9-3-16 0-20-2-3 1-8 6-7 2-6 9-7 13-4 5-4 13-3 15 1 7-1 10 5 8 10 2 5 1 12-2 20-2-6-3-10-6-14-5 3-10 1-13-2-4 4-10 4-14 1-4 4-6 9-7 15z') + L('#7a4c2c', 'M39 22q4-4 8-2M54 19q5-2 8 2', 2) });
person('p-rostam', { bg: '#efc27f', skin: S2, shirt: '#8c4a2f', coat: P('#e3a653', 'M12 104c0-17 11-24 24-26l8 9-10 17zM88 104c0-17-11-24-24-26l-8 9 10 17z') + dots('#4a2a18', 2, [22, 92], [30, 87], [28, 97], [78, 92], [70, 87], [72, 97]), hair: '#8e3c1c', back: P('#e3a653', 'M22 72c-3-14 0-32 4-40h48c4 8 7 26 4 40l-8 6H30z'), front: '<circle cx="30" cy="17" r="7" fill="#e3a653"/><circle cx="70" cy="17" r="7" fill="#e3a653"/>' + dots('#8c4a2f', 3.2, [30, 17], [70, 17]) + P('#e3a653', 'M25 41c-2-19 9-28 25-28s27 9 25 28c-15-8-35-8-50 0z') + dots('#4a2a18', 2.1, [34, 24], [42, 19], [58, 19], [66, 24], [31, 32], [69, 32], [50, 17]) + dots('#26201d', 2, [43, 27], [57, 27]) + P('#4a2a18', 'M46.500 30.500h7l-3.500 4z') + P('#fff', 'M31 38l3 7 3-9zM69 38l-3 7-3-9z'), extra: P('#a5481f', 'M31 47c2 5 5 6 9 5 5-3 15-3 20 0 4 1 7 0 9-5 2 14-3 24-9 30l-10-7-10 7c-6-6-11-16-9-30z') + stash('#8e3c1c'), mouth: '', ears: false });
person('p-jamshid', { bg: '#f0d58c', skin: S2, shirt: '#b8483a', coat: P('#fff', 'M40 77l10 12 10-12 3 4-13 14-13-14z') + dots('#fff', 1.4, [26, 94], [34, 98], [66, 98], [74, 94]), front: shortHair('#1d1715'), extra: stash('#1d1715') + '<g fill="#22262b"><path d="M33 42h15v5q0 6-7.500 6T33 47zM52 42h15v5q0 6-7.500 6T52 47z"/><path d="M46 42h8v2.500h-8z"/></g>' + L('#fff8', 'M36 45l3-1.500M55 45l3-1.500', 1.4) + L('#7d3b33', 'M45 61q5 3 10 0', 2.4), mouth: '' });
person('p-fereydoun', { bg: '#c9bfae', skin: S1, shirt: '#e8e0cd', coat: P('#6f5b46', 'M12 104c0-19 13-26 28-27l4 27zM88 104c0-19-13-26-28-27l-4 27z'), hair: '#efece5', front: P('#efece5', 'M28 52c-3-7-2-13 1-17h42c3 4 4 10 1 17l-4-12H32z') + P('#8a5f3c', 'M28 37c-1-16 7-25 22-25s23 9 22 25c-13-5-31-5-44 0z') + P('#6d492d', 'M26 39c15-8 33-8 48 0v-6c-15-7-33-7-48 0z'), extra: P('#f4f2ec', 'M31 47c2 5 5 6 9 5 5-3 15-3 20 0 4 1 7 0 9-5 2 17-6 33-19 35-13-2-21-18-19-35z') + stash('#dcd8cd') + L('#0003', 'M36 41l-3-1M64 41l3-1', 1.4), mouth: '' });
person('p-keykhosrow', { bg: '#c3b5dc', skin: S3, teen: true, shirt: '#2f7a6b', coat: persianRobe(G), hair: '#1b1412', back: P('#1b1412', 'M26 62c-2-10-1-18 2-26h44c3 8 4 16 2 26q-4 4-9 1V40H35v23q-5 3-9-1z'), front: P('#1b1412', 'M30 44c0-6 1-9 3-12h34c2 3 3 6 3 12-2-4-4-6-6-7H36c-2 1-4 3-6 7z') + P('#2c5fa8', 'M28 34c0-12 8-20 24-23 9 1 14 6 14 11 4 3 6 7 6 12-13-5-31-5-44 0z') + P(G, 'M27 37c15-8 31-8 46 0v-6c-15-7-31-7-46 0z') + `<circle cx="50" cy="31" r="3" fill="#b3303d"/>` });
person('p-arash', { bg: '#b5d59c', skin: S2, teen: true, shirt: '#c98a2e', coat: L('#5d3a22', 'M24 82 62 104', 6) + L('#7d3b2a', 'M36 79l14 14 14-14', 4), hair: '#2b1a12', back: L('#6b4528', 'M80 66 88 30', 3) + L('#6b4528', 'M75 66 80 28', 3) + P('#e9e3d3', 'M85 34l1-12 5 2-1 11zM77 32l1-12 5 1-1 12z'), front: P('#2b1a12', 'M29 46c-3-20 7-30 21-30 6-4 12-2 14 2 7 4 9 14 7 28-3-5-5-8-6-13H36c-2 5-4 8-7 13z') + P('#b3303d', 'M29 37q21-7 42 0v-6q-21-7-42 0z') + P('#b3303d', 'M71 32l9 3-3 4 5 4-11-5z'), mouth: grin });
person('p-esfandiar', { bg: '#9fb8e0', skin: S4, teen: true, shirt: '#e8e4d8', coat: P('#d9533f', 'M12 104c0-14 7-21 17-25l7 25zM88 104c0-14-7-21-17-25l-7 25z'), hair: '#1b1412', front: P('#1b1412', 'M30 41c-1-15 8-23 20-23s21 8 20 23c-3-6-6-9-9-10H39c-3 1-6 4-9 10z'), extra: '<path d="M27 46C25 25 36 12 50 12s25 13 23 34" fill="none" stroke="#2f3b46" stroke-width="4.500"/><rect x="22" y="41" width="9" height="15" rx="4" fill="#d9533f"/><rect x="69" y="41" width="9" height="15" rx="4" fill="#d9533f"/>', mouth: grin });
person('p-houshang', { bg: '#b9cfc0', skin: S1, shirt: '#5a6f8c', coat: P('#f3f0e8', 'M40 77l10 11 10-11 4 5-14 14-14-14z') + L('#3f5069', 'M50 95v9', 2), hair: '#a9a69f', front: P('#c9c6be', 'M28 52c-4-9-1-18 4-22 1 6 1 11 0 16zM72 52c4-9 1-18-4-22-1 6-1 11 0 16z'), extra: stash('#c9c6be') + specs('#5b4632') + L('#7d3b33', 'M45 61.500q5 3 10 0', 2.4), mouth: '' });
person('p-shapur', { bg: '#f0bfa0', skin: S2, teen: true, shirt: '#f3efe4', coat: kurdishVest('#2f6b7a', '#d08a2e'), hair: '#3a2418', front: P('#3a2418', 'M29 46c-1-8 0-13 2-16h38c2 3 3 8 2 16-2-5-4-8-6-9H35c-2 1-4 4-6 9z') + P('#fbf8f0', 'M29 34c0-12 8-18 21-18s21 6 21 18c-13-5-29-5-42 0z') + L('#b3303d', 'M31 30l5-4 5 3 5-4 4 3 4-3 5 4 5-3 5 4', 2.2) + L('#2f6b7a', 'M36 21q14-6 28 0', 2), mouth: grin });

// ---------- النساء ----------
person('p-anahita', { bg: '#f1cf9a', skin: S1, shirt: '#2f8f9d', coat: persianRobe(G) + dots(G, 2, [43, 77], [50, 80], [57, 77]), hair: '#241713', back: P('#241713', 'M20 92c-2-14 3-26 3-46 0-20 11-30 27-30s27 10 27 30c0 20 5 32 3 46-18 5-42 5-60 0z'), front: P('#241713', 'M29 47c-1-19 8-27 21-27s22 8 21 27c-3-9-10-15-21-17-11 2-18 8-21 17z') + P(G, 'M28 33 24 13l9 7 5-11 6 9 6-12 6 12 6-9 5 11 9-7-4 20q-22-9-44 0z') + dots('#2f8f9d', 2.3, [50, 22]) + dots('#b3303d', 1.8, [38, 24], [62, 24]), ears: false });
person('p-rudabeh', { bg: '#d6b6d8', skin: S2, shirt: '#b32f5b', coat: L(G, 'M36 79q14 16 28 0', 3) + dots(G, 2, [38, 84], [44, 88], [50, 89.500], [56, 88], [62, 84]) + P('#7a2f78', 'M12 104c0-15 8-22 19-25l6 25zM88 104c0-15-8-22-19-25l-6 25z'), hair: '#2a1a14', back: P('#7a2f78', 'M20 90c-1-14 3-28 3-46 0-20 11-31 27-31s27 11 27 31c0 18 4 32 3 46z'), front: P('#2a1a14', 'M29 46c0-10 2-15 6-18h30c4 3 6 8 6 18-3-8-10-13-21-15-11 2-18 7-21 15z') + P('#7a2f78', 'M25 36c0-16 10-24 25-24s25 8 25 24c-14-8-36-8-50 0z') + L('#e85d8f', 'M30 24q20-10 40 0', 2.6) + dots(G, 2.900, [29, 36], [35, 33.500], [42.500, 31.500], [50, 31], [57.500, 31.500], [65, 33.500], [71, 36]), ears: false });
person('p-tahmineh', { bg: '#bcd8e8', skin: S3, shirt: '#f1ede2', coat: L(G, 'M38 79l12 14 12-14', 3.500), hair: '#1d1310', back: P('#2f7d6d', 'M18 94c0-16 5-30 5-48 0-21 11-32 27-32s27 11 27 32c0 18 5 32 5 48z'), front: P('#1d1310', 'M30 47c0-11 5-18 20-20 15 2 20 9 20 20-4-8-10-13-20-15-10 2-16 7-20 15z') + P('#2f7d6d', 'M25 50c-2-24 8-37 25-37s27 13 25 37c-3-13-10-21-25-23-15 2-22 10-25 23z') + L(G, 'M31 34q19-13 38 0', 2.800) + P('#b3303d', 'M50 25l3.500 5-3.500 5-3.500-5z'), ears: false });
person('p-farangis', { bg: '#f3b9b9', skin: S1, teen: true, shirt: '#3b6fb0', coat: P('#f6f3ea', 'M37 79q13 13 26 0l4 4q-17 17-34 0z'), hair: '#b5622c', back: P('#b5622c', 'M62 20c14-6 26 2 24 20-1 12-6 20-13 24 3-10 2-22-6-32z') + `<circle cx="68" cy="23" r="4" fill="#3b6fb0"/>`, front: fringe('#b5622c'), extra: specs('#5a2f52'), mouth: grin });
person('p-katayoun', { bg: '#a9ddb8', skin: S2, teen: true, shirt: '#e07b2c', coat: P('#c0305a', 'M12 104c0-14 8-22 20-25l6 25zM88 104c0-14-8-22-20-25l-6 25z') + dots(G, 1.700, [44, 86], [50, 88], [56, 86], [47, 93], [53, 93]), hair: '#3a2015', back: P('#3a2015', 'M20 54q-4 18 2 38h9q3-18 0-38zM80 54q4 18-2 38h-9q-3-18 0-38z') + P('#e0ac3a', 'M20 78h11v5H20zM69 78h11v5H69z'), front: P('#3a2015', 'M29 50c-2-20 7-29 21-29s23 9 21 29c-3-9-9-15-21-18-12 3-18 9-21 18z') + P('#c0305a', 'M30 29c1-10 9-15 20-15s19 5 20 15c-12-5-28-5-40 0z') + dots(G, 2, [34, 30], [42, 27.500], [50, 26.500], [58, 27.500], [66, 30]) + dots('#fff', 1.500, [42, 20], [50, 18.500], [58, 20]), mouth: grin });

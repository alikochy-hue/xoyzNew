import { glyph, piece } from './play/glyphs.js';
document.querySelectorAll('[data-g]').forEach((e) => { e.innerHTML = [...e.dataset.g].map((s) => glyph(s)).join(''); });
// لقطة من جولة: خماسي على القطر
const cells = 'X.O.Y.XO.Y..X.OYO.X..O.YX', hit = [0, 6, 12, 18, 24];
document.querySelector('.demo').innerHTML = [...cells].map((c, i) => `<div class="cell${hit.includes(i) ? ' scored' : ''}" data-s="${c === '.' ? '' : c}" style="--i:${i}">${c === '.' ? '' : glyph(c)}</div>`).join('');
document.querySelector('.ems').innerHTML = ['kurdistan', 'rma', 'p-azad', 'bar', 'jp', 'p-katayoun', 'psg', 'p-rostam', 'juv', 'iq', 'p-anahita', 'liv'].map((e) => piece(e)).join('').replaceAll('src="', 'src="play/');

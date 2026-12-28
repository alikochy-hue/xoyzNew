import { glyph, heroArt } from './play/glyphs.js';
document.querySelectorAll('[data-art]').forEach((e) => e.insertAdjacentHTML('afterbegin', heroArt('xMidYMid meet')));
document.querySelectorAll('[data-g]').forEach((e) => { e.innerHTML = [...e.dataset.g].map((s) => glyph(s)).join(''); });
// لقطة من جولة: خماسي على القطر وثلاثي أفقي
const cells = 'X.O.Y.XO.Y..X.OYO.X..O.YX', hit = [0, 6, 12, 18, 24];
document.querySelector('.demo').innerHTML = [...cells].map((c, i) => `<div class="cell${hit.includes(i) ? ' scored' : ''}" data-s="${c === '.' ? '' : c}">${c === '.' ? '' : glyph(c)}</div>`).join('');

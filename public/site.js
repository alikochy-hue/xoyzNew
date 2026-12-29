import { glyph, piece } from '/play/glyphs.js';
import { pickLang } from '/play/i18n.js';
// العنوان الرئيسي بالعربية. الزائر لأول مرة ينتقل إلى لغته، ومن اختار لغة بنفسه تبقى له في الموقع واللعبة.
const want = pickLang();
if (location.pathname === '/' && want !== 'ar') location.replace(`/${want}/`);
document.querySelector('.langs').addEventListener('click', (e) => {
  const { lang } = e.target.dataset;
  if (lang) try { localStorage.setItem('xoyz_prefs', JSON.stringify({ ...JSON.parse(localStorage.getItem('xoyz_prefs') ?? '{}'), lang, picked: true })); } catch { /* التخزين ممنوع */ }
});
document.querySelectorAll('[data-g]').forEach((e) => { e.innerHTML = [...e.dataset.g].map((s) => glyph(s)).join(''); });
// لقطة من جولة: خماسي على القطر
const cells = 'X.O.Y.XO.Y..X.OYO.X..O.YX', hit = [0, 6, 12, 18, 24];
const demo = document.querySelector('.demo');
if (demo) demo.innerHTML = [...cells].map((c, i) => `<div class="cell${hit.includes(i) ? ' scored' : ''}" data-s="${c === '.' ? '' : c}" style="--i:${i}">${c === '.' ? '' : glyph(c)}</div>`).join('');
if (demo) document.querySelector('.ems').innerHTML = ['kurdistan', 'rma', 'p-azad', 'bar', 'jp', 'p-katayoun', 'psg', 'p-rostam', 'juv', 'iq', 'p-anahita', 'liv'].map((e) => piece(e)).join('').replaceAll('src="', 'src="/play/');

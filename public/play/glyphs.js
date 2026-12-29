import { THEMES } from './shared/themes.js';
// الرموز الأربعة والأيقونات كـ SVG، بلا صور خارجية.
const SHAPES = {
  X: '<path d="M25 25 75 75M75 25 25 75"/>',
  O: '<circle cx="50" cy="50" r="29"/>',
  Y: '<path d="M22 22 50 52 78 22M50 52V80"/>',
  Z: '<path d="M25 25H75L25 75H75"/>',
};
export const glyph = (s, cls = '') => `<svg class="glyph s${s} ${cls}" viewBox="0 0 100 100" aria-hidden="true">${SHAPES[s]}</svg>`;
const ROUND = new Set([...THEMES.nations.list, ...THEMES.people.list].map((e) => e[0]));
// قطعة اللاعب: حرفه، أو شعار ناديه، أو علمه.
export const piece = (em, sym) => (!em || SHAPES[em] ? glyph(em && SHAPES[em] ? em : sym) : `<img class="glyph em${ROUND.has(em) ? ' round' : ''}" src="emblems/${em}.svg" alt="" draggable="false">`);
// علامة المقعد: حرف اللاعب بلونه فوق قطعته المصوّرة، فلا يلتبس علمان أو وجهان متشابهان ولا يُعتمد على اللون وحده.
export const mark = (em, sym) => (!em || SHAPES[em] ? '' : `<svg class="mark" viewBox="0 0 100 100" aria-hidden="true">${SHAPES[sym]}</svg>`);

const I = {
  undo: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  play: '<path d="M7 4.5 19 12 7 19.5z"/>',
  menu: '<path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="3.4"/>',
  back: '<path d="m9 5 7 7-7 7"/>',
  sound: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18.5 6a8 8 0 0 1 0 12"/>',
  mute: '<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m16 9 5 6M21 9l-5 6"/>',
  chat: '<path d="M21 12a8 8 0 0 1-8 8H4l2-3a8 8 0 1 1 15-5z"/>',
  crown: '<path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor"/>',
  bot: '<rect x="4" y="8" width="16" height="11" rx="3"/><path d="M12 8V4M9 13h.01M15 13h.01" stroke-width="2.4"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  star: '<path d="M12 3l2.7 5.7 6.3.8-4.6 4.3 1.2 6.2L12 17l-5.6 3 1.2-6.2L3 9.5l6.3-.8z" fill="currentColor"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.5-4 3-6 6.5-6s6 2 6.5 6M16 4.8a3.5 3.5 0 0 1 0 6.4M18 14.5c2 .8 3.200 2.600 3.5 5.5"/>',
  gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  share: '<path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5v10h14V11h-1"/>',
  down: '<path d="M12 4v11M7.500 11l4.500 4.500 4.500-4.500M5 20h14"/>',
  book: '<path d="M12 6.500C10 5 7 4.500 3.500 4.800v13.400C7 18 10 18.500 12 20c2-1.500 5-2 8.500-1.800V4.800C17 4.500 14 5 12 6.500zM12 6.500V20"/>',
  cup: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 3.500 5M17 6h3c0 3-1 5-3.500 5M12 14v4M8 20h8"/>',
  scan: '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 12h8"/>',
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/>',
  whatsapp: '<path d="M4 20l1.200-4A8.300 8.300 0 1 1 8.200 19z"/><path d="M9 8.500c0 3.500 3 6.500 6.500 6.500l.8-1.800-2-1-.9.8a5 5 0 0 1-2.400-2.400l.8-.9-1-2z" fill="currentColor" stroke="none"/>',
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z" fill="currentColor"/>',
};
export const icon = (n) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

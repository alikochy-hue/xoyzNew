// الرموز الأربعة والأيقونات كـ SVG، بلا صور خارجية.
const SHAPES = {
  X: '<path d="M24 24 76 76M76 24 24 76"/>',
  O: '<circle cx="50" cy="50" r="29"/>',
  Y: '<path d="M22 22 50 52 78 22M50 52V80"/>',
  Z: '<path d="M25 25H75L25 75H75"/>',
};
export const glyph = (s, cls = '') =>
  `<svg class="glyph s${s} ${cls}" viewBox="0 0 100 100" aria-hidden="true"><g class="g3" transform="translate(0 5)">${SHAPES[s]}</g><g class="g2">${SHAPES[s]}</g><g class="g1" transform="translate(-3 -4)">${SHAPES[s]}</g></svg>`;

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
  bolt: '<path d="M13 3 5 14h6l-1 7 8-11h-6z" fill="currentColor"/>',
};
export const icon = (n) =>
  `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

// لوحة الغلاف: كوكب محلّق والرموز الأربعة على مداره.
export const heroArt = (fit = 'xMidYMid slice') => `
<svg class="hero-art" viewBox="${fit.includes('slice') ? '0 0 600 420' : '95 62 410 286'}" preserveAspectRatio="${fit}" aria-hidden="true">
  <defs>
    <linearGradient id="pl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff9a76"/><stop offset=".55" stop-color="#c2417c"/><stop offset="1" stop-color="#4a1d6b"/></linearGradient>
    <linearGradient id="rg" x1="0" x2="1"><stop offset="0" stop-color="#ffd98a"/><stop offset="1" stop-color="#ff8f6b"/></linearGradient>
    <clipPath id="pc"><circle cx="300" cy="205" r="118"/></clipPath>
  </defs>
  <path class="hill" d="M0 330Q150 250 330 318T600 280V420H0z" fill="#1d1540"/>
  <path class="hill" d="M0 372Q190 300 360 366T600 340V420H0z" fill="#291c55"/>
  <g class="hill"><circle cx="92" cy="92" r="20" fill="#3a2a72"/><circle cx="86" cy="86" r="14" fill="#4c3990"/></g>
  <path d="M116 246a190 46 -14 0 1 368 -84" fill="none" stroke="#7d3d63" stroke-width="16"/>
  <circle cx="300" cy="205" r="118" fill="url(#pl)"/>
  <g clip-path="url(#pc)">
    <path d="M170 150Q300 190 430 118V150Q300 224 170 184z" fill="#ffb58c" opacity=".55"/>
    <path d="M170 232Q300 268 430 206V226Q300 292 170 256z" fill="#7a2a6b" opacity=".6"/>
    <circle cx="352" cy="262" r="118" fill="none" stroke="#1a0f38" stroke-width="70" opacity=".35"/>
  </g>
  <path d="M116 246a190 46 -14 0 0 368 -84" fill="none" stroke="url(#rg)" stroke-width="16" stroke-linecap="round"/>
</svg>`;

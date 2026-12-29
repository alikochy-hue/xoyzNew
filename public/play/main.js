import { MODES, LEAGUE_MODES, SYMBOLS, results, teamOf } from './shared/engine.js';
import { Session, simulate } from './shared/session.js';
import { LEVELS } from './shared/ai.js';
import * as League from './shared/league.js';
import { QUICK } from './shared/chat.js';
import { THEMES, EMBLEMS, dress, isTheme } from './shared/themes.js';
import { glyph, piece, mark, icon } from './glyphs.js';
import { GameView, Remote, esc, who, gain, payagFor } from './game.js';
import { LANGS, CHOOSE, tr, count, setLang, pickLang, showName, keepName, dir, locale } from './i18n.js';
import { sum, tally } from './shared/stats.js';
import { Net, base, site, available as onlineOk } from './net.js';
import { qrcode } from './vendor/qrcode.js';
import { sfx, setSound, unlock } from './audio.js';
import * as store from './store.js';
import * as account from './account.js';
import { goodName, goodRecovery, MIN_PASS, MAX_PASS } from './shared/login.js';

const app = document.getElementById('app');
const dlg = document.getElementById('dialog');
const toastEl = document.getElementById('toast');
// كل نوع لعب وله لوحتان، والدوري لثلاثة أو أربعة.
const KINDS = [
  { name: 'لاعبان', opts: ['2'] }, { name: '3 لاعبين', opts: ['3', '3b'] }, { name: '4 لاعبين', opts: ['4', '4b'] },
  { name: 'فريقان', opts: ['4t', '4tb'] }, { name: 'دوري', opts: ['league3', 'league'] },
  { name: 'نظام الكلاسيكي الثنائي', opts: ['x3'] },
];
const isLeague = (m) => m.startsWith('league');
const optName = (m) => (isLeague(m) ? tr(m === 'league' ? '4 لاعبين' : '3 لاعبين') : tr('لوحة {0}×{0}', MODES[m].size));
const modeInfo = (m) => (m === 'league3' ? tr('6 مباريات ذهاباً وإياباً، ثم نهائي من جولتين بين الأول والثاني.') : m === 'league' ? tr('12 مباراة ذهاباً وإياباً، ثم نهائي من جولتين بين الأول والثاني.')
  : MODES[m].classic ? tr('اللعبة القديمة على لوحة 3×3: من يضع 3 قطع على خط واحد يفوز بالجولة. 3 جولات.')
  : tr('{0} جولات على لوحة {1}×{1}.', MODES[m].rounds, MODES[m].size) + (MODES[m].teams ? ' ' + tr('اللاعبان 1 و3 ضد 2 و4.') : ''));
const modeName = (m) => [tr(KINDS.find((k) => k.opts.includes(m)).name), optName(m)].join(tr('، '));
const seatCount = (m) => (m === 'league3' ? 3 : m === 'league' ? 4 : MODES[m].players);
const AUTO = /^(لاعب|روبوت) \d$/;

let view = null, session = null, ctx = null;   // ctx: معلومات المباراة المحلية { kind, me }
let L = null;                                   // الدوري الجاري
let held = null, opened = false, want = null;  // held: مباراة أونلاين خرج منها ومقعده محفوظ. want: ما اختاره بشأنها ولم يصل الخادم بعد
let net = null, remote = null, status = 'idle', pendingCode = null;
const muted = new Set();
let me = null, friends = null, top = null, queued = null, rankTab = 'world'; // الحساب العالمي
let setup = null, countdown = null, screen = 'home', installEvt = null, resultTimer = null;

// ---------- أدوات ----------
let toastTimer;
const ltr = (s) => '\u200e' + s; // حتى لا تنتقل # إلى نهاية المعرّف في سطر عربي
if (toastEl.showPopover) toastEl.popover = 'manual'; // فوق النافذة المفتوحة لا تحتها
function toast(t) { toastEl.textContent = t; toastEl.hidden = false; if (toastEl.popover) { toastEl.hidePopover(); toastEl.showPopover(); } clearTimeout(toastTimer); toastTimer = setTimeout(() => (toastEl.hidden = true), 2600); }

let answer = null;
function dialog(html, wide) {
  dlg.className = wide ? 'wide' : '';
  dlg.innerHTML = html;
  if (!dlg.open) dlg.showModal();
  guard();
}
const closeDialog = () => dlg.open && dlg.close();
dlg.addEventListener('close', () => { answer?.(false); answer = null; });
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog(); });
const ask = (title, text, yes = tr('نعم'), no = tr('إلغاء')) => {
  // لا نغلق النافذة المفتوحة أولاً: حدث close يصل متأخراً فيلغي السؤال الجديد.
  dialog(`<h2>${title}</h2><p>${text}</p><div class="row"><button class="btn main" data-a="yes">${yes}</button><button class="btn" data-a="close">${no}</button></div>`);
  return new Promise((r) => { answer = r; });
};

function stopView() {
  view?.destroy(); view = null;
  clearInterval(countdown); clearTimeout(resultTimer); resultTimer = null;
}
// شريط أفقي من الرموز. mine: المختار، taken: رموز الآخرين.
const strip = (theme, mine, taken, act, v = '') => `<div class="strip">${act === 'bot-set' || act.startsWith('all-') ? '' : `<button class="em-b all" data-a="em-all" data-v="${act}|${v}"><span>${THEMES[theme].list.length}</span><small>${tr('عرض الكل')}</small></button>`}${THEMES[theme].list.map(([id, key]) => [id, tr(key)]).map(([id, name]) => `<button class="em-b${id === mine ? ' on' : ''}" data-a="${act}" data-v="${v}${id}" aria-label="${name}" aria-pressed="${id === mine}"${id !== mine && taken.includes(id) ? ' disabled' : ''}>${piece(id)}<small>${name}</small></button>`).join('')}</div>`;
const seg = (label, items) => `<div class="seg" role="group" aria-label="${label}">${items.map(([act, v, text, on]) => `<button class="${on ? 'on' : ''}" data-a="${act}" data-v="${v}" aria-pressed="${on}">${text}</button>`).join('')}</div>`;
const themePicker = (cur, act) => seg(tr('شكل القطع'), Object.entries(THEMES).map(([id, t]) => [act, id, tr(t.name), id === cur]));
function show(name, html) {
  // إعادة رسم الشاشة نفسها تُبقي مكان التمرير كما هو.
  const y = screen === name ? app.scrollTop : 0, x = screen === name ? [...app.querySelectorAll('.strip')].map((e) => e.scrollLeft) : [];
  stopView();
  screen = name;
  app.innerHTML = html;
  app.scrollTop = y;
  app.querySelectorAll('.strip').forEach((e, i) => {
    if (x[i] !== undefined) { e.scrollLeft = x[i]; return; }
    const on = e.querySelector('.on')?.getBoundingClientRect(), b = e.getBoundingClientRect();
    if (on) e.scrollLeft += on.left + on.width / 2 - b.left - b.width / 2;
  });
  document.body.dataset.screen = name;
  guard();
}
const head = (title, back = 'home') => `<header class="top"><button class="ib" data-a="${back}" aria-label="${tr('رجوع')}">${icon('back')}</button><h1>${title}</h1></header>`;
const every = (fn) => { clearInterval(countdown); fn(); countdown = setInterval(fn, 250); };

// زر الرجوع في الهاتف: يغلق النافذة المفتوحة، أو يفتح قائمة المباراة، أو يعود شاشة. ومن الرئيسية يخرج.
const atRoot = () => !dlg.open && (screen === 'home' || screen === 'lang');
function guard() { if (!atRoot() && !history.state?.xoyz) history.pushState({ xoyz: 1 }, ''); }
window.addEventListener('popstate', () => {
  if (history.state?.xoyz) return;
  if (atRoot()) return history.back();
  if (dlg.open) closeDialog();
  else if (screen === 'game') A.menu();
  else (app.querySelector('.top [data-a]') ?? app.querySelector('[data-a=home],[data-a=leave],[data-a=league-table]'))?.click();
  guard();
});

// ---------- أول فتح: اللغة، ثم الحساب، ثم الرئيسية ----------
const bigLogo = () => `<h1 class="logo" dir="ltr" aria-label="X O Y Z">${SYMBOLS.map((s) => glyph(s)).join('')}</h1>`;
function langScreen() {
  const each = (f) => Object.keys(LANGS).map(f).join('');
  show('lang', `<section class="gate">${bigLogo()}<div class="ask">${each((l) => `<p lang="${l}" dir="auto">${CHOOSE[l]}</p>`)}</div>
  <div class="menu">${each((l) => `<button class="btn big" lang="${l}" data-a="start-lang" data-v="${l}">${LANGS[l]}</button>`)}</div></section>`);
}
function welcome() {
  show('welcome', `<section class="gate">${seg(tr('اللغة'), Object.entries(LANGS).map(([id, name]) => ['start-lang', id, name, id === store.prefs().lang]))}${bigLogo()}
  <div class="ask"><h2>${tr('سجّل حسابك')}</h2><p>${tr('الحساب يحفظ أرقامك وترتيبك العالمي وأصدقاءك، ويعمل على كل أجهزتك.')}</p></div>
  <div class="menu"><button class="btn main big" data-a="login" data-v="new">${tr('إنشاء حساب')}</button><button class="btn big" data-a="login" data-v="old">${tr('لدي حساب')}</button>
  ${account.hasGoogle() ? `<button class="btn big" data-a="google">${tr('المتابعة بحساب Google')}</button>` : ''}
  <button class="btn quiet" data-a="home">${tr('العب بلا حساب')}</button></div></section>`);
}
const siteLink = () => (site ? `<a class="btn main" href="${site}/play/" target="_blank" rel="noopener">${tr('افتح موقع اللعبة')}</a><p class="hint" dir="ltr">${site.replace('https://', '')}</p>` : '');
const installed = () => matchMedia('(display-mode:standalone)').matches || navigator.standalone === true;

// ---------- مباراة لم تكتمل ----------
// من خرج أو انقطع يجد مباراته كما تركها: يكملها أو يلغيها.
const brief = (seats, mode) => [mode, seats.map((s) => who(s.name)).join(tr('، '))].join(': ');
const savedLocal = () => { const g = store.game.load(); return g?.kind === 'local' ? g : null; };
function waiting() {
  if (held) return { go: 'held-go', no: 'held-ask', text: brief(held.seats, held.ranked ? tr('مباراة تصنيف') : modeName(held.mode)) };
  const g = savedLocal();
  return g && { go: 'continue', no: 'saved-ask', text: brief(g.seats, g.cfg.classic ? tr('نظام الكلاسيكي الثنائي') : tr('على هذا الجهاز')) };
}
const others = (m) => m?.phase === 'play' && m.match && m.match.phase !== 'matchEnd' && m.you >= 0 && m.seats.some((s, i) => s.id && i !== m.you);
function heldDialog() {
  const w = waiting();
  if (!w) return;
  const online = !!held, note = !online ? tr('الإلغاء يحذف هذه المباراة.') : others(held) ? tr('الإلغاء يُحسب عليك خسارة، ويكمل روبوت مكانك.') : tr('الإلغاء يُخرجك منها نهائياً.');
  dialog(`<h2>${tr('لديك مباراة لم تكتمل')}</h2><p>${w.text}</p><p class="hint">${tr('كل شيء فيها محفوظ كما تركته.')} ${note}</p><div class="row col"><button class="btn main big" data-a="${w.go}">${tr('إكمال المباراة')}</button><button class="btn" data-a="${online ? 'held-drop' : 'saved-drop'}">${tr('إلغاء المباراة')}</button></div>`);
}
const live = (on) => { if (!!store.prefs().live !== on) store.savePrefs({ live: on }); }; // له مقعد في مباراة جارية: يُسأل عنها عند الفتح التالي
function onHeld(m) {
  const first = !opened, was = want;
  opened = true; want = null;
  if (was === 'drop') return;
  toastEl.hidden = true;
  if (!m.game) {
    live(false);
    if (was === 'go') toast(tr('انتهت المباراة'));
    if (held) { held = null; if (screen === 'home') home(); }
    return;
  }
  const known = !!held && !first;
  held = m.game; live(true);
  if (was === 'go') return; // طلب الإكمال في الطريق
  pendingCode = null; queued = null; clearLink();
  if (['home', 'invited', 'queue'].includes(screen)) home();
  if ((!known || m.busy) && !session) heldDialog();
}

// ---------- الرئيسية ----------
function home() {
  session?.destroy(); session = null;
  const a = mine(), p = a ?? store.profile(), all = sum(...Object.values(myStats())), l = store.league.load(), wait = waiting();
  // لوحة حقيقية من وسط مباراة: رباعي للاعب الأول يوشك أن يصبح خماسياً.
  const demo = 'X.O.Y.X.OZ..X.OY..X.O.Z.', ems = heroEms();
  show('home', `
<section class="home">
  <header class="hbar">
    <button class="me" data-a="profile"><span class="ava">${piece(ems[0], 'X')}</span><span><b>${who(p.name || 'لاعب')}</b>${a ? `<small dir="ltr">${idOf(a.tag)}</small>` : `<small>${tr('بلا حساب')}</small>`}</span></button>
    ${a ? `<span class="stats"><span><b>${all.payag}</b> ${tr('Payag')}</span><span><b>${all.wins}</b> ${tr('فوز')}</span></span>` : `<button class="btn main small" data-a="login">${tr('إنشاء حساب')}</button>`}
    <button class="ib" data-a="settings" aria-label="${tr('الإعدادات')}">${icon('gear')}</button>
  </header>
  <div class="hero">
    ${bigLogo()}
    <div class="hboard"><div class="board" style="--n:5" aria-hidden="true">${[...demo.padEnd(25, '.')].map((c, i) => { const k = SYMBOLS.indexOf(c); return `<div class="cell${c === 'X' ? ' scored' : ''}" data-s="${k < 0 ? '' : c}" style="--i:${i}">${k < 0 ? '' : piece(ems[k], c) + mark(ems[k], c)}</div>`; }).join('')}</div></div>
  </div>
  <div class="menu">
    ${wait ? `<section class="nextm held"><b>${tr('لديك مباراة لم تكتمل')}</b><small>${wait.text}</small><div class="row"><button class="btn main" data-a="${wait.go}">${tr('إكمال المباراة')}</button><button class="btn" data-a="${wait.no}">${tr('إلغاء المباراة')}</button></div></section>` : ''}
    <button class="btn ${wait ? '' : 'main'}" data-a="online">${icon('users')} ${tr('العب مع أصدقائك أونلاين')}</button>
    <div class="row"><button class="btn" data-a="local">${tr('على هذا الجهاز')}</button>
    <button class="btn" data-a="league">${l ? tr('متابعة الدوري') : tr('دوري البطولة')}</button></div>
    <nav class="links">
      <button data-a="rules">${icon('book')}${tr('القواعد')}</button>
      <button data-a="ranks">${icon('cup')}${tr('الصدارة')}</button>
      ${account.enabled() ? `<button data-a="friends">${icon('users')}${tr('الأصدقاء')}${badge(me?.unread)}</button>` : ''}
      <button data-a="share-game">${icon('share')}${tr('شارك اللعبة')}</button>
      ${installed() ? '' : `<button data-a="install">${icon('down')}${tr('تثبيت')}</button>`}
    </nav>
  </div>
</section>`);
}
// رموز اللاعب المفضلة، من آخر طقم اختاره.
const heroEms = () => { const { theme, ems } = store.prefs(); return dress(isTheme(theme) ? theme : 'classic', SYMBOLS.map((_, i) => ems[i] ?? null)); };

const rules = () => `<h2>${tr('طريقة اللعب')}</h2>
<ol class="rules"><li>${tr('ضع رمزك في خانة فارغة حين يأتي دورك. لديك 40 ثانية.')}</li>
<li>${tr('اربط رموزك أفقياً أو عمودياً أو قطرياً لتسجل أهدافاً.')}</li>
<li>${tr('إطالة الخط تضيف قيمته الجديدة فوق ما سجلته: الثلاثي 2، فإن صار رباعياً +4 والمجموع 6، فإن صار خماسياً +7 والمجموع 13.')}</li>
<li>${tr('حركة تُكمل أكثر من خط تجمع قيمها كلها.')}</li>
<li>${tr('الجولة تنتهي بامتلاء اللوحة، والفوز لأعلى مجموع في كل الجولات.')}</li>
<li>${tr('الفوز بالمباراة 4 Payag، والتعادل 1، والخسارة 0.')}</li>
<li><b>${tr('نظام الكلاسيكي الثنائي')}</b>: ${modeInfo('x3')}</li></ol>
<div class="values">${[[3, 2, 'X'], [4, 4, 'O'], [5, 7, 'Y'], [6, 10, 'Z']].map(([n, v, s]) => `<div><span>${glyph(s).repeat(n)}</span><b>+${v}</b></div>`).join('')}</div>
<div class="row"><button class="btn main" data-a="close">${tr('فهمت')}</button></div>`;

const localRanks = () => {
  const l = store.board();
  return l.length
    ? `<p class="hint">${tr('أعلى 20 نتيجة على هذا الجهاز.')}</p><ol class="ranks">${l.map((e, i) => `<li><i>${i + 1}</i><span>${who(e.name)}</span><small>${e.date ? new Date(e.date).toLocaleDateString(locale(), { day: 'numeric', month: 'short' }) : ''}</small><b>${e.score}</b></li>`).join('')}</ol>`
    : `<div class="empty"><h2>${tr('لا نتائج بعد')}</h2><p>${tr('أكمل مباراة على هذا الجهاز لتظهر نتيجتك هنا.')}</p><button class="btn main" data-a="local">${tr('ابدأ مباراة')}</button></div>`;
};
const worldRanks = () => (top === null ? `<div class="empty"><p>${tr('جارٍ التحميل...')}</p></div>` : !top.length
  ? `<div class="empty"><h2>${tr('لا أحد في التصنيف بعد')}</h2><p>${tr('العب مباراة تصنيف لتكون الأول.')}</p><button class="btn main" data-a="ranked">${tr('ابحث عن خصم')}</button></div>`
  : `<p class="hint">${tr('الترتيب حسب Payag في مباريات التصنيف، ثم مجموع الأهداف.')}${me && me.wins + me.draws + me.losses ? ` ${tr('ترتيبك {0}.', me.rank)}` : ''}</p><ol class="ranks world">${top.map((e) => `<li class="${me?.tag === e.tag ? 'mine' : ''}"><i>${e.rank}</i><span>${who(e.name)}<small dir="ltr">${idOf(e.tag)}</small></span><small>${count(e.points, 'goal')}</small><b>${e.payag}</b></li>`).join('')}</ol>`);
function ranks() {
  const world = account.enabled() && rankTab === 'world';
  show('ranks', head(tr('لوحة الصدارة')) + `<div class="page">${account.enabled() ? `<div class="tabs"><button class="chip${world ? ' on' : ''}" data-a="tab" data-v="world">${tr('العالم')}</button><button class="chip${world ? '' : ' on'}" data-a="tab" data-v="local">${tr('هذا الجهاز')}</button></div>` : ''}<div id="ranklist">${world ? worldRanks() : localRanks()}</div></div>`);
}
function openRanks() { ranks(); if (account.enabled() && rankTab === 'world') { connect(); net.send({ t: 'top' }); } }

// ---------- الملف الشخصي ----------
// حسابي: كما وصل من الخادم، أو آخر نسخة محفوظة منه حين ينقطع الاتصال.
const mine = () => me ?? (account.signedIn() ? store.account.load() : null);
const myStats = () => { const a = mine(); return store.stats.view(a?.tag ?? '', a?.stats); };
const statGrid = (s) => `<dl class="pstats">${[['Payag', s.payag], ['مباريات', s.matches], ['فوز', s.wins],
  ...(s.matches > s.wins + s.draws + s.losses ? [] : [['تعادل', s.draws], ['خسارة', s.losses], ['جولات', s.rounds], ['جولات فزت بها', s.rounds_won], ['أهداف', s.goals], ['خماسيات', s.fives]])]
  .map(([k, v]) => `<div><dt>${tr(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const PLAY_NAMES = {
  ranked: 'التصنيف العالمي', public: 'خصم عشوائي وغرف عامة', room: 'غرف الأصدقاء', league: 'دوري أونلاين',
  classic: 'نظام الكلاسيكي الثنائي', bots: 'ضد الروبوت', device: 'مع أشخاص على جهاز واحد', dleague: 'دوري على الجهاز', old: 'نتائج قبل هذا التفصيل',
};
function profileScreen() {
  const a = mine(), stats = myStats(), open = [...document.querySelectorAll('.plays details[open]')].map((e) => e.dataset.k);
  const medal = (ic, name, about, n) => `<div>${icon(ic)}<b>${tr(name)}</b><small>${tr(about)}</small><span>${n}</span></div>`;
  const row = (k) => (stats[k]?.matches ? `<details data-k="${k}"${open.includes(k) ? ' open' : ''}><summary><span>${tr(PLAY_NAMES[k])}</span><small>${count(stats[k].matches, 'match')}</small></summary>${statGrid(stats[k])}</details>`
    : k === 'old' ? '' : `<p class="none"><span>${tr(PLAY_NAMES[k])}</span><small>${tr('لم تلعبه بعد')}</small></p>`);
  const all = sum(...Object.values(stats));
  show('profile', head(tr('ملفك الشخصي')) + `<div class="page">
  <section class="joinbox"><label class="field" for="pname">${tr('الاسم')}</label><div class="row"><input id="pname" maxlength="14" value="${esc(a?.name ?? store.profile().name)}" placeholder="${tr('اسمك في اللعبة')}" autocomplete="nickname"><button class="btn main" data-a="save-profile">${tr('حفظ')}</button></div>
  ${a ? `${myId(a.tag)}${stats.ranked?.matches ? `<div class="tagline"><span>${tr('ترتيبك العالمي')} <b>${a.rank}</b></span></div>` : ''}`
    : `<p class="hint">${tr('تلعب الآن بلا حساب، فأرقامك على هذا الجهاز وحده. أنشئ حساباً لتبقى محفوظة وتنتقل معك إلى أي جهاز.')}</p><button class="btn main" data-a="login">${tr('حساب جديد أو دخول')}</button>`}</section>
  <h2>${tr('المجموع')}</h2>${statGrid(all)}
  <h2>${tr('الأوسمة')}</h2><div class="medals">${medal('star', 'نامدار', 'أكثر ربطات خماسية', all.namdar)}${medal('bolt', 'پهلوان', 'أعلى مجموع أهداف', all.pahlawan)}</div>
  <h2>${tr('حسب نوع اللعب')}</h2>
  <div class="plays">${row('classic')}<h3>${tr('أونلاين')}</h3>${['ranked', 'public', 'room', 'league'].map(row).join('')}<h3>${tr('على الجهاز نفسه')}</h3>${['bots', 'device', 'dleague', 'old'].map(row).join('')}</div>
  ${me && account.hasPassword() ? `<h2>${tr('حماية الحساب')}</h2>${me.recovery ? '' : `<p>${tr('ليس لحسابك رمز استرجاع. أنشئه الآن لتعود إلى حسابك إن نسيت كلمة السر.')}</p>`}<div class="row"><button class="btn${me.recovery ? '' : ' main'}" data-a="new-recovery">${tr('رمز الاسترجاع')}</button><button class="btn" data-a="password">${tr('تغيير كلمة السر')}</button></div>` : ''}
  ${me ? `<div class="row"><button class="btn quiet" data-a="signout">${tr('تسجيل الخروج')}</button><button class="btn quiet" data-a="delete-account">${tr('حذف الحساب')}</button></div>` : ''}</div>`);
}
// الخادم يحسب مباريات الأونلاين لمن دخل حسابه، وما عداها يحسبه الجهاز ثم يرسل مجاميعه.
let flying = null;
function sync() {
  const p = me && net?.ready ? store.stats.pending(me.tag) : null;
  if (!p) return;
  flying = { n: Date.now(), kinds: p.stats };
  net.send({ t: 'sync', n: flying.n, ...p });
}
function note(kind, row) { store.stats.add(mine()?.tag ?? '', kind, row); sync(); }
// أول مرة على هذا الجهاز نعرض «حساب جديد»، وبعدها «دخول».
let loginWhy, signing = null;
function loginDialog(why = tr('الحساب يحفظ أرقامك وترتيبك العالمي وأصدقاءك، ويعمل على كل أجهزتك.'), fresh = !store.prefs().login, name = store.prefs().login ?? store.profile().name) {
  loginWhy = why; signing = null; afterLogin = null;
  dialog(`<h2>${fresh ? tr('حساب جديد') : tr('تسجيل الدخول')}</h2><p>${why}</p>
  <div class="seg"><button class="${fresh ? 'on' : ''}" data-a="login-tab" data-v="new">${tr('حساب جديد')}</button><button class="${fresh ? '' : 'on'}" data-a="login-tab" data-v="old">${tr('لدي حساب')}</button></div>
  <form data-f="login" data-new="${fresh ? 1 : ''}" novalidate><label class="field">${tr('اسم الدخول')}<input id="lname" maxlength="14" value="${esc(name)}" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
  ${passField(tr('كلمة السر'), fresh ? 'new' : 'current')}
  <p class="hint">${fresh ? tr('{0} خانات أو أكثر.', MIN_PASS) : tr('الاسم وكلمة السر اللذان أنشأت بهما حسابك.')}</p>
  <button class="btn main">${fresh ? tr('أنشئ الحساب') : tr('دخول')}</button></form>
  ${fresh ? '' : `<button class="btn quiet" data-a="forgot">${tr('نسيت كلمة السر؟')}</button>`}
  ${account.hasGoogle() ? `<button class="btn" data-a="google">${tr('المتابعة بحساب Google')}</button>` : ''}
  <button class="btn quiet" data-a="close">${tr('ليس الآن')}</button>`);
}
const passField = (label, auto) => `<label class="field">${label}<span class="peek"><input id="lpass" type="password" dir="ltr" maxlength="${MAX_PASS}" autocomplete="${auto}-password"><button type="button" class="btn" data-a="peek">${tr('إظهار')}</button></span></label>`;
function forgotDialog(name) {
  signing = null;
  dialog(`<h2>${tr('استرجاع الحساب')}</h2><p>${tr('اكتب اسم الدخول ورمز الاسترجاع الذي حفظته عند إنشاء الحساب، ثم كلمة سر جديدة.')}</p>
  <form data-f="recover" novalidate><label class="field">${tr('اسم الدخول')}<input id="lname" maxlength="14" value="${esc(name)}" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
  <label class="field">${tr('رمز الاسترجاع')}<input id="lcode" dir="ltr" maxlength="20" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
  ${passField(tr('كلمة السر الجديدة'), 'new')}<button class="btn main">${tr('غيّر كلمة السر وادخل')}</button></form>
  <button class="btn quiet" data-a="login" data-v="old">${tr('رجوع')}</button>`);
}
const passwordDialog = () => dialog(`<h2>${tr('تغيير كلمة السر')}</h2><form data-f="password" novalidate>${passField(tr('كلمة السر الجديدة'), 'new')}<p class="hint">${tr('{0} خانات أو أكثر.', MIN_PASS)}</p><button class="btn main">${tr('حفظ')}</button></form><button class="btn quiet" data-a="close">${tr('إلغاء')}</button>`);
const loginBusy = (on) => { const b = dlg.querySelector('form .btn.main'); if (b) b.disabled = on; };
async function logIn(name, pass, how = true) {
  try {
    if (!await account.withPassword(name, pass)) { loginBusy(false); return toast(tr('الاسم أو كلمة السر غير صحيحة')); }
  } catch (e) { loginBusy(false); return toast(e.status === 429 ? tr('محاولات كثيرة، انتظر دقيقة') : tr('تعذر الدخول، تحقق من الاتصال')); }
  store.savePrefs({ login: name });
  if (!store.profile().name) store.saveProfile({ name });
  freshLogin = how;
  closeDialog();
  connect();
  net.name = store.profile().name;
  if (net.ready) { net.send({ t: 'name', name: net.name }); authenticate(); }
  const then = afterLogin; afterLogin = null; then?.();
}
// إنشاء حساب أو استرجاعه: الخادم ينفذ، ثم ندخل بالاسم وكلمة السر نفسيهما.
function askServer(m) {
  loginBusy(true);
  const mine = signing = { name: m.name, pass: m.pass, old: m.t === 'recover' };
  connect();
  setTimeout(() => { if (signing === mine) { signing = null; loginBusy(false); toast(tr('تعذر الاتصال، حاول مرة أخرى')); } }, 15000);
  net.send(m);
}
// رد الخادم على إنشاء الحساب أو استرجاعه.
function onSignup(code) {
  const s = signing; signing = null;
  if (!s) return;
  if (code === 'ok') return logIn(s.name, s.pass, s.old ? 'back' : 'new');
  loginBusy(false);
  if (s.old) return toast({ weak: tr('كلمة السر سهلة، اختر أصعب منها'), slow: tr('محاولات كثيرة، حاول بعد ساعة') }[code] ?? tr('الاسم أو رمز الاسترجاع غير صحيح'));
  toast({ taken: tr('الاسم محجوز، جرّب اسماً آخر أو أضف إليه رقماً'), weak: tr('كلمة السر سهلة، اختر أصعب منها'), slow: tr('أُنشئت حسابات كثيرة، حاول بعد ساعة') }[code] ?? tr('تحقق من الاسم وكلمة السر'));
}
// then: ما كان يريده اللاعب، يُكمَل بعد الدخول.
let afterLogin = null;
const needAccount = (why, then) => {
  if (!account.enabled()) { toast(tr('الحسابات غير متاحة الآن. تحقق من الاتصال')); return false; }
  if (!me && !account.signedIn()) { loginDialog(why); afterLogin = then; return false; }
  return true;
};

// ---------- الأصدقاء والرسائل ----------
const idOf = (tag) => `ID ${esc(tag)}`;
const digits = (v) => v.replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x660).replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x6f0).trim();
const badge = (n) => (n ? `<i class="badge">${n > 99 ? '99+' : n}</i>` : '');
const myId = (tag) => `<div class="myid"><span><small>${tr('معرّفك')}</small><b dir="ltr">${esc(tag)}</b></span><button class="ib" data-a="copy-id" aria-label="${tr('انسخ المعرّف')}">${icon('copy')}</button><button class="ib" data-a="share-id" aria-label="${tr('أرسل معرّفك')}">${icon('share')}</button></div>`;
function friendsScreen() {
  if (!needAccount(tr('سجّل الدخول لتجد أصدقاءك بمعرّفهم وتراسلهم وتدعوهم إلى اللعب.'), friendsScreen)) return;
  clearTimeout(seenTimer);
  withAccount({ t: 'friends', ...(screen === 'talk' && { seen: talk.player.tag }) });
  drawFriends();
}
function drawFriends() {
  const l = friends ?? [], free = l.filter((f) => !f.blocked), pals = free.filter((f) => f.mine && f.back), asks = free.filter((f) => f.back && !f.mine);
  const sent = free.filter((f) => f.mine && !f.back), others = free.filter((f) => !f.mine && !f.back), blocked = l.filter((f) => f.blocked);
  const typed = document.getElementById('ftag')?.value ?? '', a = mine();
  const row = (f, act = '') => `<li><button class="pal" data-a="talk" data-v="${f.tag}"><span><b>${who(f.name)}</b>${f.on ? `<em>${tr('متصل')}</em>` : ''}</span>${f.at && !f.blocked ? `<small>${f.sent ? tr('أنت') + ': ' : ''}<bdi>${f.room ? tr('دعوة للعب') : esc(f.last)}</bdi></small>` : `<small dir="ltr">${idOf(f.tag)}</small>`}</button>${badge(f.unread)}${act}</li>`;
  const list = (title, rows, act) => (rows.length ? `<h2>${title}</h2><ul class="flist">${rows.map((f) => row(f, act?.(f))).join('')}</ul>` : '');
  const chip = (act, label, on) => (f) => `<button class="chip${on ? ' on' : ''}" data-a="${act}" data-v="${f.tag}">${label}</button>`;
  show('friends', head(tr('الأصدقاء')) + `<div class="page">
  ${a ? myId(a.tag) : ''}
  <form class="joinbox" data-f="friend" novalidate><label class="field" for="ftag">${tr('ابحث عن لاعب بمعرّفه')}</label><div class="row"><input id="ftag" dir="ltr" inputmode="numeric" maxlength="12" placeholder="12345678" autocomplete="off" value="${esc(typed)}"><button class="btn main">${tr('ابحث')}</button></div>
  <p class="hint">${tr('راسله أو ادعه إلى اللعب أو أضفه صديقاً.')}</p></form>
  ${list(tr('طلبات صداقة'), asks, (f) => chip('befriend', tr('قبول'), true)(f) + chip('unfriend', tr('رفض'))(f))}
  ${list(tr('أصدقاؤك'), pals, (f) => (f.on ? chip('invite', tr('ادعُه'), true)(f) : ''))}
  ${list(tr('رسائل من لاعبين آخرين'), others)}
  ${list(tr('طلبات أرسلتها'), sent, chip('unfriend', tr('إلغاء')))}
  ${list(tr('المحظورون'), blocked, chip('unblock', tr('إلغاء الحظر')))}
  ${friends === null ? `<p class="hint">${tr('جارٍ التحميل...')}</p>` : l.length ? '' : `<div class="empty"><h2>${tr('لا أصدقاء بعد')}</h2><p>${tr('أرسل معرّفك لصديقك واطلب معرّفه.')}</p></div>`}</div>`);
}
function playerCard(p) {
  const btn = (act, label, ic = '', cls = '') => `<button class="btn ${cls}" data-a="${act}" data-v="${p.tag}">${ic && icon(ic)} ${label}</button>`;
  dialog(`<h2>${who(p.name)}</h2><p class="pid"><b dir="ltr">${idOf(p.tag)}</b>${p.on ? `<em>${tr('متصل')}</em>` : ''}</p>
  <dl class="pstats">${[['رصيد التصنيف', p.payag], ['مباريات أونلاين', p.matches], ['فوز أونلاين', p.wins], ...(p.rank ? [['الترتيب العالمي', p.rank]] : [])].map(([k, v]) => `<div><dt>${tr(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
  ${p.blocked ? btn('unblock', tr('إلغاء الحظر'), '', 'main') : `<div class="row">${btn('talk', tr('رسالة'), 'chat', 'main')}${btn('invite', tr('دعوة للعب'), 'play')}</div>
  ${p.mine && p.back ? '' : p.mine ? `<p class="hint">${tr('أرسلت له طلب صداقة ولم يرد بعد.')}</p>` : btn('befriend', p.back ? tr('قبول طلب الصداقة') : tr('إضافة صديق'), 'users')}
  <div class="row">${p.mine ? btn('unfriend', p.back ? tr('إزالة من الأصدقاء') : tr('إلغاء الطلب'), '', 'quiet') : ''}${btn('block', tr('حظر'), '', 'quiet')}</div>`}
  <button class="btn quiet" data-a="close">${tr('إغلاق')}</button>`);
}
let talk = null, sending = false, seenTimer = null; // المحادثة المفتوحة { player, list }
function openTalk(tag) {
  closeDialog();
  talk = { player: (friends ?? []).find((f) => f.tag === tag) ?? found ?? { tag, name: '' }, list: null };
  if (talk.player.tag !== tag) talk.player = { tag, name: '' };
  sending = false;
  withAccount({ t: 'talk', tag });
  drawTalk();
}
const bubbleOf = (m) => {
  const at = new Date(m.at), today = at.toDateString() === new Date().toDateString(), fresh = Date.now() - at < 3_600_000;
  return `<li class="${m.mine ? 'mine' : ''}"><p dir="auto">${m.room ? tr('دعوة للعب، غرفة {0}', `<bdi>${esc(m.room)}</bdi>`) : esc(m.body)}</p>${m.room && !m.mine && fresh ? `<button class="chip on" data-a="join-invite" data-v="${esc(m.room)}">${tr('انضم')}</button>` : ''}<time>${at.toLocaleString(locale(), { ...(today ? {} : { day: 'numeric', month: 'short' }), hour: '2-digit', minute: '2-digit' })}</time></li>`;
};
function drawTalk() {
  const { player: p, list } = talk, typed = document.getElementById('dm')?.value ?? '';
  show('talk', `<div class="talk"><header class="top"><button class="ib" data-a="friends" aria-label="${tr('رجوع')}">${icon('back')}</button><h1>${who(p.name || '...')}<small dir="ltr">${idOf(p.tag)}</small></h1>${p.on ? `<em>${tr('متصل')}</em>` : ''}<button class="ib" data-a="find" data-v="${p.tag}" aria-label="${tr('بطاقة اللاعب')}">${icon('menu')}</button></header>
  <ul class="msgs">${list === null ? `<li class="note">${tr('جارٍ التحميل...')}</li>` : list.length ? list.map(bubbleOf).join('') : `<li class="note">${tr('لا رسائل بعد. اكتب أول رسالة.')}</li>`}</ul>
  ${p.blocked ? `<div class="say"><button class="btn" data-a="unblock" data-v="${p.tag}">${tr('إلغاء الحظر')}</button></div>`
    : `<form class="say" data-f="dm" novalidate><button type="button" class="ib" data-a="invite" data-v="${p.tag}" aria-label="${tr('دعوة للعب')}">${icon('play')}</button><input id="dm" dir="auto" maxlength="300" enterkeyhint="send" autocomplete="off" placeholder="${tr('اكتب رسالة')}" aria-label="${tr('اكتب رسالة')}" value="${esc(typed)}"><button class="btn main"${sending ? ' disabled' : ''}>${tr('إرسال')}</button></form>`}</div>`);
  const ul = app.querySelector('.msgs'); ul.scrollTop = ul.scrollHeight;
}
function onDm(m) {
  const open = screen === 'talk' && talk.player.tag === m.tag;
  if (open && talk.list && !talk.list.some((x) => x.id === m.msg.id)) {
    talk.list.push(m.msg);
    if (m.msg.mine && sending) { sending = false; document.getElementById('dm').value = ''; }
    const ul = app.querySelector('.msgs'), low = ul.scrollHeight - ul.scrollTop - ul.clientHeight < 120;
    ul.querySelector('.note')?.remove(); ul.insertAdjacentHTML('beforeend', bubbleOf(m.msg));
    if (low || m.msg.mine) ul.scrollTop = ul.scrollHeight;
    const go = app.querySelector('.say .btn.main'); if (go) go.disabled = sending;
  }
  if (screen === 'friends') withAccount({ t: 'friends' });
  if (m.msg.mine) return;
  if (!m.msg.room) sfx('chat');
  if (open) { clearTimeout(seenTimer); seenTimer = setTimeout(() => { if (screen === 'talk' && talk.player.tag === m.tag) net?.send({ t: 'seen', tag: m.tag }); }, 1200); }
  else if (!m.msg.room) toast(`${showName(m.name)}: ${m.msg.body.length > 60 ? m.msg.body.slice(0, 60) + '…' : m.msg.body}`);
}
function setUnread(n) { if (me) me.unread = n; if (screen === 'home') { const b = app.querySelector('.links [data-a=friends]'); b?.querySelector('.badge')?.remove(); b?.insertAdjacentHTML('beforeend', badge(n)); } }
let found = null; // آخر لاعب بُحث عنه

// ---------- الإعداد ----------
function openSetup(kind) {
  const p = store.profile(), { theme, ems } = store.prefs(), t = isTheme(theme) ? theme : 'classic';
  setup = { kind, mode: kind === 'league' ? 'league' : '2', me: 0, theme: t, seats: SYMBOLS.map((_, i) => ({ name: i || !p.name ? `لاعب ${i + 1}` : p.name, em: ems[i] ?? null, bot: kind === 'league' && i ? 2 : i === 1 ? 2 : 0 })) };
  setup.seats.forEach((s, i) => { if (s.bot) s.name = `روبوت ${i + 1}`; });
  dressSetup(); drawSetup();
}
function dressSetup() {
  dress(setup.theme, setup.seats.map((s) => s.em)).forEach((em, i) => (setup.seats[i].em = em));
  store.savePrefs({ theme: setup.theme, ems: setup.seats.map((s) => s.em) });
}
function readSetup() {
  setup.seats.forEach((s, i) => { const el = document.getElementById('n' + i); if (el) s.name = keepName(el.value.trim()) || `${s.bot ? 'روبوت' : 'لاعب'} ${i + 1}`; });
}
function drawSetup() {
  const n = seatCount(setup.mode), league = setup.kind === 'league', seats = setup.seats.slice(0, n);
  show('setup', head(league ? tr('دوري البطولة') : tr('مباراة جديدة')) + `<div class="page">
  ${modePicker(setup.mode, 'mode', league ? 'only' : null)}
  <h2>${tr('شكل القطع')}</h2>${themePicker(setup.theme, 'theme')}
  <h2>${tr('اللاعبون')}</h2>
  <div class="seats">${seats.map((s, i) => `<div class="seat s${SYMBOLS[i]}">${piece(s.em, SYMBOLS[i])}
    <input id="n${i}" maxlength="14" value="${who(s.name)}" aria-label="${tr('اسم اللاعب {0}', i + 1)}">
    <button class="chip${setup.me === i ? ' on' : ''}" data-a="me" data-v="${i}" aria-pressed="${setup.me === i}"${s.bot ? ' disabled' : ''}>${tr('هذا أنا')}</button>
    <select id="b${i}" data-c="bot" data-v="${i}" aria-label="${tr('نوع اللاعب {0}', i + 1)}">${[tr('بشري'), ...LEVELS.slice(1).map((l) => tr('روبوت {0}|level', tr(l)))].map((t, k) => `<option value="${k}"${s.bot === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
    ${MODES[setup.mode]?.teams ? `<small class="side">${tr('فريق {0}', 'AB'[teamOf(i)])}</small>` : ''}
    ${setup.theme === 'classic' ? '' : strip(setup.theme, s.em, seats.map((x) => x.em), 'em', i + ':')}</div>`).join('')}</div>
  <p class="hint">${tr('أرقام المباراة تُضاف إلى ملف صاحب «هذا أنا» فقط.')}</p>
  <button class="btn main big" data-a="${league ? 'start-league' : 'start-local'}">${league ? tr('ابدأ الدوري') : tr('ابدأ اللعب')}</button></div>`);
}
// league: null بلا دوري، 'also' مع الدوري، 'only' الدوري وحده
function modePicker(cur, act, league = null) {
  const kinds = KINDS.filter((k) => (isLeague(k.opts[0]) ? league : league !== 'only')), kind = kinds.find((k) => k.opts.includes(cur)), at = kind.opts.indexOf(cur);
  return `<div class="modes">${kinds.length > 1 ? seg(tr('عدد اللاعبين'), kinds.filter((k) => k.opts[0] !== 'x3').map((k) => [act, k.opts[at] ?? k.opts[0], tr(k.name), k === kind])) : ''}
  ${league === 'only' ? '' : seg(tr('الوضع'), [[act, 'x3', tr('نظام الكلاسيكي الثنائي'), cur === 'x3']])}
  ${kind.opts.length > 1 ? seg(tr('الحجم'), kind.opts.map((m) => [act, m, optName(m), m === cur])) : ''}<p class="hint">${modeInfo(cur)}</p></div>`;
}

// ---------- مباراة محلية ----------
function play({ cfg, seats, saved = null, kind, me = null }) {
  session?.destroy();
  ctx = { kind, me };
  session = new Session({ cfg, seats, saved, onChange: onLocal });
  drawLocal();
  session.start();
}
function drawLocal() {
  show('game', '');
  view = new GameView(app, { session, title: ctx.kind === 'league' ? leagueLabel(L, League.next(L)) : '', you: ctx.me });
}
function onLocal(ev) {
  if (!view) return;
  view.update(ev.type === 'start' ? null : ev);
  if (session.state.phase === 'matchEnd') {
    if (resultTimer) return;
    // تُسجَّل النتيجة مرة واحدة فور النهاية، ثم تُعرض بعد لحظة تُرى فيها آخر حركة.
    const r = commitLocal();
    store.game.clear();
    resultTimer = setTimeout(() => { sfx('win'); r(); }, ev.fives ? 2600 : 1100);
  } else store.game.save({ kind: ctx.kind, me: ctx.me, ...session.save() });
}
function commitLocal() {
  const st = session.state, seats = session.seats;
  if (ctx.kind === 'league') {
    const { type } = League.next(L);
    if (ctx.me !== null) note('dleague', tally(st, ctx.me, { payag: type === 'group' }));
    L = League.record(L, st);
    settleLeague();
    return () => resultScreen(st, seats, { league: type });
  }
  if (!session.cfg.classic) store.addScores(seats.flatMap((s, i) => (s.bot || !st.totals[i] ? [] : [{ name: s.name, score: st.totals[i] }])));
  if (ctx.me !== null) note(session.cfg.classic ? 'classic' : seats.every((s, i) => i === ctx.me || s.bot) ? 'bots' : 'device', tally(st, ctx.me));
  return () => resultScreen(st, seats, {});
}

function resultScreen(st, seats, { league, online, ranked, forfeit }) {
  const r = outcome(st, forfeit), sym = (i) => seats[i].sym ?? SYMBOLS[i], art = (i) => piece(seats[i].em, sym(i));
  const title = r.draw ? tr('تعادل!') : r.teams ? tr('فاز فريق {0}', 'AB'[teamOf(r.winners[0])]) : tr('فاز {0}', who(seats[r.winners[0]].name));
  show('result', `<section class="page result">
  <div class="win-art">${(r.draw && !r.teams ? r.mvp : r.winners).map(art).join('')}</div>
  <h1>${title}</h1>${forfeit === null || forfeit === undefined ? '' : `<p>${tr('انسحب {0}', who(seats[forfeit].name))}</p>`}${ranked ? `<p id="payag" class="gain">${payagLine()}</p>` : ''}
  ${r.teams ? `<div class="teams">${r.teams.map((t, k) => `<div class="team${!r.draw && teamOf(r.winners[0]) === k ? ' won' : ''}"><span>${art(k)}${art(k + 2)} ${tr('فريق {0}', 'AB'[k])}</span><b>${t}</b></div>`).join('')}</div>` : ''}
  <ol class="podium">${r.ranking.map((x) => `<li class="m${x.rank} s${sym(x.seat)}"><i>${x.rank}</i>${art(x.seat)}<span>${who(seats[x.seat].name)}${r.mvp.includes(x.seat) && x.total && !st.cfg.classic ? `<em class="crown">${icon('crown')} MVP</em>` : ''}${league === 'group' ? `<em class="crown">${gain(payagFor(x.total, st.totals[1 - x.seat]))}</em>` : ''}</span><b>${x.total}<small>${st.cfg.classic ? tr('جولات') : tr('أهداف')}</small></b></li>`).join('')}</ol>
  <div class="row col">${league ? `<button class="btn main big" data-a="league-table">${tr('متابعة الدوري')}</button>`
    : ranked ? `<button class="btn main big" data-a="ranked">${tr('خصم جديد')}</button><button class="btn" data-a="leave">${tr('القائمة الرئيسية')}</button>`
    : online ? `<div id="rematch"></div><button class="btn" data-a="leave">${tr('مغادرة الغرفة')}</button>`
      : `<button class="btn main big" id="again" data-a="again">${tr('إعادة المباراة')} <span></span></button><button class="btn" data-a="local">${tr('مباراة جديدة')}</button><button class="btn" data-a="home">${tr('القائمة الرئيسية')}</button>`}</div></section>`);
  if (!league && !online) {
    const end = Date.now() + 15000, b = document.getElementById('again');
    every(() => { const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); b.querySelector('span').textContent = s ? `(${s})` : ''; if (!s) { b.disabled = true; clearInterval(countdown); } });
  }
}

// ---------- الدوري ----------
const leagueLabel = (D, n) => ({ group: tr('المباراة {0} من {1}', n.index + 1, D.matches.length), playoff: tr('مباراة فاصلة على التأهل'), final: tr('النهائي العظيم') }[n.type]);
const lp = (D, id) => piece(D.players[id].em, SYMBOLS[id]);
const nm = (D, id) => `${lp(D, id)}<span>${who(D.players[id].name)}</span>`;
const champHtml = (D, action) => {
  const a = League.awards(D), names = (l) => l.map((i) => who(D.players[i].name)).join(tr(' و'));
  return `<section class="champ"><div class="win-art">${lp(D, a.champion)}</div><h2>${icon('crown')} ${tr('البطل {0}', names([a.champion]))}</h2><p>${tr('الوصيف {0}، نتيجة النهائي {1} - {2}', names([a.runnerUp]), Math.max(...D.final.score), Math.min(...D.final.score))}</p>
    <div class="medals"><div>${icon('star')}<b>${tr('نامدار')}</b><small>${tr('أكثر ربطات خماسية')}</small><span>${a.namdar.length ? `${names(a.namdar)} (${a.fives[a.namdar[0]]})` : tr('لا خماسيات في البطولة')}</span></div>
    <div>${icon('bolt')}<b>${tr('پهلوان')}</b><small>${tr('أعلى مجموع أهداف')}</small><span>${names(a.pahlawan)} (${a.points[a.pahlawan[0]]})</span></div></div>${action}</section>`;
};
const standings = (D) => `<table class="standings"><thead><tr><th>${tr('اللاعب')}</th><th>${tr('Payag')}</th><th>${tr('أهداف')}</th><th class="x">${tr('لعب')}</th><th class="x">${tr('ف')}</th><th class="x">${tr('ت')}</th><th class="x">${tr('خ')}</th></tr></thead>
  <tbody>${League.table(D).rows.map((r, i) => `<tr class="${i < 2 ? 'q' : ''}"><td class="s${SYMBOLS[r.id]}"><div>${nm(D, r.id)}</div></td><td class="payag">${r.payag}</td><td class="pts">${r.points}</td><td class="x">${r.played}</td><td class="x">${r.win}</td><td class="x">${r.draw}</td><td class="x">${r.loss}</td></tr>`).join('')}</tbody></table>
  <ul class="fixtures">${[...D.matches.map((m, i) => ({ ...m, n: i + 1 })), ...D.playoffs.map((m) => ({ ...m, n: tr('فاصلة') })), ...(D.final ? [{ ...D.final, n: tr('النهائي') }] : [])].map((m) => `<li class="${m.score ? 'done' : ''}"><i>${m.n}</i><span>${who(D.players[m.p[0]].name)}</span><b>${m.score ? `${m.score[0]} : ${m.score[1]}` : '-'}</b><span>${who(D.players[m.p[1]].name)}</span></li>`).join('')}</ul>`;
const versus = (D, p) => `<div class="vs"><span class="s${SYMBOLS[p[0]]}">${nm(D, p[0])}</span><i>${tr('ضد')}</i><span class="s${SYMBOLS[p[1]]}">${nm(D, p[1])}</span></div>`;

function leagueScreen() {
  session?.destroy(); session = null;
  L = store.league.load();
  if (!L) return openSetup('league');
  const n = League.next(L), done = n.type === 'done';
  const bots = !done && n.p.every((id) => L.players[id].bot);
  const resume = store.game.load()?.kind === 'league';
  show('league', head(tr('دوري البطولة')) + `<div class="page wide">
  ${done ? champHtml(L, `<button class="btn main big" data-a="new-league">${tr('دوري جديد')}</button>`)
    : `<section class="nextm"><small>${leagueLabel(L, n)}</small>${versus(L, n.p)}
      <div class="row">${resume ? `<button class="btn main" data-a="continue">${tr('متابعة المباراة')}</button>` : `<button class="btn main" data-a="play-league">${bots ? tr('شاهد المباراة') : tr('العب المباراة')}</button>${bots ? `<button class="btn" data-a="sim-league">${tr('نتيجة فورية')}</button>` : ''}`}</div></section>`}
  ${standings(L)}
  ${done ? '' : `<button class="btn quiet" data-a="end-league">${tr('إنهاء الدوري وحذفه')}</button>`}</div>`);
}
// شاشة الدوري أونلاين بين المباريات، وبعد النهائي.
function onlineLeague(m) {
  const D = m.league, n = League.next(D), done = n.type === 'done';
  const pairs = League.wave(D).map((m) => m.p);
  show('oleague', head(tr('دوري البطولة'), 'leave') + `<div class="page wide">
  ${done ? champHtml(D, '<div id="rematch"></div>') : `<section class="nextm"><small>${pairs.length > 1 ? tr('المباراتان التاليتان') : leagueLabel(D, n)}</small>${pairs.map((p) => versus(D, p)).join('')}<p id="wave"></p></section>`}
  ${standings(D)}</div>`);
  if (done) drawRematch();
  else every(() => { const e = document.getElementById('wave'); if (e) e.textContent = tr('تبدأ بعد {0}', Math.ceil(remote.waveIn() / 1000)); });
}
// حفظ الدوري، وعند اكتماله تُضاف أوسمة صاحب الجهاز مرة واحدة.
function settleLeague() {
  if (!L.saved && League.next(L).type === 'done') {
    L = { ...L, saved: true };
    if (L.me !== null) {
      const a = League.awards(L);
      note('dleague', sum({ namdar: +a.namdar.includes(L.me), pahlawan: +a.pahlawan.includes(L.me) }));
    }
  }
  store.league.save(L);
}
function leagueMatch() {
  const n = League.next(L);
  const seats = n.p.map((id) => ({ ...L.players[id], sym: SYMBOLS[id] }));
  return { n, cfg: LEAGUE_MODES[n.type], seats, me: L.me !== null && n.p.includes(L.me) ? n.p.indexOf(L.me) : null };
}

// ---------- الأونلاين ----------
function connect() {
  if (net && !net.done) return;
  status = 'connecting';
  // رسائل اتصال أُغلق للتو لا تخص الاتصال الجديد.
  let mine = null;
  mine = new Net(store.profile().name || 'لاعب', (m) => { if (mine && mine === net) onNet(m); }, () => !opened || !!held || want === 'drop');
  net = mine;
  remote = new Remote(net);
}
function leaveOnline() {
  live(false);
  net?.send({ t: 'leave' }); queued = null;
  if (me) remote.msg = null; // يبقى متصلاً لتصله دعوات أصدقائه
  else { setTimeout((n) => n?.close(), 150, net); net = null; remote = null; status = 'idle'; }
  clearLink(); }

function onlineScreen() {
  if (!onlineOk) return show('online', head(tr('اللعب أونلاين')) + `<div class="page"><div class="empty"><h2>${tr('هذه نسخة تجريبية بلا خادم')}</h2><p>${tr('اللعب أونلاين يعمل في موقع اللعبة. اللعب على الجهاز ودوري البطولة متاحان هنا بالكامل.')}</p>${siteLink()}<button class="btn" data-a="local">${tr('العب على هذا الجهاز')}</button></div></div>`);
  if (pendingCode) { // وصل من رابط دعوة ولم يكتب اسمه بعد
    return show('invited', head(tr('دعوة للعب')) + `<div class="page"><form class="joinbox" data-f="join" novalidate><h2>${tr('دُعيت إلى الغرفة {0}', `<bdi>${pendingCode}</bdi>`)}</h2><label class="field">${tr('اسمك')}<input id="oname" maxlength="14" value="${esc(store.profile().name)}" placeholder="${tr('اكتب اسمك')}" autocomplete="nickname"></label><input id="code" type="hidden" value="${pendingCode}"><button class="btn main">${tr('ادخل الغرفة')}</button></form><button class="btn quiet" data-a="no-invite">${tr('ليس الآن')}</button></div>`);
  }
  const p = store.profile(), typed = document.getElementById('code')?.value, scan = !!navigator.mediaDevices?.getUserMedia;
  show('online', head(tr('اللعب أونلاين')) + `<div class="page">
  <label class="field">${tr('اسمك')}<input id="oname" maxlength="14" value="${esc(p.name)}" placeholder="${tr('اكتب اسمك')}" autocomplete="nickname"></label>
  <button class="btn main big" data-a="create">${tr('أنشئ غرفة لأصدقائك')}</button>
  <p class="hint">${tr('تختار الوضع واللوحة وشكل القطع داخل الغرفة.')}</p>
  <form class="joinbox" data-f="join" novalidate><label class="field" for="code">${tr('انضم برمز الغرفة')}</label><div class="row"><input id="code" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="00000" dir="ltr" autocomplete="off" value="${typed ?? ''}"><button class="btn">${tr('انضم')}</button>${scan ? `<button type="button" class="ib" data-a="scan" aria-label="${tr('امسح رمز QR')}">${icon('scan')}</button>` : ''}</div></form>
  <section class="pub"><div class="row"><h2>${tr('غرف عامة')}</h2><button class="chip" data-a="quick-menu">${tr('خصم عشوائي')}</button></div><div id="rooms"></div></section>
  ${account.enabled() ? `<section class="ranked"><div><h2>${tr('التصنيف العالمي')}</h2><p>${tr('واحد ضد واحد، 3 جولات. الفوز 4 Payag والتعادل 1.')}</p></div><button class="btn" data-a="ranked">${tr('ابحث عن خصم')}</button></section>` : ''}</div>`);
  drawRooms();
  const poll = () => { if (!document.hidden && (!net || net.ready)) { connect(); net.send({ t: 'rooms' }); } };
  connect(); if (net.ready) poll(); else net.send({ t: 'rooms' });
  countdown = setInterval(poll, 5000);
}
let rooms = null;
function drawRooms() {
  const box = document.getElementById('rooms');
  if (!box) return;
  box.innerHTML = rooms === null ? `<p class="hint">${tr('جارٍ التحميل...')}</p>` : !rooms.length ? `<p class="hint">${tr('لا غرف عامة الآن. أنشئ غرفة واجعلها عامة ليراها الجميع.')}</p>`
    : `<ul class="flist">${rooms.map((r) => `<li><span>${who(r.host)}<small>${modeName(r.mode)}</small></span><small>${tr('{0} من {1}', r.taken, r.seats)}</small><button class="chip on" data-a="join-room" data-v="${esc(r.code)}">${tr('انضم')}</button></li>`).join('')}</ul>`;
}
function queueScreen() {
  queued ??= Date.now();
  show('queue', head(tr('مباراة تصنيف'), 'unranked') + `<div class="page"><div class="empty"><div class="win-art">${glyph('X')}${glyph('O')}</div><h2>${tr('نبحث عن خصم بمستواك')}</h2><p id="qtime"></p><p class="hint">${tr('المغادرة أثناء المباراة، أو فوات 3 أدوار متتالية، تُحسب خسارة.')}</p><button class="btn" data-a="unranked">${tr('إلغاء البحث')}</button></div></div>`);
  every(() => { const e = document.getElementById('qtime'); if (e) e.textContent = count(Math.floor((Date.now() - queued) / 1000), 'second'); });
}
// طلبات تحتاج حساباً: تنتظر حتى يؤكد الخادم الدخول.
let awaiting = [];
function withAccount(msg, again = false) {
  connect();
  if (me && net.ready && !again) net.send(msg);
  else awaiting = [...awaiting.filter((x) => x.t !== msg.t), msg];
}
async function authenticate() {
  const jwt = await account.token();
  if (jwt) net?.send({ t: 'auth', jwt });
  return !!jwt;
}
function onMe(m) {
  const first = !me && m.me;
  if (m.deleted && me) store.stats.drop(me.tag);
  me = m.me;
  if (me) {
    const was = store.account.load();
    if (was?.id === me.id && was.tag !== me.tag) store.stats.move(was.tag, me.tag);
    store.account.save(me);
    store.stats.claim(me.tag);
    if (m.synced && m.synced === flying?.n) { store.stats.sent(me.tag, flying.kinds); flying = null; }
    if (first) sync();
  }
  const todo = awaiting; awaiting = [];
  if (me) todo.forEach((x) => net?.send(x));
  else if (screen === 'queue') { queued = null; onlineScreen(); loginDialog(); }
  if (me) { store.saveProfile({ name: me.name }); if (net) net.name = me.name; }
  else if (m.expired || m.deleted) { account.signOut(true); friends = null; if (m.deleted) { toast(tr('حُذف حسابك')); home(); } }
  if (screen === 'home' || (me && screen === 'welcome')) home();
  if (screen === 'profile' && !document.activeElement?.matches('input')) profileScreen();
  if (screen === 'ranks') ranks();
  if (screen === 'friends') { if (me) drawFriends(); else home(); }
  if (screen === 'talk' && !me) home();
  if (first && freshLogin) {
    if (typeof freshLogin === 'string' && ['home', 'friends', 'online', 'ranks', 'profile'].includes(screen)) { card = freshLogin; net.send({ t: 'recovery' }); }
    else toast(tr('أهلاً {0}، معرّفك {1}', me.name, ltr(me.tag)));
    freshLogin = false;
  }
  const box = document.getElementById('payag');
  if (box) box.textContent = payagLine();
}
const payagLine = () => (me ? tr('رصيدك في التصنيف {0} Payag، ترتيبك {1}', me.payag, me.rank) : '');
let freshLogin = false, card = null; // 'new' = حساب أُنشئ الآن، 'back' = استُرجع برمزه
const accountCard = (code) => dialog(`<h2>${card === 'new' ? tr('حسابك جاهز') : card === 'back' ? tr('عاد إليك حسابك') : tr('رمز استرجاع جديد')}</h2><dl class="acct"><div><dt>${tr('اسم الدخول')}</dt><dd><bdi>${esc(store.prefs().login)}</bdi></dd></div><div><dt>${tr('معرّفك')}</dt><dd dir="ltr">${esc(me.tag)}</dd></div><div><dt>${tr('رمز الاسترجاع')}</dt><dd dir="ltr" id="rcode">${esc(code)}</dd></div></dl>
  <p>${tr('احفظ رمز الاسترجاع في مكان آمن. به تعود إلى حسابك إن نسيت كلمة السر، ولن يظهر مرة أخرى.')}</p><button class="btn" data-a="copy-code">${icon('copy')} ${tr('انسخ بيانات الحساب')}</button><button class="btn main" data-a="close">${tr('حفظته')}</button>`);

function saveOnlineName() {
  const v = document.getElementById('oname').value.trim();
  if (!v) { toast(tr('اكتب اسمك أولاً')); document.getElementById('oname').focus(); return false; }
  store.saveProfile({ name: v });
  return true;
}
const createRoom = (mode) => go({ t: 'create', mode, theme: store.prefs().theme });
const clearLink = () => history.replaceState(history.state, '', location.pathname);
function go(msg) {
  connect();
  net.name = store.profile().name;
  net.send({ t: 'name', name: net.name });
  net.send(msg);
  toast(tr('جارٍ الاتصال...'));
}

function onNet(m) {
  if (m.t === 'me') return onMe(m);
  if (m.t === 'rooms') { rooms = m.list; return drawRooms(); }
  if (m.t === 'top') { top = m.list; if (screen === 'ranks') ranks(); return; }
  if (m.t === 'friends') { friends = m.list; if (screen === 'friends') drawFriends(); return; }
  if (m.t === 'player') { found = m.player; return playerCard(found); }
  if (m.t === 'talk') { if (screen === 'talk' && talk.player.tag === m.player.tag) { talk = { player: m.player, list: m.list }; drawTalk(); } return; }
  if (m.t === 'dm') return onDm(m);
  if (m.t === 'unread') return setUnread(m.n);
  if (m.t === 'asked') { sfx('chat'); return toast(tr(m.pals ? 'أنت و{0} صديقان الآن' : 'طلب صداقة من {0}', showName(m.name))); }
  if (m.t === 'invited') return toast(tr(m.on === false ? '{0} غير متصل الآن. ستصله الدعوة حين يفتح اللعبة' : 'أُرسلت الدعوة إلى {0}', showName(m.name)));
  if (m.t === 'invite') {
    if (dlg.open || remote?.msg?.phase === 'play') return toast(tr('{0} يدعوك إلى الغرفة {1}', showName(m.from), m.code));
    sfx('chat');
    return dialog(`<h2>${tr('{0} يدعوك للعب', who(m.from))}</h2><p class="pid" dir="ltr">${idOf(m.tag)}</p><p>${tr('غرفة رقم {0}.', esc(m.code))}${session ? ' ' + tr('تبقى مباراتك الحالية محفوظة.') : ''}</p><div class="row"><button class="btn main" data-a="join-invite" data-v="${esc(m.code)}">${tr('انضم')}</button><button class="btn" data-a="close">${tr('لاحقاً')}</button></div>`);
  }
  if (m.t === 'queue') { if (!m.waiting) queued = null; return; }
  if (m.t === 'status') {
    if (m.state === 'ready') { if (screen === 'talk') { sending = false; withAccount({ t: 'talk', tag: talk.player.tag }, true); } if (screen === 'queue') withAccount({ t: 'ranked' }, true); if (account.signedIn()) authenticate(); return; }
    status = m.state;
    document.body.classList.toggle('offline', status === 'lost' && !!remote?.msg);
    if (status === 'lost' && m.tries === 2 && !remote?.msg && (net.queue.length || queued)) toast(tr('تعذر الاتصال، أعيد المحاولة. قد يحتاج الخادم دقيقة ليستيقظ'));
    if (status === 'online') toastEl.hidden = true;
    if (status === 'online' && remote.msg) { // إن لم تعد الغرفة موجودة بعد إعادة الاتصال
      const old = remote.msg; remote.checked = false;
      setTimeout(() => { if (remote && !remote.checked && remote.msg === old) { remote.msg = null; toast(tr('انتهت الغرفة')); onlineScreen(); } }, 1500);
    }
    if (status === 'replaced') { net = null; remote = null; toast(tr('فُتحت اللعبة في نافذة أخرى')); home(); }
    return;
  }
  if (m.t === 'error' && ['noroom', 'full'].includes(m.code) && !remote?.msg) { pendingCode = null; clearLink(); if (screen === 'invited') onlineScreen(); }
  if (m.t === 'signup' || m.t === 'recover') return onSignup(m.code);
  if (m.t === 'recovery') { accountCard(m.code); card = null; return; }
  if (m.t === 'error' && sending) { sending = false; const b = app.querySelector('.say .btn.main'); if (b) b.disabled = false; }
  if (m.t === 'error' && signing) { signing = null; loginBusy(false); }
  if (m.t === 'error') return toast({ noroom: tr('لا توجد غرفة بهذا الرمز'), full: tr('الغرفة ممتلئة'), busy: tr('الخادم مزدحم، حاول لاحقاً'), taken: tr('اختاره لاعب آخر'), empty: tr('أكمل المقاعد بأصدقاء أو روبوتات أولاً'), crowded: tr('عدد اللاعبين أكبر من هذا الوضع'), slow: tr('محاولات كثيرة، انتظر دقيقة'), login: tr('سجّل الدخول أولاً'), nodb: tr('الحسابات غير مفعّلة على هذا الخادم'), notag: tr('لا يوجد لاعب بهذا المعرّف'), blocked: tr('لا يمكن مراسلة هذا اللاعب'), wait: tr('أرسلت 3 رسائل. انتظر حتى يرد عليك أو يقبل صداقتك'), dbfail: tr('تعذر الوصول إلى الحسابات، حاول بعد قليل'), notsaved: tr('لم تُحفظ نتيجة المباراة بسبب عطل في الخادم') }[m.code] ?? tr('حدث خطأ'));
  if (m.t === 'held') return onHeld(m);
  if (m.t === 'left') { live(false); if (held) { held = null; if (screen === 'home') home(); } if (remote) remote.msg = null; clearLink(); if (m.kicked) toast(tr('أخرجك المضيف من الغرفة')); if (['lobby', 'game', 'result', 'oleague'].includes(screen) && !session) onlineScreen(); return; }
  if (m.t === 'chat') { if (!muted.has(m.from) && remote?.msg) { bubble(m); sfx('chat'); } return; }
  if (m.t === 'room') onRoom(m);
}

function onRoom(m) {
  if (session) return; // يلعب محلياً الآن
  const prev = remote.msg;
  remote.set(m); remote.checked = true;
  pendingCode = null; queued = null; held = null; want = null; opened = true;
  live(m.phase === 'play' && m.seat >= 0);
  if (!prev) toastEl.hidden = true;
  if (!m.ranked && location.search !== '?room=' + m.code) history.replaceState(history.state, '', location.pathname + '?room=' + m.code);
  if (m.phase === 'lobby') return lobby();
  const you = m.you >= 0 ? m.you : null;
  const over = m.phase === 'over', mid = m.kind && m.match && you !== null && (over || m.match.phase === 'matchEnd') ? m.mid : null;
  if (mid && !me && store.prefs().lastMid !== mid) note(m.kind, tally(m.match, you, { quit: m.forfeit, payag: !m.stage || m.stage === 'group' }));
  if (mid) store.savePrefs({ lastMid: mid });
  if (over && !me && m.league && prev?.phase === 'play' && m.seat >= 0) {
    const a = League.awards(m.league);
    note('league', sum({ namdar: +a.namdar.includes(m.seat), pahlawan: +a.pahlawan.includes(m.seat) }));
  }
  if (m.league && !m.match) { // بين مباريات الدوري أو بعد نهايته
    if (m.phase === 'over' && screen === 'oleague' && prev?.phase === 'over') return drawRematch();
    if (screen !== 'oleague') m.phase === 'over' ? sfx('win') : null;
    onlineLeague(m);
    return awayBar(m);
  }
  if (m.phase === 'over' && screen === 'result') return m.ranked ? undefined : drawRematch();
  if (!view || prev?.mid !== m.mid || view.you !== you) drawRemote();
  else view.update(prev.seq !== m.seq ? m.event : null);
  awayBar(m);
  if (over && !resultTimer) resultTimer = setTimeout(() => { sfx('win'); resultScreen(remote.msg.match, remote.msg.seats, { online: true, ranked: m.ranked, forfeit: m.forfeit }); if (!m.ranked) drawRematch(); }, m.event?.fives ? 2600 : 1100);
}
function drawRemote() {
  const m = remote.msg, you = m.you >= 0 ? m.you : null;
  show('game', '');
  view = new GameView(app, { session: remote, title: [m.stage === 'final' ? tr('النهائي العظيم') : m.stage === 'playoff' ? tr('مباراة فاصلة') : m.ranked ? tr('مباراة تصنيف') : '', you === null ? tr('مشاهدة') : ''].filter(Boolean).join(tr('، ')) || (m.public ? '' : tr('غرفة {0}', m.code)), you });
}
// في التصنيف يفوز الباقي إذا انسحب خصمه، مهما كانت النقاط.
const outcome = (st, forfeit) => {
  const r = results(st);
  return forfeit === null || forfeit === undefined ? r : { ...r, draw: false, winners: [1 - forfeit] };
};
function awayBar(m) {
  document.querySelector('.away')?.remove();
  if (m.you < 0 || m.phase !== 'play' || !m.seats[m.you].away) return;
  app.insertAdjacentHTML('beforeend', `<div class="away"><span>${tr('روبوت يلعب مكانك')}</span><button class="btn main small" data-a="back-in">${tr('عدت للعب')}</button></div>`);
}
function drawRematch() {
  const box = document.getElementById('rematch'), m = remote.msg;
  if (!box) return;
  const mine = m.seats[m.you], waiting = m.waiting.map(who);
  box.innerHTML = `${mine && !mine.vote ? `<button class="btn main big" data-a="rematch">${tr('إعادة المباراة')} <span></span></button>` : ''}<p class="hint">${waiting.length ? tr('بانتظار موافقة: {0}', waiting.join(tr('، '))) : ''} <span></span></p>`;
  every(() => box.querySelectorAll('span').forEach((s) => (s.textContent = `(${Math.ceil(remote.rematchIn() / 1000)})`)));
}

function lobby() {
  const m = remote.msg, host = m.you >= 0 && m.host === m.you, teams = !!MODES[m.mode]?.teams, mine = m.seats[m.you], ems = m.seats.map((s) => s.em);
  show('lobby', head(m.public ? tr('خصم عشوائي') : isLeague(m.mode) ? tr('غرفة الدوري') : tr('غرفة اللعب'), 'leave') + `<div class="page">
  ${m.public ? `<p class="hint" id="auto">${tr('نبحث عن لاعبين. تبدأ المباراة تلقائياً عند اكتمال العدد.')}</p>`
    : `<section class="code"><div class="qr" role="img" aria-label="${tr('رمز QR للانضمام')}">${qr(invite())}</div><div><small>${tr('رمز الغرفة')}</small><b dir="ltr">${m.code}</b><small>${tr('امسحه بالكاميرا أو أرسل الرابط')}</small></div>
      <div class="sh"><button class="btn main" data-a="share">${icon('share')} ${tr('أرسل الدعوة')}</button><a class="btn" href="https://wa.me/?text=${encodeURIComponent(`${inviteText()}\n${invite()}`)}" target="_blank" rel="noopener">${icon('whatsapp')} ${tr('واتساب')}</a><button class="btn" data-a="copy" aria-label="${tr('انسخ الرابط')}">${icon('copy')}</button></div>
      ${me ? `<button class="btn sh" data-a="invite-list">${tr('ادعُ صديقاً متصلاً')}</button>` : ''}</section>`}
  <h2>${tr('اللاعبون')}</h2>
  <div class="seats">${m.seats.map((s, i) => `<div class="seat s${SYMBOLS[i]}${s.id || s.bot ? '' : ' free'}">${host && s.bot && m.theme !== 'classic' ? `<button class="pick" data-a="bot-em" data-v="${i}" aria-label="${tr('غيّر رمز {0}', who(s.name))}">${piece(s.em, SYMBOLS[i])}</button>` : piece(s.em, SYMBOLS[i])}
    <span class="sname">${s.id || s.bot ? who(s.name) : tr('مقعد فارغ')}<small>${[teams ? tr('فريق {0}', 'AB'[teamOf(i)]) : '', i === m.you ? tr('أنت') : '', i === m.host ? tr('المضيف') : '', s.id && !s.on ? tr('انقطع') : '', s.bot ? tr(LEVELS[s.bot]) : ''].filter(Boolean).join(tr('، '))}</small></span>
    ${!s.id && !s.bot && i !== m.you ? `<button class="chip" data-a="sit" data-v="${i}">${tr('اجلس هنا')}</button>` : ''}
    ${host && !m.public && !s.id ? `<select id="r${i}" data-c="rbot" data-v="${i}" aria-label="${tr('روبوت في المقعد {0}', i + 1)}">${[tr('بلا روبوت'), ...LEVELS.slice(1).map((l) => tr('روبوت {0}|level', tr(l)))].map((t, k) => `<option value="${k}"${s.bot === k ? ' selected' : ''}>${t}</option>`).join('')}</select>` : ''}
    ${host && s.id && i !== m.you ? `<button class="chip" data-a="kick" data-v="${i}">${tr('إخراج')}</button>` : ''}
    ${i === m.you && m.theme !== 'classic' ? strip(m.theme, mine.em, ems, 'r-em') : ''}</div>`).join('')}</div>
  ${m.watching ? `<p class="hint">${tr('يشاهد الآن: {0}', m.watching)}</p>` : ''}
  ${host && !m.public ? `<button class="btn main big" data-a="start-room">${isLeague(m.mode) ? tr('ابدأ الدوري') : tr('ابدأ المباراة')}</button>
    <h2>${tr('الوضع')}</h2>${modePicker(m.mode, 'rmode', 'also')}
    <h2>${tr('شكل القطع')}</h2>${themePicker(m.theme, 'r-theme')}
    <h2>${tr('من يرى الغرفة؟')}</h2>${seg(tr('من يرى الغرفة؟'), [['open', '', tr('أصدقائي بالرمز'), !m.open], ['open', '1', tr('عامة للجميع'), m.open]])}`
    : `<p class="hint">${modeName(m.mode)}. ${modeInfo(m.mode)}${m.public ? '' : ' ' + tr('المضيف يبدأ المباراة.')}</p>`}</div>`);
  if (m.startIn !== null) every(() => { const e = document.getElementById('auto'); if (e) e.textContent = tr('اكتمل اللاعبون، نبدأ بعد {0}', Math.ceil(remote.startIn() / 1000)); });
}
const inviteText = () => tr(isLeague(remote.msg.mode) ? 'انضم إلى دوري X·O·Y·Z معي! رمز الغرفة {0}' : 'العب معي X·O·Y·Z! رمز الغرفة {0}', remote.msg.code);
const invite = () => `${base()}${location.pathname}?room=${remote.msg.code}`;
let qrMade = {};
function qr(text) {
  if (qrMade.text === text) return qrMade.svg;
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  qrMade = { text, svg: `<svg viewBox="-2 -2 ${n + 4} ${n + 4}" shape-rendering="crispEdges"><path d="${d}"/></svg>` };
  return qrMade.svg;
}
// رمز الغرفة من رابط دعوة أو من الرقم وحده.
const codeIn = (t) => /(?:[?&]room=|#)(\d{5})(?!\d)/.exec(t)?.[1] ?? /^\s*(\d{5})\s*$/.exec(t)?.[1] ?? null;
async function scanCode() {
  if (!saveOnlineName()) return;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }); }
  catch { return toast(tr('لم يُسمح باستخدام الكاميرا. اكتب الرمز بدلاً من ذلك')); }
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  dialog(`<h2>${tr('وجّه الكاميرا إلى رمز QR')}</h2><video class="cam" playsinline muted autoplay></video><button class="btn" data-a="close">${tr('إلغاء')}</button>`);
  const video = dlg.querySelector('video'), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
  video.srcObject = stream;
  let read;
  try { read = (await import('./vendor/jsqr.js')).default; } catch { stop(); closeDialog(); return toast(tr('تعذر تشغيل القارئ. اكتب الرمز بدلاً من ذلك')); }
  const look = () => {
    if (!video.isConnected || !dlg.open) return stop();
    if (video.videoWidth) {
      const k = Math.min(1, 640 / video.videoWidth);
      cv.width = video.videoWidth * k; cv.height = video.videoHeight * k;
      g.drawImage(video, 0, 0, cv.width, cv.height);
      const hit = read(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height), code = hit && codeIn(hit.data);
      if (code) { stop(); closeDialog(); return go({ t: 'join', code }); }
    }
    setTimeout(look, 150);
  };
  look();
}
async function copy(text, done = tr('نُسخ الرابط')) {
  try { await navigator.clipboard.writeText(text); toast(done); }
  catch { dialog(`<h2>${tr('انسخ النص')}</h2><textarea id="link" rows="4" dir="auto" readonly>${esc(text)}</textarea><div class="row"><button class="btn" data-a="close">${tr('إغلاق')}</button></div>`); document.getElementById('link').select(); }
}
function bubble(m) {
  const at = (m.seat >= 0 && document.querySelector(`.card[data-seat="${m.seat}"]`)) || null;
  const b = document.createElement('div');
  b.className = 'bubble'; b.textContent = (at ? '' : showName(m.name) + ': ') + tr(QUICK[m.k]);
  document.body.append(b);
  if (at) { const r = at.getBoundingClientRect(); b.style.left = Math.min(innerWidth - 90, Math.max(8, r.left + r.width / 2 - 40)) + 'px'; b.style.top = r.bottom + 4 + 'px'; }
  setTimeout(() => b.remove(), 2600);
}

// ---------- الأوامر ----------
function applyLook() {
  const { look } = store.prefs();
  if (look === 'auto') delete document.documentElement.dataset.look; else document.documentElement.dataset.look = look;
  document.querySelectorAll('meta[name=theme-color]').forEach((m) => (m.content = getComputedStyle(document.body).backgroundColor));
}
function applyLang() {
  const { lang } = store.prefs(), root = document.documentElement, up = document.getElementById('update');
  setLang(lang);
  root.lang = lang; root.dir = dir();
  document.body.dataset.offline = tr('انقطع الاتصال، نعيد المحاولة...');
  up.querySelector('span').textContent = tr('توجد نسخة أحدث من اللعبة'); up.querySelector('button').textContent = tr('حدّث');
  const link = document.querySelector('link[rel=manifest]');
  if (link) link.href = lang === 'ar' ? 'manifest.webmanifest' : `manifest.${lang}.webmanifest`;
}
matchMedia('(prefers-color-scheme:dark)').addEventListener('change', applyLook);
// اختيار رمز يحمله لاعب خارج الظهور يبدّلهما، فلا يتكرر رمز.
function swapEm(i, id) {
  const j = setup.seats.findIndex((s) => s.em === id);
  if (j >= 0) setup.seats[j].em = setup.seats[i].em;
  setup.seats[i].em = id;
  store.savePrefs({ ems: setup.seats.map((s) => s.em) });
}
const setSoundPref = (v) => { store.savePrefs({ sound: v }); setSound(v); };
const A = {
  home, ranks: openRanks, close: closeDialog,
  yes: () => { const r = answer; answer = null; closeDialog(); r?.(true); },
  local: () => openSetup('local'), 'league-table': leagueScreen, 'league-local': () => { closeDialog(); leagueScreen(); },
  league: () => {
    if (!onlineOk) return leagueScreen();
    const saved = !!store.league.load(), n = store.profile().name;
    dialog(`<h2>${tr('دوري البطولة')}</h2><p>${tr('كل لاعب يواجه كل لاعب مرتين، ثم نهائي بين الأول والثاني.')}</p>
      <h3>${tr('أونلاين برابط ترسله لأصدقائك')}</h3>${n ? '' : `<label class="field">${tr('اسمك')}<input id="oname" maxlength="14" placeholder="${tr('اكتب اسمك')}" autocomplete="nickname"></label>`}
      <div class="row"><button class="btn main" data-a="league-room" data-v="league3">${tr('3 لاعبين')}</button><button class="btn main" data-a="league-room" data-v="league">${tr('4 لاعبين')}</button></div>
      <h3>${tr('على هذا الجهاز، بلا إنترنت')}</h3><button class="btn" data-a="league-local">${saved ? tr('متابعة الدوري المحفوظ') : tr('دوري جديد')}</button><button class="btn quiet" data-a="close">${tr('إلغاء')}</button>`);
  },
  'league-room': (v) => { if (document.getElementById('oname') && !saveOnlineName()) return; closeDialog(); createRoom(v); },
  online: onlineScreen,
  rules: () => dialog(rules()), profile: profileScreen,
  'save-profile': () => {
    const name = document.getElementById('pname').value.trim().slice(0, 14);
    store.saveProfile({ name });
    if (me && name) { me.name = name; net?.send({ t: 'name', name }); }
    closeDialog(); home();
  },
  tab: (v) => { rankTab = v; openRanks(); },
  forgot: () => forgotDialog(document.getElementById('lname').value.trim()),
  password: passwordDialog,
  'new-recovery': async () => { if (!me.recovery || await ask(tr('رمز استرجاع جديد؟'), tr('يبطل الرمز السابق.'), tr('رمز جديد'))) withAccount({ t: 'recovery' }); },
  'copy-code': () => copy(`X·O·Y·Z\n${tr('اسم الدخول')}: ${store.prefs().login}\n${tr('معرّفك')}: ${ltr(me.tag)}\n${tr('رمز الاسترجاع')}: ${ltr(document.getElementById('rcode').textContent)}`, tr('نُسخت بيانات الحساب')),
  login: (v) => {
    if (account.enabled()) return loginDialog(undefined, v ? v === 'new' : undefined);
    if (onlineOk) return toast(tr('الحسابات غير متاحة الآن. تحقق من الاتصال'));
    dialog(`<h2>${tr('هذه نسخة تجريبية بلا خادم')}</h2><p>${tr('الحسابات واللعب أونلاين في موقع اللعبة.')}</p>${siteLink()}<button class="btn quiet" data-a="close">${tr('إغلاق')}</button>`);
  },
  'start-lang': async (v) => {
    store.savePrefs({ lang: v, picked: true }); applyLang();
    if (pendingCode) return start();
    await Promise.race([ready, new Promise((r) => setTimeout(r, 3000))]);
    if (screen !== 'lang' && screen !== 'welcome') return;
    if (account.enabled() && !account.signedIn()) welcome(); else home();
  }, 'login-tab': (v) => { const then = afterLogin; loginDialog(loginWhy, v === 'new', document.getElementById('lname').value.trim()); afterLogin = then; },
  peek: () => { const i = document.getElementById('lpass'), hide = i.type === 'text'; i.type = hide ? 'password' : 'text'; dlg.querySelector('[data-a=peek]').textContent = hide ? tr('إظهار') : tr('إخفاء'); },
  google: () => account.withGoogle().catch(() => toast(tr('تعذر فتح صفحة الدخول'))),
  signout: () => { account.signOut(); net?.send({ t: 'signout' }); me = friends = null; closeDialog(); home(); toast(tr('سجّلت الخروج')); },
  'delete-account': async () => { if (await ask(tr('حذف الحساب نهائياً؟'), tr('تُحذف من الخادم أرقامك كلها وترتيبك وأصدقاؤك، ولا يمكن استرجاعها.'), tr('احذف حسابي'))) net.send({ t: 'delete-account', tag: me.tag }); },
  friends: friendsScreen, talk: openTalk, find: (v) => withAccount({ t: 'find', tag: v }),
  befriend: (v) => { closeDialog(); withAccount({ t: 'befriend', tag: v }); if (!friends?.find((f) => f.tag === v)?.back) toast(tr('أُرسل طلب الصداقة')); },
  unfriend: (v) => { closeDialog(); withAccount({ t: 'unfriend', tag: v }); },
  block: async (v) => { if (await ask(tr('حظر هذا اللاعب؟'), tr('لن تصلك رسائله ولا دعواته، وتنتهي الصداقة بينكما.'), tr('حظر'))) { withAccount({ t: 'block', tag: v, on: true }); friendsScreen(); } },
  unblock: (v) => { closeDialog(); withAccount({ t: 'block', tag: v, on: false }); if (screen === 'talk') openTalk(v); },
  'copy-id': () => copy(mine().tag, tr('نُسخ المعرّف')),
  'share-id': async () => {
    const text = tr('معرّفي في X·O·Y·Z هو {0}. أضفني والعب معي!', ltr(mine().tag)), url = base() + location.pathname;
    if (!navigator.share) return copy(`${text}\n${url}`, tr('نُسخ المعرّف'));
    try { await navigator.share({ title: 'X·O·Y·Z', text, url }); } catch (e) { if (e.name !== 'AbortError') copy(`${text}\n${url}`, tr('نُسخ المعرّف')); }
  },
  invite: (v) => {
    closeDialog();
    if (!remote.msg) { net.send({ t: 'create', mode: '2' }); }
    net.send({ t: 'invite', tag: v });
  },
  'join-invite': (v) => { closeDialog(); if (session) home(); go({ t: 'join', code: v }); },
  ranked: () => { if (!needAccount(tr('مباريات التصنيف تحتاج حساباً لحفظ رصيد Payag.'), A.ranked)) return; withAccount({ t: 'ranked' }); remote.msg = null; queueScreen(); },
  unranked: () => { net?.send({ t: 'unranked' }); queued = null; onlineScreen(); },
  mode: (v) => { readSetup(); setup.mode = v; if (setup.me >= seatCount(v)) setup.me = null; drawSetup(); },
  theme: (v) => { readSetup(); setup.theme = v; dressSetup(); drawSetup(); },
  'em-all': (v) => { // كل الرموز في نافذة واحدة بدل التمرير
    const [act, key] = v.split('|');
    let theme, mine, all, title = tr('اختر رمزك');
    if (act === 'em') { readSetup(); const i = +key.slice(0, -1); theme = setup.theme; all = setup.seats.slice(0, seatCount(setup.mode)).map((s) => s.em); mine = all[i]; title = tr('رمز {0}', who(setup.seats[i].name)); }
    else { const m = remote.msg; theme = m.theme; all = m.seats.map((s) => s.em); mine = m.seats[m.you].em; }
    dialog(`<h2>${title}</h2><div class="grid">${strip(theme, mine, all, 'all-' + act, key)}</div><button class="btn" data-a="close">${tr('إلغاء')}</button>`, true);
  },
  'all-em': (v) => { closeDialog(); A.em(v); }, 'all-r-em': (v) => { closeDialog(); A['r-em'](v); },
  em: (v) => { readSetup(); const [i, id] = v.split(':'); swapEm(+i, id); drawSetup(); },
  me: (v) => { readSetup(); setup.me = setup.me === +v ? null : +v; const n = store.profile().name; if (setup.me !== null && n && AUTO.test(setup.seats[setup.me].name)) setup.seats[setup.me].name = n; drawSetup(); },
  'start-local': () => { readSetup(); store.game.clear(); play({ cfg: MODES[setup.mode], seats: setup.seats.slice(0, MODES[setup.mode].players).map((s) => ({ ...s })), kind: 'local', me: setup.me }); },
  continue: () => { closeDialog(); const g = store.game.load(); if (!g) return home(); if (g.kind === 'league') L = store.league.load(); play({ ...g, saved: g }); },
  again: () => { const { cfg, seats } = session; play({ cfg, seats, ...ctx }); },
  cell: (v) => (session ?? remote)?.place(+v),
  undo: () => session.undo(), pause: () => session.pause(), resume: () => session.resume(), 'next-round': () => session.nextRound(),
  menu: () => dialog(`<h2>${tr('القائمة')}</h2><div class="row col">${session
    ? `<button class="btn" data-a="m-round">${tr('إعادة الجولة')}</button><button class="btn" data-a="m-match">${tr('إعادة اللعبة')}</button>`
    : `<button class="btn" data-a="m-mute">${tr('كتم لاعب')}</button>`}<button class="btn" data-a="rules">${tr('القواعد')}</button><button class="btn" data-a="settings">${tr('الصوت واللغة والمظهر')}</button><button class="btn" data-a="${session ? 'm-home' : 'leave'}">${session ? tr('خروج إلى الرئيسية') : tr('مغادرة المباراة')}</button><button class="btn main" data-a="close">${tr('متابعة اللعب')}</button></div>`),
  settings: () => {
    const { sound, look, lang } = store.prefs();
    dialog(`<h2>${tr('الإعدادات')}</h2><h3>${tr('اللغة')}</h3>${seg(tr('اللغة'), Object.entries(LANGS).map(([id, name]) => ['lang', id, name, id === lang]))}${screen === 'home' && !account.signedIn() ? `<h3>${tr('الحساب')}</h3><button class="btn" data-a="login">${tr('حساب جديد أو دخول')}</button>` : ''}<h3>${tr('الصوت')}</h3>${seg(tr('الصوت'), [['sound', '1', tr('يعمل'), sound], ['sound', '', tr('صامت'), !sound]])}<h3>${tr('المظهر')}</h3>${seg(tr('المظهر'), [['look', 'auto', tr('حسب الجهاز'), look === 'auto'], ['look', 'light', tr('فاتح'), look === 'light'], ['look', 'dark', tr('داكن'), look === 'dark']])}<button class="btn main" data-a="close">${tr('تم')}</button>`);
  },
  sound: (v) => { setSoundPref(!!v); A.settings(); },
  lang: (v) => {
    store.savePrefs({ lang: v }); applyLang(); toastEl.hidden = true;
    if (screen === 'home') home();
    else if (view && !resultTimer) { if (session) drawLocal(); else { drawRemote(); awayBar(remote.msg); } }
    A.settings();
  },
  look: (v) => { store.savePrefs({ look: v }); applyLook(); A.settings(); },
  'm-round': async () => { if (await ask(tr('إعادة الجولة؟'), tr('تُحذف أهداف هذه الجولة وتبدأ من جديد.'), tr('أعد الجولة'))) session?.restartRound(); },
  'm-match': async () => { if (await ask(tr('إعادة اللعبة؟'), tr('تعود كل الأهداف إلى الصفر.'), tr('أعد اللعبة'))) session?.restartMatch(); },
  'm-home': async () => { if (await ask(tr('الخروج إلى القائمة؟'), tr('تبقى المباراة محفوظة، ويمكنك متابعتها لاحقاً.'), tr('اخرج'))) home(); },
  'm-mute': () => { const m = remote.msg; dialog(`<h2>${tr('كتم رسائل لاعب')}</h2><div class="row col">${m.seats.filter((s, i) => s.id && i !== m.you).map((s) => `<button class="btn" data-a="mute" data-v="${esc(s.id)}">${icon(muted.has(s.id) ? 'mute' : 'sound')} ${who(s.name)}${muted.has(s.id) ? ` (${tr('مكتوم')})` : ''}</button>`).join('') || `<p>${tr('لا لاعبين آخرين.')}</p>`}<button class="btn main" data-a="close">${tr('تم')}</button></div>`); },
  mute: (v) => { muted.has(v) ? muted.delete(v) : muted.add(v); A['m-mute'](); },
  chat: () => dialog(`<div class="quick">${QUICK.map((q, k) => `<button class="btn${k < 8 ? ' emo' : ''}" data-a="say" data-v="${k}">${tr(q)}</button>`).join('')}</div>`),
  say: (v) => { net.send({ t: 'chat', k: +v }); closeDialog(); },

  'start-league': () => { readSetup(); L = League.createLeague(setup.seats.slice(0, seatCount(setup.mode)).map((s) => ({ ...s })), setup.me); store.league.save(L); if (store.game.load()?.kind === 'league') store.game.clear(); leagueScreen(); },
  'play-league': () => { const m = leagueMatch(); play({ ...m, kind: 'league' }); },
  'sim-league': () => { const m = leagueMatch(); L = League.record(L, simulate(m.cfg, m.seats.map((s) => s.bot))); settleLeague(); leagueScreen(); },
  'new-league': () => { store.league.clear(); openSetup('league'); },
  'end-league': async () => { if (await ask(tr('حذف الدوري؟'), tr('تُحذف نتائج الدوري كلها. المباريات التي لعبتها تبقى في ملفك.'), tr('احذف'))) { store.league.clear(); if (store.game.load()?.kind === 'league') store.game.clear(); home(); } },

  create: () => { const { roomMode } = store.prefs(); if (saveOnlineName()) createRoom(KINDS.some((k) => k.opts.includes(roomMode)) ? roomMode : '2'); },
  'no-invite': () => { pendingCode = null; clearLink(); onlineScreen(); },
  'quick-menu': () => saveOnlineName() && dialog(`<h2>${tr('خصم عشوائي')}</h2><p>${tr('تبدأ المباراة حين يكتمل العدد.')}</p><div class="row col">${['2', '3', '4', '4t', 'x3'].map((m) => `<button class="btn" data-a="quick" data-v="${m}">${tr(KINDS.find((k) => k.opts.includes(m)).name)}</button>`).join('')}<button class="btn quiet" data-a="close">${tr('إلغاء')}</button></div>`),
  quick: (v) => { closeDialog(); go({ t: 'quick', mode: v }); },
  'join-room': (v) => saveOnlineName() && go({ t: 'join', code: v }),
  scan: scanCode,
  'r-theme': (v) => { store.savePrefs({ theme: v }); net.send({ t: 'theme', theme: v }); },
  'r-em': (v) => net.send({ t: 'emblem', em: v }),
  'bot-em': (v) => { const m = remote.msg; dialog(`<h2>${tr('رمز {0}', who(m.seats[v].name))}</h2><div class="grid">${strip(m.theme, m.seats[v].em, m.seats.map((s) => s.em), 'bot-set', v + ':')}</div><button class="btn" data-a="close">${tr('إلغاء')}</button>`, true); },
  'bot-set': (v) => { const [seat, em] = v.split(':'); closeDialog(); net.send({ t: 'emblem', seat: +seat, em }); },
  open: (v) => net.send({ t: 'open', open: !!v }),
  'invite-list': () => { net.send({ t: 'friends' }); const on = (friends ?? []).filter((f) => f.on); dialog(`<h2>${tr('ادعُ صديقاً')}</h2><div class="row col">${on.map((f) => `<button class="btn" data-a="invite" data-v="${esc(f.tag)}">${who(f.name)}</button>`).join('') || `<p>${tr('لا أصدقاء متصلون الآن.')}</p>`}<button class="btn main" data-a="close">${tr('إغلاق')}</button></div>`); },
  sit: (v) => net.send({ t: 'sit', seat: +v }), kick: (v) => net.send({ t: 'kick', seat: +v }),
  rmode: (v) => { store.savePrefs({ roomMode: v }); net.send({ t: 'mode', mode: v }); }, 'start-room': () => net.send({ t: 'start' }),
  rematch: () => net.send({ t: 'rematch', yes: true }), 'back-in': () => net.send({ t: 'back' }), 'go-on': () => net.send({ t: 'go-on' }),
  copy: () => copy(invite()),
  share: async () => { if (!navigator.share) return copy(invite()); try { await navigator.share({ title: 'X·O·Y·Z', text: inviteText(), url: invite() }); } catch (e) { if (e.name !== 'AbortError') copy(invite()); } },
  'share-game': async () => {
    const url = base() + location.pathname;
    if (!navigator.share) return copy(url);
    try { await navigator.share({ title: 'X·O·Y·Z', text: tr('جرّب لعبة X·O·Y·Z والعب معي'), url }); } catch (e) { if (e.name !== 'AbortError') copy(url); }
  },
  // الخروج من مباراة جارية: يبقى المقعد محفوظاً، أو تُلغى نهائياً. ومن غير ذلك خروج مباشر.
  leave: () => {
    const m = remote?.msg;
    if (m?.phase !== 'play' || m.seat < 0) return A.drop();
    const keep = m.ranked ? tr('مباراة التصنيف لا تتوقف: عد خلال دقيقة ونصف وإلا تُحسب خسارة.') : m.public || m.open ? tr('مقعدك محفوظ. بعد نصف دقيقة يلعب روبوت مكانك حتى تعود.') : tr('تتوقف المباراة ويبقى كل شيء محفوظاً حتى تعود.');
    dialog(`<h2>${tr('الخروج من المباراة')}</h2><p>${keep}</p>${others(m) ? `<p class="hint">${tr('الإلغاء يُحسب عليك خسارة، ويكمل روبوت مكانك.')}</p>` : ''}<div class="row col"><button class="btn main" data-a="out">${tr('اخرج وأكملها لاحقاً')}</button><button class="btn" data-a="drop">${tr('إلغاء المباراة')}</button><button class="btn quiet" data-a="close">${tr('متابعة اللعب')}</button></div>`);
  },
  out: () => {
    held = remote.msg; remote.msg = null; closeDialog(); clearLink();
    net.send({ t: 'out' });
    if (!me) { setTimeout((n) => n?.close(), 150, net); net = null; remote = null; status = 'idle'; }
    home();
  },
  drop: () => {
    const m = remote?.msg;
    if (!me && m?.kind && others(m)) note(m.kind, tally(m.match, m.you, { quit: m.you }));
    closeDialog(); leaveOnline(); home();
  },
  'held-ask': heldDialog, 'saved-ask': heldDialog,
  'held-go': () => { closeDialog(); want = 'go'; connect(); net.send({ t: 'resume' }); toast(tr('جارٍ الاتصال...')); },
  'held-drop': () => {
    const m = held;
    closeDialog();
    if (!m) return home();
    if (!me && m.kind && others(m)) note(m.kind, tally(m.match, m.you, { quit: m.you }));
    connect(); if (!net.ready) want = 'drop';
    net.send({ t: 'leave' }); held = null; live(false); home();
  },
  'saved-drop': () => { closeDialog(); store.game.clear(); home(); },
  install: async () => {
    if (installEvt) { installEvt.prompt(); installEvt = null; return; }
    const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1), android = /Android/.test(ua);
    const list = (l) => `<ol class="steps">${l.map((s) => `<li>${s}</li>`).join('')}</ol>`;
    const forAndroid = `<h3>Android</h3>${list([tr('افتح اللعبة في Chrome.'), tr('افتح قائمة النقاط الثلاث.'), tr('اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».')])}`;
    const forIos = `<h3>iPhone</h3>${list([tr('افتح اللعبة في Safari.'), `${tr('اضغط زر المشاركة. إن لم تره، اضغط النقاط الثلاث أولاً.')} ${icon('share')}`, tr('انزل في القائمة واختر «إضافة إلى الشاشة الرئيسية».'), tr('اضغط «إضافة».')])}
    ${account.signedIn() ? '' : `<p class="hint">${tr('اللعبة المثبتة لا ترى أرقام من لعب بلا حساب في Safari. أنشئ حساباً أولاً، ثم ادخل به بعد التثبيت.')}</p>`}`;
    const forPc = `<h3>${tr('الكمبيوتر')}</h3>${list([tr('افتح اللعبة في Chrome أو Edge.'), tr('اضغط علامة التثبيت في شريط العنوان.')])}`;
    dialog(`<h2>${tr('أضف اللعبة إلى شاشتك')}</h2>${siteLink()}${ios ? forIos : android ? forAndroid : forAndroid + forIos + forPc}<div class="row"><button class="btn main" data-a="close">${tr('تم')}</button></div>`);
  },
  reload: () => { navigator.serviceWorker?.getRegistration().then((r) => r?.waiting ? r.waiting.postMessage('skip') : location.reload()); },
};

document.addEventListener('pointerdown', unlock);
document.addEventListener('visibilitychange', () => { if (!document.hidden) unlock(); });
document.addEventListener('keydown', unlock);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
  guard();
  if (b && !b.disabled) A[b.dataset.a]?.(b.dataset.v);
});
document.addEventListener('change', (e) => {
  const { c, v } = e.target.dataset;
  if (c === 'bot') {
    readSetup();
    const s = setup.seats[v], was = AUTO.test(s.name);
    s.bot = +e.target.value;
    if (was) s.name = `${s.bot ? 'روبوت' : 'لاعب'} ${+v + 1}`;
    if (s.bot && setup.me === +v) setup.me = null;
    drawSetup(); document.getElementById('b' + v)?.focus();
  }
  if (c === 'rbot') net.send({ t: 'bot', seat: +v, level: +e.target.value });
});
document.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = e.target.dataset.f;
  if (f === 'friend') {
    const v = digits(document.getElementById('ftag').value).replace(/\D/g, '');
    if (!/^[1-9]\d{7}$/.test(v)) return toast(tr('المعرّف 8 أرقام، مثل {0}', '12345678'));
    if (v === mine()?.tag) return toast(tr('هذا معرّفك أنت'));
    return A.find(v);
  }
  if (f === 'dm') {
    const text = document.getElementById('dm').value.trim();
    if (!text || sending) return;
    if (!net?.ready || !me) return toast(tr('لا اتصال الآن، حاول بعد قليل'));
    sending = true; app.querySelector('.say .btn.main').disabled = true;
    return net.send({ t: 'dm', tag: talk.player.tag, text });
  }
  if (f === 'login') {
    const name = document.getElementById('lname').value.trim(), pass = document.getElementById('lpass').value;
    if (!goodName(name)) return toast(tr('اكتب اسم دخول من حرفين إلى 14، بلا رموز'));
    if (pass.length < MIN_PASS) return toast(tr('كلمة السر {0} خانات على الأقل', MIN_PASS));
    if (!e.target.dataset.new) { loginBusy(true); return logIn(name, pass); }
    return askServer({ t: 'signup', name, pass });
  }
  if (f === 'recover') {
    const name = document.getElementById('lname').value.trim(), pass = document.getElementById('lpass').value, code = document.getElementById('lcode').value;
    if (!goodName(name)) return toast(tr('اكتب اسم دخول من حرفين إلى 14، بلا رموز'));
    if (!goodRecovery(code)) return toast(tr('رمز الاسترجاع 12 خانة'));
    if (pass.length < MIN_PASS) return toast(tr('كلمة السر {0} خانات على الأقل', MIN_PASS));
    return askServer({ t: 'recover', name, code, pass });
  }
  if (f === 'password') {
    const pass = document.getElementById('lpass').value;
    if (pass.length < MIN_PASS) return toast(tr('كلمة السر {0} خانات على الأقل', MIN_PASS));
    loginBusy(true);
    return account.newPassword(pass).then((r) => { if (r === 'ok') closeDialog(); else loginBusy(false); toast({ ok: tr('تغيرت كلمة السر'), same: tr('هذه كلمة السر الحالية نفسها'), weak: tr('كلمة السر سهلة، اختر أصعب منها') }[r]); },
      () => { loginBusy(false); toast(tr('لم تتغير كلمة السر. سجّل الخروج وادخل ثم حاول مرة أخرى')); });
  }
  if (f !== 'join' || !saveOnlineName()) return;
  const code = digits(document.getElementById('code').value);
  if (!/^\d{5}$/.test(code)) return toast(tr('الرمز 5 أرقام'));
  go({ t: 'join', code });
});
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
document.addEventListener('gesturestart', (e) => e.preventDefault()); // منع التكبير العرضي على iOS

// يعمل بلا إنترنت. النسخة الجديدة لا تُفعَّل وسط مباراة، بل بعد موافقة اللاعب.
if ('serviceWorker' in navigator && onlineOk) {
  let reloading = false;
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && !reloading) { reloading = true; location.reload(); } });
  navigator.serviceWorker.register('sw.js').then((r) => {
    const offer = () => { if (r.waiting && navigator.serviceWorker.controller) document.getElementById('update').hidden = false; };
    offer();
    r.addEventListener('updatefound', () => r.installing?.addEventListener('statechange', offer));
  }).catch(() => {});
}

setSound(store.prefs().sound);
if (!store.prefs().lang) store.savePrefs({ lang: pickLang() });
applyLang();
applyLook();
const code = codeIn(location.search + location.hash);
if (onlineOk && code) pendingCode = code;
function start() {
  home();
  if (onlineOk && store.prefs().live) connect(); // يسأل الخادم عن مباراته، فيظهر خيار الإكمال أو الإلغاء
  else if (!pendingCode && savedLocal()) heldDialog();
  if (pendingCode) { if (store.profile().name) go({ t: 'join', code: pendingCode }); else onlineScreen(); }
}
if (store.prefs().picked) start(); else langScreen();
const ready = account.init();
ready.then((r) => {
  if (r.failed) toast(tr('لم يكتمل الدخول، حاول مرة أخرى'));
  freshLogin = !!r.fresh;
  if (r.ok && account.signedIn()) { if (net?.ready) authenticate(); else connect(); }
  if (r.ok && screen === 'home') home();
  if (r.ok && screen === 'online' && !document.activeElement?.matches('input')) onlineScreen();
});

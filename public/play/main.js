import { MODES, LEAGUE_MODES, SYMBOLS, results, teamOf } from './shared/engine.js';
import { Session, simulate } from './shared/session.js';
import { LEVELS } from './shared/ai.js';
import * as League from './shared/league.js';
import { QUICK } from './shared/chat.js';
import { THEMES, EMBLEMS, dress, isTheme } from './shared/themes.js';
import { glyph, piece, mark, icon } from './glyphs.js';
import { GameView, Remote, esc, goals, payagFor } from './game.js';
import { Net, base, available as onlineOk } from './net.js';
import { qrcode } from './vendor/qrcode.js';
import { sfx, setSound, unlock } from './audio.js';
import * as store from './store.js';
import * as account from './account.js';
import { goodName, MIN_PASS, MAX_PASS } from './shared/login.js';

const app = document.getElementById('app');
const dlg = document.getElementById('dialog');
const toastEl = document.getElementById('toast');
// كل نوع لعب وله لوحتان، والدوري لثلاثة أو أربعة.
const KINDS = [
  { name: 'لاعبان', opts: ['2'] }, { name: '3 لاعبين', opts: ['3', '3b'] }, { name: '4 لاعبين', opts: ['4', '4b'] },
  { name: 'فريقان', opts: ['4t', '4tb'] }, { name: 'دوري', opts: ['league3', 'league'] },
];
const isLeague = (m) => m.startsWith('league');
const optName = (m) => (isLeague(m) ? (m === 'league' ? '4 لاعبين' : '3 لاعبين') : `لوحة ${MODES[m].size}×${MODES[m].size}`);
const modeInfo = (m) => (m === 'league3' ? '6 مباريات ذهاباً وإياباً، ثم نهائي من جولتين بين الأول والثاني.' : m === 'league' ? '12 مباراة ذهاباً وإياباً، ثم نهائي من جولتين بين الأول والثاني.'
  : `${MODES[m].rounds} جولات على لوحة ${MODES[m].size}×${MODES[m].size}${MODES[m].teams ? '. اللاعبان 1 و3 ضد 2 و4' : ''}.`);
const modeName = (m) => `${KINDS.find((k) => k.opts.includes(m)).name}، ${optName(m)}`;
const seatCount = (m) => (m === 'league3' ? 3 : m === 'league' ? 4 : MODES[m].players);
const AUTO = /^(لاعب|روبوت) \d$/;

let view = null, session = null, ctx = null;   // ctx: معلومات المباراة المحلية { kind, me }
let L = null;                                   // الدوري الجاري
let net = null, remote = null, status = 'idle', pendingCode = null;
const muted = new Set();
let me = null, friends = null, top = null, queued = null, rankTab = 'world'; // الحساب العالمي
let setup = null, countdown = null, screen = 'home', installEvt = null, resultTimer = null;

// ---------- أدوات ----------
let toastTimer;
function toast(t) { toastEl.textContent = t; toastEl.hidden = false; clearTimeout(toastTimer); toastTimer = setTimeout(() => (toastEl.hidden = true), 2600); }

let answer = null;
function dialog(html, wide) {
  dlg.className = wide ? 'wide' : '';
  dlg.innerHTML = html;
  if (!dlg.open) dlg.showModal();
}
const closeDialog = () => dlg.open && dlg.close();
dlg.addEventListener('close', () => { answer?.(false); answer = null; });
dlg.addEventListener('click', (e) => { if (e.target === dlg) closeDialog(); });
const ask = (title, text, yes = 'نعم', no = 'إلغاء') => {
  // لا نغلق النافذة المفتوحة أولاً: حدث close يصل متأخراً فيلغي السؤال الجديد.
  dialog(`<h2>${title}</h2><p>${text}</p><div class="row"><button class="btn main" data-a="yes">${yes}</button><button class="btn" data-a="close">${no}</button></div>`);
  return new Promise((r) => { answer = r; });
};

function stopView() {
  view?.destroy(); view = null;
  clearInterval(countdown); clearTimeout(resultTimer); resultTimer = null;
}
// شريط أفقي من الرموز. mine: المختار، taken: رموز الآخرين.
const strip = (theme, mine, taken, act, v = '') => `<div class="strip">${act === 'bot-set' || act.startsWith('all-') ? '' : `<button class="em-b all" data-a="em-all" data-v="${act}|${v}"><span>${THEMES[theme].list.length}</span><small>عرض الكل</small></button>`}${THEMES[theme].list.map(([id, name]) => `<button class="em-b${id === mine ? ' on' : ''}" data-a="${act}" data-v="${v}${id}" aria-label="${name}" aria-pressed="${id === mine}"${id !== mine && taken.includes(id) ? ' disabled' : ''}>${piece(id)}<small>${name}</small></button>`).join('')}</div>`;
const seg = (label, items) => `<div class="seg" role="group" aria-label="${label}">${items.map(([act, v, text, on]) => `<button class="${on ? 'on' : ''}" data-a="${act}" data-v="${v}" aria-pressed="${on}">${text}</button>`).join('')}</div>`;
const themePicker = (cur, act) => seg('شكل القطع', Object.entries(THEMES).map(([id, t]) => [act, id, t.name, id === cur]));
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
}
const head = (title, back = 'home') => `<header class="top"><button class="ib" data-a="${back}" aria-label="رجوع">${icon('back')}</button><h1>${title}</h1></header>`;
const every = (fn) => { clearInterval(countdown); fn(); countdown = setInterval(fn, 250); };

// ---------- الرئيسية ----------
function home() {
  session?.destroy(); session = null;
  const p = me ? { ...me, id: me.tag, matches: me.wins + me.draws + me.losses } : store.profile(), g = store.game.load(), l = store.league.load();
  // لوحة حقيقية من وسط مباراة: رباعي للاعب الأول يوشك أن يصبح خماسياً.
  const demo = 'X.O.Y.X.OZ..X.OY..X.O.Z.', ems = heroEms();
  show('home', `
<section class="home">
  <header class="hbar">
    <button class="me" data-a="profile"><span class="ava">${piece(ems[0], 'X')}</span><span><b>${esc(p.name || 'أضف اسمك')}</b><small dir="ltr">${p.id}</small></span></button>
    <span class="stats"><span><b>${p.payag}</b> Payag</span><span><b>${p.wins}</b> فوز</span></span>
    <button class="ib" data-a="settings" aria-label="الإعدادات">${icon('gear')}</button>
  </header>
  <div class="hero">
    <h1 class="logo" dir="ltr" aria-label="X O Y Z">${SYMBOLS.map((s) => glyph(s)).join('')}</h1>
    <div class="hboard"><div class="board" style="--n:5" aria-hidden="true">${[...demo.padEnd(25, '.')].map((c, i) => { const k = SYMBOLS.indexOf(c); return `<div class="cell${c === 'X' ? ' scored' : ''}" data-s="${k < 0 ? '' : c}" style="--i:${i}">${k < 0 ? '' : piece(ems[k], c) + mark(ems[k], c)}</div>`; }).join('')}</div></div>
  </div>
  <div class="menu">
    ${g?.kind === 'local' ? '<button class="btn main" data-a="continue">متابعة المباراة المحفوظة</button>' : ''}
    <button class="btn ${g?.kind === 'local' ? '' : 'main'}" data-a="online">${icon('users')} العب مع أصدقائك أونلاين</button>
    <div class="row"><button class="btn" data-a="local">على هذا الجهاز</button>
    <button class="btn" data-a="league">${l ? 'متابعة الدوري' : 'دوري البطولة'}</button></div>
    <nav class="links">
      <button data-a="rules">${icon('book')}القواعد</button>
      <button data-a="ranks">${icon('cup')}الصدارة</button>
      ${account.enabled() ? `<button data-a="friends">${icon('users')}الأصدقاء</button>` : ''}
      <button data-a="share-game">${icon('share')}شارك اللعبة</button>
      <button data-a="install">${icon('down')}تثبيت</button>
    </nav>
  </div>
</section>`);
}
// رموز اللاعب المفضلة، من آخر طقم اختاره.
const heroEms = () => { const { theme, ems } = store.prefs(); return dress(isTheme(theme) ? theme : 'classic', SYMBOLS.map((_, i) => ems[i] ?? null)); };

const RULES = `<h2>طريقة اللعب</h2>
<ol class="rules"><li>ضع رمزك في خانة فارغة حين يأتي دورك. لديك 40 ثانية.</li>
<li>اربط رموزك أفقياً أو عمودياً أو قطرياً لتسجل أهدافاً.</li>
<li>إطالة الخط تضيف قيمته الجديدة فوق ما سجلته: الثلاثي 2، فإن صار رباعياً +4 والمجموع 6، فإن صار خماسياً +7 والمجموع 13.</li>
<li>حركة تُكمل أكثر من خط تجمع قيمها كلها.</li>
<li>الجولة تنتهي بامتلاء اللوحة، والفوز لأعلى مجموع في كل الجولات.</li></ol>
<div class="values">${[[3, 2, 'X'], [4, 4, 'O'], [5, 7, 'Y'], [6, 10, 'Z']].map(([n, v, s]) => `<div><span>${glyph(s).repeat(n)}</span><b>+${v}</b></div>`).join('')}</div>
<div class="row"><button class="btn main" data-a="close">فهمت</button></div>`;

const localRanks = () => {
  const l = store.board();
  return l.length
    ? `<p class="hint">أعلى 20 نتيجة على هذا الجهاز.</p><ol class="ranks">${l.map((e, i) => `<li><i>${i + 1}</i><span>${esc(e.name)}</span><small>${e.date ? new Date(e.date).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'short' }) : ''}</small><b>${e.score}</b></li>`).join('')}</ol>`
    : '<div class="empty"><h2>لا نتائج بعد</h2><p>أكمل مباراة على هذا الجهاز لتظهر نتيجتك هنا.</p><button class="btn main" data-a="local">ابدأ مباراة</button></div>';
};
const worldRanks = () => (top === null ? '<div class="empty"><p>جارٍ التحميل...</p></div>' : !top.length
  ? '<div class="empty"><h2>لا أحد في التصنيف بعد</h2><p>العب مباراة تصنيف لتكون الأول.</p><button class="btn main" data-a="ranked">ابحث عن خصم</button></div>'
  : `<p class="hint">الترتيب حسب Payag ثم مجموع الأهداف.${me && me.wins + me.draws + me.losses ? ` ترتيبك ${me.rank}.` : ''}</p><ol class="ranks world">${top.map((e) => `<li class="${me?.tag === e.tag ? 'mine' : ''}"><i>${e.rank}</i><span>${esc(e.name)}<small dir="ltr">${esc(e.tag)}</small></span><small>${goals(e.points)}</small><b>${e.payag}</b></li>`).join('')}</ol>`);
function ranks() {
  const world = account.enabled() && rankTab === 'world';
  show('ranks', head('لوحة الصدارة') + `<div class="page">${account.enabled() ? `<div class="tabs"><button class="chip${world ? ' on' : ''}" data-a="tab" data-v="world">العالم</button><button class="chip${world ? '' : ' on'}" data-a="tab" data-v="local">هذا الجهاز</button></div>` : ''}<div id="ranklist">${world ? worldRanks() : localRanks()}</div></div>`);
}
function openRanks() { ranks(); if (account.enabled() && rankTab === 'world') { connect(); net.send({ t: 'top' }); } }

const statGrid = (list) => `<dl class="pstats">${list.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
function profileDialog() {
  const p = store.profile();
  dialog(`<h2>ملفك الشخصي</h2><label class="field">الاسم<input id="pname" maxlength="14" value="${esc(me?.name ?? p.name)}" placeholder="اسمك في اللعبة" autocomplete="nickname"></label>
  ${me ? `<h3>حسابك العالمي <span dir="ltr">${esc(me.tag)}</span></h3>${statGrid([['Payag', me.payag], ['الترتيب', me.wins + me.draws + me.losses ? me.rank : '-'], ['فوز', me.wins], ['نامدار', me.namdar], ['پهلوان', me.pahlawan]])}` : ''}
  <h3>على هذا الجهاز</h3>${statGrid([['Payag', p.payag], ['فوز', p.wins], ['مباريات', p.matches], ['نامدار', p.namdar], ['پهلوان', p.pahlawan]])}
  <div class="row"><button class="btn main" data-a="save-profile">حفظ</button><button class="btn" data-a="close">إلغاء</button></div>
  ${me ? '<div class="row"><button class="btn quiet" data-a="signout">تسجيل الخروج</button><button class="btn quiet" data-a="delete-account">حذف الحساب</button></div>'
    : account.enabled() ? '<button class="btn" data-a="login">تسجيل الدخول للتصنيف العالمي</button>' : ''}`);
}
// أول مرة على هذا الجهاز نعرض «حساب جديد»، وبعدها «دخول».
let loginWhy, signing = null;
function loginDialog(why = 'الحساب يحفظ رصيد Payag وترتيبك العالمي وأصدقاءك، ويعمل على كل أجهزتك.', fresh = !store.prefs().login, name = store.prefs().login ?? store.profile().name) {
  loginWhy = why; signing = null; afterLogin = null;
  dialog(`<h2>${fresh ? 'حساب جديد' : 'تسجيل الدخول'}</h2><p>${why}</p>
  <div class="seg"><button class="${fresh ? 'on' : ''}" data-a="login-tab" data-v="new">حساب جديد</button><button class="${fresh ? '' : 'on'}" data-a="login-tab" data-v="old">لدي حساب</button></div>
  <form data-f="login" data-new="${fresh ? 1 : ''}" novalidate><label class="field">اسم الدخول<input id="lname" maxlength="14" value="${esc(name)}" autocomplete="username" autocapitalize="none" spellcheck="false"></label>
  <label class="field">كلمة السر<span class="peek"><input id="lpass" type="password" dir="ltr" maxlength="${MAX_PASS}" autocomplete="${fresh ? 'new' : 'current'}-password"><button type="button" class="btn" data-a="peek">إظهار</button></span></label>
  <p class="hint">${fresh ? `${MIN_PASS} خانات أو أكثر. احفظها عندك، فلا يمكن استرجاعها بالبريد.` : 'الاسم وكلمة السر اللذان أنشأت بهما حسابك.'}</p>
  <button class="btn main">${fresh ? 'أنشئ الحساب' : 'دخول'}</button></form>
  ${account.hasGoogle() ? '<button class="btn" data-a="google">المتابعة بحساب Google</button>' : ''}
  <button class="btn quiet" data-a="close">ليس الآن</button>`);
}
const loginBusy = (on) => { const b = dlg.querySelector('[data-f=login] .btn.main'); if (b) b.disabled = on; };
async function logIn(name, pass) {
  try {
    if (!await account.withPassword(name, pass)) { loginBusy(false); return toast('الاسم أو كلمة السر غير صحيحة'); }
  } catch (e) { loginBusy(false); return toast(e.status === 429 ? 'محاولات كثيرة، انتظر دقيقة' : 'تعذر الدخول، تحقق من الاتصال'); }
  store.savePrefs({ login: name });
  if (!store.profile().name) store.saveProfile({ name });
  freshLogin = true;
  closeDialog();
  connect();
  net.name = store.profile().name;
  if (net.ready) { net.send({ t: 'name', name: net.name }); authenticate(); }
  const then = afterLogin; afterLogin = null; then?.();
}
// رد الخادم على إنشاء الحساب.
function onSignup(code) {
  const s = signing; signing = null;
  if (!s) return;
  if (code === 'ok') return logIn(s.name, s.pass);
  loginBusy(false);
  toast({ taken: 'الاسم محجوز، جرّب اسماً آخر أو أضف إليه رقماً', weak: 'كلمة السر سهلة، اختر أصعب منها', slow: 'أُنشئت حسابات كثيرة، حاول بعد ساعة' }[code] ?? 'تحقق من الاسم وكلمة السر');
}
// then: ما كان يريده اللاعب، يُكمَل بعد الدخول.
let afterLogin = null;
const needAccount = (why, then) => {
  if (!account.enabled()) { toast('الحسابات غير متاحة الآن. تحقق من الاتصال'); return false; }
  if (!me && !account.signedIn()) { loginDialog(why); afterLogin = then; return false; }
  return true;
};

// ---------- الأصدقاء ----------
function friendsScreen() {
  if (!needAccount('سجّل الدخول لتضيف أصدقاءك بمعرّفهم وتدعوهم إلى غرفتك.', friendsScreen)) return;
  withAccount({ t: 'friends' });
  drawFriends();
}
function drawFriends() {
  const l = friends ?? [], pals = l.filter((f) => f.mine && f.back), asks = l.filter((f) => !f.mine), sent = l.filter((f) => f.mine && !f.back);
  const typed = document.getElementById('ftag')?.value ?? '';
  const row = (f, act) => `<li><span>${esc(f.name)}<small dir="ltr">${esc(f.tag)}</small></span><small>${f.payag} Payag</small>${act}</li>`;
  const drop = (f) => `<button class="chip" data-a="unfriend" data-v="${esc(f.tag)}">إزالة</button>`;
  show('friends', head('الأصدقاء') + `<div class="page">
  <form class="joinbox" data-f="friend" novalidate><label class="field" for="ftag">أضف صديقاً بمعرّفه</label><div class="row"><input id="ftag" dir="ltr" maxlength="6" placeholder="#XZ892" autocomplete="off" autocapitalize="characters" value="${esc(typed)}"><button class="btn main">أضف</button></div>
  <p class="hint">معرّفك <b dir="ltr">${me ? esc(me.tag) : '...'}</b>. تكتمل الصداقة حين يضيف كل منكما الآخر.</p></form>
  ${asks.length ? `<h2>أضافوك</h2><ul class="flist">${asks.map((f) => row(f, `<button class="chip on" data-a="befriend" data-v="${esc(f.tag)}">أضفه</button>${drop(f)}`)).join('')}</ul>` : ''}
  ${pals.length ? `<h2>أصدقاؤك</h2><ul class="flist">${pals.map((f) => row(f, (f.on ? `<button class="chip on" data-a="invite" data-v="${esc(f.tag)}">ادعُه</button>` : '<small>غير متصل</small>') + drop(f))).join('')}</ul>` : ''}
  ${sent.length ? `<h2>بانتظار أن يضيفوك</h2><ul class="flist">${sent.map((f) => row(f, drop(f))).join('')}</ul>` : ''}
  ${friends === null ? '<p class="hint">جارٍ التحميل...</p>' : l.length ? '' : '<div class="empty"><h2>لا أصدقاء بعد</h2><p>أرسل معرّفك لصديقك واطلب معرّفه.</p></div>'}</div>`);
}

// ---------- الإعداد ----------
function openSetup(kind) {
  const p = store.profile(), { theme, ems } = store.prefs(), t = isTheme(theme) ? theme : 'classic';
  setup = { kind, mode: kind === 'league' ? 'league' : '2', me: 0, theme: t, seats: SYMBOLS.map((_, i) => ({ name: i ? `لاعب ${i + 1}` : p.name || 'لاعب 1', em: ems[i] ?? null, bot: kind === 'league' && i ? 2 : i === 1 ? 2 : 0 })) };
  setup.seats.forEach((s, i) => { if (s.bot) s.name = `روبوت ${i + 1}`; });
  dressSetup(); drawSetup();
}
function dressSetup() {
  dress(setup.theme, setup.seats.map((s) => s.em)).forEach((em, i) => (setup.seats[i].em = em));
  store.savePrefs({ theme: setup.theme, ems: setup.seats.map((s) => s.em) });
}
function readSetup() {
  setup.seats.forEach((s, i) => { const el = document.getElementById('n' + i); if (el) s.name = el.value.trim() || (s.bot ? `روبوت ${i + 1}` : `لاعب ${i + 1}`); });
}
function drawSetup() {
  const n = seatCount(setup.mode), league = setup.kind === 'league', seats = setup.seats.slice(0, n);
  show('setup', head(league ? 'دوري البطولة' : 'مباراة جديدة') + `<div class="page">
  ${modePicker(setup.mode, 'mode', league ? 'only' : null)}
  <h2>شكل القطع</h2>${themePicker(setup.theme, 'theme')}
  <h2>اللاعبون</h2>
  <div class="seats">${seats.map((s, i) => `<div class="seat s${SYMBOLS[i]}">${piece(s.em, SYMBOLS[i])}
    <input id="n${i}" maxlength="14" value="${esc(s.name)}" aria-label="اسم اللاعب ${i + 1}">
    <button class="chip${setup.me === i ? ' on' : ''}" data-a="me" data-v="${i}" aria-pressed="${setup.me === i}"${s.bot ? ' disabled' : ''}>هذا أنا</button>
    <select id="b${i}" data-c="bot" data-v="${i}" aria-label="نوع اللاعب ${i + 1}">${['بشري', ...LEVELS.slice(1).map((l) => 'روبوت ' + l)].map((t, k) => `<option value="${k}"${s.bot === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
    ${MODES[setup.mode]?.teams ? `<small class="side">فريق ${'AB'[teamOf(i)]}</small>` : ''}
    ${setup.theme === 'classic' ? '' : strip(setup.theme, s.em, seats.map((x) => x.em), 'em', i + ':')}</div>`).join('')}</div>
  <p class="hint">النتائج تُحفظ في الملف الشخصي لصاحب «هذا أنا» فقط.</p>
  <button class="btn main big" data-a="${league ? 'start-league' : 'start-local'}">${league ? 'ابدأ الدوري' : 'ابدأ اللعب'}</button></div>`);
}
// league: null بلا دوري، 'also' مع الدوري، 'only' الدوري وحده
function modePicker(cur, act, league = null) {
  const kinds = KINDS.filter((k) => (isLeague(k.opts[0]) ? league : league !== 'only')), kind = kinds.find((k) => k.opts.includes(cur)), at = kind.opts.indexOf(cur);
  return `<div class="modes">${kinds.length > 1 ? seg('عدد اللاعبين', kinds.map((k) => [act, k.opts[at] ?? k.opts[0], k.name, k === kind])) : ''}
  ${kind.opts.length > 1 ? seg('الحجم', kind.opts.map((m) => [act, m, optName(m), m === cur])) : ''}<p class="hint">${modeInfo(cur)}</p></div>`;
}

// ---------- مباراة محلية ----------
function play({ cfg, seats, saved = null, kind, me = null, title = '' }) {
  session?.destroy();
  ctx = { kind, me, title };
  session = new Session({ cfg, seats, saved, onChange: onLocal });
  show('game', '');
  view = new GameView(app, { session, title, you: me });
  session.start();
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
  } else store.game.save({ kind: ctx.kind, me: ctx.me, title: ctx.title, ...session.save() });
}
function commitLocal() {
  const st = session.state, seats = session.seats, res = results(st);
  if (ctx.kind === 'league') {
    const { type } = League.next(L);
    L = League.record(L, st);
    settleLeague();
    return () => resultScreen(st, seats, { league: type });
  }
  store.addScores(seats.flatMap((s, i) => (s.bot || !st.totals[i] ? [] : [{ name: s.name, score: st.totals[i] }])));
  if (ctx.me !== null) store.bump({ matches: 1, wins: !res.draw && res.winners.includes(ctx.me) ? 1 : 0 });
  return () => resultScreen(st, seats, {});
}

function resultScreen(st, seats, { league, online, ranked, forfeit }) {
  const r = outcome(st, forfeit), sym = (i) => seats[i].sym ?? SYMBOLS[i], art = (i) => piece(seats[i].em, sym(i));
  const title = r.draw ? 'تعادل!' : r.teams ? `فاز فريق ${teamOf(r.winners[0]) ? 'B' : 'A'}` : `فاز ${esc(seats[r.winners[0]].name)}`;
  show('result', `<section class="page result">
  <div class="win-art">${(r.draw && !r.teams ? r.mvp : r.winners).map(art).join('')}</div>
  <h1>${title}</h1>${forfeit === null || forfeit === undefined ? '' : `<p>انسحب ${esc(seats[forfeit].name)}</p>`}${ranked ? `<p id="payag" class="gain">${payagLine()}</p>` : ''}
  ${r.teams ? `<div class="teams">${r.teams.map((t, k) => `<div class="team${!r.draw && teamOf(r.winners[0]) === k ? ' won' : ''}"><span>${art(k)}${art(k + 2)} فريق ${'AB'[k]}</span><b>${t}</b></div>`).join('')}</div>` : ''}
  <ol class="podium">${r.ranking.map((x) => `<li class="m${x.rank} s${sym(x.seat)}"><i>${x.rank}</i>${art(x.seat)}<span>${esc(seats[x.seat].name)}${r.mvp.includes(x.seat) && x.total ? `<em class="crown">${icon('crown')} MVP</em>` : ''}${league === 'group' ? `<em class="crown" dir="ltr">+${payagFor(x.total, st.totals[1 - x.seat])} Payag</em>` : ''}</span><b>${x.total}<small>أهداف</small></b></li>`).join('')}</ol>
  <div class="row col">${league ? '<button class="btn main big" data-a="league-table">متابعة الدوري</button>'
    : ranked ? '<button class="btn main big" data-a="ranked">خصم جديد</button><button class="btn" data-a="leave">القائمة الرئيسية</button>'
    : online ? '<div id="rematch"></div><button class="btn" data-a="leave">مغادرة الغرفة</button>'
      : '<button class="btn main big" id="again" data-a="again">إعادة المباراة <span></span></button><button class="btn" data-a="local">مباراة جديدة</button><button class="btn" data-a="home">القائمة الرئيسية</button>'}</div></section>`);
  if (!league && !online) {
    const end = Date.now() + 15000, b = document.getElementById('again');
    every(() => { const s = Math.max(0, Math.ceil((end - Date.now()) / 1000)); b.querySelector('span').textContent = s ? `(${s})` : ''; if (!s) { b.disabled = true; clearInterval(countdown); } });
  }
}

// ---------- الدوري ----------
const leagueLabel = (D, n) => ({ group: `المباراة ${n.index + 1} من ${D.matches.length}`, playoff: 'مباراة فاصلة على التأهل', final: 'النهائي العظيم' }[n.type]);
const lp = (D, id) => piece(D.players[id].em, SYMBOLS[id]);
const nm = (D, id) => `${lp(D, id)}<span>${esc(D.players[id].name)}</span>`;
const champHtml = (D, action) => {
  const a = League.awards(D), who = (l) => l.map((i) => esc(D.players[i].name)).join(' و');
  return `<section class="champ"><div class="win-art">${lp(D, a.champion)}</div><h2>${icon('crown')} البطل ${who([a.champion])}</h2><p>الوصيف ${who([a.runnerUp])}، نتيجة النهائي ${Math.max(...D.final.score)} - ${Math.min(...D.final.score)}</p>
    <div class="medals"><div>${icon('star')}<b>نامدار</b><small>أكثر ربطات خماسية</small><span>${a.namdar.length ? `${who(a.namdar)} (${a.fives[a.namdar[0]]})` : 'لا خماسيات في البطولة'}</span></div>
    <div>${icon('bolt')}<b>پهلوان</b><small>أعلى مجموع أهداف</small><span>${who(a.pahlawan)} (${a.points[a.pahlawan[0]]})</span></div></div>${action}</section>`;
};
const standings = (D) => `<table class="standings"><thead><tr><th>اللاعب</th><th>Payag</th><th>أهداف</th><th class="x">لعب</th><th class="x">ف</th><th class="x">ت</th><th class="x">خ</th></tr></thead>
  <tbody>${League.table(D).rows.map((r, i) => `<tr class="${i < 2 ? 'q' : ''}"><td class="s${SYMBOLS[r.id]}"><div>${nm(D, r.id)}</div></td><td class="payag">${r.payag}</td><td class="pts">${r.points}</td><td class="x">${r.played}</td><td class="x">${r.win}</td><td class="x">${r.draw}</td><td class="x">${r.loss}</td></tr>`).join('')}</tbody></table>
  <ul class="fixtures">${[...D.matches.map((m, i) => ({ ...m, n: i + 1 })), ...D.playoffs.map((m) => ({ ...m, n: 'فاصلة' })), ...(D.final ? [{ ...D.final, n: 'النهائي' }] : [])].map((m) => `<li class="${m.score ? 'done' : ''}"><i>${m.n}</i><span>${esc(D.players[m.p[0]].name)}</span><b dir="rtl">${m.score ? `${m.score[0]} : ${m.score[1]}` : '-'}</b><span>${esc(D.players[m.p[1]].name)}</span></li>`).join('')}</ul>`;
const versus = (D, p) => `<div class="vs"><span class="s${SYMBOLS[p[0]]}">${nm(D, p[0])}</span><i>ضد</i><span class="s${SYMBOLS[p[1]]}">${nm(D, p[1])}</span></div>`;

function leagueScreen() {
  session?.destroy(); session = null;
  L = store.league.load();
  if (!L) return openSetup('league');
  const n = League.next(L), done = n.type === 'done';
  const bots = !done && n.p.every((id) => L.players[id].bot);
  const resume = store.game.load()?.kind === 'league';
  show('league', head('دوري البطولة') + `<div class="page wide">
  ${done ? champHtml(L, '<button class="btn main big" data-a="new-league">دوري جديد</button>')
    : `<section class="nextm"><small>${leagueLabel(L, n)}</small>${versus(L, n.p)}
      <div class="row">${resume ? '<button class="btn main" data-a="continue">متابعة المباراة</button>' : `<button class="btn main" data-a="play-league">${bots ? 'شاهد المباراة' : 'العب المباراة'}</button>${bots ? '<button class="btn" data-a="sim-league">نتيجة فورية</button>' : ''}`}</div></section>`}
  ${standings(L)}
  ${done ? '' : '<button class="btn quiet" data-a="end-league">إنهاء الدوري وحذفه</button>'}</div>`);
}
// شاشة الدوري أونلاين بين المباريات، وبعد النهائي.
function onlineLeague(m) {
  const D = m.league, n = League.next(D), done = n.type === 'done';
  const pairs = League.wave(D).map((m) => m.p);
  show('oleague', head('دوري البطولة', 'leave') + `<div class="page wide">
  ${done ? champHtml(D, '<div id="rematch"></div>') : `<section class="nextm"><small>${pairs.length > 1 ? 'المباراتان التاليتان' : leagueLabel(D, n)}</small>${pairs.map((p) => versus(D, p)).join('')}<p id="wave"></p></section>`}
  ${standings(D)}</div>`);
  if (done) drawRematch();
  else every(() => { const e = document.getElementById('wave'); if (e) e.textContent = `تبدأ بعد ${Math.ceil(remote.waveIn() / 1000)}`; });
}
// حفظ الدوري، وعند اكتماله تُضاف نتائج صاحب الجهاز وحده مرة واحدة.
function settleLeague() {
  if (!L.saved && League.next(L).type === 'done') {
    L = { ...L, saved: true };
    if (L.me !== null) {
      const a = League.awards(L);
      store.bump({ payag: League.table(L).rows.find((r) => r.id === L.me).payag, namdar: a.namdar.includes(L.me) ? 1 : 0, pahlawan: a.pahlawan.includes(L.me) ? 1 : 0 });
    }
  }
  store.league.save(L);
}
function leagueMatch() {
  const n = League.next(L);
  const seats = n.p.map((id) => ({ ...L.players[id], sym: SYMBOLS[id] }));
  return { n, cfg: LEAGUE_MODES[n.type], seats, me: L.me !== null && n.p.includes(L.me) ? n.p.indexOf(L.me) : null, title: leagueLabel(L, n) };
}

// ---------- الأونلاين ----------
function connect() {
  if (net && !net.done) return;
  status = 'connecting';
  // رسائل اتصال أُغلق للتو لا تخص الاتصال الجديد.
  let mine = null;
  mine = new Net(store.profile().name || 'لاعب', (m) => { if (mine && mine === net) onNet(m); });
  net = mine;
  remote = new Remote(net);
}
function leaveOnline() {
  net?.send({ t: 'leave' }); queued = null;
  if (me) remote.msg = null; // يبقى متصلاً لتصله دعوات أصدقائه
  else { setTimeout((n) => n?.close(), 150, net); net = null; remote = null; status = 'idle'; }
  clearLink(); }

function onlineScreen() {
  if (!onlineOk) return show('online', head('اللعب أونلاين') + '<div class="page"><div class="empty"><h2>هذه نسخة تجريبية بلا خادم</h2><p>اللعب أونلاين يعمل في موقع اللعبة بعد نشره. اللعب على الجهاز ودوري البطولة متاحان هنا بالكامل.</p><button class="btn main" data-a="local">العب على هذا الجهاز</button></div></div>');
  if (pendingCode) { // وصل من رابط دعوة ولم يكتب اسمه بعد
    return show('invited', head('دعوة للعب') + `<div class="page"><form class="joinbox" data-f="join" novalidate><h2>دُعيت إلى الغرفة <span dir="ltr">${pendingCode}</span></h2><label class="field">اسمك<input id="oname" maxlength="14" value="${esc(store.profile().name)}" placeholder="اكتب اسمك" autocomplete="nickname"></label><input id="code" type="hidden" value="${pendingCode}"><button class="btn main">ادخل الغرفة</button></form><button class="btn quiet" data-a="no-invite">ليس الآن</button></div>`);
  }
  const p = store.profile(), typed = document.getElementById('code')?.value, scan = !!navigator.mediaDevices?.getUserMedia;
  show('online', head('اللعب أونلاين') + `<div class="page">
  <label class="field">اسمك<input id="oname" maxlength="14" value="${esc(p.name)}" placeholder="اكتب اسمك" autocomplete="nickname"></label>
  <button class="btn main big" data-a="create">أنشئ غرفة لأصدقائك</button>
  <p class="hint">تختار الوضع واللوحة وشكل القطع داخل الغرفة.</p>
  <form class="joinbox" data-f="join" novalidate><label class="field" for="code">انضم برمز الغرفة</label><div class="row"><input id="code" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="00000" dir="ltr" autocomplete="off" value="${typed ?? ''}"><button class="btn">انضم</button>${scan ? `<button type="button" class="ib" data-a="scan" aria-label="امسح رمز QR">${icon('scan')}</button>` : ''}</div></form>
  <section class="pub"><div class="row"><h2>غرف عامة</h2><button class="chip" data-a="quick-menu">خصم عشوائي</button></div><div id="rooms"></div></section>
  ${account.enabled() ? `<section class="ranked"><div><h2>التصنيف العالمي</h2><p>واحد ضد واحد، 3 جولات. الفوز 4 Payag والتعادل 1.</p></div><button class="btn" data-a="ranked">ابحث عن خصم</button></section>` : ''}</div>`);
  drawRooms();
  const poll = () => { if (!document.hidden && (!net || net.ready)) { connect(); net.send({ t: 'rooms' }); } };
  connect(); if (net.ready) poll(); else net.send({ t: 'rooms' });
  countdown = setInterval(poll, 5000);
}
let rooms = null;
function drawRooms() {
  const box = document.getElementById('rooms');
  if (!box) return;
  box.innerHTML = rooms === null ? '<p class="hint">جارٍ التحميل...</p>' : !rooms.length ? '<p class="hint">لا غرف عامة الآن. أنشئ غرفة واجعلها عامة ليراها الجميع.</p>'
    : `<ul class="flist">${rooms.map((r) => `<li><span>${esc(r.host)}<small>${modeName(r.mode)}</small></span><small>${r.taken} من ${r.seats}</small><button class="chip on" data-a="join-room" data-v="${esc(r.code)}">انضم</button></li>`).join('')}</ul>`;
}
function queueScreen() {
  queued ??= Date.now();
  show('queue', head('مباراة تصنيف', 'unranked') + `<div class="page"><div class="empty"><div class="win-art">${glyph('X')}${glyph('O')}</div><h2>نبحث عن خصم بمستواك</h2><p id="qtime"></p><p class="hint">المغادرة أثناء المباراة، أو فوات 3 أدوار متتالية، تُحسب خسارة.</p><button class="btn" data-a="unranked">إلغاء البحث</button></div></div>`);
  every(() => { const e = document.getElementById('qtime'); if (e) e.textContent = `${Math.floor((Date.now() - queued) / 1000)} ثانية`; });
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
  me = m.me;
  const todo = awaiting; awaiting = [];
  if (me) todo.forEach((x) => net?.send(x));
  else if (screen === 'queue') { queued = null; onlineScreen(); loginDialog(); }
  if (me) { store.saveProfile({ name: me.name }); if (net) net.name = me.name; }
  else if (m.expired || m.deleted) { account.signOut(true); friends = null; if (m.deleted) toast('حُذف حسابك'); }
  if (screen === 'home') home();
  if (screen === 'ranks') ranks();
  if (screen === 'friends') { if (me) drawFriends(); else home(); }
  if (first && first.wins + first.draws + first.losses === 0 && freshLogin) { freshLogin = false; toast(`أهلاً ${me.name}، معرّفك ${me.tag}`); }
  const box = document.getElementById('payag');
  if (box) box.textContent = payagLine();
}
const payagLine = () => (me ? `رصيدك ${me.payag} Payag، ترتيبك ${me.rank}` : '');
let freshLogin = false;

function saveOnlineName() {
  const v = document.getElementById('oname').value.trim();
  if (!v) { toast('اكتب اسمك أولاً'); document.getElementById('oname').focus(); return false; }
  store.saveProfile({ name: v });
  return true;
}
const createRoom = (mode) => go({ t: 'create', mode, theme: store.prefs().theme });
const clearLink = () => history.replaceState(null, '', location.pathname);
function go(msg) {
  connect();
  net.name = store.profile().name;
  net.send({ t: 'name', name: net.name });
  net.send(msg);
  toast('جارٍ الاتصال...');
}

function onNet(m) {
  if (m.t === 'me') return onMe(m);
  if (m.t === 'rooms') { rooms = m.list; return drawRooms(); }
  if (m.t === 'top') { top = m.list; if (screen === 'ranks') ranks(); return; }
  if (m.t === 'friends') { friends = m.list; if (screen === 'friends') drawFriends(); return; }
  if (m.t === 'invited') return toast(`أُرسلت الدعوة إلى ${m.name}`);
  if (m.t === 'invite') {
    if (dlg.open || remote?.msg?.phase === 'play') return toast(`${m.from} يدعوك إلى الغرفة ${m.code}`);
    sfx('chat');
    return dialog(`<h2>${esc(m.from)} يدعوك للعب</h2><p>غرفة رقم ${esc(m.code)}.${session ? ' تبقى مباراتك الحالية محفوظة.' : ''}</p><div class="row"><button class="btn main" data-a="join-invite" data-v="${esc(m.code)}">انضم</button><button class="btn" data-a="close">لاحقاً</button></div>`);
  }
  if (m.t === 'queue') { if (!m.waiting) queued = null; return; }
  if (m.t === 'status') {
    if (m.state === 'ready') { if (screen === 'queue') withAccount({ t: 'ranked' }, true); if (account.signedIn()) authenticate(); return; }
    status = m.state;
    document.body.classList.toggle('offline', status === 'lost' && !!remote?.msg);
    if (status === 'lost' && m.tries === 2 && !remote?.msg && (net.queue.length || queued)) toast('تعذر الاتصال، أعيد المحاولة. قد يحتاج الخادم دقيقة ليستيقظ');
    if (status === 'online') toastEl.hidden = true;
    if (status === 'online' && remote.msg) { // إن لم تعد الغرفة موجودة بعد إعادة الاتصال
      const old = remote.msg; remote.checked = false;
      setTimeout(() => { if (remote && !remote.checked && remote.msg === old) { remote.msg = null; toast('انتهت الغرفة'); onlineScreen(); } }, 1500);
    }
    if (status === 'replaced') { net = null; remote = null; toast('فُتحت اللعبة في نافذة أخرى'); home(); }
    return;
  }
  if (m.t === 'error' && ['noroom', 'full'].includes(m.code) && !remote?.msg) { pendingCode = null; clearLink(); if (screen === 'invited') onlineScreen(); }
  if (m.t === 'signup') return onSignup(m.code);
  if (m.t === 'error' && signing) { signing = null; loginBusy(false); }
  if (m.t === 'error') return toast({ noroom: 'لا توجد غرفة بهذا الرمز', full: 'الغرفة ممتلئة', busy: 'الخادم مزدحم، حاول لاحقاً', taken: 'اختاره لاعب آخر', empty: 'أكمل المقاعد بأصدقاء أو روبوتات أولاً', crowded: 'عدد اللاعبين أكبر من هذا الوضع', slow: 'محاولات كثيرة، انتظر دقيقة', login: 'سجّل الدخول أولاً', nodb: 'الحسابات غير مفعّلة على هذا الخادم', notag: 'لا يوجد لاعب بهذا المعرّف', dbfail: 'تعذر الوصول إلى الحسابات، حاول بعد قليل', notsaved: 'لم تُحفظ نتيجة التصنيف بسبب عطل في الخادم' }[m.code] ?? 'حدث خطأ');
  if (m.t === 'left') { if (remote) remote.msg = null; clearLink(); if (m.kicked) toast('أخرجك المضيف من الغرفة'); if (['lobby', 'game', 'result', 'oleague'].includes(screen) && !session) onlineScreen(); return; }
  if (m.t === 'chat') { if (!muted.has(m.from) && remote?.msg) { bubble(m); sfx('chat'); } return; }
  if (m.t === 'room') onRoom(m);
}

function onRoom(m) {
  if (session) return; // يلعب محلياً الآن
  const prev = remote.msg;
  remote.set(m); remote.checked = true;
  pendingCode = null; queued = null;
  if (!prev) toastEl.hidden = true;
  if (!m.ranked && location.search !== '?room=' + m.code) history.replaceState(null, '', location.pathname + '?room=' + m.code);
  if (m.phase === 'lobby') return lobby();
  const you = m.you >= 0 ? m.you : null;
  if (m.league && !m.match) { // بين مباريات الدوري أو بعد نهايته
    if (m.phase === 'over' && screen === 'oleague' && prev?.phase === 'over') return drawRematch();
    if (screen !== 'oleague') m.phase === 'over' ? sfx('win') : null;
    onlineLeague(m);
    return awayBar(m);
  }
  if (m.phase === 'over' && screen === 'result') return m.ranked ? undefined : drawRematch();
  if (!view || prev?.mid !== m.mid || view.you !== you) {
    show('game', '');
    view = new GameView(app, { session: remote, title: [m.stage === 'final' ? 'النهائي العظيم' : m.stage === 'playoff' ? 'مباراة فاصلة' : m.ranked ? 'مباراة تصنيف' : '', you === null ? 'مشاهدة' : ''].filter(Boolean).join('، ') || (m.public ? '' : `غرفة ${m.code}`), you });
  } else view.update(prev.seq !== m.seq ? m.event : null);
  awayBar(m);
  if (m.phase === 'over' && !resultTimer) {
    if (you !== null && store.prefs().lastMid !== m.mid) {
      const r = outcome(m.match, m.forfeit);
      store.savePrefs({ lastMid: m.mid });
      store.bump({ matches: 1, wins: !r.draw && r.winners.includes(you) ? 1 : 0 });
    }
    resultTimer = setTimeout(() => { sfx('win'); resultScreen(remote.msg.match, remote.msg.seats, { online: true, ranked: m.ranked, forfeit: m.forfeit }); if (!m.ranked) drawRematch(); }, m.event?.fives ? 2600 : 1100);
  }
}
// في التصنيف يفوز الباقي إذا انسحب خصمه، مهما كانت النقاط.
const outcome = (st, forfeit) => {
  const r = results(st);
  return forfeit === null || forfeit === undefined ? r : { ...r, draw: false, winners: [1 - forfeit] };
};
function awayBar(m) {
  document.querySelector('.away')?.remove();
  if (m.you < 0 || m.phase !== 'play' || !m.seats[m.you].away) return;
  app.insertAdjacentHTML('beforeend', '<div class="away"><span>روبوت يلعب مكانك</span><button class="btn main small" data-a="back-in">عدت للعب</button></div>');
}
function drawRematch() {
  const box = document.getElementById('rematch'), m = remote.msg;
  if (!box) return;
  const mine = m.seats[m.you], waiting = m.waiting.map(esc);
  box.innerHTML = `${mine && !mine.vote ? '<button class="btn main big" data-a="rematch">إعادة المباراة <span></span></button>' : ''}<p class="hint">${waiting.length ? 'بانتظار موافقة: ' + waiting.join('، ') : ''} <span></span></p>`;
  every(() => box.querySelectorAll('span').forEach((s) => (s.textContent = `(${Math.ceil(remote.rematchIn() / 1000)})`)));
}

function lobby() {
  const m = remote.msg, host = m.you >= 0 && m.host === m.you, teams = !!MODES[m.mode]?.teams, mine = m.seats[m.you], ems = m.seats.map((s) => s.em);
  show('lobby', head(m.public ? 'خصم عشوائي' : isLeague(m.mode) ? 'غرفة الدوري' : 'غرفة اللعب', 'leave') + `<div class="page">
  ${m.public ? '<p class="hint" id="auto">نبحث عن لاعبين. تبدأ المباراة تلقائياً عند اكتمال العدد.</p>'
    : `<section class="code"><div class="qr" role="img" aria-label="رمز QR للانضمام">${qr(invite())}</div><div><small>رمز الغرفة</small><b dir="ltr">${m.code}</b><small>امسحه بالكاميرا أو أرسل الرابط</small></div>
      <div class="sh"><button class="btn main" data-a="share">${icon('share')} أرسل الدعوة</button><a class="btn" href="https://wa.me/?text=${encodeURIComponent(`${inviteText()}\n${invite()}`)}" target="_blank" rel="noopener">${icon('whatsapp')} واتساب</a><button class="btn" data-a="copy" aria-label="انسخ الرابط">${icon('copy')}</button></div>
      ${me ? '<button class="btn sh" data-a="invite-list">ادعُ صديقاً متصلاً</button>' : ''}</section>`}
  <h2>اللاعبون</h2>
  <div class="seats">${m.seats.map((s, i) => `<div class="seat s${SYMBOLS[i]}${s.id || s.bot ? '' : ' free'}">${host && s.bot && m.theme !== 'classic' ? `<button class="pick" data-a="bot-em" data-v="${i}" aria-label="غيّر رمز ${esc(s.name)}">${piece(s.em, SYMBOLS[i])}</button>` : piece(s.em, SYMBOLS[i])}
    <span class="sname">${s.id || s.bot ? esc(s.name) : 'مقعد فارغ'}<small>${[teams ? `فريق ${'AB'[teamOf(i)]}` : '', i === m.you ? 'أنت' : '', i === m.host ? 'المضيف' : '', s.id && !s.on ? 'انقطع' : '', s.bot ? LEVELS[s.bot] : ''].filter(Boolean).join('، ')}</small></span>
    ${!s.id && !s.bot && i !== m.you ? `<button class="chip" data-a="sit" data-v="${i}">اجلس هنا</button>` : ''}
    ${host && !m.public && !s.id ? `<select id="r${i}" data-c="rbot" data-v="${i}" aria-label="روبوت في المقعد ${i + 1}">${['بلا روبوت', ...LEVELS.slice(1).map((l) => 'روبوت ' + l)].map((t, k) => `<option value="${k}"${s.bot === k ? ' selected' : ''}>${t}</option>`).join('')}</select>` : ''}
    ${host && s.id && i !== m.you ? `<button class="chip" data-a="kick" data-v="${i}">إخراج</button>` : ''}
    ${i === m.you && m.theme !== 'classic' ? strip(m.theme, mine.em, ems, 'r-em') : ''}</div>`).join('')}</div>
  ${m.watching ? `<p class="hint">يشاهد الآن: ${m.watching}</p>` : ''}
  ${host && !m.public ? `<button class="btn main big" data-a="start-room">${isLeague(m.mode) ? 'ابدأ الدوري' : 'ابدأ المباراة'}</button>
    <h2>الوضع</h2>${modePicker(m.mode, 'rmode', 'also')}
    <h2>شكل القطع</h2>${themePicker(m.theme, 'r-theme')}
    <h2>من يرى الغرفة؟</h2>${seg('من يرى الغرفة', [['open', '', 'أصدقائي بالرمز', !m.open], ['open', '1', 'عامة للجميع', m.open]])}`
    : `<p class="hint">${modeName(m.mode)}. ${modeInfo(m.mode)}${m.public ? '' : ' المضيف يبدأ المباراة.'}</p>`}</div>`);
  if (m.startIn !== null) every(() => { const e = document.getElementById('auto'); if (e) e.textContent = `اكتمل اللاعبون، نبدأ بعد ${Math.ceil(remote.startIn() / 1000)}`; });
}
const inviteText = () => `${isLeague(remote.msg.mode) ? 'انضم إلى دوري X·O·Y·Z معي!' : 'العب معي X·O·Y·Z!'} رمز الغرفة ${remote.msg.code}`;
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
  catch { return toast('لم يُسمح باستخدام الكاميرا. اكتب الرمز بدلاً من ذلك'); }
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  dialog('<h2>وجّه الكاميرا إلى رمز QR</h2><video class="cam" playsinline muted autoplay></video><button class="btn" data-a="close">إلغاء</button>');
  const video = dlg.querySelector('video'), cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true });
  video.srcObject = stream;
  let read;
  try { read = (await import('./vendor/jsqr.js')).default; } catch { stop(); closeDialog(); return toast('تعذر تشغيل القارئ. اكتب الرمز بدلاً من ذلك'); }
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
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('نُسخ الرابط'); }
  catch { dialog(`<h2>انسخ الرابط</h2><input id="link" dir="ltr" readonly value="${esc(text)}"><div class="row"><button class="btn" data-a="close">إغلاق</button></div>`); document.getElementById('link').select(); }
}
function bubble(m) {
  const at = (m.seat >= 0 && document.querySelector(`.card[data-seat="${m.seat}"]`)) || null;
  const b = document.createElement('div');
  b.className = 'bubble'; b.textContent = (at ? '' : m.name + ': ') + QUICK[m.k];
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
    dialog(`<h2>دوري البطولة</h2><p>كل لاعب يواجه كل لاعب مرتين، ثم نهائي بين الأول والثاني.</p>
      <h3>أونلاين برابط ترسله لأصدقائك</h3>${n ? '' : '<label class="field">اسمك<input id="oname" maxlength="14" placeholder="اكتب اسمك" autocomplete="nickname"></label>'}
      <div class="row"><button class="btn main" data-a="league-room" data-v="league3">3 لاعبين</button><button class="btn main" data-a="league-room" data-v="league">4 لاعبين</button></div>
      <h3>على هذا الجهاز، بلا إنترنت</h3><button class="btn" data-a="league-local">${saved ? 'متابعة الدوري المحفوظ' : 'دوري جديد'}</button><button class="btn quiet" data-a="close">إلغاء</button>`);
  },
  'league-room': (v) => { if (document.getElementById('oname') && !saveOnlineName()) return; closeDialog(); createRoom(v); },
  online: onlineScreen,
  rules: () => dialog(RULES), profile: profileDialog,
  'save-profile': () => {
    const name = document.getElementById('pname').value.trim().slice(0, 14);
    store.saveProfile({ name });
    if (me && name) { me.name = name; net?.send({ t: 'name', name }); }
    closeDialog(); home();
  },
  tab: (v) => { rankTab = v; openRanks(); },
  login: () => loginDialog(), 'login-tab': (v) => { const then = afterLogin; loginDialog(loginWhy, v === 'new', document.getElementById('lname').value.trim()); afterLogin = then; },
  peek: () => { const i = document.getElementById('lpass'), hide = i.type === 'text'; i.type = hide ? 'password' : 'text'; dlg.querySelector('[data-a=peek]').textContent = hide ? 'إظهار' : 'إخفاء'; },
  google: () => account.withGoogle().catch(() => toast('تعذر فتح صفحة الدخول')),
  signout: () => { account.signOut(); net?.send({ t: 'signout' }); me = friends = null; closeDialog(); home(); toast('سجّلت الخروج'); },
  'delete-account': async () => { if (await ask('حذف الحساب نهائياً؟', 'يُحذف رصيد Payag وترتيبك وأصدقاؤك من الخادم، ولا يمكن استرجاعها.', 'احذف حسابي')) net.send({ t: 'delete-account', tag: me.tag }); },
  friends: friendsScreen, befriend: (v) => net.send({ t: 'befriend', tag: v }), unfriend: (v) => net.send({ t: 'unfriend', tag: v }),
  invite: (v) => {
    if (!remote.msg) { net.send({ t: 'create', mode: '2' }); }
    net.send({ t: 'invite', tag: v });
  },
  'join-invite': (v) => { closeDialog(); if (session) home(); go({ t: 'join', code: v }); },
  ranked: () => { if (!needAccount('مباريات التصنيف تحتاج حساباً لحفظ رصيد Payag.', A.ranked)) return; withAccount({ t: 'ranked' }); remote.msg = null; queueScreen(); },
  unranked: () => { net?.send({ t: 'unranked' }); queued = null; onlineScreen(); },
  mode: (v) => { readSetup(); setup.mode = v; if (setup.me >= seatCount(v)) setup.me = null; drawSetup(); },
  theme: (v) => { readSetup(); setup.theme = v; dressSetup(); drawSetup(); },
  'em-all': (v) => { // كل الرموز في نافذة واحدة بدل التمرير
    const [act, key] = v.split('|');
    let theme, mine, all, title = 'اختر رمزك';
    if (act === 'em') { readSetup(); const i = +key.slice(0, -1); theme = setup.theme; all = setup.seats.slice(0, seatCount(setup.mode)).map((s) => s.em); mine = all[i]; title = `رمز ${esc(setup.seats[i].name)}`; }
    else { const m = remote.msg; theme = m.theme; all = m.seats.map((s) => s.em); mine = m.seats[m.you].em; }
    dialog(`<h2>${title}</h2><div class="grid">${strip(theme, mine, all, 'all-' + act, key)}</div><button class="btn" data-a="close">إلغاء</button>`, true);
  },
  'all-em': (v) => { closeDialog(); A.em(v); }, 'all-r-em': (v) => { closeDialog(); A['r-em'](v); },
  em: (v) => { readSetup(); const [i, id] = v.split(':'); swapEm(+i, id); drawSetup(); },
  me: (v) => { readSetup(); setup.me = setup.me === +v ? null : +v; const n = store.profile().name; if (setup.me !== null && n && AUTO.test(setup.seats[setup.me].name)) setup.seats[setup.me].name = n; drawSetup(); },
  'start-local': () => { readSetup(); store.game.clear(); play({ cfg: MODES[setup.mode], seats: setup.seats.slice(0, MODES[setup.mode].players).map((s) => ({ ...s })), kind: 'local', me: setup.me }); },
  continue: () => { const g = store.game.load(); if (!g) return home(); if (g.kind === 'league') L = store.league.load(); play({ ...g, saved: g }); },
  again: () => { const { cfg, seats } = session; play({ cfg, seats, ...ctx }); },
  cell: (v) => (session ?? remote)?.place(+v),
  undo: () => session.undo(), pause: () => session.pause(), resume: () => session.resume(), 'next-round': () => session.nextRound(),
  menu: () => dialog(`<h2>القائمة</h2><div class="row col">${session
    ? '<button class="btn" data-a="m-round">إعادة الجولة</button><button class="btn" data-a="m-match">إعادة اللعبة</button>'
    : '<button class="btn" data-a="m-mute">كتم لاعب</button>'}<button class="btn" data-a="rules">القواعد</button><button class="btn" data-a="settings">الصوت والمظهر</button><button class="btn" data-a="${session ? 'm-home' : 'leave'}">${session ? 'خروج إلى الرئيسية' : 'مغادرة المباراة'}</button><button class="btn main" data-a="close">متابعة اللعب</button></div>`),
  settings: () => {
    const { sound, look } = store.prefs();
    dialog(`<h2>الإعدادات</h2><h3>الصوت</h3>${seg('الصوت', [['sound', '1', 'يعمل', sound], ['sound', '', 'صامت', !sound]])}<h3>المظهر</h3>${seg('المظهر', [['look', 'auto', 'حسب الجهاز', look === 'auto'], ['look', 'light', 'فاتح', look === 'light'], ['look', 'dark', 'داكن', look === 'dark']])}<button class="btn main" data-a="close">تم</button>`);
  },
  sound: (v) => { setSoundPref(!!v); A.settings(); },
  look: (v) => { store.savePrefs({ look: v }); applyLook(); A.settings(); },
  'm-round': async () => { if (await ask('إعادة الجولة؟', 'تُحذف أهداف هذه الجولة وتبدأ من جديد.', 'أعد الجولة')) session?.restartRound(); },
  'm-match': async () => { if (await ask('إعادة اللعبة؟', 'تعود كل الأهداف إلى الصفر.', 'أعد اللعبة')) session?.restartMatch(); },
  'm-home': async () => { if (await ask('الخروج إلى القائمة؟', 'تبقى المباراة محفوظة، ويمكنك متابعتها لاحقاً.', 'اخرج')) home(); },
  'm-mute': () => { const m = remote.msg; dialog(`<h2>كتم رسائل لاعب</h2><div class="row col">${m.seats.filter((s, i) => s.id && i !== m.you).map((s) => `<button class="btn" data-a="mute" data-v="${esc(s.id)}">${icon(muted.has(s.id) ? 'mute' : 'sound')} ${esc(s.name)}${muted.has(s.id) ? ' (مكتوم)' : ''}</button>`).join('') || '<p>لا لاعبين آخرين.</p>'}<button class="btn main" data-a="close">تم</button></div>`); },
  mute: (v) => { muted.has(v) ? muted.delete(v) : muted.add(v); A['m-mute'](); },
  chat: () => dialog(`<div class="quick">${QUICK.map((q, k) => `<button class="btn${k < 8 ? ' emo' : ''}" data-a="say" data-v="${k}">${q}</button>`).join('')}</div>`),
  say: (v) => { net.send({ t: 'chat', k: +v }); closeDialog(); },

  'start-league': () => { readSetup(); L = League.createLeague(setup.seats.slice(0, seatCount(setup.mode)).map((s) => ({ ...s })), setup.me); store.league.save(L); if (store.game.load()?.kind === 'league') store.game.clear(); leagueScreen(); },
  'play-league': () => { const m = leagueMatch(); play({ ...m, kind: 'league' }); },
  'sim-league': () => { const m = leagueMatch(); L = League.record(L, simulate(m.cfg, m.seats.map((s) => s.bot))); settleLeague(); leagueScreen(); },
  'new-league': () => { store.league.clear(); openSetup('league'); },
  'end-league': async () => { if (await ask('حذف الدوري؟', 'تُحذف كل نتائجه ولا يُضاف شيء إلى ملفك.', 'احذف')) { store.league.clear(); if (store.game.load()?.kind === 'league') store.game.clear(); home(); } },

  create: () => { const { roomMode } = store.prefs(); if (saveOnlineName()) createRoom(KINDS.some((k) => k.opts.includes(roomMode)) ? roomMode : '2'); },
  'no-invite': () => { pendingCode = null; clearLink(); onlineScreen(); },
  'quick-menu': () => saveOnlineName() && dialog(`<h2>خصم عشوائي</h2><p>تبدأ المباراة حين يكتمل العدد.</p><div class="row col">${['2', '3', '4', '4t'].map((m) => `<button class="btn" data-a="quick" data-v="${m}">${KINDS.find((k) => k.opts.includes(m)).name}</button>`).join('')}<button class="btn quiet" data-a="close">إلغاء</button></div>`),
  quick: (v) => { closeDialog(); go({ t: 'quick', mode: v }); },
  'join-room': (v) => saveOnlineName() && go({ t: 'join', code: v }),
  scan: scanCode,
  'r-theme': (v) => { store.savePrefs({ theme: v }); net.send({ t: 'theme', theme: v }); },
  'r-em': (v) => net.send({ t: 'emblem', em: v }),
  'bot-em': (v) => { const m = remote.msg; dialog(`<h2>رمز ${esc(m.seats[v].name)}</h2><div class="grid">${strip(m.theme, m.seats[v].em, m.seats.map((s) => s.em), 'bot-set', v + ':')}</div><button class="btn" data-a="close">إلغاء</button>`, true); },
  'bot-set': (v) => { const [seat, em] = v.split(':'); closeDialog(); net.send({ t: 'emblem', seat: +seat, em }); },
  open: (v) => net.send({ t: 'open', open: !!v }),
  'invite-list': () => { net.send({ t: 'friends' }); const on = (friends ?? []).filter((f) => f.on); dialog(`<h2>ادعُ صديقاً</h2><div class="row col">${on.map((f) => `<button class="btn" data-a="invite" data-v="${esc(f.tag)}">${esc(f.name)}</button>`).join('') || '<p>لا أصدقاء متصلون الآن.</p>'}<button class="btn main" data-a="close">إغلاق</button></div>`); },
  sit: (v) => net.send({ t: 'sit', seat: +v }), kick: (v) => net.send({ t: 'kick', seat: +v }),
  rmode: (v) => { store.savePrefs({ roomMode: v }); net.send({ t: 'mode', mode: v }); }, 'start-room': () => net.send({ t: 'start' }),
  rematch: () => net.send({ t: 'rematch', yes: true }), 'back-in': () => net.send({ t: 'back' }),
  copy: () => copy(invite()),
  share: async () => { if (!navigator.share) return copy(invite()); try { await navigator.share({ title: 'X·O·Y·Z', text: inviteText(), url: invite() }); } catch (e) { if (e.name !== 'AbortError') copy(invite()); } },
  'share-game': async () => {
    const url = base() + location.pathname;
    if (!navigator.share) return copy(url);
    try { await navigator.share({ title: 'X·O·Y·Z', text: 'جرّب لعبة X·O·Y·Z والعب معي', url }); } catch (e) { if (e.name !== 'AbortError') copy(url); }
  },
  leave: async () => {
    const playing = remote?.msg?.phase === 'play' && remote.msg.you >= 0;
    if (playing && !(await ask('مغادرة المباراة؟', remote.msg.ranked ? 'تُحسب عليك خسارة.' : 'يكمل روبوت مكانك ولا يمكنك استعادة مقعدك.', 'غادر'))) return;
    closeDialog(); leaveOnline(); home();
  },
  install: async () => {
    if (installEvt) { installEvt.prompt(); installEvt = null; return; }
    dialog(`<h2>أضف اللعبة إلى شاشتك</h2><h3>iPhone</h3><p>افتح الموقع في Safari، اضغط زر المشاركة، ثم «إضافة إلى الشاشة الرئيسية».</p><h3>Android</h3><p>افتح الموقع في Chrome، افتح قائمة النقاط الثلاث، ثم «تثبيت التطبيق».</p><div class="row"><button class="btn main" data-a="close">تم</button></div>`);
  },
  reload: () => { navigator.serviceWorker?.getRegistration().then((r) => r?.waiting ? r.waiting.postMessage('skip') : location.reload()); },
};

document.addEventListener('pointerdown', unlock);
document.addEventListener('visibilitychange', () => { if (!document.hidden) unlock(); });
document.addEventListener('keydown', unlock);
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-a]');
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
  if (f === 'friend') { const v = document.getElementById('ftag').value.trim(); if (!/^#?[a-z0-9]{5}$/i.test(v)) return toast('المعرّف 5 خانات، مثل #XZ892'); document.getElementById('ftag').value = ''; return net.send({ t: 'befriend', tag: v }); }
  if (f === 'login') {
    const name = document.getElementById('lname').value.trim(), pass = document.getElementById('lpass').value;
    if (!goodName(name)) return toast('اكتب اسم دخول من حرفين إلى 14، بلا رموز');
    if (pass.length < MIN_PASS) return toast(`كلمة السر ${MIN_PASS} خانات على الأقل`);
    loginBusy(true);
    if (!e.target.dataset.new) return logIn(name, pass);
    signing = { name, pass };
    connect();
    const mine = signing;
    setTimeout(() => { if (signing === mine) { signing = null; loginBusy(false); toast('تعذر الاتصال، حاول مرة أخرى'); } }, 15000);
    return net.send({ t: 'signup', name, pass });
  }
  if (f !== 'join' || !saveOnlineName()) return;
  const code = document.getElementById('code').value.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).trim();
  if (!/^\d{5}$/.test(code)) return toast('الرمز 5 أرقام');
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
applyLook();
const code = codeIn(location.search + location.hash);
home();
if (onlineOk && code) {
  pendingCode = code;
  if (store.profile().name) go({ t: 'join', code }); else onlineScreen();
}
account.init().then((r) => {
  if (r.failed) toast('لم يكتمل الدخول، حاول مرة أخرى');
  freshLogin = !!r.fresh;
  if (r.ok && account.signedIn()) { if (net?.ready) authenticate(); else connect(); }
  if (r.ok && screen === 'home') home();
  if (r.ok && screen === 'online' && !document.activeElement?.matches('input')) onlineScreen();
});

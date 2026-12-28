import { MODES, LEAGUE_MODES, SYMBOLS, results, teamOf } from './shared/engine.js';
import { Session, simulate } from './shared/session.js';
import { LEVELS } from './shared/ai.js';
import * as League from './shared/league.js';
import { QUICK } from './shared/chat.js';
import { glyph, icon, heroArt } from './glyphs.js';
import { GameView, Remote, esc } from './game.js';
import { Net, available as onlineOk } from './net.js';
import { sfx, setSound, unlock } from './audio.js';
import * as store from './store.js';
import * as account from './account.js';

const app = document.getElementById('app');
const dlg = document.getElementById('dialog');
const toastEl = document.getElementById('toast');
const MODE_NAMES = { '2': 'لاعبان', '3': '3 لاعبين', '4': '4 لاعبين', '4t': 'فريقان', league: 'دوري البطولة' };
const MODE_INFO = { '2': '5×5، جولتان', '3': '5×5، 3 جولات', '4': '6×6، 4 جولات', '4t': 'X+Y ضد O+Z', league: '4 لاعبين، 12 مباراة ونهائي' };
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
function show(name, html) {
  stopView();
  screen = name;
  app.innerHTML = html;
  app.scrollTop = 0;
  document.body.dataset.screen = name;
}
const head = (title, back = 'home') => `<header class="top"><button class="ib" data-a="${back}" aria-label="رجوع">${icon('back')}</button><h1>${title}</h1></header>`;
const every = (fn) => { clearInterval(countdown); fn(); countdown = setInterval(fn, 250); };

// ---------- الرئيسية ----------
function home() {
  session?.destroy(); session = null;
  const p = me ? { ...me, id: me.tag, matches: me.wins + me.draws + me.losses } : store.profile(), g = store.game.load(), l = store.league.load();
  show('home', `
<section class="home">
  <div class="hero">${heroArt()}
    <div class="orbit">${SYMBOLS.map((s) => glyph(s)).join('')}</div>
    <h1 class="logo" dir="ltr" aria-label="X O Y Z">${SYMBOLS.map((s) => `<span class="t${s}">${s}</span>`).join('')}</h1>
  </div>
  <div class="menu">
    ${g?.kind === 'local' ? '<button class="btn main" data-a="continue">متابعة المباراة المحفوظة</button>' : ''}
    <button class="btn ${g?.kind === 'local' ? '' : 'main'}" data-a="online">العب مع أصدقائك أونلاين</button>
    <button class="btn" data-a="local">العب على هذا الجهاز</button>
    <button class="btn" data-a="league">${l ? 'متابعة دوري البطولة' : 'دوري البطولة'}</button>
    <div class="small-grid">
      <button class="btn small" data-a="ranks">الصدارة</button>
      <button class="btn small" data-a="rules">طريقة اللعب</button>
      ${account.enabled() ? '<button class="btn small" data-a="friends">الأصدقاء</button>' : ''}
      <button class="btn small" data-a="install">تثبيت</button>
    </div>
    <button class="me" data-a="profile"><span><b>${esc(p.name || 'أضف اسمك')}</b><small dir="ltr">${p.id}</small></span><span class="stats"><span><b>${p.payag}</b> Payag</span><span><b>${p.wins}</b> فوز</span><span><b>${p.matches}</b> مباراة</span></span></button>
  </div>
</section>`);
}

const RULES = `<h2>طريقة اللعب</h2>
<ol class="rules"><li>ضع رمزك في خانة فارغة حين يأتي دورك. لديك 40 ثانية.</li>
<li>اربط رموزك أفقياً أو عمودياً أو قطرياً لتجمع النقاط.</li>
<li>إطالة خطك تضيف الفرق فقط، وكل اتجاه يُحسب وحده.</li>
<li>الجولة تنتهي بامتلاء اللوحة، والفوز لأعلى مجموع في كل الجولات.</li></ol>
<div class="values">${[[3, 2], [4, 4], [5, 7]].map(([n, v]) => `<div><span>${glyph('XOY'[n - 3]).repeat(n)}</span><b>${v} نقاط</b></div>`).join('').replace('2 نقاط', 'نقطتان')}</div>
<div class="row"><button class="btn main" data-a="close">فهمت</button></div>`;

const localRanks = () => {
  const l = store.board();
  return l.length
    ? `<p class="hint">أعلى 20 نتيجة على هذا الجهاز.</p><ol class="ranks">${l.map((e, i) => `<li><i>${i + 1}</i><span>${esc(e.name)}</span><small>${e.date ? new Date(e.date).toLocaleDateString('ar-u-nu-latn', { day: 'numeric', month: 'short' }) : ''}</small><b>${e.score}</b></li>`).join('')}</ol>`
    : '<div class="empty"><h2>لا نتائج بعد</h2><p>أكمل مباراة على هذا الجهاز لتظهر نتيجتك هنا.</p><button class="btn main" data-a="local">ابدأ مباراة</button></div>';
};
const worldRanks = () => (top === null ? '<div class="empty"><p>جارٍ التحميل...</p></div>' : !top.length
  ? '<div class="empty"><h2>لا أحد في التصنيف بعد</h2><p>العب مباراة تصنيف لتكون الأول.</p><button class="btn main" data-a="ranked">ابحث عن خصم</button></div>'
  : `<p class="hint">الترتيب حسب Payag ثم مجموع النقاط.${me && me.wins + me.draws + me.losses ? ` ترتيبك ${me.rank}.` : ''}</p><ol class="ranks world">${top.map((e) => `<li class="${me?.tag === e.tag ? 'mine' : ''}"><i>${e.rank}</i><span>${esc(e.name)}<small dir="ltr">${esc(e.tag)}</small></span><small>${e.points} نقطة</small><b>${e.payag}</b></li>`).join('')}</ol>`);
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
function loginDialog(why = 'الحساب يحفظ نقاط Payag وترتيبك العالمي وأصدقاءك، ويعمل على كل أجهزتك.') {
  dialog(`<h2>تسجيل الدخول</h2><p>${why}</p><button class="btn main" data-a="google">المتابعة بحساب Google</button>
  <form data-f="email" novalidate><label class="field">أو برابط يصلك بالبريد<input id="mail" type="email" dir="ltr" autocomplete="email" placeholder="name@example.com"></label><button class="btn">أرسل رابط الدخول</button></form>
  <button class="btn quiet" data-a="close">ليس الآن</button>`);
}
const needAccount = (why) => {
  if (!account.enabled()) { toast('الحسابات غير متاحة الآن. تحقق من الاتصال'); return false; }
  if (!me && !account.signedIn()) { loginDialog(why); return false; }
  return true;
};

// ---------- الأصدقاء ----------
function friendsScreen() {
  if (!needAccount('سجّل الدخول لتضيف أصدقاءك بمعرّفهم وتدعوهم إلى غرفتك.')) return;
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
  const p = store.profile();
  setup = { kind, mode: kind === 'league' ? '4' : '2', me: 0, seats: SYMBOLS.map((_, i) => ({ name: i ? `لاعب ${i + 1}` : p.name || 'لاعب 1', bot: kind === 'league' && i ? 2 : i === 1 ? 2 : 0 })) };
  setup.seats.forEach((s, i) => { if (s.bot) s.name = `روبوت ${i + 1}`; });
  drawSetup();
}
function readSetup() {
  setup.seats.forEach((s, i) => { const el = document.getElementById('n' + i); if (el) s.name = el.value.trim() || (s.bot ? `روبوت ${i + 1}` : `لاعب ${i + 1}`); });
}
function drawSetup() {
  const n = MODES[setup.mode].players, league = setup.kind === 'league';
  show('setup', head(league ? 'دوري البطولة' : 'إعداد المباراة') + `<div class="page">
  ${league ? '<p class="hint">4 لاعبين، 12 مباراة ذهاباً وإياباً، ثم النهائي العظيم بين الأول والثاني.</p>' : modePicker(setup.mode, 'mode')}
  <div class="seats">${setup.seats.slice(0, n).map((s, i) => `<div class="seat s${SYMBOLS[i]}">${glyph(SYMBOLS[i])}
    <input id="n${i}" maxlength="14" value="${esc(s.name)}" aria-label="اسم ${SYMBOLS[i]}">
    <select id="b${i}" data-c="bot" data-v="${i}" aria-label="نوع ${SYMBOLS[i]}">${['بشري', ...LEVELS.slice(1).map((l) => 'روبوت ' + l)].map((t, k) => `<option value="${k}"${s.bot === k ? ' selected' : ''}>${t}</option>`).join('')}</select>
    <button class="chip${setup.me === i ? ' on' : ''}" data-a="me" data-v="${i}" aria-pressed="${setup.me === i}"${s.bot ? ' disabled' : ''}>هذا أنا</button></div>`).join('')}</div>
  <p class="hint">النتائج تُحفظ في الملف الشخصي لصاحب «هذا أنا» فقط.</p>
  <button class="btn main big" data-a="${league ? 'start-league' : 'start-local'}">${league ? 'ابدأ الدوري' : 'ابدأ اللعب'}</button></div>`);
}
const modePicker = (cur, act, league = false) => `<div class="modes" role="group" aria-label="وضع اللعب">${[...Object.keys(MODES), ...(league ? ['league'] : [])].map((m) => `<button class="mode${m === cur ? ' on' : ''}${m === 'league' ? ' full' : ''}" data-a="${act}" data-v="${m}" aria-pressed="${m === cur}"><b>${MODE_NAMES[m]}</b><small>${MODE_INFO[m]}</small></button>`).join('')}</div>`;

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
    resultTimer = setTimeout(() => { sfx('win'); r(); }, ev.fives ? 1900 : 1100);
  } else store.game.save({ kind: ctx.kind, me: ctx.me, title: ctx.title, ...session.save() });
}
function commitLocal() {
  const st = session.state, seats = session.seats, res = results(st);
  if (ctx.kind === 'league') {
    L = League.record(L, st);
    settleLeague();
    return () => resultScreen(st, seats, { league: true });
  }
  store.addScores(seats.flatMap((s, i) => (s.bot || !st.totals[i] ? [] : [{ name: s.name, score: st.totals[i] }])));
  if (ctx.me !== null) store.bump({ matches: 1, wins: !res.draw && res.winners.includes(ctx.me) ? 1 : 0 });
  return () => resultScreen(st, seats, {});
}

function resultScreen(st, seats, { league, online, ranked, forfeit }) {
  const r = outcome(st, forfeit), sym = (i) => seats[i].sym ?? SYMBOLS[i];
  const title = r.draw ? 'تعادل!' : r.teams ? `فاز فريق ${teamOf(r.winners[0]) ? 'B' : 'A'}` : `فاز ${esc(seats[r.winners[0]].name)}`;
  show('result', `<section class="page result">
  <div class="win-art">${(r.draw && !r.teams ? r.mvp : r.winners).map((i) => glyph(sym(i))).join('')}</div>
  <h1>${title}</h1>${forfeit === null || forfeit === undefined ? '' : `<p>انسحب ${esc(seats[forfeit].name)}</p>`}${ranked ? `<p id="payag" class="gain">${payagLine()}</p>` : ''}
  ${r.teams ? `<div class="teams">${r.teams.map((t, k) => `<div class="team${!r.draw && teamOf(r.winners[0]) === k ? ' won' : ''}"><span>${glyph(SYMBOLS[k])}${glyph(SYMBOLS[k + 2])} فريق ${'AB'[k]}</span><b>${t}</b></div>`).join('')}</div>` : ''}
  <ol class="podium">${r.ranking.map((x) => `<li class="m${x.rank} s${sym(x.seat)}"><i>${x.rank}</i>${glyph(sym(x.seat))}<span>${esc(seats[x.seat].name)}${r.mvp.includes(x.seat) && x.total ? `<em class="crown">${icon('crown')} MVP</em>` : ''}</span><b>${x.total}</b></li>`).join('')}</ol>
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
const leagueLabel = (n) => ({ group: `المباراة ${n.index + 1} من 12`, playoff: 'مباراة فاصلة على التأهل', final: 'النهائي العظيم، 3 جولات' }[n.type]);
const nm = (D, id) => `${glyph(SYMBOLS[id])}<span>${esc(D.players[id].name)}</span>`;
const champHtml = (D, action) => {
  const a = League.awards(D), who = (l) => l.map((i) => esc(D.players[i].name)).join(' و');
  return `<section class="champ"><div class="win-art">${glyph(SYMBOLS[a.champion])}</div><h2>${icon('crown')} البطل ${who([a.champion])}</h2><p>الوصيف ${who([a.runnerUp])}، نتيجة النهائي ${Math.max(...D.final.score)} - ${Math.min(...D.final.score)}</p>
    <div class="medals"><div>${icon('star')}<b>نامدار</b><small>أكثر ربطات خماسية</small><span>${a.namdar.length ? `${who(a.namdar)} (${a.fives[a.namdar[0]]})` : 'لا خماسيات في البطولة'}</span></div>
    <div>${icon('bolt')}<b>پهلوان</b><small>أعلى مجموع نقاط</small><span>${who(a.pahlawan)} (${a.points[a.pahlawan[0]]})</span></div></div>${action}</section>`;
};
const standings = (D) => `<table class="standings"><thead><tr><th>اللاعب</th><th>Payag</th><th>نقاط</th><th class="x">لعب</th><th class="x">ف</th><th class="x">ت</th><th class="x">خ</th></tr></thead>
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
    : `<section class="nextm"><small>${leagueLabel(n)}</small>${versus(L, n.p)}
      <div class="row">${resume ? '<button class="btn main" data-a="continue">متابعة المباراة</button>' : `<button class="btn main" data-a="play-league">${bots ? 'شاهد المباراة' : 'العب المباراة'}</button>${bots ? '<button class="btn" data-a="sim-league">نتيجة فورية</button>' : ''}`}</div></section>`}
  ${standings(L)}
  ${done ? '' : '<button class="btn quiet" data-a="end-league">إنهاء الدوري وحذفه</button>'}</div>`);
}
// شاشة الدوري أونلاين بين المباريات، وبعد النهائي.
function onlineLeague(m) {
  const D = m.league, n = League.next(D), done = n.type === 'done';
  const pairs = done ? [] : n.type === 'group' ? [n.index, n.index + 1].filter((i) => i < 12).map((i) => D.matches[i].p) : [n.p];
  show('oleague', head('دوري البطولة', 'leave') + `<div class="page wide">
  ${done ? champHtml(D, '<div id="rematch"></div>') : `<section class="nextm"><small>${n.type === 'group' ? 'المباراتان التاليتان' : leagueLabel(n)}</small>${pairs.map((p) => versus(D, p)).join('')}<p id="wave"></p></section>`}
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
  return { n, cfg: LEAGUE_MODES[n.type], seats, me: L.me !== null && n.p.includes(L.me) ? n.p.indexOf(L.me) : null, title: { group: `المباراة ${n.index + 1} من 12`, playoff: 'مباراة فاصلة', final: 'النهائي العظيم' }[n.type] };
}

// ---------- الأونلاين ----------
function connect() {
  if (net && !net.done) return;
  status = 'connecting';
  net = new Net(store.profile().name || 'لاعب', onNet);
  remote = new Remote(net);
}
function leaveOnline() {
  net?.send({ t: 'leave' }); queued = null;
  if (me) remote.msg = null; // يبقى متصلاً لتصله دعوات أصدقائه
  else { setTimeout((n) => n?.close(), 150, net); net = null; remote = null; status = 'idle'; }
  history.replaceState(null, '', location.pathname); }

function onlineScreen() {
  if (!onlineOk) return show('online', head('اللعب أونلاين') + '<div class="page"><div class="empty"><h2>هذه نسخة تجريبية بلا خادم</h2><p>اللعب أونلاين يعمل في موقع اللعبة بعد نشره. اللعب على الجهاز ودوري البطولة متاحان هنا بالكامل.</p><button class="btn main" data-a="local">العب على هذا الجهاز</button></div></div>');
  setup = { kind: 'online', mode: setup?.kind === 'online' ? setup.mode : '2' };
  const p = store.profile();
  show('online', head('اللعب أونلاين') + `<div class="page">
  <label class="field">اسمك<input id="oname" maxlength="14" value="${esc(p.name)}" placeholder="اكتب اسمك" autocomplete="nickname"></label>
  <form class="joinbox" data-f="join" novalidate><label class="field" for="code">لديك رمز غرفة؟</label><div class="row"><input id="code" inputmode="numeric" pattern="[0-9]*" maxlength="5" placeholder="00000" dir="ltr" autocomplete="off" value="${pendingCode ?? ''}"><button class="btn main">انضم</button></div></form>
  <h2>أو ابدأ غرفة</h2>${modePicker(setup.mode, 'omode', true)}
  <button class="btn main big" data-a="create">أنشئ غرفة لأصدقائك</button>
  ${setup.mode === 'league' ? '' : '<button class="btn" data-a="quick">خصم عشوائي</button>'}
  ${account.enabled() ? `<section class="ranked"><div><h2>التصنيف العالمي</h2><p>واحد ضد واحد، جولتان. الفوز 4 Payag والتعادل 1.</p></div><button class="btn" data-a="ranked">ابحث عن خصم</button></section>` : ''}</div>`);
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
  else if (m.expired || m.deleted) { account.signOut(); friends = null; if (m.deleted) toast('حُذف حسابك'); }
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
function go(msg) {
  connect();
  net.name = store.profile().name;
  net.send({ t: 'name', name: net.name });
  net.send(msg);
  toast('جارٍ الاتصال...');
}

function onNet(m) {
  if (m.t === 'me') return onMe(m);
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
  if (m.t === 'error') return toast({ noroom: 'لا توجد غرفة بهذا الرمز', full: 'الغرفة ممتلئة', busy: 'الخادم مزدحم، حاول لاحقاً', empty: 'أكمل المقاعد بأصدقاء أو روبوتات أولاً', crowded: 'عدد اللاعبين أكبر من هذا الوضع', slow: 'محاولات كثيرة، انتظر دقيقة', login: 'سجّل الدخول أولاً', nodb: 'الحسابات غير مفعّلة على هذا الخادم', notag: 'لا يوجد لاعب بهذا المعرّف', dbfail: 'تعذر الوصول إلى الحسابات، حاول بعد قليل', notsaved: 'لم تُحفظ نتيجة التصنيف بسبب عطل في الخادم' }[m.code] ?? 'حدث خطأ');
  if (m.t === 'left') { if (remote) remote.msg = null; if (m.kicked) toast('أخرجك المضيف من الغرفة'); if (['lobby', 'game', 'result', 'oleague'].includes(screen) && !session) onlineScreen(); return; }
  if (m.t === 'chat') { if (!muted.has(m.from) && remote?.msg) { bubble(m); sfx('chat'); } return; }
  if (m.t === 'room') onRoom(m);
}

function onRoom(m) {
  if (session) return; // يلعب محلياً الآن
  const prev = remote.msg;
  remote.set(m); remote.checked = true;
  pendingCode = null; queued = null;
  if (!m.ranked && location.hash !== '#' + m.code) history.replaceState(null, '', '#' + m.code);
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
    resultTimer = setTimeout(() => { sfx('win'); resultScreen(remote.msg.match, remote.msg.seats, { online: true, ranked: m.ranked, forfeit: m.forfeit }); if (!m.ranked) drawRematch(); }, m.event?.fives ? 1900 : 1100);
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
  const m = remote.msg, host = m.you >= 0 && m.host === m.you, teams = !!MODES[m.mode]?.teams;
  show('lobby', head(m.public ? 'خصم عشوائي' : 'غرفة اللعب', 'leave') + `<div class="page">
  ${m.public ? '<p class="hint" id="auto">نبحث عن لاعبين. تبدأ المباراة تلقائياً عند اكتمال العدد.</p>'
    : `<section class="code"><small>رمز الغرفة</small><b dir="ltr">${m.code}</b><div class="row"><button class="btn main" data-a="share">أرسل الدعوة</button><button class="btn" data-a="copy">انسخ الرابط</button></div>${me ? '<button class="btn" data-a="invite-list">ادعُ صديقاً متصلاً</button>' : ''}</section>`}
  ${host && !m.public ? modePicker(m.mode, 'rmode', true) : `<p class="hint">${MODE_NAMES[m.mode]}، ${MODE_INFO[m.mode]}</p>`}
  <div class="seats">${m.seats.map((s, i) => `<div class="seat s${SYMBOLS[i]}${s.id || s.bot ? '' : ' free'}">${glyph(SYMBOLS[i])}
    <span class="sname">${s.id || s.bot ? esc(s.name) : 'مقعد فارغ'}<small>${[teams ? `فريق ${'AB'[teamOf(i)]}` : '', i === m.you ? 'أنت' : '', i === m.host ? 'المضيف' : '', s.id && !s.on ? 'انقطع' : '', s.bot ? LEVELS[s.bot] : ''].filter(Boolean).join('، ')}</small></span>
    ${!s.id && !s.bot && i !== m.you ? `<button class="chip" data-a="sit" data-v="${i}">اجلس هنا</button>` : ''}
    ${host && !s.id ? `<select id="r${i}" data-c="rbot" data-v="${i}" aria-label="روبوت في المقعد ${i + 1}">${['بلا روبوت', ...LEVELS.slice(1).map((l) => 'روبوت ' + l)].map((t, k) => `<option value="${k}"${s.bot === k ? ' selected' : ''}>${t}</option>`).join('')}</select>` : ''}
    ${host && s.id && i !== m.you ? `<button class="chip" data-a="kick" data-v="${i}">إخراج</button>` : ''}</div>`).join('')}</div>
  ${m.watching ? `<p class="hint">يشاهد الآن: ${m.watching}</p>` : ''}
  ${host ? `<button class="btn main big" data-a="start-room">ابدأ المباراة</button>` : m.public ? '' : '<p class="hint">المضيف يبدأ المباراة.</p>'}</div>`);
  if (m.startIn !== null) every(() => { const e = document.getElementById('auto'); if (e) e.textContent = `اكتمل اللاعبون، نبدأ بعد ${Math.ceil(remote.startIn() / 1000)}`; });
}
const invite = () => `${location.origin}${location.pathname}#${remote.msg.code}`;
async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('نُسخ الرابط'); }
  catch { dialog(`<h2>رابط الدعوة</h2><input id="link" dir="ltr" readonly value="${esc(text)}"><div class="row"><button class="btn" data-a="close">إغلاق</button></div>`); document.getElementById('link').select(); }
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
const setSoundPref = (v) => { store.savePrefs({ sound: v }); setSound(v); };
const A = {
  home, ranks: openRanks, close: closeDialog,
  yes: () => { const r = answer; answer = null; closeDialog(); r?.(true); },
  local: () => openSetup('local'), league: leagueScreen, 'league-table': leagueScreen,
  online: onlineScreen,
  rules: () => dialog(RULES), profile: profileDialog,
  'save-profile': () => {
    const name = document.getElementById('pname').value.trim().slice(0, 14);
    store.saveProfile({ name });
    if (me && name) { me.name = name; net?.send({ t: 'name', name }); }
    closeDialog(); home();
  },
  tab: (v) => { rankTab = v; openRanks(); },
  login: () => loginDialog(), google: () => account.google().catch(() => toast('تعذر فتح صفحة الدخول')),
  signout: () => { account.signOut(); net?.send({ t: 'signout' }); me = friends = null; closeDialog(); home(); toast('سجّلت الخروج'); },
  'delete-account': async () => { if (await ask('حذف الحساب نهائياً؟', 'يُحذف رصيد Payag وترتيبك وأصدقاؤك من الخادم، ولا يمكن استرجاعها.', 'احذف حسابي')) net.send({ t: 'delete-account', tag: me.tag }); },
  friends: friendsScreen, befriend: (v) => net.send({ t: 'befriend', tag: v }), unfriend: (v) => net.send({ t: 'unfriend', tag: v }),
  invite: (v) => {
    if (!remote.msg) { net.send({ t: 'create', mode: '2' }); }
    net.send({ t: 'invite', tag: v });
  },
  'join-invite': (v) => { closeDialog(); if (session) home(); go({ t: 'join', code: v }); },
  ranked: () => { if (!needAccount('مباريات التصنيف تحتاج حساباً لحفظ نقاط Payag.')) return; withAccount({ t: 'ranked' }); remote.msg = null; queueScreen(); },
  unranked: () => { net?.send({ t: 'unranked' }); queued = null; onlineScreen(); },
  mode: (v) => { readSetup(); setup.mode = v; if (setup.me >= MODES[v].players) setup.me = null; drawSetup(); },
  me: (v) => { readSetup(); setup.me = setup.me === +v ? null : +v; const n = store.profile().name; if (setup.me !== null && n && AUTO.test(setup.seats[setup.me].name)) setup.seats[setup.me].name = n; drawSetup(); },
  'start-local': () => { readSetup(); store.game.clear(); play({ cfg: MODES[setup.mode], seats: setup.seats.slice(0, MODES[setup.mode].players).map((s) => ({ ...s })), kind: 'local', me: setup.me }); },
  continue: () => { const g = store.game.load(); if (!g) return home(); if (g.kind === 'league') L = store.league.load(); play({ ...g, saved: g }); },
  again: () => { const { cfg, seats } = session; play({ cfg, seats, ...ctx }); },
  cell: (v) => (session ?? remote)?.place(+v),
  undo: () => session.undo(), pause: () => session.pause(), resume: () => session.resume(), 'next-round': () => session.nextRound(),
  menu: () => {
    const on = store.prefs().sound, snd = `<button class="btn" data-a="sound">${icon(on ? 'sound' : 'mute')} ${on ? 'كتم الصوت' : 'تشغيل الصوت'}</button>`;
    dialog(`<h2>القائمة</h2><div class="row col">${session
      ? `<button class="btn" data-a="m-round">إعادة الجولة</button><button class="btn" data-a="m-match">إعادة اللعبة</button>${snd}<button class="btn" data-a="rules">طريقة اللعب</button><button class="btn" data-a="m-home">القائمة الرئيسية</button>`
      : `${snd}<button class="btn" data-a="m-mute">كتم لاعب</button><button class="btn" data-a="rules">طريقة اللعب</button><button class="btn" data-a="leave">مغادرة المباراة</button>`}<button class="btn main" data-a="close">إغلاق</button></div>`);
  },
  sound: () => { setSoundPref(!store.prefs().sound); A.menu(); },
  'm-round': async () => { if (await ask('إعادة الجولة؟', 'تُحذف نقاط هذه الجولة وتبدأ من جديد.', 'أعد الجولة')) session?.restartRound(); },
  'm-match': async () => { if (await ask('إعادة اللعبة؟', 'تعود كل النقاط إلى الصفر.', 'أعد اللعبة')) session?.restartMatch(); },
  'm-home': async () => { if (await ask('الخروج إلى القائمة؟', 'تبقى المباراة محفوظة، ويمكنك متابعتها لاحقاً.', 'اخرج')) home(); },
  'm-mute': () => { const m = remote.msg; dialog(`<h2>كتم رسائل لاعب</h2><div class="row col">${m.seats.filter((s, i) => s.id && i !== m.you).map((s) => `<button class="btn" data-a="mute" data-v="${esc(s.id)}">${icon(muted.has(s.id) ? 'mute' : 'sound')} ${esc(s.name)}${muted.has(s.id) ? ' (مكتوم)' : ''}</button>`).join('') || '<p>لا لاعبين آخرين.</p>'}<button class="btn main" data-a="close">تم</button></div>`); },
  mute: (v) => { muted.has(v) ? muted.delete(v) : muted.add(v); A['m-mute'](); },
  chat: () => dialog(`<div class="quick">${QUICK.map((q, k) => `<button class="btn${k < 8 ? ' emo' : ''}" data-a="say" data-v="${k}">${q}</button>`).join('')}</div>`),
  say: (v) => { net.send({ t: 'chat', k: +v }); closeDialog(); },

  'start-league': () => { readSetup(); L = League.createLeague(setup.seats.map((s) => ({ ...s })), setup.me); store.league.save(L); if (store.game.load()?.kind === 'league') store.game.clear(); leagueScreen(); },
  'play-league': () => { const m = leagueMatch(); play({ ...m, kind: 'league' }); },
  'sim-league': () => { const m = leagueMatch(); L = League.record(L, simulate(m.cfg, m.seats.map((s) => s.bot))); settleLeague(); leagueScreen(); },
  'new-league': () => { store.league.clear(); openSetup('league'); },
  'end-league': async () => { if (await ask('حذف الدوري؟', 'تُحذف كل نتائجه ولا يُضاف شيء إلى ملفك.', 'احذف')) { store.league.clear(); if (store.game.load()?.kind === 'league') store.game.clear(); home(); } },

  omode: (v) => { const n = document.getElementById('oname').value, c = document.getElementById('code').value; setup.mode = v; onlineScreen(); document.getElementById('oname').value = n; document.getElementById('code').value = c; },
  create: () => saveOnlineName() && go({ t: 'create', mode: setup.mode }),
  quick: () => saveOnlineName() && go({ t: 'quick', mode: setup.mode }),
  'invite-list': () => { net.send({ t: 'friends' }); const on = (friends ?? []).filter((f) => f.on); dialog(`<h2>ادعُ صديقاً</h2><div class="row col">${on.map((f) => `<button class="btn" data-a="invite" data-v="${esc(f.tag)}">${esc(f.name)}</button>`).join('') || '<p>لا أصدقاء متصلون الآن.</p>'}<button class="btn main" data-a="close">إغلاق</button></div>`); },
  sit: (v) => net.send({ t: 'sit', seat: +v }), kick: (v) => net.send({ t: 'kick', seat: +v }),
  rmode: (v) => net.send({ t: 'mode', mode: v }), 'start-room': () => net.send({ t: 'start' }),
  rematch: () => net.send({ t: 'rematch', yes: true }), 'back-in': () => net.send({ t: 'back' }),
  copy: () => copy(invite()),
  share: async () => { if (!navigator.share) return copy(invite()); try { await navigator.share({ title: 'X·O·Y·Z', text: `العب معي! رمز الغرفة ${remote.msg.code}`, url: invite() }); } catch (e) { if (e.name !== 'AbortError') copy(invite()); } },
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
  if (f === 'email') {
    const v = document.getElementById('mail').value.trim(), b = e.target.querySelector('button');
    if (!/^\S+@\S+\.\S+$/.test(v)) return toast('اكتب بريداً صحيحاً');
    b.disabled = true;
    return account.email(v).then(() => dialog(`<h2>افتح بريدك</h2><p>أرسلنا رابط الدخول إلى <b dir="ltr">${esc(v)}</b>. افتحه على هذا الجهاز.</p><div class="row"><button class="btn main" data-a="close">تم</button></div>`))
      .catch((err) => { b.disabled = false; toast(err.status === 429 ? 'أُرسلت رسائل كثيرة، حاول لاحقاً أو ادخل بحساب Google' : 'تعذر إرسال الرابط، جرّب الدخول بحساب Google'); });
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
const code = /^#\d{5}$/.test(location.hash) ? location.hash.slice(1) : null;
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

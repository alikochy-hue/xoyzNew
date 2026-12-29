// شاشة اللعب: تُبنى مرة واحدة ثم تُحدَّث أجزاؤها، فلا تنقطع الحركات ولا التركيز.
import { SYMBOLS, TURN_MS, teamOf } from './shared/engine.js';
import { LEVELS } from './shared/ai.js';
import { PAYAG } from './shared/league.js';
import { piece, mark, icon } from './glyphs.js';
import { sfx } from './audio.js';
import { tr, count, showName } from './i18n.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const RING = 2 * Math.PI * 20;
// اسم لاعب جاهز للعرض داخل HTML
export const who = (s) => esc(showName(s));
export const gain = (n) => `<bdi dir="ltr">+${n}</bdi> ${tr('Payag')}`;
export const payagFor = (mine, other) => (mine > other ? PAYAG.win : mine === other ? PAYAG.draw : PAYAG.loss);
const LINE = { 3: 'ثلاثي', 4: 'رباعي', 5: 'خماسي', 6: 'سداسي' };

const clockText = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export class GameView {
  // session: Session محلية أو Remote. title: سطر علوي اختياري مثل «المباراة 3 من 12»
  constructor(root, { session, title = '', you = null }) {
    Object.assign(this, { root, s: session, title, you });
    this.build();
    this.loop = setInterval(() => this.tickTimer(), 200);
    this.update();
  }
  destroy() { clearInterval(this.loop); clearTimeout(this.fx); }

  sym(i) { return this.s.seats[i].sym ?? SYMBOLS[i]; }
  piece(i) { return piece(this.s.seats[i].em, this.sym(i)); }
  marked(i) { return this.piece(i) + mark(this.s.seats[i].em, this.sym(i)); }

  build() {
    const { cfg } = this.s.state, n = cfg.size;
    this.root.innerHTML = `
<section class="game n${cfg.players}${cfg.teams ? ' has-teams' : ''}">
  <header class="gbar">
    <button class="ib" data-a="menu" aria-label="${tr('القائمة')}">${icon('menu')}</button>
    ${this.s.online ? `<button class="ib" data-a="chat" aria-label="${tr('رسالة سريعة')}">${icon('chat')}</button>` : `
    <button class="ib" data-a="undo" aria-label="${tr('تراجع')}" title="${tr('تراجع')}">${icon('undo')}</button>
    <button class="ib" data-a="pause" aria-label="${tr('إيقاف مؤقت')}" title="${tr('إيقاف مؤقت')}">${icon('pause')}</button>`}
    <div class="gtitle"><b class="round"></b>${this.title ? `<small>${esc(this.title)}</small>` : ''}</div>
    <div class="timer" role="timer" aria-label="${tr('الوقت المتبقي')}"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/><circle class="arc" cx="24" cy="24" r="20" stroke-dasharray="${RING}"/></svg><b></b></div>
  </header>
  <div class="cards">${this.s.seats.map((_, i) => `
    <article class="card s${this.sym(i)}" data-seat="${i}">
      ${this.marked(i)}
      <div class="who"><span class="name"></span><small class="tag"></small></div>
      <span class="rs"><b>0</b><small>${cfg.classic ? tr('جولات') : tr('أهداف')}</small></span>
      ${cfg.classic ? '' : `<small class="ts">${tr('المجموع')} <b>0</b></small>`}
    </article>`).join('')}</div>
  ${cfg.teams ? `<div class="teams">${['A', 'B'].map((t, k) => `<div class="team"><span>${this.piece(k)}${this.piece(k + 2)} ${tr('فريق {0}', t)}</span><b data-team="${k}">0</b></div>`).join('')}</div>` : ''}
  <div class="stage">
    <div class="board" style="--n:${n}" role="grid" aria-label="${tr('لوحة اللعب')}">${Array.from({ length: n * n }, (_, i) => `<button class="cell" data-a="cell" data-v="${i}"></button>`).join('')}</div>
    <div class="cover" hidden></div>
    <div class="sheet" hidden></div>
    <div class="five" hidden aria-hidden="true"><div></div></div>
  </div>
  <p class="status" role="status" aria-live="polite"></p>
</section>`;
    const $ = (q) => this.root.querySelector(q);
    this.el = { round: $('.round'), timer: $('.timer'), arc: $('.arc'), secs: $('.timer b'), board: $('.board'), cover: $('.cover'), sheet: $('.sheet'), five: $('.five'), five2: $('.five div'), status: $('.status'), undo: $('[data-a=undo]'), pause: $('[data-a=pause]') };
    this.cells = [...this.root.querySelectorAll('.cell')];
    this.cards = [...this.root.querySelectorAll('.card')];
    this.el.board.addEventListener('keydown', (e) => {
      const i = this.cells.indexOf(document.activeElement);
      const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -n, ArrowDown: n }[e.key];
      if (i < 0 || !d) return;
      e.preventDefault();
      if (Math.abs(d) === 1 && Math.floor(i / n) !== Math.floor((i + d) / n)) return;
      this.cells[i + d]?.focus();
    });
  }

  update(ev) {
    const { state: st, seats } = this.s, { cfg } = st, playing = st.phase === 'play';
    const mine = this.s.isHumanTurn();
    this.el.round.textContent = st.round >= cfg.rounds ? tr('جولة حاسمة') : tr('الجولة {0}/{1}', st.round + 1, cfg.rounds);
    this.el.board.classList.toggle('ready', mine);
    this.cells.forEach((c, i) => {
      const p = st.board[i], key = p === null ? '' : this.sym(p);
      if (c.dataset.s !== key) { c.innerHTML = key && this.marked(p); c.dataset.s = key; }
      c.classList.toggle('scored', st.scored.includes(i));
      c.classList.toggle('last', st.last === i);
      c.setAttribute('aria-label', tr('صف {0} عمود {1}: {2}', Math.floor(i / cfg.size) + 1, (i % cfg.size) + 1, key || tr('فارغة')));
      c.setAttribute('aria-disabled', !(mine && p === null));
    });
    this.cards.forEach((el, i) => {
      const s = seats[i];
      el.classList.toggle('active', playing && st.turn === i);
      el.classList.toggle('off', s.on === false || !!s.away);
      el.querySelector('.name').textContent = showName(s.name);
      el.querySelector('.tag').textContent = s.away ? tr('روبوت بديل') : s.on === false ? tr('انقطع') : s.bot ? tr(LEVELS[s.bot]) : i === this.you ? tr('أنت') : '';
      el.querySelector('.rs b').textContent = cfg.classic ? st.totals[i] : st.roundScores[i];
      if (!cfg.classic) el.querySelector('.ts b').textContent = st.totals[i];
    });
    this.root.querySelectorAll('[data-team]').forEach((b) => {
      b.textContent = st.totals.reduce((a, v, i) => a + (teamOf(i) === +b.dataset.team ? v : 0), 0);
    });
    if (this.el.undo) this.el.undo.disabled = !this.s.canUndo();
    if (this.el.pause) this.el.pause.disabled = !playing || this.s.paused;
    const frozen = playing && !!this.s.frozen;
    this.el.cover.hidden = !this.s.paused && !frozen;
    this.el.cover.classList.toggle('wait', frozen);
    if (frozen) this.waiting(seats);
    if (this.s.paused) this.el.cover.innerHTML = `<div class="panel"><h2>${tr('متوقفة مؤقتاً')}</h2><p>${tr('اللوحة مخفية حتى تعود.')}</p><button class="btn main" data-a="resume">${icon('play')} ${tr('متابعة اللعب')}</button></div>`;
    this.sheet(st, cfg, ev);
    this.say(ev, st, seats, playing);
    if (ev) this.effects(ev);
    this.tickTimer();
  }

  // المباراة متوقفة لأن أحد لاعبيها خرج أو انقطع. لا شيء منها يضيع.
  missing(seats) { return seats.filter((s) => s.id && !s.on && !s.away).map((s) => showName(s.name)).join(tr('، ')); }
  waiting(seats) {
    const html = `<div class="panel"><h2>${tr('بانتظار عودة {0}', esc(this.missing(seats)))}</h2><p>${tr('المباراة متوقفة، وكل شيء فيها محفوظ.')}</p><p class="wait-in"></p>${this.you === null ? '' : `<button class="btn" data-a="go-on">${tr('أكمل الآن مع روبوت مكانه')}</button>`}</div>`;
    if (this.waitHtml !== html || !this.el.cover.querySelector('.wait-in')) this.el.cover.innerHTML = this.waitHtml = html;
  }

  // اللوحة الأخيرة تُرى لحظة قبل النتيجة، وأطول إن سجّلت الحركة أهدافاً أو خماسياً.
  sheet(st, cfg, ev) {
    const league = !!this.s.msg?.league, end = league && st.phase === 'matchEnd';
    const show = st.phase === 'roundEnd' || end;
    this.el.sheet.hidden = !show;
    if (!show) return;
    if (ev) this.el.sheet.style.animationDelay = `${ev.fives ? 2500 : ev.points ? 600 : 250}ms`;
    const extra = !end && st.round + 1 >= cfg.rounds;
    const [x, y] = st.totals, won = end && (x === y ? tr('تعادل|result') : tr('فاز {0}', who(this.s.seats[x > y ? 0 : 1].name)));
    const top = cfg.classic && !end ? st.roundScores.indexOf(1) : null;
    this.el.sheet.innerHTML = `<div class="panel"><h2>${won || (top !== null && (top < 0 ? tr('تعادل في هذه الجولة') : tr('{0} فاز بالجولة', who(this.s.seats[top].name)))) || (extra ? tr('تعادل، جولة حاسمة') : tr('انتهت الجولة {0} من {1}', st.round + 1, cfg.rounds))}</h2>
      <ul class="mini">${st.roundScores.map((v, i) => `<li class="s${this.sym(i)}">${this.piece(i)}<span>${who(this.s.seats[i].name)}</span><b>${end || cfg.classic ? st.totals[i] : '+' + v}</b><small>${cfg.classic ? tr('جولات') : end ? (this.s.msg.stage === 'group' ? gain(payagFor(st.totals[i], st.totals[1 - i])) : '') : tr('المجموع {0}', st.totals[i])}</small></li>`).join('')}</ul>
      ${end ? '' : this.s.online ? '<p class="next-in"></p>' : `<button class="btn main" data-a="next-round">${tr('ابدأ الجولة {0}', st.round + 2)}</button>`}</div>`;
  }

  say(ev, st, seats, playing) {
    const name = (i) => showName(seats[i].name);
    let t = '';
    if (playing && this.s.frozen) t = tr('بانتظار عودة {0}', this.missing(seats));
    else if (ev?.type === 'place' && ev.points && st.cfg.classic) t = tr('{0} فاز بالجولة', name(ev.player));
    else if (ev?.type === 'place' && ev.points) {
      const kinds = ev.lines.map((l) => tr(LINE[l.length])).join(' + ');
      t = tr('{0}: {1}، {2}', name(ev.player), kinds, count(ev.points, 'goal'));
    } else if (ev?.type === 'skip') {
      t = ev.warn ? tr('انتبه يا {0}، انتهى وقتك ثلاث مرات متتالية', name(ev.player)) : tr('انتهى وقت {0}، انتقل الدور', name(ev.player));
    } else if (ev?.type === 'undo') t = tr('تم التراجع');
    else if (playing) t = this.you === st.turn ? tr('دورك الآن') : tr('دور {0}', name(st.turn));
    this.el.status.textContent = t;
  }

  effects(ev) {
    if (ev.type === 'skip') return sfx('skip');
    if (ev.type !== 'place') return;
    if (!ev.points) return sfx('move');
    if (ev.fives) sfx('connect5');
    else if (ev.lines.length > 1) sfx('multi', ev.lines.length);
    else sfx('connect34', ev.lines[0].length);
    if (!this.s.state.cfg.classic) {
      const f = document.createElement('span');
      f.className = 'plus'; f.textContent = '+' + ev.points;
      this.cells[ev.cell].append(f); setTimeout(() => f.remove(), 1200);
    }
    for (const i of new Set(ev.lines.flatMap((l) => l.cells))) {
      this.cells[i].classList.add('hit'); setTimeout(() => this.cells[i].classList.remove('hit'), 650);
    }
    if (ev.fives) {
      this.el.five.className = 'five s' + this.sym(ev.player);
      this.el.five2.innerHTML = `${this.piece(ev.player)}<b>5 IN A ROW!</b><span>${who(this.s.seats[ev.player].name)}</span>`;
      this.el.five.hidden = false;
      clearTimeout(this.fx);
      this.fx = setTimeout(() => { this.el.five.hidden = true; }, 2500);
    }
  }

  tickTimer() {
    const playing = this.s.state.phase === 'play', ms = this.s.remaining(), secs = Math.ceil(ms / 1000);
    this.el.timer.classList.toggle('idle', !playing);
    this.el.timer.classList.toggle('low', playing && secs <= 10);
    this.el.arc.style.strokeDashoffset = RING * (1 - Math.min(1, ms / TURN_MS));
    this.el.secs.textContent = playing ? secs : '';
    if (playing && !this.s.paused && !this.s.frozen && secs <= 10 && secs > 0 && secs !== this.lastSec) sfx(secs % 2 ? 'tock' : 'tick');
    this.lastSec = secs;
    const w = this.root.querySelector('.wait-in');
    if (w) w.textContent = tr('ننتظره {0}، ثم يلعب روبوت مكانه حتى يعود.', clockText(this.s.waitIn?.() ?? 0));
    const nx = this.root.querySelector('.next-in');
    if (nx) nx.textContent = tr('الجولة التالية بعد {0}', count(Math.ceil((this.s.nextIn?.() ?? 0) / 1000), 'second'));
  }
}

// واجهة لمباراة يديرها الخادم، بنفس شكل Session.
export class Remote {
  online = true; paused = false;
  constructor(net) { this.net = net; }
  set(msg) { this.msg = msg; this.at = Date.now(); }
  get state() { return this.msg.match; }
  get seats() { return this.msg.seats; }
  since(v) { return v === null ? 0 : Math.max(0, v - (Date.now() - this.at)); }
  get frozen() { return !!this.msg.frozen; }
  remaining() { return this.state.phase !== 'play' ? 0 : this.frozen ? this.msg.left : this.since(this.msg.left); }
  waitIn() { return this.since(this.msg.wait); }
  nextIn() { return this.since(this.msg.nextIn); }
  rematchIn() { return this.since(this.msg.rematchIn); }
  waveIn() { return this.since(this.msg.waveIn); }
  startIn() { return this.since(this.msg.startIn); }
  isHumanTurn() { const m = this.msg; return m.phase === 'play' && this.state.phase === 'play' && m.you >= 0 && !m.frozen && this.state.turn === m.you && !m.seats[m.you].away; }
  place(cell) { if (this.isHumanTurn() && this.state.board[cell] === null) this.net.send({ t: 'place', cell }); }
  canUndo() { return false; }
}

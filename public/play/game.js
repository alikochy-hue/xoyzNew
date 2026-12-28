// شاشة اللعب: تُبنى مرة واحدة ثم تُحدَّث أجزاؤها، فلا تنقطع الحركات ولا التركيز.
import { SYMBOLS, TURN_MS, teamOf } from './shared/engine.js';
import { LEVELS } from './shared/ai.js';
import { glyph, icon } from './glyphs.js';
import { sfx } from './audio.js';

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const RING = 2 * Math.PI * 20;
const LINE = { 3: 'ثلاثي', 4: 'رباعي', 5: 'خماسي', 6: 'سداسي' };

export class GameView {
  // session: Session محلية أو Remote. title: سطر علوي اختياري مثل «المباراة 3 من 12»
  constructor(root, { session, title = '', you = null }) {
    Object.assign(this, { root, s: session, title, you });
    this.build();
    this.loop = setInterval(() => this.tickTimer(), 200);
    this.update();
  }
  destroy() { clearInterval(this.loop); clearTimeout(this.fx); document.body.classList.remove('shake'); }

  sym(i) { return this.s.seats[i].sym ?? SYMBOLS[i]; }

  build() {
    const { cfg } = this.s.state, n = cfg.size;
    this.root.innerHTML = `
<section class="game n${cfg.players}${cfg.teams ? ' has-teams' : ''}">
  <header class="gbar">
    <button class="ib" data-a="menu" aria-label="القائمة">${icon('menu')}</button>
    ${this.s.online ? `<button class="ib" data-a="chat" aria-label="رسالة سريعة">${icon('chat')}</button>` : `
    <button class="ib" data-a="undo" aria-label="تراجع" title="تراجع">${icon('undo')}</button>
    <button class="ib" data-a="pause" aria-label="إيقاف مؤقت" title="إيقاف مؤقت">${icon('pause')}</button>`}
    <div class="gtitle"><b class="round"></b>${this.title ? `<small>${esc(this.title)}</small>` : ''}</div>
    <div class="timer" role="timer" aria-label="الوقت المتبقي"><svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="20"/><circle class="arc" cx="24" cy="24" r="20" stroke-dasharray="${RING}"/></svg><b></b></div>
  </header>
  <div class="cards">${this.s.seats.map((_, i) => `
    <article class="card s${this.sym(i)}" data-seat="${i}">
      ${glyph(this.sym(i))}
      <div class="who"><span class="name"></span><small class="tag"></small></div>
      <b class="rs" aria-label="نقاط الجولة">0</b>
      <small class="ts">المجموع <b>0</b></small>
    </article>`).join('')}</div>
  ${cfg.teams ? `<div class="teams">${['A', 'B'].map((t, k) => `<div class="team"><span>${glyph(SYMBOLS[k])}${glyph(SYMBOLS[k + 2])} فريق ${t}</span><b data-team="${k}">0</b></div>`).join('')}</div>` : ''}
  <div class="stage">
    <div class="board" style="--n:${n}" role="grid" aria-label="لوحة اللعب">${Array.from({ length: n * n }, (_, i) => `<button class="cell" data-a="cell" data-v="${i}"></button>`).join('')}</div>
    <div class="cover" hidden></div>
    <div class="sheet" hidden></div>
    <div class="five" hidden aria-hidden="true"><i></i><b>5 IN A ROW!</b></div>
  </div>
  <p class="status" role="status" aria-live="polite"></p>
</section>`;
    const $ = (q) => this.root.querySelector(q);
    this.el = { round: $('.round'), timer: $('.timer'), arc: $('.arc'), secs: $('.timer b'), board: $('.board'), cover: $('.cover'), sheet: $('.sheet'), five: $('.five'), status: $('.status'), undo: $('[data-a=undo]'), pause: $('[data-a=pause]') };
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
    this.el.round.textContent = st.round >= cfg.rounds ? 'جولة حاسمة' : `الجولة ${st.round + 1}/${cfg.rounds}`;
    this.el.board.classList.toggle('ready', mine);
    this.cells.forEach((c, i) => {
      const p = st.board[i], key = p === null ? '' : this.sym(p);
      if (c.dataset.s !== key) { c.innerHTML = key && glyph(key); c.dataset.s = key; }
      c.classList.toggle('scored', st.scored.includes(i));
      c.classList.toggle('last', st.last === i);
      c.setAttribute('aria-label', `صف ${Math.floor(i / cfg.size) + 1} عمود ${(i % cfg.size) + 1}: ${key || 'فارغة'}`);
      c.setAttribute('aria-disabled', !(mine && p === null));
    });
    this.cards.forEach((el, i) => {
      const s = seats[i];
      el.classList.toggle('active', playing && st.turn === i);
      el.classList.toggle('off', s.on === false || !!s.away);
      el.querySelector('.name').textContent = s.name;
      el.querySelector('.tag').textContent = s.away ? 'روبوت بديل' : s.on === false ? 'انقطع' : s.bot ? LEVELS[s.bot] : i === this.you ? 'أنت' : '';
      el.querySelector('.rs').textContent = st.roundScores[i];
      el.querySelector('.ts b').textContent = st.totals[i];
    });
    this.root.querySelectorAll('[data-team]').forEach((b) => {
      b.textContent = st.totals.reduce((a, v, i) => a + (teamOf(i) === +b.dataset.team ? v : 0), 0);
    });
    if (this.el.undo) this.el.undo.disabled = !this.s.canUndo();
    if (this.el.pause) this.el.pause.disabled = !playing || this.s.paused;
    this.el.cover.hidden = !this.s.paused;
    if (this.s.paused) this.el.cover.innerHTML = `<div class="panel"><h2>متوقفة مؤقتاً</h2><p>اللوحة مخفية حتى تعود.</p><button class="btn main" data-a="resume">${icon('play')} متابعة اللعب</button></div>`;
    this.sheet(st, cfg);
    this.say(ev, st, seats, playing);
    if (ev) this.effects(ev);
    this.tickTimer();
  }

  sheet(st, cfg) {
    const league = !!this.s.msg?.league, end = league && st.phase === 'matchEnd';
    const show = st.phase === 'roundEnd' || end;
    this.el.sheet.hidden = !show;
    if (!show) return;
    const extra = !end && st.round + 1 >= cfg.rounds;
    const [x, y] = st.totals, won = end && (x === y ? 'تعادل' : `فاز ${esc(this.s.seats[x > y ? 0 : 1].name)}`);
    this.el.sheet.innerHTML = `<div class="panel"><h2>${won || (extra ? 'تعادل، جولة حاسمة' : `انتهت الجولة ${st.round + 1}`)}</h2>
      <ul class="mini">${st.roundScores.map((v, i) => `<li class="s${this.sym(i)}">${glyph(this.sym(i))}<span>${esc(this.s.seats[i].name)}</span><b>${end ? st.totals[i] : '+' + v}</b><small>${end ? '' : `المجموع ${st.totals[i]}`}</small></li>`).join('')}</ul>
      ${end ? '' : this.s.online ? '<p class="next-in"></p>' : '<button class="btn main" data-a="next-round">الجولة التالية</button>'}</div>`;
  }

  say(ev, st, seats, playing) {
    const name = (i) => seats[i].name;
    let t = '';
    if (ev?.type === 'place' && ev.points) {
      const kinds = ev.lines.map((l) => LINE[l.length]).join(' + ');
      t = `${name(ev.player)}: ${kinds} \u2066+${ev.points}\u2069`;
    } else if (ev?.type === 'skip') {
      t = ev.warn ? `انتبه يا ${name(ev.player)}، انتهى وقتك ثلاث مرات متتالية` : `انتهى وقت ${name(ev.player)}، انتقل الدور`;
    } else if (ev?.type === 'undo') t = 'تم التراجع';
    else if (playing) t = this.you === st.turn ? 'دورك الآن' : `دور ${name(st.turn)}`;
    this.el.status.textContent = t;
  }

  effects(ev) {
    if (ev.type === 'skip') return sfx('skip');
    if (ev.type !== 'place') return;
    sfx('pop');
    if (!ev.points) return;
    if (ev.fives) sfx('five');
    else if (ev.lines.length > 1) sfx('multi', ev.lines.length);
    else sfx(ev.lines[0].length >= 4 ? 'four' : 'three');
    const cell = this.cells[ev.cell], f = document.createElement('span');
    f.className = 'plus'; f.textContent = '+' + ev.points;
    cell.append(f); setTimeout(() => f.remove(), 1200);
    for (const i of new Set(ev.lines.flatMap((l) => l.cells))) {
      this.cells[i].classList.add('hit'); setTimeout(() => this.cells[i].classList.remove('hit'), 900);
    }
    if (ev.fives) {
      this.el.five.className = 'five s' + this.sym(ev.player);
      this.el.five.hidden = false;
      document.body.classList.add('shake');
      clearTimeout(this.fx);
      this.fx = setTimeout(() => { this.el.five.hidden = true; document.body.classList.remove('shake'); }, 1700);
    }
  }

  tickTimer() {
    const playing = this.s.state.phase === 'play', ms = this.s.remaining(), secs = Math.ceil(ms / 1000);
    this.el.timer.classList.toggle('idle', !playing);
    this.el.timer.classList.toggle('low', playing && secs <= 10);
    this.el.arc.style.strokeDashoffset = RING * (1 - Math.min(1, ms / TURN_MS));
    this.el.secs.textContent = playing ? secs : '';
    if (playing && !this.s.paused && secs <= 10 && secs > 0 && secs !== this.lastSec) sfx(secs % 2 ? 'tock' : 'tick');
    this.lastSec = secs;
    const nx = this.root.querySelector('.next-in');
    if (nx) nx.textContent = `الجولة التالية بعد ${Math.ceil((this.s.nextIn?.() ?? 0) / 1000)} ثوانٍ`;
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
  remaining() { return this.state.phase === 'play' ? this.since(this.msg.left) : 0; }
  nextIn() { return this.since(this.msg.nextIn); }
  rematchIn() { return this.since(this.msg.rematchIn); }
  waveIn() { return this.since(this.msg.waveIn); }
  startIn() { return this.since(this.msg.startIn); }
  isHumanTurn() { const m = this.msg; return m.phase === 'play' && this.state.phase === 'play' && m.you >= 0 && this.state.turn === m.you && !m.seats[m.you].away; }
  place(cell) { if (this.isHumanTurn() && this.state.board[cell] === null) this.net.send({ t: 'place', cell }); }
  canUndo() { return false; }
}

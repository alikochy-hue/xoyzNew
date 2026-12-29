// جلسة مباراة: تربط المحرك بالمؤقت والروبوت والتراجع والإيقاف. بلا واجهة، والساعة قابلة للاستبدال في الاختبار.
import * as E from './engine.js';
import { chooseMove } from './ai.js';

export const realClock = {
  now: () => Date.now(),
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (id) => clearTimeout(id),
};

export class Session {
  // seats: [{ name, bot: 0..4, sym }]
  constructor({ cfg, seats, online = false, onChange = () => {}, clock = realClock, rng = Math.random, turnMs = E.TURN_MS, aiDelay = 600, saved = null }) {
    Object.assign(this, { cfg, seats, online, onChange, clock, rng, turnMs, aiDelay });
    this.state = saved?.state ?? E.createMatch(cfg);
    this.history = saved?.history ?? [];
    this.left = saved?.left ?? turnMs;
    this.paused = false;
    this.dead = false;
  }

  start() { this.#arm(this.left); this.onChange({ type: 'start' }); }

  remaining() {
    if (this.state.phase !== 'play') return 0;
    return this.paused ? this.left : Math.max(0, this.deadline - this.clock.now());
  }

  // نقطة وحيدة لجدولة كل المؤقتات، فلا يضيع دور الروبوت ولا يتكرر.
  #arm(ms = this.turnMs) {
    this.#disarm();
    if (this.dead || this.paused || this.state.phase !== 'play') return;
    this.deadline = this.clock.now() + ms;
    this.turnTimer = this.clock.set(() => this.#expire(), ms);
    const level = this.seats[this.state.turn].bot;
    if (level) {
      this.aiTimer = this.clock.set(
        () => this.#play(chooseMove(this.state, level, this.rng)),
        Math.min(this.aiDelay, ms / 2),
      );
    }
  }

  #disarm() { this.clock.clear(this.turnTimer); this.clock.clear(this.aiTimer); }

  #commit(result) {
    if (!result) return false;
    if (!this.online) this.history.push(this.state);
    this.state = result.state;
    if (this.paused) this.left = this.turnMs;
    this.#arm();
    this.onChange(result.event);
    return true;
  }

  #play(cell) { return this.#commit(E.place(this.state, cell)); }

  #expire() {
    const r = E.skip(this.state);
    if (r && !this.online && r.event.idle >= 3) {
      r.event.warn = true;
      r.state = E.clearIdle(r.state, r.event.player);
    }
    this.#commit(r);
  }

  isHumanTurn(seat = this.state.turn) {
    return this.state.phase === 'play' && !this.paused && !this.dead
      && seat === this.state.turn && !this.seats[seat]?.bot;
  }

  place(cell, seat = this.state.turn) {
    return this.isHumanTurn(seat) ? this.#play(cell) : false;
  }

  pause() {
    if (this.online || this.paused || this.state.phase !== 'play') return false;
    this.left = this.remaining();
    this.paused = true;
    this.#disarm();
    this.onChange({ type: 'pause' });
    return true;
  }

  resume() {
    if (!this.paused) return false;
    this.paused = false;
    this.#arm(this.left);
    this.onChange({ type: 'resume' });
    return true;
  }

  // توقف المباراة أونلاين حتى يعود الغائب. الخادم وحده يقرر، ولا يضيع شيء من وقت الدور.
  freeze() {
    if (this.paused || this.dead) return;
    this.left = this.remaining() || this.turnMs;
    this.paused = true;
    this.#disarm();
  }
  thaw() {
    if (!this.paused) return;
    this.paused = false;
    this.#arm(this.left);
  }

  #undoIndex() {
    if (this.online || this.state.phase === 'matchEnd') return -1;
    for (let i = this.history.length - 1; i >= 0; i--) {
      const s = this.history[i];
      if (s.phase === 'play' && !this.seats[s.turn].bot) return i;
    }
    return -1;
  }

  canUndo() { return !this.paused && this.#undoIndex() >= 0; }

  // يعود إلى آخر دور كان فيه القرار لإنسان، فلا يعيد الروبوت لعب حركته فوراً.
  undo() {
    if (!this.canUndo()) return false;
    const i = this.#undoIndex();
    this.state = this.history[i];
    this.history.length = i;
    this.#arm();
    this.onChange({ type: 'undo' });
    return true;
  }

  nextRound() {
    const state = E.nextRound(this.state);
    return this.#commit(state && { state, event: { type: 'round' } });
  }

  restartRound() {
    this.history = this.history.filter((s) => s.round < this.state.round);
    this.#reset(E.restartRound(this.state));
  }

  restartMatch() { this.history = []; this.#reset(E.createMatch(this.cfg)); }

  #reset(state) {
    this.state = state;
    this.paused = false;
    this.#arm();
    this.onChange({ type: 'restart' });
  }

  // استبدال لاعب بروبوت أو إعادته، دون منح وقت إضافي.
  setBot(seat, level) {
    const left = this.remaining();
    this.seats[seat].bot = level;
    this.state = E.clearIdle(this.state, seat);
    if (this.state.phase === 'play' && this.state.turn === seat) this.#arm(left || this.turnMs);
    this.onChange({ type: 'seat', player: seat });
  }

  save() {
    return { cfg: this.cfg, seats: this.seats, state: this.state, history: this.history, left: this.remaining() || this.turnMs };
  }

  destroy() { this.dead = true; this.#disarm(); }
}

// مباراة بين روبوتين تُحسم فوراً دون انتظار.
export function simulate(cfg, levels, rng = Math.random) {
  let s = E.createMatch(cfg);
  while (s.phase !== 'matchEnd')
    s = s.phase === 'roundEnd' ? E.nextRound(s) : E.place(s, chooseMove(s, levels[s.turn], rng)).state;
  return s;
}

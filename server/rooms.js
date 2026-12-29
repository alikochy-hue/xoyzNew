// الغرف واللاعبون. الخادم هو الحَكَم: يتحقق من كل حركة ويشغّل المؤقت والروبوت.
// لا يستورد شيئاً من Node، ليعمل الملف نفسه لاحقاً داخل الهاتف في اللعب القريب بلا إنترنت (docs/nearby.md).
import { MODES, LEAGUE_MODES, SYMBOLS, results } from '../public/play/shared/engine.js';
import { Session, realClock, simulate } from '../public/play/shared/session.js';
import * as League from '../public/play/shared/league.js';
import { QUICK } from '../public/play/shared/chat.js';
import { dress, isTheme, inTheme } from '../public/play/shared/themes.js';
import { tally, clean, sum } from '../public/play/shared/stats.js';
import { goodName, loginEmail, newRecovery, goodRecovery, recoveryHash, MIN_PASS, MAX_PASS } from '../public/play/shared/login.js';

export const T = {
  lobbyGrace: 45_000,   // مهلة عودة المنقطع في غرفة الانتظار
  playGrace: 30_000,    // غرف عامة: بعدها يلعب روبوت مكان الغائب حتى يعود
  wait: 300_000,        // غرف الأصدقاء: تتوقف المباراة وتنتظر الغائب، ثم روبوت مكانه حتى يعود
  rankedGrace: 90_000,  // التصنيف: يخسر من يغيب أطول من هذا
  held: 1_800_000,      // غاب الجميع أثناء اللعب: تبقى المباراة كما هي هذه المدة
  save: 2_000,          // حفظ الغرف التي تغيرت، فلا تضيع إن أُعيد تشغيل الخادم
  nextRound: 7_000,
  rematch: 15_000,
  autoStart: 4_000,     // المباراة العشوائية بعد اكتمال اللاعبين
  emptyRoom: 180_000,
  hold: 4_000,          // عرض نتيجة مباراة الدوري قبل الانتقال
  wave: 9_000,          // عرض الترتيب قبل المباراتين التاليتين
  leagueEnd: 90_000,
  pairing: 1_500,       // فترة فحص طابور التصنيف
};
const MAX_IDLE = 3, SUB_LEVEL = 3, MAX_SPECTATORS = 20, MAX_LISTED = 30;
export const ROOM_MODES = { ...MODES, league3: { players: 3, teams: false }, league: { players: 4, teams: false } };
const isLeague = (mode) => mode.startsWith('league');

export const cleanName = (v) =>
  String(v ?? '').replace(/[\p{Cc}\p{Cf}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'لاعب';
const isTag = (s) => /^[1-9]\d{7}$/.test(s);
const goodPass = (s) => typeof s === 'string' && s.length >= MIN_PASS && s.length <= MAX_PASS;
// نص رسالة: سطر واحد بلا رموز تحكم أو تقليب اتجاه. الوصلة الصفرية تبقى لأن الفارسية تحتاجها.
export const cleanText = (v) => [...String(v ?? '').replace(/[\p{Cc}\u2028-\u202e\u2066-\u2069]+/gu, ' ').trim()].slice(0, 300).join('').toWellFormed();
const here = (p) => !!p?.online && !p.out; // حاضر في غرفته الآن
const newId = (n = 9) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_');
const newCode = () => String(10000 + crypto.getRandomValues(new Uint32Array(1))[0] % 90000);
const emptySeat = () => ({ p: null, bot: 0, away: false, name: '', em: null });

export class Lobby {
  // store: { put(code, data), delete(code) } لحفظ الغرف خارج الذاكرة، اختياري
  constructor({ clock = realClock, maxRooms = 500, db = null, store = null, log = console.error, ...opts } = {}) {
    Object.assign(this, { clock, maxRooms, db, store, log, opts });
    this.dirty = new Set();
    this.rooms = new Map();
    this.players = new Map(); // token -> player
    this.queue = [];          // طابور التصنيف: { p, since }
    this.signups = [];        // الحسابات المنشأة في الساعة الأخيرة: { ip, at }
    this.recovers = [];       // محاولات استرجاع كلمة السر في الساعة الأخيرة: { ip, at }
  }

  // ---------- حفظ الغرف ----------
  touch(code) {
    if (!this.store) return;
    this.dirty.add(code);
    this.saveTimer ??= this.clock.set(() => {
      this.saveTimer = null;
      const codes = [...this.dirty]; this.dirty.clear();
      for (const c of codes) {
        const data = this.rooms.get(c)?.pack();
        Promise.resolve(data ? this.store.put(c, data) : this.store.delete(c)).catch((e) => this.log('store', e.message));
      }
    }, T.save);
  }
  restore(list) {
    for (const d of list) {
      try { if (this.clock.now() - d.at < T.held && !this.rooms.has(d.code)) { Room.unpack(this, d); continue; } } catch (e) { this.log('restore', e.message); }
      this.touch(d.code);
    }
  }
  // مكان لغرفة جديدة: عند الامتلاء تُغلق أقدم غرفة ليس فيها أحد.
  makeRoom() {
    if (this.rooms.size < this.maxRooms) return true;
    const idle = [...this.rooms.values()].find((r) => !r.people().some(here));
    idle?.close();
    return !!idle;
  }

  // مباراة خرج منها اللاعب وما زال مقعده محفوظاً: يختار أن يكملها أو يلغيها.
  // busy: طلب شيئاً آخر قبل أن يختار.
  offer(p, busy = false) { p.send?.({ t: 'held', busy, game: p.out && p.room?.phase === 'play' ? p.room.view(p) : null }); }

  // ask: فُتحت اللعبة من جديد، فلا يعود إلى مباراته قبل أن يختار.
  connect(token, name, send, ask = false) {
    let p = typeof token === 'string' ? this.players.get(token) : null;
    if (!p) {
      p = { token: newId(18), id: newId(), room: null, user: null, out: false };
      this.players.set(p.token, p);
    }
    const old = p.send;
    p.name = cleanName(name);
    p.send = send;
    p.online = true;
    old?.(null); // جلسة أحدث حلت محل القديمة
    send({ t: 'welcome', token: p.token });
    if (p.user) send({ t: 'me', me: p.user });
    if (ask && p.room?.phase === 'play' && p.room.seatOf(p) >= 0) { p.out = true; p.room.settle(); }
    else if (!p.out || !ask) p.room?.returned(p);
    if (ask) this.offer(p);
    return p;
  }

  disconnect(p, send) {
    if (p.send !== send) return;
    p.online = false; p.send = null;
    this.unqueue(p);
    if (p.room) p.room.lost(p); else this.players.delete(p.token);
  }

  handle(p, m) {
    const fail = (code) => p.send?.({ t: 'error', code });
    if (p.out && ['create', 'quick', 'join', 'ranked', 'invite'].includes(m?.t)) {
      if (p.room?.phase === 'play') return this.offer(p, true);
      p.room?.leave(p);
    }
    switch (m?.t) {
      case 'out': p.room?.out(p); return;
      case 'resume': if (p.room?.phase === 'play') p.room.returned(p); else this.offer(p); return;
      case 'name':
        p.name = cleanName(m.name); p.room?.renamed(p);
        if (p.user && p.user.name !== p.name) { p.user.name = p.name; this.ask(p, (db) => db.rename(p.user.id, p.name)); }
        return;
      case 'create': case 'quick': {
        if (!Object.hasOwn(ROOM_MODES, m.mode) || (m.t === 'quick' && isLeague(m.mode))) return fail('bad');
        this.unqueue(p);
        p.room?.leave(p);
        let room = m.t === 'quick' && [...this.rooms.values()].find((r) => r.public && r.mode === m.mode && r.phase === 'lobby' && r.freeSeat() >= 0);
        if (!room) {
          if (!this.makeRoom()) return fail('busy');
          room = new Room(this, m.mode, m.t === 'quick');
          if (m.t === 'create') { if (isTheme(m.theme)) room.theme = m.theme; room.listed = m.open === true; }
        }
        return void room.join(p);
      }
      case 'join': {
        const room = this.rooms.get(String(m.code));
        if (!room || (room.ranked && room !== p.room)) { fail('noroom'); return 'miss'; }
        if (room === p.room) return room.sync();
        if (room.full(p)) return fail('full');
        this.unqueue(p);
        p.room?.leave(p);
        return void room.join(p);
      }
      case 'rooms': return p.send?.({ t: 'rooms', list: this.listed() });
      case 'leave': this.unqueue(p); p.room?.leave(p); p.send?.({ t: 'left' }); return;

      case 'auth': return this.ask(p, async (db) => {
        const uid = await db.verify(m.jwt);
        if (!uid) return p.send?.({ t: 'me', me: null, expired: true });
        p.user = await db.login(uid, p.name);
        if (p.name !== p.user.name) { p.name = p.user.name; p.room?.renamed(p); }
        p.send?.({ t: 'me', me: p.user });
      });
      case 'signup': return this.ask(p, async (db) => {
        const reply = (code) => p.send?.({ t: 'signup', code });
        if (!goodName(m.name) || !goodPass(m.pass)) return reply('bad');
        const now = this.clock.now(); // حد لإنشاء الحسابات من شبكة واحدة ومن الجميع
        this.signups = this.signups.filter((x) => now - x.at < 3_600_000);
        if (this.signups.length >= 200 || this.signups.filter((x) => x.ip === p.ip).length >= 10) return reply('slow');
        const mark = { ip: p.ip, at: now };
        this.signups.push(mark); // قبل الانتظار، فلا تتجاوز الحدَّ طلبات متزامنة
        let code;
        try { code = await db.signup(await loginEmail(m.name), m.pass); }
        finally { if (code !== 'ok') this.signups = this.signups.filter((x) => x !== mark); }
        reply(code);
      });
      case 'recovery': return this.ask(p, async (db) => { // رمز استرجاع جديد، ويبطل ما قبله
        if (!p.user) return fail('login');
        const code = newRecovery();
        if (!await db.setRecovery(p.user.id, await recoveryHash(code))) return fail('bad');
        p.user = { ...p.user, recovery: true };
        p.send?.({ t: 'me', me: p.user });
        p.send?.({ t: 'recovery', code });
      });
      case 'recover': return this.ask(p, async (db) => {
        const reply = (code) => p.send?.({ t: 'recover', code });
        if (!goodName(m.name) || !goodPass(m.pass) || !goodRecovery(m.code)) return reply('bad');
        const now = this.clock.now();
        this.recovers = this.recovers.filter((x) => now - x.at < 3_600_000);
        if (this.recovers.length >= 300 || this.recovers.filter((x) => x.ip === p.ip).length >= 15) return reply('slow');
        this.recovers.push({ ip: p.ip, at: now });
        reply(await db.recover(await loginEmail(m.name), await recoveryHash(m.code), m.pass));
      });
      case 'signout': this.unqueue(p); p.user = null; p.send?.({ t: 'me', me: null }); return;
      case 'delete-account': return this.ask(p, async (db) => {
        if (!p.user || m.tag !== p.user.tag) return;
        await db.remove(p.user.id);
        for (const q of this.players.values()) if (q.user?.id === p.user?.id && q !== p) { q.user = null; q.send?.({ t: 'me', me: null }); }
        p.user = null; p.send?.({ t: 'me', me: null, deleted: true });
      });
      // أرقام اللعب على جهاز اللاعب بلا خادم. مجاميع لا فروق، فإعادة إرسالها لا تضاعفها.
      case 'sync': return this.ask(p, async (db) => {
        const stats = clean(m.stats);
        if (!p.user) return fail('login');
        if (!stats || !/^[A-Za-z0-9]{8}$/.test(m.device)) return fail('bad');
        p.user = await db.sync(p.user.id, m.device, stats) ?? p.user;
        p.send?.({ t: 'me', me: p.user, synced: m.n });
      });
      case 'top': return this.ask(p, async (db) => {
        if (!this.topAt || this.clock.now() - this.topAt > 15_000) { this.top = await db.top(); this.topAt = this.clock.now(); }
        if (p.user) { p.user = await db.me(p.user.id) ?? p.user; p.send?.({ t: 'me', me: p.user }); }
        p.send?.({ t: 'top', list: this.top });
      });
      case 'ranked': {
        if (!this.db) return fail('nodb');
        if (!p.user) return fail('login');
        p.room?.leave(p);
        if (this.queue.some((q) => q.p.user.id === p.user.id)) this.queue = this.queue.filter((q) => q.p.user.id !== p.user.id);
        this.queue.push({ p, since: this.clock.now() });
        p.send?.({ t: 'queue', waiting: true });
        return this.pair();
      }
      case 'unranked': this.unqueue(p); p.send?.({ t: 'queue', waiting: false }); return;

      case 'friends': return this.ask(p, async (db) => { // seen: محادثة خرج منها للتو، تُعد مقروءة قبل القائمة
        if (p.user && typeof m.seen === 'string' && isTag(m.seen)) await db.seen(p.user.id, m.seen);
        return this.sendFriends(p);
      });
      case 'befriend': return this.withTag(p, m, async (db) => {
        if (!await db.befriend(p.user.id, m.tag)) return fail('notag');
        const f = (await this.sendFriends(p)).find((x) => x.tag === m.tag), there = f ? this.devices(f.id) : [];
        if (!there.length) return;
        const list = await db.friends(f.id), back = list.find((x) => x.tag === p.user?.tag);
        if (!back || back.blocked) return;
        for (const q of there) { this.showFriends(q, list); q.send?.({ t: 'asked', name: p.name, pals: back.mine }); }
      });
      case 'unfriend': return this.withTag(p, m, async (db) => { await db.unfriend(p.user.id, m.tag); return this.sendFriends(p); });
      case 'block': return this.withTag(p, m, async (db) => { await db.block(p.user.id, m.tag, m.on === true); return this.sendFriends(p); });
      case 'find': return this.withTag(p, m, async (db) => {
        const who = await db.find(p.user.id, m.tag);
        return who ? p.send?.({ t: 'player', player: this.seenBy(who) }) : fail('notag');
      });
      case 'talk': return this.withTag(p, m, async (db) => {
        const { id } = p.user, r = await db.talk(id, m.tag);
        if (!r) return fail('notag');
        p.send?.({ t: 'talk', player: this.seenBy(r.player), list: r.list });
        this.unread(id, r.unread);
      }, 'chats');
      case 'seen': return this.withTag(p, m, async (db) => { const { id } = p.user; this.unread(id, await db.seen(id, m.tag)); }, 'chats');
      case 'dm': {
        const text = cleanText(m.text);
        return text ? this.withTag(p, m, (db) => this.deliver(p, db, m.tag, text, null), 'chats') : undefined;
      }
      case 'invite': return this.withTag(p, m, (db) => {
        if (!p.room || p.room.ranked || this.clock.now() - (p.inviteAt ?? -1e9) < 2000) return;
        p.inviteAt = this.clock.now();
        return this.deliver(p, db, m.tag, '', p.room.code);
      });
      default: return p.room?.handle(p, m, fail);
    }
  }

  // الغرف العامة التي فيها مقعد، الأحدث أولاً.
  listed() {
    return [...this.rooms.values()].filter((r) => (r.listed || r.public) && r.phase === 'lobby' && here(r.host) && r.freeSeat() >= 0)
      .reverse().slice(0, MAX_LISTED)
      .map((r) => ({ code: r.code, host: r.host.name, mode: r.mode, theme: r.theme, taken: r.seats.filter((s) => s.p || s.bot).length, seats: r.seats.length }));
  }

  // كل نداءات قاعدة البيانات تمر من هنا: حد 20 في الدقيقة لكل لاعب، وللرسائل 40، والخطأ لا يُسقط اللعب.
  async ask(p, fn, kind = 'calls') {
    const now = this.clock.now();
    if (!this.db) return p.send?.({ t: 'error', code: 'nodb' });
    p[kind] = (p[kind] ?? []).filter((t) => now - t < 60_000);
    if (p[kind].length >= (kind === 'chats' ? 40 : 20)) return p.send?.({ t: 'error', code: 'slow' });
    p[kind].push(now);
    try { return await fn(this.db); }
    catch (e) { this.log('db', e.message); p.send?.({ t: 'error', code: 'dbfail' }); }
  }

  devices(uid) { return [...this.players.values()].filter((q) => q.online && q.user?.id === uid); }

  // طلب من لاعب دخل حسابه بشأن لاعب آخر يعرف معرّفه.
  withTag(p, m, fn, kind) {
    return this.ask(p, (db) => {
      if (!p.user) return p.send?.({ t: 'error', code: 'login' });
      if (typeof m.tag !== 'string' || !isTag(m.tag)) return p.send?.({ t: 'error', code: 'notag' });
      return fn(db);
    }, kind);
  }

  // ما يصل المتصفح عن لاعب آخر: بلا رقم حسابه الداخلي، ولا يظهر اتصاله إلا لصديق.
  seenBy({ id, ...f }) { return { ...f, on: !!(f.mine && f.back) && this.devices(id).length > 0 }; }
  showFriends(p, list) {
    p.send?.({ t: 'friends', list: list.map((f) => this.seenBy(f)) });
    this.unread(p.user.id, list.reduce((n, f) => n + (f.blocked ? 0 : f.unread + (f.back && !f.mine ? 1 : 0)), 0));
  }
  async sendFriends(p) {
    if (!p.user) { p.send?.({ t: 'error', code: 'login' }); return []; }
    const list = await this.db.friends(p.user.id);
    if (p.user) this.showFriends(p, list);
    return list;
  }
  unread(uid, n) { for (const q of this.devices(uid)) { q.user = { ...q.user, unread: n }; q.send({ t: 'unread', n }); } }

  // يحفظ الرسالة أو الدعوة، ثم يوصلها فوراً إلى أجهزة الطرفين المتصلة.
  async deliver(p, db, tag, text, code) {
    const from = p.user, room = p.room, r = await db.send(from.id, tag, text, code);
    if (r.code !== 'ok') return p.send?.({ t: 'error', code: r.code });
    const there = this.devices(r.to);
    for (const q of this.devices(from.id)) q.send({ t: 'dm', tag, msg: { ...r.msg, mine: true } });
    for (const q of there) {
      q.send({ t: 'dm', tag: from.tag, name: from.name, msg: { ...r.msg, mine: false } });
      if (code && q.room !== room) q.send({ t: 'invite', from: from.name, tag: from.tag, code });
    }
    this.unread(r.to, r.unread);
    if (code) p.send?.({ t: 'invited', name: r.name, on: r.pals ? there.length > 0 : null });
  }

  // ---------- التصنيف ----------
  unqueue(p) { this.queue = this.queue.filter((q) => q.p !== p); }

  // أقرب خصمين في Payag. يتسع الفارق المقبول مع الانتظار، وبعد 30 ثانية يُقبل أي خصم.
  pair() {
    const now = this.clock.now();
    const reach = (q) => { const s = (now - q.since) / 1000; return s >= 30 ? Infinity : 8 + s * 2; };
    for (;;) {
      const list = [...this.queue].sort((a, b) => a.p.user.payag - b.p.user.payag);
      let best = null;
      for (let i = 1; i < list.length; i++) {
        const gap = list[i].p.user.payag - list[i - 1].p.user.payag;
        if (gap <= Math.max(reach(list[i]), reach(list[i - 1])) && (!best || gap < best.gap)) best = { gap, two: [list[i - 1], list[i]] };
      }
      if (!best) break;
      const two = best.two.sort((a, b) => a.since - b.since).map((q) => q.p);
      two.forEach((p) => this.unqueue(p));
      new Room(this, '2', true, two);
    }
    this.clock.clear(this.pairTimer);
    this.pairTimer = this.queue.length ? this.clock.set(() => this.pair(), T.pairing) : null;
  }

  // الحفظ آمن للإعادة لأن رقم المباراة فريد في القاعدة.
  async save(players, run, tries = 0) {
    try {
      await run(this.db);
      for (const p of players) {
        if (!p.user) continue;
        p.user = await this.db.me(p.user.id) ?? p.user;
        p.send?.({ t: 'me', me: p.user });
      }
    } catch (e) {
      this.log('save', e.message);
      if (tries < 4) this.clock.set(() => this.save(players, run, tries + 1), 2000 * 3 ** tries);
      else players.forEach((p) => p.send?.({ t: 'error', code: 'notsaved' }));
    }
  }
}

export class Room {
  // tables: المباريات الجارية. واحدة عادةً، واثنتان معاً في دور مجموعات الدوري.
  // كل طاولة: { mid, session, seats: [أرقام مقاعد الغرفة], type, index, seq, done }
  constructor(lobby, mode, isPublic, ranked = null) {
    do this.code = newCode(); while (lobby.rooms.has(this.code));
    lobby.rooms.set(this.code, this);
    Object.assign(this, { lobby, clock: lobby.clock, mode, public: isPublic, listed: false, theme: 'classic', ranked: !!ranked, phase: 'lobby', seats: [], spectators: new Set(), tables: [], league: null, forfeit: null, votes: new Set(), timers: {}, host: null });
    this.resize(mode);
    if (ranked) {
      ranked.forEach((p, i) => { p.room = this; this.seats[i] = { ...emptySeat(), p, name: p.name }; });
      this.uids = ranked.map((p) => p.user.id);
      this.host = ranked[0];
      this.dress();
      this.begin();
    }
  }

  resize(mode) {
    this.mode = mode;
    const keep = this.seats.filter((s) => s.p || s.bot);
    this.seats = Array.from({ length: ROOM_MODES[mode].players }, (_, i) => keep[i] ?? emptySeat());
  }

  // رمز لكل مقعد مشغول. المقاعد الفارغة تأخذ رمزها حين تُشغل.
  dress() {
    const taken = this.seats.map((s, i) => (s.p || s.bot || this.theme === 'classic' ? i : -1)).filter((i) => i >= 0);
    const ems = dress(this.theme, taken.map((i) => this.seats[i].em));
    this.seats.forEach((s) => (s.em = null));
    taken.forEach((i, k) => (this.seats[i].em = ems[k]));
  }

  after(key, ms, fn) { this.cancel(key); this.timers[key] = { id: this.clock.set(() => { delete this.timers[key]; fn(); }, ms), at: this.clock.now() + ms }; }
  cancel(key) { if (this.timers[key]) { this.clock.clear(this.timers[key].id); delete this.timers[key]; } }
  leftOf(key) { return this.timers[key] ? Math.max(0, this.timers[key].at - this.clock.now()) : null; }

  seatOf(p) { return this.seats.findIndex((s) => s.p === p); }
  freeSeat() { return this.seats.findIndex((s) => !s.p && !s.bot); }
  people() { return [...this.seats.map((s) => s.p).filter(Boolean), ...this.spectators]; }
  full(p) { return !(this.phase === 'lobby' && this.freeSeat() >= 0) && this.spectators.size >= MAX_SPECTATORS && p.room !== this; }
  tableOf(seat) { return this.tables.find((t) => t.seats.includes(seat)); }

  join(p) {
    p.room = this;
    const i = this.phase === 'lobby' ? this.freeSeat() : -1;
    if (i >= 0) this.seats[i] = { ...emptySeat(), p, name: p.name };
    else this.spectators.add(p);
    this.settle();
  }

  // بعد أي تغيّر في الأشخاص: المضيف، البدء التلقائي، إغلاق الغرفة الفارغة، ثم البث.
  settle() {
    const people = this.people();
    if (!people.length) return this.close();
    const seated = this.seats.map((s) => s.p).filter(Boolean);
    if (!seated.includes(this.host) || !here(this.host))
      this.host = seated.find(here) ?? (seated.includes(this.host) ? this.host : seated[0] ?? null);
    if (people.some(here)) this.cancel('empty');
    else if (!this.timers.empty) this.after('empty', this.phase === 'play' ? T.held : T.emptyRoom, () => this.close());
    if (this.phase === 'lobby') this.dress();
    if (this.public && this.phase === 'lobby' && this.freeSeat() < 0) {
      if (!this.timers.auto) this.after('auto', T.autoStart, () => this.begin());
    } else this.cancel('auto');
    this.sync();
  }

  clearTables() { this.tables.forEach((t) => t.session.destroy()); this.tables = []; }

  close() {
    this.clearTables();
    Object.keys(this.timers).forEach((k) => this.cancel(k));
    this.lobby.rooms.delete(this.code);
    this.lobby.touch(this.code);
    for (const p of this.people()) {
      p.room = null; p.out = false;
      p.send?.({ t: 'left' });
      if (!p.online) this.lobby.players.delete(p.token);
    }
  }

  // اسم المقعد في الغرفة وفي مباراته وفي جدول الدوري
  setName(i, name) {
    this.seats[i].name = name;
    const t = this.tableOf(i);
    if (t) t.session.seats[t.seats.indexOf(i)].name = name;
    if (this.league) this.league = { ...this.league, players: this.league.players.map((x, k) => (k === i ? { ...x, name } : x)) };
  }
  setBot(i, level) {
    const t = this.tableOf(i);
    if (t && !t.done) t.session.setBot(t.seats.indexOf(i), level); else this.sync();
  }

  renamed(p) {
    const i = this.seatOf(p);
    if (i < 0) return;
    this.setName(i, p.name);
    this.sync();
  }

  lost(p) {
    if (this.spectators.has(p)) return this.leave(p);
    const key = 'gone:' + p.id;
    if (this.phase === 'lobby') this.after(key, T.lobbyGrace, () => this.leave(p));
    this.settle();
  }

  // خرج من المباراة ليكملها لاحقاً. مقعده وأهدافه محفوظة كما لو انقطع اتصاله.
  out(p) {
    if (this.phase !== 'play' || this.seatOf(p) < 0) { this.leave(p); p.send?.({ t: 'left' }); return; }
    p.out = true;
    this.settle();
  }

  // قبل كل بث: من غاب يُنتظر أو يحل محله روبوت، والمباراة تتوقف ما دام أحد لاعبيها منتظَراً أو غاب الجميع.
  get waits() { return !this.public && !this.listed && !this.ranked; }
  missing(i) { const s = this.seats[i]; return !!s.p && !here(s.p) && !s.away; }
  attend() {
    if (this.phase !== 'play') return;
    const any = this.seats.some((s) => here(s.p));
    this.seats.forEach((s, i) => {
      if (!s.p) return;
      const key = 'gone:' + s.p.id, { p } = s;
      if (!this.missing(i) || !(any || this.ranked)) this.cancel(key);
      else if (!this.timers[key]) this.after(key, this.ranked ? T.rankedGrace : this.waits ? T.wait : T.playGrace, () => this.substitute(p));
    });
    for (const t of this.tables) {
      if (t.done) continue;
      t.frozen = !this.ranked && (!any || (this.waits && t.seats.some((i) => this.missing(i))));
      if (t.frozen) t.session.freeze(); else t.session.thaw();
    }
  }

  returned(p) {
    p.out = false;
    this.cancel('gone:' + p.id);
    this.renamed(p);
    this.back(p);
    this.settle();
  }

  substitute(p) {
    const i = this.seatOf(p);
    if (i < 0 || this.phase !== 'play' || this.seats[i].away) return;
    if (this.ranked) return this.giveUp(i);
    this.seats[i].away = true;
    this.setBot(i, SUB_LEVEL);
  }

  back(p) {
    const i = this.seatOf(p);
    if (i < 0 || !this.seats[i].away) return;
    this.seats[i].away = false;
    if (this.phase === 'play') this.setBot(i, 0);
  }

  leave(p) {
    p.out = false;
    this.cancel('gone:' + p.id);
    const i = this.seatOf(p);
    if (i >= 0 && this.phase === 'play') { if (this.ranked) this.giveUp(i); else this.walkout(i); }
    p.room = null;
    this.spectators.delete(p);
    if (i >= 0) {
      if (this.phase === 'play') {
        const s = this.seats[i];
        s.p = null; s.bot = SUB_LEVEL; s.away = false;
        this.setName(i, 'روبوت ' + (i + 1));
        if (this.seats.some((x) => x.p)) this.setBot(i, SUB_LEVEL);
        else this.toLobby();
      } else {
        this.seats[i] = { ...emptySeat(), em: this.seats[i].em, name: this.ranked ? this.seats[i].name : '' };
        if (this.phase === 'over' && !this.ranked && !isLeague(this.mode)) this.toLobby();
      }
    }
    if (!p.online) this.lobby.players.delete(p.token);
    this.settle();
  }

  // ---------- المباريات ----------
  begin() {
    if (this.phase === 'play' || this.freeSeat() >= 0) return;
    ['rematch', 'auto'].forEach((k) => this.cancel(k));
    this.votes.clear();
    this.clearTables();
    this.phase = 'play';
    if (isLeague(this.mode)) {
      this.league = League.createLeague(this.seats.map((s) => ({ name: s.name, em: s.em, bot: s.p ? 0 : s.bot })));
      this.wave();
    } else this.open(MODES[this.mode], this.seats.map((_, i) => i));
  }

  open(cfg, seats, extra = {}) {
    const table = { mid: newId(), seats, seq: 0, done: false, ...extra }, people = seats.filter((i) => this.seats[i].p).length;
    table.kind = cfg.classic ? 'classic' : this.ranked ? 'ranked' : isLeague(this.mode) ? 'league' : people < 2 ? 'bots' : this.public || this.listed ? 'public' : 'room';
    this.start(table, { cfg, seats: seats.map((i) => { const s = this.seats[i]; return { name: s.name, bot: s.p ? (s.away ? SUB_LEVEL : 0) : s.bot, sym: SYMBOLS[i], em: s.em }; }) });
    table.session.start();
  }
  start(table, game) {
    table.session = new Session({ ...game, online: true, clock: this.clock, ...this.lobby.opts, onChange: (e) => this.onGame(table, e) });
    this.tables.push(table);
  }

  onGame(table, e) {
    const { phase } = table.session.state;
    if (table.done) return;
    if (e.type === 'skip' && e.idle >= MAX_IDLE) {
      const p = this.seats[table.seats[e.player]].p;
      if (p) { this.substitute(p); if (table.done) return; }
    }
    if (phase === 'roundEnd' && !this.timers['next:' + table.mid]) this.after('next:' + table.mid, T.nextRound, () => table.session.nextRound());
    if (phase === 'matchEnd') { table.done = true; this.ended(table, e); }
    table.seq++;
    this.sync(table, e);
  }

  // سطر إحصاءات لكل حساب على الطاولة، يُحفظ برقم المباراة.
  rows(table, uids, quit = null) {
    const { state } = table.session;
    return uids.flatMap((uid, k) => (uid ? [{ uid, kind: table.kind, ...tally(state, k, { quit, payag: !table.type || table.type === 'group' }) }] : []));
  }
  keep(id, rows) {
    if (!this.lobby.db || !rows.length) return;
    const players = this.people().filter((p) => rows.some((r) => r.uid === p.user?.id));
    this.lobby.save(players, (db) => db.tally(id, rows));
  }
  // من يترك مباراة وفيها غيره من الناس تُحسب عليه خسارة، ويكمل روبوت مكانه.
  walkout(i) {
    const t = this.tableOf(i), uid = this.seats[i].p.user?.id;
    if (!uid || !t || t.done || t.seats.every((k) => k === i || !this.seats[k].p)) return;
    const k = t.seats.indexOf(i);
    this.keep(`${t.mid}:${k}`, this.rows(t, t.seats.map((x) => (x === i ? uid : null)), k));
  }

  ended(table) {
    if (!this.ranked) this.keep(table.mid, this.rows(table, table.seats.map((i) => this.seats[i].p?.user?.id)));
    if (isLeague(this.mode)) {
      this.league = League.record(this.league, table.session.state, table.index);
      return this.after('hold:' + table.mid, T.hold, () => {
        table.session.destroy();
        this.tables = this.tables.filter((t) => t !== table);
        if (!this.tables.length) {
          if (League.next(this.league).type === 'done') this.crown();
          else this.after('wave', T.wave, () => this.wave());
        }
        this.sync();
      });
    }
    this.phase = 'over';
    this.votes.clear();
    if (this.ranked) return this.settleRanked(table);
    this.after('rematch', T.rematch, () => { this.toLobby(); this.settle(); });
  }

  // مباراتا مجموعات معاً حين يكون اللاعبون أربعة، ثم الفاصلة والنهائي منفردين. مباريات الروبوتات تُحسم فوراً.
  wave() {
    while (!this.tables.length) {
      const list = League.wave(this.league);
      if (!list.length) { this.crown(); break; }
      const live = list.filter((m) => m.p.some((i) => this.seats[i].p));
      for (const m of list) if (!live.includes(m))
        this.league = League.record(this.league, simulate(LEAGUE_MODES[m.type], m.p.map((i) => this.seats[i].bot || SUB_LEVEL), this.lobby.opts.rng), m.index);
      for (const m of live) this.open(LEAGUE_MODES[m.type], m.p, { type: m.type, index: m.index });
    }
    this.sync();
  }

  crown() {
    this.phase = 'over';
    this.votes.clear();
    const a = League.awards(this.league);
    this.keep(newId(), this.seats.flatMap((s, i) => {
      const medals = { namdar: +a.namdar.includes(i), pahlawan: +a.pahlawan.includes(i) };
      return s.p?.user && medals.namdar + medals.pahlawan ? [{ uid: s.p.user.id, kind: 'league', ...sum(medals) }] : [];
    }));
    this.after('rematch', T.leagueEnd, () => { this.toLobby(); this.settle(); });
  }

  // الانسحاب من مباراة تصنيف خسارة مهما كانت النقاط.
  giveUp(i) {
    const table = this.tables[0];
    if (!table || table.done) return;
    this.forfeit = i;
    table.done = true;
    this.phase = 'over';
    table.session.destroy();
    this.settleRanked(table);
    this.sync();
  }

  settleRanked(table) {
    const { totals } = table.session.state, r = results(table.session.state);
    const win = this.forfeit !== null ? 2 - this.forfeit : r.draw ? 0 : r.winners[0] + 1;
    const row = { match_id: table.mid, a: this.uids[0], b: this.uids[1], sa: totals[0], sb: totals[1], win, quit: this.forfeit !== null }, rows = this.rows(table, this.uids, this.forfeit);
    this.lobby.save(this.seats.map((s) => s.p).filter(Boolean), async (db) => { await db.record(row); await db.tally(table.mid, rows); this.lobby.topAt = 0; });
    this.after('rematch', T.leagueEnd, () => this.close());
  }

  toLobby() {
    Object.keys(this.timers).filter((k) => /^(rematch|wave|next:|hold:)/.test(k)).forEach((k) => this.cancel(k));
    this.clearTables();
    this.league = null;
    this.phase = 'lobby'; this.votes.clear();
    this.seats = this.seats.map((s) => {
      const stay = s.p ? here(s.p) && !s.away : s.bot;
      if (s.p && !stay) { this.cancel('gone:' + s.p.id); s.p.room = null; s.p.out = false; s.p.send?.({ t: 'left' }); if (!s.p.online) this.lobby.players.delete(s.p.token); }
      return stay ? s : emptySeat();
    });
  }

  handle(p, m, fail) {
    if (m && 'seat' in m && !Number.isInteger(m.seat)) return;
    const i = this.seatOf(p), host = p === this.host && this.phase === 'lobby';
    switch (m?.t) {
      case 'place': {
        const t = i >= 0 && this.phase === 'play' && this.tableOf(i);
        if (t && !t.done) t.session.place(m.cell, t.seats.indexOf(i));
        return;
      }
      case 'back': this.back(p); return;
      case 'go-on': { // لا ينتظر الغائب: روبوت مكانه حتى يعود
        const t = i >= 0 && this.phase === 'play' && this.tableOf(i);
        if (t && t.frozen) for (const k of t.seats) if (this.missing(k)) this.substitute(this.seats[k].p);
        return;
      }
      case 'chat': {
        if (!Number.isInteger(m.k) || !QUICK[m.k] || this.clock.now() - (p.chatAt ?? -1e9) < 800) return;
        p.chatAt = this.clock.now();
        for (const q of this.people()) {
          const t = this.watching(q);
          q.send?.({ t: 'chat', from: p.id, seat: t ? t.seats.indexOf(i) : i, name: p.name, k: m.k });
        }
        return;
      }
      case 'sit': {
        const s = this.seats[m.seat];
        if (this.phase !== 'lobby' || !s || s.p || s.bot) return;
        const em = i >= 0 ? this.seats[i].em : null;
        if (i >= 0) this.seats[i] = emptySeat();
        this.spectators.delete(p);
        this.seats[m.seat] = { ...emptySeat(), p, name: p.name, em };
        return this.settle();
      }
      case 'mode':
        if (!host || this.public || !Object.hasOwn(ROOM_MODES, m.mode)) return;
        if (this.seats.filter((s) => s.p || s.bot).length > ROOM_MODES[m.mode].players) return fail('crowded');
        this.resize(m.mode);
        return this.settle();
      case 'theme':
        if (!host || this.public || !isTheme(m.theme)) return;
        this.theme = m.theme;
        return this.settle();
      case 'open':
        if (!host || this.public) return;
        this.listed = m.open === true;
        return this.sync();
      case 'emblem': { // لكل لاعب رمزه، وللمضيف رموز الروبوتات أيضاً
        const k = 'seat' in m ? m.seat : i, s = this.seats[k];
        if (this.phase !== 'lobby' || !s || !(k === i || (host && s.bot)) || this.theme === 'classic' || !inTheme(this.theme, m.em)) return;
        if (this.seats.some((x, j) => j !== k && x.em === m.em)) return fail('taken');
        s.em = m.em;
        return this.sync();
      }
      case 'bot': { // المستوى 0 يزيل الروبوت
        const s = this.seats[m.seat];
        if (!host || !s || s.p || ![0, 1, 2, 3, 4].includes(m.level)) return;
        this.seats[m.seat] = { ...emptySeat(), em: s.em, bot: m.level, name: m.level ? 'روبوت ' + (m.seat + 1) : '' };
        return this.settle();
      }
      case 'kick': {
        const q = this.seats[m.seat]?.p;
        if (!host || !q || q === p) return;
        q.send?.({ t: 'left', kicked: true });
        return this.leave(q);
      }
      case 'start':
        if (!host) return;
        return this.freeSeat() >= 0 ? fail('empty') : (this.begin(), this.sync());
      case 'rematch': {
        if (i < 0 || this.phase !== 'over' || this.ranked) return;
        if (!m.yes) { this.toLobby(); return this.settle(); }
        this.votes.add(p.id);
        // الموافقة مطلوبة من كل لاعب بشري ما زال في الغرفة.
        if (this.seats.every((s) => !s.p || this.votes.has(s.p.id))) {
          if (this.freeSeat() < 0) this.begin();
          else { this.toLobby(); return this.settle(); }
        }
        return this.sync();
      }
    }
  }

  // الطاولة التي يراها الشخص: مباراته، وإلا أول مباراة جارية.
  watching(p) { return this.tableOf(this.seatOf(p)) ?? this.tables.find((t) => !t.done) ?? this.tables[0]; }

  view(p, table, event) {
    const t = this.watching(p), s = t?.session, seat = this.seatOf(p);
    const idx = t ? t.seats : this.seats.map((_, i) => i);
    return {
      t: 'room', code: this.code, mode: this.mode, public: this.public, open: this.listed, theme: this.theme, ranked: this.ranked, phase: this.phase,
      you: idx.indexOf(seat), seat, host: this.host ? this.seatOf(this.host) : -1, watching: this.spectators.size,
      seats: idx.map((i) => { const x = this.seats[i]; return { name: x.name, sym: SYMBOLS[i], em: x.em, id: x.p?.id ?? null, bot: x.p ? (x.away ? SUB_LEVEL : 0) : x.bot, away: x.away, on: x.p ? here(x.p) : true, vote: x.p ? this.votes.has(x.p.id) : true }; }),
      frozen: !!t?.frozen && !t.done, wait: t?.frozen && !t.done ? Math.min(...t.seats.filter((i) => this.missing(i)).map((i) => this.leftOf('gone:' + this.seats[i].p.id) ?? T.wait)) : null,
      waiting: this.seats.filter((x) => x.p && !this.votes.has(x.p.id)).map((x) => x.name),
      match: s?.state ?? null, mid: t?.mid ?? null, kind: t?.kind ?? null, stage: t?.type ?? null, left: s && !t.done ? s.remaining() : 0,
      forfeit: this.forfeit, league: this.league && { players: this.league.players, matches: this.league.matches, playoffs: this.league.playoffs, out: this.league.out, final: this.league.final },
      nextIn: t ? this.leftOf('next:' + t.mid) : null, waveIn: this.leftOf('wave'), rematchIn: this.leftOf('rematch'), startIn: this.leftOf('auto'),
      seq: t?.seq ?? 0, event: t && t === table ? event ?? null : null,
    };
  }

  sync(table, event) {
    this.attend();
    this.lobby.touch(this.code);
    for (const p of this.people()) if (!p.out) p.send?.(this.view(p, table, event));
  }

  // ---------- الحفظ والاسترجاع ----------
  // ما انتهى يُحفظ كغرفة انتظار، فنتيجته ذهبت إلى قاعدة البيانات.
  pack() {
    if (this.ranked && this.phase !== 'play') return null;
    const playing = this.phase === 'play';
    return JSON.parse(JSON.stringify({
      at: this.clock.now(), code: this.code, mode: this.mode, public: this.public, listed: this.listed, theme: this.theme, ranked: this.ranked, uids: this.uids, playing, host: this.host?.token,
      seats: this.seats.map(({ p, ...s }) => ({ ...s, p: p && { token: p.token, id: p.id, name: p.name, user: p.user, out: p.out } })),
      league: playing ? this.league : null,
      tables: playing ? this.tables.filter((t) => !t.done).map(({ session, ...t }) => ({ ...t, game: session.save() })) : [],
    }));
  }
  static unpack(lobby, d) {
    if (!Object.hasOwn(ROOM_MODES, d.mode)) throw new Error('mode');
    const r = new Room(lobby, d.mode, d.public);
    try { r.fill(d); } catch (e) { r.close(); throw e; }
  }
  fill(d) {
    const r = this, { lobby } = this;
    lobby.rooms.delete(r.code); r.code = d.code; lobby.rooms.set(d.code, r);
    Object.assign(r, { listed: d.listed, theme: d.theme, ranked: d.ranked, uids: d.uids, league: d.league, phase: d.playing ? 'play' : 'lobby' });
    r.seats = d.seats.map((s) => {
      if (!s.p) return s;
      return { ...s, p: { ...s.p, room: r, online: false, send: null } };
    });
    for (const { p } of r.seats) if (p) {
      lobby.players.set(p.token, p);
      if (!d.playing) r.after('gone:' + p.id, T.lobbyGrace, () => r.leave(p));
    }
    r.host = r.seats.find((s) => s.p?.token === d.host)?.p ?? null;
    for (const { game, ...t } of d.tables) {
      const { cfg, seats, ...saved } = game;
      r.start(t, { cfg, seats, saved });
      t.session.paused = true; // حتى يعود أول لاعب
      if (t.session.state.phase === 'roundEnd') r.after('next:' + t.mid, T.nextRound, () => t.session.nextRound());
    }
    if (d.playing && !d.tables.length) { if (League.next(r.league).type === 'done') r.crown(); else r.after('wave', T.wave, () => r.wave()); }
    r.settle();
  }
}

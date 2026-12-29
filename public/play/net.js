// اتصال الأونلاين مع إعادة اتصال تلقائية.
import { net as saved } from './store.js';

// فارغ = نفس الموقع. تطبيق الموبايل يضع هنا عنوان الخادم. "off" = نسخة بلا أونلاين.
const conf = document.querySelector('meta[name="xoyz-server"]')?.content ?? '';
export const available = conf !== 'off';
export const site = document.querySelector('meta[name="xoyz-site"]')?.content ?? ''; // عنوان الموقع، في نسخة المعاينة وحدها
export const base = () => conf || location.origin;
const url = () => (conf || location.origin).replace(/^http/, 'ws') + '/ws';

export class Net {
  constructor(name, on, ask = () => false) { this.name = name; this.on = on; this.ask = ask; this.tries = 0; this.queue = []; this.open(); }

  open() {
    clearTimeout(this.retry);
    this.on({ t: 'status', state: 'connecting', tries: this.tries });
    let ws;
    try { ws = new WebSocket(url()); } catch { return this.again(); }
    this.ws = ws;
    ws.onopen = () => {
      ws.send(JSON.stringify({ t: 'hello', token: saved.token(), name: this.name, ask: this.ask() }));
      clearInterval(this.beat);
      this.seen = Date.now();
      // رسالة دورية تُبقي الخادم المجاني مستيقظاً وتكشف الاتصال الميت.
      this.beat = setInterval(() => {
        if (Date.now() - this.seen > 45000) return ws.close();
        if (ws.readyState === 1) ws.send('{"t":"ping"}');
      }, 15000);
    };
    ws.onmessage = (e) => {
      this.seen = Date.now();
      const m = JSON.parse(e.data);
      if (m.t === 'pong') return;
      if (m.t === 'welcome') {
        saved.save(m.token);
        this.tries = 0; this.ready = true;
        this.on({ t: 'status', state: 'ready' }); // قبل الطابور: الدخول إلى الحساب يسبق أي طلب
        this.queue.splice(0).forEach((q) => this.send(q));
        this.on({ t: 'status', state: 'online' });
        return;
      }
      this.on(m);
    };
    ws.onclose = (e) => {
      clearInterval(this.beat);
      if (this.ws !== ws) return;
      this.ready = false;
      if (this.done) return;
      if (e.code === 4001) { this.done = true; return this.on({ t: 'status', state: 'replaced' }); }
      this.again();
    };
  }
  again() {
    this.tries++;
    this.on({ t: 'status', state: 'lost', tries: this.tries });
    this.retry = setTimeout(() => this.open(), Math.min(8000, 600 * 1.7 ** this.tries));
  }
  send(m) { if (this.ready && this.ws.readyState === 1) this.ws.send(JSON.stringify(m)); else if (m.t !== 'place' && m.t !== 'chat') this.queue.push(m); }
  close() { this.done = true; this.ready = false; clearTimeout(this.retry); clearInterval(this.beat); this.ws?.close(); }
}

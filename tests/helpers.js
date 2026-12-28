export class FakeClock {
  t = 0; q = new Map(); id = 0;
  now = () => this.t;
  set = (fn, ms) => { this.q.set(++this.id, { at: this.t + ms, fn }); return this.id; };
  clear = (id) => { this.q.delete(id); };
  advance(ms) {
    const end = this.t + ms;
    for (;;) {
      const due = [...this.q].filter(([, x]) => x.at <= end).sort((a, b) => a[1].at - b[1].at || a[0] - b[0])[0];
      if (!due) break;
      this.t = due[1].at; this.q.delete(due[0]); due[1].fn();
    }
    this.t = end;
  }
}
export function seeded(seed) {
  return () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
}

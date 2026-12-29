// كل الأصوات مولّدة بـ Web Audio، بلا ملفات.
let ctx = null, master = null, on = true;

export function setSound(v) { on = v; }
export function unlock() { // المتصفحات لا تسمح بالصوت قبل أول لمسة
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.9; master.connect(ctx.destination);
    }
    if (ctx.state !== 'running') ctx.resume(); // iOS يضعه في interrupted بعد مكالمة أو خروج من اللعبة
  } catch { ctx = null; }
}

function tone(freq, at = 0, dur = 0.18, type = 'sine', vol = 0.3) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function pop() {
  const n = Math.floor(ctx.sampleRate * 0.06), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 4;
  const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = b; f.type = 'bandpass'; f.frequency.value = 900; g.gain.value = 0.9;
  s.connect(f).connect(g).connect(master); s.start();
  tone(320, 0, 0.07, 'sine', 0.25);
}
// احتفال الخماسي: ضربتا طبل، ثم لحن أبواق صاعد، ومعه هتاف جمهور وتصفيق.
function noise(dur) {
  const n = Math.floor(ctx.sampleRate * dur), b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = b;
  return s;
}
function brass(freq, at, dur, vol) {
  const t = ctx.currentTime + at, g = ctx.createGain(), f = ctx.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(2600, t + 0.06); f.frequency.linearRampToValueAtTime(1300, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.setValueAtTime(vol, t + dur * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + dur);
  for (const cents of [-6, 6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = cents; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
  f.connect(g).connect(master);
}
function drum(at, vol) {
  const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.16);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g).connect(master); o.start(t); o.stop(t + 0.32);
}
function celebrate() {
  drum(0, 0.8); drum(0.14, 0.8); drum(0.62, 0.7);
  [[392, 0.02, 0.16], [523, 0.17, 0.16], [659, 0.32, 0.16], [784, 0.47, 0.26], [659, 0.75, 0.14], [784, 0.9, 0.9]].forEach(([f, at, d]) => brass(f, at, d, 0.17));
  [523, 659, 1047].forEach((f) => brass(f, 0.9, 0.9, 0.08));
  const t = ctx.currentTime;
  for (const [hz, vol] of [[700, 0.3], [1500, 0.22], [2600, 0.1]]) { // طبقات هتاف ترتفع ثم تخفت
    const s = noise(2.5), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.Q.value = 1.6; f.frequency.setValueAtTime(hz * 0.8, t); f.frequency.linearRampToValueAtTime(hz * 1.15, t + 0.8);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.45); g.gain.setValueAtTime(vol, t + 1.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.45);
    s.connect(f).connect(g).connect(master); s.start(t);
  }
  for (let i = 0; i < 46; i++) { // تصفيق
    const at = t + 0.35 + Math.random() * 1.9, s = noise(0.03), f = ctx.createBiquadFilter(), g = ctx.createGain();
    f.type = 'bandpass'; f.frequency.value = 1100 + Math.random() * 900; f.Q.value = 1.2;
    g.gain.setValueAtTime(0.3 * (1 - (at - t) / 2.8), at); g.gain.exponentialRampToValueAtTime(0.0001, at + 0.03);
    s.connect(f).connect(g).connect(master); s.start(at);
  }
}
const run = (list, step, dur, type, vol) => list.forEach((f, i) => tone(f, i * step, dur, type, vol));

const S = {
  move: pop,
  connect34: (n) => run(n >= 4 ? [587, 740, 880] : [587, 740], 0.09, 0.3, 'sine', 0.32),
  multi: (n) => run([523, 659, 784, 1047, 1319].slice(0, Math.min(5, n + 1)), 0.07, 0.3, 'triangle', 0.32),
  connect5: celebrate,
  tick: () => tone(1150, 0, 0.045, 'sine', 0.14),
  tock: () => tone(820, 0, 0.045, 'sine', 0.14),
  skip: () => run([330, 247], 0.12, 0.2, 'sine', 0.25),
  win: () => run([523, 659, 784, 1047, 784, 1047], 0.13, 0.4, 'triangle', 0.35),
  chat: () => run([740, 988], 0.06, 0.12, 'sine', 0.18),
};
export function sfx(name, arg) {
  if (!on || !ctx || ctx.state !== 'running') return;
  try { S[name](arg); } catch { /* الصوت تحسين فقط */ }
}

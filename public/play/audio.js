// كل الأصوات مولّدة بـ Web Audio، بلا ملفات.
let ctx = null, master = null, on = true;

export function setSound(v) { on = v; }
export function unlock() { // المتصفحات لا تسمح بالصوت قبل أول لمسة
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') ctx.resume();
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
const run = (list, step, dur, type, vol) => list.forEach((f, i) => tone(f, i * step, dur, type, vol));

const S = {
  pop,
  three: () => run([659, 880], 0.09, 0.28, 'sine', 0.35),
  four: () => run([880, 1108, 1319], 0.085, 0.34, 'sine', 0.38),
  multi: (n) => run([523, 659, 784, 1047, 1319].slice(0, Math.min(5, n + 1)), 0.07, 0.3, 'triangle', 0.4),
  five: () => { run([392, 494, 587, 784, 988, 1175, 1568], 0.075, 0.4, 'triangle', 0.4); [784, 988, 1175, 1568].forEach((f) => tone(f, 0.56, 1.1, 'sine', 0.22)); },
  tick: () => tone(1150, 0, 0.045, 'square', 0.09),
  tock: () => tone(820, 0, 0.045, 'square', 0.09),
  skip: () => run([330, 247], 0.12, 0.2, 'sine', 0.25),
  win: () => run([523, 659, 784, 1047, 784, 1047], 0.13, 0.4, 'triangle', 0.35),
  chat: () => run([740, 988], 0.06, 0.12, 'sine', 0.18),
};
export function sfx(name, arg) {
  if (!on || !ctx || ctx.state !== 'running') return;
  try { S[name](arg); } catch { /* الصوت تحسين فقط */ }
}

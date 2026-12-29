// دوري البطولة لثلاثة لاعبين (6 مباريات) أو أربعة (12)، ثم فاصلة عند الحاجة، ثم النهائي العظيم والأوسمة.
export const PAYAG = { win: 4, draw: 1, loss: 0 };
const PAIRS = { 3: [[0, 1], [1, 2], [2, 0]], 4: [[0, 1], [2, 3], [0, 2], [1, 3], [0, 3], [1, 2]] };

// players: [{ name, bot }]، me: رقم مقعد صاحب الجهاز أو null
export function createLeague(players, me = null) {
  const leg = (swap) => PAIRS[players.length].map(([a, b]) => ({ p: swap ? [b, a] : [a, b], score: null, fives: null }));
  return { players, me, matches: [...leg(false), ...leg(true)], playoffs: [], out: [], final: null, saved: false };
}

export function table(L) {
  const rows = L.players.map((_, id) => ({ id, payag: 0, points: 0, played: 0, win: 0, draw: 0, loss: 0 }));
  for (const m of L.matches) {
    if (!m.score) continue;
    m.p.forEach((id, k) => {
      const mine = m.score[k], other = m.score[1 - k], r = rows[id];
      const kind = mine > other ? 'win' : mine === other ? 'draw' : 'loss';
      r.played++; r[kind]++; r.payag += PAYAG[kind]; r.points += mine;
    });
  }
  // Payag ثم مجموع النقاط ثم المواجهات المباشرة بين المتساوين.
  const same = (a, b) => a.payag === b.payag && a.points === b.points;
  for (const r of rows) {
    r.h2h = 0;
    for (const m of L.matches) {
      if (!m.score || !m.p.includes(r.id)) continue;
      const k = m.p.indexOf(r.id);
      if (same(r, rows[m.p[1 - k]])) r.h2h += m.score[k] - m.score[1 - k];
    }
    r.out = L.out.includes(r.id) ? 1 : 0;
  }
  const cmp = (a, b) => b.payag - a.payag || b.points - a.points || b.h2h - a.h2h || a.out - b.out;
  rows.sort((a, b) => cmp(a, b) || a.id - b.id);
  return { rows, cmp };
}

// ما المباراة التالية؟ group | playoff | final | done
export function next(L) {
  const i = L.matches.findIndex((m) => !m.score);
  if (i >= 0) return { type: 'group', index: i, p: L.matches[i].p };
  if (L.final?.score) return { type: 'done' };
  const { rows, cmp } = table(L);
  if (cmp(rows[1], rows[2]) === 0) {
    // تعادل تام على بطاقة التأهل: يلعب أقل المتساوين خوضاً للفواصل، والخاسر يخرج.
    const tied = rows.filter((r) => cmp(r, rows[1]) === 0 && !r.out);
    const games = (id) => L.playoffs.filter((m) => m.p.includes(id)).length;
    const p = tied.map((r) => r.id).sort((a, b) => games(a) - games(b) || a - b).slice(0, 2);
    return { type: 'playoff', p };
  }
  return { type: 'final', p: [rows[0].id, rows[1].id] };
}

// المباريات التي تُلعب معاً أونلاين: التالية، ومعها التي بعدها إن لم تشتركا في لاعب.
export function wave(L) {
  const n = next(L);
  if (n.type === 'done') return [];
  if (n.type !== 'group') return [{ type: n.type, index: null, p: n.p }];
  const b = L.matches[n.index + 1];
  const two = b && !b.score && !b.p.some((i) => n.p.includes(i));
  return [n.index, ...(two ? [n.index + 1] : [])].map((i) => ({ type: 'group', index: i, p: L.matches[i].p }));
}

// index: لتسجيل مباراة مجموعات بعينها حين تُلعب مباراتان معاً أونلاين.
export function record(L, state, index = null) {
  const n = index === null ? next(L) : { type: 'group', index, p: L.matches[index].p };
  const data = { p: n.p, score: state.totals.slice(), fives: state.fives.slice() };
  if (n.type === 'group') return { ...L, matches: L.matches.map((m, i) => (i === n.index ? data : m)) };
  const loser = data.p[data.score[0] > data.score[1] ? 1 : 0];
  if (n.type === 'playoff') return { ...L, playoffs: [...L.playoffs, data], out: [...L.out, loser] };
  if (n.type === 'final') return { ...L, final: data };
  return L;
}

// الأوسمة تشمل المجموعات والنهائي، ولا تشمل المباريات الفاصلة. التساوي = وسام مشترك.
export function awards(L) {
  if (!L.final?.score) return null;
  const fives = L.players.map(() => 0), points = L.players.map(() => 0);
  for (const m of [...L.matches, L.final])
    m.p.forEach((id, k) => { fives[id] += m.fives[k]; points[id] += m.score[k]; });
  const top = (a) => { const m = Math.max(...a); return m ? a.flatMap((v, i) => (v === m ? [i] : [])) : []; };
  const [a, b] = L.final.score;
  return {
    champion: L.final.p[a > b ? 0 : 1], runnerUp: L.final.p[a > b ? 1 : 0],
    namdar: top(fives), pahlawan: top(points), fives, points,
  };
}

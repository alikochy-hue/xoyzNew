// إحصاءات اللاعب، لكل نوع لعب على حدة. يستعملها المتصفح والخادم.
import { results } from './engine.js';
import { PAYAG } from './league.js';

// أونلاين: تصنيف، وخصم عام، وغرفة أصدقاء، ودوري. وعلى الجهاز: ضد الروبوت، ومع أشخاص، ودوري. classic: الثنائي 3×3 أينما لُعب. old: مجموع ما قبل التفصيل.
export const KINDS = ['ranked', 'public', 'room', 'league', 'bots', 'device', 'dleague', 'classic', 'old'];
export const FIELDS = ['matches', 'wins', 'draws', 'losses', 'rounds', 'rounds_won', 'goals', 'fives', 'payag', 'namdar', 'pahlawan'];

export const sum = (...rows) => Object.fromEntries(FIELDS.map((f) => [f, rows.reduce((a, r) => a + (r?.[f] ?? 0), 0)]));

// سطر مباراة واحدة لمقعد واحد. quit: مقعد المنسحب، فيخسر هو ويفوز خصمه مهما كانت الأهداف.
export function tally(st, seat, { quit = null, payag = true } = {}) {
  const r = results(st), mine = r.winners.includes(seat);
  const kind = quit !== null && quit !== undefined ? (quit === seat ? 'loss' : 'win') : !mine ? 'loss' : r.draw ? 'draw' : 'win';
  return sum({
    matches: 1, wins: +(kind === 'win'), draws: +(kind === 'draw'), losses: +(kind === 'loss'), payag: payag ? PAYAG[kind] : 0,
    rounds: st.round + (st.phase === 'play' ? 0 : 1), rounds_won: st.won?.[seat] ?? 0, goals: st.cfg.classic ? 0 : st.totals[seat], fives: st.fives[seat],
  });
}

// يقبل ما يرسله جهاز اللاعب بعد فحصه. التصنيف العالمي يكتبه الخادم وحده.
export function clean(stats) {
  const out = {};
  for (const k of KINDS) {
    const r = k !== 'ranked' && stats && Object.hasOwn(stats, k) ? stats[k] : null;
    if (!r || typeof r !== 'object') continue;
    if (FIELDS.some((f) => !Number.isInteger(r[f] ?? 0) || (r[f] ?? 0) < 0 || r[f] > 1e7)) return null;
    out[k] = sum(r);
  }
  return out;
}

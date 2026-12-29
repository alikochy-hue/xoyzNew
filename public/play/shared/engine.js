// محرك القواعد: دوال نقية بلا واجهة ولا مؤقتات، يستخدمها المتصفح والخادم معاً.
export const SYMBOLS = ['X', 'O', 'Y', 'Z'];
export const TURN_MS = 40000;

// b = لوحة 6×6، وt = فريقان.
export const MODES = {
  '2': { players: 2, size: 5, rounds: 3, teams: false },
  '3': { players: 3, size: 5, rounds: 3, teams: false },
  '3b': { players: 3, size: 6, rounds: 3, teams: false },
  '4': { players: 4, size: 5, rounds: 4, teams: false },
  '4b': { players: 4, size: 6, rounds: 4, teams: false },
  '4t': { players: 4, size: 5, rounds: 4, teams: true },
  '4tb': { players: 4, size: 6, rounds: 4, teams: true },
  'x3': { players: 2, size: 3, rounds: 3, teams: false, classic: true }, // أول ثلاثي يفوز بالجولة، والمجموع عدد الجولات
};
// suddenDeath: عند التعادل في الصدارة تُضاف جولة حتى يُحسم الفائز.
export const LEAGUE_MODES = {
  group: { players: 2, size: 5, rounds: 1, teams: false },
  playoff: { players: 2, size: 5, rounds: 1, teams: false, suddenDeath: true },
  final: { players: 2, size: 5, rounds: 2, teams: false, suddenDeath: true },
};

const DIRS = [[0, 1], [1, 0], [1, 1], [1, -1]];

export const lineValue = (n) => (n < 3 ? 0 : n === 3 ? 2 : n === 4 ? 4 : n === 5 ? 7 : 10);
export const teamOf = (seat) => seat % 2; // الفريق A = X وY، الفريق B = O وZ

// أهداف الحركة: في كل اتجاه، قيمة الخط الناتج كاملة فوق ما سُجّل منه قبلها.
// فالثلاثي 2، وإطالته إلى رباعي +4 (المجموع 6)، ثم إلى خماسي +7 (المجموع 13).
export function scoreMove(board, size, cell, player) {
  const r = Math.floor(cell / size), c = cell % size;
  const lines = [];
  let points = 0, fives = 0;
  DIRS.forEach(([dr, dc], dir) => {
    const walk = (s) => {
      const out = [];
      let y = r + s * dr, x = c + s * dc;
      while (y >= 0 && y < size && x >= 0 && x < size && board[y * size + x] === player) {
        out.push(y * size + x);
        y += s * dr; x += s * dc;
      }
      return out;
    };
    const a = walk(-1), b = walk(1);
    const length = a.length + b.length + 1;
    const gained = lineValue(length);
    if (!gained) return;
    points += gained;
    if (length >= 5) fives++;
    lines.push({ dir, length, points: gained, cells: [...a.reverse(), cell, ...b] });
  });
  return { points, fives, lines };
}

const zeros = (n) => Array(n).fill(0);

function openRound(state, round, totals, fives, won = state.won ?? zeros(state.cfg.players)) {
  const { players, size } = state.cfg;
  return {
    ...state, round, phase: 'play', totals, fives, won,
    base: { totals, fives, won },
    board: Array(size * size).fill(null),
    scored: [], last: null,
    roundScores: zeros(players),
    idle: state.idle ?? zeros(players),
    turn: round % players,
  };
}

export const createMatch = (cfg) =>
  openRound({ cfg: { ...cfg } }, 0, zeros(cfg.players), zeros(cfg.players));

const add = (arr, i, n) => arr.map((v, k) => (k === i ? v + n : v));

export function place(state, cell) {
  if (state.phase !== 'play' || !Number.isInteger(cell) || state.board[cell] !== null) return null;
  const p = state.turn, { size, players } = state.cfg;
  const board = state.board.slice();
  board[cell] = p;
  const res = scoreMove(board, size, cell, p), { classic } = state.cfg;
  if (classic) res.points = res.lines.length ? 1 : 0;
  const next = {
    ...state, board, last: cell,
    roundScores: add(state.roundScores, p, res.points),
    totals: add(state.totals, p, res.points),
    fives: add(state.fives, p, res.fives),
    idle: state.idle.map((v, k) => (k === p ? 0 : v)),
    scored: [...new Set([...state.scored, ...res.lines.flatMap((l) => l.cells)])],
    turn: (p + 1) % players,
  };
  if (!board.includes(null) || (classic && res.points)) {
    next.phase = isOver(next) ? 'matchEnd' : 'roundEnd';
    const top = roundWinners(next.roundScores, state.cfg.teams);
    next.won = (state.won ?? zeros(players)).map((v, k) => v + top.includes(k));
  }
  return { state: next, event: { type: 'place', player: p, cell, ...res } };
}

// الفائز بالجولة: صاحب أعلى أهداف فيها، أو أعلى فريق. التعادل على القمة بلا فائز.
function roundWinners(scores, teams) {
  const side = teams ? teamOf : (i) => i;
  const sums = scores.map((_, i) => scores.reduce((a, v, k) => a + (side(k) === side(i) ? v : 0), 0)), best = Math.max(...sums);
  const top = sums.flatMap((v, i) => (v === best ? [i] : []));
  return top.every((i) => side(i) === side(top[0])) ? top : [];
}

function isOver(state) {
  if (state.cfg.classic && Math.abs(state.totals[0] - state.totals[1]) > state.cfg.rounds - state.round - 1) return true; // حُسمت قبل آخر جولة
  if (state.round + 1 < state.cfg.rounds) return false;
  if (!state.cfg.suddenDeath) return true;
  const top = Math.max(...state.totals);
  return state.totals.filter((t) => t === top).length === 1;
}

export function skip(state) {
  if (state.phase !== 'play') return null;
  const p = state.turn;
  const idle = add(state.idle, p, 1);
  return {
    state: { ...state, idle, turn: (p + 1) % state.cfg.players },
    event: { type: 'skip', player: p, idle: idle[p] },
  };
}

export const clearIdle = (state, p) => ({ ...state, idle: state.idle.map((v, k) => (k === p ? 0 : v)) });

export const nextRound = (state) =>
  state.phase === 'roundEnd' ? openRound(state, state.round + 1, state.totals, state.fives) : null;

export const restartRound = (state) =>
  openRound(state, state.round, state.base.totals, state.base.fives, state.base.won);

// الترتيب والفائزون وبطل المباراة (MVP). التساوي يبقى تساوياً ولا يُحسم اعتباطاً.
export function results(state) {
  const { totals, cfg } = state;
  const ranking = totals
    .map((total, seat) => ({ seat, total, rank: 1 + totals.filter((t) => t > total).length }))
    .sort((a, b) => a.rank - b.rank || a.seat - b.seat);
  const mvp = ranking.filter((x) => x.rank === 1).map((x) => x.seat);
  if (!cfg.teams) return { ranking, mvp, winners: mvp, draw: mvp.length > 1, teams: null };
  const teams = [0, 1].map((t) => totals.reduce((s, v, i) => s + (teamOf(i) === t ? v : 0), 0));
  const draw = teams[0] === teams[1];
  const best = teams[0] > teams[1] ? 0 : 1;
  const winners = totals.map((_, i) => i).filter((i) => draw || teamOf(i) === best);
  return { ranking, mvp, winners, draw, teams };
}

// الذكاء الاصطناعي: ضعيف 1، متوسط 2، قوي 3، ممتاز 4.
import { scoreMove, teamOf } from './engine.js';

export const LEVELS = ['', 'ضعيف', 'متوسط', 'قوي', 'ممتاز'];

const cache = {};
// كل النوافذ المتصلة بطول 3 و4 و5، مفهرسة حسب الخانة.
function windowsOf(size) {
  if (cache[size]) return cache[size];
  const byCell = Array.from({ length: size * size }, () => []);
  for (const len of [3, 4, 5])
    for (let r = 0; r < size; r++)
      for (let c = 0; c < size; c++)
        for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
          const er = r + dr * (len - 1), ec = c + dc * (len - 1);
          if (er >= size || ec >= size || ec < 0) continue;
          const w = Array.from({ length: len }, (_, k) => (r + dr * k) * size + c + dc * k);
          w.forEach((i) => byCell[i].push(w));
        }
  return (cache[size] = byCell);
}

// قيمة الخانة المستقبلية للاعب: نوافذ لم يدخلها خصم، وتكبر كلما اقتربت من الاكتمال.
function potential(board, size, cell, p) {
  let sum = 0;
  for (const w of windowsOf(size)[cell]) {
    let own = 0, open = true;
    for (const i of w) {
      if (i === cell || board[i] === null) continue;
      if (board[i] !== p) { open = false; break; }
      own++;
    }
    if (open) sum += w.length === 3 ? 0.12 + own * 0.45 : own * own * 0.12;
  }
  return sum;
}

const emptyCells = (board) => board.reduce((a, v, i) => (v === null && a.push(i), a), []);

const ally = (cfg, a, b) => a === b || (cfg.teams && teamOf(a) === teamOf(b));

function rate(board, cfg, cell, p, { block, future }) {
  let v = scoreMove(board, cfg.size, cell, p).points;
  if (future) v += future * potential(board, cfg.size, cell, p);
  if (block) {
    let threat = 0;
    for (let q = 0; q < cfg.players; q++) {
      if (ally(cfg, p, q)) continue;
      threat = Math.max(threat, scoreMove(board, cfg.size, cell, q).points
        + (future ? future * 0.6 * potential(board, cfg.size, cell, q) : 0));
    }
    v += block * threat;
  }
  return v;
}

const center = (size, cell) => {
  const m = (size - 1) / 2;
  return 1 - Math.max(Math.abs(Math.floor(cell / size) - m), Math.abs((cell % size) - m)) / (m + 0.5);
};

// بحث أمامي بتقليم ألفا-بيتا: نقاط جانبي ناقص نقاط الخصوم.
function search(board, cfg, me, p, depth, alpha, beta, width) {
  const cells = emptyCells(board);
  if (!depth || !cells.length) return 0;
  const mine = ally(cfg, me, p);
  const weight = mine ? 1 : cfg.teams ? -1 : -1 / (cfg.players - 1);
  const list = cells
    .map((c) => [c, rate(board, cfg, c, p, { block: 0.9, future: 0.25 })])
    .sort((a, b) => b[1] - a[1]).slice(0, width);
  let best = mine ? -Infinity : Infinity;
  for (const [c] of list) {
    board[c] = p;
    const v = weight * scoreMove(board, cfg.size, c, p).points
      + search(board, cfg, me, (p + 1) % cfg.players, depth - 1, alpha, beta, width);
    board[c] = null;
    if (mine) { best = Math.max(best, v); alpha = Math.max(alpha, v); }
    else { best = Math.min(best, v); beta = Math.min(beta, v); }
    if (alpha >= beta) break;
  }
  return best;
}

const pick = (list, rng) => {
  const top = Math.max(...list.map((x) => x[1]));
  const ties = list.filter((x) => x[1] >= top - 1e-9);
  return ties[Math.floor(rng() * ties.length)][0];
};

// الكلاسيكي 3×3 يُحسب حتى آخره: 1 فوز لمن عليه الدور، 0 تعادل، -1 خسارة.
const known = new Map();
function solve(board, p) {
  const key = p + board.map((v) => v ?? '-').join('');
  if (known.has(key)) return known.get(key);
  let best = -1;
  const cells = emptyCells(board);
  if (!cells.length) best = 0;
  for (const c of cells) {
    board[c] = p;
    const v = scoreMove(board, 3, c, p).points ? 1 : -solve(board, 1 - p);
    board[c] = null;
    if (v > best) best = v;
    if (best === 1) break;
  }
  known.set(key, best);
  return best;
}
const SLIP = [0, 0.7, 0.35, 0.12, 0]; // احتمال حركة عشوائية في كل مستوى
function classicMove(board, p, cells, level, rng) {
  const wins = cells.filter((c) => scoreMove(board, 3, c, p).points);
  if (wins.length && level > 1) return wins[0];
  if (rng() < SLIP[level]) return cells[Math.floor(rng() * cells.length)];
  const work = board.slice();
  return pick(cells.map((c) => {
    work[c] = p;
    const v = wins.includes(c) ? 1 : -solve(work, 1 - p);
    work[c] = null;
    return [c, v];
  }), rng);
}

export function chooseMove(state, level, rng = Math.random) {
  const { board, cfg, turn: p } = state;
  const cells = emptyCells(board);
  if (!cells.length) return null;
  if (cfg.classic) return classicMove(board, p, cells, level, rng);
  if (level === 1) {
    if (rng() < 0.65) return cells[Math.floor(rng() * cells.length)];
    return pick(cells.map((c) => [c, rate(board, cfg, c, p, {})]), rng);
  }
  if (level === 2)
    return pick(cells.map((c) => [c, rate(board, cfg, c, p, { block: 0.5 }) + rng() * 1.6]), rng);
  if (level === 3)
    return pick(cells.map((c) => [c, rate(board, cfg, c, p, { block: 0.85, future: 0.25 }) + rng() * 0.3]), rng);

  const work = board.slice();
  const opening = cells.length > board.length * 0.6;
  const endgame = cells.length <= 8;
  const list = cells
    .map((c) => [c, rate(work, cfg, c, p, { block: 0.9, future: 0.3 }) + (opening ? 0.9 : 0.2) * center(cfg.size, c)])
    .sort((a, b) => b[1] - a[1]).slice(0, endgame ? 8 : 9);
  // يتوقف البحث بعد رد الخصوم لا بعد حركتي، وإلا بدت كل حركة أفضل مما هي.
  const depth = endgame ? cells.length - 1 : cfg.players === 3 ? 2 : 3;
  return pick(list.map(([c, h]) => {
    work[c] = p;
    const v = scoreMove(work, cfg.size, c, p).points
      + search(work, cfg, p, (p + 1) % cfg.players, depth, -Infinity, Infinity, endgame ? 8 : 6);
    work[c] = null;
    return [c, v + h * (endgame ? 0.001 : 0.7) + rng() * 0.05];
  }), rng);
}

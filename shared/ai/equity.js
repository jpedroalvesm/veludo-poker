/** Simulações de Monte Carlo com adversários sorteados a partir de ranges ponderados. */
import { evaluateMasks } from '../core/evaluator.js';
import { COMBOS, FIRST, SECOND, suitMasks } from './combos.js';

/** Sorteia combinações na proporção dos pesos de um range. */
export class RangeSampler {
  /**
   * @param {Float32Array} weights @param {Uint8Array} dead cartas conhecidas
   * @param {ArrayLike<number>} [order] ordem das combinações, para amostragem estratificada
   */
  constructor(weights, dead, order) {
    this.index = new Uint16Array(COMBOS);
    this.cumulative = new Float64Array(COMBOS);
    let n = 0, total = 0;
    for (let k = 0; k < COMBOS; k++) {
      const i = order ? order[k] : k;
      if (weights[i] <= 0.0005 || dead[FIRST[i]] || dead[SECOND[i]]) continue;
      total += weights[i];
      this.index[n] = i;
      this.cumulative[n++] = total;
    }
    this.size = n;
    this.total = total;
  }

  /** @param {{ float: () => number }} rng */
  sample(rng) {
    return this.at(rng.float());
  }

  /** Combinação na posição `u` (0 a 1) da distribuição. @param {number} u */
  at(u) {
    const target = u * this.total;
    let lo = 0, hi = this.size - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (this.cumulative[mid] > target) hi = mid;
      else lo = mid + 1;
    }
    return this.index[lo];
  }
}

/** Gerador rápido para simulações (xorshift32). @param {number} seed */
export function fastRng(seed) {
  let x = seed | 0 || 0x1234567;
  const next = () => {
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    return x >>> 0;
  };
  return { next, float: () => next() / 0x100000000, int: (n) => Math.floor((next() / 0x100000000) * n) };
}

/**
 * Joga `sims` finais possíveis da mão. Para cada um, chama `visit(combos, scores, heroScore)`.
 * @param {number[]} hole @param {number[]} board @param {Float32Array[]} ranges
 * @param {number} sims @param {ReturnType<typeof fastRng>} rng
 * @param {(combos: Int32Array, scores: Int32Array, hero: number) => void} visit
 * @returns {number} simulações válidas
 */
export function simulate(hole, board, ranges, sims, rng, visit) {
  const dead = new Uint8Array(52);
  for (const c of hole) dead[c] = 1;
  for (const c of board) dead[c] = 1;
  const samplers = ranges.map((r) => new RangeSampler(r, dead));
  const full = new Float32Array(COMBOS).fill(1);
  samplers.forEach((s, i) => { if (!s.size) samplers[i] = new RangeSampler(full, dead); });

  const n = ranges.length;
  const missing = 5 - board.length;
  const used = new Uint8Array(52);
  const combos = new Int32Array(n), scores = new Int32Array(n);
  const base = suitMasks(board), hero = suitMasks(hole);
  const m = [0, 0, 0, 0];
  let valid = 0;

  for (let t = 0; t < sims; t++) {
    used.set(dead);
    let ok = true;
    for (let o = 0; o < n && ok; o++) {
      let tries = 0, pick;
      do {
        pick = samplers[o].sample(rng);
        tries++;
      } while ((used[FIRST[pick]] || used[SECOND[pick]]) && tries < 30);
      if (used[FIRST[pick]] || used[SECOND[pick]]) ok = false;
      else {
        used[FIRST[pick]] = used[SECOND[pick]] = 1;
        combos[o] = pick;
      }
    }
    if (!ok) continue;
    m[0] = base[0]; m[1] = base[1]; m[2] = base[2]; m[3] = base[3];
    for (let i = 0; i < missing; i++) {
      let c;
      do c = rng.int(52); while (used[c]);
      used[c] = 1;
      m[c & 3] |= 1 << (c >> 2);
    }
    for (let o = 0; o < n; o++) scores[o] = withCombo(m, combos[o]);
    visit(combos, scores, evaluateMasks(m[0] | hero[0], m[1] | hero[1], m[2] | hero[2], m[3] | hero[3]));
    valid++;
  }
  return valid;
}

const tmp = [0, 0, 0, 0];
function withCombo(m, combo) {
  tmp[0] = m[0]; tmp[1] = m[1]; tmp[2] = m[2]; tmp[3] = m[3];
  const a = FIRST[combo], b = SECOND[combo];
  tmp[a & 3] |= 1 << (a >> 2);
  tmp[b & 3] |= 1 << (b >> 2);
  return evaluateMasks(tmp[0], tmp[1], tmp[2], tmp[3]);
}

/** Fração do pote que cabe ao herói em um showdown. */
export function shareOf(hero, scores) {
  let ties = 1;
  for (let i = 0; i < scores.length; i++) {
    if (scores[i] > hero) return 0;
    if (scores[i] === hero) ties++;
  }
  return 1 / ties;
}

/**
 * Probabilidade de vitória, empate e equidade, com a distribuição da mão final.
 * @param {number[]} hole @param {number[]} board @param {Float32Array[]} ranges
 * @param {number} sims @param {ReturnType<typeof fastRng>} rng
 */
export function equity(hole, board, ranges, sims, rng) {
  let win = 0, tie = 0, share = 0;
  const finals = new Array(9).fill(0);
  const n = simulate(hole, board, ranges, sims, rng, (_, scores, hero) => {
    const s = shareOf(hero, scores);
    share += s;
    if (s === 1) win++;
    else if (s > 0) tie++;
    finals[hero >> 20]++;
  });
  if (!n) return { equity: 1 / (ranges.length + 1), win: 0, tie: 0, finals };
  return { equity: share / n, win: win / n, tie: tie / n, finals: finals.map((f) => f / n) };
}

/**
 * Chances de cada mão aberta em um all-in (como nas transmissões). Só recebe cartas já expostas.
 * Depois do flop o cálculo é exato; antes, por amostragem.
 * @param {number[][]} hands @param {number[]} board @param {ReturnType<typeof fastRng>} rng
 * @returns {number[]}
 */
export function openOdds(hands, board, rng) {
  const known = new Uint8Array(52);
  for (const c of [...hands.flat(), ...board]) known[c] = 1;
  const deck = [];
  for (let c = 0; c < 52; c++) if (!known[c]) deck.push(c);
  const masks = hands.map((h) => suitMasks([...h, ...board]));
  const share = hands.map(() => 0);
  let runs = 0;
  const score = (extra) => {
    let best = -1, tied = 0;
    const s = masks.map((m) => {
      const x = [m[0], m[1], m[2], m[3]];
      for (const c of extra) x[c & 3] |= 1 << (c >> 2);
      const v = evaluateMasks(x[0], x[1], x[2], x[3]);
      if (v > best) { best = v; tied = 1; } else if (v === best) tied++;
      return v;
    });
    s.forEach((v, i) => { if (v === best) share[i] += 1 / tied; });
    runs++;
  };
  const missing = 5 - board.length;
  if (missing === 0) score([]);
  else if (missing === 1) for (const c of deck) score([c]);
  else if (missing === 2) {
    for (let i = 0; i < deck.length; i++) for (let j = i + 1; j < deck.length; j++) score([deck[i], deck[j]]);
  } else {
    for (let t = 0; t < 6000; t++) {
      const pick = new Set();
      while (pick.size < missing) pick.add(deck[rng.int(deck.length)]);
      score([...pick]);
    }
  }
  return share.map((s) => s / runs);
}

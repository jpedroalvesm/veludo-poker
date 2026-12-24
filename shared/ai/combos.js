/** As 1.326 combinações de duas cartas e a força relativa de cada uma no bordo. */
import { classIndex } from '../core/cards.js';
import { evaluateMasks } from '../core/evaluator.js';
import { PREFLOP_PERCENTILE } from './preflopTable.js';

export const COMBOS = 1326;
export const FIRST = new Uint8Array(COMBOS);
export const SECOND = new Uint8Array(COMBOS);
/** Percentil pré-flop de cada combinação (0 = melhor). */
export const PERCENTILE = new Float32Array(COMBOS);

let k = 0;
for (let a = 0; a < 52; a++) {
  for (let b = a + 1; b < 52; b++, k++) {
    FIRST[k] = a;
    SECOND[k] = b;
    PERCENTILE[k] = PREFLOP_PERCENTILE[classIndex(a, b)];
  }
}

/** @param {number} a @param {number} b */
export function comboIndex(a, b) {
  const lo = Math.min(a, b), hi = Math.max(a, b);
  return (lo * (103 - lo)) / 2 + (hi - lo - 1);
}

/** @param {ArrayLike<number>} cards máscaras de 13 bits por naipe */
export function suitMasks(cards) {
  const m = [0, 0, 0, 0];
  for (let i = 0; i < cards.length; i++) m[cards[i] & 3] |= 1 << (cards[i] >> 2);
  return m;
}

/** Quantos valores completam uma sequência usando ao menos uma carta da mão. */
function straightOuts(all, board) {
  let outs = 0;
  for (let r = 0; r < 13; r++) {
    const bit = 1 << r;
    if (all & bit) continue;
    if (hasStraight(all | bit) && !hasStraight(board | bit)) outs++;
  }
  return outs;
}
function hasStraight(mask) {
  const low = (mask << 1) | (mask >> 12); // Ás também como 1
  return (low & (low >> 1) & (low >> 2) & (low >> 3) & (low >> 4)) !== 0;
}

/**
 * Projeto da mão no flop ou turn: probabilidade aproximada de melhorar na próxima carta.
 * @param {number[]} hole @param {number[]} board
 */
export function drawInfo(hole, board) {
  if (board.length < 3 || board.length > 4) return { flush: false, straight: 0, outs: 0 };
  const h = suitMasks(hole), b = suitMasks(board);
  const count = (x) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };
  let flush = false, made = false;
  for (let s = 0; s < 4; s++) {
    const total = count(h[s]) + count(b[s]);
    if (total === 4 && h[s]) flush = true;
    if (total >= 5) made = true;
  }
  const allH = h[0] | h[1] | h[2] | h[3], allB = b[0] | b[1] | b[2] | b[3];
  const straight = made || hasStraight(allH | allB) ? 0 : straightOuts(allH | allB, allB);
  return { flush, straight, outs: (flush ? 9 : 0) + (straight ? straight * (flush ? 3 : 4) : 0) };
}

/** @type {Map<string, Float32Array>} */
const cache = new Map();

/**
 * Força de cada combinação no bordo: 0 = pior, 1 = melhor, -1 = impossível.
 * É o percentil da mão feita somado ao potencial dos projetos.
 * @param {number[]} board 3 a 5 cartas
 */
export function boardStrength(board) {
  const key = board.join();
  let strength = cache.get(key);
  if (!strength) {
    strength = computeStrength(board);
    if (cache.size > 24) cache.delete(cache.keys().next().value);
    cache.set(key, strength);
  }
  return strength;
}

const sortKeys = new Float64Array(COMBOS);
const rankPairOuts = new Uint8Array(169);

/** Versão sem cache, para os bordos sorteados nas simulações. @param {number[]} board */
export function computeStrength(board) {
  const m = suitMasks(board);
  const dead = new Uint8Array(52);
  for (const c of board) dead[c] = 1;
  let n = 0;
  for (let i = 0; i < COMBOS; i++) {
    const a = FIRST[i], b = SECOND[i];
    if (dead[a] || dead[b]) continue;
    let m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3];
    const x = 1 << (a >> 2), y = 1 << (b >> 2);
    switch (a & 3) { case 0: m0 |= x; break; case 1: m1 |= x; break; case 2: m2 |= x; break; default: m3 |= x; }
    switch (b & 3) { case 0: m0 |= y; break; case 1: m1 |= y; break; case 2: m2 |= y; break; default: m3 |= y; }
    // Valor e índice em um único número: a ordenação numérica é bem mais rápida.
    sortKeys[n++] = evaluateMasks(m0, m1, m2, m3) * 2048 + i;
  }
  const sorted = sortKeys.subarray(0, n).sort();
  const strength = new Float32Array(COMBOS).fill(-1);
  for (let i = 0; i < n;) {
    const score = Math.floor(sorted[i] / 2048);
    let j = i;
    while (j < n && Math.floor(sorted[j] / 2048) === score) j++;
    const p = (i + j - 1) / 2 / (n - 1);
    for (let q = i; q < j; q++) strength[sorted[q] - score * 2048] = p;
    i = j;
  }
  if (board.length < 5) addDraws(strength, m, dead, board.length === 3 ? 1 : 0.5);
  return strength;
}

/** Soma o potencial de flush e sequência. */
function addDraws(strength, m, dead, street) {
  const all = m[0] | m[1] | m[2] | m[3];
  for (let r = 0; r < 13; r++) for (let q = r; q < 13; q++) {
    const mask = all | (1 << r) | (1 << q);
    rankPairOuts[r * 13 + q] = hasStraight(mask) ? 0 : straightOuts(mask, all);
  }
  const count = m.map((x) => { let c = 0; while (x) { x &= x - 1; c++; } return c; });
  for (let i = 0; i < COMBOS; i++) {
    if (strength[i] < 0) continue;
    const a = FIRST[i], b = SECOND[i], sa = a & 3, sb = b & 3;
    const ca = count[sa] + (sa === sb ? 2 : 1), cb = count[sb] + (sa === sb ? 2 : 1);
    if (ca >= 5 || cb >= 5) continue;
    const flush = ca === 4 || cb === 4;
    const lo = Math.min(a >> 2, b >> 2), hi = Math.max(a >> 2, b >> 2);
    const straight = rankPairOuts[lo * 13 + hi];
    const outs = (flush ? 9 : 0) + straight * (flush ? 3 : 4);
    if (outs) strength[i] += (1 - strength[i]) * Math.min(0.62, outs * 0.04) * street;
  }
}

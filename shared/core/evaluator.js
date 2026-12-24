/**
 * Avaliador de mãos de 5 a 7 cartas.
 *
 * Trabalha com quatro máscaras de 13 bits (uma por naipe). O resultado é um inteiro
 * comparável diretamente: quanto maior, melhor a mão. Formato: categoria nos bits 20-23 e
 * cinco nibbles com os valores que desempatam, do mais ao menos significativo.
 */
import { rankName, rankPlural, rankOf } from './cards.js';

export const CATEGORY = Object.freeze({
  HIGH_CARD: 0, PAIR: 1, TWO_PAIR: 2, TRIPS: 3, STRAIGHT: 4,
  FLUSH: 5, FULL_HOUSE: 6, QUADS: 7, STRAIGHT_FLUSH: 8,
});

export const CATEGORY_NAMES = [
  'Carta alta', 'Um par', 'Dois pares', 'Trinca', 'Sequência',
  'Flush', 'Full house', 'Quadra', 'Straight flush',
];

const SIZE = 1 << 13;
const HIGHEST = new Uint8Array(SIZE);   // posição do bit mais alto
const BITS = new Uint8Array(SIZE);      // quantidade de bits
const STRAIGHT_TOP = new Uint8Array(SIZE); // maior carta da sequência + 1, ou 0
const TOP_FIVE = new Int32Array(SIZE);  // cinco maiores valores empacotados em nibbles

for (let mask = 1; mask < SIZE; mask++) {
  HIGHEST[mask] = 31 - Math.clz32(mask);
  BITS[mask] = BITS[mask >> 1] + (mask & 1);
  for (let top = 12; top >= 4; top--) {
    if (((mask >> (top - 4)) & 31) === 31) { STRAIGHT_TOP[mask] = top + 1; break; }
  }
  // A-2-3-4-5: o Ás vale 1 e a sequência termina no 5.
  if (!STRAIGHT_TOP[mask] && (mask & 0x100f) === 0x100f) STRAIGHT_TOP[mask] = 4;
  let packed = 0, taken = 0;
  for (let r = 12; r >= 0 && taken < 5; r--) {
    if (mask & (1 << r)) { packed |= r << (16 - 4 * taken); taken++; }
  }
  TOP_FIVE[mask] = packed;
}

/**
 * Avalia a partir das máscaras de cada naipe.
 * @param {number} a @param {number} b @param {number} c @param {number} d
 */
export function evaluateMasks(a, b, c, d) {
  const all = a | b | c | d;
  const flush = BITS[a] >= 5 ? a : BITS[b] >= 5 ? b : BITS[c] >= 5 ? c : BITS[d] >= 5 ? d : 0;
  if (flush && STRAIGHT_TOP[flush]) return (8 << 20) | ((STRAIGHT_TOP[flush] - 1) << 16);

  const quads = a & b & c & d;
  if (quads) {
    const q = HIGHEST[quads];
    return (7 << 20) | (q << 16) | (HIGHEST[all & ~(1 << q)] << 12);
  }

  const trips = (a & b & (c | d)) | (c & d & (a | b));
  const pairs = ((a | b) & (c | d)) | (a & b) | (c & d);
  if (trips) {
    const t = HIGHEST[trips];
    const rest = pairs & ~(1 << t);
    if (rest) return (6 << 20) | (t << 16) | (HIGHEST[rest] << 12);
  }

  if (flush) return (5 << 20) | TOP_FIVE[flush];
  if (STRAIGHT_TOP[all]) return (4 << 20) | ((STRAIGHT_TOP[all] - 1) << 16);

  if (trips) {
    const t = HIGHEST[trips];
    return (3 << 20) | (t << 16) | ((TOP_FIVE[all & ~(1 << t)] & 0xff000) >> 4);
  }
  if (pairs) {
    const p = HIGHEST[pairs];
    const rest = pairs & ~(1 << p);
    if (rest) {
      const q = HIGHEST[rest];
      return (2 << 20) | (p << 16) | (q << 12) | (HIGHEST[all & ~(1 << p) & ~(1 << q)] << 8);
    }
    return (1 << 20) | (p << 16) | ((TOP_FIVE[all & ~(1 << p)] & 0xfff00) >> 4);
  }
  return TOP_FIVE[all];
}

/** Avalia de 5 a 7 cartas. @param {ArrayLike<number>} cards @returns {number} */
export function evaluate(cards) {
  let a = 0, b = 0, c = 0, d = 0;
  for (let i = 0; i < cards.length; i++) {
    const bit = 1 << (cards[i] >> 2);
    switch (cards[i] & 3) {
      case 0: a |= bit; break;
      case 1: b |= bit; break;
      case 2: c |= bit; break;
      default: d |= bit;
    }
  }
  return evaluateMasks(a, b, c, d);
}

/** @param {number} score */
export const categoryOf = (score) => score >> 20;
/** @param {number} score @param {number} i posição do nibble, 0 = mais significativo */
const nibble = (score, i) => (score >> (16 - 4 * i)) & 15;

/**
 * As cinco cartas que formam a melhor mão, ordenadas da mais à menos relevante.
 * @param {number[]} cards 5 a 7 cartas
 */
export function bestFive(cards) {
  const target = evaluate(cards);
  /** @type {number[]} */
  const pick = [];
  /** @returns {number[]|null} */
  const search = (start) => {
    if (pick.length === 5) return evaluate(pick) === target ? pick.slice() : null;
    for (let i = start; i <= cards.length - (5 - pick.length); i++) {
      pick.push(cards[i]);
      const found = search(i + 1);
      if (found) return found;
      pick.pop();
    }
    return null;
  };
  const five = search(0);
  if (!five) throw new Error('bestFive exige de 5 a 7 cartas');
  return orderFive(five, target);
}

/** @param {number[]} five @param {number} score */
function orderFive(five, score) {
  const count = new Array(13).fill(0);
  for (const card of five) count[rankOf(card)]++;
  const wheel = (categoryOf(score) === 4 || categoryOf(score) === 8) && nibble(score, 0) === 3;
  const weight = (r) => (wheel && r === 12 ? -1 : r);
  return five.sort((x, y) => {
    const rx = rankOf(x), ry = rankOf(y);
    return count[ry] - count[rx] || weight(ry) - weight(rx) || y - x;
  });
}

/**
 * Descrição em português, ex.: "Full house: Reis e 4".
 * @param {number} score
 */
export function describe(score) {
  const hi = nibble(score, 0), second = nibble(score, 1);
  switch (categoryOf(score)) {
    case 8: return hi === 12 ? 'Royal flush' : `Straight flush até ${rankName(hi)}`;
    case 7: return `Quadra de ${rankPlural(hi)}`;
    case 6: return `Full house: ${rankPlural(hi)} e ${rankPlural(second)}`;
    case 5: return `Flush, ${rankName(hi)} alto`;
    case 4: return `Sequência até ${rankName(hi)}`;
    case 3: return `Trinca de ${rankPlural(hi)}`;
    case 2: return `Dois pares: ${rankPlural(hi)} e ${rankPlural(second)}`;
    case 1: return `Par de ${rankPlural(hi)}`;
    default: return `Carta alta: ${rankName(hi)}`;
  }
}

/** Nome da mão do jogador mesmo antes do flop. @param {number[]} hole @param {number[]} board */
export function describeHolding(hole, board) {
  if (board.length >= 3) return describe(evaluate([...hole, ...board]));
  const [x, y] = hole;
  if (rankOf(x) === rankOf(y)) return `Par de ${rankPlural(rankOf(x))}`;
  const hi = Math.max(rankOf(x), rankOf(y)), lo = Math.min(rankOf(x), rankOf(y));
  return `${rankName(hi)} e ${rankName(lo)} ${(x & 3) === (y & 3) ? 'do mesmo naipe' : 'de naipes diferentes'}`;
}

/**
 * Gera shared/ai/preflopTable.js: a ordem das 169 mãos iniciais.
 * Combina equidade contra mão aleatória, contra os 25% melhores e em pote de quatro jogadores,
 * mais um bônus de jogabilidade (naipe e conexão), que a equidade pura não captura.
 */
import { writeFileSync } from 'node:fs';
import { evaluate } from '../shared/core/evaluator.js';
import { classIndex, handClass, makeCard } from '../shared/core/cards.js';
import { seededRng } from '../shared/core/rng.js';

const rng = seededRng(20240607);
const TRIALS = 40000;
const classes = [];
for (let hi = 12; hi >= 0; hi--) for (let lo = hi; lo >= 0; lo--) {
  if (hi === lo) classes.push({ cards: [makeCard(hi, 3), makeCard(lo, 2)], combos: 6, hi, lo, suited: false });
  else {
    classes.push({ cards: [makeCard(hi, 3), makeCard(lo, 3)], combos: 4, hi, lo, suited: true });
    classes.push({ cards: [makeCard(hi, 3), makeCard(lo, 2)], combos: 12, hi, lo, suited: false });
  }
}

function equity(hero, opponents, sampler) {
  let total = 0;
  for (let t = 0; t < TRIALS; t++) {
    const used = new Set(hero);
    const take = () => { let c; do c = rng.int(52); while (used.has(c)); used.add(c); return c; };
    const hands = [];
    for (let o = 0; o < opponents; o++) {
      let pair;
      do pair = sampler ? sampler() : [take(), take()]; while (sampler && (used.has(pair[0]) || used.has(pair[1])));
      pair.forEach((c) => used.add(c));
      hands.push(pair);
    }
    const board = [take(), take(), take(), take(), take()];
    const mine = evaluate([...hero, ...board]);
    let ties = 1, lost = false;
    for (const h of hands) {
      const s = evaluate([...h, ...board]);
      if (s > mine) { lost = true; break; }
      if (s === mine) ties++;
    }
    if (!lost) total += 1 / ties;
  }
  return total / TRIALS;
}

for (const c of classes) c.random = equity(c.cards, 1);
const sorted = [...classes].sort((a, b) => b.random - a.random);
const top = new Set();
let mass = 0;
for (const c of sorted) { if (mass / 1326 > 0.25) break; top.add(classIndex(...c.cards)); mass += c.combos; }
const pool = [];
for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) if (top.has(classIndex(a, b))) pool.push([a, b]);

for (const c of classes) {
  c.strong = equity(c.cards, 1, () => pool[rng.int(pool.length)]);
  c.multi = equity(c.cards, 3);
  const gap = c.hi - c.lo;
  const connect = gap === 0 ? 0 : Math.max(0, 5 - gap) * (c.lo >= 2 ? 1 : 0.4);
  c.score = 0.34 * c.random + 0.36 * c.strong + 0.3 * (c.multi * 1.9)
    + (c.suited ? 0.022 : 0) + connect * 0.0035 + (gap === 0 ? 0.03 : 0);
}
classes.sort((a, b) => b.score - a.score);
const percentile = new Array(169).fill(0), random = new Array(169).fill(0);
let seen = 0;
for (const c of classes) {
  const i = classIndex(...c.cards);
  percentile[i] = +((seen + c.combos / 2) / 1326).toFixed(4);
  random[i] = +c.random.toFixed(4);
  seen += c.combos;
}
const rows = (list) => Array.from({ length: 13 }, (_, r) => '  ' + list.slice(r * 13, r * 13 + 13).join(', ')).join(',\n');
writeFileSync(new URL('../shared/ai/preflopTable.js', import.meta.url), `/**
 * Gerado por scripts/gen-preflop.mjs. Não edite à mão.
 * Índices conforme \`classIndex\` (core/cards.js).
 */

/** Percentil da mão inicial: 0 = melhor, 1 = pior. */
export const PREFLOP_PERCENTILE = Float32Array.from([
${rows(percentile)},
]);

/** Equidade contra uma mão aleatória. */
export const PREFLOP_EQUITY = Float32Array.from([
${rows(random)},
]);
`);
console.log(classes.map((c) => handClass(...c.cards)).join(' '));

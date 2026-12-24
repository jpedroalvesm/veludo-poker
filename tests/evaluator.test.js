import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCards, cardCode, freshDeck } from '../shared/core/cards.js';
import { evaluate, categoryOf, describe, bestFive, CATEGORY } from '../shared/core/evaluator.js';
import { seededRng, shuffle } from '../shared/core/rng.js';

const score = (t) => evaluate(parseCards(t));
const cat = (t) => categoryOf(score(t));

test('reconhece todas as categorias', () => {
  assert.equal(cat('As Kd 9h 7c 3s 2d 5h'), CATEGORY.HIGH_CARD);
  assert.equal(cat('As Ad 9h 7c 3s 2d 5h'), CATEGORY.PAIR);
  assert.equal(cat('As Ad 9h 9c 3s 2d 5h'), CATEGORY.TWO_PAIR);
  assert.equal(cat('As Ad Ah 9c 3s 2d 5h'), CATEGORY.TRIPS);
  assert.equal(cat('9s 8d 7h 6c 5s 2d Kh'), CATEGORY.STRAIGHT);
  assert.equal(cat('As Js 9s 6s 3s 2d Kh'), CATEGORY.FLUSH);
  assert.equal(cat('As Ad Ah 9c 9s 2d 5h'), CATEGORY.FULL_HOUSE);
  assert.equal(cat('As Ad Ah Ac 9s 2d 5h'), CATEGORY.QUADS);
  assert.equal(cat('9s 8s 7s 6s 5s 2d Kh'), CATEGORY.STRAIGHT_FLUSH);
  assert.equal(describe(score('As Ks Qs Js Ts 2d 3h')), 'Royal flush');
});

test('frequência exata das categorias nas 2.598.960 mãos de cinco cartas', () => {
  const counts = new Array(9).fill(0);
  const c = new Array(5);
  for (c[0] = 0; c[0] < 48; c[0]++)
    for (c[1] = c[0] + 1; c[1] < 49; c[1]++)
      for (c[2] = c[1] + 1; c[2] < 50; c[2]++)
        for (c[3] = c[2] + 1; c[3] < 51; c[3]++)
          for (c[4] = c[3] + 1; c[4] < 52; c[4]++) counts[evaluate(c) >> 20]++;
  assert.deepEqual(counts, [1302540, 1098240, 123552, 54912, 10200, 5108, 3744, 624, 40]);
});

test('sete cartas equivalem ao melhor subconjunto de cinco', () => {
  const rng = seededRng(7);
  for (let i = 0; i < 3000; i++) {
    const seven = shuffle(freshDeck(), rng).slice(0, 7);
    let best = 0;
    for (let a = 0; a < 7; a++) for (let b = a + 1; b < 7; b++) {
      best = Math.max(best, evaluate(seven.filter((_, k) => k !== a && k !== b)));
    }
    assert.equal(evaluate(seven), best, seven.map(cardCode).join(' '));
    assert.equal(evaluate(bestFive(seven)), best);
  }
});

test('Ás funciona como carta baixa e alta na sequência, sem dar a volta', () => {
  assert.equal(describe(score('As 2d 3h 4c 5s 9d Kh')), 'Sequência até 5');
  assert.equal(describe(score('As Kd Qh Jc Ts 2d 3h')), 'Sequência até Ás');
  assert.equal(cat('Qs Kd Ah 2c 3s 8d 9h'), CATEGORY.HIGH_CARD);
  assert.ok(score('As 2d 3h 4c 5s') < score('2s 3d 4h 5c 6s'));
  assert.ok(score('As 2s 3s 4s 5s') < score('2h 3h 4h 5h 6h'));
});

test('kickers desempatam e cartas irrelevantes não', () => {
  assert.ok(score('As Kd Ah 9c 7s 3d 2h') > score('Ac Qd Ah 9c 7s 3d 2h'));
  assert.equal(score('As 4d Ah Kc Qs Jd 9h'), score('Ac 3d Ah Kc Qs Jd 9h'));
  assert.ok(score('Ks Kd 5h 5c As') > score('Ks Kd 5h 5c Qs'));
  assert.equal(score('Ks Kd 5h 5c 4s 4d As'), score('Kh Kc 5h 5c 4s 4d As'));
  assert.ok(score('9s 9d 9h 2c 2s') > score('8s 8d 8h Ac As'));
  assert.equal(describe(score('9s 9d 9h 4c 4s 4d Ks')), 'Full house: 9 e 4');
  assert.equal(score('As Ad Ah Ac Ks Kd Qh'), score('As Ad Ah Ac Ks Qd Jh'));
});

test('flush usa as cinco maiores cartas do naipe', () => {
  assert.ok(score('As 9s 7s 5s 3s 2s Kd') > score('Ks Qs Js 9s 7s 2d 3d'));
  assert.deepEqual(bestFive(parseCards('As 9s 7s 5s 3s 2s Kd')).map(cardCode), ['As', '9s', '7s', '5s', '3s']);
});

test('bestFive ordena trinca antes do par e o Ás por último na sequência baixa', () => {
  assert.deepEqual(bestFive(parseCards('4c 4s 9s 9d 9h Kd 2s')).map((c) => cardCode(c)[0]).join(''), '99944');
  assert.deepEqual(bestFive(parseCards('As 2d 3h 4c 5s Kd Kh')).map((c) => cardCode(c)[0]).join(''), '5432A');
});

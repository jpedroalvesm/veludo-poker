/** Conteúdo e exercícios do tutorial. As respostas vêm do próprio motor do jogo. */
import { freshDeck } from '../../../shared/core/cards.js';
import { categoryOf, evaluate } from '../../../shared/core/evaluator.js';
import { createHand } from '../../../shared/core/hand.js';
import { buildPots } from '../../../shared/core/pots.js';
import { firstBlinds, nextSeat, seatsAfter } from '../../../shared/core/positions.js';
import { shuffle } from '../../../shared/core/rng.js';
import { rigDeck } from './rigDeck.js';

export const LESSONS = [
  { id: 'cinco', title: 'As cinco melhores', summary: 'Monte a melhor mão com sete cartas à disposição' },
  { id: 'mao', title: 'Sua primeira mão', summary: 'Jogue uma mão guiada, do pré-flop ao showdown' },
  { id: 'posicoes', title: 'Posições e blinds', summary: 'Descubra quem paga, quem fala primeiro e por que isso importa' },
  { id: 'vencedor', title: 'Quem vence?', summary: 'Compare mãos, kickers e empates' },
  { id: 'odds', title: 'Pagar ou desistir', summary: 'Use pot odds e outs para decidir um call' },
  { id: 'potes', title: 'All-in e side pots', summary: 'Veja como o pote se divide quando os stacks são diferentes' },
];

/** Sete cartas em que há algo a montar. @param {import('../../../shared/core/rng.js').Rng} rng */
export function dealSeven(rng) {
  for (;;) {
    const cards = shuffle(freshDeck(), rng).slice(0, 7);
    const category = categoryOf(evaluate(cards));
    // Pares são comuns demais: aparecem só de vez em quando.
    if (category >= 2 || (category === 1 && rng.float() < 0.15)) return { hole: cards.slice(0, 2), board: cards.slice(2), score: evaluate(cards) };
  }
}

/** Duas mãos e um bordo. Um em cada cinco exercícios termina empatado. @param {import('../../../shared/core/rng.js').Rng} rng */
export function whoWins(rng) {
  const wantTie = rng.float() < 0.2;
  for (;;) {
    const c = shuffle(freshDeck(), rng);
    const a = c.slice(0, 2), b = c.slice(2, 4), board = c.slice(4, 9);
    const sa = evaluate([...a, ...board]), sb = evaluate([...b, ...board]);
    if ((sa === sb) !== wantTie) continue;
    if (Math.min(categoryOf(sa), categoryOf(sb)) < 1) continue;
    // Metade dos duelos fica na mesma categoria, em que o kicker decide.
    if (!wantTie && categoryOf(sa) !== categoryOf(sb) && rng.float() < 0.6) continue;
    return { a, b, board, scores: [sa, sb], answer: sa === sb ? 'empate' : sa > sb ? 'a' : 'b' };
  }
}

/**
 * Projeto no turn: pagar compensa? A chance é exata: cartas do river que completam sequência ou melhor.
 * @param {import('../../../shared/core/rng.js').Rng} rng
 */
export function potOddsSpot(rng) {
  for (;;) {
    const deck = shuffle(freshDeck(), rng);
    const hole = deck.slice(0, 2), board = deck.slice(2, 6), rest = deck.slice(6);
    if (categoryOf(evaluate([...hole, ...board])) > 0) continue;
    const outs = rest.filter((c) => categoryOf(evaluate([...hole, ...board, c])) >= 4 && categoryOf(evaluate([...board, c])) < 4).length;
    if (outs < 4) continue;
    const pot = (4 + rng.int(16)) * 100;
    const bet = Math.max(100, Math.round((pot * [0.2, 0.33, 0.5, 0.75, 1][rng.int(5)]) / 50) * 50);
    const chance = outs / rest.length, need = bet / (pot + bet * 2);
    if (Math.abs(chance - need) < 0.025) continue; // evita casos de cara ou coroa
    return { hole, board, outs, unseen: rest.length, pot, bet, chance, need, call: chance > need };
  }
}

/** All-in de três jogadores: quanto recebe quem tem a melhor mão? @param {import('../../../shared/core/rng.js').Rng} rng */
export function sidePotSpot(rng) {
  const short = (2 + rng.int(8)) * 100;
  const middle = short + (2 + rng.int(8)) * 100;
  const big = middle + (1 + rng.int(6)) * 100;
  const stacks = [short, middle, big];
  const best = rng.int(2); // 0: vence o stack curto; 1: vence o do meio
  const pots = potsFor(stacks);
  const answer = best === 0 ? pots[0].amount : pots[0].amount + pots[1].amount;
  const total = short + middle + big;
  const wrong = [stacks[best] * 2, total, pots[1].amount, answer + short].filter((v) => v !== answer);
  const options = shuffle([answer, ...[...new Set(wrong)].slice(0, 2)], rng);
  return { stacks, best, pots, answer, options };
}

/** Potes de um all-in geral; a sobra do maior stack é devolvida. @param {number[]} stacks */
export function potsFor(stacks) {
  const sorted = [...stacks].sort((a, b) => b - a);
  return buildPots(stacks.map((s, seat) => ({ seat, committed: Math.min(s, sorted[1]), folded: false })));
}

const SIX = [0, 1, 2, 3, 4, 5];
/** Perguntas sobre posição para um botão qualquer em mesa de seis. @param {number} button */
export function positionQuestions(button) {
  const blinds = firstBlinds(button, SIX);
  const after = seatsAfter(button, SIX);
  return [
    { ask: 'Quem paga o small blind?', seat: blinds.sb, why: 'O primeiro à esquerda do dealer paga o small blind, metade da aposta mínima.' },
    { ask: 'Quem paga o big blind?', seat: blinds.bb, why: 'O segundo à esquerda do dealer paga o big blind, que define a aposta mínima da mão.' },
    { ask: 'Quem fala primeiro no pré-flop?', seat: nextSeat(blinds.bb, SIX), why: 'Os blinds já apostaram; por isso, a fala começa logo depois do big blind.' },
    { ask: 'Quem fala primeiro depois do flop?', seat: after[0], why: 'Do flop em diante, começa quem estiver à esquerda do dealer. Falar antes é uma desvantagem.' },
    { ask: 'Quem fala por último depois do flop?', seat: button, why: 'O dealer decide sabendo o que todos fizeram. É a posição em que se pode jogar mais mãos.' },
  ];
}

/**
 * Mão guiada: assento 0 é o jogador, no botão.
 * @type {{ seats: any[], steps: Array<{ before: Array<[number, string, number?]>, play: [string, number?], text: string, wrong: Record<string, string> }>, end: string }}
 */
export const GUIDED = {
  seats: [
    { id: 'voce', kind: 'human', name: 'Você' }, { id: 'greta', kind: 'bot', name: 'Greta', avatar: 'greta', style: 'tightPassive' },
    { id: 'beto', kind: 'bot', name: 'Tio Beto', avatar: 'beto', style: 'loosePassive' }, { id: 'dante', kind: 'bot', name: 'Dante', avatar: 'dante', style: 'lag' },
  ],
  /** Cada passo aplica ações dos adversários e pede uma ação do jogador. */
  steps: [
    {
      before: [[3, 'raise', 300]], play: ['raise', 900],
      text: 'Você é o dealer e recebeu ás e rei, uma das melhores mãos iniciais. Greta e Tio Beto pagaram os blinds, e Dante aumentou para 300. Reaumente para 900 e faça as mãos fracas pagarem caro.',
      wrong: { fold: 'Ás e rei é forte demais para desistir aqui.', call: 'Pagar é aceitável, mas aumentar enche o pote quando você está na frente e isola um só adversário.' },
    },
    {
      before: [[1, 'fold'], [2, 'fold'], [3, 'call'], [3, 'check']], play: ['bet', 1000],
      text: 'Só Dante pagou. O flop trouxe um rei: você tem o par mais alto com o melhor kicker, a carta que desempata. Dante passou. Aposte 1.000, cerca de metade do pote, para receber de pares menores.',
      wrong: { check: 'Passar dá uma carta de graça. Com a melhor mão provável, aposte por valor.' },
    },
    {
      before: [[3, 'call'], [3, 'bet', 1500]], play: ['call'],
      text: 'O turn repetiu o 8, e Dante saiu apostando 1.500 em um pote de 3.950. Para pagar, você precisa vencer uma em cada cinco vezes, e seu par de reis ganha muito mais do que isso. Pague.',
      wrong: { fold: 'Você teria de vencer só cerca de 22% das vezes. Desistir aqui joga dinheiro fora.', raise: 'Um raise faria as mãos piores desistirem e deixaria só as melhores na mão.' },
    },
    {
      before: [[3, 'check']], play: ['check'],
      text: 'O river não mudou nada e Dante passou. Você pode passar também e ir ao showdown, em que as cartas são comparadas.',
      wrong: { bet: 'Apostar também seria razoável. Aqui, passe para ver como funciona o showdown.' },
    },
  ],
  end: 'Os dois têm par de reis e o par de 8 da mesa. O desempate é a quinta carta: seu ás supera a dama de Dante, e o pote é seu. É para isso que serve um bom kicker.',
};

/** @returns {import('../../../shared/core/hand.js').HandState} */
export function guidedHand() {
  const seats = [0, 1, 2, 3];
  const blinds = firstBlinds(0, seats);
  return createHand({
    sb: 50, bb: 100, blinds, players: seats.map((seat) => ({ seat, id: GUIDED.seats[seat].id, stack: 10000 })),
    deck: rigDeck({ order: seatsAfter(0, seats), holes: { 0: 'Ah Kd', 3: 'Kh Qs' }, board: 'Kc 8h 3s 8d 2c' }),
  }).hand;
}

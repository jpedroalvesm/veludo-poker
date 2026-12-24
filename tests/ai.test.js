/** IA: jogo limpo, legalidade das ações e coerência estratégica. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { decide } from '../shared/ai/bot.js';
import { equity, fastRng, openOdds } from '../shared/ai/equity.js';
import { observeHand } from '../shared/ai/opponentModel.js';
import { BOTS, LEVELS, STYLES } from '../shared/ai/profiles.js';
import { buildView } from '../shared/ai/view.js';
import { freshDeck, parseCards } from '../shared/core/cards.js';
import { applyAction, createHand } from '../shared/core/hand.js';
import { firstBlinds } from '../shared/core/positions.js';
import { seededRng, shuffle } from '../shared/core/rng.js';
import { validateAction } from '../shared/core/rules.js';
import { setup } from './helpers.js';

const deal = (n, seed, stack = 10000) => createHand({
  sb: 50, bb: 100, blinds: firstBlinds(seed % n, [...Array(n).keys()]),
  players: Array.from({ length: n }, (_, seat) => ({ seat, id: `p${seat}`, stack: typeof stack === 'function' ? stack(seat) : stack })),
  deck: shuffle(freshDeck(), seededRng(seed)),
}).hand;

test('a visão da IA não contém baralho nem cartas alheias', () => {
  const hand = deal(6, 1);
  const view = buildView(hand, hand.toAct, { models: {} });
  assert.deepEqual(view.hole, hand.players.find((p) => p.seat === hand.toAct).hole);
  assert.ok(!('deck' in view) && !('deckPos' in view));
  for (const p of view.players) assert.ok(!('hole' in p), 'nenhum jogador expõe cartas');
  // Nenhuma lista na visão pode referenciar o estado interno.
  view.board.push(0); view.players[0].stack = -1; view.hole[0] = 99;
  assert.equal(hand.board.length, 0);
  assert.ok(hand.players[0].stack > 0 && hand.players.every((p) => !p.hole.includes(99)));
});

test('trocar as cartas ocultas não muda a decisão', () => {
  for (const level of Object.keys(LEVELS)) {
    for (let seed = 1; seed <= 12; seed++) {
      const hand = deal(4, seed);
      const pace = seededRng(seed);
      for (let i = 0; i < seed % 7 && hand.toAct !== null; i++) applyAction(hand, hand.toAct, decide(buildView(hand, hand.toAct), { style: 'loosePassive', level: 'easy', seed: 1 }, pace));
      if (hand.toAct === null) continue;
      const seat = hand.toAct;
      // Mesmo estado público com outras cartas nas mãos dos adversários e outro baralho.
      const other = structuredClone(hand);
      const known = new Set([...hand.board, ...hand.players.find((p) => p.seat === seat).hole]);
      const rest = shuffle(freshDeck().filter((c) => !known.has(c)), seededRng(seed + 500));
      for (const p of other.players) if (p.seat !== seat) p.hole = rest.splice(0, 2);
      other.deck = [...known, ...rest];
      const profile = { style: 'balanced', level, seed: 7 };
      assert.deepEqual(decide(buildView(other, seat), profile, seededRng(3)), decide(buildView(hand, seat), profile, seededRng(3)), `${level}, baralho ${seed}`);
    }
  }
});

test('o modelo de adversários só aprende com cartas mostradas', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const hand = deal(3, seed), rng = seededRng(seed);
    while (hand.toAct !== null) applyAction(hand, hand.toAct, decide(buildView(hand, hand.toAct), { style: 'lag', level: 'easy', seed: 1 }, rng));
    const hidden = structuredClone(hand);
    for (const p of hidden.players) if (!hand.revealed && !hand.result.showdown.some((s) => s.seat === p.seat && s.shown)) p.hole = [0, 1];
    const a = {}, b = {};
    observeHand(a, hand);
    observeHand(b, hidden);
    assert.deepEqual(a, b);
  }
});

test('todas as combinações de estilo e nível jogam só ações válidas', () => {
  let decisions = 0;
  for (const style of Object.keys(STYLES)) {
    for (const level of Object.keys(LEVELS)) {
      for (let seed = 1; seed <= 6; seed++) {
        const hand = deal(2 + (seed % 5), seed * 31, (seat) => 150 + ((seed * 977 + seat * 3331) % 12000));
        const rng = seededRng(seed);
        while (hand.toAct !== null) {
          const action = decide(buildView(hand, hand.toAct), { style, level, seed }, rng);
          validateAction(hand, hand.toAct, action); // lança erro se for ilegal
          applyAction(hand, hand.toAct, action);
          assert.ok(++decisions < 20000);
        }
      }
    }
  }
  assert.ok(decisions > 500);
});

test('equidade por Monte Carlo confere com valores conhecidos', () => {
  const versus = (a, b) => openOdds([parseCards(a), parseCards(b)], [], fastRng(5))[0];
  assert.ok(Math.abs(versus('As Ah', 'Ks Kh') - 0.826) < 0.03);
  assert.ok(Math.abs(versus('As Ks', 'Qh Qd') - 0.46) < 0.03);
  assert.ok(Math.abs(versus('2c 2d', 'Ah Ks') - 0.52) < 0.03);
  const river = openOdds([parseCards('As Ad'), parseCards('Kc Kd')], parseCards('2h 7s 9c Js Kh'), fastRng(1));
  assert.deepEqual(river, [0, 1]);
  const split = openOdds([parseCards('2c 3d'), parseCards('2d 3c')], parseCards('Ts Js Qs Ks As'), fastRng(1));
  assert.deepEqual(split, [0.5, 0.5]);
});

test('níveis altos não desistem de mãos imbatíveis nem pagam caro sem nada', () => {
  for (const level of ['hard', 'expert']) {
    for (let seed = 1; seed <= 8; seed++) {
      const { hand } = setup({ stacks: [10000, 10000], button: 0, holes: { 0: 'As Ks', 1: '7h 7d' }, board: 'Qs Js Ts 2d 3c' });
      applyAction(hand, 0, { type: 'call' }); applyAction(hand, 1, { type: 'check' });
      applyAction(hand, 1, { type: 'bet', amount: 200 });
      const nuts = decide(buildView(hand, 0), { style: 'tightPassive', level, seed }, seededRng(seed));
      assert.notEqual(nuts.type, 'fold', 'royal flush nunca desiste');

      const air = setup({ stacks: [10000, 10000], button: 0, holes: { 0: '7c 2d', 1: 'As Ah' }, board: 'Ks Qh Js 9s 4s' }).hand;
      applyAction(air, 0, { type: 'call' }); applyAction(air, 1, { type: 'check' });
      applyAction(air, 1, { type: 'bet', amount: 9900 });
      assert.equal(decide(buildView(air, 0), { style: 'balanced', level, seed }, seededRng(seed)).type, 'fold', 'não paga all-in sem par nem projeto');
    }
  }
});

test('o elenco cobre os seis estilos com nomes únicos', () => {
  assert.equal(new Set(BOTS.map((b) => b.name)).size, BOTS.length);
  for (const style of Object.keys(STYLES)) assert.ok(BOTS.filter((b) => b.style === style).length >= 3);
});

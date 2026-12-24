import test from 'node:test';
import assert from 'node:assert/strict';
import { setup, play, stacksOf, totalChips } from './helpers.js';
import { legalActions, validateAction, IllegalActionError, potTotal } from '../shared/core/rules.js';
import { applyAction } from '../shared/core/hand.js';
import { buildPots, splitPot } from '../shared/core/pots.js';
import { cardCode, freshDeck } from '../shared/core/cards.js';
import { seededRng, secureRng, shuffle } from '../shared/core/rng.js';
import { firstBlinds, deadButton, positionNames } from '../shared/core/positions.js';
import { createHand } from '../shared/core/hand.js';

const rejects = (fn, code) => assert.throws(fn, (e) => e instanceof IllegalActionError && e.code === code);

test('blinds, distribuição e ordem dos turnos com quatro jogadores', () => {
  const { hand } = setup({ stacks: [1000, 1000, 1000, 1000], button: 0 });
  assert.deepEqual(stacksOf(hand), [1000, 950, 900, 1000]);
  assert.equal(hand.toAct, 3, 'pré-flop começa após o big blind');
  assert.ok(hand.players.every((p) => p.hole.length === 2));
  assert.equal(new Set(hand.players.flatMap((p) => p.hole)).size, 8);
  play(hand, [[3, 'call'], [0, 'call'], [1, 'call']]);
  assert.equal(hand.toAct, 2, 'o big blind tem a opção');
  assert.equal(legalActions(hand).canCheck, true);
  assert.equal(legalActions(hand).canRaise, true);
  play(hand, [[2, 'check']]);
  assert.equal(hand.phase, 'flop');
  assert.equal(hand.board.length, 3);
  assert.equal(hand.toAct, 1, 'pós-flop começa à esquerda do botão');
  play(hand, [[1, 'check'], [2, 'check'], [3, 'check'], [0, 'check']]);
  assert.equal(hand.phase, 'turn');
  play(hand, [[1, 'check'], [2, 'check'], [3, 'check'], [0, 'check']]);
  assert.equal(hand.phase, 'river');
  assert.equal(hand.board.length, 5);
});

test('heads-up: o botão é o small blind, abre o pré-flop e fecha o pós-flop', () => {
  const { hand } = setup({ stacks: [1000, 1000], button: 1 });
  assert.deepEqual(stacksOf(hand), [900, 950]);
  assert.equal(hand.toAct, 1);
  play(hand, [[1, 'call'], [0, 'check']]);
  assert.equal(hand.toAct, 0);
});

test('todos desistem: o big blind leva os blinds e recebe de volta o que não foi pago', () => {
  const { hand } = setup({ stacks: [1000, 1000, 1000] });
  const events = play(hand, [[0, 'fold'], [1, 'fold']]);
  assert.deepEqual(stacksOf(hand), [1000, 950, 1050]);
  assert.equal(events.find((e) => e.t === 'uncalled').amount, 50);
  assert.equal(hand.result.showdown.length, 0);
});

test('apostas inválidas são recusadas sem alterar o estado', () => {
  const { hand } = setup({ stacks: [1000, 1000, 1000] });
  const before = JSON.stringify(hand);
  rejects(() => applyAction(hand, 1, { type: 'call' }), 'OUT_OF_TURN');
  rejects(() => applyAction(hand, 0, { type: 'check' }), 'CANNOT_CHECK');
  rejects(() => applyAction(hand, 0, { type: 'bet', amount: 300 }), 'MUST_RAISE');
  rejects(() => applyAction(hand, 0, { type: 'raise', amount: 150 }), 'BELOW_MINIMUM');
  rejects(() => applyAction(hand, 0, { type: 'raise', amount: 1001 }), 'OVER_STACK');
  rejects(() => applyAction(hand, 0, { type: 'raise', amount: 250.5 }), 'INVALID_AMOUNT');
  rejects(() => applyAction(hand, 0, { type: 'raise', amount: NaN }), 'INVALID_AMOUNT');
  rejects(() => applyAction(hand, 0, { type: 'raise' }), 'INVALID_AMOUNT');
  rejects(() => applyAction(hand, 0, /** @type {any} */ ({ type: 'xyz' })), 'UNKNOWN_ACTION');
  assert.equal(JSON.stringify(hand), before);
  play(hand, [[0, 'call'], [1, 'call'], [2, 'check']]);
  rejects(() => applyAction(hand, 1, { type: 'call' }), 'NOTHING_TO_CALL');
  rejects(() => applyAction(hand, 1, { type: 'raise', amount: 200 }), 'MUST_BET');
  rejects(() => applyAction(hand, 1, { type: 'bet', amount: 99 }), 'BELOW_MINIMUM');
});

test('aumento mínimo acompanha o último aumento completo', () => {
  const { hand } = setup({ stacks: [5000, 5000, 5000] });
  assert.equal(legalActions(hand).minTo, 200);
  play(hand, [[0, 'raise', 350]]);
  assert.equal(legalActions(hand).minTo, 600, '350 + aumento de 250');
  play(hand, [[1, 'raise', 1000]]);
  assert.equal(legalActions(hand).minTo, 1650);
});

test('all-in curto não reabre a ação para quem já agiu', () => {
  const { hand } = setup({ stacks: [5000, 5000, 5000, 1200], button: 0 });
  play(hand, [[3, 'call'], [0, 'call'], [1, 'call'], [2, 'check']]);
  play(hand, [[1, 'bet', 1000], [2, 'call'], [3, 'allin']]);
  assert.equal(hand.currentBet, 1100);
  assert.equal(legalActions(hand).canRaise, true, 'quem ainda não agiu pode aumentar');
  assert.equal(legalActions(hand).minTo, 2100);
  play(hand, [[0, 'call']]);
  assert.equal(hand.toAct, 1);
  assert.equal(legalActions(hand).canRaise, false);
  rejects(() => validateAction(hand, 1, { type: 'raise', amount: 3000 }), 'RAISE_CLOSED');
  rejects(() => validateAction(hand, 1, { type: 'allin' }), 'RAISE_CLOSED');
});

test('all-ins curtos somados reabrem a ação', () => {
  const { hand } = setup({ stacks: [5000, 5000, 260, 330], button: 0 });
  play(hand, [[3, 'call'], [0, 'call'], [1, 'call'], [2, 'check']]);
  play(hand, [[1, 'bet', 100], [2, 'allin'], [3, 'allin'], [0, 'call']]);
  assert.equal(hand.currentBet, 230);
  assert.equal(hand.toAct, 1);
  assert.equal(legalActions(hand).canRaise, true, '230 - 100 >= aumento mínimo de 100');
});

test('all-in de três stacks forma pote principal e secundário', () => {
  const { hand } = setup({
    stacks: [300, 1000, 2000], button: 0,
    holes: { 0: 'As Ad', 1: 'Ks Kd', 2: 'Qs Qd' }, board: '2c 7h 9c Jh 3s',
  });
  const events = play(hand, [[0, 'allin'], [1, 'allin'], [2, 'call']]);
  assert.equal(hand.phase, 'complete');
  assert.deepEqual(hand.result.pots.map((p) => p.amount), [900, 1400]);
  assert.deepEqual(hand.result.pots.map((p) => p.eligible), [[0, 1, 2], [1, 2]]);
  assert.deepEqual(stacksOf(hand), [900, 1400, 1000]);
  assert.equal(events.filter((e) => e.t === 'street').length, 3, 'o bordo é completado');
  assert.equal(events.filter((e) => e.t === 'reveal').length, 1);
});

test('três potes com vencedores diferentes e fichas de quem desistiu', () => {
  const { hand } = setup({
    stacks: [5000, 5000, 200, 600, 1200], button: 0, sb: 50, bb: 100,
    holes: { 0: '7s 2d', 1: 'Js Jd', 2: 'As Ad', 3: 'Ks Kd', 4: 'Qs Qd' }, board: '3c 8h 9c 4h 5s',
  });
  // 2 é o big blind com 200; 3 e 4 vão all-in; 0 paga e desiste no flop.
  play(hand, [[3, 'allin'], [4, 'allin'], [0, 'call'], [1, 'call'], [2, 'allin']]);
  play(hand, [[1, 'bet', 500], [0, 'fold']]);
  assert.equal(hand.phase, 'complete');
  assert.deepEqual(hand.result.pots.map((p) => p.amount), [1000, 1600, 1800]);
  assert.deepEqual(stacksOf(hand), [3800, 3800, 1000, 1600, 1800]);
});

test('empate divide o pote e a ficha indivisível vai para quem está à esquerda do botão', () => {
  const { hand } = setup({
    stacks: [1000, 1000, 1000], button: 0, sb: 5, bb: 10,
    holes: { 0: 'As Kd', 1: 'Ah Kc', 2: '2s 7d' }, board: 'Qc Jh Td 3s 4h',
  });
  play(hand, [[0, 'raise', 25], [1, 'call'], [2, 'call']]);
  play(hand, [[1, 'bet', 10], [2, 'fold'], [0, 'call']]);
  play(hand, [[1, 'check'], [0, 'check'], [1, 'check'], [0, 'check']]);
  assert.equal(hand.result.pots[0].amount, 95);
  assert.deepEqual(hand.result.pots[0].shares, { 0: 47, 1: 48 });
  assert.equal(totalChips(hand), 3000);
});

test('bordo joga: todos empatam', () => {
  const { hand } = setup({
    stacks: [500, 500, 500], holes: { 0: '2s 3d', 1: '2h 3c', 2: '4s 5d' }, board: 'As Ks Qs Js Ts',
  });
  play(hand, [[0, 'allin'], [1, 'call'], [2, 'call']]);
  assert.deepEqual(stacksOf(hand), [500, 500, 500]);
});

test('big blind menor que o valor cheio: a aposta a pagar continua sendo o big blind', () => {
  const { hand } = setup({ stacks: [1000, 1000, 30], holes: { 0: '7s 2d', 1: '8s 3d', 2: 'As Ad' }, board: 'Kc Qh 9d 5s 4h' });
  assert.equal(legalActions(hand).toCall, 100);
  play(hand, [[0, 'call'], [1, 'call']]);
  assert.equal(hand.phase, 'flop');
  play(hand, [[1, 'check'], [0, 'check'], [1, 'check'], [0, 'check'], [1, 'check'], [0, 'check']]);
  assert.deepEqual(hand.result.pots.map((p) => p.amount), [90, 140]);
  assert.equal(hand.players[2].stack, 90);
});

test('blind all-in no heads-up: sem decisão possível, o bordo corre direto', () => {
  const { hand } = setup({ stacks: [1000, 40], button: 1, holes: { 0: '2s 7d', 1: 'As Ad' }, board: 'Kc Qh 9d 5s 4h' });
  assert.equal(hand.phase, 'complete');
  assert.deepEqual(stacksOf(hand), [960, 80]);
});

test('BB ante entra no pote principal e não altera a aposta a pagar', () => {
  const { hand } = setup({ stacks: [1000, 1000, 1000], ante: 100 });
  assert.equal(potTotal(hand), 250);
  assert.equal(legalActions(hand).toCall, 100);
  play(hand, [[0, 'fold'], [1, 'fold']]);
  assert.deepEqual(stacksOf(hand), [1000, 950, 1050]);
});

test('showdown: agressor mostra primeiro e o perdedor pode ocultar', () => {
  const { hand } = setup({
    stacks: [1000, 1000, 1000], holes: { 0: '7s 6d', 1: 'As Ad', 2: 'Ks Kd' }, board: '2c 8h 9c Jh 3s',
  });
  play(hand, [[0, 'call'], [1, 'call'], [2, 'check']]);
  play(hand, [[1, 'check'], [2, 'check'], [0, 'check'], [1, 'check'], [2, 'check'], [0, 'check']]);
  const events = play(hand, [[1, 'bet', 100], [2, 'call'], [0, 'call']]);
  const show = events.find((e) => e.t === 'showdown').hands;
  assert.deepEqual(show.map((h) => [h.seat, h.shown]), [[1, true], [2, false], [0, false]]);
  assert.equal(show[1].cards, null, 'cartas ocultas não vazam no evento');
});

test('potes: camadas, fusão de níveis iguais e divisão com sobra', () => {
  const pots = buildPots([
    { seat: 0, committed: 100, folded: true }, { seat: 1, committed: 50, folded: false },
    { seat: 2, committed: 200, folded: false }, { seat: 3, committed: 200, folded: false },
  ]);
  assert.deepEqual(pots.map((p) => p.amount), [200, 350]);
  assert.deepEqual(pots[0].contributions, { 0: 50, 1: 50, 2: 50, 3: 50 });
  assert.deepEqual(splitPot(101, [0, 2, 3], [2, 3, 0]), { 2: 34, 3: 34, 0: 33 });
});

test('botão morto: ninguém paga o big blind duas vezes seguidas', () => {
  let b = firstBlinds(0, [0, 1, 2, 3]);
  assert.deepEqual([b.button, b.sb, b.bb], [0, 1, 2]);
  b = deadButton(b, [0, 1, 3]); // o big blind (2) foi eliminado
  assert.deepEqual([b.button, b.sb, b.bb], [1, null, 3]);
  b = deadButton(b, [0, 1, 3]);
  assert.deepEqual([b.button, b.sb, b.bb], [2, 3, 0], 'botão morto no assento vazio');
  b = deadButton(b, [0, 1]);
  assert.deepEqual([b.button, b.sb, b.bb], [0, 0, 1], 'heads-up ajusta o botão');
});

test('mão com small blind morto segue a ordem correta', () => {
  const { hand } = setup({ stacks: [1000, 1000, 0, 1000], blinds: { button: 1, sb: null, bb: 3, sbMark: 2 } });
  assert.equal(potTotal(hand), 100);
  assert.equal(hand.toAct, 0);
  play(hand, [[0, 'call'], [1, 'call'], [3, 'check']]);
  assert.equal(hand.toAct, 3);
});

test('nomes de posição de 2 a 9 jogadores', () => {
  for (let n = 2; n <= 9; n++) {
    const seats = Array.from({ length: n }, (_, i) => i);
    const names = Object.values(positionNames(seats, firstBlinds(0, seats)));
    assert.equal(new Set(names).size, n, `${n} jogadores: ${names}`);
  }
});

test('embaralhamento é uma permutação e é uniforme (qui-quadrado)', () => {
  for (const rng of [secureRng(), seededRng(42)]) {
    const n = 20000;
    const first = new Array(52).fill(0), last = new Array(52).fill(0);
    for (let i = 0; i < n; i++) {
      const d = shuffle(freshDeck(), rng);
      first[d[0]]++; last[d[51]]++;
    }
    for (const counts of [first, last]) {
      const e = n / 52;
      const chi = counts.reduce((s, c) => s + (c - e) ** 2 / e, 0);
      assert.ok(chi < 105, `qui-quadrado ${chi.toFixed(1)} (51 graus de liberdade)`);
    }
    assert.equal(new Set(shuffle(freshDeck(), rng)).size, 52);
  }
});

test('invariantes em 20 mil mãos aleatórias: fichas conservadas, turnos e término', () => {
  const rng = seededRng(2024);
  for (let k = 0; k < 20000; k++) {
    const n = 2 + rng.int(8);
    const stacks = Array.from({ length: n }, () => 1 + rng.int(rng.int(3) ? 3000 : 150));
    const seats = stacks.map((_, i) => i);
    const { hand } = createHand({
      sb: 50, bb: 100, ante: rng.int(3) ? 0 : 100, blinds: firstBlinds(rng.int(n), seats),
      players: seats.map((s) => ({ seat: s, id: `p${s}`, stack: stacks[s] })), deck: shuffle(freshDeck(), rng),
    });
    const total = stacks.reduce((a, b) => a + b, 0);
    let steps = 0;
    while (hand.phase !== 'complete') {
      assert.ok(++steps < 400, 'a mão precisa terminar');
      const legal = legalActions(hand);
      const me = hand.players.find((p) => p.seat === hand.toAct);
      assert.ok(!me.folded && !me.allIn && me.stack > 0);
      const roll = rng.int(10);
      let action;
      if ((legal.canBet || legal.canRaise) && roll < 3) {
        action = { type: legal.canBet ? 'bet' : 'raise', amount: legal.minTo + rng.int(legal.maxTo - legal.minTo + 1) };
      } else if (roll === 9 && !legal.canCheck) action = { type: 'fold' };
      else if (roll === 8 && (legal.canBet || legal.canRaise || legal.callIsAllIn)) action = { type: 'allin' };
      else action = { type: legal.canCheck ? 'check' : 'call' };
      applyAction(hand, hand.toAct, action);
      assert.equal(totalChips(hand), total);
    }
    assert.equal(Object.values(hand.result.net).reduce((a, b) => a + b, 0), 0);
    assert.ok(hand.players.every((p) => p.stack >= 0));
    const paid = hand.result.pots.flatMap((p) => Object.values(p.shares)).reduce((a, b) => a + b, 0);
    assert.equal(paid, hand.players.reduce((s, p) => s + p.committed + p.dead, 0));
  }
});

test('estado é JSON puro: salvar e retomar no meio da mão dá o mesmo resultado', () => {
  const make = () => setup({ stacks: [2000, 2000, 2000], holes: { 0: 'As Kd', 1: 'Qs Qd', 2: '9h 8h' }, board: '7h 6c 2h Ah 3s' }).hand;
  const moves = [[0, 'raise', 300], [1, 'call'], [2, 'call'], [1, 'check'], [2, 'bet', 400], [0, 'call'], [1, 'fold'], [2, 'check'], [0, 'check'], [2, 'allin'], [0, 'fold']];
  const straight = make();
  play(straight, moves);
  let resumed = make();
  for (const m of moves) {
    resumed = JSON.parse(JSON.stringify(resumed));
    play(resumed, [m]);
  }
  assert.deepEqual(resumed, straight);
  assert.ok(resumed.board.every((c) => cardCode(c)));
});

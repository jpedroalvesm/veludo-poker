/** Sessões: torneio, heads-up, cash, recompra, saída e conservação de fichas. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { seededRng } from '../shared/core/rng.js';
import { legalActions } from '../shared/core/rules.js';
import { HUMAN_ID, act, activeSeats, createSession, currentLevel, human, humanNet, leave, rebuy, settleHand, startHand } from '../shared/game/session.js';
import { blindLevel, payouts } from '../shared/game/structure.js';

const people = (n) => Array.from({ length: n }, (_, i) => (i ? { id: `b${i}`, kind: 'bot', name: `Bot ${i}`, avatar: 'x', style: 'tag', level: 'easy' } : { id: HUMAN_ID, kind: 'human', name: 'Você', avatar: 'j1' }));
const make = (mode, n, extra = {}, seed = 1) => createSession({ mode, sb: 50, bb: 100, stack: 2000, buyIn: mode === 'tournament' ? 1000 : 2000, pace: 'hyper', antes: true, clock: 0, ...extra }, people(n), seededRng(seed));

/** Jogador aleatório que vai all-in com frequência, para as partidas acabarem. */
function randomAction(hand, rng) {
  const l = legalActions(hand);
  const x = rng.float();
  if ((l.canBet || l.canRaise) && x < 0.3) return { type: l.canBet ? 'bet' : 'raise', amount: rng.float() < 0.5 ? l.maxTo : l.minTo + rng.int(l.maxTo - l.minTo + 1) };
  if (l.canCheck) return { type: 'check' };
  return x < 0.62 ? { type: 'call' } : { type: 'fold' };
}
function playHand(session, rng) {
  startHand(session, rng);
  while (session.hand.toAct !== null) act(session, session.hand.toAct, randomAction(session.hand, rng));
  return settleHand(session);
}
const chipsInPlay = (s) => s.seats.reduce((n, x) => n + x.stack, 0);

test('torneios inteiros terminam com colocações e prêmios corretos', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const n = 2 + (seed % 8), rng = seededRng(seed);
    const s = make('tournament', n, {}, seed);
    let hands = 0;
    while (s.status === 'playing') {
      playHand(s, rng);
      assert.equal(chipsInPlay(s), n * 2000, 'fichas se conservam');
      assert.ok(++hands < 2000, 'o torneio precisa acabar');
    }
    assert.equal(s.seats.reduce((sum, x) => sum + x.prize, 0), n * 1000, 'os prêmios somam a arrecadação');
    const places = s.seats.map((x) => x.place).sort((a, b) => a - b);
    assert.equal(places[0], 1);
    places.forEach((p, i) => assert.ok(p === i + 1 || p === places[i - 1], 'colocações em sequência, com empates'));
  }
});

test('blinds do torneio sobem no ritmo escolhido e o ante entra no 4º nível', () => {
  const s = make('tournament', 9, { stack: 100000 }), rng = seededRng(3);
  const levels = [];
  for (let i = 0; i < 16; i++) { startHand(s, rng); levels.push(currentLevel(s)); while (s.hand.toAct !== null) act(s, s.hand.toAct, legalActions(s.hand).canCheck ? { type: 'check' } : { type: 'fold' }); settleHand(s); }
  assert.deepEqual(levels.map((l) => l.index), [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3]);
  assert.equal(levels[11].ante, 0);
  assert.equal(levels[12].ante, levels[12].bb);
  for (let i = 1; i < 30; i++) assert.ok(blindLevel(100, i, true).bb > blindLevel(100, i - 1, true).bb, `nível ${i} sobe`);
});

test('premiação soma exatamente o total, inclusive com valores quebrados', () => {
  for (let n = 2; n <= 9; n++) for (const pool of [n * 7, n * 333, n * 1001]) assert.equal(payouts(pool, n).reduce((a, b) => a + b, 0), pool);
});

test('dois eliminados na mesma mão são classificados pelo stack inicial', () => {
  const s = make('tournament', 3);
  s.seats[0].stack = 3000; s.seats[1].stack = 2000; s.seats[2].stack = 1000;
  startHand(s, seededRng(5));
  const { hand } = s;
  for (const p of hand.players) p.stack = p.seat === 0 ? 6000 : 0;
  Object.assign(hand, { phase: 'complete', toAct: null, result: { pots: [], showdown: [], net: {} } });
  const info = settleHand(s);
  assert.equal(info.finished, true);
  assert.deepEqual(s.seats.map((x) => x.place), [1, 2, 3]);
});

test('cash game: bots recompram, o jogador só recompra entre mãos e até o limite', () => {
  const s = make('cash', 4), rng = seededRng(8);
  for (let i = 0; i < 300 && human(s).stack > 0; i++) playHand(s, rng);
  assert.equal(activeSeats(s).length, 4);
  assert.equal(chipsInPlay(s), s.seats.reduce((n, x) => n + x.invested, 0), 'fichas na mesa = fichas compradas');
  human(s).stack = 500;
  assert.throws(() => rebuy(s, 0, 1600), /limite/);
  rebuy(s, 0, 1500);
  assert.equal(human(s).stack, 2000);
  startHand(s, rng);
  assert.throws(() => rebuy(s, 0, 10), /entre mãos/);
  assert.throws(() => rebuy(make('tournament', 3), 0, 100), /não permite/);
});

test('sair no meio de uma mão deixa no pote o que já foi apostado', () => {
  const s = make('cash', 3), rng = seededRng(2);
  startHand(s, rng);
  while (s.hand.toAct !== 0) act(s, s.hand.toAct, { type: 'call' });
  act(s, 0, legalActions(s.hand).canCheck ? { type: 'check' } : { type: 'call' });
  const paid = s.hand ? s.hand.players[0].committed : 100;
  leave(s);
  assert.equal(s.status, 'finished');
  assert.equal(human(s).prize, 2000 - paid);
  assert.equal(humanNet(s), -paid);
  assert.equal(chipsInPlay(s), 6000);
});

test('abandonar o torneio dá a colocação atual, sem prêmio indevido', () => {
  const s = make('tournament', 9);
  startHand(s, seededRng(4));
  leave(s);
  assert.equal(human(s).place, 9);
  assert.equal(human(s).prize, 0);
  assert.equal(s.seats.reduce((n, x) => n + x.prize, 0), 9000);
});

test('heads-up termina quando alguém fica com tudo', () => {
  for (let seed = 1; seed < 20; seed++) {
    const s = make('headsup', 2, { rising: true }, seed), rng = seededRng(seed);
    let n = 0;
    while (s.status === 'playing' && n++ < 3000) playHand(s, rng);
    assert.equal(s.status, 'finished');
    assert.deepEqual(s.seats.map((x) => x.prize).sort((a, b) => a - b), [0, 4000]);
  }
});

test('o botão circula: em mesa cheia, cada um é dealer uma vez por volta', () => {
  const s = make('cash', 6, { stack: 200000 }), rng = seededRng(6);
  const buttons = [];
  for (let i = 0; i < 6; i++) {
    startHand(s, rng);
    while (s.hand.toAct !== null) act(s, s.hand.toAct, legalActions(s.hand).canCheck ? { type: 'check' } : { type: 'call' });
    settleHand(s);
    buttons.push(s.blinds.button);
  }
  assert.deepEqual([...buttons].sort(), [0, 1, 2, 3, 4, 5]);
});

test('uma sessão salva em JSON no meio da mão continua idêntica', () => {
  const a = make('tournament', 5, {}, 11), rng = seededRng(12);
  playHand(a, rng);
  startHand(a, rng);
  act(a, a.hand.toAct, { type: 'call' });
  const b = JSON.parse(JSON.stringify(a));
  for (const s of [a, b]) { const r = seededRng(99); while (s.hand.toAct !== null) act(s, s.hand.toAct, randomAction(s.hand, r)); settleHand(s); }
  assert.deepEqual(a, b);
});

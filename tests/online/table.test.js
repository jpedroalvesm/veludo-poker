/** Mesa do servidor, sem rede: relógio, ausências, saídas, recompras e integridade das fichas. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Table } from '../../server/engine/table.js';
import { visibleEvents, visibleSession } from '../../server/engine/visibility.js';
import { cardText, parseCards } from '../../shared/core/cards.js';
import { legalActions } from '../../shared/core/rules.js';
import { DEFAULT_CONFIG, sessionConfig } from '../../shared/online/protocol.js';
import { assertChips, mixer, rigDeck, riggedRng, sleep, until } from './helpers.js';

const person = (i) => ({ id: `j${i}`, kind: 'human', name: `Pessoa ${i}`, avatar: 'j1' });
const bot = (i, style = 'tag') => ({ id: ['greta', 'viktor', 'dante', 'nico', 'kiko', 'elias', 'otavio', 'baltazar'][i], kind: 'bot', name: `Bot ${i}`, avatar: 'greta', style, level: 'easy' });

/** @param {any[]} players @param {any} [config] @param {any} [options] */
function open(players, config = {}, options = {}) {
  const log = { notes: [], pushes: [], away: [], settled: 0, finished: null };
  const table = Table.create(sessionConfig({ ...DEFAULT_CONFIG, ...config }), players, {
    scale: 0.001, speed: 'turbo', seats: 10, ...options,
    hooks: {
      push: (events) => { log.pushes.push(events); options.onpush?.(events); }, settled: () => { log.settled++; }, note: (line) => log.notes.push(line),
      away: (id, away) => log.away.push([id, away]), finished: (reason) => { log.finished = reason; },
    },
  });
  return { table, log };
}
const autos = (log) => log.pushes.flat().filter((e) => e.t === 'auto');
let counter = 0;
const act = (table, type, amount) => {
  const { turn, session } = table;
  return table.act(session.seats[turn.seat].id, { id: `i${++counter}`, turn: turn.id, type, amount });
};
const humanTurn = (table) => table.turn && table.midHand && table.session.seats[table.turn.seat].kind === 'human' && table.session.hand.toAct === table.turn.seat;

test('tempo esgotado: check quando é de graça, fold quando há aposta', async (t) => {
  const { table, log } = open([person(0), person(1), person(2)]);
  t.after(() => table.destroy());
  table.begin();
  await until(() => log.settled >= 1, 'uma mão terminar sozinha');
  for (const e of autos(log)) assert.ok(['check', 'fold'].includes(e.type));
  // Pré-flop de três: o botão e o small blind devem ao big blind, então desistem; o big blind vence.
  const first = autos(log).slice(0, 2);
  assert.deepEqual(first.map((e) => [e.why, e.type]), [['timeout', 'fold'], ['timeout', 'fold']]);
  assertChips(table);

  // Com o pré-flop pago, quem não responde no flop passa em vez de desistir.
  const other = open([person(0), person(1)], { clock: 10 }, { scale: 0.02 });
  t.after(() => other.table.destroy());
  other.table.begin();
  await until(() => humanTurn(other.table));
  act(other.table, 'call');
  act(other.table, 'check');
  assert.equal(other.table.session.hand.phase, 'flop');
  await until(() => autos(other.log).length >= 1, 'o relógio do flop acabar');
  assert.deepEqual([autos(other.log)[0].why, autos(other.log)[0].type], ['timeout', 'check']);
});

test('dois tempos esgotados deixam a pessoa ausente; agir ou voltar desfaz', async (t) => {
  const { table, log } = open([person(0), person(1), bot(0)], { clock: 10 });
  t.after(() => table.destroy());
  table.begin();
  await until(() => log.away.some(([, away]) => away), 'alguém ficar ausente');
  const [id] = log.away.find(([, away]) => away);
  assert.equal(table.people.get(id).away, true);
  table.setAway(id, false);
  assert.equal(table.people.get(id).away, false);
  assert.equal(table.people.get(id).misses, 0);
});

test('cash game: ausente não recebe cartas na mão seguinte e volta com as mesmas fichas', async (t) => {
  const { table } = open([person(0), person(1), person(2)], { clock: 10 }, { scale: 0.003 });
  t.after(() => table.destroy());
  table.begin();
  await until(() => humanTurn(table));
  table.setAway('j0', true);
  await until(() => table.midHand && table.session.seatsSeen !== table.session.handNo && !table.session.hand.players.some((p) => p.id === 'j0'), 'mão sem o ausente');
  const { stack, status } = table.seatOf('j0');
  assert.equal(status, 'away');
  assert.ok(stack > 0);
  table.setAway('j0', false);
  await until(() => table.midHand && table.session.hand.players.some((p) => p.id === 'j0'), 'volta às cartas');
});

test('jogadas repetidas, atrasadas, fora da vez ou de quem não está na mesa são recusadas', async (t) => {
  const { table } = open([person(0), person(1), person(2)], { clock: 120 }, { scale: 0.5 });
  t.after(() => table.destroy());
  table.nextHand();
  const { turn, session } = table;
  const mover = session.seats[turn.seat].id;
  const others = session.seats.filter((s) => s.id !== mover).map((s) => s.id);
  assert.throws(() => table.act(others[0], { id: 'a', turn: turn.id, type: 'fold' }), { code: 'OUT_OF_TURN' });
  assert.throws(() => table.act('intruso', { id: 'a', turn: turn.id, type: 'fold' }), { code: 'NOT_SEATED' });
  assert.throws(() => table.act(mover, { id: 'a', turn: turn.id + 1, type: 'fold' }), { code: 'STALE' });
  assert.throws(() => table.act(mover, { id: 'a', turn: turn.id, type: 'raise', amount: 1e9 }), { code: 'OVER_STACK' });
  assert.throws(() => table.act(mover, { id: 'a', turn: turn.id, type: 'raise', amount: 101 }), { code: 'BELOW_MINIMUM' });
  assert.throws(() => table.act(mover, { id: 'a', turn: turn.id, type: 'check' }), { code: 'CANNOT_CHECK' });
  const before = table.version;
  assert.deepEqual(table.act(mover, { id: 'a', turn: turn.id, type: 'call' }), { duplicate: false });
  assert.equal(table.version, before + 1);
  const committed = session.hand.players.find((p) => p.id === mover).committed + session.hand.players.find((p) => p.id === mover).bet;
  // A mesma mensagem chegando de novo é reconhecida e não vale outra vez.
  assert.deepEqual(table.act(mover, { id: 'a', turn: turn.id, type: 'call' }), { duplicate: true });
  assert.equal(table.version, before + 1);
  const p = session.hand.players.find((x) => x.id === mover);
  assert.equal(p.committed + p.bet, committed);
});

test('sair no meio da mão: desiste na própria vez e leva o que sobrou se voltar', async (t) => {
  const { table, log } = open([person(0), person(1), person(2)], { clock: 120 }, { scale: 0.0005 });
  t.after(() => table.destroy());
  table.nextHand();
  act(table, 'call');
  const leaver = table.session.seats.find((s) => s.seat === table.turn.seat).id;
  table.leave(leaver);
  await until(() => autos(log).some((e) => e.why === 'left' && e.type === 'fold'));
  await until(() => !table.seatOf(leaver), 'o lugar vagar');
  const kept = table.bank.get(leaver);
  assert.ok(kept.stack > 0 && kept.stack <= kept.invested);
  table.sit({ id: leaver, name: 'De volta', avatar: 'j3' });
  await until(() => table.seatOf(leaver), 'sentar de novo');
  assert.ok(table.seatOf(leaver).stack <= kept.invested);
  assert.equal(table.seatOf(leaver).invested, kept.invested, 'sair e voltar não dá fichas novas');
});

test('mesa espera quando sobra uma pessoa e continua quando chega outra', async (t) => {
  const { table } = open([person(0), person(1)], {}, { scale: 0.0005 });
  t.after(() => table.destroy());
  table.nextHand();
  table.leave('j1');
  await until(() => table.waiting, 'a mesa aguardar');
  table.sit({ id: 'j7', name: 'Chegou', avatar: 'j4' });
  await until(() => table.midHand, 'a mão começar');
  assert.ok(table.session.hand.players.some((p) => p.id === 'j7'));
});

test('recompra só entre mãos, até o stack inicial, e só quando permitida', async (t) => {
  const { table } = open([person(0), person(1)], {}, { scale: 0.0005 });
  t.after(() => table.destroy());
  table.session.seats[0].stack = 300;
  table.session.seats[0].invested = 300;
  table.nextHand();
  const during = table.session.hand.players.find((p) => p.id === 'j0').stack;
  table.requestRebuy('j0');
  assert.equal(table.session.hand.players.find((p) => p.id === 'j0').stack, during, 'nada muda no meio da mão');
  await until(() => table.session.handNo >= 2);
  assert.ok(table.seatOf('j0').invested > 300);
  assertChips(table);

  const closed = open([person(0), person(1)], { rebuys: false });
  closed.table.session.seats[0].stack = 300;
  assert.throws(() => closed.table.requestRebuy('j0'), { code: 'NO_REBUY' });
  const knockout = open([person(0), person(1), person(2)], { mode: 'tournament' });
  assert.throws(() => knockout.table.requestRebuy('j0'), { code: 'NO_REBUY' });
});

test('três all-ins com stacks diferentes: pote principal, dois paralelos e devolução do excesso', async (t) => {
  const deck = rigDeck({ order: [1, 2, 3, 0], holes: { 0: 'As Ah', 1: 'Ks Kh', 2: 'Qs Qh', 3: 'Js Jh' }, board: '2c 7d 9s 3h 4c' });
  const { table, log } = open([person(0), person(1), person(2), person(3)], { clock: 120 }, { rng: riggedRng(deck) });
  t.after(() => table.destroy());
  [1000, 2500, 6000, 9000].forEach((stack, i) => { Object.assign(table.session.seats[i], { stack, invested: stack }); });
  table.nextHand();
  assert.equal(cardText(table.session.hand.players.find((p) => p.seat === 0).hole[0]), cardText(parseCards('As')[0]), 'baralho preparado para o teste');
  while (table.midHand) act(table, 'allin');
  const { result } = table.session.hand;
  assert.deepEqual(result.pots.map((p) => p.amount), [4000, 4500, 7000]);
  assert.deepEqual(result.pots.map((p) => Object.keys(p.shares).map(Number)), [[0], [1], [2]]);
  assert.deepEqual(table.session.seats.map((s) => s.stack), [4000, 4500, 7000, 3000]);
  assert.equal(log.pushes.flat().find((e) => e.t === 'uncalled').amount, 3000);
  assert.equal(log.pushes.flat().filter((e) => e.t === 'reveal').length, 1, 'com todos all-in, as cartas são abertas');
});

test('empate divide o pote; a ficha que não divide vai para a esquerda do botão', async (t) => {
  const deck = rigDeck({ order: [1, 2, 3, 0], holes: { 0: '2c 3d', 1: '2d 3h', 2: '4h 4s', 3: '2h 3s' }, board: 'Ts Js Qs Ks As' });
  const { table } = open([person(0), person(1), person(2), person(3)], { clock: 120 }, { rng: riggedRng(deck) });
  t.after(() => table.destroy());
  for (const s of table.session.seats) Object.assign(s, { stack: 1000, invested: 1000 });
  table.nextHand();
  act(table, 'allin');
  act(table, 'allin');
  act(table, 'allin');
  assert.equal(table.turn.seat, 2);
  act(table, 'fold'); // o big blind deixa 100 no pote: 3.100 para três
  assert.deepEqual(table.session.seats.map((s) => s.stack), [1033, 1034, 900, 1033]);
});

test('mil mãos variadas com 2 a 10 participantes conservam todas as fichas', () => {
  const policy = mixer();
  for (let n = 2; n <= 10; n++) {
    const { table } = open(Array.from({ length: n }, (_, i) => person(i)), { clock: 120 });
    table.schedule = () => {}; // sem relógio: o teste conduz a mesa
    for (let k = 0; k < 110; k++) {
      for (const s of table.session.seats) if (s.stack === 0) table.requestRebuy(s.id);
      table.nextHand();
      for (let moves = 0; table.midHand; moves++) {
        assert.ok(moves < 300, 'a mão termina');
        const [type, amount] = policy(table.session.hand);
        act(table, type, amount);
      }
      assertChips(table);
    }
  }
});

test('torneio com bots: colocações de 1 a 10, prêmios exatos e ninguém preso', async (t) => {
  const { table, log } = open([person(0), person(1), ...Array.from({ length: 8 }, (_, i) => bot(i, ['tag', 'lag', 'balanced'][i % 3]))], { mode: 'tournament', pace: 'hyper', stackBb: 20, buyIn: 1000, clock: 10 }, { scale: 0 });
  t.after(() => table.destroy());
  table.begin();
  await until(() => log.finished, 'o torneio terminar', 30000);
  const { seats } = table.session;
  // Quem cai na mesma mão com o mesmo stack divide a colocação.
  const places = seats.map((s) => s.place).sort((a, b) => a - b);
  places.forEach((place, i) => assert.ok(i === 0 ? place === 1 : place === i + 1 || place === places[i - 1], places.join()));
  assert.equal(seats.reduce((n, s) => n + s.prize, 0), 10000);
});

test('encerrar no meio da mão espera ela terminar', async (t) => {
  const { table, log } = open([person(0), person(1)], { clock: 120 }, { scale: 0.0005 });
  t.after(() => table.destroy());
  table.nextHand();
  table.close();
  assert.equal(log.finished, null);
  act(table, 'fold');
  await until(() => log.finished !== null);
  assert.equal(table.session.handNo, 1);
  assertChips(table);
});

test('mesa sem ninguém conectado congela e devolve o tempo inteiro na volta', async (t) => {
  const { table } = open([person(0), person(1)], { clock: 10 }, { scale: 0.004 });
  t.after(() => table.destroy());
  table.nextHand();
  const turn = table.turn.id;
  table.pause();
  await sleep(120);
  assert.equal(table.turn.id, turn, 'nada acontece enquanto está congelada');
  assert.equal(table.session.handNo, 1);
  table.resume();
  assert.ok(table.turnInfo().left > 30);
  await until(() => table.session.handNo > 1, 'a mesa andar de novo');
});

// ==================================================== sigilo

const SECRET = new Set(['deck', 'deckPos', 'seed', 'models', 'rng', 'burn', 'strength', 'range', 'decisions', 'settledHand']);
const keysOf = (value, out = new Set()) => {
  if (value && typeof value === 'object') for (const [k, v] of Object.entries(value)) { if (!Array.isArray(value)) out.add(k); keysOf(v, out); }
  return out;
};

test('o que sai da mesa nunca contém baralho, semente, modelos nem cartas ocultas', () => {
  const policy = mixer();
  let hidden = 0, opened = 0, mucked = 0;
  const audit = (table, events) => {
    const { session } = table, { hand } = session;
    for (const viewer of [null, ...session.seats.map((s) => s.seat)]) {
      const sent = JSON.parse(JSON.stringify({ session: visibleSession(session, viewer), events: visibleEvents(events, viewer) }));
      for (const key of keysOf(sent)) assert.ok(!SECRET.has(key), `campo proibido: ${key}`);
      if (!hand) continue;
      for (const p of sent.session.hand.players) {
        const truth = hand.players.find((x) => x.seat === p.seat);
        const open = (hand.revealed && !truth.folded) || hand.result?.showdown.some((e) => e.seat === p.seat && e.shown);
        if (p.seat === viewer) assert.deepEqual(p.hole, truth.hole);
        else if (open) { opened++; assert.deepEqual(p.hole, truth.hole); } else { hidden++; assert.deepEqual(p.hole, [null, null]); }
      }
      assert.deepEqual(sent.session.hand.board, hand.board, 'só as cartas já abertas na mesa');
      for (const e of sent.events) {
        if (e.t === 'showdown') for (const x of e.hands) if (!x.shown) { mucked++; assert.equal(x.cards, null); if (x.seat !== viewer) assert.equal(x.score, null); }
        if (e.t === 'reveal') for (const x of e.hands) assert.ok(!hand.players.find((p) => p.seat === x.seat).folded);
        if (e.t === 'deal') assert.deepEqual(Object.keys(e).sort(), ['order', 't']);
      }
      for (const e of sent.session.hand.result?.showdown ?? []) if (!e.shown && e.seat !== viewer) assert.equal(e.score, null);
    }
  };
  const box = {};
  const { table } = open(Array.from({ length: 6 }, (_, i) => person(i)), { clock: 120 }, { onpush: (events) => audit(box.table, events) });
  box.table = table;
  table.schedule = () => {};
  for (let k = 0; k < 250; k++) {
    for (const s of table.session.seats) if (s.stack === 0) table.requestRebuy(s.id);
    table.nextHand();
    while (table.midHand) { const [type, amount] = policy(table.session.hand); act(table, type, amount); }
  }
  assert.ok(hidden > 1000 && opened > 100 && mucked > 10, `amostra suficiente: ${hidden} ocultas, ${opened} abertas, ${mucked} descartadas sem mostrar`);
});

test('a visão de um jogador basta para calcular as jogadas válidas', () => {
  const { table } = open([person(0), person(1), person(2)], { clock: 120 });
  table.schedule = () => {};
  const policy = mixer();
  for (let k = 0; k < 40; k++) {
    for (const s of table.session.seats) if (s.stack === 0) table.requestRebuy(s.id);
    table.nextHand();
    while (table.midHand) {
      assert.deepEqual(legalActions(visibleSession(table.session, table.turn.seat).hand), legalActions(table.session.hand));
      const [type, amount] = policy(table.session.hand);
      act(table, type, amount);
    }
  }
});

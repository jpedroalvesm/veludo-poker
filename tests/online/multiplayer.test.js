/** Partidas completas com clientes reais, cada um em sua conexão. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CALL, PUSH, assertChips, caller, mixer, openRoom, rigDeck, riggedRng, shover, sleep, startServer, until } from './helpers.js';

/** Joga até `hands` mãos, encerra e confere o resultado em todos os clientes. */
async function playOut(room, people, host, hands, policy = mixer) {
  for (const p of people) p.auto(policy());
  await until(() => room.table?.session.handNo >= hands, `${hands} mãos`, 25000);
  const { table } = room;
  await host.ok(CALL.stop);
  await until(() => people.every((p) => p.record), 'todos receberem o resultado');
  assertChips(table);
  for (const p of people) {
    assert.deepEqual(p.record, people[0].record);
    assert.deepEqual(p.errors, [], `${p.name}: nenhuma jogada automática recusada`);
  }
  assert.equal(people[0].record.standings.reduce((n, s) => n + s.net, 0), 0, 'ganhos e perdas se anulam');
  return table;
}

/** Os estados chegam a todos na mesma ordem, sem falhas nem repetição. */
function assertInOrder(people) {
  for (const p of people) {
    const versions = p.received.filter((r) => r.event === PUSH.update).map((r) => r.data.v);
    versions.forEach((v, i) => i && assert.equal(v, versions[i - 1] + 1, `${p.name}: versões em sequência`));
  }
}

test('2 jogadores: partida completa, estados idênticos e cartas privadas', async (t) => {
  const server = await startServer(t);
  const { host, people, room } = await openRoom(server, ['Ana', 'Beto']);
  await host.ok(CALL.start);
  await playOut(room, people, host, 25);
  assertInOrder(people);
  const [a, b] = people.map((p) => new Map(p.received.filter((r) => r.event === PUSH.update).map((r) => [r.data.v, r.data])));
  let compared = 0;
  for (const [v, x] of a) {
    const y = b.get(v);
    if (!y || !x.session.hand) continue;
    compared++;
    assert.notEqual(x.seat, y.seat);
    const shared = (u) => ({ board: u.session.hand.board, seats: u.session.seats, toAct: u.session.hand.toAct, turn: u.turn?.id, bets: u.session.hand.players.map((p) => [p.stack, p.bet, p.committed]) });
    assert.deepEqual(shared(x), shared(y));
  }
  assert.ok(compared > 100);
});

test('6 clientes: o mesmo jogo para todos', async (t) => {
  const server = await startServer(t);
  const { host, people, room } = await openRoom(server, ['Ana', 'Beto', 'Caio', 'Dora', 'Enzo', 'Fabi']);
  await host.ok(CALL.start);
  await playOut(room, people, host, 25);
  assertInOrder(people);
});

test('10 clientes na mesma mesa', async (t) => {
  const server = await startServer(t);
  const { host, people, room } = await openRoom(server, Array.from({ length: 10 }, (_, i) => `Jogador ${i + 1}`));
  await host.ok(CALL.start);
  await until(() => people.every((p) => p.game?.session.hand), 'todos receberem cartas');
  assert.equal(new Set(people.map((p) => p.seat)).size, 10);
  await playOut(room, people, host, 20);
  assertInOrder(people);
});

test('3 pessoas e 4 bots', async (t) => {
  const server = await startServer(t);
  const { host, people, room } = await openRoom(server, ['Ana', 'Beto', 'Caio'], { bots: 4, level: 'medium' });
  await host.ok(CALL.start);
  const table = await playOut(room, people, host, 12);
  assert.equal(table.session.seats.filter((s) => s.kind === 'bot').length, 4);
});

test('torneio com pessoas e bots até o campeão', async (t) => {
  const server = await startServer(t, { scale: 0.0005 });
  const { host, people, room } = await openRoom(server, ['Ana', 'Beto', 'Caio'], { bots: 3, config: { mode: 'tournament', pace: 'hyper', stackBb: 20 } });
  await host.ok(CALL.start);
  for (const p of people) p.auto(mixer());
  await until(() => people.every((p) => p.record), 'o torneio terminar', 40000);
  const { record } = host;
  // Eliminados na mesma mão com o mesmo stack dividem a colocação.
  assert.equal(record.standings[0].place, 1);
  record.standings.forEach((s, i) => i && assert.ok(s.place === i + 1 || s.place === record.standings[i - 1].place));
  assert.equal(record.standings.reduce((n, s) => n + s.prize, 0), 6 * room.config.buyIn);
  assert.equal(room.table, null);
  await until(() => host.room.status === 'lobby' && host.room.scores.length === 6, 'a volta à sala');
});

test('heads-up vai até um ficar com tudo', async (t) => {
  const server = await startServer(t);
  const { host, people } = await openRoom(server, ['Ana', 'Beto'], { config: { mode: 'headsup', seats: 2, stackBb: 20 } });
  await host.ok(CALL.start);
  for (const p of people) p.auto(mixer());
  await until(() => people.every((p) => p.record), 'o duelo terminar', 20000);
  assert.deepEqual(host.record.standings.map((s) => s.stack), [4000, 0]);
});

test('ante em toda mão no cash game e treinamento sem placar', async (t) => {
  const server = await startServer(t);
  const a = await openRoom(server, ['Ana', 'Beto', 'Caio'], { config: { antes: true } });
  await a.host.ok(CALL.start);
  await until(() => a.host.game?.session.hand, 'primeira mão');
  assert.equal(a.host.game.session.hand.ante, a.room.config.bb);
  const b = await openRoom(server, ['Davi', 'Eva'], { config: { mode: 'training' } });
  await b.host.ok(CALL.start);
  await playOut(b.room, b.people, b.host, 3, () => caller);
  assert.deepEqual(b.host.room.scores, []);
});

test('all-ins simultâneos pela rede: potes paralelos corretos', async (t) => {
  const server = await startServer(t);
  const { people, room, host } = await openRoom(server, ['Ana', 'Beto', 'Caio', 'Dora']);
  room.start(host.id);
  const { table } = room;
  const stacks = [1000, 2500, 6000, 6000];
  table.session.seats.forEach((s, i) => { s.stack = stacks[i]; s.invested = stacks[i]; });
  table.rng = riggedRng(rigDeck({ order: [1, 2, 3, 0], holes: { 0: 'As Ah', 1: 'Ks Kh', 2: 'Qs Qh', 3: 'Js Jh' }, board: '2c 7d 9s 3h 4c' }));
  for (const p of people) p.auto(shover);
  await until(() => people.every((p) => p.game?.session.hand?.handNo === 1 && p.game.session.hand.phase === 'complete'), 'a mão terminar');
  const last = people[0].received.filter((r) => r.event === PUSH.update && r.data.session.hand?.handNo === 1).at(-1).data;
  assert.deepEqual(last.session.hand.result.pots.map((p) => p.amount), [4000, 4500, 7000]);
  assert.deepEqual(last.session.seats.map((s) => s.stack), [4000, 4500, 7000, 0]);
});

test('ações disparadas ao mesmo tempo: só a de quem está na vez vale, e uma vez', async (t) => {
  const server = await startServer(t, { scale: 0.01 });
  const { host, people, room } = await openRoom(server, ['Ana', 'Beto', 'Caio', 'Dora'], { config: { clock: 120 } });
  await host.ok(CALL.start);
  for (let round = 0; round < 12; round++) {
    await until(() => room.table?.midHand && people.every((p) => p.game?.v === room.table.version && p.game.turn), 'todos em dia');
    const { version, turn } = room.table;
    // Cada pessoa manda a mesma jogada três vezes, todas juntas.
    const replies = await Promise.all(people.flatMap((p) => [1, 2, 3].map(() => p.call(CALL.action, { id: `r${round}-${p.id}`, turn: turn.id, type: p.game.session.hand.currentBet > (p.game.session.hand.players.find((x) => x.seat === p.seat)?.bet ?? 0) ? 'call' : 'check' }))));
    const accepted = replies.filter((r) => r.ok && !r.data.duplicate);
    assert.equal(accepted.length, 1, 'exatamente uma jogada aplicada');
    assert.equal(replies.filter((r) => r.ok && r.data.duplicate).length, 2, 'as repetições são reconhecidas');
    assert.ok(replies.filter((r) => !r.ok).every((r) => ['OUT_OF_TURN', 'STALE', 'NO_TURN', 'CANNOT_CHECK'].includes(r.code)));
    assert.ok(room.table.version >= version + 1);
  }
});

test('salas simultâneas não se misturam', async (t) => {
  const server = await startServer(t);
  const rooms = await Promise.all([['Ana', 'Beto'], ['Ana', 'Caio', 'Dora'], ['Enzo', 'Fabi', 'Gil', 'Hugo']].map((names) => openRoom(server, names)));
  assert.equal(new Set(rooms.map((r) => r.code)).size, 3);
  await Promise.all(rooms.map((r) => r.host.ok(CALL.start)));
  await rooms[0].host.ok(CALL.say, { text: 'só para a primeira sala' });
  await Promise.all(rooms.map((r) => playOut(r.room, r.people, r.host, 8)));
  for (const r of rooms) {
    const ids = new Set([...r.people.map((p) => p.id)]);
    for (const p of r.people) {
      for (const { event, data } of p.received) {
        if (event === PUSH.update) for (const s of data.session.seats) if (s.kind === 'human') assert.ok(ids.has(s.id), 'só pessoas da própria sala');
        if (event === PUSH.room) assert.equal(data.code, r.code);
        if (event === PUSH.chat && data.kind === 'person') assert.equal(r, rooms[0]);
      }
    }
  }
});

test('quem chega no meio do cash game entra na próxima mão; no torneio, assiste', async (t) => {
  const server = await startServer(t);
  const { host, people, code } = await openRoom(server, ['Ana', 'Beto'], { config: { seats: 6 } });
  await host.ok(CALL.start);
  people.forEach((p) => p.auto(caller));
  const late = await server.client('Caio');
  await late.ok(CALL.join, { code });
  late.auto(caller);
  await until(() => late.game?.seat !== null && late.game?.session.hand?.players.some((p) => p.id === late.id), 'receber cartas');

  const cup = await openRoom(server, ['Dora', 'Enzo', 'Fabi'], { config: { mode: 'tournament', seats: 6 } });
  await cup.host.ok(CALL.start);
  await until(() => cup.host.game?.session.hand);
  const viewer = await server.client('Gil');
  const { game } = await viewer.ok(CALL.join, { code: cup.code });
  assert.equal(game.seat, null);
  assert.ok(game.session.hand.players.every((p) => p.hole.every((c) => c === null)), 'quem assiste não vê cartas');
});

test('duas partidas seguidas na mesma sala somam no placar', async (t) => {
  const server = await startServer(t);
  const { host, guests, people, room } = await openRoom(server, ['Ana', 'Beto']);
  for (let k = 1; k <= 2; k++) {
    await host.ok(CALL.start);
    await until(() => people.every((p) => p.game), 'mesa aberta');
    await playOut(room, people, host, 3);
    await until(() => host.room.scores.every((s) => s.matches === k) && host.room.status === 'lobby');
    people.forEach((p) => { p.record = null; p.policy = null; });
    await host.denied(CALL.start, {}, 'NOT_READY');
    await guests[0].ok(CALL.ready, { ready: true });
  }
  assert.equal(host.room.scores.reduce((n, s) => n + s.net, 0), 0);
  await sleep(5);
});

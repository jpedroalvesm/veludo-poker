/** Quedas, recarregamentos, abandono, troca de anfitrião e reinício do servidor. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { CALL, PUSH, assertChips, caller, openRoom, sleep, startServer, until } from './helpers.js';

test('recarregar a página no meio da mão: mesmas cartas, lugar, fichas e vez', async (t) => {
  const server = await startServer(t, { scale: 0.05 });
  const { host, guests: [beto], people } = await openRoom(server, ['Ana', 'Beto', 'Caio'], { config: { clock: 120 } });
  await host.ok(CALL.start);
  await until(() => people.every((p) => p.game?.session.hand && p.game.turn));
  const { seat, session } = beto.game;
  const hole = session.hand.players.find((p) => p.seat === seat).hole;
  assert.ok(hole.every(Number.isInteger));
  beto.close();
  await until(() => host.room.members.find((m) => m.id === beto.id).online === false, 'Ana ver a queda');
  assert.ok(host.room.members.find((m) => m.id === beto.id).reserveLeft > 0);
  assert.ok(host.received.some((r) => r.event === PUSH.chat && /Beto perdeu a conexão/.test(r.data.text)));

  const again = await server.client('', { token: beto.token });
  assert.equal(again.id, beto.id);
  assert.equal(again.room.code, host.room.code);
  assert.equal(again.game.seat, seat);
  assert.deepEqual(again.game.session.hand.players.find((p) => p.seat === seat).hole, hole);
  assert.ok(again.game.session.hand.players.filter((p) => p.seat !== seat).every((p) => p.hole.every((c) => c === null)));
  assert.ok(again.game.turn.left > 0);
  assert.ok(again.received.find((r) => r.event === PUSH.session).data.chat.length > 0, 'a conversa também volta');
  await until(() => host.room.members.find((m) => m.id === beto.id).online);
  if (again.myTurn) assert.equal((await again.act('fold')).ok, true);
});

test('segunda aba assume e a primeira é avisada', async (t) => {
  const server = await startServer(t);
  const { host, guests: [beto], room } = await openRoom(server, ['Ana', 'Beto']);
  const tab = await server.client('', { token: beto.token });
  await until(() => beto.received.some((r) => r.event === PUSH.replaced) && !beto.socket.connected, 'a aba antiga ser desligada');
  assert.equal(tab.room.code, host.room.code);
  assert.equal(room.members.get(beto.id).online, true);
  assert.equal(room.members.size, 2);
});

test('quem cai na própria vez: o relógio corre, a mesa segue e a pessoa volta com as fichas', async (t) => {
  const server = await startServer(t, { scale: 0.004 });
  const { host, guests: [beto, caio], room } = await openRoom(server, ['Ana', 'Beto', 'Caio'], { config: { clock: 10 } });
  host.auto(caller);
  caio.auto(caller);
  await host.ok(CALL.start);
  await until(() => beto.myTurn, 'a vez de Beto');
  beto.close();
  await until(() => host.received.some((r) => r.event === PUSH.update && r.data.events?.some((e) => e.t === 'auto' && e.why === 'timeout' && e.seat === beto.seat)), 'a jogada automática');
  await until(() => room.table.session.handNo >= 3, 'a mesa continuar');
  assert.equal(room.table.seatOf(beto.id).status, 'away');
  const { stack } = room.table.seatOf(beto.id);
  const again = await server.client('', { token: beto.token });
  assert.equal(again.game.session.seats[again.seat].stack, stack);
  await until(() => again.game?.session.hand?.players.some((p) => p.id === again.id), 'receber cartas de novo');
  assertChips(room.table);
});

test('prazo da reserva: o lugar é liberado e a entrada continua possível pelo código', async (t) => {
  const server = await startServer(t, { scale: 0.001 });
  const { host, guests: [beto], room, code } = await openRoom(server, ['Ana', 'Beto'], { config: { reserve: 60 } });
  beto.close();
  await until(() => !room.members.has(beto.id), 'a reserva vencer', 3000);
  await until(() => host.received.some((r) => r.event === PUSH.chat && /não voltou a tempo/.test(r.data.text)), 'o aviso');
  const again = await server.client('Beto', { token: beto.token });
  assert.equal(again.room, null);
  await again.ok(CALL.join, { code });
});

test('anfitrião cai: a função passa depois da tolerância, não antes', async (t) => {
  const server = await startServer(t, { scale: 0.01 });
  const { host, guests: [beto], room } = await openRoom(server, ['Ana', 'Beto', 'Caio']);
  host.close();
  await sleep(60);
  assert.equal(room.hostId, host.id, 'uma queda curta não troca o anfitrião');
  await until(() => beto.room.hostId === beto.id, 'Beto assumir');
  await beto.ok(CALL.configure, { bb: 200 });
  const again = await server.client('', { token: host.token });
  assert.equal(again.room.hostId, beto.id, 'quem volta não retoma a função sozinho');
  await again.denied(CALL.configure, { bb: 400 }, 'NOT_HOST');
});

test('anfitrião cai durante a partida: ela continua', async (t) => {
  const server = await startServer(t, { scale: 0.003 });
  const { host, guests: [beto, caio], room } = await openRoom(server, ['Ana', 'Beto', 'Caio'], { config: { clock: 10 } });
  await host.ok(CALL.start);
  beto.auto(caller);
  caio.auto(caller);
  await until(() => room.table.midHand);
  host.close();
  await until(() => beto.room.hostId !== host.id && room.table.session.handNo >= 4, 'a partida seguir com outro anfitrião');
  assertChips(room.table);
});

test('todos caem juntos: a mesa congela, espera e retoma', async (t) => {
  const server = await startServer(t, { scale: 0.01 });
  const { host, people, room } = await openRoom(server, ['Ana', 'Beto', 'Caio'], { bots: 1, config: { clock: 10 } });
  await host.ok(CALL.start);
  await until(() => room.table?.midHand);
  people.forEach((p) => p.close());
  await until(() => room.table.paused, 'a mesa congelar');
  const { version, turnCount } = room.table;
  await sleep(200);
  assert.deepEqual([room.table.version, room.table.turnCount], [version, turnCount]);
  const back = await Promise.all(people.map((p) => server.client('', { token: p.token })));
  back.forEach((p) => p.auto(caller));
  await until(() => room.table.session.handNo >= 3, 'a partida retomar');
  assert.equal(room.members.size, 3);
  assertChips(room.table);
});

test('sala vazia fecha sozinha depois do prazo', async (t) => {
  const server = await startServer(t, { scale: 0.001, env: { EMPTY_ROOM_MINUTES: '1' } });
  const { people, code } = await openRoom(server, ['Ana', 'Beto']);
  people.forEach((p) => p.close());
  await until(() => !server.room(code), 'a sala fechar', 3000);
  const again = await server.client('Ana', { token: people[0].token });
  assert.equal(again.room, null);
  await again.denied(CALL.join, { code }, 'NO_ROOM');
});

test('retorno sem o token (endereço do túnel mudou): só com o aval do anfitrião', async (t) => {
  const server = await startServer(t, { scale: 0.5 });
  const { host, guests: [beto], room, code } = await openRoom(server, ['Ana', 'Beto', 'Caio'], { config: { clock: 120 } });
  await host.ok(CALL.start);
  await until(() => beto.game?.session.hand);
  const intruder = await server.client('Beto');
  await intruder.denied(CALL.claim, { code }, 'NOT_CLAIMABLE');
  beto.close();
  await until(() => !room.members.get(beto.id).online);
  const reply = await intruder.denied(CALL.join, { code }, 'NAME_TAKEN');
  assert.equal(reply.extra.claimable, true);
  await intruder.ok(CALL.claim, { code });
  const first = await until(() => host.received.find((r) => r.event === PUSH.claim));
  await intruder.denied(CALL.answerClaim, { id: first.data.id, accept: true }, 'NOT_MEMBER');
  await host.ok(CALL.answerClaim, { id: first.data.id, accept: false });
  await until(() => intruder.received.some((r) => r.event === PUSH.error && r.data.code === 'CLAIM_DENIED'));
  assert.equal(intruder.room, null);

  await intruder.ok(CALL.claim, { code });
  const second = await until(() => host.received.filter((r) => r.event === PUSH.claim)[1]);
  await host.ok(CALL.answerClaim, { id: second.data.id, accept: true });
  await until(() => intruder.id === beto.id && intruder.game?.seat === beto.seat, 'assumir o lugar');
  assert.ok(intruder.game.session.hand.players.find((p) => p.seat === beto.seat).hole.every(Number.isInteger));
  const old = await server.client('', { token: beto.token });
  assert.notEqual(old.id, beto.id, 'o token antigo deixa de valer');
});

test('o servidor reinicia: sala, fichas e jogadores voltam; a mão interrompida é anulada', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'veludo-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const env = { DATABASE_FILE: join(dir, 'teste.db') };
  const first = await startServer(t, { env });
  const { host, people, room, code } = await openRoom(first, ['Ana', 'Beto', 'Caio'], { bots: 1, password: 'pano' });
  await host.ok(CALL.start);
  people.forEach((p) => p.auto(caller));
  await until(() => room.table.session.handNo >= 5 && room.table.midHand, 'algumas mãos', 15000);
  people.forEach((p) => { p.policy = null; });
  const stacks = Object.fromEntries(room.table.session.seats.map((s) => [s.id, s.stack]));
  const { handNo, hand } = room.table.session;
  const secret = JSON.stringify(hand.deck);
  await first.close();
  const file = readFileSync(env.DATABASE_FILE, 'latin1');
  assert.ok(!file.includes(secret), 'o baralho não vai para o disco');
  for (const p of people) assert.ok(!file.includes(p.token), 'nem os tokens');

  const second = await startServer(t, { env });
  const restored = second.room(code);
  assert.ok(restored, 'a sala volta');
  const back = await Promise.all(people.map((p) => second.client('', { token: p.token })));
  assert.deepEqual(back.map((p) => p.id), people.map((p) => p.id));
  for (const s of restored.table.session.seats) if (!restored.table.midHand) assert.equal(s.stack, stacks[s.id]);
  assertChips(restored.table);
  back.forEach((p) => p.auto(caller));
  await until(() => restored.table.session.handNo > handNo + 1, 'a partida continuar', 15000);
  assertChips(restored.table);
});

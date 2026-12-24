/** Salas: criação, entrada, convite, bots, anfitrião, remoção e encerramento. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { CALL, PUSH, openRoom, startServer, until } from './helpers.js';

test('criar, consultar, entrar pelo código e sair', async (t) => {
  const server = await startServer(t);
  const ana = await server.client('Ana');
  const { room, chat, game } = await ana.ok(CALL.create, { name: '  Sexta <b>com</b> amigos ', config: { mode: 'cash', seats: 4, sb: 25, bb: 50 } });
  assert.match(room.code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(room.name, 'Sexta <b>com</b> amigos', 'texto puro, mostrado como texto');
  assert.equal(room.hostId, ana.id);
  assert.equal(game, null);
  assert.equal(chat.length, 1);
  assert.deepEqual([room.config.sb, room.config.bb, room.config.seats], [25, 50, 4]);

  const beto = await server.client('Beto');
  assert.equal((await beto.ok(CALL.peek, { code: room.code.toLowerCase() })).people, 1);
  await beto.ok(CALL.join, { code: ` ${room.code.slice(0, 3)}-${room.code.slice(3)} `.toLowerCase() });
  await until(() => ana.room.members.length === 2, 'Ana ver Beto entrar');
  assert.ok(ana.received.some((r) => r.event === PUSH.chat && r.data.kind === 'system' && r.data.text === 'Beto entrou na sala.'));
  await beto.denied(CALL.join, { code: 'ABCDEF' }, 'NO_ROOM');
  await beto.denied(CALL.create, {}, 'IN_ROOM');
  await beto.denied(CALL.join, { code: 'A1' }, 'BAD_CODE');
  await beto.denied(CALL.profile, { name: 'Outro', avatar: 'j1' }, 'IN_ROOM');
  await beto.ok(CALL.leave);
  await until(() => ana.room.members.length === 1);
  await beto.denied(CALL.leave, {}, 'NO_ROOM');
});

test('sem apelido não se cria nem entra', async (t) => {
  const server = await startServer(t);
  const { code } = await openRoom(server, ['Ana']);
  const nobody = await server.client('');
  await nobody.denied(CALL.create, {}, 'BAD_NAME');
  await nobody.denied(CALL.join, { code }, 'BAD_NAME');
  await nobody.denied(CALL.profile, { name: 'Zé', avatar: '../../etc' }, 'BAD_VALUE');
});

test('sala cheia, inclusive com bots, e diminuir a mesa', async (t) => {
  const server = await startServer(t);
  const { host, guests, code } = await openRoom(server, ['Ana', 'Beto'], { bots: 1, config: { seats: 3 } });
  const caio = await server.client('Caio');
  await caio.denied(CALL.join, { code }, 'ROOM_FULL');
  await host.denied(CALL.addBot, { level: 'easy' }, 'ROOM_FULL');
  await host.denied(CALL.configure, { seats: 2 }, 'TOO_MANY');
  await host.denied(CALL.configure, { mode: 'headsup' }, 'TOO_MANY');
  await host.ok(CALL.configure, { seats: 10 });
  await caio.ok(CALL.join, { code });
  assert.equal(guests.length, 1);
});

test('bots: estilo e nível escolhidos, sem repetir, removidos', async (t) => {
  const server = await startServer(t);
  const { host, room } = await openRoom(server, ['Ana'], { config: { seats: 10 } });
  await host.ok(CALL.addBot, { style: 'lag', level: 'expert' });
  await until(() => host.room.bots.length === 1);
  assert.deepEqual([host.room.bots[0].style, host.room.bots[0].level], ['lag', 'expert']);
  await host.ok(CALL.setBot, { id: host.room.bots[0].id, level: 'easy' });
  assert.equal(room.bots[0].level, 'easy');
  for (let i = 0; i < 8; i++) await host.ok(CALL.addBot, { level: 'medium' });
  assert.equal(new Set(room.bots.map((b) => b.id)).size, 9);
  await host.ok(CALL.removeBot, { id: room.bots[0].id });
  assert.equal(room.bots.length, 8);
  await host.denied(CALL.addBot, { style: 'invencível', level: 'easy' }, 'BAD_VALUE');
});

test('só começa com todos prontos e gente suficiente', async (t) => {
  const server = await startServer(t);
  const { host, guests: [beto] } = await openRoom(server, ['Ana', 'Beto'], { config: { mode: 'tournament', seats: 6 } });
  await host.denied(CALL.start, {}, 'TOO_FEW');
  await host.ok(CALL.configure, { mode: 'cash' });
  await beto.ok(CALL.ready, { ready: false });
  await host.denied(CALL.start, {}, 'NOT_READY');
  await beto.ok(CALL.ready, { ready: true });
  await host.ok(CALL.start);
  await until(() => beto.room.status === 'playing');
});

test('remover alguém: sai na hora e não volta', async (t) => {
  const server = await startServer(t);
  const { host, guests: [beto], code, room } = await openRoom(server, ['Ana', 'Beto'], { config: { seats: 4 } });
  await host.denied(CALL.kick, { id: host.id }, 'BAD_VALUE');
  await host.denied(CALL.kick, { id: 'j_ninguem' }, 'NOT_MEMBER');
  await host.ok(CALL.kick, { id: beto.id });
  const closed = await until(() => beto.received.find((r) => r.event === PUSH.closed));
  assert.equal(closed.data.reason, 'kicked');
  assert.equal(room.members.has(beto.id), false);
  await beto.denied(CALL.join, { code }, 'BANNED');
  await beto.denied(CALL.say, { text: 'ei' }, 'NO_ROOM');
});

test('anfitrião: passa a função por vontade própria ou ao sair', async (t) => {
  const server = await startServer(t);
  const { host, guests: [beto, caio] } = await openRoom(server, ['Ana', 'Beto', 'Caio']);
  await host.ok(CALL.host, { id: caio.id });
  await until(() => beto.room.hostId === caio.id);
  await host.denied(CALL.configure, { bb: 200 }, 'NOT_HOST');
  await caio.ok(CALL.leave);
  await until(() => beto.room.hostId === host.id, 'quem está há mais tempo assumir');
  await host.ok(CALL.leave);
  await until(() => beto.room.hostId === beto.id);
  await beto.ok(CALL.leave);
  await until(() => server.app.rooms.rooms.size === 0, 'a sala vazia fechar');
});

test('limite de salas do servidor', async (t) => {
  const server = await startServer(t, { env: { MAX_ROOMS: '2' } });
  await openRoom(server, ['Ana']);
  await openRoom(server, ['Beto']);
  const caio = await server.client('Caio');
  await caio.denied(CALL.create, {}, 'MANY_ROOMS');
});

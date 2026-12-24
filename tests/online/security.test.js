/** Tentativas de trapaça e de abuso, pelas mesmas portas que um navegador adulterado usaria. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { io } from 'socket.io-client';
import { checkPassword, hashPassword } from '../../server/services/passwords.js';
import { nickname, text } from '../../server/utils/clean.js';
import { CODE_ALPHABET, cryptoRng, roomCode } from '../../server/utils/random.js';
import { freshDeck } from '../../shared/core/cards.js';
import { shuffle } from '../../shared/core/rng.js';
import { CALL, PUSH, mixer, openRoom, sleep, startServer, until } from './helpers.js';


test('na rede: ninguém recebe cartas ocultas, baralho ou dados internos', async (t) => {
  const server = await startServer(t);
  const { host, people, room } = await openRoom(server, ['Ana', 'Beto', 'Caio', 'Dora'], { bots: 2 });
  /** Cartas reais de cada mão, anotadas dentro do servidor. */
  const truth = new Map();
  room.start(host.id);
  const { table } = room;
  const original = table.after.bind(table);
  table.after = (events) => {
    const { hand } = table.session;
    truth.set(hand.handNo, { holes: new Map(hand.players.map((p) => [p.seat, p.hole.slice()])), board: hand.deck.slice() });
    original(events);
  };
  for (const p of people) p.auto(mixer());
  await until(() => table.session.handNo >= 30, '30 mãos', 20000);
  let checked = 0, revealed = 0;
  for (const p of people) {
    for (const { event, data } of p.received) {
      const raw = JSON.stringify(data);
      assert.ok(!/"(deck|deckPos|seed|models|passwordHash|hash|settledHand)"/.test(raw), `${event}: campo interno`);
      for (const other of people) if (other !== p) assert.ok(!raw.includes(other.token), 'o token de outra pessoa nunca é enviado');
      if (event !== PUSH.update || !data.session.hand) continue;
      const { hand } = data.session, { holes } = truth.get(hand.handNo);
      const shown = new Set([...(hand.result?.showdown ?? []).filter((e) => e.shown).map((e) => e.seat), ...(hand.revealed ? hand.players.filter((x) => !x.folded).map((x) => x.seat) : [])]);
      for (const x of hand.players) {
        checked++;
        if (x.seat === data.seat) assert.deepEqual(x.hole, holes.get(x.seat));
        else if (shown.has(x.seat)) { revealed++; assert.deepEqual(x.hole, holes.get(x.seat)); } else assert.deepEqual(x.hole, [null, null]);
      }
    }
  }
  assert.ok(checked > 2000 && revealed > 50, `${checked} mãos conferidas, ${revealed} abertas`);
});

test('fichas, vez, lugar e identidade informados pelo cliente são ignorados ou recusados', async (t) => {
  const server = await startServer(t, { scale: 0.5 });
  const { host, guests, people, room } = await openRoom(server, ['Ana', 'Beto', 'Caio'], { config: { clock: 120, speed: 'turbo' } });
  room.start(host.id);
  room.table.nextHand();
  await until(() => people.every((p) => p.game?.session.hand), 'cartas na mesa');
  const { table } = room, { hand } = table.session;
  const mover = people.find((p) => p.myTurn), idle = people.find((p) => !p.myTurn);
  const before = JSON.stringify(table.session);

  // Joga por outra pessoa: o servidor usa a conexão, não o que a mensagem diz.
  const forged = await idle.call(CALL.action, { id: 'forjada', turn: mover.game.turn.id, type: 'fold', seat: mover.seat, playerId: mover.id, stack: 999999 });
  assert.equal(forged.code, 'OUT_OF_TURN');
  for (const [type, amount, code] of [
    ['raise', 10 ** 12, 'OVER_STACK'], ['raise', 101, 'BELOW_MINIMUM'], ['raise', -500, 'BAD_VALUE'], ['raise', 0.5, 'BAD_VALUE'], ['raise', '9000', 'BAD_VALUE'],
    ['raise', NaN, 'INVALID_AMOUNT'], ['bet', 500, 'MUST_RAISE'], ['check', undefined, 'CANNOT_CHECK'], ['ganhar', undefined, 'BAD_VALUE'], [{ $ne: 1 }, 1, 'BAD_VALUE'],
  ]) {
    const reply = await mover.act(type, amount);
    assert.equal(reply.ok, false, `${String(type)} ${amount} deveria ser recusado`);
    assert.equal(reply.code, code);
  }
  for (const payload of [null, 'texto', [], 42, { __proto__: { type: 'fold' } }, { id: 'x' }]) assert.equal((await mover.call(CALL.action, payload)).ok, false);
  assert.equal(JSON.stringify(table.session), before, 'nada mudou na mesa');

  // Alterar a cópia local não muda a partida.
  mover.game.session.hand.players.find((p) => p.seat === mover.seat).stack = 10 ** 9;
  assert.equal((await mover.act('raise', 50000)).code, 'OVER_STACK');
  assert.equal((await mover.act('call')).ok, true);
  assert.ok(hand.players.every((p) => p.stack <= 10000));
  assert.equal((await idle.call(CALL.rebuy, { amount: 10 ** 6 })).code, 'NO_REBUY', 'com o stack cheio não há recompra');
  assert.ok(table.session.seats.every((s) => s.stack <= 10000));
  assert.equal(guests.length, 2);
});

test('só o anfitrião comanda a sala; durante a partida as regras não mudam', async (t) => {
  const server = await startServer(t, { scale: 0.05 });
  const { host, guests: [beto, caio], room } = await openRoom(server, ['Ana', 'Beto', 'Caio'], { bots: 1, config: { seats: 6 } });
  const botId = room.bots[0].id;
  for (const [event, payload] of [
    [CALL.configure, { sb: 1 }], [CALL.password, { password: 'x' }], [CALL.kick, { id: caio.id }], [CALL.mute, { id: caio.id, muted: true }], [CALL.host, { id: beto.id }],
    [CALL.addBot, { level: 'easy' }], [CALL.setBot, { id: botId, level: 'easy' }], [CALL.removeBot, { id: botId }], [CALL.start, {}], [CALL.stop, {}],
  ]) await beto.denied(event, { ...payload, hostId: beto.id, playerId: host.id }, 'NOT_HOST');
  await host.ok(CALL.start);
  await host.denied(CALL.configure, { bb: 10 }, 'PLAYING');
  await host.denied(CALL.addBot, { level: 'easy' }, 'PLAYING');
  await host.denied(CALL.start, {}, 'PLAYING');
});

test('regras inválidas são recusadas', async (t) => {
  const server = await startServer(t);
  const { host, room } = await openRoom(server, ['Ana', 'Beto'], { config: { seats: 4 } });
  const before = JSON.stringify(room.config);
  for (const patch of [{ seats: 11 }, { seats: 1 }, { sb: 0 }, { bb: 10 ** 9 }, { stackBb: 5 }, { clock: 1 }, { clock: '30' }, { reserve: 7 }, { mode: 'omaha' }, { speed: 'luz' }, { pace: null }, { antes: 'sim' }]) {
    assert.equal((await host.call(CALL.configure, patch)).ok, false, JSON.stringify(patch));
  }
  await host.ok(CALL.configure, { fichas: 999, __proto__: { admin: true } });
  assert.equal(JSON.stringify(room.config), before);
  await host.ok(CALL.configure, { sb: 200, bb: 100 });
  assert.ok(room.config.sb <= room.config.bb, 'o small blind nunca passa do big blind');
  await host.denied(CALL.configure, { seats: 4, mode: 'headsup', sb: 1.5 }, 'BAD_VALUE');
});

test('senha: guardada só como hash, exigida e limitada contra tentativa e erro', async (t) => {
  const hash = await hashPassword('segredo da mesa');
  assert.ok(!hash.includes('segredo'));
  assert.notEqual(hash, await hashPassword('segredo da mesa'), 'cada hash tem seu próprio sal');
  assert.equal(await checkPassword('segredo da mesa', hash), true);
  assert.equal(await checkPassword('outra', hash), false);

  const server = await startServer(t, { relaxed: false });
  const { host, code, room } = await openRoom(server, ['Ana'], { password: 'feltro verde', config: { seats: 4 } });
  assert.ok(!JSON.stringify(room.serialize()).includes('feltro verde'), 'nada em texto puro vai para o banco');
  assert.equal(host.room.locked, true);
  const beto = await server.client('Beto');
  await beto.denied(CALL.join, { code }, 'NEED_PASSWORD');
  await beto.denied(CALL.join, { code, password: 'errada' }, 'WRONG_PASSWORD');
  await beto.denied(CALL.join, { code: 'ZZZZZZ' }, 'NO_ROOM');
  let blocked = false;
  for (let i = 0; i < 15 && !blocked; i++) blocked = (await beto.call(CALL.join, { code, password: `t${i}` })).code === 'RATE';
  assert.ok(blocked, 'as tentativas são barradas');
  assert.equal((await beto.call(CALL.join, { code, password: 'feltro verde' })).code, 'RATE', 'até a senha certa espera');
});

test('quem não está na sala não age, não lê e não conversa nela', async (t) => {
  const server = await startServer(t);
  const { host, code, room } = await openRoom(server, ['Ana', 'Beto'], { password: 'abc', config: { seats: 4 } });
  await host.ok(CALL.start);
  const spy = await server.client('Espião');
  for (const event of [CALL.say, CALL.sync, CALL.action, CALL.start, CALL.kick, CALL.rebuy, CALL.leave]) assert.equal((await spy.call(event, { text: 'oi', id: 'x', turn: 1, type: 'fold', code })).ok, false);
  const { room: seen, ...peek } = await spy.ok(CALL.peek, { code });
  assert.equal(seen, undefined);
  assert.deepEqual(Object.keys(peek).sort(), ['code', 'locked', 'mine', 'name', 'people', 'playing', 'seats']);
  await sleep(50);
  assert.ok(!spy.received.some((r) => [PUSH.update, PUSH.room, PUSH.chat].includes(r.event)));
  assert.equal(room.members.size, 2);
});

test('tokens: secretos, únicos, guardados só como hash; um inventado cria outra identidade', async (t) => {
  const server = await startServer(t);
  const ana = await server.client('Ana'), beto = await server.client('Beto');
  assert.match(ana.token, /^[\w-]{43}$/);
  assert.notEqual(ana.token, beto.token);
  for (const token of [ana.id, 'x'.repeat(43), `${ana.token.slice(0, 42)}A`.replace(ana.token, 'B'.repeat(43)), { toString: 1 }, 7, `${ana.token} `]) {
    const other = await server.client('', { token: /** @type {any} */ (token) });
    assert.notEqual(other.id, ana.id);
  }
  const again = await server.client('', { token: ana.token });
  assert.equal(again.id, ana.id);
  assert.equal(again.received.find((r) => r.event === PUSH.session).data.token, undefined, 'o token não volta a ser enviado');
});

test('limite de mensagens por conexão; insistência derruba', async (t) => {
  const server = await startServer(t, { relaxed: false });
  const ana = await server.client('Ana');
  const replies = await Promise.all(Array.from({ length: 80 }, () => ana.call(CALL.ping)));
  assert.ok(replies.filter((r) => r.ok).length <= 32);
  assert.ok(replies.some((r) => r.code === 'RATE'));
  for (let i = 0; i < 400; i++) ana.socket.emit(CALL.ping, {});
  await until(() => !ana.socket.connected, 'a conexão abusiva cair');
});

test('mensagem grande demais derruba só quem enviou', async (t) => {
  const server = await startServer(t);
  const { host, guests: [beto] } = await openRoom(server, ['Ana', 'Beto']);
  beto.socket.emit(CALL.say, { text: 'x'.repeat(40000) });
  await until(() => !beto.socket.connected);
  assert.equal((await host.call(CALL.say, { text: 'continuo aqui' })).ok, true);
});

test('página de outro site não consegue abrir conexão', async (t) => {
  const server = await startServer(t);
  const attempt = (headers) => new Promise((done) => {
    const socket = io(server.url, { transports: ['websocket'], forceNew: true, reconnection: false, extraHeaders: headers });
    t.after(() => socket.close());
    socket.once(PUSH.session, () => done('entrou'));
    socket.once('connect_error', () => done('barrado'));
  });
  assert.equal(await attempt({ Origin: 'https://site-malicioso.example' }), 'barrado');
  assert.equal(await attempt({ Origin: 'null' }), 'barrado');
  assert.equal(await attempt({ Origin: server.url }), 'entrou');
});

test('chat: texto puro, limites, spam, silenciar e mensagens invisíveis', async (t) => {
  const server = await startServer(t);
  const { host, guests: [beto], room } = await openRoom(server, ['Ana', 'Beto']);
  const attack = '<img src=x onerror=alert(1)><script>roubar()</script>';
  await beto.ok(CALL.say, { text: attack });
  const got = await until(() => host.received.find((r) => r.event === PUSH.chat && r.data.kind === 'person'));
  assert.equal(got.data.text, attack, 'segue como texto; a tela nunca o interpreta como HTML');
  assert.equal(got.data.name, 'Beto');
  assert.ok(Math.abs(got.data.at - Date.now()) < 5000);
  const forged = await beto.ok(CALL.say, { text: 'x'.repeat(1000), from: host.id, name: 'Ana', kind: 'system' });
  assert.equal(forged, null);
  const last = await until(() => host.received.filter((r) => r.event === PUSH.chat && r.data.from === beto.id)[1]);
  assert.equal(last.data.text.length, 240);
  assert.equal(last.data.kind, 'person');
  await beto.denied(CALL.say, { text: ' \u200b\u202e ' }, 'EMPTY');
  let spam = null;
  for (let i = 0; i < 8 && !spam; i++) { const r = await beto.call(CALL.say, { text: `flood ${i}` }); if (!r.ok) spam = r.code; }
  assert.equal(spam, 'SPAM');
  await host.ok(CALL.say, { text: 'oi' });
  await host.ok(CALL.say, { text: 'oi' });
  await host.denied(CALL.say, { text: 'OI' }, 'SPAM');
  await host.ok(CALL.mute, { id: beto.id, muted: true });
  await beto.denied(CALL.say, { text: 'olá' }, 'MUTED');
  await host.ok(CALL.mute, { id: beto.id, muted: false });
  assert.equal(room.members.get(beto.id).muted, false);
});

test('apelidos: limpeza, tamanho e imitação de quem já está na sala', async (t) => {
  assert.equal(nickname('  Ana\u202e  Maria \n'), 'Ana Maria');
  assert.equal([...nickname('Um nome grande demais para caber')].length <= 16, true);
  for (const bad of ['', 'a', '   ', '\u200b\u200b\u200b', '!!', null, 5, {}]) assert.throws(() => nickname(bad), { code: 'BAD_NAME' });
  assert.equal(text('a\u0301\u0301\u0301\u0301\u0301\u0301', 10).length <= 5, true);
  const server = await startServer(t);
  const { code } = await openRoom(server, ['José'], { config: { seats: 4 } });
  for (const name of ['jose', 'JOSÉ', 'José\u200b']) {
    const copy = await server.client(name);
    await copy.denied(CALL.join, { code }, 'NAME_TAKEN');
  }
});

test('embaralhamento criptográfico uniforme e códigos sem caracteres ambíguos', () => {
  const rng = cryptoRng(), rounds = 13000;
  // Qui-quadrado da posição de uma carta: com 51 graus de liberdade, 99,99% das amostras ficam abaixo de 100.
  for (const card of [0, 25, 51]) {
    const seen = new Array(52).fill(0);
    for (let i = 0; i < rounds; i++) seen[shuffle(freshDeck(), rng).indexOf(card)]++;
    const chi = seen.reduce((n, x) => n + (x - rounds / 52) ** 2 / (rounds / 52), 0);
    assert.ok(chi < 105, `qui-quadrado ${chi.toFixed(1)}`);
  }
  assert.ok(!/[01OIL]/.test(CODE_ALPHABET));
  const codes = new Set(Array.from({ length: 5000 }, roomCode));
  assert.ok(codes.size > 4995);
  for (const c of codes) assert.match(c, /^[A-HJKMNP-Z2-9]{6}$/);
});

/** Servidor real em uma porta livre e clientes Socket.IO reais, com as esperas encurtadas por `scale`. */
import assert from 'node:assert/strict';
import { io } from 'socket.io-client';
import { createApp } from '../../server/app.js';
import { readConfig } from '../../server/config.js';
import { cryptoRng } from '../../server/utils/random.js';
import { freshDeck } from '../../shared/core/cards.js';
import { legalActions } from '../../shared/core/rules.js';
import { CALL, PUSH } from '../../shared/online/protocol.js';

export { rigDeck } from '../helpers.js';
export { CALL, PUSH };
export const sleep = (ms) => new Promise((go) => setTimeout(go, ms));

/** Espera uma condição. @template T @param {() => T} check @returns {Promise<T>} */
export async function until(check, label = 'condição', ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = check();
    if (value) return value;
    if (Date.now() > end) assert.fail(`tempo esgotado esperando: ${label}`);
    await sleep(3);
  }
}

/** @param {import('node:test').TestContext} t @param {{ scale?: number, relaxed?: boolean, env?: Record<string, string> }} [o] */
export async function startServer(t, { scale = 0.002, relaxed = true, env = {} } = {}) {
  const app = createApp({ ...readConfig({ DATABASE_FILE: ':memory:', LOG_LEVEL: 'silencio', ...env }), port: 0, host: '127.0.0.1' }, { scale, relaxed });
  const port = await app.listen();
  /** @type {Client[]} */
  const clients = [];
  let open = true;
  const close = async () => {
    if (!open) return;
    open = false;
    clients.forEach((c) => c.socket.close());
    await app.close();
  };
  t.after(close);
  return {
    app, port, clients, close, url: `http://127.0.0.1:${port}`,
    /** @param {string} name @param {{ token?: string|null, headers?: Record<string, string>, transports?: string[] }} [o] */
    async client(name, { token = null, headers, transports = ['websocket'] } = {}) {
      const c = new Client(io(`http://127.0.0.1:${port}`, { transports, forceNew: true, reconnection: false, auth: { token }, extraHeaders: headers }), token);
      clients.push(c);
      await c.ready;
      if (name) await c.ok(CALL.profile, { name, avatar: 'j2' });
      c.name = name;
      return c;
    },
    room: (code) => app.rooms.rooms.get(code),
  };
}

export class Client {
  constructor(socket, token) {
    this.socket = socket;
    this.token = token;
    /** Tudo o que o servidor enviou, na ordem. @type {Array<{ event: string, data: any }>} */
    this.received = [];
    this.room = null;
    this.game = null;
    this.record = null;
    this.played = new Set();
    this.policy = null;
    this.errors = [];
    this.count = 0;
    socket.onAny((event, data) => {
      this.received.push({ event, data: structuredClone(data) });
      if (event === PUSH.session) {
        this.token = data.token ?? this.token;
        this.id = data.player.id;
        this.room = data.room;
        this.game = data.game;
      }
      if (event === PUSH.room) this.room = data;
      if (event === PUSH.update) this.game = data;
      if (event === PUSH.finish) { this.record = data; this.game = null; }
      if (this.policy && (event === PUSH.update || event === PUSH.session)) this.play();
    });
    this.ready = new Promise((go, fail) => { socket.once(PUSH.session, go); socket.once('connect_error', fail); });
  }

  /** Resposta crua do servidor. */
  call(event, payload = {}) { return this.socket.timeout(5000).emitWithAck(event, payload); }

  async ok(event, payload) {
    const reply = await this.call(event, payload);
    assert.ok(reply.ok, `${event}: ${reply.code} ${reply.message}`);
    this.absorb(reply.data);
    return reply.data;
  }

  absorb(data) {
    if (data?.room?.members) { this.room = data.room; if (data.game) this.game = data.game; }
  }

  async denied(event, payload, code) {
    const reply = await this.call(event, payload);
    assert.equal(reply.ok, false, `${event} deveria ser recusado`);
    assert.equal(reply.code, code, `${event}: ${reply.message}`);
    assert.ok(reply.message.length > 5);
    return reply;
  }

  get seat() { return this.game?.seat; }
  get myTurn() { return Boolean(this.game?.turn) && this.game.turn.seat === this.game.seat && this.game.session.hand?.toAct === this.game.seat; }
  /** Ficou sem fichas em um cash game e ainda não pediu recompra. */
  get broke() {
    const { game } = this, s = game?.session;
    return Boolean(s) && s.mode === 'cash' && s.config.rebuys && game.seat !== null && s.seats[game.seat].stack === 0 && s.hand?.phase === 'complete' && !game.rebuying;
  }

  get me() { return this.game.session.seats[this.game.seat]; }

  act(type, amount, turn = this.game.turn.id) { return this.call(CALL.action, { id: `${this.id}-${++this.count}`, turn, type, amount }); }

  /** Joga (e recompra) sozinho a partir do que recebeu. @param {(hand: any, me: any, client: Client) => [string, number?]} policy */
  auto(policy) {
    this.policy = policy;
    this.play();
  }

  async play() {
    if (this.policy && this.broke) this.call(CALL.rebuy).catch(() => {});
    if (!this.policy || !this.myTurn) return;
    const { turn, session, seat } = this.game;
    const key = `${session.id}-${turn.id}`; // o número da vez recomeça a cada partida
    if (this.played.has(key)) return;
    this.played.add(key);
    const [type, amount] = this.policy(session.hand, session.hand.players.find((p) => p.seat === seat), this);
    const reply = await this.call(CALL.action, { id: `auto-${this.id}-${turn.id}`, turn: turn.id, type, amount }).catch(() => null);
    if (reply && !reply.ok && !['STALE', 'NO_TURN', 'OUT_OF_TURN', 'NO_GAME', 'NOT_MEMBER', 'NO_ROOM'].includes(reply.code)) this.errors.push(`${type} ${amount}: ${reply.code} ${reply.message}`);
  }

  close() { this.socket.close(); }
}

/** Passa ou paga sempre. */
export const caller = (hand, me) => [hand.currentBet > me.bet ? 'call' : 'check'];
/** Tudo na primeira chance. */
export const shover = () => ['allin'];
/** Mistura desistências, pagamentos, aumentos e all-ins, sempre válidos. */
export function mixer(random = Math.random) {
  return (hand) => {
    const legal = legalActions(hand), r = random();
    if (r < 0.07 && (legal.canRaise || legal.canBet || legal.callIsAllIn)) return ['allin'];
    if (r < 0.2 && legal.toCall > 0) return ['fold'];
    if (r < 0.42 && (legal.canBet || legal.canRaise)) return [legal.canBet ? 'bet' : 'raise', Math.min(legal.maxTo, legal.minTo + Math.floor(random() * 3) * hand.bb)];
    return [legal.canCheck ? 'check' : 'call'];
  };
}

/** Gerador que faz o próximo embaralhamento produzir exatamente este baralho. @param {number[]} deck */
export function riggedRng(deck, button = 0) {
  const real = cryptoRng();
  const current = freshDeck(), script = [];
  for (let i = 51; i > 0; i--) {
    const j = current.indexOf(deck[i]);
    script.push(j);
    [current[i], current[j]] = [current[j], current[i]];
  }
  return {
    next: () => real.next(), float: () => real.float(),
    int: (n) => (n === 52 || (script.length < 51 && script.length > 0) ? script.shift() : n <= 10 && script.length ? button : real.int(n)),
  };
}

/** Abre uma sala com as pessoas indicadas, todas prontas. */
export async function openRoom(server, names, { config = {}, bots = 0, level = 'easy', password = '' } = {}) {
  const [host, ...guests] = await Promise.all(names.map((n) => server.client(n)));
  const { room } = await host.ok(CALL.create, { name: 'Sala de teste', password, config: { seats: Math.max(2, names.length + bots), ...config } });
  for (const g of guests) await g.ok(CALL.join, { code: room.code, password });
  for (let i = 0; i < bots; i++) await host.ok(CALL.addBot, { level });
  for (const g of guests) await g.ok(CALL.ready, { ready: true });
  return { host, guests, people: [host, ...guests], code: room.code, room: server.room(room.code) };
}

/** Fichas em jogo iguais às fichas compradas. */
export function assertChips(table) {
  const { session } = table;
  const inPlay = session.seats.reduce((n, s) => n + (s.stack || 0), 0) + [...table.bank.values()].reduce((n, b) => n + b.stack, 0);
  const bought = session.mode === 'cash' || session.mode === 'training'
    ? session.seats.reduce((n, s) => n + (s.invested || 0), 0) + [...table.bank.values()].reduce((n, b) => n + b.invested, 0)
    : session.config.stack * session.seats.length;
  assert.equal(inPlay, bought, 'fichas em jogo iguais às compradas');
}

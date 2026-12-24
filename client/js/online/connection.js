/**
 * Ligação com o servidor: guarda o que ele informou (jogador, sala, conversa e mesa) e avisa as telas.
 * Nada aqui decide a partida; os pedidos podem ser recusados e o estado que vale é sempre o recebido.
 *
 * @typedef {'idle'|'connecting'|'online'|'offline'|'replaced'} Status
 */
import { io } from 'socket.io-client';
import { CALL, PUSH } from '../../../shared/online/protocol.js';

/** Pedido recusado ou sem resposta, com texto que pode ser mostrado. */
export class OnlineError extends Error {
  /** @param {string} code @param {string} message @param {any} [extra] */
  constructor(code, message, extra) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

const PING_EVERY = 4000;

export class Online {
  /** @param {import('../state/app.js').App} app */
  constructor(app) {
    this.app = app;
    /** @type {{ token: string|null, code: string|null, config?: any }} */
    this.saved = { token: null, code: null, ...app.storage.get('online', {}) };
    /** @type {Status} */
    this.status = 'idle';
    this.player = { id: '', name: '', avatar: '' };
    /** @type {any} */
    this.room = null;
    /** @type {any[]} */
    this.chat = [];
    this.unread = 0;
    this.chatOpen = false;
    /** Última situação da mesa recebida. @type {any} */
    this.game = null;
    /** Resultado da última partida. @type {any} */
    this.record = null;
    this.address = { url: null, lan: [] };
    /** @type {number|null} */
    this.latency = null;
    /** Silenciados só para esta pessoa. @type {Set<string>} */
    this.hushed = new Set();
    this.lostAt = 0;
    /** @type {Map<string, Set<Function>>} */
    this.listeners = new Map();
    /** @type {import('socket.io-client').Socket|null} */
    this.socket = null;
  }

  /** @param {string} event @param {Function} fn */
  on(event, fn) {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event).add(fn);
    return () => this.listeners.get(event).delete(fn);
  }

  emit(event, payload) { for (const fn of [...(this.listeners.get(event) || [])]) fn(payload); }

  save(patch) {
    Object.assign(this.saved, patch);
    this.app.storage.set('online', this.saved);
  }

  get isHost() { return Boolean(this.room) && this.room.hostId === this.player.id; }
  /** Estava em uma sala quando a página foi fechada ou recarregada. */
  get wasInRoom() { return Boolean(this.saved.token && this.saved.code); }

  /** @param {Status} status */
  setStatus(status) {
    if (this.status === status) return;
    if (status === 'offline') this.lostAt = Date.now();
    this.status = status;
    this.emit('status', status);
  }

  // ------------------------------------------------ conexão

  /** Conecta ao servidor que entregou esta página, seja qual for o endereço do momento. */
  open() {
    if (this.socket) {
      if (this.status === 'replaced' || !this.socket.active) this.socket.connect();
      if (this.status === 'replaced') this.setStatus('connecting');
      return;
    }
    this.setStatus('connecting');
    const socket = this.socket = io({
      transports: ['websocket', 'polling'], tryAllTransports: true, auth: (done) => done({ token: this.saved.token }),
      reconnectionDelay: 600, reconnectionDelayMax: 4000, timeout: 9000,
    });
    socket.on('disconnect', (reason) => {
      this.latency = null;
      if (this.status === 'replaced') return;
      this.setStatus('offline');
      if (reason === 'io server disconnect') this.retryLater();
    });
    socket.on('connect_error', () => {
      if (this.status !== 'replaced') this.setStatus('offline');
      if (!socket.active) this.retryLater(); // recusado pelo servidor: a biblioteca não tenta de novo sozinha
    });
    socket.on(PUSH.replaced, () => this.setStatus('replaced'));
    socket.on(PUSH.session, (data) => this.greet(data));
    socket.on(PUSH.address, ({ url }) => { this.address.url = url; this.emit('address'); });
    socket.on(PUSH.room, (room) => this.setRoom(room));
    socket.on(PUSH.latency, (all) => {
      for (const m of this.room?.members ?? []) if (m.id in all) m.latency = all[m.id];
      this.emit('latency');
    });
    socket.on(PUSH.closed, (info) => {
      this.forgetRoom();
      this.emit('closed', info);
    });
    socket.on(PUSH.update, (update) => this.setGame(update));
    socket.on(PUSH.finish, (record) => {
      this.record = record;
      this.game = null;
      this.emit('finish', record);
    });
    socket.on(PUSH.chat, (message) => this.hear(message));
    socket.on(PUSH.claim, (claim) => this.emit('claim', claim));
    socket.on(PUSH.error, (problem) => this.emit('problem', problem));
    this.pinger = setInterval(() => this.measure(), PING_EVERY);
  }

  retryLater() {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => { if (this.status === 'offline') this.socket.connect(); }, 2500);
  }

  /** Tenta agora, sem esperar o próximo intervalo. */
  retryNow() {
    if (!this.socket || this.socket.connected) return;
    this.socket.disconnect().connect();
  }

  greet(data) {
    if (data.token) this.save({ token: data.token });
    this.player = data.player;
    this.address = data.address;
    this.chat = data.chat;
    const had = this.room ?? this.wasInRoom;
    this.game = data.game ? { ...data.game, at: performance.now() } : null;
    if (data.room) this.setRoom(data.room);
    else this.forgetRoom();
    this.setStatus('online');
    this.emit('session', { lostRoom: Boolean(had) && !data.room });
    if (this.game) this.emit('game', this.game);
    this.emit('chat');
    this.measure();
  }

  setRoom(room) {
    const now = performance.now();
    for (const m of room.members) m.until = m.reserveLeft === null ? null : now + m.reserveLeft;
    this.room = room;
    if (this.saved.code !== room.code) this.save({ code: room.code });
    this.emit('room', room);
  }

  forgetRoom() {
    this.room = null;
    this.game = null;
    this.chat = [];
    this.unread = 0;
    this.hushed.clear();
    if (this.saved.code) this.save({ code: null });
  }

  setGame(update) {
    update.at = performance.now();
    this.game = { ...update, events: undefined };
    this.emit('game', update);
  }

  hear(message) {
    this.chat.push(message);
    if (this.chat.length > 200) this.chat.shift();
    if (message.kind === 'person' && message.from !== this.player.id && !this.chatOpen && !this.hushed.has(message.from)) this.unread++;
    this.emit('chat', message);
  }

  async measure() {
    if (!this.socket?.connected) return;
    const start = performance.now();
    try { await this.request(CALL.ping, { last: this.latency }, { timeout: 6000 }); } catch { return; }
    this.latency = Math.round(performance.now() - start);
    this.emit('latency');
  }

  /**
   * Envia um pedido e espera a resposta. Com `tries` maior que 1, repete quando a resposta se perde;
   * só para pedidos que o servidor reconhece como repetidos.
   * @param {string} event @param {object} [payload] @param {{ tries?: number, timeout?: number }} [o] @returns {Promise<any>}
   */
  async request(event, payload = {}, { tries = 1, timeout = 8000 } = {}) {
    for (let i = 1; ; i++) {
      if (!this.socket?.connected) throw new OnlineError('OFFLINE', 'Sem conexão com o servidor. Aguarde a reconexão.');
      let reply;
      try {
        reply = await this.socket.timeout(timeout).emitWithAck(event, payload);
      } catch {
        if (i < tries) continue;
        throw new OnlineError('TIMEOUT', 'O servidor demorou a responder. Tente de novo.');
      }
      if (reply.ok) return reply.data;
      throw new OnlineError(reply.code, reply.message, reply.extra);
    }
  }

  // ------------------------------------------------ pedidos compostos

  /** @param {{ name: string, avatar: string }} profile */
  async identify({ name, avatar }) {
    if (this.player.name === name && this.player.avatar === avatar) return;
    this.player = await this.request(CALL.profile, { name, avatar });
  }

  enter({ room, chat, game }) {
    this.chat = chat;
    this.unread = 0;
    this.record = null;
    // A mesa pode já ter chegado por conta própria, mais nova que esta resposta.
    if (game && !this.game) this.game = { ...game, at: performance.now() };
    this.setRoom(room);
    this.emit('chat');
  }

  async create(options) { this.enter(await this.request(CALL.create, options)); }
  async join(code, password) { this.enter(await this.request(CALL.join, { code, password })); }

  async leave() {
    await this.request(CALL.leave);
    this.forgetRoom();
    this.emit('left');
  }

  // ------------------------------------------------ convite

  /** O navegador está no computador do servidor ou na mesma rede, e não no endereço público. */
  get isLocal() { return /^(localhost|127\.|\[::1\]|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(location.hostname); }

  /** Endereço que os amigos conseguem abrir. */
  get inviteBase() { return this.isLocal ? this.address.url || this.address.lan[0] || location.origin : location.origin; }

  get inviteUrl() { return `${this.inviteBase}/?sala=${this.room?.code ?? ''}`; }

  /** Alcance do convite: internet, mesma rede ou só este computador. */
  get reach() { return !this.isLocal || this.address.url ? 'internet' : this.address.lan.length || location.hostname !== 'localhost' ? 'rede' : 'aqui'; }
}

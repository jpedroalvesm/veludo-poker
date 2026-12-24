/**
 * Sala privada: participantes, anfitrião, regras, bots, chat e a mesa em andamento.
 * Conversa com a rede apenas pelo contexto recebido (`send`, `save`, `remove`).
 *
 * @typedef {{
 *   id: string, name: string, avatar: string, ready: boolean, online: boolean, away: boolean, muted: boolean,
 *   since: number, latency: number|null, timers: { reserve?: NodeJS.Timeout, host?: NodeJS.Timeout }
 * }} Member
 * @typedef {{
 *   send: (playerId: string, event: string, payload?: any) => void, save: (room: Room) => void, remove: (room: Room, reason: string) => void,
 *   released: (playerId: string) => void, scale: number, emptyRoomMs: number, log: ReturnType<typeof import('../utils/logger.js').createLogger>
 * }} Context
 */
import { BOTS, LEVELS, STYLES, botById } from '../../shared/ai/profiles.js';
import { shuffle } from '../../shared/core/rng.js';
import { isKnockout } from '../../shared/game/session.js';
import { PUSH, minimumPlayers, sessionConfig } from '../../shared/online/protocol.js';
import { Table } from '../engine/table.js';
import { visibleEvents, visibleSession } from '../engine/visibility.js';
import { checkPassword } from '../services/passwords.js';
import { nameKey, oneOf } from '../utils/clean.js';
import { UserError } from '../utils/errors.js';
import { cryptoRng } from '../utils/random.js';
import { Chat } from './chat.js';
import { mergeConfig } from './roomConfig.js';

/** Anfitrião sem conexão por mais que isso passa a função adiante. */
const HOST_GRACE = 20000;

export class Room {
  /** @param {{ code: string, name: string, passwordHash: string|null, config: import('../../shared/online/protocol.js').RoomConfig }} base @param {Context} ctx */
  constructor({ code, name, passwordHash, config }, ctx) {
    this.code = code;
    this.name = name;
    this.passwordHash = passwordHash;
    this.config = config;
    this.ctx = ctx;
    this.hostId = '';
    /** @type {Map<string, Member>} */
    this.members = new Map();
    /** @type {Array<{ id: string, level: string }>} */
    this.bots = [];
    /** Removidos pelo anfitrião não voltam. @type {Set<string>} */
    this.banned = new Set();
    /** Placar acumulado das partidas da sala. @type {Map<string, { id: string, name: string, avatar: string, net: number, matches: number, wins: number }>} */
    this.scores = new Map();
    /** @type {any} */
    this.last = null;
    this.chat = new Chat();
    /** @type {Table|null} */
    this.table = null;
    this.startedAt = 0;
    /** @type {NodeJS.Timeout|undefined} */
    this.emptyTimer = undefined;
    this.closed = false;
  }

  // ------------------------------------------------ avisos

  get online() { return [...this.members.values()].filter((m) => m.online); }
  get size() { return this.members.size + this.bots.length; }

  broadcast(event, payload) { for (const m of this.online) this.ctx.send(m.id, event, payload); }

  /** Junta mudanças do mesmo instante num só aviso. */
  changed() {
    if (this.pendingUpdate || this.closed) return;
    this.pendingUpdate = true;
    setImmediate(() => {
      this.pendingUpdate = false;
      if (this.closed) return;
      this.broadcast(PUSH.room, this.view());
      this.ctx.save(this);
    });
  }

  note(line) { this.broadcast(PUSH.chat, this.chat.system(line)); }

  /** O que todos da sala podem ver dela. */
  view() {
    const now = Date.now();
    const reserve = this.config.reserve * 1000 * this.ctx.scale;
    return {
      code: this.code, name: this.name, locked: Boolean(this.passwordHash), hostId: this.hostId, config: this.config,
      status: this.table ? 'playing' : 'lobby',
      members: [...this.members.values()].map((m) => ({
        id: m.id, name: m.name, avatar: m.avatar, ready: m.ready, online: m.online, away: m.away, muted: m.muted, latency: m.latency,
        reserveLeft: m.online ? null : Math.max(0, m.since + reserve - now),
      })),
      bots: this.bots.map((b) => ({ ...b, name: botById(b.id).name, style: botById(b.id).style })),
      scores: [...this.scores.values()].sort((a, b) => b.net - a.net), last: this.last,
    };
  }

  /** @param {string} playerId */
  gameState(playerId, events = null) {
    const { table } = this;
    const seat = table.seatOf(playerId)?.seat ?? null;
    return {
      v: table.version, session: visibleSession(table.session, seat), seat, turn: table.turnInfo(),
      waiting: table.waiting, closing: table.closing, queued: table.queue.has(playerId), rebuying: Boolean(table.people.get(playerId)?.rebuy),
      ...(events ? { events: visibleEvents(events, seat) } : {}),
    };
  }

  /** @param {string} playerId */
  member(playerId) {
    const m = this.members.get(playerId);
    if (!m) throw new UserError('NOT_MEMBER', 'Você não está nesta sala.');
    return m;
  }

  /** @param {string} playerId */
  requireHost(playerId) {
    this.member(playerId);
    if (playerId !== this.hostId) throw new UserError('NOT_HOST', 'Só o anfitrião pode fazer isso.');
  }

  requireLobby() {
    if (this.table) throw new UserError('PLAYING', 'Espere a partida terminar para mudar a sala.');
  }

  // ------------------------------------------------ entrada e saída

  /** Dono do apelido, se já houver um na sala. @param {string} name @param {string} [exceptId] */
  holderOf(name, exceptId) {
    const key = nameKey(name);
    const person = [...this.members.values()].find((m) => m.id !== exceptId && nameKey(m.name) === key);
    if (person) return person;
    return this.bots.some((b) => nameKey(botById(b.id).name) === key) ? { id: '', online: true } : null;
  }

  /** @param {string} password */
  async allow(password) {
    if (this.passwordHash && !(await checkPassword(password, this.passwordHash))) {
      throw new UserError(password ? 'WRONG_PASSWORD' : 'NEED_PASSWORD', password ? 'Senha incorreta.' : 'Esta sala pede uma senha.');
    }
  }

  /** @param {{ id: string, name: string, avatar: string }} person */
  join(person) {
    if (this.closed) throw new UserError('NO_ROOM', 'Esta sala foi encerrada.');
    if (this.members.has(person.id)) return;
    if (this.banned.has(person.id)) throw new UserError('BANNED', 'O anfitrião removeu você desta sala.');
    const holder = this.holderOf(person.name);
    if (holder) throw new UserError('NAME_TAKEN', `Já existe alguém chamado ${person.name} nesta sala. Escolha outro apelido.`, { claimable: !holder.online });
    if (this.size >= this.config.seats) throw new UserError('ROOM_FULL', `A sala está cheia: ${this.config.seats} participantes.`);
    this.members.set(person.id, { ...person, ready: false, online: true, away: false, muted: false, since: Date.now(), latency: null, timers: {} });
    if (!this.hostId) this.hostId = person.id;
    this.note(`${person.name} entrou na sala.`);
    this.wakeUp();
    this.table?.sit(person);
    this.changed();
  }

  /** Voltou a ter alguém conectado: destrava a mesa e reinicia as contagens de quem ainda falta. */
  wakeUp() {
    if (!this.emptyTimer) return;
    clearTimeout(this.emptyTimer);
    this.emptyTimer = undefined;
    this.table?.resume();
    for (const m of this.members.values()) if (!m.online) this.watchAbsence(m, true);
  }

  /** Conexão restabelecida. @param {string} playerId */
  connect(playerId) {
    const m = this.member(playerId);
    const back = !m.online;
    m.online = true;
    m.since = Date.now();
    clearTimeout(m.timers.reserve);
    clearTimeout(m.timers.host);
    this.wakeUp();
    this.table?.setOnline(playerId, true);
    if (back) this.note(`${m.name} voltou.`);
    this.changed();
  }

  /** @param {string} playerId */
  disconnect(playerId) {
    const m = this.members.get(playerId);
    if (this.closed || !m?.online) return;
    m.online = false;
    m.latency = null;
    this.table?.setOnline(playerId, false);
    if (!this.online.length) return this.fallAsleep();
    this.note(`${m.name} perdeu a conexão. O lugar fica reservado.`);
    this.watchAbsence(m);
    this.changed();
  }

  /** Conta o prazo da reserva e o da troca de anfitrião. @param {Member} m */
  watchAbsence(m, restart = false) {
    if (restart) clearTimeout(m.timers.reserve), clearTimeout(m.timers.host);
    m.since = Date.now();
    const { scale } = this.ctx;
    m.timers.reserve = setTimeout(() => this.release(m.id, `${m.name} não voltou a tempo e deixou o lugar.`), this.config.reserve * 1000 * scale);
    if (m.id === this.hostId) m.timers.host = setTimeout(() => this.passHost('perdeu a conexão'), HOST_GRACE * scale);
  }

  /** Ninguém conectado: a mesa congela e a sala fecha se ninguém voltar. */
  fallAsleep() {
    this.table?.pause();
    for (const m of this.members.values()) clearTimeout(m.timers.reserve), clearTimeout(m.timers.host);
    clearTimeout(this.emptyTimer);
    this.emptyTimer = setTimeout(() => this.close('vazia'), this.ctx.emptyRoomMs * this.ctx.scale);
    this.ctx.save(this);
  }

  /** Tira alguém da sala e da mesa. @param {string} playerId @param {string} line */
  release(playerId, line) {
    const m = this.members.get(playerId);
    if (!m) return;
    clearTimeout(m.timers.reserve);
    clearTimeout(m.timers.host);
    this.members.delete(playerId);
    this.ctx.released(playerId);
    this.table?.leave(playerId);
    if (!this.members.size) return this.close('vazia');
    this.note(line);
    if (playerId === this.hostId) this.passHost();
    if (!this.online.length) this.fallAsleep();
    this.changed();
  }

  /** @param {string} playerId */
  leave(playerId) {
    this.release(playerId, `${this.member(playerId).name} saiu da sala.`);
  }

  /** @param {string} byId @param {string} targetId */
  kick(byId, targetId) {
    this.requireHost(byId);
    if (byId === targetId) throw new UserError('BAD_VALUE', 'Para sair, use a opção Sair da sala.');
    const target = this.member(targetId);
    this.banned.add(targetId);
    this.ctx.send(targetId, PUSH.closed, { reason: 'kicked', message: 'O anfitrião removeu você da sala.' });
    this.release(targetId, `O anfitrião removeu ${target.name} da sala.`);
  }

  // ------------------------------------------------ anfitrião

  /** Passa a função a quem está conectado há mais tempo na sala. */
  passHost(why = 'saiu') {
    const heir = this.online.find((m) => m.id !== this.hostId) ?? [...this.members.values()].find((m) => m.id !== this.hostId);
    if (heir) this.setHost(heir.id, why);
  }

  /** @param {string} playerId @param {string} [why] */
  setHost(playerId, why = '') {
    if (this.hostId === playerId) return;
    this.hostId = playerId;
    this.note(`${this.members.get(playerId).name} agora é o anfitrião${why ? `: quem estava antes ${why}` : ''}.`);
    this.changed();
  }

  /** @param {string} byId @param {string} targetId */
  handOver(byId, targetId) {
    this.requireHost(byId);
    if (!this.member(targetId).online) throw new UserError('OFFLINE', 'Essa pessoa está sem conexão agora.');
    this.setHost(targetId);
  }

  // ------------------------------------------------ preparação

  /** @param {string} byId @param {any} patch */
  configure(byId, patch) {
    this.requireHost(byId);
    this.requireLobby();
    const next = mergeConfig(this.config, patch);
    if (next.seats < this.size) {
      throw new UserError('TOO_MANY', next.mode === 'headsup'
        ? 'O heads-up é para dois. Remova participantes ou escolha outro modo.'
        : `Já há ${this.size} participantes. Remova alguém para diminuir a mesa.`);
    }
    this.config = next;
    this.changed();
  }

  /** @param {string} playerId @param {boolean} ready */
  setReady(playerId, ready) {
    this.requireLobby();
    this.member(playerId).ready = ready;
    this.changed();
  }

  /** @param {string} byId @param {string} targetId @param {boolean} muted */
  mute(byId, targetId, muted) {
    this.requireHost(byId);
    const target = this.member(targetId);
    if (target.muted === muted) return;
    target.muted = muted;
    this.note(muted ? `O anfitrião silenciou ${target.name} no chat.` : `${target.name} pode falar no chat de novo.`);
    this.changed();
  }

  /** @param {string} byId @param {unknown} style estilo desejado ou vazio para qualquer um @param {unknown} level */
  addBot(byId, style, level) {
    this.requireHost(byId);
    this.requireLobby();
    const wanted = style ? oneOf(style, Object.keys(STYLES), 'Estilo') : null;
    const skill = oneOf(level, Object.keys(LEVELS), 'Dificuldade');
    if (this.size >= this.config.seats) throw new UserError('ROOM_FULL', `A mesa já tem ${this.config.seats} participantes.`);
    const free = BOTS.filter((b) => (!wanted || b.style === wanted) && !this.bots.some((x) => x.id === b.id) && !this.holderOf(b.name));
    if (!free.length) throw new UserError('NO_BOT', 'Todos os adversários desse estilo já estão na mesa.');
    this.bots.push({ id: shuffle(free, cryptoRng())[0].id, level: skill });
    this.changed();
  }

  /** @param {string} byId @param {string} botId @param {unknown} level */
  setBot(byId, botId, level) {
    this.requireHost(byId);
    this.requireLobby();
    const bot = this.bots.find((b) => b.id === botId);
    if (!bot) throw new UserError('NO_BOT', 'Este bot não está na sala.');
    bot.level = oneOf(level, Object.keys(LEVELS), 'Dificuldade');
    this.changed();
  }

  /** @param {string} byId @param {string} botId */
  removeBot(byId, botId) {
    this.requireHost(byId);
    this.requireLobby();
    this.bots = this.bots.filter((b) => b.id !== botId);
    this.changed();
  }

  // ------------------------------------------------ partida

  /** @param {string} byId */
  start(byId) {
    this.requireHost(byId);
    this.requireLobby();
    const people = this.online;
    const late = people.filter((m) => !m.ready && m.id !== this.hostId);
    if (late.length) throw new UserError('NOT_READY', `Falta confirmar: ${late.map((m) => m.name).join(', ')}.`);
    const total = people.length + this.bots.length, min = minimumPlayers(this.config.mode);
    if (total < min) {
      throw new UserError('TOO_FEW', this.config.mode === 'tournament'
        ? 'O torneio pede ao menos 3 participantes. Para dois, use o heads-up.'
        : 'É preciso ao menos mais um participante. Convide alguém ou adicione um bot.');
    }
    const players = shuffle([
      ...people.map((m) => ({ id: m.id, kind: /** @type {const} */ ('human'), name: m.name, avatar: m.avatar })),
      ...this.bots.map((b) => ({ id: b.id, kind: /** @type {const} */ ('bot'), name: botById(b.id).name, avatar: b.id, style: botById(b.id).style, level: b.level })),
    ], cryptoRng());
    for (const m of this.members.values()) { m.ready = false; m.away = false; }
    this.startedAt = Date.now();
    this.table = Table.create(sessionConfig(this.config), players, this.tableOptions());
    this.note('A partida começou. Boa sorte!');
    this.table.begin();
    this.changed();
  }

  tableOptions(banked = []) {
    return {
      speed: this.config.speed, seats: this.config.seats, scale: this.ctx.scale, banked,
      hooks: {
        push: (events) => { for (const m of this.online) this.ctx.send(m.id, PUSH.update, this.gameState(m.id, events)); },
        settled: () => this.ctx.save(this),
        note: (line) => this.note(line),
        away: (id, away) => {
          const m = this.members.get(id);
          if (!m || m.away === away) return;
          m.away = away;
          this.changed();
        },
        finished: (reason) => this.conclude(reason),
      },
    };
  }

  /** @param {string} byId */
  stop(byId) {
    this.requireHost(byId);
    if (!this.table) throw new UserError('NO_GAME', 'Não há partida em andamento.');
    if (this.table.closing) return;
    this.note(this.table.midHand ? 'O anfitrião encerrou a partida: esta é a última mão.' : 'O anfitrião encerrou a partida.');
    this.table.close();
    this.table?.push();
  }

  /** @param {string} playerId */
  requireTable(playerId) {
    this.member(playerId);
    if (!this.table) throw new UserError('NO_GAME', 'Não há partida em andamento.');
    return this.table;
  }

  /** Fecha a partida: classificação, placar e volta à sala. @param {string} reason */
  conclude(reason) {
    const { table } = this, { session } = table;
    const knockout = isKnockout(session);
    const row = (s, net, extra) => ({ id: s.id, name: s.name, avatar: s.avatar, kind: s.kind ?? 'human', stack: s.stack, invested: s.invested, net, ...extra });
    const seated = session.seats.filter((s) => s.status !== 'empty');
    const standings = [
      ...seated.map((s) => row(s, s.prize - s.invested, { place: s.place, prize: s.prize })),
      ...[...table.bank.values()].map((b) => row(b, b.stack - b.invested, { place: null, prize: b.stack })),
    ].sort((a, b) => (knockout ? a.place - b.place : b.net - a.net));
    const record = {
      id: session.id, mode: session.mode, reason, hands: session.handNo, playedMs: Date.now() - this.startedAt, standings,
    };
    this.table = null;
    if (session.handNo > 0) {
      this.last = record;
      if (session.mode !== 'training') this.score(standings, knockout);
    }
    for (const m of this.members.values()) m.away = false;
    this.broadcast(PUSH.finish, record);
    this.note('A partida terminou.');
    this.changed();
  }

  score(standings, knockout) {
    standings.forEach((s, i) => {
      const line = this.scores.get(s.id) ?? { id: s.id, name: s.name, avatar: s.avatar, net: 0, matches: 0, wins: 0 };
      line.net += s.net;
      line.matches++;
      if (knockout ? s.place === 1 : i === 0 && s.net > 0) line.wins++;
      this.scores.set(s.id, line);
    });
  }

  // ------------------------------------------------ encerramento e persistência

  /** @param {string} reason */
  close(reason) {
    if (this.closed) return;
    this.closed = true;
    clearTimeout(this.emptyTimer);
    for (const m of this.members.values()) clearTimeout(m.timers.reserve), clearTimeout(m.timers.host);
    this.table?.destroy();
    this.ctx.remove(this, reason);
  }

  /** Para o desligamento: para os relógios sem apagar a sala. */
  freeze() {
    this.closed = true;
    clearTimeout(this.emptyTimer);
    for (const m of this.members.values()) clearTimeout(m.timers.reserve), clearTimeout(m.timers.host);
    this.table?.destroy();
  }

  serialize() {
    return {
      format: 1, code: this.code, name: this.name, passwordHash: this.passwordHash, config: this.config, hostId: this.hostId,
      members: [...this.members.values()].map(({ id, name, avatar, muted }) => ({ id, name, avatar, muted })),
      bots: this.bots, banned: [...this.banned], scores: [...this.scores.values()], last: this.last,
      startedAt: this.startedAt, table: this.table ? this.table.snapshot() : null,
    };
  }

  /** Recria a sala depois de o servidor reiniciar. A mão interrompida é anulada. @param {any} data @param {Context} ctx */
  static restore(data, ctx) {
    if (data.format !== 1) throw new Error('Formato de sala desconhecido.');
    const room = new Room(data, ctx);
    Object.assign(room, { hostId: data.hostId, bots: data.bots, banned: new Set(data.banned), last: data.last, startedAt: data.startedAt });
    for (const s of data.scores) room.scores.set(s.id, s);
    for (const m of data.members) room.members.set(m.id, { ...m, ready: false, online: false, away: false, since: Date.now(), latency: null, timers: {} });
    if (data.table) {
      room.table = new Table(data.table.session, room.tableOptions(data.table.banked));
      for (const p of room.table.people.values()) p.online = false;
      room.table.pause();
      room.table.schedule(1500 * ctx.scale, () => room.table.nextHand());
      room.chat.system('O servidor foi reiniciado. A mão interrompida foi anulada, com as apostas devolvidas.');
    }
    room.fallAsleep();
    return room;
  }
}

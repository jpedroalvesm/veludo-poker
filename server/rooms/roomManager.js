/** Todas as salas abertas e quem está em cada uma. */
import { PUSH } from '../../shared/online/protocol.js';
import { hashPassword } from '../services/passwords.js';
import { text } from '../utils/clean.js';
import { UserError } from '../utils/errors.js';
import { publicId, roomCode } from '../utils/random.js';
import { Room } from './room.js';
import { newConfig } from './roomConfig.js';

const SAVED_FOR = 24 * 3600 * 1000;
const CLAIM_TTL = 120000;

export class RoomManager {
  /**
   * @param {{
   *   database: import('../services/database.js').Database, sessions: import('../services/sessions.js').Sessions,
   *   send: (playerId: string, event: string, payload?: any) => void, log: any, maxRooms: number, emptyRoomMs: number, scale?: number
   * }} deps
   */
  constructor({ database, sessions, send, log, maxRooms, emptyRoomMs, scale = 1 }) {
    this.database = database;
    this.sessions = sessions;
    this.send = send;
    this.log = log;
    this.maxRooms = maxRooms;
    /** @type {Map<string, Room>} */
    this.rooms = new Map();
    /** @type {Map<string, Room>} jogador → sala */
    this.places = new Map();
    /** Pedidos de retorno a um lugar, à espera do anfitrião. @type {Map<string, any>} */
    this.claims = new Map();
    /** @type {import('./room.js').Context} */
    this.context = {
      send, log, scale, emptyRoomMs,
      save: (room) => this.save(room),
      released: (playerId) => { if (this.places.get(playerId)) this.places.delete(playerId); },
      remove: (room, reason) => this.remove(room, reason),
    };
  }

  /** Reabre as salas gravadas pela execução anterior. */
  restore() {
    for (const data of this.database.loadRooms(Date.now() - SAVED_FOR)) {
      try {
        const room = Room.restore(data, this.context);
        this.rooms.set(room.code, room);
        for (const id of room.members.keys()) this.places.set(id, room);
        this.log.info(`Sala ${room.code} recuperada da execução anterior.`);
      } catch (error) { this.log.warn('Uma sala gravada não pôde ser recuperada:', error.message); }
    }
  }

  /** @param {Room} room */
  save(room) {
    if (room.closed) return;
    try { this.database.saveRoom(room.code, room.serialize(), Date.now()); } catch (error) { this.log.error('Não foi possível gravar a sala:', error.message); }
  }

  remove(room, reason) {
    this.rooms.delete(room.code);
    for (const id of room.members.keys()) if (this.places.get(id) === room) this.places.delete(id);
    try { this.database.dropRoom(room.code); } catch (error) { this.log.error('Não foi possível apagar a sala:', error.message); }
    this.log.info(`Sala ${room.code} encerrada (${reason}).`);
  }

  /** @param {string} playerId */
  roomOf(playerId) {
    const room = this.places.get(playerId);
    if (!room) throw new UserError('NO_ROOM', 'Você não está em nenhuma sala.');
    return room;
  }

  /** @param {string} code */
  find(code) {
    const room = this.rooms.get(code);
    if (!room) throw new UserError('NO_ROOM', 'Nenhuma sala com este código. Confira as letras ou peça um novo convite.');
    return room;
  }

  /** @param {import('../services/sessions.js').PlayerSession} player */
  requireFree(player) {
    if (this.places.has(player.playerId)) throw new UserError('IN_ROOM', 'Você já está em uma sala. Saia dela primeiro.');
    if (!player.name) throw new UserError('BAD_NAME', 'Escolha um apelido antes.');
  }

  /** @param {import('../services/sessions.js').PlayerSession} player @param {{ name?: unknown, password: string, config?: any }} o */
  async create(player, { name, password, config }) {
    this.requireFree(player);
    if (this.rooms.size >= this.maxRooms) throw new UserError('MANY_ROOMS', 'O servidor está com o máximo de salas abertas. Tente mais tarde.');
    const rules = newConfig(config);
    const passwordHash = password ? await hashPassword(password) : null;
    this.requireFree(player); // a senha leva um instante; outro pedido pode ter chegado antes
    let code = roomCode();
    while (this.rooms.has(code)) code = roomCode();
    const room = new Room({ code, name: text(name, 32) || `Mesa de ${player.name}`, passwordHash, config: rules }, this.context);
    this.rooms.set(code, room);
    this.enter(room, player);
    this.log.info(`Sala ${code} criada (${this.rooms.size} aberta(s)).`);
    return room;
  }

  enter(room, player) {
    room.join({ id: player.playerId, name: player.name, avatar: player.avatar });
    this.places.set(player.playerId, room);
  }

  /** @param {import('../services/sessions.js').PlayerSession} player @param {string} code @param {string} password */
  async join(player, code, password) {
    const room = this.find(code);
    if (this.places.get(player.playerId) === room) return room;
    this.requireFree(player);
    await room.allow(password);
    this.requireFree(player);
    this.enter(room, player);
    return room;
  }

  // ------------------------------------------------ retorno sem token

  /**
   * O endereço temporário mudou, ou a pessoa trocou de aparelho: o navegador não tem mais o token.
   * Quem conhece a sala pede o lugar de volta e o anfitrião confirma que é mesmo essa pessoa.
   */
  async claim(player, code, password) {
    const room = this.find(code);
    this.requireFree(player);
    await room.allow(password);
    if (room.banned.has(player.playerId)) throw new UserError('BANNED', 'O anfitrião removeu você desta sala.');
    const holder = room.holderOf(player.name);
    if (!holder?.id || holder.online) throw new UserError('NOT_CLAIMABLE', 'Este lugar não está esperando ninguém. Escolha outro apelido e entre normalmente.');
    if (!room.members.get(room.hostId)?.online) throw new UserError('NO_HOST', 'O anfitrião está sem conexão agora. Tente de novo em instantes.');
    for (const [id, c] of this.claims) if (c.player === player || c.expires < Date.now()) this.claims.delete(id);
    const id = publicId('p');
    this.claims.set(id, { room, player, memberId: holder.id, expires: Date.now() + CLAIM_TTL });
    this.send(room.hostId, PUSH.claim, { id, name: player.name });
  }

  /** @param {string} hostId @param {string} claimId @param {boolean} accept @returns {any} o pedido aceito, ou null */
  answerClaim(hostId, claimId, accept) {
    const claim = this.claims.get(claimId);
    if (!claim || claim.expires < Date.now() || claim.room.closed) throw new UserError('EXPIRED', 'Este pedido já expirou.');
    claim.room.requireHost(hostId);
    this.claims.delete(claimId);
    const member = claim.room.members.get(claim.memberId);
    if (!accept || !member || member.online || this.places.has(claim.player.playerId)) return { ...claim, accepted: false };
    const previousId = claim.player.playerId;
    this.sessions.adopt(claim.player, member);
    return { ...claim, accepted: true, previousId };
  }

  /** Grava tudo e para os relógios. */
  shutdown() {
    for (const room of this.rooms.values()) {
      this.save(room);
      room.freeze();
    }
  }
}

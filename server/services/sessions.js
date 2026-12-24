/**
 * Identidade dos jogadores, sem cadastro. O navegador guarda um token secreto; o servidor guarda só o hash.
 * O `playerId` é público e nunca serve de credencial.
 * @typedef {{ playerId: string, name: string, avatar: string, hash: string }} PlayerSession
 */
import { createHash } from 'node:crypto';
import { publicId, secretToken } from '../utils/random.js';

const MAX_AGE = 30 * 24 * 3600 * 1000;
const digest = (token) => createHash('sha256').update(token).digest('hex');

export class Sessions {
  /** @param {import('./database.js').Database} database @param {() => number} [now] */
  constructor(database, now = Date.now) {
    this.database = database;
    this.now = now;
    database.expireSessions(now() - MAX_AGE);
  }

  /** @returns {{ session: PlayerSession, token: string }} */
  create() {
    const token = secretToken();
    /** @type {PlayerSession} */
    const session = { playerId: publicId('j'), name: '', avatar: 'j1', hash: digest(token) };
    this.save(session);
    return { session, token };
  }

  /** @param {unknown} token @returns {PlayerSession|null} */
  resume(token) {
    if (typeof token !== 'string' || token.length !== 43) return null;
    const hash = digest(token);
    const row = this.database.findSession(hash);
    if (!row || row.seenAt < this.now() - MAX_AGE) return null;
    const session = { playerId: row.playerId, name: row.name, avatar: row.avatar, hash };
    this.save(session);
    return session;
  }

  /** @param {PlayerSession} session */
  save(session) { this.database.saveSession(session.hash, session, this.now()); }

  /**
   * Passa a identidade de um jogador para este acesso (retorno aprovado pelo anfitrião).
   * Os acessos antigos deixam de valer.
   * @param {PlayerSession} session @param {{ id: string, name: string, avatar: string }} player
   */
  adopt(session, player) {
    Object.assign(session, { playerId: player.id, name: player.name, avatar: player.avatar });
    this.save(session);
    this.database.dropOtherSessions(player.id, session.hash);
  }
}

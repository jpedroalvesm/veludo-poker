/**
 * Persistência em SQLite, com o módulo embutido no Node (nada a compilar no Windows).
 * Guarda sessões (só o hash do token) e salas. As partidas são salvas entre as mãos: cartas e baralho nunca vão para o disco.
 */
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// O SQLite do Node 22 avisa que é experimental; o aviso só confundiria quem está abrindo o jogo.
const originalEmit = process.emitWarning;
process.emitWarning = /** @type {any} */ ((warning, ...rest) => { if (!String(warning).includes('SQLite')) originalEmit.call(process, warning, ...rest); });
const { DatabaseSync } = await import('node:sqlite');
process.emitWarning = originalEmit;

export class Database {
  /** @param {string} file caminho ou ":memory:" */
  constructor(file) {
    if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY, player_id TEXT NOT NULL, name TEXT NOT NULL, avatar TEXT NOT NULL, seen_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE IF NOT EXISTS rooms (code TEXT PRIMARY KEY, data TEXT NOT NULL, saved_at INTEGER NOT NULL) STRICT;
    `);
    const q = (sql) => this.db.prepare(sql);
    this.sql = {
      saveSession: q('INSERT INTO sessions VALUES (?, ?, ?, ?, ?) ON CONFLICT(token_hash) DO UPDATE SET player_id = excluded.player_id, name = excluded.name, avatar = excluded.avatar, seen_at = excluded.seen_at'),
      findSession: q('SELECT player_id AS playerId, name, avatar, seen_at AS seenAt FROM sessions WHERE token_hash = ?'),
      dropPlayer: q('DELETE FROM sessions WHERE player_id = ? AND token_hash <> ?'),
      expireSessions: q('DELETE FROM sessions WHERE seen_at < ?'),
      saveRoom: q('INSERT INTO rooms VALUES (?, ?, ?) ON CONFLICT(code) DO UPDATE SET data = excluded.data, saved_at = excluded.saved_at'),
      dropRoom: q('DELETE FROM rooms WHERE code = ?'),
      loadRooms: q('SELECT code, data, saved_at AS savedAt FROM rooms WHERE saved_at >= ?'),
      expireRooms: q('DELETE FROM rooms WHERE saved_at < ?'),
    };
  }

  /** @param {string} hash @param {{ playerId: string, name: string, avatar: string }} s @param {number} now */
  saveSession(hash, s, now) { this.sql.saveSession.run(hash, s.playerId, s.name, s.avatar, now); }
  /** @param {string} hash @returns {{ playerId: string, name: string, avatar: string, seenAt: number }|undefined} */
  findSession(hash) { return /** @type {any} */ (this.sql.findSession.get(hash)); }
  /** Invalida os outros acessos de um jogador. @param {string} playerId @param {string} exceptHash */
  dropOtherSessions(playerId, exceptHash) { this.sql.dropPlayer.run(playerId, exceptHash); }

  /** @param {string} code @param {object} data @param {number} now */
  saveRoom(code, data, now) { this.sql.saveRoom.run(code, JSON.stringify(data), now); }
  /** @param {string} code */
  dropRoom(code) { this.sql.dropRoom.run(code); }
  /** Salas salvas a partir de `since`; as mais antigas são apagadas. @param {number} since @returns {any[]} */
  loadRooms(since) {
    this.sql.expireRooms.run(since);
    return this.sql.loadRooms.all(since).flatMap((row) => {
      try { return [JSON.parse(String(row.data))]; } catch { return []; }
    });
  }

  /** @param {number} before */
  expireSessions(before) { this.sql.expireSessions.run(before); }

  close() { this.db.close(); }
}

/** Conversa da sala. Guarda só texto puro; quem exibe insere como texto, nunca como HTML. */
import { LIMITS } from '../../shared/online/protocol.js';
import { Limiter } from '../middleware/limits.js';
import { UserError } from '../utils/errors.js';
import { text } from '../utils/clean.js';

/** @typedef {{ id: number, at: number, kind: 'person'|'system', from: string|null, name: string|null, text: string }} Message */

export class Chat {
  constructor() {
    /** @type {Message[]} */
    this.messages = [];
    this.count = 0;
    this.limiter = new Limiter(5, 0.5);
    /** @type {Map<string, { text: string, times: number }>} */
    this.last = new Map();
  }

  /** @param {Omit<Message, 'id'|'at'>} message @returns {Message} */
  add(message) {
    const full = { id: ++this.count, at: Date.now(), ...message };
    this.messages.push(full);
    if (this.messages.length > LIMITS.history) this.messages.shift();
    return full;
  }

  /** @param {string} line */
  system(line) { return this.add({ kind: 'system', from: null, name: null, text: line }); }

  /** @param {{ id: string, name: string, muted: boolean }} member @param {unknown} raw */
  say(member, raw) {
    if (member.muted) throw new UserError('MUTED', 'O anfitrião silenciou você no chat.');
    const line = text(raw, LIMITS.message);
    if (!line) throw new UserError('EMPTY', 'Escreva uma mensagem.');
    if (!this.limiter.take(member.id)) throw new UserError('SPAM', 'Muitas mensagens seguidas. Espere alguns segundos.');
    const last = this.last.get(member.id);
    const times = last?.text === line.toLowerCase() ? last.times + 1 : 1;
    if (times > 2) throw new UserError('SPAM', 'Você já enviou essa mensagem.');
    this.last.set(member.id, { text: line.toLowerCase(), times });
    return this.add({ kind: 'person', from: member.id, name: member.name, text: line });
  }
}

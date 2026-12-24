/** O que cliente e servidor precisam combinar: nomes de eventos, limites e opções das salas. */
import { MAX_SEATS } from '../game/session.js';

/** Do navegador para o servidor. Todos respondem `{ ok, data }` ou `{ ok: false, code, message }`. */
export const CALL = {
  profile: 'player:profile', ping: 'player:ping',
  create: 'room:create', peek: 'room:peek', join: 'room:join', leave: 'room:leave', configure: 'room:configure', password: 'room:password',
  ready: 'room:ready', kick: 'room:kick', mute: 'room:mute', host: 'room:host', addBot: 'room:bot-add', setBot: 'room:bot-set', removeBot: 'room:bot-remove',
  claim: 'room:claim', answerClaim: 'room:claim-answer',
  start: 'game:start', stop: 'game:stop', action: 'game:action', rebuy: 'game:rebuy', back: 'game:back', sync: 'game:sync',
  say: 'chat:message',
};

/** Do servidor para o navegador. */
export const PUSH = {
  session: 'player:session', replaced: 'player:replaced', address: 'server:address',
  room: 'room:update', closed: 'room:closed', latency: 'room:latency', claim: 'room:claim',
  state: 'game:state', update: 'game:update', finish: 'game:finish',
  chat: 'chat:message', error: 'error:notification',
};

export const LIMITS = { name: 16, room: 32, password: 40, message: 240, seats: MAX_SEATS, history: 80 };

/** Retratos que uma pessoa pode escolher (os demais são dos bots). */
export const PLAYER_AVATARS = ['j1', 'j2', 'j3', 'j4', 'j5', 'j6', 'j7', 'j8'];

/** Opções de cada campo, na ordem em que aparecem na tela. */
export const OPTIONS = {
  mode: ['cash', 'tournament', 'headsup', 'training'],
  clock: [10, 15, 20, 30, 45, 60, 90, 120],
  reserve: [60, 120, 300, 600, 900],
  speed: ['slow', 'normal', 'fast', 'turbo'],
  pace: ['hyper', 'turbo', 'regular', 'deep'],
  buyIn: [500, 1000, 2500, 5000, 10000],
};
export const RANGES = { seats: [2, MAX_SEATS], stackBb: [20, 300], sb: [1, 5000], bb: [2, 10000] };

/**
 * Regras escolhidas pelo anfitrião.
 * @typedef {{
 *   mode: import('../game/session.js').Mode, seats: number, sb: number, bb: number, stackBb: number, antes: boolean,
 *   rising: boolean, pace: string, buyIn: number, rebuys: boolean, clock: number, reserve: number, speed: string
 * }} RoomConfig
 */

/** @type {RoomConfig} */
export const DEFAULT_CONFIG = {
  mode: 'cash', seats: 6, sb: 50, bb: 100, stackBb: 100, antes: false, rising: false, pace: 'regular', buyIn: 2500,
  rebuys: true, clock: 30, reserve: 300, speed: 'normal',
};

/** Participantes exigidos para começar. @param {string} mode */
export const minimumPlayers = (mode) => (mode === 'tournament' ? 3 : 2);

/** Configuração da partida a partir das regras da sala. @param {RoomConfig} c @returns {import('../game/session.js').SessionConfig} */
export const sessionConfig = (c) => ({
  mode: c.mode, sb: c.sb, bb: c.bb, stack: c.bb * c.stackBb, buyIn: c.mode === 'tournament' ? c.buyIn : c.bb * c.stackBb,
  pace: c.pace, antes: c.antes, ante: c.mode === 'cash' && c.antes ? c.bb : 0, rising: c.mode === 'headsup' && c.rising,
  rebuys: c.mode === 'training' || c.rebuys, clock: c.clock,
});

/** Regras da sala enviadas pelo anfitrião: só campos conhecidos, dentro dos limites. */
import { DEFAULT_CONFIG, OPTIONS, RANGES } from '../../shared/online/protocol.js';
import { flag, integer, oneOf } from '../utils/clean.js';

/**
 * @param {import('../../shared/online/protocol.js').RoomConfig} current @param {unknown} patch
 * @returns {import('../../shared/online/protocol.js').RoomConfig}
 */
export function mergeConfig(current, patch) {
  const p = /** @type {Record<string, any>} */ (patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {});
  const next = { ...current };
  const has = (key) => Object.hasOwn(p, key) && p[key] !== undefined;
  if (has('mode')) {
    next.mode = /** @type {any} */ (oneOf(p.mode, OPTIONS.mode, 'Modo'));
    // Cada modo tem um padrão de ante; o anfitrião pode mudar depois.
    if (next.mode !== current.mode) next.antes = next.mode === 'tournament';
  }
  if (has('seats')) next.seats = integer(p.seats, RANGES.seats[0], RANGES.seats[1], 'Jogadores');
  if (has('sb')) next.sb = integer(p.sb, RANGES.sb[0], RANGES.sb[1], 'Small blind');
  if (has('bb')) next.bb = integer(p.bb, RANGES.bb[0], RANGES.bb[1], 'Big blind');
  if (has('stackBb')) next.stackBb = integer(p.stackBb, RANGES.stackBb[0], RANGES.stackBb[1], 'Fichas iniciais (em big blinds)');
  if (has('antes')) next.antes = flag(p.antes, 'Ante');
  if (has('rising')) next.rising = flag(p.rising, 'Blinds progressivos');
  if (has('rebuys')) next.rebuys = flag(p.rebuys, 'Recompra');
  if (has('pace')) next.pace = oneOf(p.pace, OPTIONS.pace, 'Ritmo');
  if (has('buyIn')) next.buyIn = oneOf(p.buyIn, OPTIONS.buyIn, 'Entrada');
  if (has('clock')) next.clock = oneOf(p.clock, OPTIONS.clock, 'Tempo por jogada');
  if (has('reserve')) next.reserve = oneOf(p.reserve, OPTIONS.reserve, 'Reserva de lugar');
  if (has('speed')) next.speed = oneOf(p.speed, OPTIONS.speed, 'Velocidade');
  // Quem muda só um dos blinds não fica travado: o outro acompanha.
  if (next.sb > next.bb) { if (has('bb') && !has('sb')) next.sb = next.bb; else next.bb = next.sb; }
  if (next.mode === 'headsup') next.seats = 2;
  return next;
}

export const newConfig = (patch) => mergeConfig(DEFAULT_CONFIG, patch);

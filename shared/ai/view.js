/**
 * O que um jogador pode ver. É a única entrada da IA e do treinador: não contém o baralho
 * nem as cartas privadas de ninguém além do próprio jogador.
 *
 * @typedef {{
 *   seat: number, hole: number[], handNo: number, sb: number, bb: number, ante: number,
 *   board: number[], phase: string, blinds: import('../core/positions.js').Blinds,
 *   players: Array<{ seat: number, id: string, stack: number, startStack: number, bet: number,
 *     committed: number, dead: number, folded: boolean, allIn: boolean, acted: boolean }>,
 *   actions: import('../core/hand.js').LoggedAction[],
 *   currentBet: number, minRaise: number, raises: number,
 *   legal: import('../core/rules.js').LegalActions|null,
 *   models: Record<string, import('./opponentModel.js').PlayerModel>,
 *   prizes: number[]|null, recentNet: number
 * }} View
 */
import { legalActions } from '../core/rules.js';
import { payouts } from '../game/structure.js';

/**
 * @param {import('../core/hand.js').HandState} hand @param {number} seat
 * @param {{ models?: Record<string, any>, prizes?: number[]|null, recentNet?: number }} [extra]
 * @returns {View}
 */
export function buildView(hand, seat, { models = {}, prizes = null, recentNet = 0 } = {}) {
  return {
    seat,
    hole: hand.players.find((p) => p.seat === seat).hole.slice(),
    handNo: hand.handNo, sb: hand.sb, bb: hand.bb, ante: hand.ante,
    board: hand.board.slice(), phase: hand.phase, blinds: { ...hand.blinds },
    players: hand.players.map((p) => ({
      seat: p.seat, id: p.id, stack: p.stack, startStack: p.startStack, bet: p.bet,
      committed: p.committed, dead: p.dead, folded: p.folded, allIn: p.allIn, acted: p.actedAt !== null,
    })),
    actions: hand.actions.map((a) => ({ ...a })),
    currentBet: hand.currentBet, minRaise: hand.minRaise, raises: hand.raises,
    legal: hand.toAct === seat ? legalActions(hand) : null,
    models, prizes, recentNet,
  };
}

/** Visão de um assento dentro da sessão. @param {import('../game/session.js').Session} session @param {number} seat */
export function sessionView(session, seat) {
  const info = session.seats[seat];
  const entrants = session.seats.length;
  return buildView(session.hand, seat, {
    models: session.models,
    prizes: session.mode === 'tournament' ? payouts(session.config.buyIn * entrants, entrants) : null,
    recentNet: info.recentNet ?? 0,
  });
}

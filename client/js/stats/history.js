/**
 * Histórico de mãos e sessões. As cartas de um adversário só entram no registro se ele as
 * mostrou na mesa.
 *
 * @typedef {{
 *   id: string, session: string, no: number, t: number, mode: string, sb: number, bb: number, ante: number,
 *   button: number, sbSeat: number|null, bbSeat: number, me: number, net: number, pot: number,
 *   players: Array<{ seat: number, name: string, avatar: string, start: number, end: number, hole: number[]|null }>,
 *   actions: Array<[string, number, string, number, number, number]>,
 *   board: number[],
 *   pots: Array<{ amount: number, shares: Record<number, number>, score: number|null }>,
 *   review: Array<object>
 * }} HandRecord
 * @typedef {{
 *   id: string, mode: string, startedAt: number, endedAt: number, playedMs: number, hands: number, handsWon: number,
 *   invested: number, returned: number, net: number, biggestPot: number, place: number|null, entrants: number,
 *   blinds: string, opponents: Array<{ name: string, avatar: string, style: string, level: string, place: number|null }>,
 *   standings: Array<{ name: string, avatar: string, me: boolean, place: number|null, prize: number, stack: number }>,
 *   reason: string, accuracy: number|null
 * }} SessionRecord
 */
import { HUMAN_ID, human, humanNet } from '../../../shared/game/session.js';

export const HAND_LIMIT = 300;
export const SESSION_LIMIT = 200;

/** @param {import('../../../shared/game/session.js').Session} session @returns {HandRecord|null} */
export function handRecord(session, now = Date.now()) {
  const { hand } = session;
  const me = hand.players.find((p) => p.id === HUMAN_ID);
  if (!me) return null;
  return {
    id: `${session.id}#${hand.handNo}`, session: session.id, no: hand.handNo, t: now, mode: session.mode,
    sb: hand.sb, bb: hand.bb, ante: hand.ante,
    button: hand.blinds.button, sbSeat: hand.blinds.sb, bbSeat: hand.blinds.bb,
    me: me.seat, net: hand.result.net[me.seat],
    pot: hand.result.pots.reduce((sum, p) => sum + p.amount, 0),
    players: hand.players.map((p) => ({
      seat: p.seat, name: session.seats[p.seat].name, avatar: session.seats[p.seat].avatar,
      start: p.startStack, end: p.stack,
      hole: p === me || (!p.folded && (hand.revealed || hand.result.showdown.some((s) => s.seat === p.seat && s.shown)))
        ? p.hole.slice() : null,
    })),
    actions: hand.actions.map((a) => [a.street, a.seat, a.type, a.amount, a.to, a.allIn ? 1 : 0]),
    board: hand.board.slice(),
    pots: hand.result.pots.map((p) => ({ amount: p.amount, shares: p.shares, score: p.score })),
    review: session.decisions.filter((d) => d.handNo === hand.handNo),
  };
}

/** @param {import('../../../shared/game/session.js').Session} session @returns {SessionRecord} */
export function sessionRecord(session, now = Date.now()) {
  const me = human(session);
  const graded = session.decisions.filter((d) => d.grade);
  return {
    id: session.id, mode: session.mode, startedAt: session.startedAt, endedAt: now, playedMs: session.playedMs,
    hands: session.handNo, handsWon: session.humanWon, invested: me.invested, returned: me.prize, net: humanNet(session),
    biggestPot: session.biggestPot, place: me.place, entrants: session.seats.length,
    blinds: `${session.config.sb}/${session.config.bb}`,
    opponents: session.seats.filter((s) => s !== me).map((s) => ({ name: s.name, avatar: s.avatar, style: s.style, level: s.level, place: s.place })),
    standings: [...session.seats]
      .sort((x, y) => (x.place ?? 99) - (y.place ?? 99) || y.stack - x.stack)
      .map((s) => ({ name: s.name, avatar: s.avatar, me: s === me, place: s.place, prize: s.prize, stack: s.stack })),
    reason: session.endReason, accuracy: graded.length ? graded.filter((d) => d.grade === 'best' || d.grade === 'good').length / graded.length : null,
  };
}

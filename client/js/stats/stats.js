/**
 * Estatísticas do jogador, sempre calculadas a partir de mãos realmente jogadas.
 *
 * @typedef {{
 *   model: import('../../../shared/ai/opponentModel.js').PlayerModel, won: number, folded: number,
 *   showdownsWon: number, biggestPot: number, netBb: number, allIns: number,
 *   styles: Record<string, { hands: number, netBb: number, won: number, lost: number }>,
 *   positions: Record<string, { hands: number, netBb: number }>
 * }} Totals
 * @typedef {{
 *   modes: Record<string, Totals>,
 *   sessions: Record<string, { played: number, won: number, profit: number }>,
 *   curve: Array<{ t: number, v: number, k: string }>
 * }} Stats
 */
import { emptyModel, observeHand } from '../../../shared/ai/opponentModel.js';
import { positionNames } from '../../../shared/core/positions.js';
import { HUMAN_ID } from '../../../shared/game/session.js';

export const MODES = ['cash', 'tournament', 'headsup', 'training'];
const CURVE_LIMIT = 600;

/** @returns {Totals} */
export const emptyTotals = () => ({
  model: emptyModel(), won: 0, folded: 0, showdownsWon: 0, biggestPot: 0, netBb: 0, allIns: 0, styles: {}, positions: {},
});

/** @returns {Stats} */
export const emptyStats = () => ({
  modes: Object.fromEntries(MODES.map((m) => [m, emptyTotals()])),
  sessions: Object.fromEntries(MODES.map((m) => [m, { played: 0, won: 0, profit: 0 }])),
  curve: [],
});

/**
 * Registra uma mão encerrada.
 * @param {Stats} stats @param {import('../../../shared/game/session.js').Session} session
 */
export function recordHand(stats, session) {
  const hand = session.hand;
  const me = hand.players.find((p) => p.id === HUMAN_ID);
  if (!me) return;
  const t = stats.modes[session.mode];
  const { result } = hand;

  observeHand({ [HUMAN_ID]: t.model }, { ...hand, players: [me] }, hand.players.length);
  const won = result.pots.reduce((sum, pot) => sum + (pot.shares[me.seat] || 0), 0);
  const net = result.net[me.seat] / hand.bb;
  if (won > 0) {
    t.won++;
    t.biggestPot = Math.max(t.biggestPot, won);
  }
  if (me.folded) t.folded++;
  if (me.allIn || me.stack === 0) t.allIns++;
  if (won > 0 && result.showdown.some((s) => s.seat === me.seat)) t.showdownsWon++;
  t.netBb += net;

  const position = positionNames(hand.players.map((p) => p.seat), hand.blinds)[me.seat];
  const place = (t.positions[position] ??= { hands: 0, netBb: 0 });
  place.hands++;
  place.netBb += net;

  const flow = chipFlow(hand, me.seat);
  const seen = new Set();
  for (const p of hand.players) {
    if (p === me) continue;
    const style = session.seats[p.seat].style;
    const s = (t.styles[style] ??= { hands: 0, netBb: 0, won: 0, lost: 0 });
    if (!seen.has(style)) s.hands++;
    seen.add(style);
    const amount = (flow[p.seat] || 0) / hand.bb;
    s.netBb += amount;
    if (amount > 0) s.won++;
    else if (amount < 0) s.lost++;
  }
}

/**
 * De quem vieram e para quem foram as fichas do jogador, pote a pote e proporcionalmente
 * ao que cada um colocou. A soma é igual ao resultado da mão.
 * @param {import('../../../shared/core/hand.js').HandState} hand @param {number} seat
 * @returns {Record<number, number>}
 */
export function chipFlow(hand, seat) {
  /** @type {Record<number, number>} */
  const flow = {};
  for (const pot of hand.result.pots) {
    const mine = pot.contributions[seat] || 0;
    const myShare = (pot.shares[seat] || 0) / pot.amount;
    for (const p of hand.players) {
      if (p.seat === seat) continue;
      const theirs = pot.contributions[p.seat] || 0;
      const theirShare = (pot.shares[p.seat] || 0) / pot.amount;
      flow[p.seat] = (flow[p.seat] || 0) + theirs * myShare - mine * theirShare;
    }
  }
  return flow;
}

/** @param {Stats} stats @param {import('../../../shared/game/session.js').Session} session @param {number} net */
export function recordSession(stats, session, net) {
  const s = stats.sessions[session.mode];
  s.played++;
  s.profit += net;
  if (net > 0) s.won++;
}

/** Ponto na curva do saldo. @param {Stats} stats @param {number} value @param {string} kind */
export function pushBalance(stats, value, kind, now = Date.now()) {
  stats.curve.push({ t: now, v: value, k: kind });
  if (stats.curve.length > CURVE_LIMIT) {
    // Reduz a densidade da metade mais antiga, preservando recargas e pontos marcados.
    const half = stats.curve.length >> 1;
    stats.curve = stats.curve.filter((p, i) => i >= half || i % 2 === 0 || p.k === 'refill' || p.k === 'start');
  }
}

/** Soma os totais dos modos escolhidos. @param {Stats} stats @param {string[]} modes @returns {Totals} */
export function combine(stats, modes) {
  const out = emptyTotals();
  for (const mode of modes) {
    const t = stats.modes[mode];
    for (const k in t.model) out.model[k] = (out.model[k] || 0) + t.model[k];
    for (const k of ['won', 'folded', 'showdownsWon', 'netBb', 'allIns']) out[k] += t[k];
    out.biggestPot = Math.max(out.biggestPot, t.biggestPot);
    for (const group of ['styles', 'positions']) {
      for (const key in t[group]) {
        const into = (out[group][key] ??= Object.fromEntries(Object.keys(t[group][key]).map((k) => [k, 0])));
        for (const k in t[group][key]) into[k] += t[group][key][k];
      }
    }
  }
  return out;
}

const ratio = (a, b) => (b > 0 ? a / b : null);

/** Indicadores derivados; null quando ainda não há amostra. @param {Totals} t */
export function indicators(t) {
  const m = t.model;
  return {
    hands: m.hands,
    winRate: ratio(t.won, m.hands),
    vpip: ratio(m.vpip, m.hands),
    pfr: ratio(m.pfr, m.hands),
    threeBet: ratio(m.threeBet, m.threeBetChance),
    aggression: ratio(m.aggressive, m.passive),
    fold: ratio(t.folded, m.hands),
    foldToBet: ratio(m.foldedToBet, m.facedBet),
    showdownWin: ratio(t.showdownsWon, m.reachedShowdown ?? 0),
    showdownRate: ratio(m.reachedShowdown ?? 0, m.sawFlop),
    bbPer100: m.hands ? (t.netBb / m.hands) * 100 : null,
  };
}

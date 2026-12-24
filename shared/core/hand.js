/**
 * Motor de uma mão de No-Limit Hold'em.
 *
 * O estado é um objeto JSON puro (pode ser salvo e retomado a qualquer momento). Cada chamada
 * devolve a lista ordenada de eventos ocorridos, que alimenta animações, histórico e estatísticas.
 *
 * @typedef {'preflop'|'flop'|'turn'|'river'|'complete'} Phase
 * @typedef {{
 *   seat: number, id: string, startStack: number, stack: number, hole: number[],
 *   folded: boolean, allIn: boolean, bet: number, committed: number, dead: number,
 *   actedAt: number|null
 * }} HandPlayer
 * @typedef {{
 *   street: Phase, seat: number, type: string, amount: number, to: number,
 *   toCall: number, pot: number, raises: number, allIn: boolean
 * }} LoggedAction
 * @typedef {{
 *   pots: Array<{ amount: number, eligible: number[], contributions: Record<number, number>,
 *                 shares: Record<number, number>, score: number|null }>,
 *   showdown: Array<{ seat: number, score: number, shown: boolean }>,
 *   net: Record<number, number>
 * }} HandResult
 * @typedef {{
 *   handNo: number, sb: number, bb: number, ante: number,
 *   blinds: import('./positions.js').Blinds,
 *   players: HandPlayer[], deck: number[], deckPos: number, board: number[], phase: Phase,
 *   currentBet: number, minRaise: number, raises: number, toAct: number|null,
 *   aggressor: number|null, revealed: boolean, actions: LoggedAction[], result: HandResult|null
 * }} HandState
 * @typedef {{ t: string, [key: string]: any }} HandEvent
 */
import { evaluate } from './evaluator.js';
import { buildPots, splitPot } from './pots.js';
import { seatsAfter } from './positions.js';
import { potTotal, validateAction } from './rules.js';

const NEXT_PHASE = { preflop: 'flop', flop: 'turn', turn: 'river' };
const STREET_CARDS = { flop: 3, turn: 1, river: 1 };

/**
 * @param {{
 *   handNo?: number, sb: number, bb: number, ante?: number,
 *   blinds: import('./positions.js').Blinds,
 *   players: Array<{ seat: number, id: string, stack: number }>,
 *   deck: number[]
 * }} setup `deck` já embaralhado
 * @returns {{ hand: HandState, events: HandEvent[] }}
 */
export function createHand({ handNo = 1, sb, bb, ante = 0, blinds, players, deck }) {
  if (players.length < 2) throw new Error('Uma mão exige ao menos dois jogadores.');
  if (players.some((p) => !(p.stack > 0))) throw new Error('Todos os jogadores precisam de fichas.');
  if (new Set(deck).size !== 52) throw new Error('O baralho deve ter 52 cartas distintas.');

  /** @type {HandState} */
  const hand = {
    handNo, sb, bb, ante, blinds,
    players: players
      .map((p) => ({
        seat: p.seat, id: p.id, startStack: p.stack, stack: p.stack, hole: [],
        folded: false, allIn: false, bet: 0, committed: 0, dead: 0, actedAt: null,
      }))
      .sort((x, y) => x.seat - y.seat),
    deck: deck.slice(), deckPos: 0, board: [], phase: 'preflop',
    currentBet: bb, minRaise: bb, raises: 0, toAct: null, aggressor: null,
    revealed: false, actions: [], result: null,
  };
  /** @type {HandEvent[]} */
  const events = [{ t: 'hand-start', handNo }];

  if (blinds.sb !== null) postBlind(hand, blinds.sb, 'sb', sb, events);
  postBlind(hand, blinds.bb, 'bb', bb, events);
  // Big blind ante: pago pelo big blind, depois do próprio blind, em nome da mesa.
  if (ante > 0) postBlind(hand, blinds.bb, 'ante', ante, events);

  const order = seatsAfter(blinds.button, hand.players.map((p) => p.seat));
  for (let round = 0; round < 2; round++) {
    for (const seat of order) at(hand, seat).hole.push(draw(hand));
  }
  events.push({ t: 'deal', order });
  advance(hand, blinds.bb, events);
  return { hand, events };
}

/**
 * Aplica a ação do jogador da vez.
 * @param {HandState} hand é modificado
 * @param {number} seat @param {import('./rules.js').Action} action
 * @returns {HandEvent[]}
 */
export function applyAction(hand, seat, action) {
  const { type, amount } = validateAction(hand, seat, action);
  const me = at(hand, seat);
  const toCall = Math.max(0, hand.currentBet - me.bet);
  const potBefore = potTotal(hand);
  let paid = 0;

  if (type === 'fold') me.folded = true;
  else if (type === 'call') paid = put(me, amount);
  else if (type === 'bet' || type === 'raise') {
    paid = put(me, amount - me.bet);
    const increase = me.bet - hand.currentBet;
    // Só um aumento completo redefine o aumento mínimo.
    if (increase >= hand.minRaise) hand.minRaise = increase;
    hand.currentBet = me.bet;
    hand.raises++;
    hand.aggressor = seat;
  }
  me.actedAt = hand.currentBet;

  /** @type {LoggedAction} */
  const entry = {
    street: hand.phase, seat, type, amount: paid, to: me.bet,
    toCall, pot: potBefore, raises: hand.raises, allIn: me.allIn,
  };
  hand.actions.push(entry);
  /** @type {HandEvent[]} */
  const events = [{ t: 'action', ...entry, stack: me.stack }];
  advance(hand, seat, events);
  return events;
}

/** @param {HandState} hand @param {number} seat */
const at = (hand, seat) => hand.players.find((p) => p.seat === seat);
/** @param {HandState} hand */
const draw = (hand) => hand.deck[hand.deckPos++];

/** Move fichas do jogador para a frente dele. @param {HandPlayer} player @param {number} amount */
function put(player, amount) {
  const paid = Math.min(amount, player.stack);
  player.stack -= paid;
  player.bet += paid;
  player.committed += paid;
  if (player.stack === 0) player.allIn = true;
  return paid;
}

/** @param {HandState} hand @param {number} seat @param {'sb'|'bb'|'ante'} kind */
function postBlind(hand, seat, kind, size, events) {
  const player = at(hand, seat);
  let paid;
  if (kind === 'ante') {
    paid = Math.min(size, player.stack);
    if (!paid) return;
    player.stack -= paid;
    player.dead += paid;
    if (player.stack === 0) player.allIn = true;
  } else paid = put(player, size);
  events.push({ t: 'post', seat, kind, amount: paid, stack: player.stack, allIn: player.allIn });
}

/** Passa a vez, encerra a rodada ou a mão. @param {HandState} hand @param {number} from */
function advance(hand, from, events) {
  const alive = hand.players.filter((p) => !p.folded);
  if (alive.length === 1) return finishUncontested(hand, alive[0], events);

  const canAct = alive.filter((p) => !p.allIn);
  const pending = canAct.filter((p) => p.actedAt === null || p.bet < hand.currentBet);
  // Quem está sozinho com fichas e já igualou a maior aposta não tem contra quem apostar.
  const lone = canAct.length === 1 && canAct[0].bet >= Math.max(...alive.map((p) => p.bet));
  if (pending.length && !lone) {
    hand.toAct = seatsAfter(from, pending.map((p) => p.seat))[0];
    events.push({ t: 'turn', seat: hand.toAct });
    return;
  }
  hand.toAct = null;
  closeRound(hand, events);
}

/** Recolhe as apostas e abre a próxima rodada ou o showdown. @param {HandState} hand */
function closeRound(hand, events) {
  returnUncalled(hand, events);
  collect(hand, events);
  const alive = hand.players.filter((p) => !p.folded);
  const noMoreBetting = alive.filter((p) => !p.allIn).length <= 1;
  // Com all-in e sem apostas possíveis, todas as mãos são abertas.
  if (noMoreBetting && !hand.revealed) {
    hand.revealed = true;
    if (hand.phase !== 'river') {
      events.push({ t: 'reveal', hands: alive.map((p) => ({ seat: p.seat, cards: p.hole })) });
    }
  }
  if (hand.phase === 'river') return showdown(hand, events);

  hand.phase = NEXT_PHASE[hand.phase];
  hand.deckPos++; // carta queimada
  const cards = [];
  for (let i = 0; i < STREET_CARDS[hand.phase]; i++) cards.push(draw(hand));
  hand.board.push(...cards);
  hand.currentBet = 0;
  hand.minRaise = hand.bb;
  hand.raises = 0;
  hand.aggressor = null;
  for (const p of hand.players) p.actedAt = null;
  events.push({ t: 'street', phase: hand.phase, cards, board: hand.board.slice() });

  if (noMoreBetting) closeRound(hand, events);
  else advance(hand, hand.blinds.button, events);
}

/** Devolve a parte da aposta que ninguém pagou. @param {HandState} hand */
function returnUncalled(hand, events) {
  const [top, second] = [...hand.players].sort((x, y) => y.committed - x.committed);
  const excess = top.committed - second.committed;
  if (excess <= 0 || top.folded) return;
  top.committed -= excess;
  top.bet -= excess;
  top.stack += excess;
  top.allIn = false;
  events.push({ t: 'uncalled', seat: top.seat, amount: excess, stack: top.stack });
}

/** @param {HandState} hand */
function collect(hand, events) {
  const moved = hand.players.some((p) => p.bet > 0);
  for (const p of hand.players) p.bet = 0;
  if (moved || hand.phase === 'preflop') {
    events.push({ t: 'collect', pots: buildPots(hand.players).map((p) => ({ amount: p.amount, eligible: p.eligible })) });
  }
}

/** Todos os outros desistiram. @param {HandState} hand @param {HandPlayer} winner */
function finishUncontested(hand, winner, events) {
  hand.toAct = null;
  returnUncalled(hand, events);
  collect(hand, events);
  settle(hand, [], events);
}

/** @param {HandState} hand */
function showdown(hand, events) {
  const alive = hand.players.filter((p) => !p.folded);
  /** @type {Map<number, number>} */
  const scores = new Map(alive.map((p) => [p.seat, evaluate([...p.hole, ...hand.board])]));
  const order = seatsAfter(hand.blinds.button, alive.map((p) => p.seat));
  // Quem fez a última aposta do river mostra primeiro; sem apostas, começa à esquerda do botão.
  if (hand.aggressor !== null) {
    while (order[0] !== hand.aggressor) order.push(order.shift());
  }
  const pots = buildPots(hand.players);
  /** @type {Map<number, number>} */
  const shownBest = new Map();
  const entries = order.map((seat) => {
    const score = scores.get(seat);
    // Só pode ocultar as cartas quem já está vencido em todos os potes que disputa.
    const canWin = pots.some((pot, i) => pot.eligible.includes(seat) && score >= (shownBest.get(i) ?? 0));
    const shown = hand.revealed || canWin;
    if (shown) {
      pots.forEach((pot, i) => {
        if (pot.eligible.includes(seat)) shownBest.set(i, Math.max(shownBest.get(i) ?? 0, score));
      });
    }
    return { seat, score, shown };
  });
  events.push({
    t: 'showdown',
    hands: entries.map((e) => ({ ...e, cards: e.shown ? at(hand, e.seat).hole : null })),
  });
  settle(hand, entries, events);
}

/** Paga os potes e encerra a mão. @param {HandState} hand */
function settle(hand, entries, events) {
  const order = seatsAfter(hand.blinds.button, hand.players.map((p) => p.seat));
  /** @type {Map<number, number>} */
  const scores = new Map(entries.map((e) => [e.seat, e.score]));
  const pots = buildPots(hand.players).map((pot) => {
    const best = entries.length ? Math.max(...pot.eligible.map((s) => scores.get(s))) : null;
    const winners = best === null ? pot.eligible : pot.eligible.filter((s) => scores.get(s) === best);
    return { ...pot, shares: splitPot(pot.amount, winners, order), score: best };
  });
  // Os potes secundários são decididos antes do principal, como em uma mesa real.
  for (let i = pots.length - 1; i >= 0; i--) {
    for (const seat in pots[i].shares) at(hand, Number(seat)).stack += pots[i].shares[seat];
    events.push({
      t: 'award', index: i, count: pots.length, amount: pots[i].amount,
      shares: pots[i].shares, score: pots[i].score,
      stacks: Object.fromEntries(Object.keys(pots[i].shares).map((s) => [s, at(hand, Number(s)).stack])),
    });
  }
  /** @type {Record<number, number>} */
  const net = {};
  for (const p of hand.players) net[p.seat] = p.stack - p.startStack;
  hand.phase = 'complete';
  hand.toAct = null;
  hand.result = { pots, showdown: entries, net };
  events.push({ t: 'hand-end', net });
}

/** Potes já formados nas rodadas encerradas (sem as apostas em andamento). @param {HandState} hand */
export function settledPots(hand) {
  return buildPots(hand.players.map((p) => ({ ...p, committed: p.committed - p.bet })))
    .filter((p) => p.amount > 0);
}

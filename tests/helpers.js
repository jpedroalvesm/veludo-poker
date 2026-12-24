import { createHand, applyAction } from '../shared/core/hand.js';
import { firstBlinds } from '../shared/core/positions.js';
import { rigDeck } from '../client/js/training/rigDeck.js';

export { rigDeck };

/** Inicia uma mão com stacks e cartas definidos. */
export function setup({ stacks, button = 0, sb = 50, bb = 100, ante = 0, holes = {}, board = '', blinds }) {
  const seats = stacks.map((_, i) => i).filter((i) => stacks[i] > 0);
  const layout = blinds || firstBlinds(button, seats);
  const order = [...seats.filter((s) => s > layout.button), ...seats.filter((s) => s <= layout.button)];
  return createHand({
    sb, bb, ante, blinds: layout,
    players: seats.map((s) => ({ seat: s, id: `p${s}`, stack: stacks[s] })),
    deck: rigDeck({ order, holes, board }),
  });
}

/** Executa ações no formato [assento, tipo, valor]. Confere a ordem dos turnos. */
export function play(hand, moves) {
  const events = [];
  for (const [seat, type, amount] of moves) events.push(...applyAction(hand, seat, { type, amount }));
  return events;
}

export const stacksOf = (hand) => hand.players.map((p) => p.stack);
export const totalChips = (hand) =>
  hand.players.reduce((n, p) => n + p.stack + (hand.phase === 'complete' ? 0 : p.committed + p.dead), 0);

/** Baralho montado, usado só nas lições do tutorial e nos testes. Partidas sempre embaralham. */
import { freshDeck, parseCards } from '../../../shared/core/cards.js';

/**
 * Ordena o baralho para que cada assento receba as cartas indicadas.
 * @param {{ order: number[], holes: Record<number, string>, board?: string }} spec `order`: ordem de distribuição
 */
export function rigDeck({ order, holes, board = '' }) {
  const hands = Object.fromEntries(Object.entries(holes).map(([s, t]) => [s, parseCards(t)]));
  const boardCards = parseCards(board);
  const used = new Set([...Object.values(hands).flat(), ...boardCards]);
  const filler = freshDeck().filter((c) => !used.has(c));
  const deck = [];
  for (let round = 0; round < 2; round++) for (const seat of order) deck.push(hands[seat] ? hands[seat][round] : filler.shift());
  const next = () => (boardCards.length ? boardCards.shift() : filler.shift());
  // Uma carta é queimada antes de cada rua.
  for (const count of [3, 1, 1]) {
    deck.push(filler.shift());
    for (let i = 0; i < count; i++) deck.push(next());
  }
  return [...deck, ...filler];
}

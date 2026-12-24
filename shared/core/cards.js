/**
 * Representação das cartas.
 * Uma carta é um inteiro de 0 a 51: `valor * 4 + naipe`.
 * Valor: 0 = 2 … 12 = Ás. Naipe: 0 = paus, 1 = ouros, 2 = copas, 3 = espadas.
 */
export const RANK_CHARS = '23456789TJQKA';
export const SUIT_CHARS = 'cdhs';
export const SUIT_SYMBOLS = ['♣', '♦', '♥', '♠'];
export const SUIT_NAMES = ['paus', 'ouros', 'copas', 'espadas'];
export const DECK_SIZE = 52;

const RANK_SINGULAR = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Valete', 'Dama', 'Rei', 'Ás'];
const RANK_PLURAL = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'Valetes', 'Damas', 'Reis', 'Ases'];

/** @param {number} rank @param {number} suit */
export const makeCard = (rank, suit) => rank * 4 + suit;
/** @param {number} card */
export const rankOf = (card) => card >> 2;
/** @param {number} card */
export const suitOf = (card) => card & 3;
/** @param {number} rank */
export const rankName = (rank) => RANK_SINGULAR[rank];
/** @param {number} rank */
export const rankPlural = (rank) => RANK_PLURAL[rank];
/** Rótulo impresso na carta: 10 em vez de T. @param {number} card */
export const rankLabel = (card) => (rankOf(card) === 8 ? '10' : RANK_CHARS[rankOf(card)]);
/** @param {number} card */
export const cardCode = (card) => RANK_CHARS[rankOf(card)] + SUIT_CHARS[suitOf(card)];
/** Texto legível, ex.: "10♥". @param {number} card */
export const cardText = (card) => rankLabel(card) + SUIT_SYMBOLS[suitOf(card)];
/** Texto para leitores de tela, ex.: "Rei de espadas". @param {number} card */
export const cardSpoken = (card) => `${rankName(rankOf(card))} de ${SUIT_NAMES[suitOf(card)]}`;

/** @param {string} code ex.: "As", "Td" */
export function parseCard(code) {
  const rank = RANK_CHARS.indexOf(code[0].toUpperCase());
  const suit = SUIT_CHARS.indexOf(code[1].toLowerCase());
  if (code.length !== 2 || rank < 0 || suit < 0) throw new Error(`Carta inválida: "${code}"`);
  return makeCard(rank, suit);
}

/** @param {string} text ex.: "As Kd 7h" */
export const parseCards = (text) => text.trim().split(/\s+/).filter(Boolean).map(parseCard);

/** Baralho ordenado de 52 cartas. */
export const freshDeck = () => Array.from({ length: DECK_SIZE }, (_, i) => i);

/**
 * Classe canônica das 169 mãos iniciais, ex.: "AKs", "77", "T9o".
 * @param {number} a @param {number} b
 */
export function handClass(a, b) {
  const hi = Math.max(rankOf(a), rankOf(b));
  const lo = Math.min(rankOf(a), rankOf(b));
  const pair = RANK_CHARS[hi] + RANK_CHARS[lo];
  if (hi === lo) return pair;
  return pair + (suitOf(a) === suitOf(b) ? 's' : 'o');
}

/**
 * Índice 0..168 da classe: pares na diagonal, suited acima, offsuit abaixo.
 * @param {number} a @param {number} b
 */
export function classIndex(a, b) {
  const hi = Math.max(rankOf(a), rankOf(b));
  const lo = Math.min(rankOf(a), rankOf(b));
  return suitOf(a) === suitOf(b) || hi === lo ? hi * 13 + lo : lo * 13 + hi;
}

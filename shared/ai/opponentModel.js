/**
 * Análise comportamental a partir apenas do que é público na mesa: ações e cartas mostradas.
 * Os mesmos registros valem para o jogador humano e para os bots.
 *
 * @typedef {{
 *   hands: number, vpip: number, pfr: number, expVpip: number, expPfr: number, threeBetChance: number, threeBet: number,
 *   aggressive: number, passive: number, facedBet: number, foldedToBet: number,
 *   betChance: number, betMade: number, raisedBet: number,
 *   facedRaisePre: number, foldedPre: number, sawFlop: number, showdowns: number,
 *   reachedShowdown: number, riverShown: number, riverBluffs: number
 * }} PlayerModel
 */
import { boardStrength, comboIndex } from './combos.js';

/** @returns {PlayerModel} */
export const emptyModel = () => ({
  hands: 0, vpip: 0, pfr: 0, expVpip: 0, expPfr: 0, threeBetChance: 0, threeBet: 0, aggressive: 0, passive: 0,
  facedBet: 0, foldedToBet: 0, betChance: 0, betMade: 0, raisedBet: 0, facedRaisePre: 0, foldedPre: 0, sawFlop: 0, showdowns: 0,
  reachedShowdown: 0, riverShown: 0, riverBluffs: 0,
});

/** Frequências típicas por número de jogadores: mesas menores pedem mais mãos. */
const VPIP_BY_SIZE = [0, 0, 0.66, 0.42, 0.35, 0.31, 0.28, 0.26, 0.24, 0.23, 0.22];
const PFR_BY_SIZE = [0, 0, 0.42, 0.29, 0.245, 0.215, 0.19, 0.17, 0.155, 0.145, 0.138];
export const typicalVpip = (players) => VPIP_BY_SIZE[players];
export const typicalPfr = (players) => PFR_BY_SIZE[players];

/**
 * Atualiza os registros ao fim de uma mão.
 * @param {Record<string, PlayerModel>} models @param {import('../core/hand.js').HandState} hand
 * @param {number} [tableSize] jogadores na mesa, quando `hand` traz só parte deles
 */
export function observeHand(models, hand, tableSize = hand.players.length) {
  for (const p of hand.players) {
    const m = (models[p.id] ??= emptyModel());
    const mine = hand.actions.filter((a) => a.seat === p.seat);
    const pre = mine.filter((a) => a.street === 'preflop');
    const post = mine.filter((a) => a.street !== 'preflop');
    m.hands++;
    m.expVpip += typicalVpip(tableSize);
    m.expPfr += typicalPfr(tableSize);
    if (pre.some((a) => a.type === 'call' || a.type === 'raise')) m.vpip++;
    if (pre.some((a) => a.type === 'raise')) m.pfr++;
    // `raises` é contado depois da ação; antes dela havia um a menos se ela própria aumentou.
    const before = (a) => a.raises - (a.type === 'raise' || a.type === 'bet' ? 1 : 0);
    const facingOpen = pre.find((a) => before(a) === 1);
    if (facingOpen) {
      m.threeBetChance++;
      if (facingOpen.type === 'raise') m.threeBet++;
    }
    for (const a of pre) {
      if (before(a) >= 1) {
        m.facedRaisePre++;
        if (a.type === 'fold') m.foldedPre++;
      }
    }
    for (const a of post) {
      if (a.type === 'bet' || a.type === 'raise') m.aggressive++;
      if (a.type === 'call') m.passive++;
      if (a.toCall > 0) {
        m.facedBet++;
        if (a.type === 'fold') m.foldedToBet++;
        if (a.type === 'raise') m.raisedBet++;
      } else {
        m.betChance++;
        if (a.type === 'bet') m.betMade++;
      }
    }
    const foldedPre = pre.some((a) => a.type === 'fold');
    if (!foldedPre && hand.board.length >= 3) m.sawFlop++;

    const atShowdown = hand.result.showdown.find((s) => s.seat === p.seat);
    if (atShowdown) m.reachedShowdown++;
    const shown = atShowdown?.shown;
    if (shown) {
      m.showdowns++;
      const river = post.filter((a) => a.street === 'river' && (a.type === 'bet' || a.type === 'raise'));
      if (river.length) {
        m.riverShown++;
        if (boardStrength(hand.board)[comboIndex(p.hole[0], p.hole[1])] < 0.45) m.riverBluffs++;
      }
    }
  }
}

const PRIOR = { threeBet: 0.07, betFreq: 0.44, raiseFreq: 0.1, foldToBet: 0.42, foldPre: 0.6, riverBluff: 0.28 };

/**
 * Tendências estimadas. Com poucas observações, prevalece o jogador médio.
 * @param {PlayerModel|undefined} m @param {number} [trust] 0 ignora o histórico, 1 o usa por inteiro
 */
export function tendencies(m, trust = 1) {
  const x = m || emptyModel();
  const mix = (hits, tries, prior, weight) => {
    const est = (hits + prior * weight) / (tries + weight);
    return prior + (est - prior) * trust;
  };
  return {
    hands: x.hands,
    // Quanto ele joga e aumenta em relação ao típico das mesas em que foi observado (1 = médio).
    looseness: mix(x.vpip, x.expVpip, 1, 4.5),
    raising: mix(x.pfr, x.expPfr, 1, 3.5),
    threeBet: mix(x.threeBet, x.threeBetChance, PRIOR.threeBet, 24),
    betFreq: mix(x.betMade, x.betChance, PRIOR.betFreq, 16),
    raiseFreq: mix(x.raisedBet, x.facedBet, PRIOR.raiseFreq, 24),
    foldToBet: mix(x.foldedToBet, x.facedBet, PRIOR.foldToBet, 14),
    foldPre: mix(x.foldedPre, x.facedRaisePre, PRIOR.foldPre, 16),
    riverBluff: mix(x.riverBluffs, x.riverShown, PRIOR.riverBluff, 8),
  };
}


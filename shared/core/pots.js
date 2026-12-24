/**
 * Pote principal, potes secundários e sua distribuição.
 * @typedef {{ seat: number, committed: number, dead?: number, folded: boolean }} Contributor
 * @typedef {{ amount: number, eligible: number[], contributions: Record<number, number> }} Pot
 */

/**
 * Monta os potes em camadas, uma para cada nível distinto de aposta entre quem segue na mão.
 * `dead` (antes) entra no pote principal e não conta para igualar apostas.
 * @param {Contributor[]} players @returns {Pot[]}
 */
export function buildPots(players) {
  const levels = [...new Set(players.filter((p) => !p.folded && p.committed > 0).map((p) => p.committed))]
    .sort((x, y) => x - y);
  if (!levels.length) levels.push(0);
  // Fichas de quem desistiu acima do último nível ficam na última camada.
  const highest = Math.max(...players.map((p) => p.committed), 0);

  /** @type {Pot[]} */
  const pots = [];
  let floor = 0;
  levels.forEach((level, i) => {
    const cap = i === levels.length - 1 ? highest : level;
    /** @type {Pot} */
    const pot = { amount: 0, eligible: [], contributions: {} };
    for (const p of players) {
      let part = Math.max(0, Math.min(p.committed, cap) - floor);
      if (i === 0) part += p.dead || 0;
      if (part > 0) {
        pot.amount += part;
        pot.contributions[p.seat] = part;
      }
      if (!p.folded && p.committed >= level) pot.eligible.push(p.seat);
    }
    floor = cap;
    const last = pots[pots.length - 1];
    if (last && last.eligible.length === pot.eligible.length) {
      last.amount += pot.amount;
      for (const seat in pot.contributions) {
        last.contributions[seat] = (last.contributions[seat] || 0) + pot.contributions[seat];
      }
    } else if (pot.amount > 0) pots.push(pot);
  });
  return pots;
}

/**
 * Divide um pote entre os vencedores. As fichas indivisíveis vão, uma a uma, para os
 * vencedores mais próximos à esquerda do botão.
 * @param {number} amount @param {number[]} winners assentos vencedores
 * @param {number[]} order assentos em ordem horária a partir da esquerda do botão
 * @returns {Record<number, number>}
 */
export function splitPot(amount, winners, order) {
  const share = Math.floor(amount / winners.length);
  let odd = amount - share * winners.length;
  /** @type {Record<number, number>} */
  const out = {};
  for (const seat of order) {
    if (!winners.includes(seat)) continue;
    out[seat] = share + (odd > 0 ? 1 : 0);
    if (odd > 0) odd--;
  }
  return out;
}

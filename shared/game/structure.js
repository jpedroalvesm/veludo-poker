/** Estruturas de torneio: níveis de blinds e premiação (sempre em fichas virtuais). */

const STEPS = [1, 1.5, 2, 3, 4, 5, 6, 8, 10, 15, 20, 30, 40, 60, 80, 100, 150, 200, 300, 400, 600, 800, 1000];

export const PACES = {
  hyper: { label: 'Hiper', hands: 4, hint: 'Blinds sobem a cada 4 mãos' },
  turbo: { label: 'Turbo', hands: 6, hint: 'Blinds sobem a cada 6 mãos' },
  regular: { label: 'Regular', hands: 10, hint: 'Blinds sobem a cada 10 mãos' },
  deep: { label: 'Profundo', hands: 16, hint: 'Blinds sobem a cada 16 mãos' },
};

/** Arredonda para um valor "de mesa": 1, 2, 5, 10, 25, 50, 100… @param {number} value */
function neat(value) {
  const unit = value >= 10000 ? 500 : value >= 2000 ? 100 : value >= 400 ? 50 : value >= 100 ? 10 : value >= 40 ? 5 : 1;
  return Math.max(1, Math.round(value / unit) * unit);
}

/**
 * Nível de blinds. Depois do último degrau, os valores continuam dobrando.
 * @param {number} baseBb @param {number} index a partir de 0 @param {boolean} withAnte
 */
export function blindLevel(baseBb, index, withAnte) {
  const step = index < STEPS.length ? STEPS[index] : STEPS[STEPS.length - 1] * 2 ** (index - STEPS.length + 1);
  const sb = neat((baseBb / 2) * step);
  const bb = sb * 2;
  return { index, sb, bb, ante: withAnte && index >= 3 ? bb : 0 };
}

/** Fração da premiação por colocação. @param {number} entrants */
export function payoutShares(entrants) {
  if (entrants <= 3) return [1];
  if (entrants <= 6) return [0.65, 0.35];
  return [0.5, 0.3, 0.2];
}

/** Prêmios inteiros que somam exatamente o total. @param {number} pool @param {number} entrants */
export function payouts(pool, entrants) {
  const prizes = payoutShares(entrants).map((share) => Math.floor(pool * share));
  prizes[0] += pool - prizes.reduce((a, b) => a + b, 0);
  return prizes;
}

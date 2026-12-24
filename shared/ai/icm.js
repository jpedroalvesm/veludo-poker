/** Valor das fichas em torneio (modelo de Malmuth-Harville). */

/**
 * Premiação esperada de cada stack.
 * @param {number[]} stacks @param {number[]} prizes @returns {number[]}
 */
export function icm(stacks, prizes) {
  const value = new Array(stacks.length).fill(0);
  const used = new Array(stacks.length).fill(false);
  const walk = (place, prob, remaining) => {
    if (place >= prizes.length || remaining <= 0) return;
    for (let i = 0; i < stacks.length; i++) {
      if (used[i] || stacks[i] <= 0) continue;
      const p = (prob * stacks[i]) / remaining;
      value[i] += p * prizes[place];
      used[i] = true;
      walk(place + 1, p, remaining - stacks[i]);
      used[i] = false;
    }
  };
  walk(0, 1, stacks.reduce((a, b) => a + b, 0));
  return value;
}

/**
 * Quanto uma ficha perdida pesa mais que uma ficha ganha ao arriscar `risk` contra um adversário.
 * Vale 1 quando não há pressão de premiação.
 * @param {number[]} stacks @param {number[]} prizes @param {number} me @param {number} rival @param {number} risk
 */
export function bubbleFactor(stacks, prizes, me, rival, risk) {
  const stake = Math.min(risk, stacks[me], stacks[rival]);
  if (stake <= 0) return 1;
  const now = icm(stacks, prizes)[me];
  const win = stacks.slice(), lose = stacks.slice();
  win[me] += stake; win[rival] -= stake;
  lose[me] -= stake; lose[rival] += stake;
  const gain = icm(win, prizes)[me] - now;
  const loss = now - icm(lose, prizes)[me];
  return gain > 0 ? Math.min(3, Math.max(1, loss / gain)) : 1;
}

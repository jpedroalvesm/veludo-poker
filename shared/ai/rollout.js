/**
 * Simulação da mão até o fim (rollouts).
 *
 * A equidade bruta não diz quanto vale dar check agora e blefar depois, nem quanto custa pagar
 * três ruas com uma mão média. Aqui, para cada ação possível, a mão é jogada até o showdown
 * centenas de vezes: cartas dos adversários sorteadas dos ranges estimados, bordo completado ao
 * acaso e apostas futuras decididas por uma política simples, ajustada ao comportamento de cada um.
 */
import { seatsAfter } from '../core/positions.js';
import { COMBOS, FIRST, SECOND, boardStrength, comboIndex, computeStrength, suitMasks } from './combos.js';
import { evaluateMasks } from '../core/evaluator.js';
import { RangeSampler } from './equity.js';

const BINS = 64;
const PLANS = [{ calling: 0.95, bluffs: false }, { calling: 1.55, bluffs: false }, { calling: 1.05, bluffs: true }];

/** Distribuição acumulada da força de um range: fração mais fraca que cada nível. */
function cumulative(weights, strength) {
  const cdf = new Float32Array(BINS + 1);
  let total = 0;
  for (let i = 0; i < COMBOS; i++) {
    if (strength[i] < 0 || weights[i] <= 0) continue;
    cdf[(strength[i] * (BINS - 0.001)) | 0] += weights[i];
    total += weights[i];
  }
  let sum = 0;
  for (let b = 0; b <= BINS; b++) {
    const w = cdf[b];
    cdf[b] = total ? (sum + w / 2) / total : 0.5; // metade do próprio nível: empates
    sum += w;
  }
  return cdf;
}

/**
 * @param {{
 *   view: import('./view.js').View, ranges: Map<number, Float32Array>, heroRange: Float32Array,
 *   tendencies: Map<number, { betFreq: number, raiseFreq: number, foldToBet: number }>,
 *   actions: Array<{ type: string, amount?: number }>, runouts: number, samples: number,
 *   rng: { float: () => number, int: (n: number) => number }
 * }} input
 * @returns {{ ev: number[], foldChance: number[], equity: number, win: number, tie: number, finals: number[] }}
 */
export function rollout({ view, ranges, heroRange, tendencies, actions, runouts, samples, rng }) {
  const order = seatsAfter(view.blinds.button, view.players.map((p) => p.seat));
  const players = order.map((seat) => view.players.find((p) => p.seat === seat));
  const n = players.length;
  const H = players.findIndex((p) => p.seat === view.seat);
  const street0 = view.board.length;
  const lastStreet = 5 - street0;

  const range = players.map((p, i) => (i === H ? heroRange : ranges.get(p.seat) || null));
  const betFreq = players.map((p, i) => (i === H ? 0.44 : Math.min(0.9, Math.max(0.05, tendencies.get(p.seat)?.betFreq ?? 0.44))));
  const raiseFreq = players.map((p, i) => (i === H ? 0.1 : Math.min(0.4, Math.max(0.02, tendencies.get(p.seat)?.raiseFreq ?? 0.1))));
  const foldShift = players.map((p, i) => (i === H ? 0 : ((tendencies.get(p.seat)?.foldToBet ?? 0.42) - 0.42) * 1.15));
  const heroCombo = comboIndex(view.hole[0], view.hole[1]);

  const dead = new Uint8Array(52);
  for (const c of [...view.hole, ...view.board]) dead[c] = 1;
  const full = new Float32Array(COMBOS).fill(1);
  // Amostragem estratificada pela força atual: cada bloco percorre o range inteiro.
  const now = boardStrength(view.board);
  const byStrength = Array.from({ length: COMBOS }, (_, i) => i).sort((a, b) => now[a] - now[b]);
  const samplers = players.map((p, i) => {
    if (i === H || p.folded) return null;
    const s = new RangeSampler(range[i], dead, byStrength);
    return s.size ? s : new RangeSampler(full, dead, byStrength);
  });
  const live = players.map((p, i) => i).filter((i) => !players[i].folded);
  const committed0 = players.map((p) => p.committed);
  const antes = players.reduce((s, p) => s + p.dead, 0);

  // Continuações possíveis para o herói (pagar leve ou só com folga, blefar ou não). Vale a melhor.
  const evs = PLANS.map(() => actions.map(() => 0)), folds = actions.map(() => 0);
  const finals = new Array(9).fill(0);
  let count = 0, wins = 0, ties = 0, share = 0, own = 0;

  // Estado reaproveitado entre simulações.
  const stack = new Float64Array(n), bet = new Float64Array(n), put = new Float64Array(n);
  const alive = new Uint8Array(n), acted = new Uint8Array(n);
  const combo = new Int32Array(n), score = new Int32Array(n);
  const used = new Uint8Array(52);
  const flopCdf = players.map((_, i) => (range[i] && !players[i].folded ? cumulative(range[i], boardStrength(view.board)) : null));

  for (let r = 0; r < runouts; r++) {
    // Completa o bordo e avalia a força de todas as combinações em cada rua.
    used.set(dead);
    const board = view.board.slice();
    const force = [boardStrength(view.board)];
    const cdf = [flopCdf];
    for (let s = 0; s < lastStreet; s++) {
      let c;
      do c = rng.int(52); while (used[c]);
      used[c] = 1;
      board.push(c);
      const f = computeStrength(board);
      force.push(f);
      cdf.push(players.map((_, i) => (range[i] && !players[i].folded ? cumulative(range[i], f) : null)));
    }
    const masks = suitMasks(board);
    const runoutUsed = used.slice();
    const strides = players.map(() => coprime(samples, rng));

    for (let k = 0; k < samples; k++) {
      used.set(runoutUsed);
      let ok = true;
      for (const i of live) {
        if (i === H) { combo[i] = heroCombo; continue; }
        let tries = 0, pick = samplers[i].at((((k * strides[i]) % samples) + rng.float()) / samples);
        while ((used[FIRST[pick]] || used[SECOND[pick]]) && ++tries < 24) pick = samplers[i].sample(rng);
        if (used[FIRST[pick]] || used[SECOND[pick]]) { ok = false; break; }
        used[FIRST[pick]] = used[SECOND[pick]] = 1;
        combo[i] = pick;
      }
      if (!ok) continue;
      for (const i of live) {
        const a = FIRST[combo[i]], b = SECOND[combo[i]];
        const m0 = [masks[0], masks[1], masks[2], masks[3]];
        m0[a & 3] |= 1 << (a >> 2);
        m0[b & 3] |= 1 << (b >> 2);
        score[i] = evaluateMasks(m0[0], m0[1], m0[2], m0[3]);
      }
      let tied = 1, lost = false;
      for (const i of live) if (i !== H) { if (score[i] > score[H]) lost = true; else if (score[i] === score[H]) tied++; }
      if (!lost) { share += 1 / tied; if (tied === 1) wins++; else ties++; }
      finals[score[H] >> 20]++;
      count++;
      for (let a = 0; a < actions.length; a++) {
        for (let p = 0; p < PLANS.length; p++) {
          const won = playOut(actions[a], force, cdf, PLANS[p]);
          evs[p][a] += won.gain;
          folds[a] += won.uncontested / PLANS.length;
        }
      }
    }
  }
  const c = Math.max(1, count);
  return {
    ev: actions.map((_, a) => Math.max(...evs.map((e) => e[a])) / c), foldChance: folds.map((x) => x / c),
    equity: count ? share / c : 1 / live.length, win: wins / c, tie: ties / c, finals: finals.map((f) => f / c),
  };

  /** Fração da oposição que esta combinação vence na rua atual; `own` é o lugar dela no próprio range. */
  function standing(i, street, force, cdf) {
    const b = (Math.max(0, force[street][combo[i]]) * (BINS - 0.001)) | 0;
    own = cdf[street][i][b];
    let q = 1;
    for (let j = 0; j < n; j++) if (j !== i && alive[j]) q *= cdf[street][j][b];
    // O herói sabe o que enfrenta; os outros também pensam no lugar da mão dentro do próprio range,
    // o que mantém realistas as frequências com que apostam e desistem.
    return i === H ? q : (q + own) / 2;
  }

  function pay(i, amount) {
    const x = Math.min(amount, stack[i]);
    stack[i] -= x; bet[i] += x; put[i] += x;
  }

  function playOut(first, force, cdf, plan) {
    let pot = antes, current = view.currentBet, minRaise = view.minRaise, raises = view.raises;
    let left = 0;
    for (let i = 0; i < n; i++) {
      const p = players[i];
      stack[i] = p.stack; bet[i] = p.bet; put[i] = committed0[i];
      alive[i] = p.folded ? 0 : 1; acted[i] = p.acted ? 1 : 0;
      pot += p.committed; left += alive[i];
    }
    const start = put[H];
    let uncontested = 0;
    let turn = H, forced = first;

    for (let street = 0; street <= lastStreet; street++) {
      if (street > 0) {
        current = 0; minRaise = view.bb; raises = 0; turn = 0;
        let able = 0;
        for (let i = 0; i < n; i++) { bet[i] = 0; acted[i] = 0; if (alive[i] && stack[i] > 0) able++; }
        if (able < 2) break;
      }
      for (let guard = 0; guard < 40; guard++) {
        // Próximo com decisão pendente, a partir de `turn`.
        let actor = -1;
        for (let step = 0; step < n; step++) {
          const i = (turn + step) % n;
          if (alive[i] && stack[i] > 0 && (!acted[i] || bet[i] < current)) { actor = i; break; }
        }
        if (actor < 0) break;
        turn = (actor + 1) % n;
        acted[actor] = 1;
        const owed = current - bet[actor];
        let type, to = 0;
        if (forced) { type = forced.type; to = forced.amount || 0; forced = null; }
        else {
          const q = standing(actor, street, force, cdf);
          const river = street === lastStreet;
          const crowd = left === 2 ? 1 : 2 / left;
          if (owed > 0) {
            const f = Math.min(owed, stack[actor]) / Math.max(1, pot - owed);
            const cut = Math.min(0.9, Math.max(0.03, (f / (1 + f)) * (actor === H ? plan.calling : 0.95) + foldShift[actor])) ** (left - 1);
            if (q > 1 - raiseFreq[actor] * 0.95 && raises < 3 && stack[actor] > owed && rng.float() < 0.7) {
              type = 'raise';
              to = current + Math.max(minRaise, 0.75 * (pot + owed));
            } else if (q > cut || (!river && q > cut * 0.8 && rng.float() < 0.3)) type = 'call';
            else if (raises < 2 && (actor !== H || plan.bluffs) && rng.float() < 0.6 * raiseFreq[actor] && stack[actor] > owed * 3) {
              type = 'raise';
              to = current + Math.max(minRaise, 0.75 * (pot + owed));
            } else type = 'fold';
          } else {
            const F = betFreq[actor] * crowd;
            const place = actor === H ? q : own;
            const chance = place > 1 - F * 0.8 ? 0.82 : actor === H && !plan.bluffs ? 0 : place < 0.36 ? F * 0.72 : F * 0.18;
            if (rng.float() < chance) { type = 'bet'; to = Math.max(minRaise, 0.6 * pot); } else type = 'check';
          }
        }
        if (type === 'fold') {
          if (actor === H) return { gain: start - put[H], uncontested: 0 };
          alive[actor] = 0;
          if (--left === 1) { if (street === 0) uncontested = 1; break; }
        } else if (type === 'call') { const x = Math.min(owed, stack[actor]); pay(actor, x); pot += x; }
        else if (type === 'bet' || type === 'raise') {
          const x = Math.min(to - bet[actor], stack[actor]);
          pay(actor, x); pot += x;
          if (bet[actor] > current) { minRaise = Math.max(minRaise, bet[actor] - current); current = bet[actor]; raises++; }
        }
      }
      if (left === 1) break;
    }
    return { gain: payout() - (put[H] - start), uncontested };
  }

  /** Quanto o herói recebe, camada por camada (potes secundários). */
  function payout() {
    let floor = 0, total = 0, extra = antes;
    while (floor < put[H] || extra) {
      let level = put[H];
      for (let i = 0; i < n; i++) if (alive[i] && put[i] > floor && put[i] < level) level = put[i];
      let layer = extra, best = -1, tied = 0;
      extra = 0;
      for (let i = 0; i < n; i++) {
        layer += Math.min(put[i], level) - Math.min(put[i], floor);
        if (alive[i] && put[i] >= level) {
          if (score[i] > best) { best = score[i]; tied = 1; } else if (score[i] === best) tied++;
        }
      }
      if (score[H] === best) total += layer / tied;
      if (level <= floor) break;
      floor = level;
    }
    // Fichas de quem desistiu acima do nível do herói só contam quando ele vence sem oposição.
    return total;
  }
}

/** Passo que percorre 0..n-1 sem repetir, para cruzar os estratos de adversários diferentes. */
function coprime(n, rng) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  for (let tries = 0; tries < 20; tries++) {
    const s = 1 + rng.int(Math.max(1, n - 1));
    if (gcd(s, n) === 1) return s;
  }
  return 1;
}

/** Estimativa das mãos possíveis de cada adversário a partir do que ele fez na mão. */
import { seatsAfter } from '../core/positions.js';
import { COMBOS, FIRST, PERCENTILE, SECOND, boardStrength } from './combos.js';
import { tendencies } from './opponentModel.js';

const below = (x, limit, soft) => 1 / (1 + Math.exp((x - limit) / soft));
const above = (x, limit, soft) => 1 - below(x, limit, soft);
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** Fração de mãos com que se costuma abrir, conforme quantos ainda falam depois. */
const OPEN_WIDTH = [1, 0.5, 0.44, 0.3, 0.235, 0.195, 0.165, 0.145, 0.125];
/** @param {number} behind @param {number} players jogadores na mão */
export const openWidth = (behind, players) =>
  players === 2 ? 0.8 : OPEN_WIDTH[clamp(behind, 0, OPEN_WIDTH.length - 1)];

/**
 * Amplitude de all-in pré-flop com stack curto (aproximação do equilíbrio push/fold).
 * @param {number} bigBlinds @param {number} behind
 */
export function jamWidth(bigBlinds, behind) {
  const at10 = [1, 0.58, 0.37, 0.27, 0.21, 0.17, 0.14, 0.12, 0.105][clamp(behind, 0, 8)];
  return clamp(at10 * (10 / Math.max(2, bigBlinds)) ** 0.55, 0.05, 1);
}

/** Quantos falam depois deste assento no pré-flop. @param {import('./view.js').View} view @param {number} seat */
export function playersBehind(view, seat) {
  const order = seatsAfter(view.blinds.bb, view.players.map((p) => p.seat));
  return order.length - 1 - order.indexOf(seat);
}

/**
 * Força mínima para estar na fração superior `top` de um range.
 * @param {Float32Array} weights @param {Float32Array} strength @param {number} top
 */
export function strengthCut(weights, strength, top) {
  const bins = new Float64Array(101);
  let total = 0;
  for (let i = 0; i < COMBOS; i++) {
    if (strength[i] < 0 || weights[i] <= 0) continue;
    bins[Math.round(strength[i] * 100)] += weights[i];
    total += weights[i];
  }
  let mass = 0;
  for (let b = 100; b > 0; b--) {
    mass += bins[b];
    if (mass >= total * top) return b / 100;
  }
  return 0;
}

/** Fração das 1.326 combinações presente no range. @param {Float32Array} weights */
export function rangeWidth(weights) {
  let sum = 0, max = 0;
  for (let i = 0; i < COMBOS; i++) { sum += weights[i]; if (weights[i] > max) max = weights[i]; }
  return max ? sum / max / COMBOS : 0;
}

/**
 * @param {import('./view.js').View} view @param {number} seat
 * @param {{ rangeAware: number, adapt: number }} skill
 * @returns {Float32Array}
 */
export function estimateRange(view, seat, skill) {
  const player = view.players.find((p) => p.seat === seat);
  const t = tendencies(view.models[player.id], skill.adapt);
  const w = new Float32Array(COMBOS).fill(1);
  const mine = view.actions.filter((a) => a.seat === seat);
  const behind = playersBehind(view, seat);
  const n = view.players.length;

  for (const a of mine.filter((x) => x.street === 'preflop')) preflopFilter(w, a, { view, player, t, behind, n });
  for (const [street, size] of [['flop', 3], ['turn', 4], ['river', 5]]) {
    const acts = mine.filter((x) => x.street === street);
    if (!acts.length) continue;
    const strength = boardStrength(view.board.slice(0, Number(size)));
    for (const a of acts) postflopFilter(w, a, strength, t);
  }

  // Quem lê pouco os adversários trata mãos prováveis e improváveis quase da mesma forma.
  if (skill.rangeAware < 1) for (let i = 0; i < COMBOS; i++) w[i] = w[i] ** skill.rangeAware;
  const dead = new Set([...view.hole, ...view.board]);
  for (let i = 0; i < COMBOS; i++) if (dead.has(FIRST[i]) || dead.has(SECOND[i])) w[i] = 0;
  return w;
}

function preflopFilter(w, a, { view, player, t, behind, n }) {
  const raised = a.type === 'raise' || a.type === 'bet';
  const before = a.raises - (raised ? 1 : 0);
  const pfr = clamp(openWidth(behind, n) * t.raising, 0.03, 0.97);
  const vpip = clamp(Math.max(openWidth(behind, n) * 1.35, 0.2) * t.looseness, 0.06, 1);
  const stackBb = (player.startStack || 1) / view.bb;

  let keep;
  if (raised && before === 0) {
    let top = pfr;
    if (a.allIn && stackBb < 16) top = Math.max(pfr * 0.8, jamWidth(stackBb, behind));
    keep = (p) => below(p, top, 0.015 + top * 0.12);
  } else if (raised && before === 1) {
    const top = clamp(t.threeBet * (a.allIn && stackBb < 16 ? 2.2 : 1.1), 0.02, 0.6);
    keep = (p) => below(p, top, 0.012 + top * 0.15) + 0.06 * below(p, 0.35, 0.05);
  } else if (raised) {
    const top = clamp(t.threeBet * 0.42, 0.012, 0.2);
    keep = (p) => below(p, top, 0.008 + top * 0.2) + 0.02 * below(p, 0.25, 0.05);
  } else if (a.type === 'call') {
    if (before === 0) keep = (p) => below(p, vpip, 0.04 + vpip * 0.1) * (1 - 0.7 * below(p, pfr * 0.6, 0.03));
    else if (before === 1) {
      // Big blind defende muito mais: já pagou parte e fecha a rodada.
      const price = a.toCall / (a.pot + a.toCall);
      const usual = (behind === 0 ? (n === 2 ? 0.62 : 0.4) : 0.17) + 0.9 * (0.3 - price);
      const top = clamp(usual * t.looseness, 0.05, 1);
      const trap = clamp(t.threeBet * 0.6, 0.01, 0.2);
      keep = (p) => below(p, top, 0.03 + top * 0.12) * (a.allIn ? 1 : 1 - 0.65 * below(p, trap, 0.015));
    } else keep = (p) => below(p, clamp((n === 2 ? 0.3 : 0.1) * t.looseness, 0.04, 0.5), 0.03) * (a.allIn ? 1 : 1 - 0.4 * below(p, 0.012, 0.006));
  } else if (a.type === 'check') keep = (p) => 1 - 0.7 * below(p, clamp(pfr * 0.7, 0.05, 0.3), 0.03);
  else return;
  for (let i = 0; i < COMBOS; i++) w[i] *= keep(PERCENTILE[i]);
}

function postflopFilter(w, a, strength, t) {
  let keep;
  if (a.type === 'bet' || a.type === 'raise') {
    // A frequência com que ele aposta define o range: valor no topo e blefes no resto.
    const before = a.raises - 1;
    const size = (a.amount - a.toCall) / Math.max(1, a.pot + a.toCall);
    let freq = before === 0 ? t.betFreq : before === 1 ? t.raiseFreq : t.raiseFreq * 0.45;
    if (before === 0) freq *= 1.15 - 0.25 * Math.min(1.6, size);
    freq = clamp(freq, 0.02, 0.92);
    // Com n fichas em jogo, a parcela racional de blefes cresce com o tamanho da aposta.
    const bluffShare = clamp((size / (1 + 2 * size) + (a.street === 'river' ? 0 : 0.14)) * (0.55 + 0.45 * t.riverBluff / 0.28), 0.08, 0.6);
    const value = freq * (1 - bluffShare);
    const bluff = (freq * bluffShare) / (1 - value);
    const cut = strengthCut(w, strength, value);
    keep = (s) => bluff + (1 - bluff) * above(s, cut, 0.035);
  } else if (a.type === 'call') {
    const size = a.toCall / Math.max(1, a.pot - a.toCall);
    const folds = clamp(size / (1 + size) + (t.foldToBet - 0.42) * 0.9, 0.05, 0.85);
    const cut = strengthCut(w, strength, 1 - folds);
    const top = strengthCut(w, strength, clamp(t.raiseFreq * 0.7, 0.02, 0.3));
    keep = (s) => above(s, cut, 0.045) * (a.allIn ? 1 : 1 - 0.45 * above(s, top, 0.02));
  } else if (a.type === 'check') {
    const value = clamp(t.betFreq * 0.72, 0.05, 0.8);
    const cut = strengthCut(w, strength, value);
    keep = (s) => 1 - 0.72 * above(s, cut, 0.04) - 0.2 * clamp(t.betFreq, 0, 0.9);
  } else return;
  for (let i = 0; i < COMBOS; i++) if (strength[i] >= 0) w[i] *= Math.max(0.01, keep(strength[i]));
}

/**
 * Como o adversário responderia a uma aposta: curva de continuar e de aumentar.
 * @param {Float32Array} weights @param {Float32Array} strength @param {number} size aposta ÷ pote
 * @param {ReturnType<typeof tendencies>} t @param {number} foldEquity confiança nas desistências
 */
export function responseCurve(weights, strength, size, t, foldEquity) {
  const alpha = size / (1 + size);
  const folds = clamp((alpha * 0.95 + (t.foldToBet - 0.42) * 1.1) * foldEquity, 0.02, 0.88);
  const cut = strengthCut(weights, strength, 1 - folds);
  const top = strengthCut(weights, strength, clamp(t.raiseFreq * 0.9, 0.02, 0.3));
  return {
    call: (s) => above(s, cut, 0.04),
    raise: (s) => 0.55 * above(s, top, 0.015),
  };
}

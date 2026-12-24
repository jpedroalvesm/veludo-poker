/**
 * Decisão dos adversários.
 *
 * Fluxo: estima o range de cada oponente → simula o fim da mão → calcula o valor esperado (EV)
 * de cada ação → aplica o estilo → escolhe, com uma dose de variação para não ser previsível.
 * A função recebe somente a visão pública (view.js).
 *
 * @typedef {{ type: 'fold'|'check'|'call'|'bet'|'raise', amount?: number, ev: number, score: number, foldChance?: number }} Option
 * @typedef {{
 *   options: Option[], equity: number, win: number, tie: number, finals: number[], potOdds: number,
 *   percentile: number|null, target: number|null, raiserWidth: number|null, inPosition: boolean,
 *   draw: { flush: boolean, straight: number, outs: number }, ranges: Map<number, Float32Array>
 * }} Analysis
 */
import { classIndex, rankOf, suitOf } from '../core/cards.js';
import { seatsAfter } from '../core/positions.js';
import { boardStrength, drawInfo } from './combos.js';
import { equity as runEquity, fastRng, shareOf, simulate } from './equity.js';
import { bubbleFactor } from './icm.js';
import { tendencies } from './opponentModel.js';
import { rollout } from './rollout.js';
import { PREFLOP_PERCENTILE } from './preflopTable.js';
import { LEVELS, traitsFor } from './profiles.js';
import { clamp, estimateRange, jamWidth, openWidth, playersBehind, rangeWidth, responseCurve } from './ranges.js';

/** @typedef {import('./view.js').View} View */
/** @typedef {import('./profiles.js').Traits} Traits */
/** @typedef {import('./profiles.js').Skill} Skill */

/**
 * @param {View} view
 * @param {{ style: string, level: string, seed?: number }} bot
 * @param {{ next: () => number }} entropy
 * @returns {{ type: 'fold'|'check'|'call'|'bet'|'raise', amount?: number }}
 */
export function decide(view, bot, entropy) {
  const skill = LEVELS[bot.level] || LEVELS.medium;
  const traits = traitsFor(bot.style, skill, view, bot.seed || 0);
  const rng = fastRng(entropy.next());
  const { options } = analyze(view, traits, skill, rng);
  const pick = choose(options, view, traits, skill, rng);
  return legalize(view, pick, rng);
}

/**
 * EV de cada ação possível. Usado pelos bots e pelo treinador.
 * @param {View} view @param {Traits} traits @param {Skill} skill @param {ReturnType<typeof fastRng>} rng
 * @param {number} [extra] valor de aposta a avaliar além dos usuais
 * @returns {Analysis}
 */
export function analyze(view, traits, skill, rng, extra) {
  if (!view.board.length) return preflop(view, traits, skill, rng);
  return skill.rollouts ? deepPostflop(view, traits, skill, rng, extra) : postflop(view, traits, skill, rng);
}

// ---------------------------------------------------------------- contexto

const me = (view) => view.players.find((p) => p.seat === view.seat);
const rivals = (view) => view.players.filter((p) => p.seat !== view.seat && !p.folded);
const gaussian = (rng) => Math.sqrt(-2 * Math.log(rng.float() + 1e-9)) * Math.cos(6.2831853 * rng.float());

/** Sou o último a falar nas rodadas pós-flop? @param {View} view */
function hasPosition(view) {
  const alive = view.players.filter((p) => !p.folded && (!p.allIn || p.seat === view.seat));
  const order = seatsAfter(view.blinds.button, alive.map((p) => p.seat));
  return order[order.length - 1] === view.seat;
}

/** Peso extra das fichas perdidas quando a premiação está em jogo. @param {View} view @param {Skill} skill */
function riskFactor(view, skill, risk) {
  if (!skill.icm || !view.prizes || view.players.length < 3) return 1;
  const stacks = view.players.map((p) => p.stack + p.committed);
  const mine = view.players.findIndex((p) => p.seat === view.seat);
  let factor = 1;
  view.players.forEach((p, i) => {
    if (i !== mine && !p.folded) factor = Math.max(factor, bubbleFactor(stacks, view.prizes, mine, i, risk));
  });
  const exposure = Math.min(1, risk / Math.max(1, stacks[mine]));
  return 1 + (factor - 1) * exposure;
}

/** @param {View} view @param {Skill} skill */
function readRanges(view, skill) {
  /** @type {Map<number, Float32Array>} */
  const ranges = new Map();
  for (const p of rivals(view)) ranges.set(p.seat, estimateRange(view, p.seat, skill));
  return ranges;
}

// ---------------------------------------------------------------- pré-flop

/** @param {View} view @param {Traits} traits @param {Skill} skill */
function preflop(view, traits, skill, rng) {
  const { legal, bb, hole } = view;
  const hero = me(view);
  const others = rivals(view);
  const pot = legal.pot;
  const call = legal.callAmount;
  const behind = playersBehind(view, view.seat);
  const ip = behind <= 2 && view.blinds.sb !== view.seat && view.blinds.bb !== view.seat;
  const truePct = PREFLOP_PERCENTILE[classIndex(hole[0], hole[1])];
  const pct = clamp(truePct + gaussian(rng) * skill.noise * 0.6, 0, 1);
  const calls = view.actions.filter((a) => a.type === 'call').length;
  const deepest = Math.max(...others.map((p) => p.stack + p.bet));
  const effective = Math.min(hero.stack + hero.bet, deepest);
  const stackBb = effective / bb;
  const ranges = readRanges(view, skill);
  const { equity, win, tie, finals } = runEquity(hole, [], [...ranges.values()], Math.max(60, skill.sims / 2), rng);
  const seen = clamp(equity + gaussian(rng) * skill.noise, 0, 1);
  const potOdds = call > 0 ? call / (pot + call) : 0;

  /** @type {Option[]} */
  const options = [];
  const add = (type, ev, score, amount, foldChance) => options.push({ type, ev, score, amount, foldChance });
  const canRaise = legal.canBet || legal.canRaise;
  const suited = suitOf(hole[0]) === suitOf(hole[1]);
  const gap = Math.abs(rankOf(hole[0]) - rankOf(hole[1]));

  let width = openWidth(behind, view.players.length);
  if (skill.position < 1) width = width * skill.position + 0.27 * (1 - skill.position);
  let target = clamp(width * traits.width, 0.04, 0.97);
  let raiserWidth = null;

  if (view.raises === 0) {
    const jam = stackBb <= skill.pushFold;
    if (jam) target = clamp(jamWidth(stackBb, behind) * (0.75 + 0.25 * traits.width) / riskFactor(view, skill, effective) ** 1.5, 0.03, 1);
    const isolate = calls ? target * 0.6 : target;
    // Valor aproximado em big blinds: positivo dentro da faixa, negativo fora dela.
    const raiseEv = ((isolate - pct) / Math.max(0.06, isolate)) * 0.9;
    const free = legal.canCheck;
    if (canRaise) {
      const open = jam ? legal.maxTo : openSize(view, traits, skill, calls, ip, rng, pct);
      add('raise', raiseEv * bb, (raiseEv + 0.12) * bb * traits.raiseShare - (1 - traits.raiseShare) * 0.35 * bb, open);
    }
    if (free) add('check', 0.05 * bb, 0.05 * bb);
    else {
      const smallBlind = view.blinds.sb === view.seat;
      const limpWidth = clamp(target * (calls ? 1.45 : 1.05) + (smallBlind ? 0.22 : 0) + (calls && (suited || gap === 0) ? 0.12 : 0), 0, 1);
      const limpEv = ((limpWidth - pct) / Math.max(0.1, limpWidth)) * 0.45;
      // Jogadores fortes quase nunca entram só pagando quando ninguém abriu.
      const taste = calls || smallBlind ? 0.06 : 0.4 * (1 - traits.raiseShare) - 0.3 * traits.raiseShare;
      if (jam) add('call', -0.3 * bb, -0.6 * bb);
      else add('call', limpEv * bb * 0.8, (limpEv + taste) * bb);
      add('fold', 0, 0);
    }
    return result();
  }

  // Há um aumento: comparar com o range de quem aumentou por último.
  const raiserSeat = [...view.actions].reverse().find((a) => a.type === 'raise' || a.type === 'bet').seat;
  const raiser = view.players.find((p) => p.seat === raiserSeat);
  raiserWidth = ranges.has(raiserSeat) ? clamp(rangeWidth(ranges.get(raiserSeat)), 0.015, 1) : 0.2;
  const threat = tendencies(view.models[raiser.id], skill.adapt);

  const commits = legal.callIsAllIn || call >= 0.35 * hero.stack || raiser.allIn;
  let realization = 1;
  if (!commits) {
    realization = (ip ? 0.97 : 0.82) + (suited ? 0.05 : 0) + (gap <= 2 ? 0.03 : 0);
    if (gap === 0) realization += clamp((stackBb - 15) / 200, 0, 0.12);
    if (!suited && gap > 3 && rankOf(hole[0]) < 11 && rankOf(hole[1]) < 11) realization -= 0.08;
    if (behind > 0 && view.seat !== view.blinds.bb) realization -= 0.02 * Math.min(4, behind);
  }
  const risk = riskFactor(view, skill, call);
  const callEv = seen * realization * (pot + call) - call - (risk - 1) * call * (1 - seen);
  // Mão dominada: contra ranges fortes, exigir também que ela esteja na faixa de continuação.
  const loose = clamp(raiserWidth * (view.raises === 1 ? 1.5 : 0.85) * (0.55 + 0.45 * traits.width) + (view.seat === view.blinds.bb && view.raises === 1 ? 0.18 : 0), 0.03, 1);
  target = loose;
  const discipline = commits ? 0 : clamp((pct - loose) / Math.max(0.05, loose), 0, 1.5) * 0.9 * bb * view.raises;
  if (legal.canCall) add('call', callEv - discipline, callEv - discipline - traits.margin * bb + traits.calling * pot);

  if (canRaise) {
    const valueShare = view.raises === 1 ? 0.24 : view.raises === 2 ? 0.3 : 0.4;
    const valueTop = Math.max(view.raises === 1 ? 0.026 : 0.012, raiserWidth * valueShare) * (0.6 + 0.4 * traits.threeBet);
    const continueTop = Math.max(0.03, raiserWidth * (view.raises === 1 ? 0.42 : 0.5)) * (1 + (0.6 - threat.foldPre) * 0.8);
    const foldChance = clamp(1 - continueTop / Math.max(raiserWidth, continueTop), 0, 0.85) * skill.foldEquity
      * Math.max(0.35, 1 - 0.12 * behind);
    let to = view.currentBet * (view.raises === 1 ? (ip ? 3 : 3.8) : 2.25) + calls * bb;
    const shove = to > 0.38 * (hero.stack + hero.bet) || (stackBb <= 22 && view.raises >= 1);
    to = shove ? legal.maxTo : Math.round(to);
    const put = Math.min(to, effective) - hero.bet;
    const against = clamp(seen - 0.14 * (1 - continueTop / Math.max(raiserWidth, continueTop)) - (pct > valueTop ? 0.05 : 0), 0.05, 0.95);
    const raiseEv = foldChance * pot + (1 - foldChance) * (against * (pot + put * 2 - (raiser.bet - hero.bet)) * (shove ? 1 : 0.95) - put)
      - (riskFactor(view, skill, put) - 1) * put * (1 - against) * (1 - foldChance);
    // Blefe de 3-bet: mãos com bloqueador ou jogáveis, logo abaixo da faixa de pagar.
    const candidate = suited && (rankOf(Math.max(hole[0], hole[1])) === 12 || gap <= 2);
    const bluffing = pct > valueTop;
    const keen = bluffing ? (candidate && rng.float() < 0.3 * traits.bluff && !commits ? 0 : -1.4 * bb * view.raises) : 0.6 * bb;
    const push = shove && !bluffing ? 0.2 * bb : 0;
    add('raise', raiseEv + (bluffing ? -0.4 * bb : 0), raiseEv * 0.5 + keen + push + traits.aggression * pot * 1.5, to, foldChance);
  }
  if (legal.canCheck) add('check', 0, 0);
  else add('fold', 0, 0);
  return result();

  function result() {
    return {
      options, equity, win, tie, finals, potOdds, percentile: truePct, target, raiserWidth,
      inPosition: hasPosition(view), draw: { flush: false, straight: 0, outs: 0 }, ranges,
    };
  }
}

/** @param {View} view @param {Skill} skill */
function openSize(view, traits, skill, limpers, ip, rng, pct) {
  let size;
  if (skill.position === 0) size = 2 + rng.float() * 1.5 + (pct < 0.06 ? 1.5 : 0); // iniciante entrega a força no valor
  else if (skill.position < 1) size = 3;
  else size = view.prizes ? 2.2 : 2.4 + (traits.width > 1.2 ? 0.3 : 0);
  if (!ip && skill.position > 0) size += 0.3;
  return Math.round((size + limpers) * view.bb);
}

// ---------------------------------------------------------------- pós-flop

/**
 * Níveis avançados: cada ação é simulada até o fim da mão.
 * @param {View} view @param {Traits} traits @param {Skill} skill @returns {Analysis}
 */
function deepPostflop(view, traits, skill, rng, extra) {
  const { legal } = view;
  const hero = me(view);
  const pot = legal.pot, call = legal.callAmount;
  const ranges = readRanges(view, skill);
  const heroRange = estimateRange({ ...view, hole: [] }, view.seat, skill);
  const people = new Map([...ranges.keys()].map((s) => [s, tendencies(view.models[view.players.find((p) => p.seat === s).id], skill.adapt)]));
  /** @type {Array<{ type: any, amount?: number }>} */
  const actions = legal.canCheck ? [{ type: 'check' }] : [{ type: 'call' }];
  if (legal.canBet || legal.canRaise) {
    const sizes = new Set(candidateSizes(view, skill, pot, call));
    if (extra) sizes.add(clamp(extra, legal.minTo, legal.maxTo));
    for (const amount of sizes) actions.push({ type: legal.canBet ? 'bet' : 'raise', amount });
  }
  const river = view.board.length === 5;
  const runouts = river ? 1 : skill.runouts;
  const out = rollout({
    view, ranges, heroRange, tendencies: people, actions, runouts,
    samples: Math.ceil(skill.rollouts / runouts / Math.sqrt(ranges.size)), rng,
  });

  /** @type {Option[]} */
  const options = legal.canCheck ? [] : [{ type: 'fold', ev: 0, score: 0 }];
  actions.forEach((a, i) => {
    let ev = out.ev[i];
    const put = a.type === 'check' ? 0 : a.type === 'call' ? call : a.amount - hero.bet;
    const lose = a.type === 'call' ? 1 - out.equity : (1 - out.foldChance[i]) * (1 - out.equity);
    if (put) ev -= (riskFactor(view, skill, put) - 1) * put * lose;
    let score = ev;
    if (a.type === 'call') score += traits.calling * pot - traits.margin * view.bb * 0.5;
    if (a.type === 'bet' || a.type === 'raise') {
      score += (traits.aggression + (skill.initiative || 0)) * pot;
      if (out.equity < 0.42) score += (traits.bluff - 1) * 0.045 * pot;
    }
    options.push({ ...a, ev, score, foldChance: put && a.type !== 'call' ? out.foldChance[i] : undefined });
  });
  const passive = options.find((o) => o.type === 'check' || o.type === 'call');
  if (!river && out.equity > 0.86 && rng.float() < traits.trap && passive) passive.score += 0.4 * pot;

  return {
    options, equity: out.equity, win: out.win, tie: out.tie, finals: out.finals,
    potOdds: call > 0 ? call / (pot + call) : 0, percentile: null, target: null, raiserWidth: null,
    inPosition: hasPosition(view), draw: drawInfo(view.hole, view.board), ranges,
  };
}

/** @param {View} view @param {Traits} traits @param {Skill} skill @returns {Analysis} */
function postflop(view, traits, skill, rng) {
  const { legal, board, hole, bb } = view;
  const hero = me(view);
  const others = rivals(view);
  const pot = legal.pot;
  const call = legal.callAmount;
  const river = board.length === 5;
  const ip = hasPosition(view);
  const ranges = readRanges(view, skill);
  const seats = [...ranges.keys()];
  const strength = boardStrength(board);
  const n = seats.length;

  // Uma única simulação alimenta o EV de todas as ações: cada linha guarda a força de cada
  // adversário agora e o resultado final contra ele.
  const sims = Math.max(60, Math.round(skill.sims / Math.sqrt(n)));
  const force = new Float32Array(sims * n), final = new Int32Array(sims * n);
  const mine = new Int32Array(sims), share = new Float32Array(sims);
  let count = 0, total = 0, wins = 0, ties = 0;
  const finals = new Array(9).fill(0);
  simulate(hole, board, [...ranges.values()], sims, rng, (combos, scores, heroScore) => {
    for (let o = 0; o < n; o++) {
      force[count * n + o] = strength[combos[o]];
      final[count * n + o] = scores[o];
    }
    mine[count] = heroScore;
    const s = shareOf(heroScore, scores);
    share[count] = s;
    total += s;
    if (s === 1) wins++;
    else if (s > 0) ties++;
    finals[heroScore >> 20]++;
    count++;
  });
  count = Math.max(1, count);
  const equity = total / count;
  const bias = gaussian(rng) * skill.noise; // erro de leitura dos níveis mais baixos
  const seen = clamp(equity + bias, 0.01, 0.99);
  const draw = drawInfo(hole, board);
  const behindStack = Math.min(hero.stack - call, Math.max(0, ...others.map((p) => p.stack)));
  const potOdds = call > 0 ? call / (pot + call) : 0;

  /** @type {Option[]} */
  const options = [];

  // Realização: fora de posição e com cartas por vir, nem toda a equidade vira pote.
  const realize = river ? 1 : clamp(0.93 + (ip ? 0.05 : -0.05) + (seen - 0.5) * 0.18 - 0.015 * (n - 1), 0.75, 1.08);
  const implied = river || !draw.outs ? 0
    : skill.implied * (draw.outs / 46) * 0.38 * Math.min(behindStack, 1.3 * (pot + call));

  if (legal.canCheck) {
    const ev = seen * realize * pot * (river && !ip ? 0.94 : 1);
    options.push({ type: 'check', ev, score: ev });
  } else {
    options.push({ type: 'fold', ev: 0, score: 0 });
    const risk = riskFactor(view, skill, call);
    const ev = seen * realize * (pot + call) - call + implied - (risk - 1) * call * (1 - seen);
    options.push({ type: 'call', ev, score: ev + traits.calling * pot - traits.margin * bb * 0.5 });
  }

  if (legal.canBet || legal.canRaise) {
    const t = seats.map((s) => tendencies(view.models[view.players.find((p) => p.seat === s).id], skill.adapt));
    for (const to of candidateSizes(view, skill, pot, call)) {
      const put = to - hero.bet;
      const extra = to - Math.max(hero.bet, view.currentBet); // quanto passa da aposta atual
      const ratio = extra / (pot + call);
      const curves = seats.map((s, i) => {
        const p = view.players.find((x) => x.seat === s);
        if (p.allIn) return { call: () => 1, raise: () => 0 };
        // Diante de um aumento, o range de quem já apostou resiste mais.
        const stiff = view.currentBet > 0 && p.bet === view.currentBet ? 0.85 : 1;
        return responseCurve(ranges.get(s), strength, ratio, t[i], skill.foldEquity * stiff);
      });
      let ev = 0, folds = 0;
      const strong = seen > 0.62;
      for (let k = 0; k < count; k++) {
        let callers = 0, best = -1, tied = 1, matched = 0, stayAll = 1;
        for (let o = 0; o < n; o++) {
          const s = force[k * n + o];
          const c = curves[o].call(s);
          stayAll *= 1 - c;
          // Com um adversário o cálculo é exato; com vários, sorteia-se quem continua.
          if (n > 1 && rng.float() > c) continue;
          callers++;
          const p = view.players.find((x) => x.seat === seats[o]);
          matched += Math.min(to - p.bet, p.stack);
          const f = final[k * n + o];
          if (f > best) { best = f; tied = 1; } else if (f === best) tied++;
        }
        folds += stayAll;
        const heroShare = best < mine[k] ? 1 : best === mine[k] ? 1 / (tied + 1) : 0;
        const adjusted = clamp(heroShare + bias, 0, 1);
        let contested = adjusted * (pot + Math.min(put, matched + pot) + matched) - put;
        if (put > matched && n === 1) contested = adjusted * (pot + 2 * matched - call) - matched + 0; // excedente devolvido
        const raised = n === 1 && behindStack > put ? curves[0].raise(force[k * n]) : 0;
        if (raised) {
          const more = Math.min(put * 3, hero.stack);
          const versus = strong ? adjusted * (pot + 2 * more) - more : -put;
          contested = contested * (1 - raised) + versus * raised;
        }
        ev += n === 1 ? stayAll * pot + (1 - stayAll) * contested : callers ? contested : pot;
      }
      ev /= count;
      folds /= count;
      if (!river) ev += (1 - folds) * (seen - 0.45) * 0.12 * pot + implied * 0.35;
      const risk = riskFactor(view, skill, put);
      ev -= (risk - 1) * put * (1 - folds) * (1 - seen);
      let score = ev + traits.aggression * pot;
      if (seen < 0.42) score += (traits.bluff - 1) * 0.045 * pot;
      options.push({ type: view.currentBet > 0 ? 'raise' : 'bet', amount: to, ev, score, foldChance: folds });
    }
  }

  // Armadilha: às vezes esconder a força fora do river.
  const passive = options[0].type === 'check' ? options[0] : options[1];
  if (!river && seen > 0.86 && rng.float() < traits.trap && passive) passive.score += 0.6 * pot;

  return {
    options, equity, win: wins / count, tie: ties / count, finals: finals.map((f) => f / count),
    potOdds, percentile: null, target: null, raiserWidth: null, inPosition: ip, draw, ranges,
  };
}

/** Valores de aposta avaliados. @param {View} view @param {Skill} skill @returns {number[]} */
function candidateSizes(view, skill, pot, call) {
  const { legal, bb } = view;
  const base = view.currentBet;
  const sizes = base > 0
    ? [base * 2.6, skill.sizes.length > 2 ? base * 3.4 : 0]
    : skill.sizes.map((f) => f * pot);
  const out = new Set();
  for (const raw of sizes) {
    if (!raw) continue;
    let to = Math.round(raw / Math.max(1, bb / 10)) * Math.max(1, bb / 10);
    to = clamp(Math.round(to), legal.minTo, legal.maxTo);
    if (to > legal.maxTo * 0.62) to = legal.maxTo; // comprometido: melhor ir all-in
    out.add(to);
  }
  if (legal.maxTo <= (pot + call) * 1.3 + base) out.add(legal.maxTo);
  return [...out];
}

// ---------------------------------------------------------------- escolha

/** Sorteio ponderado pelo valor: diferenças grandes decidem, diferenças pequenas variam. */
function choose(options, view, traits, skill, rng) {
  const scale = Math.max(view.legal.pot, view.bb * 1.5) * skill.temperature;
  const best = Math.max(...options.map((o) => o.score));
  const weights = options.map((o) => Math.exp((o.score - best) / scale));
  let roll = rng.float() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < options.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return options[i];
  }
  return options.find((o) => o.score === best);
}

/**
 * Garante uma ação permitida pelas regras.
 * @param {View} view
 * @returns {{ type: 'fold'|'check'|'call'|'bet'|'raise', amount?: number }}
 */
function legalize(view, pick, rng) {
  const { legal, bb } = view;
  /** @type {{ type: 'check' }|null} */
  const passive = legal.canCheck ? { type: 'check' } : null;
  if (pick.type === 'fold') return passive || { type: 'fold' };
  if (pick.type === 'check') return passive || { type: 'fold' };
  if (pick.type === 'call') return legal.canCall ? { type: 'call' } : passive;
  if (!legal.canBet && !legal.canRaise) return legal.canCall ? { type: 'call' } : passive;
  let amount = Math.round(pick.amount);
  if (amount < legal.maxTo) {
    // Pequena variação para o valor não revelar a força da mão.
    amount = Math.round(amount * (0.96 + rng.float() * 0.08));
    const unit = bb >= 100 ? 10 : bb >= 20 ? 5 : 1;
    amount = Math.round(amount / unit) * unit;
  }
  amount = clamp(amount, legal.minTo, legal.maxTo);
  return { type: legal.canBet ? 'bet' : 'raise', amount };
}

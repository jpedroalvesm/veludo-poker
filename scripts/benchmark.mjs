/**
 * Mede a força dos níveis e estilos em bb/100 mãos.
 *
 * Usa baralhos duplicados: cada baralho é jogado uma vez por rotação dos bots entre os
 * assentos, de modo que todos recebem as mesmas cartas e a sorte quase se anula.
 * Uso: node scripts/benchmark.mjs <grupo[,grupo…]> [baralhos] [semente]
 */
import { availableParallelism } from 'node:os';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { freshDeck } from '../shared/core/cards.js';
import { applyAction, createHand } from '../shared/core/hand.js';
import { firstBlinds } from '../shared/core/positions.js';
import { seededRng, shuffle } from '../shared/core/rng.js';
import { decide } from '../shared/ai/bot.js';
import { LEVELS } from '../shared/ai/profiles.js';
import { observeHand } from '../shared/ai/opponentModel.js';
import { buildView } from '../shared/ai/view.js';

const B = (level, style = 'balanced') => ({ level, style, label: `${level}/${style}` });
const ALL = ['tag', 'lag', 'tightPassive', 'loosePassive', 'balanced', 'unpredictable'];
const TABLES = {
  levels6: [B('easy'), B('medium'), B('hard'), B('expert'), B('medium', 'tag'), B('easy', 'loosePassive')],
  'hu-em': [B('easy'), B('medium')], 'hu-mh': [B('medium'), B('hard')], 'hu-hx': [B('hard'), B('expert')],
  'hu-mx': [B('medium'), B('expert')], 'hu-ex': [B('easy'), B('expert')],
  'hu-xLP': [B('expert'), B('medium', 'loosePassive')], 'hu-xLAG': [B('expert'), B('medium', 'lag')],
  'hu-xTP': [B('expert'), B('medium', 'tightPassive')],
  styles: ALL.map((s) => B('hard', s)), stylesX: ALL.map((s) => B('expert', s)), stylesE: ALL.map((s) => B('easy', s)),
  stylesM: ALL.map((s) => B('medium', s)),
};
// Variações para experimentos: VARIANTS='{"x1":{"base":"expert","adapt":0.3}}' cria os grupos x1-hard, x1-expert…
const variants = JSON.parse(process.env.VARIANTS || '{}');
for (const [name, { base, ...rest }] of Object.entries(variants)) LEVELS[name] = { ...LEVELS[base], ...rest };
for (const name of Object.keys(variants)) for (const rival of ['hard', 'expert', 'medium']) TABLES[`${name}-${rival}`] = [B(name), B(rival)];
const BB = 100, STACK = 100 * BB;

function run({ group, decks, seed }) {
  const bots = TABLES[group], n = bots.length;
  const rng = seededRng(seed);
  const seats = bots.map((_, i) => i), blinds = firstBlinds(0, seats);
  const net = bots.map(() => 0), sq = bots.map(() => 0), recent = bots.map(() => 0);
  const models = {};
  let decisions = 0, showdowns = 0, no = 0;
  const t0 = performance.now();
  for (let d = 0; d < decks; d++) {
    const deck = shuffle(freshDeck(), rng);
    const sum = bots.map(() => 0);
    for (let r = 0; r < n; r++) {
      const botAt = (seat) => (seat + r) % n;
      const { hand } = createHand({
        handNo: ++no, sb: BB / 2, bb: BB, blinds,
        players: seats.map((s) => ({ seat: s, id: `b${botAt(s)}`, stack: STACK })), deck,
      });
      while (hand.toAct !== null) {
        const i = botAt(hand.toAct);
        applyAction(hand, hand.toAct, decide(buildView(hand, hand.toAct, { models, recentNet: recent[i] }), { ...bots[i], seed: i * 97 + 5 }, rng));
        decisions++;
      }
      if (hand.result.showdown.length) showdowns++;
      for (const s of seats) {
        sum[botAt(s)] += hand.result.net[s] / BB;
        recent[botAt(s)] = recent[botAt(s)] * 0.7 + hand.result.net[s];
      }
      observeHand(models, hand);
    }
    sum.forEach((v, i) => { const x = v / n; net[i] += x; sq[i] += x * x; });
  }
  return { net, sq, models, decisions, showdowns, no, decks, ms: performance.now() - t0 };
}

function report(group, parts) {
  const bots = TABLES[group];
  const add = (f) => parts.reduce((s, p) => s + f(p), 0);
  const decks = add((p) => p.decks);
  console.log(`\n${group}: ${add((p) => p.no)} mãos, ${(add((p) => p.ms) / add((p) => p.decisions)).toFixed(2)} ms/decisão, showdown em ${(100 * add((p) => p.showdowns) / add((p) => p.no)).toFixed(0)}%`);
  bots.forEach((b, i) => {
    const mean = add((p) => p.net[i]) / decks;
    const se = Math.sqrt((add((p) => p.sq[i]) / decks - mean ** 2) / decks);
    const m = (k) => add((p) => p.models[`b${i}`][k]);
    const pc = (a, c) => `${Math.round((100 * m(a)) / Math.max(1, m(c)))}`.padStart(3);
    console.log(`${b.label.padEnd(22)}${(mean * 100).toFixed(1).padStart(7)} ±${(se * 100).toFixed(1).padStart(5)}  VPIP${pc('vpip', 'hands')} PFR${pc('pfr', 'hands')} 3B${pc('threeBet', 'threeBetChance')} AF ${(m('aggressive') / Math.max(1, m('passive'))).toFixed(1)} F2B${pc('foldedToBet', 'facedBet')} WTSD${pc('showdowns', 'sawFlop')} RB${pc('riverBluffs', 'riverShown')}`);
  });
}

if (isMainThread) {
  const groups = (process.argv[2] || 'levels6').split(',');
  const decks = Number(process.argv[3] || 800), seed = Number(process.argv[4] || 1);
  const threads = Math.max(1, availableParallelism());
  const jobs = groups.flatMap((group) => Array.from({ length: threads }, (_, i) => ({ group, decks: Math.ceil(decks / threads), seed: seed * 1000 + i })));
  const results = {};
  const next = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const out = await new Promise((ok, fail) => new Worker(new URL(import.meta.url), { workerData: job }).on('message', ok).on('error', fail));
      (results[job.group] ??= []).push(out);
    }
  };
  await Promise.all(Array.from({ length: threads }, next));
  for (const g of groups) report(g, results[g]);
} else parentPort.postMessage(run(workerData));

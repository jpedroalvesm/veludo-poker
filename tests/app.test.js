/** Aplicativo: armazenamento, estatísticas, histórico, treinador, lições e partidas completas sem interface. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { decide } from '../shared/ai/bot.js';
import { bestFive, categoryOf, evaluate } from '../shared/core/evaluator.js';
import { applyAction } from '../shared/core/hand.js';
import { seededRng } from '../shared/core/rng.js';
import { HUMAN_ID, createSession, human } from '../shared/game/session.js';
import { App, DEFAULT_SETTINGS, STARTING_BANKROLL } from '../client/js/state/app.js';
import { GameController } from '../client/js/state/gameController.js';
import { chipFlow, combine, indicators } from '../client/js/stats/stats.js';
import { LocalStorage } from '../client/js/storage/storage.js';
import { advise, review } from '../client/js/training/coach.js';
import { GUIDED, dealSeven, guidedHand, positionQuestions, potOddsSpot, potsFor, sidePotSpot, whoWins } from '../client/js/training/lessons.js';
import { buildView } from '../shared/ai/view.js';
import { play, setup } from './helpers.js';

/** Imita localStorage, com cota opcional. */
class FakeStorage {
  constructor(quota = Infinity) { this.map = new Map(); this.quota = quota; }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.get(k) ?? null; }
  removeItem(k) { this.map.delete(k); }
  setItem(k, v) {
    const used = [...this.map].reduce((n, [a, b]) => n + (a === k ? 0 : a.length + b.length), 0);
    if (used + k.length + v.length > this.quota) throw new DOMException('cheio', 'QuotaExceededError');
    this.map.set(k, v);
  }
}

/** Mesa sem tela: o "jogador" decide com um bot rápido. */
const headless = (app, session, level = 'easy', style = 'loosePassive') => {
  const rng = seededRng(session.seed % 1000);
  const ui = {
    asked: 0, records: [], sync() {}, async play() {}, thinking() {}, cancelAsk() {}, advice() {}, reviewed() {}, async summary() {},
    async ask({ view }) { ui.asked++; return decide(view, { style, level, seed: 3 }, rng); },
    async askRebuy() { return ui.rebuy ?? null; }, finished(r) { ui.records.push(r); },
  };
  const controller = new GameController(app, session, ui);
  controller.rng = seededRng(session.seed % 9973); // baralhos repetíveis
  // Sem esperas reais, mas cedendo a vez para temporizadores e respeitando pausa e encerramento.
  controller.wait = async () => { await new Promise(setImmediate); await GameController.prototype.wait.call(controller, 0); };
  return { ui, controller };
};
const newSession = (app, mode, n, extra = {}, seed = 5) => {
  const stack = extra.stack ?? 1000;
  const session = createSession({ mode, sb: 50, bb: 100, stack, buyIn: mode === 'tournament' ? 1000 : stack, pace: 'hyper', antes: true, rising: true, clock: 0, ...extra },
    Array.from({ length: n }, (_, i) => (i ? { id: `b${i}`, kind: 'bot', name: `Bot ${i}`, avatar: 'x', style: ['tag', 'lag', 'balanced', 'loosePassive'][i % 4], level: 'easy' } : { id: HUMAN_ID, kind: 'human', name: 'Você', avatar: 'j1' })), seededRng(seed));
  app.openSession(session);
  return session;
};
const freshApp = (backend = new FakeStorage()) => new App(new LocalStorage(backend));

// ------------------------------------------------------------------ armazenamento

test('o progresso sobrevive a fechar e abrir o jogo', () => {
  const backend = new FakeStorage();
  const a = freshApp(backend);
  a.configure({ felt: 'bordo', bb: 200 });
  a.updateProfile({ name: 'Ana', bankroll: 1234 });
  newSession(a, 'training', 3);
  const b = freshApp(backend);
  assert.equal(b.settings.felt, 'bordo');
  assert.equal(b.settings.speed, DEFAULT_SETTINGS.speed);
  assert.equal(b.profile.name, 'Ana');
  assert.equal(b.profile.bankroll, 1234);
  assert.equal(b.openSessions().length, 1);
});

test('dado corrompido é preservado e o jogo abre com o padrão', () => {
  const backend = new FakeStorage();
  backend.setItem('veludo.profile', '{quebrado');
  const app = freshApp(backend);
  assert.equal(app.profile.bankroll, STARTING_BANKROLL);
  assert.equal(backend.getItem('veludo.profile.corrompido'), '{quebrado');
  assert.equal(app.pendingProblems.length, 1);
});

test('sem armazenamento o jogo funciona em memória; com cota cheia, avisa', () => {
  const app = freshApp(null);
  app.updateProfile({ name: 'Leo' });
  assert.equal(app.storage.persistent, false);
  assert.equal(app.storage.get('profile', null) === null, false);
  const small = freshApp(new FakeStorage(400));
  const seen = [];
  small.on('problem', (m) => seen.push(m));
  small.storage.set('hands', 'x'.repeat(900));
  assert.match(seen[0], /espaço/);
});

test('cópia de segurança vai e volta; texto inválido não apaga nada', () => {
  const a = freshApp();
  a.updateProfile({ name: 'Rui', bankroll: 777 });
  const text = a.storage.exportAll();
  const b = freshApp();
  b.importBackup(text);
  assert.equal(b.profile.name, 'Rui');
  assert.equal(b.profile.bankroll, 777);
  for (const bad of ['oi', '{}', '{"app":"outro","format":1,"data":{}}', '{"app":"veludo-poker","format":1,"data":null}']) assert.throws(() => b.importBackup(bad), /cópia válida/);
  assert.equal(b.profile.name, 'Rui');
});

// ------------------------------------------------------------------ partidas completas

test('partidas inteiras: saldo, histórico e estatísticas fecham entre si', async () => {
  const app = freshApp();
  for (const [mode, n, seed] of /** @type {const} */ ([['cash', 6, 1], ['cash', 3, 2], ['headsup', 2, 3], ['headsup', 2, 4], ['tournament', 6, 5], ['tournament', 9, 6], ['cash', 9, 7]])) {
    const before = app.profile.bankroll;
    const session = newSession(app, mode, n, {}, seed);
    assert.equal(app.profile.bankroll, before - 1000);
    const { ui, controller } = headless(app, session);
    if (mode === 'cash') setTimeout(() => controller.quit(), 40);
    await controller.run();
    assert.equal(ui.records.length, 1, 'cada partida gera um único resultado');
    assert.equal(app.profile.bankroll - before, ui.records[0].net, 'o saldo muda exatamente pelo resultado');
    assert.equal(app.openSessions().length, 0);
  }
  const totals = combine(app.stats, ['cash', 'tournament', 'headsup']);
  const n = indicators(totals);
  assert.equal(totals.model.hands, app.hands.length);
  assert.equal(totals.won, app.hands.filter((h) => Object.keys(Object.assign({}, ...h.pots.map((p) => p.shares))).includes(String(h.me))).length);
  assert.ok(n.vpip >= n.pfr && n.vpip <= 1);
  const flow = Object.values(totals.styles).reduce((s, x) => s + x.netBb, 0);
  assert.ok(Math.abs(flow - totals.netBb) < 1e-6, 'o resultado por perfil soma o resultado total');
  const byPosition = Object.values(totals.positions).reduce((s, x) => s + x.netBb, 0);
  assert.ok(Math.abs(byPosition - totals.netBb) < 1e-6);
  assert.equal(app.stats.curve.at(-1).v, app.balance());
  assert.equal(Object.values(app.stats.sessions).reduce((s, x) => s + x.profit, 0), app.sessions.reduce((s, x) => s + x.net, 0));
});

test('pausar, fechar e retomar no meio da mão não muda fichas nem cartas', async () => {
  const backend = new FakeStorage();
  const app = freshApp(backend);
  const session = newSession(app, 'cash', 5, { stack: 5000 });
  const first = headless(app, session);
  first.ui.ask = () => { first.controller.stop(); return Promise.resolve({ type: 'fold' }); };
  await first.controller.run();
  const again = freshApp(backend);
  const saved = again.openSessions()[0];
  assert.deepEqual(saved.hand, session.hand, 'a mão volta idêntica');
  assert.equal(saved.hand.toAct, 0, 'a vez continua do jogador');
  assert.equal(again.balance(), app.balance());
  const second = headless(again, saved);
  setTimeout(() => second.controller.quit(), 30);
  await second.controller.run();
  assert.equal(again.profile.bankroll, STARTING_BANKROLL + second.ui.records[0].net);
});

test('encerrar enquanto o resultado da mão ainda é mostrado contabiliza a mão', async () => {
  const app = freshApp();
  const session = newSession(app, 'cash', 2, { stack: 3000 });
  const { ui, controller } = headless(app, session);
  ui.play = async () => { if (session.hand.phase === 'complete') controller.quit(); };
  await controller.run();
  assert.equal(ui.records[0].hands, 1);
  assert.equal(app.hands.length, 1);
  assert.equal(ui.records[0].net, app.hands[0].net);
});

test('sem fichas no cash: recompra debita o saldo, recusa encerra a partida', async () => {
  for (const amount of [1000, null]) {
    const app = freshApp();
    const session = newSession(app, 'cash', 3, {}, 9);
    const { ui, controller } = headless(app, session);
    let offers = 0;
    ui.ask = async ({ view }) => (view.legal.canRaise || view.legal.canBet ? { type: view.legal.canBet ? 'bet' : 'raise', amount: view.legal.maxTo } : { type: view.legal.canCheck ? 'check' : 'call' });
    ui.askRebuy = async () => (offers++ ? null : amount);
    await controller.run();
    assert.equal(human(session).rebuys, amount ? 1 : 0);
    assert.equal(ui.records[0].invested, amount ? 2000 : 1000);
    assert.equal(app.profile.bankroll, STARTING_BANKROLL + ui.records[0].net);
  }
});

test('sair no meio da mão registra na curva as fichas deixadas no pote', async () => {
  const app = freshApp();
  const session = newSession(app, 'cash', 3, { stack: 5000 });
  const { ui, controller } = headless(app, session);
  ui.ask = async ({ view }) => {
    if (view.actions.some((a) => a.seat === view.seat)) controller.quit();
    return { type: view.legal.canCheck ? 'check' : 'call' };
  };
  await controller.run();
  assert.ok(ui.records[0].net < 0);
  assert.equal(app.stats.curve.at(-1).v, app.balance());
  assert.equal(app.profile.bankroll, STARTING_BANKROLL + ui.records[0].net);
});

test('abandonar uma partida salva pelo menu devolve só o que é do jogador', () => {
  const app = freshApp();
  const session = newSession(app, 'cash', 4);
  app.abandon(session);
  assert.equal(app.profile.bankroll, STARTING_BANKROLL);
  assert.equal(app.sessions.length, 0, 'mesa sem mãos não entra no histórico');
});

test('recarga completa o saldo e não ultrapassa o valor inicial', () => {
  const app = freshApp();
  assert.equal(app.refill(), 0);
  app.updateProfile({ bankroll: 300 });
  assert.equal(app.refill(), STARTING_BANKROLL - 300);
  assert.equal(app.stats.curve.at(-1).k, 'refill');
});

// ------------------------------------------------------------------ indicadores

test('VPIP, PFR, 3-bet e agressão seguem as definições usuais', async () => {
  const { recordHand, emptyStats } = await import('../client/js/stats/stats.js');
  const stats = emptyStats();
  const seats = [{ style: undefined }, { style: 'tag' }, { style: 'lag' }];
  const record = (moves, holes, board) => {
    const { hand } = setup({ stacks: [10000, 10000, 10000], button: 0, holes, board });
    hand.players[0].id = HUMAN_ID;
    play(hand, moves);
    assert.equal(hand.phase, 'complete');
    recordHand(stats, /** @type {any} */ ({ mode: 'cash', hand, seats }));
    return hand;
  };
  // 1: abre com raise, aposta o flop e leva. VPIP e PFR; uma aposta agressiva.
  record([[0, 'raise', 300], [1, 'fold'], [2, 'call'], [2, 'check'], [0, 'bet', 400], [2, 'fold']]);
  // 2: desiste antes do flop.
  record([[0, 'fold'], [1, 'call'], [2, 'check'], [1, 'check'], [2, 'check'], [1, 'check'], [2, 'check'], [1, 'check'], [2, 'check']]);
  // 3: só paga e perde no showdown.
  record([[0, 'call'], [1, 'fold'], [2, 'check'], [2, 'bet', 200], [0, 'call'], [2, 'check'], [0, 'check'], [2, 'check'], [0, 'check']], { 0: '7c 2d', 2: 'As Ah' }, 'Kd 9s 5h 4c Jd');
  const n = indicators(stats.modes.cash);
  assert.equal(n.hands, 3);
  assert.equal(n.vpip, 2 / 3);
  assert.equal(n.pfr, 1 / 3);
  assert.equal(n.aggression, 1);
  assert.equal(n.winRate, 1 / 3);
  assert.equal(n.fold, 1 / 3);
  assert.equal(n.showdownWin, 0);
});

test('pagar o próprio big blind sem aposta adicional não conta como VPIP', async () => {
  const { recordHand, emptyStats } = await import('../client/js/stats/stats.js');
  const stats = emptyStats();
  const { hand } = setup({ stacks: [10000, 10000, 10000], button: 1, holes: {} });
  hand.players[0].id = HUMAN_ID; // assento 0 é o big blind
  play(hand, [[1, 'call'], [2, 'call'], [0, 'check'], [2, 'check'], [0, 'check'], [1, 'check'], [2, 'check'], [0, 'check'], [1, 'check'], [2, 'check'], [0, 'check'], [1, 'check']]);
  recordHand(stats, /** @type {any} */ ({ mode: 'cash', hand, seats: [{}, { style: 'tag' }, { style: 'lag' }] }));
  assert.equal(indicators(stats.modes.cash).vpip, 0);
});

test('o fluxo de fichas entre jogadores soma o resultado da mão, com side pots', () => {
  const { hand } = setup({ stacks: [1000, 3000, 5000], button: 0, holes: { 0: 'As Ah', 1: 'Ks Kh', 2: 'Qs Qh' }, board: '2c 7d 9s 3h 4c' });
  play(hand, [[0, 'raise', 1000], [1, 'raise', 3000], [2, 'call']]);
  for (const p of hand.players) {
    const flow = chipFlow(hand, p.seat);
    assert.ok(Math.abs(Object.values(flow).reduce((a, b) => a + b, 0) - hand.result.net[p.seat]) < 1e-6);
  }
  assert.equal(chipFlow(hand, 0)[2], 1000);
});

test('o histórico nunca revela cartas que o adversário não mostrou', async () => {
  const app = freshApp();
  const session = newSession(app, 'training', 5, { stack: 8000 });
  const { ui, controller } = headless(app, session);
  ui.rebuy = 8000;
  let checked = 0;
  ui.summary = async () => {
    const saved = app.hands.at(-1), { hand } = session;
    for (const p of saved.players) {
      const shown = p.seat === saved.me || (!hand.players.find((x) => x.seat === p.seat).folded && (hand.revealed || hand.result.showdown.some((s) => s.seat === p.seat && s.shown)));
      assert.equal(p.hole !== null, shown);
      checked++;
    }
    if (app.hands.length > 25) controller.quit();
  };
  await controller.run();
  assert.ok(checked > 60);
});

// ------------------------------------------------------------------ treinador e lições

test('o treinador reconhece decisões óbvias', () => {
  const { hand } = setup({ stacks: [10000, 10000], button: 0, holes: { 0: '7c 2d', 1: 'As Ah' }, board: 'Ks Qh Js 9s 4s' });
  play(hand, [[0, 'call'], [1, 'check'], [1, 'bet', 5000]]);
  const view = buildView(hand, 0);
  assert.equal(advise(view).best.type, 'fold');
  assert.equal(review(view, { type: 'fold' }).grade, 'best');
  assert.equal(review(view, { type: 'call' }).grade, 'mistake');
  const strong = setup({ stacks: [10000, 10000], button: 0, holes: { 0: 'As Ks', 1: '7h 7d' }, board: 'Qs Js Ts 2d 3c' }).hand;
  play(strong, [[0, 'call'], [1, 'check'], [1, 'bet', 200]]);
  assert.notEqual(advise(buildView(strong, 0)).best.type, 'fold');
  assert.equal(review(buildView(strong, 0), { type: 'fold' }).grade, 'mistake');
});

test('a mão guiada do tutorial segue o roteiro e termina como o texto diz', () => {
  const hand = guidedHand();
  for (const step of GUIDED.steps) {
    for (const [seat, type, amount] of step.before) applyAction(hand, seat, /** @type {any} */ ({ type, amount }));
    assert.equal(hand.toAct, 0);
    applyAction(hand, 0, /** @type {any} */ ({ type: step.play[0], amount: step.play[1] }));
  }
  assert.equal(hand.phase, 'complete');
  assert.ok(hand.result.net[0] > 0);
  const [mine, his] = [0, 3].map((s) => evaluate([...hand.players[s].hole, ...hand.board]));
  assert.equal(categoryOf(mine), 2);
  assert.equal(categoryOf(his), 2);
  assert.ok(mine > his, 'o kicker decide');
});

test('exercícios das lições têm resposta única e correta', () => {
  const rng = seededRng(4);
  for (let i = 0; i < 60; i++) {
    const seven = dealSeven(rng);
    assert.equal(evaluate(bestFive([...seven.hole, ...seven.board])), seven.score);
    const duel = whoWins(rng);
    assert.equal(duel.answer, duel.scores[0] === duel.scores[1] ? 'empate' : duel.scores[0] > duel.scores[1] ? 'a' : 'b');
    const odds = potOddsSpot(rng);
    assert.equal(odds.unseen, 46);
    assert.equal(odds.call, odds.outs / 46 > odds.bet / (odds.pot + 2 * odds.bet));
    const side = sidePotSpot(rng);
    assert.equal(new Set(side.options).size, 3);
    assert.ok(side.options.includes(side.answer));
  }
  assert.deepEqual(potsFor([600, 1500, 2400]).map((p) => p.amount), [1800, 1800]);
  const q = positionQuestions(4).map((x) => x.seat);
  assert.deepEqual(q, [5, 0, 1, 5, 4]);
});

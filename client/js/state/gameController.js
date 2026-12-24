/**
 * Conduz uma partida: distribui, pede ações, consulta a IA, registra resultados e salva a cada passo.
 * Não conhece o DOM; conversa com a mesa por uma interface (`TableUI`).
 *
 * @typedef {{
 *   sync: () => void,
 *   play: (events: import('../../../shared/core/hand.js').HandEvent[]) => Promise<void>,
 *   thinking: (seat: number, ms: number) => void,
 *   ask: (request: { view: import('../../../shared/ai/view.js').View, clock: number }) => Promise<import('../../../shared/core/rules.js').Action>,
 *   cancelAsk: () => void,
 *   advice: (advice: ReturnType<typeof import('../training/coach.js').advise>|null) => void,
 *   reviewed: (review: import('../training/coach.js').Review) => void,
 *   summary: (info: { eliminated: any[], rebought: any[] }) => Promise<void>,
 *   askRebuy: () => Promise<number|null>,
 *   finished: (record: import('../stats/history.js').SessionRecord) => void
 * }} TableUI
 */
import { decide } from '../../../shared/ai/bot.js';
import { observeHand } from '../../../shared/ai/opponentModel.js';
import { sessionView } from '../../../shared/ai/view.js';
import { secureRng } from '../../../shared/core/rng.js';
import { act, activeSeats, human, leave, rebuy, settleHand, startHand } from '../../../shared/game/session.js';
import { advise, review } from '../training/coach.js';
import { SPEEDS } from './app.js';

class Stopped extends Error {}

export class GameController {
  /** @param {import('./app.js').App} app @param {import('../../../shared/game/session.js').Session} session @param {TableUI} ui */
  constructor(app, session, ui) {
    this.app = app;
    this.session = session;
    this.ui = ui;
    this.rng = secureRng();
    this.stopped = false;
    this.paused = false;
    this.skipping = false; // acelera até o fim da mão depois que o jogador desiste
    this.resume = [];
    this.clockStart = performance.now();
  }

  get pace() {
    return this.skipping ? 0.12 : SPEEDS[this.app.settings.speed].factor;
  }

  /** Avançar a mão depois de desistir: possível porque os adversários são bots. */
  get canSkip() { return !this.skipping; }

  get coaching() {
    return this.session.mode === 'training' || this.app.settings.hints;
  }

  // ------------------------------------------------ controle de tempo

  pause() {
    if (this.paused) return;
    this.paused = true;
    this.tick();
    this.app.save(this.session);
  }

  unpause() {
    if (!this.paused) return;
    this.paused = false;
    this.clockStart = performance.now();
    this.resume.splice(0).forEach((go) => go());
  }

  /** Espera respeitando pausa e encerramento. @param {number} ms */
  async wait(ms) {
    let left = ms;
    while (left > 0 || this.paused) {
      if (this.stopped) throw new Stopped();
      if (this.paused) { await new Promise((go) => this.resume.push(go)); continue; }
      const step = Math.min(left, 60);
      await new Promise((go) => setTimeout(go, step));
      if (!this.paused) left -= this.skipping ? step * 6 : step;
    }
    if (this.stopped) throw new Stopped();
  }

  /** Contabiliza o tempo jogado. */
  tick() {
    const now = performance.now();
    this.session.playedMs += Math.round(now - this.clockStart);
    this.clockStart = now;
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    if (!this.paused) this.tick();
    this.paused = false;
    this.resume.splice(0).forEach((go) => go());
    this.ui.cancelAsk();
    if (this.session.status === 'playing') this.app.save(this.session);
  }

  // ------------------------------------------------ ciclo da partida

  async run() {
    try {
      this.ui.sync();
      while (this.session.status === 'playing') await this.playHand();
      this.conclude();
    } catch (error) {
      if (!(error instanceof Stopped)) throw error;
    }
  }

  async playHand() {
    const { session } = this;
    if (!session.hand || session.hand.phase === 'complete') {
      if (this.unsettled) return this.endHand();
      if (!(await this.ensureChips())) return;
      this.skipping = false;
      const events = startHand(session, this.rng);
      this.app.save(session);
      await this.play(events);
    }
    while (session.hand.toAct !== null) await this.turn();
    await this.endHand();
  }

  async play(events) {
    await this.ui.play(events);
    await this.wait(0);
  }

  async turn() {
    const { session } = this;
    const seatNo = session.hand.toAct;
    const seat = session.seats[seatNo];
    const view = sessionView(session, seatNo);
    let action;
    if (seat.kind === 'human') action = await this.humanTurn(view);
    else {
      action = decide(view, { style: seat.style, level: seat.level, seed: session.seed + seatNo * 7919 }, this.rng);
      const ms = this.thinkTime(view);
      this.ui.thinking(seatNo, ms * this.pace);
      await this.wait(ms * this.pace);
    }
    const events = act(session, seatNo, action);
    if (seat.kind === 'human') {
      this.ui.advice(null);
      if (this.coaching) this.grade(view, events.find((e) => e.t === 'action'));
    }
    this.app.save(session);
    await this.play(events);
  }

  /** Tempo de reflexão: depende só do que é público, para não entregar a força da mão. */
  thinkTime(view) {
    const pressure = view.legal.toCall > 0 ? Math.min(1, view.legal.toCall / Math.max(1, view.legal.pot)) : 0;
    const street = view.board.length ? 250 : 0;
    return 520 + street + pressure * 900 + this.rng.float() * 700;
  }

  async humanTurn(view) {
    if (this.coaching) {
      setTimeout(() => {
        if (!this.stopped && this.session.hand?.toAct === view.seat) this.ui.advice(advise(view));
      }, 30);
    }
    const action = await this.ui.ask({ view, clock: this.session.config.clock });
    if (this.stopped) throw new Stopped();
    await this.wait(0);
    return action;
  }

  grade(view, played) {
    const result = review(view, { type: played.type, amount: played.to });
    this.session.decisions.push(result);
    if (this.session.decisions.length > 400) this.session.decisions.shift();
    this.ui.reviewed(result);
  }

  async endHand() {
    const info = this.settle();
    this.skipping = false;
    await this.ui.summary(info);
    await this.wait(900 * this.pace);
  }

  /** Fecha a mão: aprende com ela, atualiza stacks, estatísticas e histórico. */
  settle() {
    const { session } = this;
    if (!this.paused) this.tick();
    observeHand(session.models, session.hand);
    const info = settleHand(session);
    session.settledHand = session.hand.handNo;
    this.app.finishHand(session);
    return info;
  }

  /** Mão encerrada no motor, mas ainda sendo mostrada na mesa. */
  get unsettled() {
    const { hand, settledHand } = this.session;
    return Boolean(hand) && hand.phase === 'complete' && settledHand !== hand.handNo;
  }

  /** Sem fichas entre mãos: oferece recompra ou encerra. */
  async ensureChips() {
    const { session } = this;
    const me = human(session);
    if (me.stack > 0) return true;
    const amount = await this.ui.askRebuy();
    if (this.stopped) throw new Stopped();
    if (!amount) {
      leave(session);
      return false;
    }
    this.buy(amount);
    return true;
  }

  /** Recompra entre mãos. @param {number} amount */
  buy(amount) {
    const { session } = this;
    const me = human(session);
    if (session.mode !== 'training') {
      if (amount > this.app.profile.bankroll) throw new Error('Saldo de fichas insuficiente.');
      rebuy(session, me.seat, amount);
      this.app.spend(amount);
    } else rebuy(session, me.seat, amount);
    this.app.save(session);
    this.ui.sync();
  }

  /** O jogador pediu para sair e encerrar a partida. */
  quit() {
    if (this.unsettled) this.settle();
    if (this.session.status === 'playing') leave(this.session);
    this.stop();
    this.conclude();
  }

  conclude() {
    if (this.concluded) return;
    this.concluded = true;
    const record = this.app.closeSession(this.session);
    this.ui.finished(record);
  }

  get opponentsLeft() {
    return activeSeats(this.session).length - 1;
  }
}

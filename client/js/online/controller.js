/**
 * Conduz a mesa online no navegador: recebe do servidor o estado e os lances já filtrados, em ordem, e os entrega à
 * mesa para mostrar. Ocupa o lugar do GameController do modo Solo, mas não embaralha, não decide e não paga nada.
 */
import { sessionView } from '../../../shared/ai/view.js';
import { CALL } from '../../../shared/online/protocol.js';
import { SPEEDS } from '../state/app.js';
import { advise, review } from '../training/coach.js';
import { toast } from '../ui/components.js';

class Stopped extends Error {}

/** Identificador único da jogada: se a mensagem se repetir, o servidor a reconhece. */
const intentId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');

export class OnlineController {
  /** @param {import('./connection.js').Online} online @param {any} session cópia local do estado visível @param {any} ui */
  constructor(online, session, ui) {
    this.online = online;
    this.session = session;
    this.ui = ui;
    /** @type {any[]} */
    this.queue = [];
    this.v = -1;
    /** @type {any} */
    this.turn = null;
    /** Vez para a qual os botões estão abertos. @type {number|null} */
    this.asking = null;
    this.stopped = false;
    this.paused = false;
    this.skipping = false;
    this.canSkip = false;
    /** Desperta a fila quando chega novidade. @type {(() => void)|undefined} */
    this.wake = undefined;
    /** Avaliações do treinamento. @type {any[]} */
    this.decisions = [];
  }

  /** O ritmo é o da sala; quem ficou para trás acelera até alcançar os demais. */
  get pace() {
    const base = SPEEDS[this.online.room?.config.speed ?? 'normal'].factor;
    return base * (this.queue.length > 2 ? 0.15 : this.queue.length ? 0.5 : 1);
  }

  /** Dicas só no treinamento online: nos outros modos seriam vantagem indevida. */
  get coaching() { return this.session.mode === 'training'; }

  /** @param {number} ms */
  async wait(ms) {
    const end = performance.now() + ms;
    for (let left = ms; left > 0 && !this.stopped && !document.hidden; left = end - performance.now()) await new Promise((go) => setTimeout(go, Math.min(left, 60)));
    if (this.stopped) throw new Stopped();
  }

  async run() {
    this.offs = [this.online.on('game', (u) => this.push(u)), this.online.on('finish', (record) => this.push({ finish: record }))];
    if (this.online.game) this.push(this.online.game);
    try {
      while (!this.stopped) await this.apply(await this.next());
    } catch (error) {
      if (!(error instanceof Stopped)) throw error;
    }
  }

  /** @param {any} update */
  push(update) {
    if (!update.finish && !update.events) this.queue = this.queue.filter((u) => u.finish); // um estado completo substitui o que estava na fila
    this.queue.push(update);
    this.wake?.();
  }

  async next() {
    while (!this.queue.length) {
      if (this.stopped) throw new Stopped();
      await new Promise((/** @type {(value?: any) => void} */ go) => { this.wake = go; });
    }
    return this.queue.shift();
  }

  stop() {
    if (this.stopped) return;
    this.stopped = true;
    this.offs?.forEach((off) => off());
    this.wake?.();
    this.closeAsk();
  }

  closeAsk() {
    if (this.asking === null) return;
    this.asking = null;
    this.ui.cancelAsk();
  }

  /** @param {any} u */
  async apply(u) {
    if (u.finish) {
      this.closeAsk();
      this.ui.finished(u.finish);
      return;
    }
    const complete = !u.events;
    if (!complete && u.v <= this.v) return; // já contida em um estado completo
    const jump = complete || document.hidden || this.queue.length > 5 || (this.v >= 0 && u.v !== this.v + 1);
    this.v = u.v;
    this.turn = u.turn && { ...u.turn, endsAt: u.at + u.turn.left };
    if (jump || u.events.length || this.asking !== this.turn?.id) this.closeAsk();
    Object.assign(this.session, u.session);
    const reshaped = this.ui.adopt(u);
    const starting = u.events?.some((e) => e.t === 'hand-start');
    if (jump || (reshaped && !starting)) this.ui.sync();
    else if (u.events.length) await this.ui.play(u.events);
    else this.ui.refresh();
    if (this.stopped) throw new Stopped();
    if (!this.queue.length) this.openTurn();
  }

  openTurn() {
    const { turn, session, ui } = this;
    if (!turn || !session.hand || session.hand.toAct === null) return ui.rest();
    if (this.asking === turn.id) return;
    const left = Math.max(400, turn.endsAt - performance.now());
    if (turn.seat !== ui.mySeat || !turn.clock) {
      ui.watch(turn, left);
      return ui.rest();
    }
    this.asking = turn.id;
    const view = sessionView(session, turn.seat);
    if (this.coaching) setTimeout(() => { if (this.asking === turn.id) ui.advice(advise(view)); }, 30);
    ui.ask({ view, clock: turn.clock / 1000, left: Math.min(left, turn.clock), remote: true }).then((action) => {
      if (this.asking !== turn.id || this.stopped) return;
      this.asking = null;
      ui.advice(null);
      if (action) this.send(view, turn, action);
    }, (error) => { if (!(error instanceof Stopped)) throw error; });
  }

  /** Envia a intenção; quem valida e aplica é o servidor. */
  async send(view, turn, action) {
    this.ui.sending();
    try {
      await this.online.request(CALL.action, { id: intentId(), turn: turn.id, type: action.type, amount: action.amount }, { tries: 3, timeout: 4000 });
      if (this.coaching) this.grade(view, action);
    } catch (error) {
      if (this.stopped) return;
      toast(error.message);
      if (error.code !== 'OFFLINE') this.resync();
    }
  }

  /** Pede o estado atual ao servidor. */
  async resync() {
    try {
      const { game } = await this.online.request(CALL.sync, {}, { tries: 2 });
      if (game) this.push({ ...game, at: performance.now() });
    } catch { /* a reconexão traz o estado completo */ }
  }

  grade(view, action) {
    const result = review(view, action);
    this.decisions.push(result);
    if (!this.stopped) this.ui.reviewed(result);
  }

  /** A aba voltou a ser vista: mostra direto a situação atual. */
  catchUp() {
    if (this.online.game) this.push(this.online.game);
  }
}

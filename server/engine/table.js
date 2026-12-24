/**
 * Mesa autoritativa: a única versão real de uma partida online.
 * Embaralha, distribui, cronometra, valida cada ação, joga pelos bots e conduz a sequência de mãos.
 * Não conhece a rede: avisa a sala por `hooks` e recebe intenções já ligadas a um jogador autenticado.
 *
 * @typedef {{ id: string, name: string, avatar: string }} Person
 * @typedef {{
 *   push: (events: any[]) => void, settled: () => void, finished: (reason: string) => void,
 *   note: (text: string) => void, away: (playerId: string, away: boolean) => void
 * }} Hooks
 */
import { decide } from '../../shared/ai/bot.js';
import { observeHand } from '../../shared/ai/opponentModel.js';
import { sessionView } from '../../shared/ai/view.js';
import { legalActions } from '../../shared/core/rules.js';
import { act, activeSeats, closeOnline, createSession, emptySeat, isKnockout, maxStack, rebuy, settleHand, startHand, takeSeat, voidHand, withdraw } from '../../shared/game/session.js';
import { UserError } from '../utils/errors.js';
import { cryptoRng } from '../utils/random.js';
import { SPEED_FACTOR, presentationMs, thinkMs } from './pacing.js';

/** Folga para o atraso da rede depois que o relógio do jogador zera na tela dele. */
const GRACE = 700;
/** Ação automática de quem está ausente: rápida, mas visível. */
const AUTO_DELAY = 650;
/** Sem conexão por mais que isso, não recebe cartas na próxima mão do cash game. */
const SIT_OUT_AFTER = 6000;
/** Decisões perdidas em sequência até alguém conectado ser considerado ausente. */
const MISSES = 2;

export class Table {
  /**
   * @param {import('../../shared/game/session.js').Session} session
   * @param {{ hooks: Hooks, speed?: string, seats?: number, scale?: number, rng?: import('../../shared/core/rng.js').Rng, banked?: any[] }} options
   *   `scale` encurta todas as esperas (usado nos testes); `banked` são as fichas de quem saiu do cash game
   */
  constructor(session, { hooks, speed = 'normal', seats = session.seats.length, scale = 1, rng = cryptoRng(), banked = [] }) {
    this.session = session;
    this.hooks = hooks;
    this.pace = SPEED_FACTOR[speed] * scale;
    this.scale = scale;
    this.rng = rng;
    this.maxSeats = seats;
    this.version = 0;
    this.turnCount = 0;
    /** @type {{ id: number, seat: number, clock: number, endsAt: number }|null} */
    this.turn = null;
    /** Próximo passo agendado. @type {{ run: () => void, ms: number, timer: NodeJS.Timeout|null }|null} */
    this.next = null;
    this.paused = false;
    this.waiting = false;
    this.closing = false;
    this.done = false;
    /** @type {Map<string, { online: boolean, since: number, away: boolean, misses: number, leaving: boolean, rebuy: boolean, seen: Set<string> }>} */
    this.people = new Map();
    /** Quem espera um lugar. @type {Map<string, Person>} */
    this.queue = new Map();
    /** Fichas de quem saiu do cash game nesta partida: voltam com a pessoa. @type {Map<string, Person & { stack: number, invested: number, rebuys: number }>} */
    this.bank = new Map(banked.map((b) => [b.id, b]));
    for (const seat of session.seats) if (seat.kind === 'human' && seat.id) this.track(seat.id);
  }

  /**
   * @param {import('../../shared/game/session.js').SessionConfig} config
   * @param {any[]} players @param {ConstructorParameters<typeof Table>[1]} options
   */
  static create(config, players, options) {
    const session = createSession(config, players, options.rng ?? cryptoRng());
    session.online = true;
    return new Table(session, options);
  }

  // ------------------------------------------------ consulta

  /** @param {string} playerId */
  seatOf(playerId) { return this.session.seats.find((s) => s.id === playerId && s.status !== 'empty'); }

  /** Estado do turno para o cliente, em tempo restante (relógios de computadores diferentes não batem). */
  turnInfo() {
    if (!this.turn) return null;
    const { id, seat, clock, endsAt } = this.turn;
    return { id, seat, clock, left: Math.max(0, endsAt - Date.now()) };
  }

  /** @param {string} playerId */
  track(playerId) {
    let person = this.people.get(playerId);
    if (!person) this.people.set(playerId, person = { online: true, since: Date.now(), away: false, misses: 0, leaving: false, rebuy: false, seen: new Set() });
    return person;
  }

  get midHand() { return Boolean(this.session.hand) && this.session.hand.phase !== 'complete'; }

  /** Conta uma novidade no estado e avisa a sala. @param {any[]} [events] */
  push(events = []) {
    this.version++;
    this.hooks.push(events);
  }

  // ------------------------------------------------ tempo

  /** @param {number} ms @param {() => void} run */
  schedule(ms, run) {
    if (this.next?.timer) clearTimeout(this.next.timer);
    this.next = { run, ms, timer: null };
    if (!this.paused) this.arm();
  }

  arm() {
    const step = this.next;
    step.timer = setTimeout(() => {
      this.next = null;
      try { step.run(); } catch (error) { this.fail(error); }
    }, step.ms);
  }

  cancel() {
    if (this.next?.timer) clearTimeout(this.next.timer);
    this.next = null;
  }

  /** Ninguém conectado: congela os relógios até alguém voltar. */
  pause() {
    if (this.paused || this.done) return;
    this.paused = true;
    if (this.next?.timer) clearTimeout(this.next.timer);
    if (this.next) this.next.timer = null;
  }

  resume() {
    if (!this.paused || this.done) return;
    this.paused = false;
    const now = Date.now();
    for (const p of this.people.values()) p.since = now;
    if (this.midHand) this.openTurn(0); // quem estava na vez recebe o tempo inteiro de novo
    else if (this.next) this.arm();
    this.push();
  }

  /** Falha inesperada do motor: anula a mão em vez de deixar a mesa presa. @param {unknown} error */
  fail(error) {
    console.error('Falha na mesa:', error);
    if (this.done) return;
    voidHand(this.session);
    this.turn = null;
    this.failures = (this.failures ?? 0) + 1;
    this.hooks.note('Ocorreu um erro no servidor. A mão foi anulada e as apostas, devolvidas.');
    if (this.failures > 3) return this.finish();
    this.push();
    this.schedule(1500 * this.scale, () => this.nextHand());
  }

  // ------------------------------------------------ andamento

  begin() {
    this.push();
    this.schedule(900 * this.pace, () => this.nextHand());
  }

  nextHand() {
    const { session } = this;
    this.turn = null;
    this.settlePeople();
    if (this.done || session.status === 'finished') return this.finish();
    if (this.closing || this.abandoned || this.decided) return this.finish();
    if (activeSeats(session).length < 2) {
      this.waiting = true;
      this.push();
      return;
    }
    this.waiting = false;
    const events = startHand(session, this.rng);
    this.after(events);
  }

  /** Nenhuma pessoa na mesa nem na fila. */
  get abandoned() { return this.queue.size === 0 && !this.session.seats.some((s) => s.kind === 'human' && s.status !== 'empty' && s.id); }

  /** Cash game sem recompra em que só um jogador ainda tem fichas. */
  get decided() {
    const { session } = this;
    return !isKnockout(session) && session.config.rebuys === false && this.queue.size === 0 && session.seats.filter((s) => s.stack > 0).length < 2;
  }

  /** Continua depois de uma distribuição ou de uma ação. @param {any[]} events */
  after(events) {
    const { session } = this, { hand } = session;
    const revealedBefore = hand.revealed && !events.some((e) => e.t === 'reveal');
    if (hand.toAct !== null) {
      this.openTurn(presentationMs(events, revealedBefore) * this.pace);
      this.push(events);
      return;
    }
    this.turn = null;
    observeHand(session.models, hand);
    const info = settleHand(session);
    session.settledHand = hand.handNo;
    events.push({
      t: 'summary', showdown: hand.result.showdown.length > 0,
      eliminated: info.eliminated.map((s) => ({ seat: s.seat, place: s.place })), rebought: info.rebought.map((s) => s.seat),
    });
    for (const s of info.eliminated) this.hooks.note(`${s.name} sai em ${s.place}º lugar.`);
    this.schedule(presentationMs(events, revealedBefore) * this.pace, () => this.nextHand());
    this.push(events);
    this.hooks.settled();
  }

  /** Abre a vez de quem deve agir. @param {number} show tempo para a mesa mostrar os lances anteriores */
  openTurn(show) {
    const { session } = this;
    const seatNo = session.hand.toAct;
    if (seatNo === null) return;
    const seat = session.seats[seatNo];
    const id = ++this.turnCount;
    if (seat.kind === 'bot') {
      const view = sessionView(session, seatNo);
      const ms = show + thinkMs(view, this.rng) * this.pace;
      this.turn = { id, seat: seatNo, clock: 0, endsAt: Date.now() + ms };
      this.schedule(ms, () => this.play(seatNo, decide(view, { style: seat.style, level: seat.level, seed: session.seed + seatNo * 7919 }, this.rng)));
      return;
    }
    const person = this.track(seat.id);
    if (person.leaving || person.away) {
      const ms = show + AUTO_DELAY * this.pace;
      this.turn = { id, seat: seatNo, clock: 0, endsAt: Date.now() + ms };
      this.schedule(ms, () => this.autoAct(seatNo, person.leaving ? 'left' : 'away'));
      return;
    }
    const clock = session.config.clock * 1000 * this.scale;
    this.turn = { id, seat: seatNo, clock, endsAt: Date.now() + show + clock };
    this.schedule(show + clock + GRACE * this.scale, () => this.expire(seatNo, person));
  }

  /** O tempo acabou. */
  expire(seatNo, person) {
    person.misses++;
    if (!person.online || person.misses >= MISSES) this.setAway(this.session.seats[seatNo].id, true);
    this.autoAct(seatNo, 'timeout');
  }

  /** Check quando é de graça; senão, fold. Quem saiu desiste. */
  autoAct(seatNo, why) {
    const type = why !== 'left' && legalActions(this.session.hand).canCheck ? 'check' : 'fold';
    this.play(seatNo, { type }, [{ t: 'auto', seat: seatNo, why, type }]);
  }

  /** @param {number} seatNo @param {import('../../shared/core/rules.js').Action} action @param {any[]} [before] */
  play(seatNo, action, before = []) {
    const events = act(this.session, seatNo, action); // valida antes de alterar qualquer coisa
    this.after([...before, ...events]);
  }

  // ------------------------------------------------ intenções dos jogadores

  /**
   * Jogada enviada por um navegador. `turn` impede que uma mensagem atrasada valha em outra vez;
   * `id` impede que uma mensagem repetida valha duas vezes.
   * @param {string} playerId @param {{ id: string, turn: number, type: any, amount?: number }} intent
   */
  act(playerId, intent) {
    const seat = this.seatOf(playerId);
    if (!seat) throw new UserError('NOT_SEATED', 'Você não está sentado nesta mesa.');
    const person = this.track(playerId);
    if (person.seen.has(intent.id)) return { duplicate: true };
    if (this.done || this.paused || !this.midHand || !this.turn) throw new UserError('NO_TURN', 'Não há jogada pendente agora.');
    if (this.turn.seat !== seat.seat) throw new UserError('OUT_OF_TURN', 'Ainda não é a sua vez.');
    if (this.turn.id !== intent.turn) throw new UserError('STALE', 'Esta jogada chegou tarde: a vez já passou.');
    if (person.leaving) throw new UserError('NOT_SEATED', 'Você já saiu desta mesa.');
    const action = { type: intent.type, ...(intent.amount === undefined ? {} : { amount: intent.amount }) };
    const events = act(this.session, seat.seat, action);
    person.seen.add(intent.id);
    if (person.seen.size > 60) person.seen.delete(person.seen.values().next().value);
    person.misses = 0;
    this.setAway(playerId, false);
    this.after(events);
    return { duplicate: false };
  }

  /** @param {string} playerId @param {boolean} away */
  setAway(playerId, away) {
    const person = this.people.get(playerId);
    if (!person || person.away === away) return;
    person.away = away;
    if (!away) person.misses = 0;
    this.hooks.away(playerId, away);
    const seat = this.seatOf(playerId);
    if (!seat) return;
    if (!away && this.midHand && this.turn?.seat === seat.seat && this.turn.clock === 0 && !person.leaving) {
      this.openTurn(0); // voltou bem na própria vez: recebe o relógio normal
      this.push();
    }
    if (!away) this.wake();
  }

  /** Conexão perdida ou restabelecida. @param {string} playerId @param {boolean} online */
  setOnline(playerId, online) {
    const person = this.people.get(playerId);
    if (!person || person.online === online) return;
    person.online = online;
    person.since = Date.now();
    if (online) {
      this.setAway(playerId, false);
      this.wake();
    }
  }

  /** Pede um lugar (chegou depois, ou voltou depois de sair). @param {Person} person */
  sit(person) {
    if (isKnockout(this.session) || this.done) return;
    const tracked = this.track(person.id);
    tracked.online = true;
    if (this.seatOf(person.id)) tracked.leaving = false;
    else this.queue.set(person.id, person);
    this.wake();
  }

  /** Sai da mesa. No meio da mão, desiste na própria vez; o lugar vaga quando ela terminar. @param {string} playerId */
  leave(playerId) {
    this.queue.delete(playerId);
    const seat = this.seatOf(playerId);
    if (!seat || this.done) return;
    this.track(playerId).leaving = true;
    if (this.midHand && this.turn?.seat === seat.seat) this.openTurn(0);
    this.push();
    this.wake();
  }

  /** Recompra até o stack inicial, entre mãos. @param {string} playerId */
  requestRebuy(playerId) {
    const { session } = this;
    const seat = this.seatOf(playerId);
    if (!seat) throw new UserError('NOT_SEATED', 'Você não está sentado nesta mesa.');
    if (isKnockout(session) || session.config.rebuys === false) throw new UserError('NO_REBUY', 'Esta mesa não tem recompra.');
    if (seat.stack >= maxStack(session)) throw new UserError('NO_REBUY', 'Você já tem o máximo de fichas para recompra.');
    this.track(playerId).rebuy = true;
    this.wake();
    return { queued: this.track(playerId).rebuy };
  }

  /** O anfitrião encerra: a mão atual termina e a partida acaba. */
  close() {
    this.closing = true;
    if (!this.midHand) this.schedule(this.waiting ? 0 : 600 * this.pace, () => this.nextHand());
  }

  /** Retoma a mesa que aguardava jogadores. */
  wake() {
    if (this.waiting && !this.done && !this.paused) this.nextHand();
  }

  /** Entre mãos: efetiva saídas, recompras, entradas e ausências, nesta ordem. */
  settlePeople() {
    const { session } = this;
    if (this.midHand) return;
    for (const seat of [...session.seats]) {
      const person = seat.kind === 'human' && seat.id && seat.status !== 'empty' ? this.people.get(seat.id) : null;
      if (!person) continue;
      if (person.leaving) {
        if (isKnockout(session)) {
          if (seat.status === 'active') {
            withdraw(session, seat.seat);
            this.hooks.note(`${seat.name} deixa a disputa em ${seat.place}º lugar.`);
          }
        } else {
          this.bank.set(seat.id, { id: seat.id, name: seat.name, avatar: seat.avatar, stack: seat.stack, invested: seat.invested, rebuys: seat.rebuys });
          withdraw(session, seat.seat);
        }
        person.leaving = false;
        person.rebuy = false;
        continue;
      }
      if (person.rebuy) {
        person.rebuy = false;
        const amount = maxStack(session) - seat.stack;
        if (amount > 0) {
          rebuy(session, seat.seat, amount);
          this.hooks.note(`${seat.name} recompra ${amount.toLocaleString('pt-BR')} fichas.`);
        }
      }
      if (isKnockout(session) || seat.stack === 0) continue;
      const gone = person.away || (!person.online && Date.now() - person.since > SIT_OUT_AFTER * this.scale);
      seat.status = gone ? 'away' : 'active';
    }
    this.seatQueue();
  }

  seatQueue() {
    const { session } = this;
    if (isKnockout(session) || session.status !== 'playing') return;
    for (const [id, person] of this.queue) {
      let seatNo = session.seats.findIndex((s) => s.status === 'empty');
      if (seatNo < 0) {
        if (session.seats.length >= this.maxSeats) return;
        seatNo = session.seats.length;
        session.seats.push(emptySeat(seatNo));
      }
      const kept = this.bank.get(id);
      const chips = kept ? { stack: kept.stack, invested: kept.invested, rebuys: kept.rebuys } : { stack: session.config.stack, invested: session.config.buyIn, rebuys: 0 };
      takeSeat(session, seatNo, { id, kind: 'human', name: person.name, avatar: person.avatar }, chips);
      this.bank.delete(id);
      this.queue.delete(id);
    }
  }

  finish() {
    if (this.done) return;
    this.settlePeople();
    this.done = true;
    this.cancel();
    this.turn = null;
    closeOnline(this.session);
    this.push();
    this.hooks.finished(this.session.endReason);
  }

  /** Interrompe sem resultado (sala fechada ou servidor desligando). */
  destroy() {
    this.done = true;
    this.cancel();
  }

  // ------------------------------------------------ persistência

  /** Só entre mãos: nenhuma carta ou baralho vai para o disco. */
  snapshot() {
    const { hand, ...session } = this.session;
    return { session: { ...session, hand: null }, banked: [...this.bank.values()] };
  }
}

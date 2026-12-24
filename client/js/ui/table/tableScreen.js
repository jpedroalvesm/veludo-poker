/** Tela da mesa: traduz os eventos do motor em cartas, fichas, sons e textos. */
import { bestFive, describe } from '../../../../shared/core/evaluator.js';
import { cardText } from '../../../../shared/core/cards.js';
import { positionNames } from '../../../../shared/core/positions.js';
import { settledPots } from '../../../../shared/core/hand.js';
import { currentLevel, handsToNextLevel, human, isKnockout } from '../../../../shared/game/session.js';
import { fastRng, openOdds } from '../../../../shared/ai/equity.js';
import { GameController } from '../../state/gameController.js';
import { SPEEDS } from '../../state/app.js';
import { chipStack } from '../art/chips.js';
import { chips, chipsShort, fill, h } from '../dom.js';
import { dialog, iconButton, playingCard, range, segmented, toast, toggle } from '../components.js';
import { icon } from '../icons.js';
import { rankingList } from '../screens/rankings.js';
import { Controls } from './controls.js';
import { Insight } from './insight.js';
import { tableLayout } from './layout.js';
import { Motion } from './animate.js';
import { SeatView } from './seat.js';

export const MODE_LABEL = { cash: 'Cash game', tournament: 'Torneio', headsup: 'Heads-up', training: 'Treinamento' };
const PHASES = [['preflop', 'Pré-flop'], ['flop', 'Flop'], ['turn', 'Turn'], ['river', 'River'], ['showdown', 'Showdown']];
const ACTION_TEXT = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' };

/**
 * @param {import('../../state/app.js').App} app
 * @param {{ go: (screen: string, params?: any) => void }} nav
 * @param {{ session: import('../../../../shared/game/session.js').Session, audio: import('../../audio/audio.js').AudioEngine }} params
 */
export function tableScreen(app, nav, { session, audio }) {
  const screen = new TableScreen(app, nav, session, audio);
  return { el: screen.el, mounted: () => screen.start(), destroy: () => screen.destroy(), pause: () => screen.controller.pause() };
}

/**
 * Implementa a interface `TableUI` de state/gameController.js.
 * O modo Online estende esta classe (online/onlineTable.js) e troca só o condutor da partida.
 */
export class TableScreen {
  /** Lugar de quem está vendo a mesa; null para quem só assiste. @type {number|null|undefined} */
  mySeat;

  /** @param {any} app @param {any} nav @param {import('../../../../shared/game/session.js').Session} session @param {any} audio @param {object} [extra] campos usados pela subclasse já na montagem */
  constructor(app, nav, session, audio, extra = {}) {
    Object.assign(this, extra);
    this.app = app;
    this.nav = nav;
    this.session = session;
    this.audio = audio;
    this.motion = new Motion();
    this.mySeat = this.mySeat === undefined ? human(session).seat : this.mySeat;
    /** @type {Record<number, number>} */
    this.bets = {};
    this.betEls = {};
    this.build();
    this.controller = this.createController();
    this.applySettings();
    this.off = app.on('settings', () => this.applySettings());
    this.onKey = (e) => {
      if (document.querySelector('dialog[open]')) return;
      if (e.key === 'Escape' || e.key.toLowerCase() === 'p') { e.preventDefault(); this.openPause(); }
      if (e.key.toLowerCase() === 'h') this.toggleLog();
    };
    this.onHide = () => { if (document.hidden && !this.controller.stopped && !document.querySelector('dialog[open]')) this.openPause(); };
  }

  /** @returns {any} */
  createController() { return new GameController(this.app, this.session, /** @type {any} */ (this)); }

  get me() { return this.mySeat === null ? null : this.session.seats[this.mySeat]; }

  // ================================================== montagem

  build() {
    const s = this.session;
    this.seats = s.seats.map((seat) => new SeatView(seat, seat.seat === this.mySeat));
    this.felt = h('div.mesa', h('div.mesa-filete', h('div.mesa-feltro', h('span.mesa-marca', { 'aria-hidden': 'true' }, 'Veludo'))));
    this.potStack = h('span.pote-fichas');
    this.potValue = h('strong');
    this.sidePots = h('div.potes-extras');
    this.pot = h('div.pote', this.potStack, h('span.pote-texto', h('span', 'Pote'), this.potValue), this.sidePots);
    this.board = h('div.bordo', { role: 'group', 'aria-label': 'Cartas comunitárias' });
    this.phases = h('ol.fases', { 'aria-label': 'Fase da mão' }, PHASES.map(([id, label]) => h('li', { dataset: { fase: id } }, label)));
    this.center = h('div.centro', this.pot, this.board, this.phases);
    this.dealer = h('span.botao-dealer', { title: 'Botão do dealer' }, 'D');
    this.fx = h('div.efeitos', { 'aria-hidden': 'true' });
    this.banner = h('div.faixa', { role: 'status', hidden: true });
    this.stage = h('div.palco', this.felt, this.center, this.seats.map((v) => v.el), this.dealer, this.fx, this.banner);

    this.controls = new Controls({ onsound: (n) => this.audio.play(n), onskip: () => this.skip() });
    this.insight = new Insight();
    this.logList = h('ol.registro-lista');
    this.log = h('aside.registro', { 'aria-label': 'Histórico da mão', hidden: window.innerWidth < 1360 },
      h('header', h('h2', 'Ações da mesa'), iconButton('close', 'Fechar histórico', () => this.toggleLog(false))), this.logList);

    this.title = h('div.barra-titulo');
    this.soundButton = iconButton('sound', 'Som', () => this.app.configure({ sound: !this.app.settings.sound }));
    this.menuButton = iconButton('pause', 'Pausar (Esc)', () => this.openPause());
    this.actions = h('div.barra-acoes', this.soundButton, iconButton('log', 'Histórico da mão (H)', () => this.toggleLog()));
    this.el = h('main.tela-mesa',
      h('header.barra', this.menuButton, this.title, this.actions),
      h('div.salao', this.stage, this.insight.el, this.controls.el), this.log);
    this.resizer = new ResizeObserver(() => this.place());
  }

  start() {
    document.addEventListener('keydown', this.onKey);
    document.addEventListener('visibilitychange', this.onHide);
    this.resizer.observe(this.stage);
    this.place();
    this.controller.run().catch((error) => this.crash(error));
  }

  destroy() {
    this.controller.stop();
    this.controls.destroy();
    this.resizer.disconnect();
    this.off();
    clearInterval(this.clockTimer);
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('visibilitychange', this.onHide);
  }

  /** Erro inesperado: a partida está salva; oferece voltar ao menu. */
  async crash(error) {
    console.error(error);
    this.controller.stop();
    await dialog({
      title: 'A partida foi interrompida', body: h('p', 'Ocorreu um erro inesperado, mas o jogo está salvo até a última ação. Volte ao menu e continue de onde parou.'),
      actions: [{ label: 'Voltar ao menu', value: true, kind: 'ouro' }],
    });
    this.nav.go('menu');
  }

  applySettings() {
    const s = this.app.settings;
    this.motion.enabled = s.animations && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.audio.configure(s);
    this.soundButton.innerHTML = icon(s.sound ? 'sound' : 'mute');
    this.soundButton.setAttribute('aria-label', s.sound ? 'Silenciar' : 'Ativar som');
    this.soundButton.title = s.sound ? 'Silenciar' : 'Ativar som';
    this.el.classList.toggle('com-dicas', Boolean(this.controller?.coaching));
    if (!this.controller?.coaching) this.insight.clear();
  }

  get pace() { return this.controller.pace; }

  // ================================================== posições

  place() {
    const { clientWidth: w, clientHeight: hgt } = this.stage;
    if (!w || !hgt) return;
    const wide = getComputedStyle(this.controls.el).position === 'absolute';
    const n = this.session.seats.length;
    const layout = tableLayout(w, hgt, n, wide ? Math.min(168, hgt * 0.26) : 0);
    this.layout = layout;
    this.stage.style.setProperty('--u', `${layout.u}px`);
    this.stage.style.setProperty('--carta', `${layout.card}px`);
    this.stage.style.setProperty('--carta-heroi', `${layout.heroCard}px`);
    this.stage.classList.toggle('retrato-vertical', layout.portrait);
    this.stage.classList.toggle('apertado', layout.portrait || layout.u < 0.75);
    Object.assign(this.felt.style, { left: `${layout.table.left}px`, top: `${layout.table.top}px`, width: `${layout.table.width}px`, height: `${layout.table.height}px` });
    Object.assign(this.center.style, { left: `${layout.center.x}px`, top: `${layout.center.y}px` });
    this.session.seats.forEach((_, seat) => {
      const p = this.spot(seat);
      Object.assign(this.seats[seat].el.style, { left: `${p.x}px`, top: `${p.y}px` });
      this.seats[seat].el.classList.toggle('acima', p.y < layout.center.y);
      if (this.betEls[seat]) this.placeBet(seat);
    });
    this.placeDealer();
  }

  /** O jogador fica sempre embaixo; os demais seguem em sentido horário. */
  spot(seat) {
    const n = this.session.seats.length;
    return this.layout.places[(seat - (this.mySeat ?? 0) + n) % n];
  }

  placeBet(seat) {
    const { bet } = this.spot(seat);
    Object.assign(this.betEls[seat].style, { left: `${bet.x}px`, top: `${bet.y}px` });
  }

  placeDealer() {
    const button_ = this.session.blinds?.button;
    this.dealer.hidden = button_ === undefined;
    if (button_ === undefined) return;
    const { button: b } = this.spot(button_);
    Object.assign(this.dealer.style, { left: `${b.x}px`, top: `${b.y}px` });
  }

  deckPoint() {
    const p = this.layout.center;
    return { x: p.x, y: p.y - this.layout.table.height * 0.34 };
  }

  potPoint() {
    return this.motion.center(this.potStack, this.stage);
  }

  // ================================================== desenho completo

  /** Redesenha a mesa inteira a partir do estado salvo. */
  sync() {
    const s = this.session, hand = s.hand;
    this.updateTitle();
    for (const seat in this.betEls) this.removeBet(Number(seat));
    s.seats.forEach((seat, i) => {
      const v = this.seats[i];
      v.clearHand();
      v.setStack(seat.stack);
      v.setOut(seat.status === 'out' || seat.status === 'away', seat.place);
      v.setTurn(false);
      v.setPosition(null);
    });
    fill(this.board);
    this.setPhase(null);
    this.showPots([]);
    if (!hand) { this.controls.idle(); return; }

    this.namePositions(hand);
    const over = hand.phase === 'complete';
    for (const p of hand.players) {
      const v = this.seats[p.seat];
      v.setStack(over ? s.seats[p.seat].stack || p.stack : p.stack, p.allIn);
      if (!over && p.bet > 0) this.setBet(p.seat, p.bet); // quem desistiu também deixou fichas no pote
      if (p.folded) { v.setFolded(true); if (!v.hero) continue; }
      const open = v.hero || hand.revealed || (over && hand.result.showdown.some((e) => e.seat === p.seat && e.shown));
      for (const c of p.hole) v.addCard(open ? c : null, { up: open, design: v.hero ? this.app.settings.cardFace : 'mini' });
      if (open && !v.hero) v.el.classList.add('revelado');
    }
    for (const c of hand.board) this.boardCard(c, true);
    this.setPhase(over ? 'showdown' : hand.phase);
    this.showPots(over ? [] : settledPots(hand));
    this.updateTotal();
    const mine = hand.players.find((p) => p.seat === this.mySeat);
    if (mine) this.insight.setHand(mine.hole, hand.board, mine.folded);
    this.rebuildLog(hand);
    if (hand.revealed && !over) this.updateOdds();
    this.controls.idle();
    if (hand.toAct !== null) this.seats[hand.toAct].setTurn(true);
  }

  /** Cartas pequenas usam o índice grande, para continuarem legíveis no celular. */
  get boardDesign() { return this.layout?.card < 52 ? 'jumbo' : this.app.settings.cardFace; }

  /** @param {number} card @param {boolean} up */
  boardCard(card, up) {
    const el = playingCard(card, { up, design: this.boardDesign });
    el.dataset.carta = String(card);
    this.board.append(el);
    return el;
  }

  updateTitle() {
    const s = this.session, level = currentLevel(s);
    const next = handsToNextLevel(s);
    const left = s.seats.filter((x) => x.status === 'active').length;
    fill(this.title, h('strong', MODE_LABEL[s.mode]),
      h('span', `Blinds ${chips(level.sb)}/${chips(level.bb)}${level.ante ? ` · ante ${chips(level.ante)}` : ''}`),
      next !== null && h('span.opcional', next > 0 ? `Sobem em ${next} ${next === 1 ? 'mão' : 'mãos'}` : 'Sobem na próxima mão'),
      s.mode === 'tournament' && h('span.opcional', `${left} de ${s.seats.length} jogadores`),
      s.handNo > 0 && h('span.opcional', `Mão ${s.handNo}`));
  }

  namePositions(hand) {
    const names = positionNames(hand.players.map((p) => p.seat), hand.blinds);
    this.seats.forEach((v, i) => v.setPosition(names[i] || null));
    this.placeDealer();
  }

  setPhase(phase) {
    const index = PHASES.findIndex(([id]) => id === phase);
    [...this.phases.children].forEach((li, i) => {
      li.classList.toggle('atual', i === index);
      li.classList.toggle('feita', i < index);
      if (i === index) li.setAttribute('aria-current', 'step'); else li.removeAttribute('aria-current');
    });
  }

  // ================================================== fichas

  setBet(seat, amount) {
    this.bets[seat] = amount;
    let el = this.betEls[seat];
    if (!el) {
      el = h('div.aposta', { dataset: { assento: seat } }, h('span.aposta-fichas'), h('span.aposta-valor'));
      this.betEls[seat] = el;
      this.stage.insertBefore(el, this.fx);
      this.placeBet(seat);
    }
    el.firstChild.innerHTML = chipStack(amount, this.layout?.portrait ? 1 : 2);
    el.lastChild.textContent = chipsShort(amount);
    this.updateTotal();
    return el;
  }

  removeBet(seat) {
    this.betEls[seat]?.remove();
    delete this.betEls[seat];
    delete this.bets[seat];
  }

  /** @param {Array<{ amount: number }>} pots */
  showPots(pots) {
    this.settled = pots.reduce((sum, p) => sum + p.amount, 0);
    this.potStack.innerHTML = this.settled ? chipStack(this.settled) : '';
    fill(this.sidePots, pots.length > 1 && pots.map((p, i) => h('span', i === 0 ? 'Principal ' : `Lateral ${pots.length > 2 ? i : ''} `, h('b', chipsShort(p.amount)))));
    this.updateTotal();
  }

  updateTotal() {
    const total = (this.settled || 0) + Object.values(this.bets).reduce((a, b) => a + b, 0);
    this.potValue.textContent = chips(total);
    this.pot.classList.toggle('vazio', total === 0);
  }

  /** Fichas soltas que voam de um ponto a outro. */
  async flyChips(amount, from, to, { duration = 420, delay = 0 } = {}) {
    if (!this.motion.active) return;
    const el = h('span.ficha-voadora', { html: chipStack(amount, this.layout?.portrait ? 1 : 2) });
    Object.assign(el.style, { left: `${from.x}px`, top: `${from.y}px` });
    this.fx.append(el);
    await this.motion.run(el, [
      { transform: 'translate(-50%,-50%) translate(0,0)' },
      { transform: `translate(-50%,-50%) translate(${(to.x - from.x) * 0.5}px, ${(to.y - from.y) * 0.5 - 14 * this.layout.u}px)`, offset: 0.5 },
      { transform: `translate(-50%,-50%) translate(${to.x - from.x}px, ${to.y - from.y}px)` },
    ], { duration, delay, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' });
    el.remove();
  }

  // ================================================== eventos do motor

  /** @param {import('../../../../shared/core/hand.js').HandEvent[]} events */
  async play(events) {
    this.motion.pace = Math.max(0.05, this.pace);
    for (const e of events) {
      const handler = this[`on_${e.t.replace('-', '_')}`];
      if (handler) await handler.call(this, e);
      if (this.controller.stopped) return;
    }
  }

  wait(ms) { return this.controller.wait(ms * this.pace); }

  async on_level({ level }) {
    this.audio.play('level');
    await this.announce(`Blinds ${chips(level.sb)}/${chips(level.bb)}${level.ante ? ` · ante ${chips(level.ante)}` : ''}`);
  }

  async on_hand_start() {
    const s = this.session;
    for (const seat in this.betEls) this.removeBet(Number(seat));
    this.insight.clear();
    this.insight.setHand([], []);
    fill(this.logList);
    fill(this.board);
    this.showPots([]);
    s.seats.forEach((seat, i) => {
      this.seats[i].clearHand();
      this.seats[i].setTurn(false);
      this.seats[i].setOut(seat.status === 'out' || seat.status === 'away', seat.place);
      if (s.hand.players.some((p) => p.seat === i)) this.seats[i].setStack(s.hand.players.find((p) => p.seat === i)?.startStack ?? seat.stack);
    });
    this.updateTitle();
    this.setPhase('preflop');
    const before = this.dealer.hidden ? null : this.motion.center(this.dealer, this.stage);
    this.namePositions(s.hand);
    if (before) this.motion.arrive(this.dealer, before, this.stage, { duration: 380 });
    this.controls.idle();
    this.note(`Mão ${s.hand.handNo}`, 'titulo');
    this.audio.play('shuffle');
    await this.wait(420);
  }

  async on_post({ seat, kind, amount, stack, allIn }) {
    const v = this.seats[seat];
    v.setStack(stack, allIn);
    this.audio.play('chips', 2);
    const label = { sb: 'Small blind', bb: 'Big blind', ante: 'Ante' }[kind];
    this.note([this.who(seat), ` ${label.toLowerCase()} `, h('b', chips(amount))]);
    const from = this.motion.center(v.el, this.stage);
    if (kind === 'ante') {
      await this.flyChips(amount, from, this.potPoint(), { duration: 300 });
      this.showPots([{ amount: (this.settled || 0) + amount }]);
    } else {
      const el = this.setBet(seat, (this.bets[seat] || 0) + amount);
      await this.motion.arrive(el, from, this.stage, { duration: 240, scale: 0.8 });
    }
  }

  async on_deal({ order }) {
    const hand = this.session.hand;
    const from = this.deckPoint();
    const flights = [];
    let k = 0;
    for (let round = 0; round < 2; round++) {
      for (const seat of order) {
        const v = this.seats[seat];
        const card = v.hero ? hand.players.find((p) => p.seat === seat).hole[round] : null;
        const el = v.addCard(card, { up: false, design: v.hero ? this.app.settings.cardFace : 'mini' });
        if (this.motion.active) {
          const delay = k * 78;
          flights.push(this.motion.arrive(el, from, this.stage, { duration: 300, delay, spin: -160 + round * 30, scale: 0.7, lift: 10 }));
          const pan = (this.spot(seat).x / this.stage.clientWidth - 0.5) * 1.2;
          setTimeout(() => { if (!this.controller.stopped && !document.hidden) this.audio.play('deal', pan); }, delay * this.pace);
        }
        k++;
      }
    }
    await Promise.all(flights);
    await this.wait(this.motion.active ? 60 : 260);
    const mine = hand.players.find((p) => p.seat === this.mySeat);
    if (mine) {
      const hero = this.seats[this.mySeat];
      mine.hole.forEach((c, i) => hero.cards.children[i].reveal(c, this.app.settings.cardFace));
      this.audio.play('flip');
      this.insight.setHand(mine.hole, []);
      await this.wait(260);
    }
  }

  async on_turn({ seat }) {
    this.seats.forEach((v, i) => v.setTurn(i === seat));
    const mine = this.session.hand.players.find((p) => p.seat === this.mySeat);
    if (seat === this.mySeat || !mine) return;
    const waiting = `Vez de ${this.session.seats[seat].name}`;
    if (mine.folded) this.controls.idle({ message: this.controller.skipping ? 'Avançando…' : waiting, skip: this.controller.canSkip });
    else if (mine.allIn) this.controls.idle({ message: 'Você está all-in' });
    else this.controls.idle({ message: waiting, pre: true });
  }

  thinking(seat, ms) {
    this.seats[seat].setTurn(true, Math.max(ms * 1.35, 300));
  }

  async on_action({ seat, street, type, amount, to, allIn, stack, raises }) {
    const v = this.seats[seat];
    v.setTurn(false);
    const verb = type === 'raise' && street === 'preflop' && raises > 1 && raises <= 4 ? `${raises + 1}-bet` : ACTION_TEXT[type];
    const text = allIn && type !== 'fold' ? (type === 'call' ? 'Call all-in' : 'All-in') : type === 'bet' || type === 'raise' ? `${verb} ${chipsShort(to)}` : type === 'call' ? `Call ${chipsShort(amount)}` : ACTION_TEXT[type];
    v.setAction(text, allIn && type !== 'fold' ? 'allin' : type);
    this.note([this.who(seat), ' ', { fold: 'desiste', check: 'passa', call: 'paga ', bet: 'aposta ', raise: 'aumenta para ' }[type],
      type === 'fold' || type === 'check' ? '' : h('b', chips(type === 'call' ? amount : to)), allIn ? ' e está all-in' : ''], type);

    if (type === 'fold') {
      this.audio.play('fold');
      if (v.hero) {
        v.setFolded(true);
        this.insight.setHand(this.session.hand.players.find((p) => p.seat === seat).hole, this.session.hand.board, true);
        await this.wait(200);
      } else {
        const to_ = this.deckPoint();
        await Promise.all([...v.cards.children].map((c, i) => this.motion.depart(c, to_, this.stage, { duration: 260, delay: i * 40, spin: 90, scale: 0.6 })));
        v.cards.textContent = '';
        v.setFolded(true);
      }
    } else if (type === 'check') {
      this.audio.play('check');
      await this.wait(260);
    } else {
      v.setStack(stack, allIn);
      this.audio.play(allIn ? 'allin' : 'chips', 2 + Math.min(5, amount / this.session.hand.bb / 3));
      const from = this.motion.center(v.el, this.stage);
      const el = this.setBet(seat, to);
      await this.motion.arrive(el, from, this.stage, { duration: 280, scale: 0.8, lift: 8 });
      if (allIn) await this.wait(350);
    }
    await this.wait(120);
  }

  async on_uncalled({ seat, amount, stack }) {
    const left = (this.bets[seat] || 0) - amount;
    const { bet } = this.spot(seat);
    if (left > 0) this.setBet(seat, left); else this.removeBet(seat);
    this.updateTotal();
    this.note([h('b', chips(amount)), ' devolvidas a ', this.who(seat)]);
    await this.flyChips(amount, bet, this.motion.center(this.seats[seat].el, this.stage), { duration: 320 });
    this.seats[seat].setStack(stack);
  }

  async on_collect({ pots }) {
    const seats = Object.keys(this.betEls).map(Number);
    if (seats.length) {
      await this.wait(160);
      this.audio.play('pot');
      const to = this.potPoint();
      await Promise.all(seats.map((s) => this.motion.depart(this.betEls[s], to, this.stage, { duration: 340, scale: 0.8 })));
      seats.forEach((s) => this.removeBet(s));
    }
    this.showPots(pots);
    this.session.hand.players.forEach((p) => { if (!p.folded && !this.seats[p.seat].stack.classList.contains('tudo')) this.seats[p.seat].setAction(null); });
  }

  async on_street({ phase, cards, board }) {
    if (this.session.hand.revealed) await this.wait(phase === 'river' ? 900 : 600);
    this.setPhase(phase);
    this.controls.idle();
    const label = PHASES.find(([id]) => id === phase)[1];
    this.note([label, ' ', cards.map((c) => this.cardWord(c))], 'rua');
    const from = this.deckPoint();
    const els = cards.map((c) => this.boardCard(c, false));
    await Promise.all(els.map((el, i) => {
      if (this.motion.active) setTimeout(() => this.audio.play('deal'), i * 90 * this.pace);
      return this.motion.arrive(el, from, this.stage, { duration: 300, delay: i * 90, spin: -20, scale: 0.75, lift: 8 });
    }));
    for (const [i, el] of els.entries()) {
      el.reveal(cards[i], this.boardDesign);
      this.audio.play('flip');
      await this.wait(phase === 'flop' ? 110 : 60);
    }
    await this.wait(260);
    const mine = this.session.hand.players.find((p) => p.seat === this.mySeat);
    if (mine) this.insight.setHand(mine.hole, board, mine.folded);
    if (this.session.hand.revealed) this.updateOdds(board);
    await this.wait(200);
  }

  async on_reveal({ hands }) {
    this.note('All-in: cartas na mesa', 'rua');
    this.controls.idle({ message: 'All-in: bordo correndo até o river' });
    await this.wait(250);
    for (const { seat, cards } of hands) this.openCards(seat, cards);
    this.audio.play('flip');
    this.session.hand.players.forEach((p) => { if (!p.folded) this.seats[p.seat].setAction(null); });
    // O estado já contém o bordo completo; as chances usam só o que está visível agora.
    this.updateOdds([...this.board.children].map((el) => Number(/** @type {HTMLElement} */ (el).dataset.carta)));
    await this.wait(900);
  }

  openCards(seat, cards) {
    const v = this.seats[seat];
    if (v.hero) return;
    if (!v.cards.children.length) for (let i = 0; i < 2; i++) v.addCard(null, { up: false });
    v.el.classList.add('revelado');
    cards.forEach((c, i) => {
      const el = /** @type {any} */ (v.cards.children[i]);
      el.reveal(c, 'mini');
      el.dataset.carta = String(c);
    });
  }

  updateOdds(board = this.session.hand.board) {
    const alive = this.session.hand.players.filter((p) => !p.folded);
    const odds = openOdds(alive.map((p) => p.hole), board, fastRng((Math.random() * 2 ** 31) | 0));
    alive.forEach((p, i) => this.seats[p.seat].setOdds(board.length === 5 ? null : odds[i]));
  }

  async on_showdown({ hands }) {
    this.setPhase('showdown');
    this.controls.idle();
    this.seats.forEach((v) => { v.setTurn(false); v.setOdds(null); });
    const already = this.session.hand.revealed;
    for (const e of hands) {
      const v = this.seats[e.seat];
      v.setAction(null);
      if (e.shown) {
        if (!already) { this.openCards(e.seat, e.cards); this.audio.play('flip'); }
        v.setHand(describe(e.score));
        this.note([this.who(e.seat), ' mostra ', e.cards.map((c) => this.cardWord(c)), ` ${describe(e.score)}`]);
        await this.wait(already ? 120 : 520);
      } else {
        this.note([this.who(e.seat), v.hero ? ' perde e não mostra as cartas' : ' descarta sem mostrar']);
        if (v.hero) v.setHand(describe(e.score));
        else v.setAction('Não mostrou', 'fold');
        await this.wait(200);
      }
    }
    await this.wait(250);
  }

  async on_award({ index, count, amount, shares, score, stacks }) {
    const winners = Object.keys(shares).map(Number);
    const hand = this.session.hand;
    this.highlight(score === null ? [] : winners);
    this.seats.forEach((v, i) => v.setWinner(winners.includes(i)));
    const potName = count === 1 ? 'o pote' : index === 0 ? 'o pote principal' : `o pote lateral${count > 2 ? ` ${index}` : ''}`;
    for (const s of winners) this.note([this.who(s), ` ganha ${winners.length > 1 ? 'parte d' : ''}${potName}: `, h('b', chips(shares[s]))], 'vitoria');
    if (score !== null) await this.wait(520);
    const heroWins = winners.includes(this.mySeat);
    if (heroWins) this.audio.play('win');
    else this.audio.play('pot');
    const from = this.potPoint();
    await Promise.all(winners.map((s) => this.flyChips(shares[s], from, this.motion.center(this.seats[s].el, this.stage), { duration: 560 })));
    for (const s of winners) {
      this.seats[s].setStack(stacks[s]);
      this.seats[s].setAction(`+${chipsShort(shares[s])}`, 'ganho');
    }
    this.showPots([{ amount: Math.max(0, (this.settled || 0) - amount) }].filter((p) => p.amount));
    await this.wait(score === null ? 500 : 900);
    if (index === 0 && !heroWins && hand.players.some((p) => p.seat === this.mySeat && !p.folded)) this.audio.play('lose');
  }

  /** Destaca as cinco cartas de quem venceu e apaga as demais. */
  highlight(winners) {
    const hand = this.session.hand;
    const cards = new Set(winners.flatMap((s) => bestFive([...hand.players.find((p) => p.seat === s).hole, ...hand.board])));
    this.stage.querySelectorAll('.carta').forEach((el) => {
      const value = /** @type {HTMLElement} */ (el).dataset.carta;
      const owner = el.closest('.lugar');
      const relevant = el.closest('.bordo') || (owner && winners.some((s) => this.seats[s].el === owner));
      el.classList.toggle('premiada', winners.length > 0 && value !== undefined && cards.has(Number(value)) && Boolean(relevant));
      el.classList.toggle('apagada', winners.length > 0 && value !== undefined && !(cards.has(Number(value)) && relevant));
    });
  }

  async on_hand_end() {
    this.setPhase('showdown');
  }

  // ================================================== interface com o controlador

  /**
   * Pede a jogada. `left` é o tempo restante em ms; com `remote`, quem decide o que fazer no fim do tempo é o servidor.
   * @returns {Promise<import('../../../../shared/core/rules.js').Action|null>}
   */
  ask({ view, clock, left = clock * 1000, remote = false }) {
    const pre = this.controls.takePre(view);
    if (pre) {
      this.controls.idle();
      return this.wait(180).then(() => /** @type {any} */ (pre));
    }
    this.audio.play('turn');
    if (navigator.vibrate && navigator.userActivation?.hasBeenActive !== false && this.app.settings.sound) { try { navigator.vibrate(30); } catch { /* sem suporte */ } }
    return new Promise((resolve) => {
      const seat = this.seats[view.seat];
      const finish = (action) => {
        clearInterval(this.clockTimer);
        seat.setTurn(false);
        this.cancelAsk = () => {};
        resolve(action);
      };
      this.cancelAsk = () => { this.controls.idle(); finish(remote ? null : { type: 'fold' }); };
      seat.setTurn(true, clock * 1000, left);
      this.controls.show(view, finish);
      if (!clock) return;
      let last = Date.now();
      this.clockTimer = setInterval(() => {
        const now = Date.now();
        if (this.controller.paused) { seat.timer?.pause(); last = now; return; }
        if (seat.timer?.playState === 'paused') seat.timer.play();
        const before = Math.ceil(left / 1000);
        left -= now - last;
        last = now;
        const seconds = Math.ceil(left / 1000);
        seat.el.classList.toggle('apressado', seconds <= 5);
        if (seconds !== before && seconds <= 5 && seconds > 0) this.audio.play('tick');
        if (left <= 0 && remote) {
          this.controls.idle({ message: 'Tempo esgotado' });
          finish(null);
        } else if (left <= 0) {
          const action = view.legal.canCheck ? { type: 'check' } : { type: 'fold' };
          toast(view.legal.canCheck ? 'Tempo esgotado: check automático' : 'Tempo esgotado: fold automático');
          this.controls.idle();
          finish(action);
        }
      }, 100);
    }).finally(() => this.seats[view.seat].el.classList.remove('apressado'));
  }

  cancelAsk() {}

  advice(advice) {
    if (advice) this.insight.setAdvice(advice, this.session.mode === 'training');
    else this.insight.setAdvice(null, false);
  }

  reviewed(review) {
    this.insight.setReview(review);
  }

  async summary({ eliminated, rebought }) {
    this.updateTitle();
    for (const seat of eliminated) {
      this.seats[seat.seat].setOut(true, seat.place);
      this.note([this.who(seat.seat), ` sai em ${seat.place}º lugar`], 'rua');
      if (seat.seat !== this.mySeat) await this.announce(`${seat.name} sai em ${seat.place}º lugar`);
    }
    for (const seat of rebought) {
      this.seats[seat.seat].setStack(seat.stack);
      this.note([this.who(seat.seat), ' recompra ', h('b', chips(seat.stack))]);
    }
    this.seats.forEach((v, i) => { if (this.session.seats[i].status === 'active') v.setStack(this.session.seats[i].stack); });
    await this.wait(this.session.hand.result.showdown.length ? 1300 : 300);
  }

  async askRebuy() {
    const s = this.session;
    const free = s.mode === 'training';
    const bankroll = this.app.profile.bankroll;
    const amount = Math.min(s.config.stack, free ? Infinity : bankroll);
    const minimum = s.config.bb * 2;
    if (amount < minimum) {
      await dialog({ title: 'Suas fichas acabaram', body: h('p', 'O saldo não cobre uma recompra nesta mesa. No menu, você pode recarregar fichas virtuais de graça.'), actions: [{ label: 'Ver resultado', value: null, kind: 'ouro' }] });
      return null;
    }
    this.controller.pause();
    const choice = await dialog({
      title: 'Suas fichas acabaram',
      body: h('p', free ? 'No treinamento as fichas são livres. Continuar na mesa?' : `Recomprar ${chips(amount)} fichas virtuais e seguir jogando? Seu saldo é de ${chips(bankroll)}.`),
      actions: [{ label: `Recomprar ${chips(amount)}`, value: amount, kind: 'ouro' }, { label: 'Sair da mesa', value: null }],
    });
    this.controller.unpause();
    return choice;
  }

  finished(record) {
    if (record.hands === 0) { this.nav.go('menu'); return; }
    const won = record.net > 0;
    this.audio.play(record.place === 1 && isKnockout(this.session) ? 'triumph' : won ? 'win' : 'lose');
    this.nav.go('results', { record, session: this.session });
  }

  skip() {
    this.controller.skipping = true;
    this.motion.pace = 0.12;
  }

  // ================================================== textos

  who(seat) {
    return h('span', { class: seat === this.mySeat ? 'eu' : '' }, seat === this.mySeat ? 'Você' : this.session.seats[seat].name);
  }

  cardWord(c) {
    return h('span.carta-texto', { class: `naipe-${'cdhs'[c & 3]}` }, cardText(c));
  }

  note(content, kind = '') {
    const near = this.logList.scrollHeight - this.logList.scrollTop - this.logList.clientHeight < 60;
    this.logList.append(h('li', { dataset: { tipo: kind } }, content));
    if (near) this.logList.scrollTop = this.logList.scrollHeight;
  }

  /** Refaz o registro ao retomar uma partida. */
  rebuildLog(hand) {
    fill(this.logList);
    this.note(`Mão ${hand.handNo}`, 'titulo');
    let street = 'preflop';
    for (const a of hand.actions) {
      if (a.street !== street) {
        street = a.street;
        const n = { flop: [0, 3], turn: [3, 4], river: [4, 5] }[street];
        this.note([PHASES.find(([id]) => id === street)[1], ' ', hand.board.slice(n[0], n[1]).map((c) => this.cardWord(c))], 'rua');
      }
      this.note([this.who(a.seat), ' ', { fold: 'desiste', check: 'passa', call: 'paga ', bet: 'aposta ', raise: 'aumenta para ' }[a.type],
        a.type === 'fold' || a.type === 'check' ? '' : h('b', chips(a.type === 'call' ? a.amount : a.to)), a.allIn ? ' e está all-in' : ''], a.type);
    }
  }

  async announce(text) {
    this.banner.textContent = text;
    this.banner.hidden = false;
    await this.motion.run(this.banner, [{ opacity: 0, transform: 'translate(-50%,-50%) scale(.96)' }, { opacity: 1, transform: 'translate(-50%,-50%)' }], { duration: 260 });
    await this.wait(1150);
    this.banner.hidden = true;
  }

  toggleLog(show = this.log.hidden) {
    this.log.hidden = !show;
    this.logList.scrollTop = this.logList.scrollHeight;
    this.place();
  }

  // ================================================== pausa

  async openPause() {
    if (this.controller.stopped || this.pauseOpen) return;
    this.pauseOpen = true;
    this.controller.pause();
    this.audio.play('tap');
    const s = this.session, set = this.app.settings;
    const betweenHands = !s.hand || s.hand.phase === 'complete';
    const missing = s.config.stack - this.me.stack;
    const canTopUp = !isKnockout(s) && missing > 0 && betweenHands;
    const info = `${MODE_LABEL[s.mode]}, mão ${s.handNo}. ${this.app.storage.persistent ? 'A partida está salva neste aparelho.' : 'Este navegador bloqueou o armazenamento: a partida vale só até fechar a página.'}`;
    const choice = await dialog({
      title: 'Jogo pausado',
      wide: true,
      body: h('div.pausa',
        h('p', info),
        segmented({ label: 'Velocidade', value: set.speed, options: Object.entries(SPEEDS).map(([value, x]) => ({ value, label: x.label })), onchange: (speed) => this.app.configure({ speed }) }),
        range({ label: 'Volume', value: Math.round(set.volume * 100), min: 0, max: 100, format: (v) => `${v}%`, onchange: (v) => { this.app.configure({ volume: v / 100, sound: v > 0 }); this.audio.play('chips', 2); } }),
        toggle({ label: 'Animações', checked: set.animations, onchange: (animations) => this.app.configure({ animations }) }),
        s.mode !== 'training' && toggle({ label: 'Informações estratégicas', hint: 'Equidade, pot odds e sugestões na sua vez', checked: set.hints, onchange: (hints) => this.app.configure({ hints }) }),
        h('details.pausa-ranking', h('summary', 'Ranking das mãos'), rankingList(true)),
        !isKnockout(s) && missing > 0 && !betweenHands && h('p.campo-dica', 'Para completar suas fichas, pause entre duas mãos.')),
      actions: [
        { label: 'Continuar', value: 'resume', kind: 'ouro' },
        ...(canTopUp ? [{ label: `Completar ${chips(missing)} fichas`, value: 'topup' }] : []),
        { label: 'Salvar e ir ao menu', value: 'menu' },
        { label: s.mode === 'tournament' ? 'Abandonar torneio' : 'Encerrar partida', value: 'quit', kind: 'perigo' },
      ],
      dismiss: 'resume',
    });
    this.pauseOpen = false;
    if (choice === 'menu') { this.nav.go('menu'); return; }
    if (choice === 'quit' && (await this.confirmQuit())) { this.controller.quit(); return; }
    if (choice === 'topup') {
      try {
        this.controller.buy(Math.min(missing, s.mode === 'training' ? missing : this.app.profile.bankroll));
        this.audio.play('chips', 5);
      } catch (error) { toast(/** @type {Error} */ (error).message); }
    }
    if (choice !== null) this.controller.unpause();
  }

  confirmQuit() {
    const s = this.session;
    const midHand = s.hand && s.hand.phase !== 'complete' && s.hand.players.some((p) => p.seat === this.mySeat && !p.folded);
    const text = s.mode === 'tournament'
      ? 'Você será eliminado na colocação atual e a entrada não é devolvida.'
      : `${midHand ? 'O que você já apostou nesta mão fica no pote. ' : ''}${s.mode === 'training' ? 'O treino termina aqui.' : `Suas fichas voltam para o saldo.`}`;
    return dialog({ title: s.mode === 'tournament' ? 'Abandonar o torneio?' : 'Encerrar a partida?', body: h('p', text), actions: [{ label: s.mode === 'tournament' ? 'Abandonar' : 'Encerrar', value: true, kind: 'perigo' }, { label: 'Voltar ao jogo', value: false }], dismiss: false });
  }
}

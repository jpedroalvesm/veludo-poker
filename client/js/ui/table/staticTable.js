/** Mesa parada que mostra um estado do jogo. Usada nas lições do tutorial. */
import { positionNames } from '../../../../shared/core/positions.js';
import { settledPots } from '../../../../shared/core/hand.js';
import { chipStack } from '../art/chips.js';
import { chips, fill, h } from '../dom.js';
import { playingCard } from '../components.js';
import { tableLayout } from './layout.js';
import { SeatView } from './seat.js';

export class StaticTable {
  /** @param {Array<any>} seats o assento 0 fica embaixo @param {{ onseat?: (seat: number) => void }} [o] */
  constructor(seats, { onseat } = {}) {
    this.seats = seats.map((s, seat) => new SeatView({ stack: 10000, ...s, seat }, s.kind === 'human'));
    if (onseat) this.seats.forEach((v, seat) => {
      v.el.classList.add('clicavel');
      v.el.setAttribute('role', 'button');
      v.el.tabIndex = 0;
      v.el.addEventListener('click', () => onseat(seat));
      v.el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onseat(seat); } });
    });
    this.felt = h('div.mesa', h('div.mesa-filete', h('div.mesa-feltro')));
    this.pot = h('div.pote.vazio');
    this.board = h('div.bordo');
    this.center = h('div.centro', this.pot, this.board);
    this.dealer = h('span.botao-dealer', { title: 'Botão do dealer' }, 'D');
    this.bets = this.seats.map(() => h('div.aposta', { hidden: true }));
    this.el = h('div.palco.palco-licao', this.felt, this.center, this.seats.map((v) => v.el), this.bets, this.dealer);
    this.button = 0;
    this.resizer = new ResizeObserver(() => this.place());
    this.resizer.observe(this.el);
  }

  place() {
    const { clientWidth: w, clientHeight: hgt } = this.el;
    if (!w) return;
    const l = tableLayout(w, hgt, this.seats.length, 0);
    for (const [k, v] of [['--u', l.u], ['--carta', l.card], ['--carta-heroi', l.heroCard]]) this.el.style.setProperty(/** @type {string} */ (k), `${v}px`);
    this.el.classList.toggle('retrato-vertical', l.portrait);
    this.el.classList.toggle('apertado', l.portrait || l.u < 0.75);
    const at = (el, p) => { el.style.left = `${p.x}px`; el.style.top = `${p.y}px`; };
    Object.assign(this.felt.style, { left: `${l.table.left}px`, top: `${l.table.top}px`, width: `${l.table.width}px`, height: `${l.table.height}px` });
    at(this.center, l.center);
    this.seats.forEach((v, i) => { at(v.el, l.places[i]); at(this.bets[i], l.places[i].bet); });
    at(this.dealer, l.places[this.button].button);
  }

  /** @param {number} button */
  setButton(button) {
    this.button = button;
    this.place();
  }

  /** @param {import('../../../../shared/core/hand.js').HandState} hand */
  show(hand) {
    const names = positionNames(hand.players.map((p) => p.seat), hand.blinds);
    const over = hand.phase === 'complete';
    hand.players.forEach((p) => {
      const v = this.seats[p.seat];
      const open = v.hero || (over && hand.result.showdown.some((s) => s.seat === p.seat && s.shown));
      v.clearHand();
      v.setPosition(names[p.seat]);
      v.setStack(p.stack, p.allIn);
      v.setFolded(p.folded);
      v.setTurn(hand.toAct === p.seat);
      if (!p.folded || v.hero) for (const c of p.hole) v.addCard(open ? c : null, { up: open, design: v.hero ? 'classic' : 'mini' });
      v.el.classList.toggle('revelado', open && !v.hero);
      const last = hand.actions.filter((a) => a.seat === p.seat && a.street === hand.phase).at(-1);
      if (p.folded) v.setAction('Fold', 'fold');
      else if (last) v.setAction({ check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise' }[last.type], last.type);
      fill(this.bets[p.seat], !over && p.bet > 0 && [h('span.aposta-fichas', { html: chipStack(p.bet, this.el.classList.contains('retrato-vertical') ? 1 : 2) }), h('span.aposta-valor', chips(p.bet))]);
      this.bets[p.seat].hidden = over || p.bet === 0;
    });
    while (this.board.children.length > hand.board.length) this.board.lastChild.remove();
    hand.board.slice(this.board.children.length).forEach((c) => this.board.append(playingCard(c)));
    const total = settledPots(hand).reduce((sum, p) => sum + p.amount, 0);
    this.pot.classList.toggle('vazio', over || total === 0);
    fill(this.pot, h('span.pote-texto', h('span', 'Pote'), h('strong', chips(total))));
    this.setButton(hand.blinds.button);
  }

  destroy() { this.resizer.disconnect(); }
}

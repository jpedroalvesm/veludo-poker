/** Um lugar à mesa: retrato, nome, fichas, cartas, posição e última ação. */
import { chips, chipsShort, fill, h, svg } from '../dom.js';
import { avatar } from '../art/avatars.js';
import { playingCard } from '../components.js';
import { POSITION_LONG } from '../../../../shared/core/positions.js';
import { STYLES } from '../../../../shared/ai/profiles.js';

/** Nome para espaços apertados: "Dra. Yara Nunes" → "Yara". @param {string} name */
const shortName = (name) => {
  const words = name.split(' ').filter((w) => !w.endsWith('.'));
  return words[0] === 'Tio' ? words.join(' ') : words[0] || name;
};

export class SeatView {
  /** @param {import('../../../../shared/game/session.js').Seat} seat @param {boolean} hero */
  constructor(seat, hero) {
    this.seat = seat;
    this.hero = hero;
    this.cards = h('div.lugar-cartas');
    this.ring = svg('<svg class="lugar-anel" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" class="anel-base"/><circle cx="50" cy="50" r="48" pathLength="100" class="anel-tempo"/></svg>');
    this.badge = h('span.lugar-posicao', { hidden: true });
    this.name = h('span.lugar-nome', h('span.nome-longo', seat.name), h('span.nome-curto', shortName(seat.name)));
    this.stack = h('span.lugar-fichas');
    this.action = h('span.lugar-acao', { hidden: true });
    this.odds = h('span.lugar-chance', { hidden: true });
    this.hand = h('span.lugar-mao', { hidden: true });
    this.presence = h('span.lugar-presenca', { hidden: true });
    this.clock = h('span.lugar-tempo', { hidden: true });
    this.el = h('div.lugar', { class: hero ? 'heroi' : '', title: hero ? undefined : seat.style ? `${seat.name}: ${STYLES[seat.style]?.summary ?? ''}` : seat.name },
      this.cards,
      h('div.lugar-retrato', h('span.moldura', seat.status === 'empty' ? {} : { html: avatar(seat.avatar) }), this.ring, this.presence, this.badge, this.clock),
      h('div.lugar-placa', this.name, this.stack),
      this.action, this.hand, this.odds);
    this.setStack(seat.stack);
    if (seat.status === 'empty') {
      this.el.classList.add('vago');
      this.el.title = 'Lugar vago';
      this.stack.textContent = 'Vago';
    }
  }

  /** @param {number} amount */
  setStack(amount, allIn = false) {
    this.amount = amount;
    this.stack.textContent = allIn && amount === 0 ? 'All-in' : this.hero ? chips(amount) : chipsShort(amount);
    this.stack.classList.toggle('tudo', allIn && amount === 0);
  }

  /** @param {string|null} name */
  setPosition(name) {
    this.badge.hidden = !name;
    this.badge.textContent = name || '';
    this.badge.title = name ? POSITION_LONG[name] : '';
    this.badge.dataset.posicao = name || '';
  }

  /** @param {string|null} text @param {string} [kind] */
  setAction(text, kind = '') {
    this.action.hidden = !text;
    this.action.textContent = text || '';
    this.action.dataset.tipo = kind;
  }

  setHand(text) {
    this.hand.hidden = !text;
    // No celular cabe só a categoria (“Dois pares”); o texto completo fica no registro da mesa.
    fill(this.hand, h('span.mao-longa', text || ''), h('span.mao-curta', (text || '').split(/[:,]/)[0]));
  }

  /** @param {number|null} p */
  setOdds(p) {
    this.odds.hidden = p === null;
    if (p !== null) this.odds.textContent = `${Math.round(p * 100)}%`;
  }

  setFolded(folded) { this.el.classList.toggle('fora-da-mao', folded); }
  setOut(out, place) {
    this.el.classList.toggle('eliminado', out);
    if (out && !this.el.classList.contains('vago')) this.stack.textContent = place ? `${place}º lugar` : 'Fora';
  }
  setWinner(on) { this.el.classList.toggle('vencedor', on); }

  /** Conexão de um participante online. @param {string|null} kind ausente, sem-conexao ou saiu @param {string} [text] */
  setPresence(kind, text = '') {
    this.presence.hidden = !kind;
    this.presence.dataset.tipo = kind || '';
    if (this.presence.textContent !== text) this.presence.textContent = text;
  }

  /** Segundos que restam para decidir. @param {number|null} seconds */
  setClock(seconds) {
    this.clock.hidden = seconds === null;
    if (seconds !== null) this.clock.textContent = String(seconds);
  }

  /** @param {boolean} on @param {number} [ms] duração do anel; 0 = sem contagem @param {number} [left] quanto ainda resta dela */
  setTurn(on, ms = 0, left = ms) {
    this.el.classList.toggle('na-vez', on);
    const arc = this.ring.querySelector('.anel-tempo');
    arc.getAnimations().forEach((a) => a.cancel());
    this.timer = null;
    if (on && ms > 0) this.timer = arc.animate([{ strokeDashoffset: 0 }, { strokeDashoffset: 100 }], { duration: ms, fill: 'forwards', delay: left - ms });
  }

  /** @param {number|null} card @param {{ up?: boolean, design?: string }} o */
  addCard(card, o) {
    const el = playingCard(card, o);
    if (card !== null) el.dataset.carta = String(card);
    this.cards.append(el);
    return el;
  }

  clearHand() {
    this.cards.textContent = '';
    this.setAction(null);
    this.setHand(null);
    this.setOdds(null);
    this.setFolded(false);
    this.setWinner(false);
    this.el.classList.remove('revelado');
  }
}

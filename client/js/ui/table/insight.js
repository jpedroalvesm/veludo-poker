/** Painel da mão atual e das informações estratégicas. */
import { ACTION_LABEL, GRADES } from '../../training/coach.js';
import { CATEGORY_NAMES, describeHolding } from '../../../../shared/core/evaluator.js';
import { chips, fill, h, percent } from '../dom.js';

export class Insight {
  constructor() {
    this.hand = h('p.mao-atual', { 'aria-live': 'polite' });
    this.detail = h('div.dica');
    this.last = h('div.avaliacao');
    this.numbers = h('div.dica-numeros');
    this.el = h('section.leitura', { 'aria-label': 'Sua mão' }, this.hand, this.numbers, this.detail, this.last);
  }

  /** @param {number[]} hole @param {number[]} board @param {boolean} [folded] */
  setHand(hole, board, folded = false) {
    this.hand.textContent = hole.length < 2 ? '' : describeHolding(hole, board);
    this.hand.classList.toggle('apagada', folded);
  }

  /** @param {ReturnType<typeof import('../../training/coach.js').advise>|null} a @param {boolean} detailed */
  setAdvice(a, detailed) {
    if (!a) { fill(this.detail); fill(this.numbers); return; }
    fill(this.last);
    const best = a.best;
    const amount = best.amount ? ` ${chips(best.amount)}` : '';
    fill(this.numbers,
      h('div', h('span', 'Equidade'), h('strong', percent(a.equity))),
      a.potOdds > 0 && h('div', h('span', 'Pot odds'), h('strong', percent(a.potOdds))),
      a.draw.outs > 0 && h('div', h('span', 'Outs'), h('strong', String(a.draw.outs))));
    fill(this.detail,
      h('div.balanca', { title: 'Equidade estimada e equidade exigida para pagar' },
        h('i', { style: { width: `${a.equity * 100}%` } }), a.potOdds > 0 && h('b', { style: { left: `${a.potOdds * 100}%` } })),
      h('p.dica-acao', h('strong', `Sugestão: ${ACTION_LABEL[best.type]}${amount}`), h('span', a.reason)),
      detailed && h('details.chances', { open: this.chancesOpen, ontoggle: (e) => { this.chancesOpen = e.target.open; } }, h('summary', 'Chance de cada mão no river'),
        h('ul', a.finals.map((p, i) => ({ p, i })).filter((x) => x.p >= 0.005).reverse().map(({ p, i }) =>
          h('li', h('span', CATEGORY_NAMES[i]), h('i', h('b', { style: { width: `${p * 100}%` } })), h('em', percent(p)))))));
  }

  /** @param {import('../../training/coach.js').Review} r */
  setReview(r) {
    const label = GRADES[r.grade];
    const better = r.grade === 'best' || r.grade === 'good' ? '' : ` Melhor: ${ACTION_LABEL[r.best]}${r.bestAmount ? ` ${chips(r.bestAmount)}` : ''}.`;
    fill(this.last, h('p', { dataset: { nota: r.grade } }, h('strong', `${ACTION_LABEL[r.action]}: ${label.label}.`), `${better} ${r.note}`));
  }

  clear() {
    fill(this.numbers);
    fill(this.detail);
    fill(this.last);
  }
}

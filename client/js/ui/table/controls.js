/** Controles de aposta do jogador. */
import { button } from '../components.js';
import { chips, clamp, fill, h } from '../dom.js';
import { icon } from '../icons.js';

const PRESETS = [
  { label: '⅓', name: 'um terço do pote', size: 1 / 3 },
  { label: '½', name: 'metade do pote', size: 1 / 2 },
  { label: '¾', name: 'três quartos do pote', size: 3 / 4 },
  { label: 'Pote', name: 'o pote', size: 1 },
];

export class Controls {
  /** @param {{ onsound: (name: string) => void, onskip: () => void }} hooks */
  constructor({ onsound, onskip }) {
    this.onsound = onsound;
    this.onskip = onskip;
    this.el = h('section.controles', { 'aria-label': 'Suas ações' });
    /** @type {import('../../../../shared/ai/view.js').View|null} */
    this.view = null;
    this.pre = null;
    this.onKey = (e) => this.key(e);
    document.addEventListener('keydown', this.onKey);
  }

  destroy() {
    document.removeEventListener('keydown', this.onKey);
  }

  /** @param {import('../../../../shared/ai/view.js').View} view @param {(a: import('../../../../shared/core/rules.js').Action) => void} onaction */
  show(view, onaction) {
    this.view = view;
    this.onaction = onaction;
    this.pre = null;
    const { legal } = view;
    const sizing = legal.canBet || legal.canRaise;
    this.to = legal.minTo;

    const fold = button('Fold', { kind: 'acao fold', disabled: legal.canCheck, title: legal.canCheck ? 'Não há aposta a pagar' : 'Desistir da mão (F)', onclick: () => this.act({ type: 'fold' }) });
    const call = legal.canCheck
      ? button('Check', { kind: 'acao passar', title: 'Passar a vez (C)', onclick: () => this.act({ type: 'check' }) })
      : h('button.botao.acao.passar', { type: 'button', title: 'Pagar a aposta (C)', onclick: () => this.act({ type: 'call' }) },
        h('span', legal.callIsAllIn ? 'Call all-in' : 'Call'), h('strong', chips(legal.callAmount)));
    this.raiseButton = sizing && h('button.botao.acao.apostar', { type: 'button', title: 'Apostar o valor escolhido (R)', onclick: () => this.submitRaise() });
    const main = h('div.acoes', fold, call, this.raiseButton);
    main.classList.toggle('sem-aposta', !sizing);

    fill(this.el, sizing && legal.minTo < legal.maxTo && this.sizingRow(view), main);
    this.el.className = 'controles ativo';
    if (sizing) this.setAmount(legal.minTo);
  }

  /** @param {import('../../../../shared/ai/view.js').View} view */
  sizingRow(view) {
    const { legal } = view;
    this.presets = PRESETS.map((p) => {
      const to = this.presetValue(p.size);
      return h('button.atalho', {
        type: 'button', title: `Apostar ${p.name}`, disabled: to < legal.minTo,
        onclick: () => { this.onsound('toggle'); this.setAmount(to); }, dataset: { valor: to },
      }, p.label);
    });
    this.presets.push(h('button.atalho.tudo', { type: 'button', title: 'Apostar todas as fichas (A)', onclick: () => { this.onsound('toggle'); this.setAmount(legal.maxTo); }, dataset: { valor: legal.maxTo } }, 'All-in'));
    this.slider = h('input.deslizante', { type: 'range', id: 'valor-deslizante', min: 0, max: 1000, step: 1, value: 0, 'aria-label': 'Valor da aposta' });
    this.slider.addEventListener('input', () => {
      const t = Number(this.slider.value) / 1000;
      // Curva quadrática: mais precisão nos valores baixos, que são os mais usados.
      const raw = legal.minTo + (legal.maxTo - legal.minTo) * t * t;
      this.setAmount(t === 1 ? legal.maxTo : this.neat(raw), true);
    });
    this.field = h('input.valor-aposta', { type: 'text', id: 'valor-aposta', inputmode: 'numeric', autocomplete: 'off', 'aria-label': 'Valor da aposta em fichas' });
    this.field.addEventListener('focus', () => this.field.select());
    this.field.addEventListener('change', () => this.setAmount(Number(this.field.value.replace(/\D/g, '')) || 0));
    this.field.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { this.setAmount(Number(this.field.value.replace(/\D/g, '')) || 0); this.field.blur(); this.submitRaise(); }
      if (e.key === 'Escape') this.field.blur();
    });
    const step = (dir) => () => { this.onsound('tap'); this.setAmount(this.to + dir * view.bb); };
    return h('div.ajuste',
      h('div.atalhos', this.presets),
      h('div.ajuste-linha',
        h('button.passo', { type: 'button', 'aria-label': 'Diminuir um big blind', onclick: step(-1), html: icon('minus') }),
        this.slider,
        h('button.passo', { type: 'button', 'aria-label': 'Aumentar um big blind', onclick: step(1), html: icon('plus') }),
        this.field));
  }

  /** Aposta em fração do pote; em um raise, a fração conta depois de pagar. */
  presetValue(size) {
    const { legal, currentBet } = this.view;
    return Math.min(legal.maxTo, Math.round(currentBet + size * (legal.pot + legal.toCall)));
  }

  neat(value) {
    const unit = this.view.bb >= 100 ? 10 : this.view.bb >= 20 ? 5 : 1;
    return Math.round(value / unit) * unit;
  }

  /** @param {number} value @param {boolean} [fromSlider] */
  setAmount(value, fromSlider = false) {
    const { legal } = this.view;
    this.to = clamp(Math.round(value), legal.minTo, legal.maxTo);
    const all = this.to === legal.maxTo;
    fill(this.raiseButton, h('span', all ? 'All-in' : legal.canBet ? 'Bet' : 'Raise para'), h('strong', chips(this.to)));
    this.raiseButton.classList.toggle('tudo', all);
    if (!this.slider?.isConnected && !this.field) return;
    if (this.field) this.field.value = chips(this.to);
    if (this.slider) {
      const t = legal.maxTo > legal.minTo ? Math.sqrt((this.to - legal.minTo) / (legal.maxTo - legal.minTo)) : 1;
      if (!fromSlider) this.slider.value = String(Math.round(t * 1000));
      this.slider.style.setProperty('--p', `${t * 100}%`);
      this.slider.setAttribute('aria-valuetext', `${chips(this.to)} fichas`);
    }
    for (const p of this.presets || []) p.classList.toggle('escolhido', Number(p.dataset.valor) === this.to);
  }

  submitRaise() {
    const { legal } = this.view;
    if (!this.raiseButton) return;
    this.act({ type: legal.canBet ? 'bet' : 'raise', amount: this.to });
  }

  act(action) {
    if (!this.view) return;
    const done = this.onaction;
    this.view = null;
    this.onaction = null;
    this.idle();
    done(action);
  }

  /** Fora da vez: pré-ações, aviso ou um botão. @param {{ message?: string, pre?: boolean, skip?: boolean, action?: Element|null }} [o] */
  idle({ message = '', pre = false, skip = false, action = null } = {}) {
    this.view = null;
    this.presets = this.slider = this.field = this.raiseButton = null;
    if (!pre) this.pre = null;
    const option = (value, label, hint) => h('label.pre-acao', { title: hint },
      h('input', { type: 'checkbox', checked: this.pre === value, onchange: (e) => {
        this.pre = e.target.checked ? value : null;
        this.onsound('toggle');
        this.el.querySelectorAll('.pre-acao input').forEach((i) => { if (i !== e.target) i.checked = false; });
      } }), h('span', label));
    fill(this.el,
      message && h('p.espera', message),
      pre && h('div.pre-acoes', option('checkfold', 'Check ou fold', 'Passa se puder; senão, desiste'), option('check', 'Só check', 'Passa se ninguém apostar'), option('call', 'Pagar sempre', 'Paga a aposta, qualquer que seja o valor')),
      skip && button('Avançar mão', { icon: 'forward', kind: 'contorno', onclick: () => { this.onskip(); this.idle({ message: 'Avançando…' }); } }),
      action);
    this.el.className = 'controles';
  }

  /** Resolve a pré-ação escolhida, se ainda fizer sentido. @param {import('../../../../shared/ai/view.js').View} view */
  takePre(view) {
    const pre = this.pre;
    this.pre = null;
    if (pre === 'checkfold') return view.legal.canCheck ? { type: 'check' } : { type: 'fold' };
    if (pre === 'check' && view.legal.canCheck) return { type: 'check' };
    if (pre === 'call') return view.legal.canCheck ? { type: 'check' } : { type: 'call' };
    return null;
  }

  /** @param {KeyboardEvent} e */
  key(e) {
    if (!this.view || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    const { legal } = this.view;
    const k = e.key.toLowerCase();
    if (k === 'f' && !legal.canCheck) this.act({ type: 'fold' });
    else if (k === 'c' || (k === 'k' && legal.canCheck)) this.act({ type: legal.canCheck ? 'check' : 'call' });
    else if (k === 'r' || k === 'b') this.submitRaise();
    else if (k === 'a' && this.raiseButton) this.setAmount(legal.maxTo);
    else if (/^[1-4]$/.test(k) && this.raiseButton) this.setAmount(this.presetValue(PRESETS[Number(k) - 1].size));
    else if ((k === 'arrowup' || k === 'arrowdown') && this.raiseButton && document.activeElement !== this.slider) this.setAmount(this.to + (k === 'arrowup' ? 1 : -1) * this.view.bb);
    else return;
    e.preventDefault();
  }
}

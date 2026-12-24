/** Componentes reutilizados pelas telas. */
import { avatar } from './art/avatars.js';
import { cardBack, cardFace } from './art/cards.js';
import { LEVELS, STYLES } from '../../../shared/ai/profiles.js';
import { h } from './dom.js';
import { icon } from './icons.js';

let uid = 0;
export const nextId = (prefix) => `${prefix}-${++uid}`;

export const portrait = (id) => h('span.moldura', { html: avatar(id) });

/** Carta com frente e verso. @param {number|null} card @param {{ up?: boolean, design?: any, class?: string }} [o] */
export function playingCard(card, { up = true, design = 'classic', class: cls = '' } = {}) {
  const front = h('span.carta-frente', card === null ? {} : { html: cardFace(card, design) });
  const el = h('span.carta', { class: `${up && card !== null ? 'aberta' : ''} ${cls}` },
    h('span.carta-giro', front, h('span.carta-tras', { html: cardBack() })));
  return Object.assign(el, { reveal(c, d = design) { front.innerHTML = cardFace(c, d); el.classList.add('aberta'); } });
}

/** @param {string} label @param {{ onclick?: (e: Event) => void, icon?: any, kind?: string, disabled?: boolean, title?: string, id?: string }} [o] */
export function button(label, { onclick, icon: name, kind = '', disabled = false, title, id } = {}) {
  return h('button.botao', { type: 'button', class: kind, onclick, disabled, title, id },
    name && h('span.botao-icone', { html: icon(name) }), label && h('span', label));
}

/** Botão só com ícone. @param {any} name @param {string} label @param {(e: Event) => void} onclick */
export const iconButton = (name, label, onclick, extra = {}) =>
  h('button.botao-redondo', { type: 'button', 'aria-label': label, title: label, onclick, html: icon(name), ...extra });

/**
 * Escolha única apresentada como segmentos.
 * @param {{ label: string, value: any, options: Array<{ value: any, label: string, hint?: string }>, onchange: (v: any) => void, hideLabel?: boolean }} o
 */
export function segmented({ label, value, options, onchange, hideLabel }) {
  const name = nextId('opcao');
  const hint = h('p.campo-dica');
  const show = (v) => { hint.textContent = options.find((o) => o.value === v)?.hint || ''; };
  show(value);
  return h('fieldset.campo', { class: hideLabel ? 'sem-rotulo' : '' }, h('legend', label),
    h('div.segmentos', { class: options.length > 5 ? 'soltos' : options.map((o) => o.label).join('').length > 26 ? 'pares' : '' }, options.map((o, i) => h('label.segmento',
      h('input', { type: 'radio', name, id: `${name}-${i}`, checked: o.value === value, onchange: () => { show(o.value); onchange(o.value); } }),
      h('span', o.label)))),
    options.some((o) => o.hint) && hint);
}

/** @param {{ label: string, hint?: string, checked: boolean, onchange: (v: boolean) => void }} o */
export function toggle({ label, hint, checked, onchange }) {
  const id = nextId('chave');
  return h('label.chave', { for: id },
    h('span.chave-texto', h('span', label), hint && h('small', hint)),
    h('input', { type: 'checkbox', id, role: 'switch', checked, onchange: (e) => onchange(e.target.checked) }),
    h('span.chave-trilho'));
}

/** @param {{ label: string, value: number, min: number, max: number, step?: number, format?: (v: number) => string, onchange: (v: number) => void }} o */
export function range({ label, value, min, max, step = 1, format = String, onchange }) {
  const id = nextId('faixa');
  const out = h('output', { for: id }, format(value));
  const input = h('input.deslizante', { type: 'range', id, min, max, step, value });
  const paint = () => input.style.setProperty('--p', `${((Number(input.value) - min) / Math.max(1e-9, max - min)) * 100}%`);
  input.addEventListener('input', () => { out.textContent = format(Number(input.value)); paint(); onchange(Number(input.value)); });
  paint();
  return h('div.campo', h('label.campo-linha', { for: id }, h('span', label), out), input);
}

/** @param {{ label: string, value: number, options: Array<{ value: any, label: string }>, onchange: (v: any) => void, id?: string }} o */
export function select({ label, value, options, onchange, id = nextId('lista') }) {
  return h('div.campo', h('label', { for: id }, label),
    h('span.lista', h('select', { id, onchange: (e) => onchange(options[e.target.selectedIndex].value) },
      options.map((o) => h('option', { selected: o.value === value }, o.label)))));
}

/** @param {{ label: string, value: number, min: number, max: number, onchange: (v: number) => void, suffix?: string }} o */
export function numberField({ label, value, min, max, onchange, suffix }) {
  const id = nextId('numero');
  const input = h('input', { type: 'text', inputmode: 'numeric', id, value: String(value), autocomplete: 'off' });
  const commit = () => {
    const n = Math.round(Number(input.value.replace(/\D/g, '')));
    const v = Math.min(max, Math.max(min, n || min));
    input.value = String(v);
    onchange(v);
  };
  input.addEventListener('change', commit);
  return h('div.campo', h('label', { for: id }, label), h('span.entrada', input, suffix && h('span', suffix)));
}

export const styleTag = (style) => h('span.etiqueta', { title: STYLES[style].summary, dataset: { estilo: style } }, STYLES[style].label);
export const levelTag = (level) => h('span.nivel', { dataset: { nivel: level }, title: LEVELS[level].summary },
  h('span.nivel-pontos', { 'aria-hidden': 'true' }, Object.keys(LEVELS).map((k, i) => h('i', { class: i <= Object.keys(LEVELS).indexOf(level) ? 'cheio' : '' }))),
  LEVELS[level].label);

/** Cabeçalho comum das telas internas. */
export function pageHeader(title, onback, ...extra) {
  return h('header.topo', iconButton('back', 'Voltar', onback), h('h1', title), h('div.topo-extra', extra));
}

/**
 * Janela modal com foco preso. Devolve uma promessa com o valor do botão escolhido.
 * @param {{ title: string, body?: any, actions: Array<{ label: string, value: any, kind?: string }>, dismiss?: any, wide?: boolean }} o
 */
export function dialog({ title, body, actions, dismiss = null, wide = false }) {
  return new Promise((resolve) => {
    const id = nextId('titulo');
    const el = h('dialog.janela', { 'aria-labelledby': id, class: wide ? 'larga' : '' },
      h('h2', { id }, title), h('div.janela-corpo', body),
      h('div.janela-acoes', actions.map((a) => button(a.label, { kind: a.kind, onclick: () => close(a.value) }))));
    const close = (value) => {
      if (!el.isConnected) return;
      el.close();
      el.remove();
      resolve(value);
    };
    el.addEventListener('cancel', (e) => { e.preventDefault(); close(dismiss); });
    el.addEventListener('click', (e) => { if (e.target === el) close(dismiss); });
    document.body.append(el);
    el.showModal();
    Object.assign(el, { finish: close });
  });
}

/** Fecha janelas abertas (ao trocar de tela). */
export const closeDialogs = () => document.querySelectorAll('dialog.janela').forEach((d) => /** @type {any} */ (d).finish?.(null));

let toastTimer = 0;
/** Aviso breve no rodapé. @param {string} message */
export function toast(message) {
  let el = document.querySelector('.aviso');
  if (!el) document.body.append(el = h('div.aviso', { role: 'status' }));
  // Janelas modais ficam na camada superior; o aviso precisa entrar nela para aparecer.
  (document.querySelector('dialog[open]') || document.body).append(el);
  el.textContent = message;
  el.classList.add('visivel');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => el.classList.remove('visivel'), 3800);
}

export const emptyState = (title, text, action) => h('div.vazio', h('h2', title), h('p', text), action);

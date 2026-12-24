/** Auxiliares de DOM e formatação. */

/**
 * Cria um elemento. Atributos `on*` registram eventos; `html` insere SVG gerado pelo próprio jogo.
 * @param {string} tag nome com classes opcionais, ex.: "div.carta.virada"
 * @param {Record<string, any>|Node|string|Array<any>|null} [props]
 * @param {...any} children
 * @returns {any}
 */
export function h(tag, props, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (props && (props instanceof Node || typeof props !== 'object' || Array.isArray(props))) {
    children.unshift(props);
    props = null;
  }
  for (const [key, value] of Object.entries(props || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key === 'html') el.innerHTML = value;
    else if (key === 'class') el.className += (el.className ? ' ' : '') + value;
    else if (key === 'style' && typeof value === 'object') for (const p in value) el.style.setProperty(p, value[p]);
    else if (key === 'dataset') Object.assign(el.dataset, value);
    else if (key === 'value') /** @type {any} */ (el).value = value;
    else if (key === 'checked' || key === 'disabled' || key === 'selected') el[key] = value;
    else el.setAttribute(key, value === true ? '' : String(value));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(3)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : String(c));
  }
}

/** Troca o conteúdo de um elemento. @param {Element} el @param {...any} children */
export function fill(el, ...children) {
  el.textContent = '';
  append(el, children);
  return el;
}

/** Elemento a partir de SVG do próprio jogo. @param {string} markup @returns {any} */
export function svg(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild;
}

const number = new Intl.NumberFormat('pt-BR');
/** 1234567 → "1.234.567" @param {number} v */
export const chips = (v) => number.format(Math.round(v));
/** Valor curto para espaços apertados: 12.500 → "12,5 mil". @param {number} v */
export const chipsShort = (v) => {
  const a = Math.abs(v);
  if (a >= 1e6) return `${trim(v / 1e6)} mi`;
  if (a >= 100000) return `${trim(v / 1000)} mil`;
  return number.format(Math.round(v));
};
const trim = (v) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
/** Com sinal explícito. @param {number} v */
export const signed = (v) => (v > 0 ? `+${chips(v)}` : v < 0 ? `−${chips(-v)}` : '0');
/** @param {number|null} v @param {number} [digits] */
export const percent = (v, digits = 0) => (v === null || Number.isNaN(v) ? '–' : `${(v * 100).toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits })}%`);
/** @param {number|null} v @param {number} [digits] */
export const decimal = (v, digits = 1) => (v === null || !Number.isFinite(v) ? '–' : v.toLocaleString('pt-BR', { maximumFractionDigits: digits, minimumFractionDigits: digits }));
export const signedDecimal = (v, digits = 1) => (v === null ? '–' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${decimal(Math.abs(v), digits)}`);
/** @param {number} ms */
export function duration(ms) {
  const minutes = Math.floor(ms / 60000);
  if (minutes < 1) return `${Math.max(1, Math.round(ms / 1000))} s`;
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')}`;
}
export const dateTime = (t) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
export const plural = (n, one, many) => `${chips(n)} ${n === 1 ? one : many}`;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

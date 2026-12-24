/** Gráficos em SVG: curva de saldo e barras divergentes. */
import { chips, chipsShort, clamp, dateTime, fill, h, plural, signedDecimal } from './dom.js';

const NS = 'http://www.w3.org/2000/svg';
const s = (tag, attrs, ...children) => {
  const el = document.createElementNS(NS, tag);
  for (const k in attrs) el.setAttribute(k, String(attrs[k]));
  el.append(...children);
  return el;
};

/** Marcas "redondas" que cobrem o intervalo. */
function ticks(lo, hi, count) {
  const raw = (hi - lo) / count || 1;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw);
  const out = [];
  for (let v = Math.floor(lo / step) * step; v <= hi + step * 0.999; v += step) out.push(Math.round(v));
  return out;
}

const KIND = { start: 'Início', hand: 'Depois de uma mão', refill: 'Recarga de fichas', tournament: 'Fim de torneio', leave: 'Saída no meio da mão' };

/**
 * Evolução do saldo, ponto a ponto, na ordem em que as mãos foram jogadas.
 * @param {Array<{ t: number, v: number, k: string }>} points
 */
export function balanceChart(points) {
  const box = h('div.grafico', { role: 'group', 'aria-label': `Evolução do saldo: de ${chips(points[0].v)} a ${chips(points.at(-1).v)} fichas em ${points.length} registros`, tabindex: '0' });
  const tip = h('div.grafico-dica', { hidden: true });
  let index = points.length - 1;

  function draw() {
    const width = box.clientWidth, height = 260;
    if (!width) return;
    const left = 62, right = 14, top = 14, bottom = 28;
    const values = points.map((p) => p.v);
    let lo = Math.min(...values), hi = Math.max(...values);
    const pad = Math.max((hi - lo) * 0.08, hi * 0.01, 1);
    const marks = ticks(Math.max(0, lo - pad), hi + pad, 4);
    lo = marks[0]; hi = marks.at(-1);
    const x = (i) => left + (points.length === 1 ? 0.5 : i / (points.length - 1)) * (width - left - right);
    const y = (v) => top + (1 - (v - lo) / (hi - lo)) * (height - top - bottom);
    const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.v).toFixed(1)}`).join('');
    const last = points.length - 1;
    const svg = s('svg', { width, height, viewBox: `0 0 ${width} ${height}`, 'aria-hidden': 'true' },
      ...marks.flatMap((v) => [s('line', { x1: left, x2: width - right, y1: y(v), y2: y(v), class: 'grade' }), text(left - 10, y(v) + 4, chipsShort(v), 'end')]),
      text(left, height - 6, dateTime(points[0].t), 'start'),
      ...(points.length > 1 ? [text(width - right, height - 6, dateTime(points[last].t), 'end')] : []),
      s('path', { d: `${line}L${x(last)} ${y(lo)}L${x(0)} ${y(lo)}Z`, class: 'area' }), s('path', { d: line, class: 'linha' }),
      ...points.flatMap((p, i) => (p.k === 'refill' ? [s('circle', { cx: x(i), cy: y(p.v), r: 4, class: 'recarga' })] : [])),
      s('circle', { cx: x(last), cy: y(points[last].v), r: 4.5, class: 'fim' }));
    const cross = s('g', { class: 'mira', visibility: 'hidden' }, s('line', { y1: top, y2: height - bottom }), s('circle', { r: 5 }));
    svg.append(cross);

    const show = (i) => {
      index = clamp(i, 0, last);
      const p = points[index], px = x(index), py = y(p.v);
      cross.setAttribute('visibility', 'visible');
      const [rule, dot] = /** @type {any} */ (cross.children);
      rule.setAttribute('x1', String(px)); rule.setAttribute('x2', String(px));
      dot.setAttribute('cx', String(px)); dot.setAttribute('cy', String(py));
      fill(tip, h('strong', `${chips(p.v)} fichas`), h('span', KIND[p.k] || ''), h('span', dateTime(p.t)));
      tip.hidden = false;
      tip.style.left = `${clamp(px, 84, width - 84)}px`;
      tip.style.top = `${py > 92 ? py - 78 : py + 14}px`;
    };
    const hide = () => { cross.setAttribute('visibility', 'hidden'); tip.hidden = true; };
    const at = (e) => Math.round(((e.clientX - svg.getBoundingClientRect().left - left) / (width - left - right)) * last);
    svg.addEventListener('pointermove', (e) => show(at(e)));
    svg.addEventListener('pointerdown', (e) => show(at(e)));
    svg.addEventListener('pointerleave', hide);
    box.onfocus = () => { if (box.matches(':focus-visible')) show(index); };
    box.onblur = hide;
    box.onkeydown = (e) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, Home: -points.length, End: points.length }[e.key];
      if (step) { e.preventDefault(); show(index + step); }
    };
    fill(box, svg, tip);
  }
  new ResizeObserver(draw).observe(box);
  return box;
}

const text = (x, y, content, anchor) => s('text', { x, y, 'text-anchor': anchor }, content);

/**
 * Barras a partir de um zero central: ganho à direita, perda à esquerda.
 * @param {Array<{ label: string, value: number, hands: number, detail?: string }>} rows valores em big blinds
 */
export function divergingBars(rows) {
  const top = Math.max(...rows.map((r) => Math.abs(r.value)), 1);
  return h('div.divergente', { role: 'list' }, rows.map((r) => h('div.divergente-linha', { role: 'listitem', tabindex: '0', title: r.detail },
    h('span.divergente-nome', h('strong', r.label), h('small', plural(r.hands, 'mão', 'mãos'))),
    h('span.divergente-trilho', { 'aria-hidden': 'true' }, h('i', { class: r.value < 0 ? 'perda' : 'ganho', style: { width: `${(Math.abs(r.value) / top) * 50}%` } })),
    h('span.divergente-valor', `${signedDecimal(r.value)} bb`))));
}

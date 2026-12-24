/** Histórico de partidas e replay textual de cada mão. */
import { ACTION_LABEL, GRADES } from '../../training/coach.js';
import { describe } from '../../../../shared/core/evaluator.js';
import { positionNames } from '../../../../shared/core/positions.js';
import { button, emptyState, pageHeader, playingCard, portrait, segmented, select } from '../components.js';
import { chips, dateTime, fill, h, plural, signed } from '../dom.js';
import { MODE_LABEL } from '../table/tableScreen.js';
import { cardWord } from './results.js';

/** @type {Array<[string, string, number, number]>} */
const STREETS = [['preflop', 'Pré-flop', 0, 0], ['flop', 'Flop', 0, 3], ['turn', 'Turn', 3, 4], ['river', 'River', 4, 5]];
const VERB = { fold: 'desiste', check: 'passa', call: 'paga', bet: 'aposta', raise: 'aumenta para' };
const PAGE = 40;

export function historyScreen(app, nav, { tab = 'sessions', session = null }) {
  const body = h('div');
  const draw = () => fill(body, tab === 'sessions' ? sessionList(app, nav) : handList(app, nav, session, (v) => { session = v; draw(); }));
  draw();
  return { el: h('main.tela', pageHeader('Histórico', () => nav.go('menu')), h('div.pagina',
    segmented({ label: 'Mostrar', hideLabel: true, value: tab, options: [{ value: 'sessions', label: 'Partidas' }, { value: 'hands', label: 'Mãos' }], onchange: (v) => { tab = v; draw(); } }), body)) };
}

function sessionList(app, nav) {
  const list = [...app.sessions].reverse();
  if (!list.length) return emptyState('Nenhuma partida encerrada', 'Quando você terminar ou encerrar uma partida, o resultado fica guardado aqui.', button('Começar uma partida', { kind: 'ouro', onclick: () => nav.go('new', { mode: 'cash' }) }));
  return h('ul.lista', list.map((r) => h('li', h('button.lista-item', { type: 'button', onclick: () => nav.go('results', { record: r, past: true }) },
    h('span.lista-texto', h('strong', r.mode === 'tournament' && r.place ? `${MODE_LABEL[r.mode]}, ${r.place}º de ${r.entrants}` : MODE_LABEL[r.mode]),
      h('span.partes', [dateTime(r.startedAt), plural(r.hands, 'mão', 'mãos'), `Blinds ${r.blinds}`].map((t) => h('span', t)))),
    h('span.lista-faces', { 'aria-hidden': 'true' }, r.opponents.slice(0, 4).map((o) => portrait(o.avatar)), r.opponents.length > 4 && h('i', `+${r.opponents.length - 4}`)),
    h('span.lista-valor', { dataset: { sinal: r.mode === 'training' ? 0 : Math.sign(r.net) } }, r.mode === 'training' ? 'Treino' : signed(r.net))))));
}

function handList(app, nav, session, onfilter) {
  if (!app.hands.length) return emptyState('Nenhuma mão registrada', 'As últimas 300 mãos ficam guardadas com cartas, apostas e resultado.', button('Começar uma partida', { kind: 'ouro', onclick: () => nav.go('new', { mode: 'cash' }) }));
  const ids = [...new Set(app.hands.map((x) => x.session))].reverse();
  const label = (id) => { const x = app.hands.find((y) => y.session === id); return `${MODE_LABEL[x.mode]}, ${dateTime(x.t)}`; };
  const list = app.hands.filter((x) => !session || x.session === session).reverse();
  const items = h('ul.lista');
  let shown = 0;
  const more = button('Mostrar mais', { kind: 'contorno', onclick: () => grow() });
  const grow = () => {
    items.append(...list.slice(shown, shown + PAGE).map((x) => handRow(nav, x, session)));
    shown += PAGE;
    more.hidden = shown >= list.length;
  };
  grow();
  return h('div.historico-maos', select({ label: 'Partida', value: session, options: [{ value: null, label: 'Todas as partidas' }, ...ids.map((value) => ({ value, label: label(value) }))], onchange: onfilter }), items, more);
}

function handRow(nav, x, session) {
  const me = x.players.find((p) => p.seat === x.me);
  return h('li', h('button.lista-item', { type: 'button', onclick: () => nav.go('hand', { hand: x, session }) },
    h('span.lista-cartas', me.hole.map((c) => playingCard(c, { design: 'mini' }))),
    h('span.lista-texto', h('strong', `Mão ${x.no}`, h('span.cartas-texto', x.board.map(cardWord))), h('span.partes', [!session && MODE_LABEL[x.mode], dateTime(x.t), `Pote ${chips(x.pot)}`].filter(Boolean).map((t) => h('span', t)))),
    h('span.lista-valor', { dataset: { sinal: Math.sign(x.net) } }, signed(x.net))));
}

/** @param {any} app @param {any} nav @param {{ hand: import('../../stats/history.js').HandRecord, session: string|null }} params */
export function handScreen(app, nav, { hand, session = null }) {
  const list = app.hands.filter((x) => !session || x.session === session);
  const at = list.findIndex((x) => x.id === hand.id);
  const name = (seat) => h('span', { class: seat === hand.me ? 'eu' : '' }, seat === hand.me ? 'Você' : hand.players.find((p) => p.seat === seat).name);
  const positions = positionNames(hand.players.map((p) => p.seat), { button: hand.button, sb: hand.sbSeat, bb: hand.bbSeat, sbMark: hand.sbSeat });
  const go = (d) => () => nav.go('hand', { hand: list[at + d], session });
  const rows = STREETS.filter(([id, , , to]) => hand.actions.some((a) => a[0] === id) || (to > 0 && hand.board.length >= to));

  return { el: h('main.tela', pageHeader(`Mão ${hand.no}`, () => nav.go('history', { tab: 'hands', session })),
    h('div.pagina.mao-detalhe',
      h('p.introducao', `${MODE_LABEL[hand.mode]}, ${dateTime(hand.t)}. Blinds ${chips(hand.sb)}/${chips(hand.bb)}${hand.ante ? `, ante ${chips(hand.ante)}` : ''}. Resultado: `, h('strong', { dataset: { sinal: Math.sign(hand.net) } }, `${signed(hand.net)} fichas`), '.'),
      hand.board.length > 0 && h('div.mao-bordo', hand.board.map((c) => playingCard(c, { design: app.settings.cardFace }))),
      h('div.colunas',
        h('section', h('h2', 'Jogadores'), h('ul.mao-jogadores', hand.players.map((p) => {
          const pot = hand.pots.find((q) => q.shares[p.seat]);
          return h('li', portrait(p.avatar), h('span.lista-texto', h('strong', name(p.seat)), h('span.partes', [positions[p.seat], `${chips(p.start)} → ${chips(p.end)}`].filter(Boolean).map((t) => h('span', t)))),
            pot && h('span.etiqueta.ouro', pot.score === null ? 'Venceu' : describe(pot.score)),
            p.hole ? h('span.lista-cartas', p.hole.map((c) => playingCard(c, { design: 'mini' }))) : h('span.campo-dica', 'Não mostrou'));
        }))),
        h('section', h('h2', 'Ações'), rows.map(([id, label, from, to]) => h('div.mao-rua', h('h3', label, h('span.cartas-texto', hand.board.slice(from, to).map(cardWord))),
          h('ol', hand.actions.filter((a) => a[0] === id).map(([, seat, type, amount, total, allIn]) =>
            h('li', name(seat), ` ${VERB[type]}`, type === 'call' ? ` ${chips(amount)}` : type === 'bet' || type === 'raise' ? ` ${chips(total)}` : '', allIn ? ' (all-in)' : ''))))),
        h('div.mao-rua', h('h3', 'Resultado'), h('ol', hand.pots.map((p, i) => h('li', `${hand.pots.length === 1 ? 'Pote' : i === 0 ? 'Pote principal' : `Pote lateral ${i}`} de ${chips(p.amount)}: `,
          Object.entries(p.shares).map(([seat, v], k) => [k ? ', ' : '', name(Number(seat)), ` ${chips(v)}`]))))))),
      hand.review.length > 0 && h('section', h('h2', 'Análise das suas decisões'), h('ul.revisoes', hand.review.map((/** @type {any} */ d) => h('li', { dataset: { nota: d.grade } },
        h('div', h('strong', GRADES[d.grade].label), h('span', `${STREETS.find(([id]) => id === d.street)[1]}: ${ACTION_LABEL[d.action].toLowerCase()}${d.amount ? ` ${chips(d.amount)}` : ''}`)),
        h('p', d.grade === 'best' ? d.note : `Melhor opção: ${ACTION_LABEL[d.best].toLowerCase()}${d.bestAmount ? ` ${chips(d.bestAmount)}` : ''}. ${d.note}`))))),
      h('div.botoes', button('Mão anterior', { kind: 'contorno', disabled: at <= 0, onclick: go(-1) }), button('Próxima mão', { kind: 'contorno', disabled: at < 0 || at >= list.length - 1, onclick: go(1) })))) };
}

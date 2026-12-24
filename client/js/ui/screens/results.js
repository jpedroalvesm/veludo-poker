/** Resultado de uma partida encerrada. */
import { ACTION_LABEL, GRADES } from '../../training/coach.js';
import { cardText } from '../../../../shared/core/cards.js';
import { button, pageHeader, portrait } from '../components.js';
import { chips, decimal, duration, h, percent, signed } from '../dom.js';
import { MODE_LABEL } from '../table/tableScreen.js';
import { playAgain } from './newGame.js';

const STREET = { preflop: 'Pré-flop', flop: 'Flop', turn: 'Turn', river: 'River' };

/** @param {any} app @param {any} nav @param {{ record: import('../../stats/history.js').SessionRecord, session?: import('../../../../shared/game/session.js').Session, past?: boolean }} params */
export function resultsScreen(app, nav, { record, session, past = false }) {
  const [title, text] = headline(record);
  const facts = [
    ['Mãos jogadas', chips(record.hands)], ['Mãos vencidas', chips(record.handsWon)],
    ['Maior pote', chips(record.biggestPot)], ['Tempo de jogo', duration(record.playedMs)],
    record.mode === 'tournament' ? ['Prêmio', chips(record.returned)] : ['Fichas no fim', chips(record.returned)],
    [record.mode === 'tournament' ? 'Entrada' : 'Fichas compradas', chips(record.invested)],
    record.accuracy !== null && ['Decisões boas ou excelentes', percent(record.accuracy)],
  ].filter(Boolean);
  const hands = app.hands.some((x) => x.session === record.id);

  return { el: h('main.tela', pageHeader(past ? MODE_LABEL[record.mode] : 'Resultado', () => (past ? nav.back() : nav.go('menu'))),
    h('div.pagina.resultado',
      h('section.resultado-topo', h('h2', title), h('p', text),
        record.mode !== 'training' && h('p.resultado-saldo', { dataset: { sinal: Math.sign(record.net) } }, signed(record.net), h('span', ' fichas'))),
      h('dl.fatos', facts.map(([k, v]) => h('div', h('dt', k), h('dd', v)))),
      session && record.accuracy !== null && gradesBar(session.decisions),
      mistakes(session?.decisions || []),
      h('section', h('h2', record.mode === 'tournament' ? 'Classificação final' : 'A mesa no fim'),
        h('ol.classificacao', record.standings.map((s, i) => h('li', { class: s.me ? 'eu' : '' },
          h('span.classificacao-lugar', s.place ? `${s.place}º` : `${i + 1}º`), portrait(s.avatar), h('strong', s.me ? 'Você' : s.name),
          h('span', record.mode === 'tournament' ? (s.prize ? `${chips(s.prize)} fichas` : 'sem prêmio') : `${chips(s.stack)} fichas`))))),
      h('div.botoes', !past && button('Jogar de novo', { kind: 'ouro grande', onclick: () => playAgain(app, nav, record.mode) }),
        hands && button('Rever as mãos', { kind: 'contorno grande', onclick: () => nav.go('history', { tab: 'hands', session: record.id }) }),
        !past && button('Voltar ao menu', { kind: 'contorno grande', onclick: () => nav.go('menu') })))) };
}

const say = (action, amount) => `${ACTION_LABEL[action].toLowerCase()}${amount ? ` ${chips(amount)}` : ''}`;
export const cardWord = (c) => (typeof c === 'number' ? h('span.carta-texto', { class: `naipe-${'cdhs'[c & 3]}` }, cardText(c)) : h('i', c));

function headline(r) {
  if (r.mode === 'tournament') {
    if (r.place === 1) return ['Campeão do torneio', `Você eliminou a mesa e venceu ${r.entrants - 1} adversários.`];
    if (r.returned > 0) return [`${r.place}º lugar, na premiação`, `Entre ${r.entrants} jogadores, você terminou na faixa premiada.`];
    return [`${r.place}º lugar`, r.reason === 'encerrada' ? 'Você deixou o torneio antes do fim.' : 'Suas fichas acabaram antes da faixa de premiação.'];
  }
  if (r.mode === 'headsup') {
    const rival = r.opponents[0]?.name || 'o adversário';
    if (r.reason === 'completa') return r.net > 0 ? ['Duelo vencido', `${rival} ficou sem fichas.`] : ['Duelo perdido', `${rival} levou todas as suas fichas.`];
    return ['Duelo encerrado', `Você saiu antes de alguém ficar com tudo contra ${rival}.`];
  }
  if (r.mode === 'training') return ['Treino encerrado', `Resultado no treino: ${signed(r.net)} fichas, sem efeito no saldo.`];
  return [r.net > 0 ? 'Sessão no lucro' : r.net < 0 ? 'Sessão no prejuízo' : 'Sessão no zero a zero', 'As fichas da mesa voltaram para o seu saldo.'];
}

/** As decisões mais caras do treinamento. */
export function mistakes(decisions) {
  const errors = decisions.filter((d) => d.grade === 'mistake' || d.grade === 'inaccurate').sort((a, b) => b.loss - a.loss).slice(0, 6);
  return errors.length > 0 && h('section', h('h2', 'Onde você deixou mais fichas'), h('ul.revisoes', errors.map((d) => h('li', { dataset: { nota: d.grade } },
    h('div', h('strong', GRADES[d.grade].label), h('span', `Mão ${d.handNo}, ${STREET[d.street].toLowerCase()}`), h('span.cartas-texto', [...d.hole, ...(d.board.length ? ['·'] : []), ...d.board].map(cardWord))),
    h('p', `Você fez ${say(d.action, d.amount)}; o melhor era ${say(d.best, d.bestAmount)}. Custo estimado: ${decimal(d.loss)} bb.`), h('p.campo-dica', d.note)))));
}

/** Distribuição das notas das decisões. */
export function gradesBar(decisions) {
  const total = decisions.length;
  const counts = Object.keys(GRADES).map((k) => [k, decisions.filter((d) => d.grade === k).length]);
  return h('section', h('h2', 'Suas decisões'),
    h('div.notas-barra', { 'aria-hidden': 'true' }, counts.filter(([, n]) => n).map(([k, n]) => h('i', { dataset: { nota: k }, style: { 'flex-grow': String(n) } }))),
    h('ul.notas-legenda', counts.map(([k, n]) => h('li', { dataset: { nota: k } }, h('strong', `${GRADES[k].label}: ${n}`), h('span', `${percent(/** @type {number} */ (n) / total)}. ${GRADES[k].hint}.`)))));
}

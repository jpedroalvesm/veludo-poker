/** Estatísticas calculadas a partir das mãos jogadas. */
import { STYLES } from '../../../../shared/ai/profiles.js';
import { POSITION_LONG } from '../../../../shared/core/positions.js';
import { combine, indicators } from '../../stats/stats.js';
import { balanceChart, divergingBars } from '../charts.js';
import { button, emptyState, pageHeader, segmented } from '../components.js';
import { chips, decimal, fill, h, percent, plural, signed, signedDecimal } from '../dom.js';
import { MODE_LABEL } from '../table/tableScreen.js';

const REAL = ['cash', 'tournament', 'headsup'];
const FILTERS = [{ value: 'all', label: 'Todos' }, ...['cash', 'tournament', 'headsup', 'training'].map((value) => ({ value, label: MODE_LABEL[value] }))];
/** Faixas de referência para mesas de seis jogadores; no heads-up todos os números sobem. */
const GUIDE = [
  ['vpip', 'VPIP', percent, 'Mãos em que você colocou fichas por vontade própria antes do flop', '18% a 28%'],
  ['pfr', 'PFR', percent, 'Mãos em que você aumentou antes do flop', '14% a 23%'],
  ['threeBet', '3-bet', percent, 'Vezes em que reaumentou quando teve chance', '5% a 10%'],
  ['aggression', 'Fator de agressão', (v) => decimal(v, 1), 'Apostas e aumentos para cada call depois do flop', '2 a 4'],
  ['fold', 'Fold', percent, 'Mãos em que você desistiu em algum momento', '70% a 82%'],
  ['foldToBet', 'Fold diante de aposta', percent, 'Desistências quando alguém apostou depois do flop', '40% a 55%'],
  ['showdownRate', 'Ida ao showdown', percent, 'Flops vistos que chegaram ao showdown', '24% a 32%'],
  ['showdownWin', 'Vitória no showdown', percent, 'Showdowns em que você levou ao menos parte do pote', '48% a 56%'],
];

export function statsScreen(app, nav) {
  const body = h('div');
  let filter = 'all';
  const draw = () => {
    const modes = filter === 'all' ? REAL : [filter];
    const totals = combine(app.stats, modes);
    const n = indicators(totals);
    const sessions = modes.map((m) => app.stats.sessions[m]).reduce((a, b) => ({ played: a.played + b.played, won: a.won + b.won, profit: a.profit + b.profit }), { played: 0, won: 0, profit: 0 });
    if (!n.hands) {
      fill(body, emptyState(filter === 'all' ? 'Nenhuma mão jogada ainda' : `Nenhuma mão de ${MODE_LABEL[filter].toLowerCase()}`, 'Os números aparecem aqui depois da primeira mão, sempre calculados a partir do que você jogou.',
        button('Começar uma partida', { kind: 'ouro', onclick: () => nav.go('new', { mode: filter === 'all' ? 'cash' : filter }) })));
      return;
    }
    const byStyle = Object.entries(totals.styles).filter(([k]) => STYLES[k]).map(([k, v]) => ({ label: STYLES[k].label, value: v.netBb, hands: v.hands, detail: `${STYLES[k].label}: ganhou fichas em ${v.won} mãos e perdeu em ${v.lost}` })).sort((a, b) => b.value - a.value);
    const order = ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    const byPosition = Object.entries(totals.positions).sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0])).map(([k, v]) => ({ label: k, value: v.netBb, hands: v.hands, detail: POSITION_LONG[k] }));
    const curve = app.stats.curve;

    fill(body,
      h('dl.destaques',
        tile(filter === 'training' ? 'Resultado no treino' : 'Lucro em partidas encerradas', signed(sessions.profit), 'fichas', Math.sign(sessions.profit)),
        tile('Resultado por 100 mãos', signedDecimal(n.bbPer100), 'bb', Math.sign(n.bbPer100)),
        tile('Mãos jogadas', chips(n.hands), `${chips(totals.won)} vencidas`),
        tile('Taxa de vitória', percent(n.winRate, 1), 'das mãos'),
        tile('Maior pote', chips(totals.biggestPot), 'fichas'),
        tile('Partidas', chips(sessions.played), `${chips(sessions.won)} no lucro`)),
      n.hands < 200 && h('p.campo-dica', `Amostra pequena: com ${plural(n.hands, 'mão', 'mãos')}, a sorte ainda pesa mais que o estilo.`),
      filter !== 'training' && h('section', h('h2', 'Evolução do saldo'), curve.length > 1
        ? [balanceChart(curve), h('p.campo-dica', `Saldo do perfil somado às fichas em mesas abertas, em todos os modos.${curve.some((p) => p.k === 'refill') ? ' Os pontos dourados marcam recargas.' : ''}`)]
        : h('p.campo-dica', 'A curva começa na próxima mão valendo fichas do saldo.')),
      h('section', h('h2', 'Seu estilo'), h('table.tabela.indicadores',
        h('thead', h('tr', h('th', 'Indicador'), h('th.numero', 'Você'), h('th.numero', 'Referência'))),
        h('tbody', GUIDE.map(([key, label, format, text, guide]) => h('tr', h('th', { scope: 'row' }, h('strong', /** @type {string} */ (label)), h('small', /** @type {string} */ (text))),
          h('td.numero', h('strong', /** @type {Function} */ (format)(n[/** @type {string} */ (key)]))), h('td.numero', /** @type {string} */ (guide)))))),
      h('p.campo-dica', 'Referências para mesas de seis jogadores. Em heads-up, jogar muito mais mãos é o correto.')),
      h('div.colunas',
        h('section', h('h2', 'Contra cada perfil'), h('p.campo-dica', 'Fichas ganhas ou perdidas diretamente para cada estilo, em big blinds.'), divergingBars(byStyle)),
        h('section', h('h2', 'Por posição'), h('p.campo-dica', 'Resultado conforme o lugar em relação ao dealer, em big blinds.'), divergingBars(byPosition))),
      filter === 'all' && h('section', h('h2', 'Partidas por modo'), h('div.rolagem', h('table.tabela',
        h('thead', h('tr', h('th', 'Modo'), h('th.numero', 'Partidas'), h('th.numero', 'No lucro'), h('th.numero', 'Mãos'), h('th.numero', 'Resultado'))),
        h('tbody', REAL.map((m) => h('tr', h('th', { scope: 'row' }, MODE_LABEL[m]), h('td.numero', chips(app.stats.sessions[m].played)), h('td.numero', chips(app.stats.sessions[m].won)), h('td.numero', chips(app.stats.modes[m].model.hands)), h('td.numero', signed(app.stats.sessions[m].profit)))))))));
  };
  draw();
  return { el: h('main.tela', pageHeader('Estatísticas', () => nav.back()), h('div.pagina', segmented({ label: 'Modo', hideLabel: true, value: filter, options: FILTERS, onchange: (v) => { filter = v; draw(); } }), body)) };
}

const tile = (label, value, unit, sign = 0) => h('div', h('dt', label), h('dd', { dataset: { sinal: sign } }, value, h('span', ` ${unit}`)));

/** Resultado da partida online: classificação, números e, no treinamento, a revisão das decisões. */
import { button, pageHeader, portrait } from '../ui/components.js';
import { chips, duration, h, plural, signed } from '../ui/dom.js';
import { gradesBar, mistakes } from '../ui/screens/results.js';
import { MODE_LABEL } from '../ui/table/tableScreen.js';
import { confirmLeave } from './people.js';

const KNOCKOUT = ['tournament', 'headsup'];

export function onlineResultsScreen(app, nav, { record, decisions = [] }) {
  /** @type {import('./connection.js').Online} */
  const online = nav.online;
  const knockout = KNOCKOUT.includes(record.mode);
  const mine = record.standings.find((s) => s.id === online.player.id);
  const [title, text] = headline(record, mine);
  const value = (s) => (record.mode === 'tournament' ? (s.prize ? `${chips(s.prize)} fichas` : 'sem prêmio') : record.mode === 'headsup' ? (s.place === 1 ? 'venceu' : '') : [h('b', { dataset: { sinal: Math.sign(s.net) } }, signed(s.net)), h('span.so-largo', ` · ficou com ${chips(s.stack)}`)]);
  return {
    el: h('main.tela', pageHeader('Resultado', () => nav.go('room'), h('span.etiqueta', `Sala ${online.room?.code ?? ''}`)), h('div.pagina.resultado',
      h('section.resultado-topo', h('h2', title), h('p', text),
        mine && !knockout && h('p.resultado-saldo', { dataset: { sinal: Math.sign(mine.net) } }, signed(mine.net), h('span', ' fichas')),
        mine && record.mode === 'tournament' && mine.prize > 0 && h('p.resultado-saldo', { dataset: { sinal: 1 } }, chips(mine.prize), h('span', ' fichas de prêmio'))),
      h('dl.fatos.fatos-online', [['Modo', MODE_LABEL[record.mode]], ['Mãos jogadas', chips(record.hands)], ['Tempo de jogo', duration(record.playedMs)], ['Participantes', chips(record.standings.length)]]
        .map(([k, v]) => h('div', h('dt', k), h('dd', v)))),
      decisions.length > 0 && gradesBar(decisions), mistakes(decisions),
      h('section', h('h2', knockout ? 'Classificação final' : 'Resultado de cada um'),
        h('ol.classificacao', record.standings.map((s, i) => h('li', { class: s === mine ? 'eu' : '' },
          h('span.classificacao-lugar', `${s.place || i + 1}º`), portrait(s.avatar), h('strong', s === mine ? 'Você' : s.name, s.kind === 'bot' && h('small', ' bot')), h('span', value(s)))))),
      h('div.botoes', button('Voltar à sala', { kind: 'ouro grande', onclick: () => nav.go('room') }), button('Sair da sala', { kind: 'contorno grande', onclick: () => confirmLeave(online) })),
      h('p.campo-dica', 'As fichas são virtuais, sem valor em dinheiro, e não mudam o saldo do modo Solo.'))),
  };
}

function headline(r, mine) {
  const winner = r.standings[0];
  const early = r.reason === 'encerrada';
  if (r.mode === 'tournament' || r.mode === 'headsup') {
    const duel = r.mode === 'headsup';
    if (!mine) return [`${winner.name} venceu`, `Foram ${plural(r.hands, 'mão', 'mãos')} até o fim.`];
    if (mine.place === 1) return [duel ? 'Duelo vencido' : 'Campeão do torneio', early ? 'A partida foi encerrada com você na frente em fichas.' : duel ? 'Todas as fichas são suas.' : `Você terminou à frente de ${plural(r.standings.length - 1, 'adversário', 'adversários')}.`];
    if (duel) return ['Duelo perdido', early ? `A partida foi encerrada com ${winner.name} na frente.` : `${winner.name} levou todas as fichas.`];
    return [`${mine.place}º lugar${mine.prize ? ', na premiação' : ''}`, `${winner.name} venceu o torneio.`];
  }
  if (r.mode === 'training') return ['Treino encerrado', 'O treinamento não conta no placar da sala.'];
  if (!mine) return ['Fim da partida', `${winner.name} teve o melhor resultado.`];
  if (mine === winner && mine.net > 0) return ['Melhor resultado da mesa', 'Ninguém ganhou mais fichas nesta partida.'];
  return [mine.net > 0 ? 'Partida no lucro' : mine.net < 0 ? 'Partida no prejuízo' : 'Partida no zero a zero', `${winner.name} teve o melhor resultado.`];
}

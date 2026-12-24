/** Ranking das mãos, do mais forte ao mais fraco, com exemplos e frequências reais. */
import { parseCards } from '../../../../shared/core/cards.js';
import { h } from '../dom.js';
import { pageHeader, playingCard } from '../components.js';

/** `odds`: chance de terminar com a mão ao usar sete cartas (133.784.560 combinações). */
export const RANKING = [
  { name: 'Royal flush', cards: 'As Ks Qs Js Ts', used: 5, text: 'Sequência de dez a ás, toda do mesmo naipe. Não existe mão melhor.', odds: '1 em 30.940' },
  { name: 'Straight flush', cards: '9h 8h 7h 6h 5h', used: 5, text: 'Cinco cartas seguidas do mesmo naipe. Vence a que termina na carta mais alta.', odds: '1 em 3.591' },
  { name: 'Quadra', cards: 'Qc Qd Qh Qs 7d', used: 4, text: 'Quatro cartas do mesmo valor. A quinta carta desempata.', odds: '1 em 595' },
  { name: 'Full house', cards: 'Ks Kh Kd 9c 9s', used: 5, text: 'Uma trinca e um par. Compara-se primeiro a trinca, depois o par.', odds: '1 em 39' },
  { name: 'Flush', cards: 'Ad Jd 8d 6d 2d', used: 5, text: 'Cinco cartas do mesmo naipe, em qualquer ordem. Vence a carta mais alta.', odds: '1 em 33' },
  { name: 'Sequência', cards: 'Tc 9d 8s 7h 6c', used: 5, text: 'Cinco cartas seguidas de naipes diferentes. O ás vale antes do 2 ou depois do rei.', odds: '1 em 22' },
  { name: 'Trinca', cards: '8c 8d 8s Kh 4c', used: 3, text: 'Três cartas do mesmo valor. As duas restantes desempatam.', odds: '1 em 21' },
  { name: 'Dois pares', cards: 'Jh Jc 5s 5d Ac', used: 4, text: 'Dois pares diferentes. Vence o par mais alto, depois o segundo, depois a carta restante.', odds: '1 em 4,3' },
  { name: 'Par', cards: 'As Ad Qc 8h 3s', used: 2, text: 'Duas cartas do mesmo valor. As outras três desempatam.', odds: '1 em 2,3' },
  { name: 'Carta alta', cards: 'Kd Jc 9s 6h 2c', used: 1, text: 'Nenhuma combinação. Vale a carta mais alta, e assim por diante.', odds: '1 em 5,7' },
];

/** @param {boolean} [compact] versão curta, usada no menu de pausa */
export const rankingList = (compact = false) => h('ol.ranking', { class: compact ? 'compacto' : '' }, RANKING.map((r, i) => {
  const cards = parseCards(r.cards);
  return h('li', h('span.ranking-ordem', { 'aria-hidden': 'true' }, String(i + 1)),
    h('div.ranking-cartas', cards.map((c, k) => playingCard(c, { design: compact ? 'mini' : 'classic', class: k < r.used ? '' : 'apagada' }))),
    h('div.ranking-texto', h('h3', r.name), !compact && h('p', r.text)),
    !compact && h('p.ranking-chance', h('strong', r.odds), h('span', 'até o river')));
}));

export function rankingsScreen(app, nav) {
  return { el: h('main.tela', pageHeader('Ranking das mãos', () => nav.back()),
    h('div.pagina', h('p.introducao', 'Use a melhor combinação de cinco cartas entre as suas duas e as cinco da mesa. Os naipes têm o mesmo peso: se as cinco cartas empatam em valor, o pote é dividido.'), rankingList())) };
}

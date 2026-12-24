/**
 * Treinador: sugere jogadas e avalia as decisões do jogador.
 * Usa a mesma visão pública dos bots; nunca consulta as cartas dos adversários.
 *
 * @typedef {'best'|'good'|'inaccurate'|'mistake'} Grade
 * @typedef {{
 *   handNo: number, street: string, action: string, amount: number|null, best: string, bestAmount: number|null,
 *   grade: Grade, loss: number, equity: number, potOdds: number, note: string, hole: number[], board: number[]
 * }} Review
 */
import { handClass } from '../../../shared/core/cards.js';
import { positionNames, POSITION_LONG } from '../../../shared/core/positions.js';
import { analyze } from '../../../shared/ai/bot.js';
import { fastRng } from '../../../shared/ai/equity.js';
import { LEVELS } from '../../../shared/ai/profiles.js';

const NEUTRAL = { width: 1, raiseShare: 1, threeBet: 1, aggression: 0, calling: 0, bluff: 1, trap: 0, margin: 0 };
const SKILL = { ...LEVELS.expert, noise: 0, rollouts: 2600, runouts: 100, adapt: 0.6 };

export const GRADES = {
  best: { label: 'Excelente', hint: 'A melhor linha, ou equivalente a ela' },
  good: { label: 'Boa', hint: 'Perde muito pouco valor' },
  inaccurate: { label: 'Imprecisa', hint: 'Havia uma opção claramente melhor' },
  mistake: { label: 'Erro', hint: 'Custa caro no longo prazo' },
};

export const ACTION_LABEL = { fold: 'Fold', check: 'Check', call: 'Call', bet: 'Bet', raise: 'Raise', allin: 'All-in' };

const percent = (x) => `${Math.round(x * 100)}%`;

/**
 * @param {import('../../../shared/ai/view.js').View} view
 * @param {number} [extra] valor adicional de aposta a avaliar
 */
export function advise(view, extra) {
  const analysis = analyze(view, NEUTRAL, SKILL, fastRng((Math.random() * 2 ** 31) | 0), extra);
  const ranked = [...analysis.options].sort((a, b) => b.score - a.score);
  return { ...analysis, best: ranked[0], ranked, reason: explain(view, analysis, ranked[0]) };
}

/** Explicação em uma ou duas frases, com os números que a sustentam. */
function explain(view, a, best) {
  const eq = percent(a.equity), need = percent(a.potOdds);
  const spot = positionNames(view.players.map((p) => p.seat), view.blinds)[view.seat];
  if (a.percentile !== null) {
    const hand = handClass(view.hole[0], view.hole[1]);
    const top = Math.max(1, Math.round(a.percentile * 100));
    if (a.raiserWidth === null) {
      const range = Math.round(a.target * 100);
      if (best.type === 'raise' || best.type === 'bet') return `${hand} está entre as ${top}% melhores mãos. Em ${POSITION_LONG[spot]}, vale abrir com cerca de ${range}% delas.`;
      if (best.type === 'check') return `${hand} não é forte o bastante para aumentar aqui, e ver o flop é de graça.`;
      if (best.type === 'call') return `${hand} joga bem barato e em pote múltiplo, mas não sustenta um aumento.`;
      return `${hand} fica fora dos cerca de ${range}% de mãos que compensam abrir em ${POSITION_LONG[spot]}.`;
    }
    const range = Math.max(1, Math.round(a.raiserWidth * 100));
    const base = `Quem aumentou representa cerca de ${range}% das mãos; contra elas, ${hand} tem ${eq} de equidade`;
    if (best.type === 'raise') return `${base}. É o bastante para reaumentar por valor${best.foldChance > 0.3 ? ` e ainda faz desistir em ~${percent(best.foldChance)} das vezes` : ''}.`;
    if (best.type === 'call') return `${base}, acima dos ${need} exigidos pelo pote.`;
    return `${base}. Pagar exige ${need}, mas a mão é dominada com frequência e realiza pouco disso${a.inPosition ? '' : ' fora de posição'}.`;
  }
  // Com muitos adversários, ter bem mais que a fatia justa do pote já é apostar por valor.
  const share = 1 / view.players.filter((p) => !p.folded).length;
  const ahead = a.equity > 0.55 || (a.equity > share * 1.4 && best.foldChance < 0.3);
  const outs = a.draw.outs ? ` Seu projeto tem cerca de ${a.draw.outs} outs.` : '';
  switch (best.type) {
    case 'bet': return ahead
      ? `Você tem ${eq} de equidade: aposte por valor antes que o bordo piore.${outs}`
      : `Com ${eq} de equidade, apostar ganha o pote na hora em ~${percent(best.foldChance)} das vezes.${outs}`;
    case 'raise': return ahead
      ? `${eq} de equidade contra o range de quem apostou: aumente e construa o pote.`
      : `Semiblefe: ~${percent(best.foldChance)} de chance de desistência somados a ${eq} de equidade.${outs}`;
    case 'call': return `Pagar exige ${need} e você tem ${eq} contra o range estimado.${outs}`;
    case 'check': return a.equity > 0.55
      ? `Você está à frente em ${eq} das vezes, mas poucas mãos piores pagariam uma aposta.`
      : `Com ${eq} de equidade, controle o pote e veja a próxima carta sem custo.${outs}`;
    default: return a.equity > a.potOdds
      ? `O pote pede ${need} e você tem ${eq}, mas novas apostas nas próximas ruas consomem essa margem.${outs}`
      : `O pote pede ${need} e você tem apenas ${eq} contra o range de quem apostou.${outs}`;
  }
}

/**
 * Avalia a ação escolhida pelo jogador.
 * @param {import('../../../shared/ai/view.js').View} view situação antes da ação
 * @param {{ type: string, amount?: number }} action
 * @returns {Review}
 */
export function review(view, action) {
  const sized = action.type === 'bet' || action.type === 'raise';
  const advice = advise(view, sized ? action.amount : undefined);
  const same = advice.options.filter((o) => (sized ? o.type === 'bet' || o.type === 'raise' : o.type === action.type));
  const chosen = sized
    ? same.sort((a, b) => Math.abs(a.amount - action.amount) - Math.abs(b.amount - action.amount))[0]
    : same[0];
  const loss = chosen ? Math.max(0, advice.best.score - chosen.score) : 0;
  const pot = view.legal.pot;
  // A simulação tem margem de erro: diferenças pequenas contam como acerto.
  const scale = loss / Math.max(pot, 2 * view.bb);
  const grade = scale < 0.07 ? 'best' : scale < 0.15 ? 'good' : scale < 0.32 ? 'inaccurate' : 'mistake';
  return {
    handNo: view.handNo, street: view.phase, action: action.type, amount: sized ? action.amount : null,
    best: advice.best.type, bestAmount: advice.best.amount ?? null, grade, loss: loss / view.bb,
    equity: advice.equity, potOdds: advice.potOdds, note: advice.reason,
    hole: view.hole, board: view.board,
  };
}

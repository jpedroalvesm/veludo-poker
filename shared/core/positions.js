/** Botão, blinds e nomes das posições. */

/**
 * Próximo assento ocupado em sentido horário.
 * @param {number} from @param {number[]} seats assentos ativos
 */
export function nextSeat(from, seats) {
  const sorted = [...seats].sort((a, b) => a - b);
  return sorted.find((s) => s > from) ?? sorted[0];
}

/** Assentos em ordem horária começando logo após `from`. @param {number} from @param {number[]} seats */
export function seatsAfter(from, seats) {
  const sorted = [...seats].sort((a, b) => a - b);
  return [...sorted.filter((s) => s > from), ...sorted.filter((s) => s <= from)];
}

/**
 * @typedef {{ button: number, sb: number|null, bb: number, sbMark: number }} Blinds
 * `sbMark` guarda o assento do small blind mesmo quando ele está vazio (small blind morto).
 */

/** Primeira mão da partida. @param {number} button @param {number[]} active @returns {Blinds} */
export function firstBlinds(button, active) {
  if (active.length < 2) throw new Error('São necessários ao menos dois jogadores');
  if (active.length === 2) {
    return { button, sb: button, bb: nextSeat(button, active), sbMark: button };
  }
  const sb = nextSeat(button, active);
  return { button, sb, bb: nextSeat(sb, active), sbMark: sb };
}

/**
 * Cash game: o botão avança para o próximo jogador ativo.
 * @param {Blinds} prev @param {number[]} active
 */
export const moveButton = (prev, active) => firstBlinds(nextSeat(prev.button, active), active);

/**
 * Torneio: regra do botão morto. O big blind sempre avança um jogador; o small blind ocupa o
 * lugar do último big blind e o botão, o do último small blind, ainda que estejam vazios.
 * Assim ninguém paga o big blind duas vezes seguidas nem escapa dele após uma eliminação.
 * @param {Blinds} prev @param {number[]} active @returns {Blinds}
 */
export function deadButton(prev, active) {
  const bb = nextSeat(prev.bb, active);
  if (active.length === 2) {
    const other = active.find((s) => s !== bb);
    return { button: other, sb: other, bb, sbMark: other };
  }
  return { button: prev.sbMark, sb: active.includes(prev.bb) ? prev.bb : null, bb, sbMark: prev.bb };
}

const EARLY_NAMES = {
  0: [], 1: ['CO'], 2: ['UTG', 'CO'], 3: ['UTG', 'HJ', 'CO'], 4: ['UTG', 'MP', 'HJ', 'CO'],
  5: ['UTG', 'UTG+1', 'MP', 'HJ', 'CO'], 6: ['UTG', 'UTG+1', 'MP', 'LJ', 'HJ', 'CO'],
  7: ['UTG', 'UTG+1', 'UTG+2', 'MP', 'LJ', 'HJ', 'CO'],
};

export const POSITION_LONG = {
  BTN: 'Botão (dealer)', SB: 'Small blind', BB: 'Big blind', UTG: 'Primeiro a agir (UTG)',
  'UTG+1': 'Segundo a agir', 'UTG+2': 'Terceiro a agir', MP: 'Posição intermediária', LJ: 'Lojack', HJ: 'Hijack', CO: 'Cutoff',
};

/**
 * Nome da posição de cada assento.
 * @param {number[]} seats @param {Blinds} blinds @returns {Record<number, string>}
 */
export function positionNames(seats, blinds) {
  /** @type {Record<number, string>} */
  const names = {};
  if (seats.includes(blinds.button)) names[blinds.button] = 'BTN';
  if (blinds.sb !== null && blinds.sb !== blinds.button) names[blinds.sb] = 'SB';
  names[blinds.bb] = 'BB';
  const others = seatsAfter(blinds.bb, seats).filter((s) => !names[s]);
  others.forEach((seat, i) => { names[seat] = EARLY_NAMES[others.length]?.[i] ?? 'CO'; });
  return names;
}

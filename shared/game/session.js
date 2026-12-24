/**
 * Sessão de jogo: a sequência de mãos de uma mesa, em qualquer modo.
 * Estado JSON puro; cuida de botão, blinds, eliminações, recompras e classificação.
 * Vale para o Solo (um humano, no navegador) e para o Online (`online: true`, no servidor), em que
 * há vários humanos, lugares vagos (`empty`), ausentes que guardam as fichas sem receber cartas (`away`)
 * e a partida continua sem quem saiu.
 *
 * @typedef {'cash'|'tournament'|'headsup'|'training'} Mode
 * @typedef {{
 *   seat: number, id: string, kind: 'human'|'bot', name: string, avatar: string,
 *   style?: string, level?: string, stack: number, status: 'active'|'out'|'away'|'empty',
 *   invested: number, rebuys: number, place: number|null, prize: number, recentNet?: number
 * }} Seat
 * @typedef {{
 *   mode: Mode, sb: number, bb: number, stack: number, buyIn: number, pace?: string,
 *   antes?: boolean, rising?: boolean, clock: number, ante?: number, rebuys?: boolean
 * }} SessionConfig
 * @typedef {{
 *   version: 1, id: string, online?: boolean, mode: Mode, config: SessionConfig, seats: Seat[],
 *   blinds: import('../core/positions.js').Blinds|null, handNo: number, levelIndex: number,
 *   handsAtLevel: number, hand: import('../core/hand.js').HandState|null,
 *   status: 'playing'|'finished', startedAt: number, updatedAt: number, playedMs: number,
 *   models: Record<string, any>, seed: number, biggestPot: number, humanWon: number,
 *   decisions: any[], endReason: string|null, settledHand: number
 * }} Session
 */
import { freshDeck } from '../core/cards.js';
import { applyAction, createHand } from '../core/hand.js';
import { deadButton, firstBlinds, moveButton } from '../core/positions.js';
import { shuffle } from '../core/rng.js';
import { PACES, blindLevel, payouts } from './structure.js';

export const HUMAN_ID = 'voce';
export const MAX_SEATS = 10;

/**
 * @param {SessionConfig} config
 * @param {Array<Pick<Seat, 'id'|'kind'|'name'|'avatar'|'style'|'level'>>} players em ordem de assento
 * @param {import('../core/rng.js').Rng} rng @param {number} [now]
 * @returns {Session}
 */
export function createSession(config, players, rng, now = Date.now()) {
  if (players.length < 2 || players.length > MAX_SEATS) throw new Error(`A mesa comporta de 2 a ${MAX_SEATS} jogadores.`);
  if (!(config.bb > 0) || !(config.sb > 0) || config.sb > config.bb) throw new Error('Blinds inválidos.');
  if (config.stack < config.bb * 2) throw new Error('O stack inicial precisa cobrir ao menos 2 big blinds.');
  return {
    version: 1,
    id: `${now.toString(36)}-${rng.int(0x7fffffff).toString(36)}`,
    mode: config.mode,
    config,
    seats: players.map((p, seat) => ({
      ...p, seat, stack: config.stack, status: 'active', invested: config.buyIn, rebuys: 0, place: null, prize: 0,
    })),
    blinds: null, handNo: 0, levelIndex: 0, handsAtLevel: 0, hand: null, status: 'playing',
    startedAt: now, updatedAt: now, playedMs: 0, models: {}, seed: rng.int(0x7fffffff),
    biggestPot: 0, humanWon: 0, decisions: [], endReason: null, settledHand: 0,
  };
}

/** Partidas em que quem perde tudo está fora. @param {Session} session */
export const isKnockout = (session) => session.mode === 'tournament' || session.mode === 'headsup';
/** @param {Session} session */
export const human = (session) => session.seats.find((s) => s.kind === 'human');
/** @param {Session} session */
export const activeSeats = (session) => session.seats.filter((s) => s.status === 'active');

/** Blinds em vigor. @param {Session} session */
export function currentLevel(session) {
  const { config } = session;
  if (session.mode === 'tournament' || config.rising) {
    return blindLevel(config.bb, session.levelIndex, session.mode === 'tournament' && config.antes);
  }
  return { index: 0, sb: config.sb, bb: config.bb, ante: config.ante || 0 };
}

/** Mãos restantes até o próximo nível, ou null se os blinds são fixos. @param {Session} session */
export function handsToNextLevel(session) {
  if (session.mode !== 'tournament' && !session.config.rising) return null;
  return PACES[session.config.pace || 'regular'].hands - session.handsAtLevel;
}

/**
 * Embaralha e distribui a próxima mão.
 * @param {Session} session @param {import('../core/rng.js').Rng} rng
 */
export function startHand(session, rng) {
  if (session.status !== 'playing') throw new Error('A partida já terminou.');
  if (session.hand && session.hand.phase !== 'complete') throw new Error('Ainda há uma mão em andamento.');
  const active = activeSeats(session);
  if (active.length < 2) throw new Error('Não há adversários suficientes.');
  const next = handsToNextLevel(session);
  let levelUp = false;
  if (next !== null && next <= 0) {
    session.levelIndex++;
    session.handsAtLevel = 0;
    levelUp = true;
  }
  const level = currentLevel(session);
  const seats = active.map((s) => s.seat);
  if (!session.blinds) session.blinds = firstBlinds(seats[rng.int(seats.length)], seats);
  else session.blinds = isKnockout(session) ? deadButton(session.blinds, seats) : moveButton(session.blinds, seats);

  session.handNo++;
  session.handsAtLevel++;
  const { hand, events } = createHand({
    handNo: session.handNo, sb: level.sb, bb: level.bb, ante: level.ante, blinds: session.blinds,
    players: active.map((s) => ({ seat: s.seat, id: s.id, stack: s.stack })),
    deck: shuffle(freshDeck(), rng),
  });
  session.hand = hand;
  if (levelUp) events.unshift({ t: 'level', level });
  return events;
}

/** @param {Session} session @param {number} seat @param {import('../core/rules.js').Action} action */
export const act = (session, seat, action) => applyAction(session.hand, seat, action);

/**
 * Leva o resultado da mão para a sessão: stacks, eliminações e fim de partida.
 * @param {Session} session
 * @returns {{ eliminated: Seat[], rebought: Seat[], finished: boolean }}
 */
export function settleHand(session) {
  const { hand } = session;
  if (!hand || hand.phase !== 'complete') throw new Error('A mão ainda não terminou.');
  for (const p of hand.players) {
    const seat = session.seats[p.seat];
    seat.stack = p.stack;
    // Memória curta do resultado: influencia apenas o humor do perfil imprevisível.
    seat.recentNet = Math.round((seat.recentNet || 0) * 0.7) + p.stack - p.startStack;
  }

  const me = session.online ? null : human(session);
  const mine = me && hand.players.find((p) => p.seat === me.seat);
  const won = mine ? hand.result.pots.reduce((sum, pot) => sum + (pot.shares[me.seat] || 0), 0) : 0;
  if (won > 0) {
    session.humanWon++;
    session.biggestPot = Math.max(session.biggestPot, won);
  }

  const busted = hand.players.filter((p) => p.stack === 0).map((p) => session.seats[p.seat]);
  const eliminated = [];
  const rebought = [];
  if (isKnockout(session)) {
    placeEliminated(session, busted, hand);
    eliminated.push(...busted);
  } else {
    for (const seat of busted) {
      if (seat.kind === 'bot' && session.config.rebuys !== false) {
        rebuy(session, seat.seat, session.config.stack);
        rebought.push(seat);
      } else if (session.online) seat.status = 'out'; // fica fora até recomprar
    }
  }

  return { eliminated, rebought, finished: isKnockout(session) && finishIfDecided(session) };
}

/**
 * Encerra a disputa quando resta um jogador ou quando nenhum humano segue nela.
 * @param {Session} session
 */
function finishIfDecided(session) {
  const alive = activeSeats(session);
  if (alive.length === 1) alive[0].place = 1;
  // Sem humanos na disputa, o restante é classificado pela ordem de fichas do momento.
  else if (!alive.some((s) => s.kind === 'human')) [...alive].sort((x, y) => y.stack - x.stack).forEach((s, i) => { s.place = i + 1; });
  else return false;
  finish(session, alive.length === 1 ? 'completa' : 'eliminado');
  return true;
}

/**
 * Quem cai na mesma mão é classificado pelo stack com que a iniciou.
 * @param {Session} session @param {Seat[]} busted
 */
function placeEliminated(session, busted, hand) {
  const start = (s) => hand.players.find((p) => p.seat === s.seat).startStack;
  const remaining = activeSeats(session).length - busted.length;
  [...busted].sort((x, y) => start(y) - start(x)).forEach((seat, i, list) => {
    seat.status = 'out';
    const tiedWith = list.findIndex((other) => start(other) === start(seat));
    seat.place = remaining + 1 + tiedWith;
  });
}

/** @param {Session} session @param {string} reason */
function finish(session, reason) {
  session.status = 'finished';
  session.endReason = reason;
  if (session.mode === 'tournament') {
    const pool = session.config.buyIn * session.seats.length;
    const prizes = payouts(pool, session.seats.length);
    // Colocações empatadas dividem a soma dos prêmios que ocupariam.
    for (let place = 1; place <= session.seats.length; place++) {
      const tied = session.seats.filter((s) => s.place === place);
      if (!tied.length) continue;
      const total = tied.reduce((sum, _, i) => sum + (prizes[place - 1 + i] || 0), 0);
      tied.forEach((s, i) => { s.prize = Math.floor(total / tied.length) + (i < total % tied.length ? 1 : 0); });
    }
  } else {
    for (const s of session.seats) s.prize = s.stack;
  }
}

/**
 * Compra fichas entre mãos (cash game e treino).
 * @param {Session} session @param {number} seatNo @param {number} amount
 */
export function rebuy(session, seatNo, amount) {
  const seat = session.seats[seatNo];
  if (isKnockout(session)) throw new Error('Este modo não permite recompra.');
  if (session.hand && session.hand.phase !== 'complete') throw new Error('A recompra só ocorre entre mãos.');
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error('Valor de recompra inválido.');
  if (seat.stack + amount > maxStack(session)) throw new Error('A recompra excede o limite da mesa.');
  seat.stack += amount;
  seat.invested += amount;
  seat.rebuys++;
  seat.status = 'active';
}

// ------------------------------------------------ mesas online

/** Lugar vago numa mesa online. @param {number} seat @returns {Seat} */
export const emptySeat = (seat) => ({
  seat, id: '', kind: 'human', name: '', avatar: '', stack: 0, status: 'empty', invested: 0, rebuys: 0, place: null, prize: 0,
});

/** @param {Session} session */
const betweenHands = (session) => !session.hand || session.hand.phase === 'complete';

/**
 * Ocupa um lugar vago entre mãos (cash game e treino).
 * @param {Session} session @param {number} seatNo @param {Pick<Seat, 'id'|'kind'|'name'|'avatar'|'style'|'level'>} player
 * @param {{ stack: number, invested: number, rebuys: number }} chips fichas trazidas: novas ou as de quem está voltando
 */
export function takeSeat(session, seatNo, player, chips) {
  if (isKnockout(session)) throw new Error('A disputa já começou.');
  if (!betweenHands(session)) throw new Error('Só é possível sentar entre mãos.');
  if (session.seats[seatNo]?.status !== 'empty') throw new Error('Este lugar está ocupado.');
  session.seats[seatNo] = { ...emptySeat(seatNo), ...player, ...chips, status: chips.stack > 0 ? 'active' : 'out' };
}

/**
 * Tira alguém da mesa entre mãos. No cash, o lugar vaga e a pessoa leva as fichas; em torneio e
 * heads-up, sai na colocação atual e suas fichas deixam o jogo.
 * @param {Session} session @param {number} seatNo @returns {boolean} se a partida terminou
 */
export function withdraw(session, seatNo) {
  if (!betweenHands(session)) throw new Error('A saída só ocorre entre mãos.');
  const seat = session.seats[seatNo];
  if (!isKnockout(session)) {
    session.seats[seatNo] = emptySeat(seatNo);
    return false;
  }
  if (seat.status !== 'active' || session.status !== 'playing') return false;
  seat.place = activeSeats(session).length;
  seat.status = 'out';
  seat.stack = 0;
  return finishIfDecided(session);
}

/** Anula a mão em andamento: cada um recebe de volta o que apostou. @param {Session} session */
export function voidHand(session) {
  if (betweenHands(session)) return;
  for (const p of session.hand.players) session.seats[p.seat].stack = p.startStack;
  session.hand = null;
}

/** Encerra a partida por decisão do anfitrião ou falta de jogadores. @param {Session} session */
export function closeOnline(session) {
  if (session.status === 'finished') return;
  voidHand(session);
  if (isKnockout(session)) [...activeSeats(session)].sort((x, y) => y.stack - x.stack).forEach((s, i) => { s.place = i + 1; });
  finish(session, 'encerrada');
}

/** Teto de fichas ao recomprar: o stack inicial da mesa. @param {Session} session */
export const maxStack = (session) => session.config.stack;

/**
 * O jogador deixa a mesa. No torneio, abandona na colocação atual; nos demais modos leva as fichas.
 * @param {Session} session
 */
export function leave(session) {
  if (session.status === 'finished') return;
  const me = human(session);
  forfeitHand(session);
  if (session.mode === 'tournament') {
    const alive = activeSeats(session);
    me.status = 'out';
    me.place = alive.length;
    alive.filter((s) => s !== me).sort((x, y) => y.stack - x.stack).forEach((s, i) => { s.place = i + 1; });
  } else if (session.mode === 'headsup') {
    [...session.seats].sort((x, y) => y.stack - x.stack).forEach((s, i) => { s.place = i + 1; });
  }
  finish(session, 'encerrada');
}

/**
 * Saindo no meio de uma mão, o que já está no pote fica com os adversários.
 * @param {Session} session
 */
function forfeitHand(session) {
  const { hand } = session;
  if (!hand || hand.phase === 'complete') return;
  const me = human(session);
  const pot = hand.players.reduce((sum, p) => sum + p.committed + p.dead, 0);
  for (const p of hand.players) session.seats[p.seat].stack = p.stack;
  const heir = hand.players.find((p) => p.seat !== me.seat && !p.folded) ?? hand.players.find((p) => p.seat !== me.seat);
  session.seats[heir.seat].stack += pot;
  session.hand = null;
}

/** Resultado líquido do jogador em fichas virtuais. @param {Session} session */
export function humanNet(session) {
  const me = human(session);
  return (session.status === 'finished' ? me.prize : me.stack) - me.invested;
}

/**
 * Regras de aposta do No-Limit Hold'em: o que cada jogador pode fazer e se uma ação é válida.
 * Não altera o estado; quem altera é `hand.js`.
 * @typedef {import('./hand.js').HandState} HandState
 * @typedef {'fold'|'check'|'call'|'bet'|'raise'|'allin'} ActionType
 * @typedef {{ type: ActionType, amount?: number }} Action `amount` é o total da rodada ("aumentar para").
 * @typedef {{
 *   seat: number, toCall: number, callAmount: number, pot: number,
 *   canCheck: boolean, canCall: boolean, canBet: boolean, canRaise: boolean,
 *   minTo: number, maxTo: number, callIsAllIn: boolean
 * }} LegalActions
 */

export class IllegalActionError extends Error {
  /** @param {string} code @param {string} message */
  constructor(code, message) {
    super(message);
    this.name = 'IllegalActionError';
    this.code = code;
  }
}

/** Total de fichas no centro, incluindo as apostas da rodada. @param {HandState} hand */
export const potTotal = (hand) => hand.players.reduce((sum, p) => sum + p.committed + p.dead, 0);

/** @param {HandState} hand @param {number} seat */
export const playerAt = (hand, seat) => hand.players.find((p) => p.seat === seat);

/**
 * O jogador pode aumentar? Um all-in menor que um aumento completo não reabre a ação para
 * quem já agiu, a menos que os all-ins curtos somem um aumento completo desde a última ação dele.
 * @param {HandState} hand @param {import('./hand.js').HandPlayer} player
 */
export function raiseIsOpen(hand, player) {
  if (player.actedAt === null) return true;
  return hand.currentBet - player.actedAt >= hand.minRaise;
}

/** @param {HandState} hand @returns {LegalActions|null} */
export function legalActions(hand) {
  if (hand.toAct === null) return null;
  const me = playerAt(hand, hand.toAct);
  const toCall = Math.max(0, hand.currentBet - me.bet);
  const maxTo = me.bet + me.stack;
  // Alguém ainda pode responder a um aumento?
  const opponentsWithChips = hand.players.some((p) => p !== me && !p.folded && !p.allIn);
  const canIncrease = me.stack > toCall && opponentsWithChips && raiseIsOpen(hand, me);
  const minTo = Math.min(hand.currentBet + hand.minRaise, maxTo);
  return {
    seat: me.seat,
    toCall,
    callAmount: Math.min(toCall, me.stack),
    pot: potTotal(hand),
    canCheck: toCall === 0,
    canCall: toCall > 0,
    canBet: canIncrease && hand.currentBet === 0,
    canRaise: canIncrease && hand.currentBet > 0,
    minTo,
    maxTo,
    callIsAllIn: toCall >= me.stack,
  };
}

/**
 * Valida e normaliza uma ação: all-in vira call, bet ou raise conforme o caso.
 * @param {HandState} hand @param {number} seat @param {Action} action
 * @returns {{ type: Exclude<ActionType, 'allin'>, amount: number }}
 */
export function validateAction(hand, seat, action) {
  const fail = (code, message) => { throw new IllegalActionError(code, message); };
  if (hand.toAct === null) fail('HAND_OVER', 'Não há ação pendente nesta mão.');
  if (seat !== hand.toAct) fail('OUT_OF_TURN', 'Ainda não é a vez deste jogador.');
  const legal = legalActions(hand);

  let { type, amount } = action;
  if (type === 'allin') {
    if (legal.callIsAllIn) type = 'call';
    else if (legal.canBet) { type = 'bet'; amount = legal.maxTo; }
    else if (legal.canRaise) { type = 'raise'; amount = legal.maxTo; }
    else fail('RAISE_CLOSED', 'A ação não foi reaberta: só é possível pagar ou desistir.');
  }

  switch (type) {
    case 'fold':
      return { type, amount: 0 };
    case 'check':
      if (!legal.canCheck) fail('CANNOT_CHECK', `Há uma aposta de ${legal.toCall} a pagar.`);
      return { type, amount: 0 };
    case 'call':
      if (!legal.canCall) fail('NOTHING_TO_CALL', 'Não há aposta a pagar.');
      return { type, amount: legal.callAmount };
    case 'bet':
    case 'raise': {
      if (type === 'bet' && hand.currentBet > 0) fail('MUST_RAISE', 'Já existe uma aposta: use raise.');
      if (type === 'raise' && hand.currentBet === 0) fail('MUST_BET', 'Ainda não há aposta: use bet.');
      if (!(legal.canBet || legal.canRaise)) {
        fail('RAISE_CLOSED', 'Não é possível aumentar nesta situação.');
      }
      if (!Number.isSafeInteger(amount)) fail('INVALID_AMOUNT', 'O valor da aposta deve ser inteiro.');
      if (amount > legal.maxTo) fail('OVER_STACK', 'A aposta excede as fichas disponíveis.');
      if (amount < legal.minTo) fail('BELOW_MINIMUM', `A aposta mínima é ${legal.minTo}.`);
      return { type, amount };
    }
    default:
      return fail('UNKNOWN_ACTION', `Ação desconhecida: ${type}`);
  }
}

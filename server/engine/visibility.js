/**
 * Fronteira do sigilo. Tudo o que sai da mesa para um navegador passa por aqui.
 * As cópias são montadas campo a campo com o que é permitido (e nunca apagando o que é proibido): um campo
 * novo no motor fica invisível até ser incluído. Baralho, cartas alheias, força das mãos não mostradas,
 * semente e modelos dos adversários não têm caminho para o cliente.
 */

/** @param {object} source @param {string[]} keys */
const pick = (source, keys) => Object.fromEntries(keys.filter((k) => source[k] !== undefined).map((k) => [k, source[k]]));

/** As cartas deste jogador já foram abertas para todos? @param {import('../../shared/core/hand.js').HandState} hand */
const isOpen = (hand, player) => (hand.revealed && !player.folded) || Boolean(hand.result?.showdown.some((e) => e.seat === player.seat && e.shown));

/** @param {import('../../shared/core/hand.js').HandState} hand @param {number|null} viewer */
function visibleHand(hand, viewer) {
  return {
    ...pick(hand, ['handNo', 'sb', 'bb', 'ante', 'phase', 'currentBet', 'minRaise', 'raises', 'toAct', 'aggressor', 'revealed']),
    blinds: { ...hand.blinds }, board: hand.board.slice(), actions: hand.actions.map((a) => ({ ...a })),
    players: hand.players.map((p) => ({
      ...pick(p, ['seat', 'id', 'startStack', 'stack', 'folded', 'allIn', 'bet', 'committed', 'dead', 'actedAt']),
      hole: p.seat === viewer || isOpen(hand, p) ? p.hole.slice() : [null, null],
    })),
    result: hand.result && {
      pots: hand.result.pots.map((p) => pick(p, ['amount', 'eligible', 'contributions', 'shares', 'score'])),
      showdown: hand.result.showdown.map((e) => visibleEntry(e, viewer)),
      net: { ...hand.result.net },
    },
  };
}

/** Quem não mostrou as cartas também não revela a força que tinha. */
const visibleEntry = (e, viewer) => ({ seat: e.seat, shown: e.shown, score: e.shown || e.seat === viewer ? e.score : null });

/**
 * Partida vista por um jogador (ou por quem só assiste, com `viewer` nulo).
 * @param {import('../../shared/game/session.js').Session} session @param {number|null} viewer
 */
export function visibleSession(session, viewer) {
  return {
    ...pick(session, ['version', 'id', 'online', 'mode', 'handNo', 'levelIndex', 'handsAtLevel', 'status', 'startedAt', 'endReason']),
    config: { ...session.config }, blinds: session.blinds && { ...session.blinds },
    seats: session.seats.map((s) => pick(s, ['seat', 'id', 'kind', 'name', 'avatar', 'style', 'level', 'stack', 'status', 'invested', 'rebuys', 'place', 'prize'])),
    hand: session.hand && visibleHand(session.hand, viewer),
  };
}

/** Campos públicos de cada lance. Lances fora desta lista não são enviados. */
const EVENT_FIELDS = {
  level: ['level'], 'hand-start': ['handNo'], post: ['seat', 'kind', 'amount', 'stack', 'allIn'], deal: ['order'], turn: ['seat'],
  action: ['street', 'seat', 'type', 'amount', 'to', 'toCall', 'pot', 'raises', 'allIn', 'stack'],
  uncalled: ['seat', 'amount', 'stack'], collect: ['pots'], reveal: ['hands'], street: ['phase', 'cards', 'board'],
  award: ['index', 'count', 'amount', 'shares', 'score', 'stacks'], 'hand-end': ['net'],
  summary: ['eliminated', 'rebought', 'showdown'], auto: ['seat', 'why', 'type'],
};

/** @param {any[]} events @param {number|null} viewer */
export function visibleEvents(events, viewer) {
  return events.flatMap((e) => {
    if (e.t === 'showdown') return [{ t: e.t, hands: e.hands.map((x) => ({ ...visibleEntry(x, viewer), cards: x.shown ? x.cards : null })) }];
    const fields = EVENT_FIELDS[e.t];
    return fields ? [{ t: e.t, ...pick(e, fields) }] : [];
  });
}

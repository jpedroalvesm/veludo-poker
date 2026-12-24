/**
 * Ritmo da mesa. O servidor espera a animação de cada lance antes de abrir o relógio do próximo jogador,
 * para que ninguém perca tempo de decisão vendo cartas voarem. Valores em milissegundos, na velocidade normal.
 */

const EVENT = {
  level: () => 1450,
  'hand-start': () => 450,
  post: () => 260,
  deal: (e) => (2 * e.order.length - 1) * 78 + 640,
  action: (e) => (e.allIn && e.type !== 'fold' ? 780 : 420),
  uncalled: () => 330,
  collect: () => 510,
  street: (e, run) => (e.phase === 'flop' ? 1300 : 850) + (run.revealed ? (e.phase === 'river' ? 900 : 600) : 0),
  reveal: (e, run) => { run.revealed = true; return 1200; },
  showdown: (e, run) => 280 + e.hands.reduce((ms, x) => ms + (x.shown ? (run.revealed ? 130 : 540) : 220), 0),
  award: (e) => (e.score === null ? 1080 : 2000),
  summary: (e) => (e.showdown ? 1300 : 300) + 1450 * e.eliminated.length + 900,
};

/** Quanto a mesa leva para mostrar uma sequência de lances. @param {any[]} events @param {boolean} [revealed] cartas já abertas antes dela */
export function presentationMs(events, revealed = false) {
  const run = { revealed };
  return events.reduce((ms, e) => ms + (EVENT[e.t]?.(e, run) ?? 0), 0);
}

/**
 * Tempo de reflexão de um bot. Depende só do que é público, para não entregar a força da mão.
 * @param {import('../../shared/ai/view.js').View} view @param {import('../../shared/core/rng.js').Rng} rng
 */
export function thinkMs(view, rng) {
  const pressure = view.legal.toCall > 0 ? Math.min(1, view.legal.toCall / Math.max(1, view.legal.pot)) : 0;
  return 520 + (view.board.length ? 250 : 0) + pressure * 900 + rng.float() * 700;
}

export const SPEED_FACTOR = { slow: 1.6, normal: 1, fast: 0.55, turbo: 0.25 };

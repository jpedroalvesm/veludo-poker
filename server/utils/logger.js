/** Registro simples no console, sem dados sensíveis (tokens, senhas e cartas nunca passam por aqui). */
const LEVELS = { silencio: 0, erro: 1, aviso: 2, info: 3, detalhe: 4 };

/** @param {string} level @returns {{ error: Function, warn: Function, info: Function, debug: Function }} */
export function createLogger(level = 'info') {
  const limit = LEVELS[level] ?? LEVELS.info;
  const line = (rank, out) => (message, extra) => {
    if (rank > limit) return;
    const time = new Date().toLocaleTimeString('pt-BR');
    out(`[${time}] ${message}`, ...(extra === undefined ? [] : [extra]));
  };
  return { error: line(1, console.error), warn: line(2, console.warn), info: line(3, console.log), debug: line(4, console.log) };
}

/** Erro previsto, com texto que pode ser mostrado ao jogador. */
export class UserError extends Error {
  /** @param {string} code @param {string} message @param {object} [extra] dados públicos que ajudam a tela a reagir */
  constructor(code, message, extra) {
    super(message);
    this.name = 'UserError';
    this.code = code;
    this.extra = extra;
  }
}

/** Validação e limpeza do que chega do navegador. Nada do cliente é usado sem passar por aqui. */
import { UserError } from './errors.js';
import { CODE_ALPHABET, CODE_LENGTH } from './random.js';

// Caracteres de controle, invisíveis e de inversão de texto, que serviriam para imitar nomes ou bagunçar o chat.
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Co}\p{Cn}\u2028\u2029\u115f\u1160\u3164\uffa0]/gu;

/** @param {unknown} value @param {number} max em caracteres visíveis */
export function text(value, max) {
  if (typeof value !== 'string') return '';
  const plain = value.slice(0, max * 8).normalize('NFC')
    // O ligador de largura zero só é mantido dentro de emojis compostos.
    .replace(INVISIBLE, (c, at, all) => (c === '\u200d' && /\p{Extended_Pictographic}/u.test(all.slice(at + 1, at + 3)) ? c : /\s/.test(c) ? ' ' : ''))
    // No máximo três acentos empilhados por letra.
    .replace(/(\p{M}{3})\p{M}+/gu, '$1')
    .replace(/\s+/gu, ' ').trim();
  return [...plain].slice(0, max).join('').trim();
}

/** @param {unknown} value */
export function nickname(value) {
  const name = text(value, 16);
  if (name.length < 2 || !/[\p{L}\p{N}]/u.test(name)) throw new UserError('BAD_NAME', 'Escolha um apelido de 2 a 16 caracteres, com letras ou números.');
  return name;
}

/** Forma usada para comparar apelidos: "Ána " e "ana" são o mesmo. @param {string} name */
export const nameKey = (name) => name.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** @param {unknown} value @param {number} min @param {number} max @param {string} label */
export function integer(value, min, max, label) {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max) {
    throw new UserError('BAD_VALUE', `${label}: use um número inteiro de ${min.toLocaleString('pt-BR')} a ${max.toLocaleString('pt-BR')}.`);
  }
  return value;
}

/** @template T @param {unknown} value @param {readonly T[]} options @param {string} label @returns {T} */
export function oneOf(value, options, label) {
  if (!options.includes(/** @type {T} */ (value))) throw new UserError('BAD_VALUE', `${label}: opção inválida.`);
  return /** @type {T} */ (value);
}

/** @param {unknown} value @param {string} label */
export function flag(value, label) {
  if (typeof value !== 'boolean') throw new UserError('BAD_VALUE', `${label}: valor inválido.`);
  return value;
}

/** @param {unknown} value */
export function code(value) {
  const clean = typeof value === 'string' ? value.slice(0, 40).toUpperCase().replace(/[^A-Z0-9]/g, '') : '';
  if (clean.length !== CODE_LENGTH || [...clean].some((c) => !CODE_ALPHABET.includes(c))) throw new UserError('BAD_CODE', 'O código da sala tem seis letras ou números. Confira e tente de novo.');
  return clean;
}

/** Senha de sala: opcional, de 1 a 40 caracteres. @param {unknown} value */
export function password(value) {
  if (value === undefined || value === null || value === '') return '';
  if (typeof value !== 'string' || value.length > 40) throw new UserError('BAD_VALUE', 'A senha pode ter até 40 caracteres.');
  return value.normalize('NFC');
}

/** Identificador curto gerado pelo cliente ou pelo servidor. @param {unknown} value */
export function id(value) {
  if (typeof value !== 'string' || !/^[\w.-]{1,64}$/.test(value)) throw new UserError('BAD_VALUE', 'Identificador inválido.');
  return value;
}

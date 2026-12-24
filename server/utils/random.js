/** Aleatoriedade do servidor: tudo vem do gerador criptográfico do Node. */
import { randomBytes, randomInt } from 'node:crypto';

const SPAN = 0x100000000;

/** Mesma interface de shared/core/rng.js, apoiada em `crypto.randomInt`. @returns {import('../../shared/core/rng.js').Rng} */
export const cryptoRng = () => ({
  next: () => randomInt(SPAN),
  int: (n) => randomInt(n),
  float: () => randomInt(SPAN) / SPAN,
});

/** Sem 0/O, 1/I/L: o código é ditado por telefone e digitado em celular. */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 6;
export const roomCode = () => Array.from({ length: CODE_LENGTH }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');

/** Identificador público (aparece para os outros). @param {string} prefix */
export const publicId = (prefix) => `${prefix}_${randomBytes(9).toString('base64url')}`;
/** Segredo de sessão: 256 bits. */
export const secretToken = () => randomBytes(32).toString('base64url');

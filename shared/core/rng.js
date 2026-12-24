/**
 * Fontes de aleatoriedade.
 * - `secureRng`: gerador criptográfico do sistema, usado para embaralhar o baralho real.
 * - `seededRng`: gerador determinístico (sfc32), usado em testes e nas simulações da IA.
 * Todas expõem `next()` (uint32) e `int(n)` (inteiro uniforme em [0, n), sem viés de módulo).
 * @typedef {{ next: () => number, int: (n: number) => number, float: () => number }} Rng
 */

/** @param {() => number} next @returns {Rng} */
function wrap(next) {
  return {
    next,
    int(n) {
      if (!(n > 0) || n > 0x100000000) throw new RangeError('int(n) exige 0 < n <= 2^32');
      // Amostragem por rejeição: descarta a faixa incompleta para manter a uniformidade.
      const limit = 0x100000000 - (0x100000000 % n);
      let x = next();
      while (x >= limit) x = next();
      return x % n;
    },
    float: () => next() / 0x100000000,
  };
}

/** @returns {Rng} */
export function secureRng() {
  const buffer = new Uint32Array(256);
  let pos = buffer.length;
  return wrap(() => {
    if (pos >= buffer.length) {
      globalThis.crypto.getRandomValues(buffer);
      pos = 0;
    }
    return buffer[pos++];
  });
}

/** @param {number} seed @returns {Rng} */
export function seededRng(seed) {
  let a = 0x9e3779b9, b = 0x243f6a88, c = 0xb7e15162, d = seed >>> 0;
  const next = () => {
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return t >>> 0;
  };
  for (let i = 0; i < 16; i++) next();
  return wrap(next);
}

/**
 * Fisher-Yates: cada uma das 52! permutações é igualmente provável.
 * @template T @param {T[]} items @param {Rng} rng @returns {T[]}
 */
export function shuffle(items, rng) {
  for (let i = items.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    const tmp = items[i];
    items[i] = items[j];
    items[j] = tmp;
  }
  return items;
}

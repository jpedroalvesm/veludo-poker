/**
 * Armazenamento local persistente. Tudo fica no navegador do jogador; nada sai do aparelho.
 * Se o armazenamento estiver bloqueado, o jogo continua em memória e avisa o jogador.
 */
const PREFIX = 'veludo.';
const FORMAT = 1;
/** Acesso às salas online: é um segredo deste navegador e não entra em cópias de segurança. */
const PRIVATE = ['online'];

export class LocalStorage {
  /** @param {Storage|null} [backend] */
  constructor(backend = detect()) {
    this.backend = backend;
    /** @type {Map<string, string>} */
    this.memory = new Map();
    this.persistent = backend !== null;
    /** @type {(message: string) => void} */
    this.onProblem = () => {};
    /** Libera espaço quando a cota acaba; devolve true se liberou. @type {() => boolean} */
    this.onQuota = () => false;
  }

  /** @template T @param {string} key @param {T} fallback @returns {T} */
  get(key, fallback) {
    let text = null;
    try {
      text = this.backend ? this.backend.getItem(PREFIX + key) : this.memory.get(key) ?? null;
    } catch {
      this.degrade();
    }
    if (text === null) return fallback;
    try {
      const parsed = JSON.parse(text);
      if (parsed?.format !== FORMAT) throw new Error('formato desconhecido');
      return parsed.data;
    } catch {
      // Dado corrompido: guarda uma cópia para não perder nada e segue com o padrão.
      this.write(`${key}.corrompido`, text);
      this.onProblem('Um registro salvo estava danificado e foi reiniciado. Uma cópia foi preservada.');
      return fallback;
    }
  }

  /** @param {string} key @param {unknown} data */
  set(key, data) {
    return this.write(key, JSON.stringify({ format: FORMAT, data }));
  }

  /** @param {string} key @param {string} text */
  write(key, text) {
    if (!this.backend) {
      this.memory.set(key, text);
      return false;
    }
    try {
      this.backend.setItem(PREFIX + key, text);
      return true;
    } catch (error) {
      const full = error instanceof DOMException && /quota/i.test(error.name + error.message);
      if (full && this.onQuota()) {
        try {
          this.backend.setItem(PREFIX + key, text);
          return true;
        } catch { /* segue para o aviso */ }
      }
      if (full) this.onProblem('O espaço de armazenamento acabou. Exporte seus dados e limpe o histórico.');
      else {
        this.degrade();
        this.memory.set(key, text);
      }
      return false;
    }
  }

  /** @param {string} key */
  remove(key) {
    this.memory.delete(key);
    try { this.backend?.removeItem(PREFIX + key); } catch { this.degrade(); }
  }

  keys() {
    if (!this.backend) return [...this.memory.keys()];
    const out = [];
    for (let i = 0; i < this.backend.length; i++) {
      const k = this.backend.key(i);
      if (k?.startsWith(PREFIX)) out.push(k.slice(PREFIX.length));
    }
    return out;
  }

  degrade() {
    if (!this.backend) return;
    this.backend = null;
    this.persistent = false;
    this.onProblem('O navegador bloqueou o armazenamento. O progresso vale só até fechar esta página.');
  }

  /** Cópia de segurança em texto. */
  exportAll() {
    const data = {};
    for (const key of this.keys()) if (!key.endsWith('.corrompido') && !PRIVATE.includes(key)) data[key] = this.get(key, null);
    return JSON.stringify({ app: 'veludo-poker', format: FORMAT, data });
  }

  /** @param {string} text */
  importAll(text) {
    let parsed;
    try { parsed = JSON.parse(text); } catch { throw new Error('O texto não é uma cópia válida do Veludo.'); }
    if (parsed?.app !== 'veludo-poker' || parsed.format !== FORMAT || !parsed.data || typeof parsed.data !== 'object') {
      throw new Error('O texto não é uma cópia válida do Veludo.');
    }
    for (const key of this.keys()) if (!PRIVATE.includes(key)) this.remove(key);
    for (const [key, value] of Object.entries(parsed.data)) if (!PRIVATE.includes(key)) this.set(key, value);
  }

  clear() {
    for (const key of this.keys()) this.remove(key);
  }
}

/** @returns {Storage|null} */
function detect() {
  try {
    const s = globalThis.localStorage;
    if (!s) return null;
    s.setItem(`${PREFIX}teste`, '1');
    s.removeItem(`${PREFIX}teste`);
    return s;
  } catch {
    return null;
  }
}

/** Configuração do servidor: variáveis de ambiente, com valores que funcionam sem configurar nada. */
import { existsSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = fileURLToPath(new URL('..', import.meta.url));

/** Lê o arquivo .env, se existir. Variáveis já definidas no sistema têm prioridade. */
export function loadEnvFile() {
  const file = join(ROOT, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

/**
 * @param {Record<string, string|undefined>} [env]
 * @returns {{ port: number, host: string|undefined, databaseFile: string, maxRooms: number, emptyRoomMs: number,
 *   publicUrl: string|null, logLevel: string }}
 */
export function readConfig(env = process.env) {
  const integer = (name, fallback, min, max) => {
    const text = env[name]?.trim();
    if (!text) return fallback;
    const value = Number(text);
    if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} deve ser um número inteiro de ${min} a ${max} (valor atual: "${text}").`);
    return value;
  };
  const file = env.DATABASE_FILE?.trim() || 'database/veludo.db';
  const url = env.PUBLIC_URL?.trim().replace(/\/+$/, '') || null;
  if (url && !/^https?:\/\/[^/\s]+$/.test(url)) throw new Error('PUBLIC_URL deve ser um endereço como https://poker.exemplo.com, sem caminho no final.');
  return {
    port: integer('PORT', 3000, 1, 65535),
    host: env.HOST?.trim() || undefined,
    databaseFile: file === ':memory:' || isAbsolute(file) ? file : join(ROOT, file),
    maxRooms: integer('MAX_ROOMS', 40, 1, 500),
    emptyRoomMs: integer('EMPTY_ROOM_MINUTES', 10, 1, 240) * 60000,
    publicUrl: url,
    logLevel: env.LOG_LEVEL?.trim() || 'info',
  };
}

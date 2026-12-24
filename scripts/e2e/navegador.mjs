/** Peças comuns aos testes no navegador. */
import { createRequire } from 'node:module';

export function loadPlaywright() {
  for (const base of [import.meta.url, 'file:///']) {
    try { return createRequire(base)('playwright'); } catch { /* tenta o próximo lugar */ }
  }
  console.error('Playwright não encontrado. Instale com: npm i -D playwright && npx playwright install chromium');
  process.exit(2);
}

/**
 * Roda os cenários, alguns ao mesmo tempo: cada um tem o próprio contexto e o próprio armazenamento.
 * @param {Record<string, () => Promise<any>>} scenarios @returns {Promise<number>} quantos falharam
 */
export async function runScenarios(scenarios, atOnce) {
  const wanted = process.argv.slice(2);
  const queue = Object.entries(scenarios).filter(([name]) => !wanted.length || wanted.some((w) => name.includes(w)));
  let failed = 0;
  await Promise.all(Array.from({ length: atOnce }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [name, run] = next, start = Date.now();
      try {
        const note = await run();
        console.log(`ok    ${name}${note ? `: ${note}` : ''} (${((Date.now() - start) / 1000).toFixed(1)} s)`);
      } catch (error) {
        failed++;
        console.log(`FALHA ${name}\n      ${String(error?.stack ?? error).split('\n').slice(0, 9).join('\n      ')}`);
      }
    }
  }));
  return failed;
}

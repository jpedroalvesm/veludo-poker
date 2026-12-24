/** Encerra só o que o Veludo Poker abriu: servidor, túnel e a janela que cuida deles. Outros programas não são tocados. */
import { askToStop, clearRun, closeLeftovers, isAlive, readRun, say, sleep } from './comum.mjs';

console.log();
const run = readRun();
const pids = run ? [run.iniciador, run.servidor, run.tunel].filter(Boolean) : [];
if (!pids.some(isAlive)) {
  clearRun();
  say('O Veludo Poker não está aberto.');
  console.log();
  process.exit(0);
}

say('Encerrando o Veludo Poker…');
// Primeiro, pelo caminho normal: quem abriu avisa os jogadores, guarda as salas e fecha tudo.
if (isAlive(run.iniciador)) {
  askToStop();
  for (let i = 0; i < 90 && pids.some(isAlive); i++) await sleep(100);
}
// Se a janela já não existia ou não respondeu, encerra um a um, depois de confirmar que é mesmo do Veludo.
const left = await closeLeftovers(run);
clearRun();
say(left.length ? `Não foi possível encerrar tudo. No Gerenciador de Tarefas, aba Detalhes, finalize o processo de PID ${left.join(' e ')}.` : 'Pronto. O servidor e o túnel foram encerrados.');
console.log();
process.exit(left.length ? 1 : 0);

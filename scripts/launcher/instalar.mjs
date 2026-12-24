/** Prepara a pasta para rodar: dependências do servidor e cloudflared. */
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { ROOT, WINDOWS, bold, box, dim, findCloudflared, gold, red, say } from './comum.mjs';

const step = (n, text) => console.log(`\n  ${gold(`${n}.`)} ${bold(text)}`);
const fail = (...lines) => { console.log(); say(red(lines[0])); lines.slice(1).forEach((l) => say(l)); console.log(); process.exit(1); };
/** No Windows, npm e winget são atalhos que só abrem pelo interpretador de comandos; os argumentos aqui são fixos. */
const run = (command, options = {}) => spawnSync(command, { cwd: ROOT, stdio: 'inherit', shell: true, ...options });

console.log(`\n  ${gold(bold('Veludo Poker'))} ${dim('instalação')}`);
if (!existsSync(join(ROOT, 'package.json'))) fail('Os arquivos do jogo não estão aqui.', 'Extraia o ZIP inteiro para uma pasta e abra o instalar.bat de lá.');

step(1, `Node.js ${process.versions.node}: ok`);

const npm = run('npm --version', { stdio: 'pipe', encoding: 'utf8' });
if (npm.status !== 0) fail('O NPM não foi encontrado.', 'Ele vem junto com o Node.js. Reinstale a versão LTS de https://nodejs.org e tente de novo.');
step(2, `NPM ${String(npm.stdout).trim().split(/\s+/).at(-1)}: ok`);

step(3, 'Baixando o que o servidor usa (só na primeira vez)…');
const install = run('npm ci --omit=dev --no-audit --no-fund --no-update-notifier');
if (install.status !== 0) {
  fail('A instalação não terminou.', 'Confira a internet e tente de novo.', 'Se a mensagem acima falar em EPERM ou EBUSY, encerre o jogo com o encerrar.bat e feche outros programas que usem esta pasta.', 'Se falar em certificado ou proxy, a rede do local pode estar bloqueando o npm.');
}
say('Dependências instaladas.');

step(4, 'Procurando o cloudflared (necessário só para jogar pela internet)…');
let found = findCloudflared();
if (found) say('cloudflared: ok');
else {
  say('Não está instalado. Ele cria o endereço público, sem abrir portas no roteador.');
  const winget = WINDOWS && run('winget --version', { stdio: 'ignore' }).status === 0;
  if (winget && process.stdin.isTTY) {
    const ask = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await ask.question('\n  Instalar agora pelo winget, o instalador da Microsoft? (S/N) ');
    ask.close();
    if (/^s/i.test(answer.trim())) {
      run('winget install --id Cloudflare.cloudflared --exact');
      found = findCloudflared();
      say(found ? 'cloudflared: ok' : 'Se a instalação acima terminou bem, ele será encontrado na próxima vez que você abrir o jogo.');
    }
  }
  if (!found) {
    say('Para instalar depois: winget install --id Cloudflare.cloudflared');
    say('Ou baixe em https://github.com/cloudflare/cloudflared/releases/latest (veja o README).');
  }
}

box(['Instalação concluída.', 'iniciar-local.bat    joga neste computador', 'iniciar-online.bat   joga com amigos pela internet']);

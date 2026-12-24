/**
 * Abre o Veludo Poker e fica cuidando dele.
 *   node scripts/launcher/iniciar.mjs            só neste computador e na rede local
 *   node scripts/launcher/iniciar.mjs --online   também abre um endereço público pela Cloudflare
 */
import { fork } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { loadEnvFile, readConfig } from '../../server/config.js';
import { CLOUDFLARED_HELP, ROOT, SERVER, bold, box, clearRun, closeLeftovers, copy, dim, findCloudflared, gold, health, isAlive, openBrowser, readRun, red, say, sleep, stopRequested, writeRun } from './comum.mjs';
import { Tunnel, waitPublic } from './tunel.mjs';

const online = process.argv.includes('--online');
const quit = (lines) => { console.log(); for (const line of [lines].flat()) say(line); console.log(); process.exit(1); };

console.log(`\n  ${gold(bold('Veludo Poker'))} ${dim(online ? 'jogo online com amigos' : 'neste computador e na rede local')}\n`);

// ------------------------------------------------ antes de abrir

if (!existsSync(join(ROOT, 'node_modules', 'express')) || !existsSync(join(ROOT, 'node_modules', 'socket.io'))) quit([red('Faltam arquivos do servidor.'), 'Abra o instalar.bat uma vez e tente de novo.']);
if (!existsSync(join(ROOT, 'public', 'index.html'))) quit([red('A pasta public não foi encontrada.'), 'Extraia o ZIP inteiro de novo ou rode: npm install && npm run build']);

let config;
try {
  loadEnvFile();
  config = readConfig();
} catch (error) { quit([red('Há um valor inválido no arquivo .env.'), error.message]); }
const { port } = config;
const local = `http://localhost:${port}`;

const previous = readRun();
const running = previous && isAlive(previous.iniciador) && previous.porta === port && await health(local) === 'veludo';
if (running) {
  if (online && !previous.online) quit(['O Veludo já está aberto, só neste computador.', 'Use o encerrar.bat e depois abra o iniciar-online.bat.']);
  say('O Veludo já está aberto em outra janela.');
  if (previous.endereco) box(['Endereço para seus amigos:', previous.endereco]);
  openBrowser(local);
  await sleep(1500);
  process.exit(0);
}
if (previous) await closeLeftovers(previous); // sobras de uma janela fechada à força
const occupied = await health(local);
if (occupied === 'veludo') quit([`Já há um servidor do Veludo na porta ${port}, aberto por outro comando.`, 'Feche a janela dele e tente de novo.']);
if (occupied === 'outro') quit([red(`A porta ${port} está em uso por outro programa.`), 'Feche esse programa ou escolha outra porta: copie o .env.example como .env e mude a linha PORT, por exemplo para 3001.']);

const program = online ? findCloudflared() : null;
if (online && !program) quit(CLOUDFLARED_HELP);

// ------------------------------------------------ servidor

clearRun();
/** @type {import('./comum.mjs').Run} */
const run = { iniciador: process.pid, porta: port, online };
const save = (patch) => { if (!closing) writeRun(Object.assign(run, patch)); };
let closing = false;
/** @type {Tunnel|null} */
let tunnel = null;

const server = fork(SERVER, [], { cwd: ROOT, stdio: ['ignore', 'inherit', 'inherit', 'ipc'] });
save({ servidor: server.pid });
server.on('exit', (code) => {
  if (closing) return;
  say(red('O servidor parou.'));
  shutdown(code || 1);
});

for (const signal of /** @type {const} */ (['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'])) try { process.on(signal, () => shutdown()); } catch { /* sinal inexistente neste sistema */ }
setInterval(() => { if (stopRequested()) shutdown(); }, 400);

async function shutdown(code = 0) {
  if (closing) return;
  closing = true;
  console.log();
  say('Encerrando…');
  tunnel?.stop();
  if (server.connected) server.send({ type: 'stop' }, () => {});
  const end = Date.now() + 5000;
  while (Date.now() < end && server.exitCode === null && server.signalCode === null) await sleep(60);
  if (server.exitCode === null && server.signalCode === null) server.kill();
  clearRun();
  say('Veludo Poker encerrado.');
  process.exit(code);
}

/** @type {any} */
const started = await new Promise((done) => {
  server.on('message', done);
  setTimeout(() => done({ type: 'failed', message: 'O servidor demorou demais para abrir.' }), 25000).unref();
});
if (started.type !== 'ready') {
  say(started.code === 'EADDRINUSE' ? '' : red(started.message));
  await shutdown(1);
}
if (await health(local, 5000) !== 'veludo') {
  say(red(`O servidor abriu, mas não respondeu em ${local}. Um antivírus ou firewall pode estar bloqueando.`));
  await shutdown(1);
}

// ------------------------------------------------ endereços

function instructions() {
  say(dim('Deixe esta janela aberta durante o jogo. Se ela fechar ou o computador desligar, a partida para.'));
  say(dim('Para encerrar: feche esta janela, aperte Ctrl+C ou abra o encerrar.bat.'));
  console.log();
}

if (!online) {
  box([`Jogo aberto em ${local}`]);
  say('Para jogar com amigos pela internet, use o iniciar-online.bat.');
  instructions();
  openBrowser(local);
} else {
  say('Criando o endereço público (leva alguns segundos)…');
  let opened = false;
  tunnel = new Tunnel({
    program, port,
    onaddress: async (url) => {
      save({ tunel: tunnel.pid, endereco: null });
      const { pid } = tunnel;
      const works = await waitPublic(url, () => closing || tunnel.pid !== pid);
      if (closing || tunnel.pid !== pid) return;
      save({ endereco: url });
      server.send({ type: 'tunnel', url });
      box(['Endereço para seus amigos:', url]);
      if (!works) say(red('O endereço ainda não respondeu daqui. Costuma ser só demora: teste no celular, fora do Wi-Fi, antes de enviar.'));
      if (copy(url)) say('O endereço já está copiado. É só colar na conversa com seus amigos.');
      say('Melhor ainda: crie a sala e use o botão Convidar, que já leva o código junto.');
      if (opened) say(bold('O endereço mudou: quem estava jogando precisa do link novo.'));
      else say(dim('Este endereço vale até você encerrar. Na próxima vez, será outro.'));
      instructions();
      if (!opened) openBrowser(local);
      opened = true;
    },
    ondown: async (why) => {
      if (closing) return;
      server.send({ type: 'tunnel', url: null });
      save({ tunel: undefined, endereco: null });
      say(red(why));
      if (!opened && tunnel.fails >= 3) {
        say('O jogo continua aberto só neste computador e na rede local.');
        say(`Abra ${local} para jogar no modo Solo, ou encerre e tente de novo mais tarde.`);
        openBrowser(local);
        return;
      }
      const wait = Math.min(60, 4 * 2 ** (tunnel.fails - 1));
      say(`Nova tentativa em ${wait} segundos…`);
      await sleep(wait * 1000);
      if (!closing) { tunnel.start(); save({ tunel: tunnel.pid }); }
    },
  });
  tunnel.start();
  save({ tunel: tunnel.pid });
}

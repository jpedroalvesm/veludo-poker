/** Peças comuns aos comandos de instalar, iniciar e encerrar. Só usa o que vem com o Node. */
import { spawn, spawnSync } from 'node:child_process';
import http from 'node:http';
import https from 'node:https';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(fileURLToPath(new URL('../..', import.meta.url)));
export const WINDOWS = process.platform === 'win32';
const RUN_DIR = process.env.VELUDO_EXECUCAO || join(ROOT, '.execucao'); // a variável existe para os testes
const RUN_FILE = join(RUN_DIR, 'processos.json');
const STOP_FILE = join(RUN_DIR, 'pedido-de-encerramento');
export const TUNNEL_CONFIG = join(RUN_DIR, 'tunel.yml');
export const SERVER = join(ROOT, 'server', 'index.js');

// ------------------------------------------------ texto

const color = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code) => (text) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
export const gold = paint('38;5;179');
export const red = paint('38;5;174');
export const dim = paint('38;5;245');
export const bold = paint('1');
export const say = (text = '') => console.log(text ? `  ${text}` : '');

/** Quadro para o que não pode passar despercebido. @param {string[]} lines */
export function box(lines) {
  const width = Math.max(...lines.map((l) => [...l].length));
  console.log(gold(`\n  ╔${'═'.repeat(width + 4)}╗`));
  for (const line of lines) console.log(`${gold('  ║')}  ${bold(line)}${' '.repeat(width - [...line].length)}  ${gold('║')}`);
  console.log(gold(`  ╚${'═'.repeat(width + 4)}╝\n`));
}

export const sleep = (ms) => new Promise((go) => setTimeout(go, ms));

// ------------------------------------------------ registro da execução

/** @typedef {{ iniciador: number, servidor?: number, tunel?: number, porta: number, online: boolean, endereco?: string|null }} Run */

/** @returns {Run|null} */
export function readRun() {
  try { return JSON.parse(readFileSync(RUN_FILE, 'utf8')); } catch { return null; }
}
/** @param {Run} run */
export function writeRun(run) {
  mkdirSync(RUN_DIR, { recursive: true });
  writeFileSync(RUN_FILE, JSON.stringify(run, null, 2));
}
export const clearRun = () => { for (const file of [RUN_FILE, STOP_FILE]) rmSync(file, { force: true }); };
export const askToStop = () => { mkdirSync(RUN_DIR, { recursive: true }); writeFileSync(STOP_FILE, ''); };
export const stopRequested = () => existsSync(STOP_FILE);

/** Arquivo de configuração próprio: um config.yml do usuário impediria o túnel temporário. */
export function writeTunnelConfig() {
  mkdirSync(RUN_DIR, { recursive: true });
  writeFileSync(TUNNEL_CONFIG, '# Gerado pelo Veludo Poker. Isola o túnel temporário de outras configurações do cloudflared.\nno-autoupdate: true\n');
}

// ------------------------------------------------ processos

/** @param {number|undefined} pid */
export function isAlive(pid) {
  if (!pid) return false;
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}

/** Linha de comando de um processo, para ter certeza de quem ele é. @param {number} pid */
export function commandLine(pid) {
  if (WINDOWS) return spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${Number(pid)}').CommandLine`], { encoding: 'utf8', windowsHide: true, timeout: 15000 }).stdout?.trim() ?? '';
  return spawnSync('ps', ['-ww', '-o', 'args=', '-p', String(Number(pid))], { encoding: 'utf8' }).stdout?.trim() ?? '';
}

const same = (text) => (WINDOWS ? text.toLowerCase().replaceAll('/', '\\') : text);
/** O processo foi aberto por esta pasta do Veludo? Números de processo são reaproveitados pelo sistema. @param {number} pid */
function isOurs(pid) {
  const line = same(commandLine(pid));
  if (!line) return null; // o sistema não informou: na dúvida, não mexe
  return [SERVER, TUNNEL_CONFIG, join(ROOT, 'scripts', 'launcher', 'iniciar.mjs')].some((mark) => line.includes(same(mark))) || (line.includes(same(join('scripts', 'launcher', 'iniciar.mjs'))) && !line.includes('cloudflared'));
}

/**
 * Encerra à força o que sobrou de uma execução, conferindo antes se cada processo é mesmo do Veludo.
 * @param {Run} run @returns {Promise<number[]>} os que continuam abertos e podem ser do Veludo
 */
export async function closeLeftovers(run) {
  const mine = [], unsure = [];
  for (const pid of [run.tunel, run.servidor, run.iniciador]) {
    if (!pid || pid === process.pid || !isAlive(pid)) continue;
    const ours = isOurs(pid);
    if (ours === null) unsure.push(pid);
    if (!ours) continue;
    try { process.kill(pid); mine.push(pid); } catch { /* terminou neste instante */ }
  }
  for (let i = 0; i < 30 && mine.some(isAlive); i++) await sleep(100);
  return [...mine, ...unsure].filter(isAlive);
}

// ------------------------------------------------ rede

/** O Veludo responde neste endereço? @param {string} url @returns {Promise<'veludo'|'outro'|null>} */
export function health(url, ms = 2500) {
  return new Promise((done) => {
    const req = (url.startsWith('https:') ? https : http).get(`${url}/saude`, { agent: false, timeout: ms }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (part) => { body = (body + part).slice(0, 2000); });
      res.on('error', () => done(null));
      res.on('end', () => done(/"app":"veludo-poker"/.test(body) ? 'veludo' : 'outro'));
    });
    req.on('timeout', () => req.destroy());
    req.on('error', (error) => done(/** @type {any} */ (error).code?.startsWith('HPE') ? 'outro' : null));
    setTimeout(() => { req.destroy(); done(null); }, ms + 500).unref();
  });
}

// ------------------------------------------------ sistema

/** Abre no navegador padrão. @param {string} url */
export function openBrowser(url) {
  if (process.env.VELUDO_SEM_NAVEGADOR) return;
  const [command, args] = WINDOWS ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(command, args, { stdio: 'ignore', detached: true, windowsHide: true }).on('error', () => say(`Abra no navegador: ${url}`)).unref();
}

/** @param {string} text */
export function copy(text) {
  const [command, args] = WINDOWS ? ['clip.exe', []] : process.platform === 'darwin' ? ['pbcopy', []] : ['xclip', ['-selection', 'clipboard']];
  return spawnSync(command, args, { input: text, stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true, timeout: 4000 }).status === 0;
}

/** Procura o cloudflared: caminho informado, PATH, esta pasta e os lugares onde os instaladores o colocam. @returns {string|null} */
export function findCloudflared() {
  const name = WINDOWS ? 'cloudflared.exe' : 'cloudflared';
  const env = process.env;
  const places = [
    env.CLOUDFLARED_PATH, join(ROOT, name), name,
    ...(WINDOWS ? [
      join(env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'cloudflared', name), join(env.ProgramFiles || 'C:\\Program Files', 'cloudflared', name),
      join(env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local'), 'Microsoft', 'WinGet', 'Links', name),
    ] : ['/usr/local/bin/cloudflared', '/opt/homebrew/bin/cloudflared']),
  ];
  for (const place of places) {
    if (!place || (place !== name && !existsSync(place))) continue;
    if (spawnSync(place, ['--version'], { stdio: 'ignore', windowsHide: true, timeout: 15000 }).status === 0) return place;
  }
  return null;
}

export const CLOUDFLARED_HELP = [
  'O cloudflared, que cria o endereço público, não foi encontrado.',
  '',
  'Para instalar no Windows, abra o Prompt de Comando e rode:',
  '    winget install --id Cloudflare.cloudflared',
  'Ou baixe o cloudflared-windows-amd64.exe em',
  '    https://github.com/cloudflare/cloudflared/releases/latest',
  'renomeie para cloudflared.exe e coloque na pasta do Veludo Poker.',
  '',
  'Depois, feche esta janela e abra o iniciar-online.bat de novo.',
];

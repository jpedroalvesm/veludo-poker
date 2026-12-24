/** Túnel temporário da Cloudflare: abre, descobre o endereço, confere se ele responde e reabre se cair. */
import { spawn } from 'node:child_process';
import { Resolver } from 'node:dns/promises';
import { TUNNEL_CONFIG, health, sleep, writeTunnelConfig } from './comum.mjs';

/** Endereço público no texto do cloudflared. @param {string} log */
export const findAddress = (log) => log.match(ADDRESS)?.[0] ?? null;
const ADDRESS = /https:\/\/(?!api\.)[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/;
/** @type {Array<[RegExp, string]>} */
const REASONS = [
  [/429|too many requests|rate limit/i, 'A Cloudflare recusou por excesso de túneis criados em pouco tempo. Espere alguns minutos.'],
  [/no such host|lookup .*trycloudflare|i\/o timeout|connection refused|network is unreachable|failed to request quick tunnel/i, 'Não foi possível falar com a Cloudflare. Confira a internet, o firewall ou a rede da empresa.'],
];

export class Tunnel {
  /** @param {{ program: string, port: number, onaddress: (url: string) => void, ondown: (why: string) => void }} o */
  constructor({ program, port, onaddress, ondown }) {
    this.program = program;
    this.port = port;
    this.onaddress = onaddress;
    this.ondown = ondown;
    /** @type {import('node:child_process').ChildProcess|null} */
    this.child = null;
    this.stopped = false;
    this.fails = 0;
  }

  get pid() { return this.child?.pid; }

  start() {
    writeTunnelConfig();
    const child = this.child = spawn(this.program, ['tunnel', '--config', TUNNEL_CONFIG, '--no-autoupdate', '--url', `http://localhost:${this.port}`], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    let log = '', found = false, over = false;
    const read = (data) => {
      log = (log + data).slice(-6000);
      const url = !found && findAddress(log);
      if (!url) return;
      found = true;
      this.fails = 0;
      this.onaddress(url);
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    const slow = setTimeout(() => { if (!found) child.kill(); }, 45000);
    const end = (problem) => {
      if (over) return;
      over = true;
      clearTimeout(slow);
      if (this.stopped) return;
      this.fails++;
      this.ondown(problem || REASONS.find(([pattern]) => pattern.test(log))?.[1] || (found ? 'O túnel foi interrompido.' : 'O cloudflared não informou um endereço.'));
    };
    child.on('error', (error) => end(`O cloudflared não abriu: ${error.message}`));
    child.on('exit', () => end(''));
  }

  stop() {
    this.stopped = true;
    this.child?.kill();
  }
}

/**
 * Espera o endereço público responder. O nome é consultado direto em um servidor DNS: perguntar cedo demais pelo
 * sistema guardaria a resposta "não existe" por vários minutos.
 * @param {string} url @param {() => boolean} cancelled
 */
export async function waitPublic(url, cancelled, ms = 45000) {
  const host = new URL(url).hostname;
  const resolver = new Resolver({ timeout: 1500, tries: 1 });
  resolver.setServers(['1.1.1.1', '1.0.0.1']);
  const end = Date.now() + ms;
  let named = false, blind = 0;
  while (Date.now() < end && !cancelled()) {
    await sleep(1500);
    if (!named) {
      try { await resolver.resolve4(host); named = true; } catch (error) {
        if (error.code === 'ENOTFOUND' || error.code === 'ENODATA') continue;
        if (++blind < 3) continue; // rede que não deixa consultar outro DNS: tenta pelo sistema depois de uma folga
        named = true;
      }
    }
    if (await health(url, 6000) === 'veludo') return true;
  }
  return false;
}

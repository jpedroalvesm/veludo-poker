/** Endereços pelos quais os amigos chegam ao servidor. O do túnel muda a cada execução e pode mudar com o jogo aberto. */
import { networkInterfaces } from 'node:os';

const TUNNEL_HOST = /^[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com$/;
export const isLoopback = (ip = '') => ip === '::1' || ip.startsWith('127.') || ip.startsWith('::ffff:127.');

export class Address {
  /** @param {{ port: number, publicUrl: string|null }} config */
  constructor({ port, publicUrl }) {
    this.port = port;
    this.fixed = publicUrl;
    /** @type {string|null} */
    this.tunnel = null;
    /** @type {(url: string|null) => void} */
    this.onChange = () => {};
  }

  get publicUrl() { return this.fixed || this.tunnel; }

  /** Endereço informado por quem abriu o túnel. @param {string|null} url */
  setTunnel(url) {
    if (url !== null && !TUNNEL_HOST.test(url.replace(/^https:\/\//, ''))) return;
    if (url === this.tunnel) return;
    this.tunnel = url;
    if (!this.fixed) this.onChange(url);
  }

  /**
   * Quem roda `cloudflared` à mão não informa o endereço; ele é aprendido do primeiro acesso pelo túnel.
   * Só vale para pedidos que chegam do próprio computador, onde o cloudflared está.
   * @param {import('node:http').IncomingMessage} request
   */
  learn(request) {
    const host = request.headers.host || '';
    if (host !== this.tunnel?.slice(8) && request.headers['cf-ray'] && isLoopback(request.socket.remoteAddress) && TUNNEL_HOST.test(host)) this.setTunnel(`https://${host}`);
  }

  /** Endereços na rede local (mesmo Wi-Fi). */
  lan() {
    return Object.values(networkInterfaces()).flat()
      .filter((x) => x && x.family === 'IPv4' && !x.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(x.address))
      .map((x) => `http://${x.address}:${this.port}`);
  }
}

/** Pedido vindo do navegador do próprio computador servidor, e não de um convidado pelo túnel. @param {import('node:http').IncomingMessage} request */
export const isLocal = (request) => isLoopback(request.socket.remoteAddress) && !request.headers['cf-ray'] && !request.headers['cf-connecting-ip'] && !request.headers['x-forwarded-for'];

/** Endereço de quem fez o pedido. O cabeçalho da Cloudflare só é aceito do cloudflared local. @param {import('node:http').IncomingMessage} request */
export function clientIp(request) {
  const remote = request.socket.remoteAddress || '';
  const forwarded = request.headers['cf-connecting-ip'];
  return isLoopback(remote) && typeof forwarded === 'string' && forwarded.length < 64 ? forwarded : remote;
}

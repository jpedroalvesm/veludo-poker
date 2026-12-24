/** Servidor de páginas, cabeçalhos, configuração e endereços. */
import assert from 'node:assert/strict';
import { request } from 'node:http';
import test from 'node:test';
import { readConfig } from '../../server/config.js';
import { Limiter } from '../../server/middleware/limits.js';
import { Address, clientIp, isLocal } from '../../server/services/address.js';
import { CALL, caller, startServer, until } from './helpers.js';

/** Pedido sem normalizar o caminho, como faria quem procura uma brecha. */
const raw = (port, path, headers = {}) => new Promise((done, fail) => {
  request({ host: '127.0.0.1', port, path, headers }, (res) => {
    let body = '';
    res.on('data', (d) => { body += d; });
    res.on('end', () => done({ status: res.statusCode, headers: res.headers, body }));
  }).on('error', fail).end();
});

test('entrega o jogo com cabeçalhos de proteção', async (t) => {
  const { port } = await startServer(t);
  const page = await raw(port, '/');
  assert.equal(page.status, 200, 'rode "npm run build" antes dos testes');
  assert.match(page.body, /<title>Veludo/);
  const csp = page.headers['content-security-policy'];
  assert.match(csp, /default-src 'self'|default-src 'none'/);
  assert.ok(!/script-src[^;]*unsafe-inline/.test(csp));
  assert.equal(page.headers['x-content-type-options'], 'nosniff');
  assert.equal(page.headers['x-powered-by'], undefined);
  assert.equal(page.headers['cache-control'], 'no-cache');
  const script = page.body.match(/src="(\/app\.js\?v=\w+)"/)[1];
  const code = await raw(port, script);
  assert.equal(code.status, 200);
  assert.ok(!/localhost:3000|trycloudflare\.com\/socket/.test(code.body), 'nenhum endereço fixo no cliente');
  assert.deepEqual(JSON.parse((await raw(port, '/saude')).body), { app: 'veludo-poker', ok: true });
});

test('redes que bloqueiam WebSocket: joga por HTTP comum', async (t) => {
  const server = await startServer(t);
  const ana = await server.client('Ana', { transports: ['polling'] }), beto = await server.client('Beto', { transports: ['polling'] });
  const { room } = await ana.ok(CALL.create, { config: { seats: 2 } });
  await beto.ok(CALL.join, { code: room.code });
  await beto.ok(CALL.ready, { ready: true });
  await ana.ok(CALL.start);
  for (const p of [ana, beto]) p.auto(caller);
  await until(() => server.room(room.code).table.session.handNo >= 3, 'três mãos', 15000);
  assert.equal(ana.socket.io.engine.transport.name, 'polling');
});

test('nada fora de public/ é acessível', async (t) => {
  const { port } = await startServer(t);
  for (const path of ['/../package.json', '/..%2fserver/index.js', '/%2e%2e/.env', '/server/index.js', '/database/veludo.db', '/.env', '/..\\package.json', '/%00', '/fonts/../../package.json', '/node_modules/express/package.json']) {
    const res = await raw(port, path);
    assert.ok(res.status >= 400 && res.status < 500, `${path}: ${res.status}`);
    assert.ok(!/"dependencies"|createApp/.test(res.body));
  }
});

test('configuração por variáveis de ambiente', () => {
  assert.equal(readConfig({}).port, 3000);
  assert.equal(readConfig({ PORT: '8080' }).port, 8080);
  for (const PORT of ['0', '70000', 'abc', '30.5']) assert.throws(() => readConfig({ PORT }));
  assert.equal(readConfig({ EMPTY_ROOM_MINUTES: '3' }).emptyRoomMs, 180000);
});

const fake = (remoteAddress, headers = {}) => /** @type {any} */ ({ socket: { remoteAddress }, headers });

test('endereço público: aprendido só do túnel, nunca de um visitante', () => {
  const address = new Address({ port: 3000, publicUrl: null });
  address.learn(fake('203.0.113.9', { host: 'falso-convite.trycloudflare.com', 'cf-ray': '1' }));
  assert.equal(address.publicUrl, null);
  address.learn(fake('127.0.0.1', { host: 'site-malicioso.example', 'cf-ray': '1' }));
  assert.equal(address.publicUrl, null);
  address.learn(fake('::1', { host: 'mesa-de-poker.trycloudflare.com', 'cf-ray': '1' }));
  assert.equal(address.publicUrl, 'https://mesa-de-poker.trycloudflare.com');
  address.setTunnel('https://outra-mesa.trycloudflare.com');
  assert.equal(address.publicUrl, 'https://outra-mesa.trycloudflare.com', 'o endereço novo substitui o antigo');
  address.setTunnel('javascript:alert(1)');
  assert.equal(address.publicUrl, 'https://outra-mesa.trycloudflare.com');
});

test('endereço do visitante: o cabeçalho da Cloudflare só vale vindo deste computador', () => {
  assert.equal(clientIp(fake('127.0.0.1', { 'cf-connecting-ip': '203.0.113.9' })), '203.0.113.9');
  assert.equal(clientIp(fake('192.168.0.7', { 'cf-connecting-ip': '203.0.113.9' })), '192.168.0.7');
  assert.equal(isLocal(fake('127.0.0.1')), true);
  assert.equal(isLocal(fake('127.0.0.1', { 'cf-ray': 'x' })), false);
});

test('balde de limites repõe com o tempo', () => {
  let now = 0;
  const limiter = new Limiter(2, 1, () => now);
  assert.deepEqual([limiter.take('a'), limiter.take('a'), limiter.take('a'), limiter.take('b')], [true, true, false, true]);
  now = 1000;
  assert.deepEqual([limiter.take('a'), limiter.take('a')], [true, false]);
});

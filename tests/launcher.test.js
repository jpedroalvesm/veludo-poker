/** Os comandos dos .bat: iniciar, detectar que já está aberto, túnel e encerrar sem tocar em outros programas. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { ROOT, health, isAlive } from '../scripts/launcher/comum.mjs';
import { findAddress } from '../scripts/launcher/tunel.mjs';

const script = (name) => fileURLToPath(new URL(`../scripts/launcher/${name}.mjs`, import.meta.url));
const freePort = () => new Promise((done) => { const s = createServer().listen(0, () => { const { port } = /** @type {any} */ (s.address()); s.close(() => done(port)); }); });
const until = async (check, label) => {
  for (const end = Date.now() + 15000; !(await check());) {
    if (Date.now() > end) assert.fail(`tempo esgotado esperando: ${label}`);
    await new Promise((go) => setTimeout(go, 50));
  }
};

/** Ambiente isolado: outra porta, outro banco e outro registro de processos. */
async function place(t, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'veludo-iniciador-')), port = await freePort();
  const vars = { ...process.env, PORT: String(port), DATABASE_FILE: join(dir, 'x.db'), VELUDO_EXECUCAO: join(dir, 'execucao'), VELUDO_SEM_NAVEGADOR: '1', NO_COLOR: '1', ...env };
  const run = (name, ...args) => {
    const child = spawn(process.execPath, [script(name), ...args], { env: vars, cwd: dir });
    const job = { child, text: '', code: new Promise((done) => child.on('exit', done)) };
    for (const out of [child.stdout, child.stderr]) out.on('data', (d) => { job.text += d; });
    t.after(() => child.kill('SIGKILL'));
    return job;
  };
  const record = () => { try { return JSON.parse(readFileSync(join(dir, 'execucao', 'processos.json'), 'utf8')); } catch { return null; } };
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return { dir, port, url: `http://localhost:${port}`, run, record };
}

test('abre, reconhece que já está aberto e encerra só o que abriu', async (t) => {
  const at = await place(t);
  const other = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)']);
  t.after(() => other.kill());
  const main = at.run('iniciar');
  await until(() => main.text.includes('Jogo aberto em'), 'o jogo abrir');
  assert.equal(await health(at.url), 'veludo');
  const pids = at.record();
  const again = at.run('iniciar');
  assert.equal(await again.code, 0);
  assert.match(again.text, /já está aberto/);
  const stop = at.run('encerrar');
  assert.equal(await stop.code, 0);
  assert.match(stop.text, /foram encerrados/);
  assert.equal(await main.code, 0);
  assert.equal(await health(at.url), null, 'a porta fica livre');
  assert.ok(![pids.iniciador, pids.servidor].some(isAlive));
  assert.ok(isAlive(other.pid), 'outro programa em Node continua aberto');
  assert.equal(at.record(), null);
  const nothing = at.run('encerrar');
  assert.equal(await nothing.code, 0);
  assert.match(nothing.text, /não está aberto/);
});

test('número de processo reaproveitado por outro programa: não é encerrado', { skip: process.platform === 'win32' }, async (t) => {
  const at = await place(t);
  const main = at.run('iniciar');
  await until(() => main.text.includes('Jogo aberto em'), 'o jogo abrir');
  const pids = at.record();
  const stranger = spawn('sleep', ['60']);
  t.after(() => stranger.kill());
  process.kill(pids.iniciador, 'SIGKILL');
  await until(() => !isAlive(pids.servidor), 'o servidor notar a falta do iniciador');
  writeFileSync(join(at.dir, 'execucao', 'processos.json'), JSON.stringify({ ...pids, servidor: stranger.pid, tunel: stranger.pid }));
  assert.equal(await at.run('encerrar').code, 0);
  assert.ok(isAlive(stranger.pid));
});

test('porta ocupada e .env inválido: explica e não abre nada', async (t) => {
  const at = await place(t);
  const busy = createServer((req, res) => res.end('outro programa')).listen(at.port);
  await new Promise((go) => { busy.on('listening', go); });
  const blocked = at.run('iniciar');
  assert.equal(await blocked.code, 1);
  assert.match(blocked.text, /em uso por outro programa/);
  busy.close();
  const wrong = await place(t, { PORT: 'abc' });
  const invalid = wrong.run('iniciar');
  assert.equal(await invalid.code, 1);
  assert.match(invalid.text, /PORT deve ser um número/);
});

test('online: abre o túnel, refaz se cair e encerra junto (cloudflared de mentira)', { skip: process.platform === 'win32' }, async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'veludo-tunel-')), fake = join(dir, 'cloudflared');
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  writeFileSync(fake, `#!${process.execPath}\nif (process.argv[2] === '--version') process.exit(0);\nrequire('fs').appendFileSync(${JSON.stringify(join(dir, 'chamadas'))}, process.argv.slice(2).join(' ') + '\\n');\nconsole.error('INF |  https://mesa-de-teste-local.trycloudflare.com  |');\nsetInterval(() => {}, 1000);\n`);
  chmodSync(fake, 0o755);
  const at = await place(t, { CLOUDFLARED_PATH: fake });
  const main = at.run('iniciar', '--online');
  await until(() => existsSync(join(dir, 'chamadas')) && at.record()?.tunel, 'o túnel abrir');
  assert.match(readFileSync(join(dir, 'chamadas'), 'utf8'), new RegExp(`tunnel --config .+ --no-autoupdate --url http://localhost:${at.port}\\n`));
  const first = at.record().tunel;
  process.kill(first);
  await until(() => at.record()?.tunel && at.record().tunel !== first, 'o túnel ser refeito');
  assert.match(main.text, /O túnel foi interrompido/);
  const second = at.record().tunel;
  assert.equal(await at.run('encerrar').code, 0);
  await until(() => !isAlive(second), 'o túnel encerrar');
  assert.equal(await main.code, 0);
});

test('endereço do túnel no texto do cloudflared', () => {
  assert.equal(findAddress('INF Requesting new quick Tunnel on trycloudflare.com...'), null);
  assert.equal(findAddress('failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel": no such host'), null);
  assert.equal(findAddress('2026-12-24T05:22:19Z INF |  https://wide-river-blue-lamp.trycloudflare.com      |'), 'https://wide-river-blue-lamp.trycloudflare.com');
});

test('arquivos .bat: só ASCII, fim de linha do Windows e caminhos que existem', () => {
  const files = readdirSync(ROOT).filter((f) => f.endsWith('.bat'));
  assert.deepEqual(files.sort(), ['encerrar.bat', 'iniciar-local.bat', 'iniciar-online.bat', 'instalar.bat']);
  for (const file of files) {
    const text = readFileSync(join(ROOT, file), 'latin1');
    assert.ok(/^[\x09\x0a\x0d\x20-\x7e]*$/.test(text), `${file}: acentos quebram no Prompt`);
    assert.ok(!/[^\r]\n/.test(text), `${file}: fim de linha`);
    for (const [, path] of text.matchAll(/"(scripts\\[^"]+)"/g)) assert.ok(existsSync(join(ROOT, path.replaceAll('\\', '/'))), path);
    for (const [, label] of text.matchAll(/goto (\w+)/g)) assert.ok(new RegExp(`^:${label}\\r$`, 'm').test(text), `${file}: ${label}`);
  }
});

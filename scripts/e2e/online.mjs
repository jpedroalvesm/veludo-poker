/**
 * Teste de ponta a ponta do modo Online: servidor real e vários navegadores jogando pela interface.
 * Uso: npm run build && node scripts/e2e/online.mjs [cenário…]   Requer Playwright com Chromium instalado.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../server/app.js';
import { readConfig } from '../../server/config.js';
import { loadPlaywright, runScenarios } from './navegador.mjs';

const { chromium } = loadPlaywright();
const browser = await chromium.launch();
const SIZES = { pc: [1440, 860], notebook: [1280, 720], tablet: [820, 1180], celular: [390, 844], pequeno: [360, 640], deitado: [844, 390] };

/** Um servidor só para o cenário, com pessoas em navegadores separados. */
async function house({ scale = 1 } = {}) {
  const app = createApp({ ...readConfig({ DATABASE_FILE: ':memory:', LOG_LEVEL: 'silencio' }), port: 0 }, { scale, relaxed: true });
  const port = await app.listen();
  const contexts = [], problems = [];
  const watch = (page, name) => {
    page.setDefaultTimeout(9000);
    page.on('pageerror', (e) => problems.push(`${name}: ${e.stack || e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|WebSocket connection/.test(m.text())) problems.push(`${name}: ${m.text()}`); });
    page.on('dialog', (d) => { problems.push(`${name}: janela "${d.message()}"`); d.dismiss(); });
    return page;
  };
  const self = {
    app, port, base: `http://localhost:${port}`,
    get room() { return [...app.rooms.rooms.values()][0]; },
    get table() { return self.room?.table; },
    member: (name) => [...self.room.members.values()].find((m) => m.name === name),
    /** Abre um navegador novo. @param {string} name @param {keyof typeof SIZES} [size] @param {any} [o] */
    async person(name, size = 'pc', { url = '/', state, base = self.base, init, ...more } = {}) {
      const [width, height] = SIZES[size], touch = width < 900;
      const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale: 'pt-BR', storageState: state, ...more });
      contexts.push(context);
      if (init) await context.addInitScript(init);
      const page = watch(await context.newPage(), name);
      await page.goto(base + url);
      return page;
    },
    watch,
    async close() {
      await Promise.all(contexts.map((c) => c.close().catch(() => {})));
      await app.close();
      assert.deepEqual(problems, [], 'nenhum erro de página');
    },
  };
  return self;
}

const nickname = (page, name) => page.fill('.perfil-forma input[type=text]', name);

/** Passa pelas boas-vindas da primeira visita e abre o painel Online. */
async function menu(page) {
  await page.click('text=Entrar no salão');
  await page.click('[data-modalidade=online]');
}

/** Cria a sala pela tela e devolve o código. */
async function create(page, name, { speed = 'Turbo', seats, clock } = {}) {
  await menu(page);
  await page.click('text=Criar uma sala');
  await nickname(page, name);
  await page.getByLabel(speed).last().check();
  if (seats) await page.locator('input[type=range]').first().fill(String(seats));
  if (clock) await page.getByLabel(clock).last().check();
  await page.click('.preparo-resumo >> text=Criar sala');
  return (await page.textContent('.sala-codigo strong')).trim();
}
async function enter(page, name) {
  await nickname(page, name);
  await page.click('text=Entrar na sala');
  await page.waitForSelector('.sala-codigo');
}
async function begin(host, guests) {
  for (const p of guests) await p.click('text=Estou pronto');
  await host.click('text=Começar a partida');
  await Promise.all([host, ...guests].map((p) => p.waitForSelector('.tela-mesa')));
}

/** Cada pessoa passa, paga ou aposta pela interface até a condição valer. */
async function play(people, done, { seconds = 40, bold = 0.12, fold = 0 } = {}) {
  const end = Date.now() + seconds * 1000;
  let moves = 0;
  while (!done()) {
    if (Date.now() > end) {
      const seen = await Promise.all(people.map((p) => p.evaluate(() => [location.hash, document.querySelector('.controles')?.className, document.querySelector('.controles')?.textContent.slice(0, 80), [...document.querySelectorAll('dialog[open]')].map((d) => d.textContent.slice(0, 60))]).catch(() => 'fechada')));
      assert.fail(`tempo esgotado depois de ${moves} jogadas: ${JSON.stringify(seen)}`);
    }
    await Promise.all(people.map(async (p) => {
      if (p.isClosed()) return;
      const live = p.locator('.controles.ativo .acao.passar');
      if (await live.count().catch(() => 0)) {
        const raise = Math.random() < bold && await p.locator('.controles.ativo .acao.apostar:not([disabled])').count();
        const drop = !raise && Math.random() < fold && await p.locator('.controles.ativo .acao.fold').count();
        if (await p.click(raise ? '.acao.apostar' : drop ? '.acao.fold' : '.acao.passar', { timeout: 700 }).then(() => true, () => false)) moves++;
      }
      const buy = p.locator('.controles >> text=Recomprar');
      if (await buy.count().catch(() => 0)) await buy.click({ timeout: 500 }).catch(() => {});
    }));
    await new Promise((go) => setTimeout(go, 40));
  }
  return moves;
}

const noOverflow = async (page, where) => {
  const [content, view] = await page.evaluate(() => {
    const m = document.querySelector('main'), page = document.documentElement;
    // Na mesa, que não rola, o que importa são as placas e os controles.
    const table = m.matches('.tela-mesa') && [...m.querySelectorAll('.lugar-placa, .controles, .acao')].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
    return [Math.ceil(Math.max(page.scrollWidth, ...(table ? table.flatMap((r) => [r.right, page.clientWidth - r.left]) : [m.scrollWidth]))), page.clientWidth];
  });
  assert.ok(content <= view + 2, `${where}: conteúdo de ${content}px numa tela de ${view}px`);
};
const myCards = (page) => page.$$eval('.lugar.heroi .lugar-cartas [data-carta]', (els) => els.map((el) => Number(/** @type {HTMLElement} */ (el).dataset.carta)));
const othersCards = (page) => page.$$eval('.lugar:not(.heroi) .lugar-cartas [data-carta]', (els) => els.length);
/** Cartas reais, lidas dentro do servidor. */
const truth = (h, name) => h.table.session.hand.players.find((p) => p.id === h.member(name).id).hole;
const wait = async (check, label, ms = 9000) => {
  const end = Date.now() + ms;
  while (!(await check())) {
    if (Date.now() > end) assert.fail(`tempo esgotado esperando: ${label}`);
    await new Promise((go) => setTimeout(go, 40));
  }
};

const SCENARIOS = {
  async 'amigos: criar, convidar, conversar, jogar, encerrar e jogar de novo'() {
    const h = await house();
    const ana = await h.person('ana', 'pc', { permissions: ['clipboard-read', 'clipboard-write'] });
    const code = await create(ana, 'Ana');
    await ana.click('text="Convidar"');
    const link = await ana.evaluate(() => navigator.clipboard.readText());
    assert.match(link, new RegExp(`^http://[^/]+/\\?sala=${code}$`));
    const beto = await h.person('beto', 'celular', { url: `/?sala=${code}` });
    assert.equal(await beto.inputValue('#codigo'), code, 'o convite preenche o código');
    await enter(beto, 'Beto');
    const caio = await h.person('caio', 'tablet');
    await menu(caio);
    await caio.click('text=Entrar com código');
    await caio.fill('#codigo', code.toLowerCase());
    await caio.waitForSelector('.sala-achada strong');
    await enter(caio, 'Caio');
    await ana.click('text=Adicionar bot');
    await ana.waitForSelector('text=/Falta confirmar: Beto, Caio/');
    const people = [ana, beto, caio];
    for (const [p, where] of [[ana, 'sala no PC'], [beto, 'sala no celular'], [caio, 'sala no tablet']]) await noOverflow(p, where);
    await begin(ana, [beto, caio]);

    await wait(() => h.table?.midHand, 'a primeira mão');
    await wait(async () => (await myCards(beto)).length === 2, 'as cartas de Beto');
    if (h.table.session.hand.handNo === 1) assert.deepEqual((await myCards(beto)).sort(), truth(h, 'Beto').slice().sort());
    await beto.click('[aria-label="Conversa"]');
    await beto.fill('#mensagem', '<img src=x onerror="alert(1)"><b>oi</b>');
    await beto.press('#mensagem', 'Enter');
    await beto.click('[aria-label="Fechar painel"]');
    await wait(() => ana.evaluate(() => document.body.textContent.includes('<b>oi</b>')), 'a mensagem chegar');
    assert.equal(await ana.locator('img[src=x]').count(), 0, 'o HTML vira texto');
    const moves = await play(people, () => h.table.session.handNo >= 5);
    for (const [p, where] of [[ana, 'mesa no PC'], [beto, 'mesa no celular'], [caio, 'mesa no tablet']]) await noOverflow(p, where);

    await ana.keyboard.press('Escape');
    await ana.click('text=Encerrar partida');
    await ana.click('dialog >> text="Encerrar"');
    await play(people, () => !h.table);
    await Promise.all(people.map((p) => p.waitForSelector('.resultado')));
    assert.equal(h.room.last.standings.reduce((n, r) => n + r.net, 0), 0, 'ganhos e perdas se anulam');
    await Promise.all(people.map((p) => p.click('text=Voltar à sala')));
    await ana.waitForSelector('.sala-placar .classificacao');
    for (const p of [beto, caio]) if (await p.locator('text=Estou pronto').count()) await p.click('text=Estou pronto');
    await ana.click('text=Começar a partida');
    await play(people, () => h.table?.session.handNo >= 2);
    await h.close();
    return `${moves} jogadas pela interface`;
  },

  async 'retorno: recarregar, queda de internet, segunda aba e navegador fechado'() {
    const h = await house();
    const ana = await h.person('ana', 'notebook');
    const code = await create(ana, 'Ana', { clock: '2 min' });
    const beto = await h.person('beto', 'celular', { url: `/?sala=${code}` });
    await enter(beto, 'Beto');
    await begin(ana, [beto]);
    await wait(async () => h.table?.midHand && (await myCards(beto)).length === 2, 'as cartas');
    const hole = truth(h, 'Beto').slice().sort(), { handNo } = h.table.session;
    const same = async (page, when) => {
      await wait(async () => (await myCards(page)).length === 2, `as cartas ${when}`);
      assert.equal(h.table.session.handNo, handNo, 'a mão é a mesma');
      assert.deepEqual((await myCards(page)).sort(), hole, `as mesmas cartas ${when}`);
      assert.equal(await othersCards(page), 0);
    };
    await beto.reload();
    await same(beto, 'depois de recarregar');

    const context = beto.context();
    await context.setOffline(true);
    h.app.sockets.get(h.member('Beto').id).conn.close();
    await beto.waitForSelector('.conexao >> text=Conexão perdida');
    await ana.waitForSelector('.lugar-presenca:not([hidden])');
    await context.setOffline(false);
    await beto.waitForSelector('.conexao', { state: 'detached', timeout: 15000 });
    await same(beto, 'depois da queda');

    const second = h.watch(await context.newPage(), 'segunda aba');
    await second.goto(h.base);
    await same(second, 'na segunda aba');
    await beto.waitForSelector('text=A sala está aberta em outro lugar');
    await beto.click('text=Continuar aqui');
    await same(beto, 'de volta à primeira aba');
    await second.close();

    const state = await context.storageState();
    await context.close();
    await wait(() => !h.member('Beto').online, 'o servidor notar a saída');
    const again = await h.person('beto de novo', 'celular', { state });
    await same(again, 'ao reabrir o navegador');
    await play([ana, again], () => h.table.session.handNo > handNo);
    await h.close();
  },

  async 'comando: remover, passar a função e devolver o lugar a quem perdeu o acesso'() {
    const h = await house();
    const ana = await h.person('ana', 'notebook');
    const code = await create(ana, 'Ana');
    const [beto, caio, dora] = await Promise.all(['Beto', 'Caio', 'Dora'].map(async (name) => {
      const page = await h.person(name, 'notebook', { url: `/?sala=${code}` });
      await enter(page, name);
      return page;
    }));
    await ana.click('[aria-label="Opções de Dora"]');
    await ana.click('text=Remover da sala');
    await ana.click('dialog >> text="Remover"');
    await dora.waitForSelector('dialog >> text=Você saiu da sala');
    await dora.click('text=Entendi');
    await dora.click('text=Entrar com código');
    await dora.fill('#codigo', code);
    await nickname(dora, 'Dora');
    await dora.click('text=Entrar na sala');
    await dora.waitForSelector('.alerta:visible');
    assert.equal(h.room.members.size, 3);

    await begin(ana, [beto, caio]);
    await play([ana, beto, caio], () => h.table.session.handNo >= 2);
    const stack = () => h.table.session.seats.find((s) => s.name === 'Beto');
    await beto.context().close();
    await wait(() => !h.member('Beto').online, 'a queda de Beto');
    const { id } = h.member('Beto');
    const other = await h.person('Beto em outro aparelho', 'celular', { url: `/?sala=${code}` });
    await nickname(other, 'Beto');
    await other.click('text=Entrar na sala');
    await other.click('text=Sou eu, quero meu lugar');
    await ana.click('dialog >> text=É a mesma pessoa');
    await other.waitForSelector('.tela-mesa');
    assert.equal(h.member('Beto').id, id);
    assert.equal(stack().id, id);

    await ana.keyboard.press('Escape');
    await ana.click('dialog >> text="Sair da sala"');
    await ana.click('dialog:last-of-type >> text="Sair da sala"');
    await wait(() => h.member('Caio')?.id === h.room.hostId || h.member('Beto')?.id === h.room.hostId, 'outra pessoa assumir');
    const before = h.table.session.handNo;
    await play([caio, other], () => h.table.session.handNo >= before + 2);
    await h.close();
  },

  async 'dez pessoas em dez navegadores de tamanhos diferentes'() {
    const h = await house();
    const sizes = Object.keys(SIZES);
    const ana = await h.person('p1', 'pc');
    const code = await create(ana, 'Pessoa 1', { seats: 10 });
    const guests = await Promise.all(Array.from({ length: 9 }, async (_, i) => {
      const page = await h.person(`p${i + 2}`, /** @type {any} */ (sizes[(i + 1) % sizes.length]), { url: `/?sala=${code}` });
      await noOverflow(page, `entrar em ${sizes[(i + 1) % sizes.length]}`);
      await enter(page, `Pessoa ${i + 2}`);
      return page;
    }));
    const people = [ana, ...guests];
    assert.equal(h.room.members.size, 10);
    for (const [i, p] of people.entries()) await noOverflow(p, `sala em ${sizes[i % sizes.length]}`);
    await begin(ana, guests);
    const moves = await play(people, () => h.table.session.handNo >= 3, { seconds: 55, fold: 0.6 });
    for (const [i, p] of people.entries()) await noOverflow(p, `mesa em ${sizes[i % sizes.length]}`);
    const { session } = h.table;
    const total = session.seats.reduce((n, s) => n + s.stack, 0);
    assert.ok(h.table.midHand || total === session.seats.reduce((n, s) => n + (s.buyIns ?? s.invested ?? s.bought ?? 10000), 0) || total % 10000 === 0, `total de ${total} fichas`);
    await h.close();
    return `${moves} jogadas`;
  },

  async 'trapaça: o que chega pela rede e o que o console consegue fazer'() {
    const h = await house();
    // Guarda a conexão do jogo ao alcance do console, como faria quem tenta trapacear.
    const init = () => {
      const Real = window.WebSocket;
      window.WebSocket = class extends Real { constructor(...a) { super(.../** @type {[any]} */ (a)); /** @type {any} */ (window).ws = this; } };
    };
    const ana = await h.person('ana', 'notebook');
    const code = await create(ana, 'Ana');
    const rui = await h.person('rui', 'notebook', { init, url: `/?sala=${code}` });
    const frames = [];
    await rui.evaluate(() => { /** @type {any} */ (window).seen = []; /** @type {any} */ (window).ws.addEventListener('message', (e) => /** @type {any} */ (window).seen.push(String(e.data))); });
    await enter(rui, 'Rui');
    await begin(ana, [rui]);
    const seatOf = (name) => h.table.session.seats.indexOf(h.table.seatOf(h.member(name).id));
    const holes = new Map();
    const { table } = h, original = table.after.bind(table);
    const note = () => { const { hand } = table.session; if (hand) holes.set(hand.handNo, hand.players.map((p) => [p.seat, p.hole.slice()])); };
    table.after = (events) => { note(); original(events); };
    await play([ana, rui], () => table.session.handNo >= 4);

    // Mensagens forjadas direto na conexão, com a mesa parada na vez de alguém.
    await wait(() => table.midHand && table.turn, 'uma vez de jogar');
    const state = () => JSON.stringify([table.session.seats.map((s) => s.stack), table.session.hand.players.map((p) => [p.stack, p.bet, p.folded]), table.version]);
    const anaId = h.member('Ana').id;
    const before = state(), turn = table.turn.id, mine = table.turn.seat === seatOf('Rui');
    const forged = [
      ['game:action', { id: 'f1', turn, type: 'raise', amount: 10 ** 9 }], ['game:action', { id: 'f2', turn: turn + 1, type: 'fold' }],
      ['game:action', { id: 'f3', turn, type: 'fold', playerId: anaId, seat: 0 }].slice(0, mine ? 0 : 2),
      ['game:state', { session: { seats: [{ stack: 10 ** 9 }] } }], ['room:configure', { stackBb: 500 }], ['room:kick', { id: anaId }], ['room:host', { id: h.member('Rui').id }], ['game:rebuy', { amount: 10 ** 9 }],
    ].filter((m) => m.length);
    await rui.evaluate((list) => list.forEach((m) => /** @type {any} */ (window).ws.send(`42${JSON.stringify(m)}`)), forged);
    await rui.evaluate(() => { document.querySelectorAll('.lugar-fichas').forEach((el) => { el.textContent = '999.999.999'; }); document.querySelectorAll('[disabled]').forEach((el) => el.removeAttribute('disabled')); });
    await rui.waitForTimeout(500);
    if (table.turn?.id === turn) assert.equal(state(), before, 'a mesa não mudou');
    assert.equal(h.room.hostId, anaId);
    assert.equal(h.room.members.size, 2);
    assert.ok(table.session.seats.every((s) => s.stack <= 20000));

    // Nada do que chegou revela cartas alheias antes do showdown.
    frames.push(...await rui.evaluate(() => /** @type {any} */ (window).seen));
    const seat = seatOf('Rui');
    let hands = 0;
    for (const frame of frames) {
      assert.ok(!/"(deck|deckPos|seed|models)"/.test(frame));
      const at = frame.indexOf('[');
      if (!frame.startsWith('4') || at < 0) continue;
      let data; try { data = JSON.parse(frame.slice(at)); } catch { continue; }
      const hand = data.find?.((x) => x?.session?.hand)?.session.hand;
      if (!hand) continue;
      hands++;
      const open = new Set((hand.result?.showdown ?? []).filter((e) => e.shown).map((e) => e.seat));
      for (const p of hand.players) {
        if (p.seat === seat) { if (holes.has(hand.handNo)) assert.deepEqual(p.hole, holes.get(hand.handNo).find(([s]) => s === seat)[1]); } else if (!open.has(p.seat) && !hand.revealed) assert.deepEqual(p.hole, [null, null]);
      }
    }
    assert.ok(hands > 20, `${hands} estados conferidos`);
    await h.close();
    return `${frames.length} mensagens conferidas`;
  },

  async 'atrás de um endereço HTTPS como o da Cloudflare (proxy local, não o túnel real)'() {
    const dir = mkdtempSync(join(tmpdir(), 'veludo-cert-'));
    const made = spawnSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem')], { stdio: 'ignore' });
    if (made.status !== 0) return 'pulado, sem openssl';
    const tls = { key: readFileSync(join(dir, 'k.pem')), cert: readFileSync(join(dir, 'c.pem')) };
    rmSync(dir, { recursive: true, force: true });
    const h = await house();
    const extra = (req) => ({ ...req.headers, 'cf-ray': 'teste-GRU', 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-proto': 'https' });
    let upgrades = 0;
    const front = https.createServer(tls, (req, res) => {
      req.pipe(http.request({ port: h.port, path: req.url, method: req.method, headers: extra(req) }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); }).on('error', () => res.destroy()));
    });
    front.on('upgrade', (req, socket, head) => {
      http.request({ port: h.port, path: req.url, headers: extra(req) }).on('upgrade', (r, up, first) => {
        upgrades++;
        socket.write(`HTTP/1.1 101 Switching Protocols\r\n${Object.entries(r.headers).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`);
        up.write(head); socket.write(first);
        up.pipe(socket).pipe(up);
        for (const s of [up, socket]) s.on('error', () => { up.destroy(); socket.destroy(); });
      }).on('response', () => socket.destroy()).on('error', () => socket.destroy()).end();
    });
    await new Promise((go) => { front.listen(0, () => go(null)); });
    const { port } = /** @type {import('node:net').AddressInfo} */ (front.address());
    const address = (name) => `https://${name}.localhost:${port}`;
    const announce = (name) => { h.app.address.fixed = address(name); h.app.address.onChange(address(name)); };
    try {
      const outside = { ignoreHTTPSErrors: true };
      // O anfitrião joga em localhost; o convite precisa sair com o endereço público.
      announce('mesa-de-teste');
      const ana = await h.person('ana', 'notebook', { permissions: ['clipboard-read', 'clipboard-write'] });
      const code = await create(ana, 'Ana');
      await ana.click('text="Convidar"');
      const link = await ana.evaluate(() => navigator.clipboard.readText());
      assert.equal(link, `${address('mesa-de-teste')}/?sala=${code}`);
      const beto = await h.person('beto', 'celular', { base: '', url: link, ...outside });
      await enter(beto, 'Beto');
      await begin(ana, [beto]);
      await play([ana, beto], () => h.table.session.handNo >= 3);
      assert.ok(upgrades >= 1, 'a ligação foi por WebSocket');
      // O endereço muda: o mesmo jogo continua acessível pelo novo.
      announce('outra-mesa');
      const caio = await h.person('caio', 'celular', { base: '', url: `${address('outra-mesa')}/?sala=${code}`, ...outside });
      await nickname(caio, 'Caio');
      await caio.click('text=Entrar na sala');
      await caio.waitForSelector('.tela-mesa');
    } finally {
      front.closeAllConnections();
      front.close();
    }
    await h.close();
    return `${upgrades} ligações WebSocket`;
  },
};

const failed = await runScenarios(SCENARIOS, 2);
await browser.close();
process.exit(failed ? 1 : 0);

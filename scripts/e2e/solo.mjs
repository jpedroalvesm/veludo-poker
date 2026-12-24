/**
 * Teste de ponta a ponta: abre dist/veludo-solo.html como arquivo local, sem rede, e joga pela interface.
 * Uso: npm run build && npm run e2e [-- cenário…]   Requer Playwright com Chromium instalado.
 */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPlaywright, runScenarios } from './navegador.mjs';

const PAGE = pathToFileURL(fileURLToPath(new URL('../../dist/veludo-solo.html', import.meta.url))).href;
const { chromium } = loadPlaywright();
const browser = await chromium.launch();
const wrap = (data) => JSON.stringify({ format: 1, data });

/** Abre o jogo num navegador limpo; falha se houver erro de página ou qualquer acesso à rede. */
async function open({ width = 1280, height = 800, profile = {}, settings = {}, fresh = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 900, isMobile: width < 900, locale: 'pt-BR' });
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.stack || e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('request', (r) => { if (/^(https?|wss?):/.test(r.url())) problems.push(`acesso à rede: ${r.url()}`); });
  await page.goto(PAGE);
  if (!fresh) {
    await page.evaluate(([p, s]) => { localStorage.setItem('veludo.profile', p); localStorage.setItem('veludo.settings', s); }, [
      wrap({ name: 'Teste', avatar: 'j1', bankroll: 50000, welcomed: true, refills: 0, lessons: [], setups: {}, ...profile }),
      wrap({ speed: 'turbo', sound: false, clock: 0, opponents: 3, difficulty: 'easy', ...settings }),
    ]);
    await page.reload();
  }
  const read = (key) => page.evaluate((k) => JSON.parse(localStorage.getItem(`veludo.${k}`) || '{"data":null}').data, key);
  const saves = async () => Object.values((await read('saves')) ?? {});
  const close = async () => { await context.close(); assert.deepEqual(problems, [], 'sem erros nem acesso à rede'); };
  return { page, read, saves, close };
}

const MODES = { cash: 1, tournament: 2, headsup: 3, training: 4 };
async function sit(page, mode) {
  await page.click(`.modo:nth-child(${MODES[mode]})`);
  await page.click('text=Sentar à mesa');
  await page.waitForSelector('.controles');
}
const noOverflow = async (page, where) => {
  const [content, view] = await page.evaluate(() => { const m = document.querySelector('main'); return [Math.max(m.scrollWidth, document.documentElement.scrollWidth), m.clientWidth]; });
  assert.ok(content <= view + 1, `${where}: conteúdo de ${content}px numa tela de ${view}px`);
};

/** Na vez do jogador, o pote na tela tem de ser igual à soma do que cada um já colocou. */
let potChecks = 0;
async function checkPot(page) {
  const seen = await page.evaluate(() => {
    if (!document.querySelector('.controles.ativo')) return null;
    const hand = /** @type {any} */ (Object.values(JSON.parse(localStorage.getItem('veludo.saves') || '{"data":{}}').data)[0])?.hand;
    if (hand?.toAct !== 0) return null;
    return { shown: document.querySelector('.pote-texto strong').textContent, real: hand.players.reduce((sum, p) => sum + p.committed + (p.dead || 0), 0).toLocaleString('pt-BR') };
  });
  if (!seen) return;
  potChecks++;
  assert.equal(seen.shown, seen.real, 'pote exibido');
}

/** Joga pela interface até `done` devolver verdadeiro. `move` escolhe o botão. */
async function playUntil(page, done, { move, seconds = 40 }) {
  const end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    if (await done()) return;
    await checkPot(page);
    const did = await page.evaluate(move);
    await page.waitForTimeout(did ? 20 : 40);
  }
  const state = await page.evaluate(() => ({
    tela: location.hash, topo: document.querySelector('header')?.textContent, janela: document.querySelector('dialog[open]')?.textContent.slice(0, 120),
    controles: document.querySelector('.controles')?.textContent, ultimas: [...document.querySelectorAll('.registro li, .historico-acoes li')].slice(-3).map((x) => x.textContent),
  }));
  throw new Error(`o tempo do cenário acabou: ${JSON.stringify(state)}`);
}
/** Estas funções rodam na página e só usam o que um jogador usaria: botões visíveis. */
const callAlong = () => {
  const button = document.querySelector('dialog[open] .botao.ouro') || document.querySelector('.controles.ativo .passar');
  button?.click();
  return !!button;
};
const shove = () => {
  const dialog = document.querySelector('dialog[open]');
  if (dialog) { [...dialog.querySelectorAll('button')].find((b) => /Sair da mesa|Ver resultado/.test(b.textContent))?.click(); return true; }
  const all = document.querySelector('.controles.ativo .atalho.tudo');
  if (all) { all.click(); document.querySelector('.controles.ativo .apostar').click(); return true; }
  const button = document.querySelector('.controles.ativo .apostar') || document.querySelector('.controles.ativo .passar') || [...document.querySelectorAll('.controles button')].find((b) => /Avançar/.test(b.textContent));
  button?.click();
  return !!button;
};
const onScreen = (page, hash) => page.evaluate((x) => location.hash === `#${x}`, hash);

const SCENARIOS = {
  async 'primeira visita e navegação'() {
    for (const [width, height] of [[1280, 800], [360, 740], [700, 900]]) {
      const { page, read, saves, close } = await open({ width, height, fresh: true });
      await page.fill('dialog input[type=text]', 'Ana');
      await page.click('text=Entrar no salão');
      assert.equal((await read('profile')).name, 'Ana');
      for (const label of ['Estatísticas', 'Histórico', 'Tutorial', 'Ranking das mãos', 'Configurações']) {
        await page.click(`.menu-links >> text=${label}`);
        await page.waitForSelector(`h1:has-text("${label}")`);
        await noOverflow(page, `${label} em ${width}px`);
        await page.click('main header button');
        await page.waitForSelector('.menu');
      }
      for (const n of Object.values(MODES)) {
        await page.click(`.modo:nth-child(${n})`);
        await page.waitForSelector('text=Sentar à mesa');
        await noOverflow(page, `nova partida ${n} em ${width}px`);
        await page.click('main header button');
        await page.waitForSelector('.menu');
      }
      await close();
    }
  },

  async 'fechar no meio da mão e retomar'() {
    const { page, read, saves, close } = await open({ settings: { opponents: 4 } });
    await sit(page, 'cash');
    // Para numa vez do jogador em que alguém já desistiu deixando fichas na rodada: o pote precisa contá-las.
    await playUntil(page, async () => {
      if (!(await page.$('.controles.ativo .passar'))) return false;
      const hand = (await saves())[0]?.hand;
      return hand?.toAct === 0 && hand.players.some((p) => p.folded && p.bet > 0);
    }, { move: callAlong, seconds: 60 });
    const before = (await saves())[0];
    assert.equal(before.hand.toAct, 0);
    const pot = await page.textContent('.pote-texto strong');
    const inPot = before.hand.players.reduce((sum, p) => sum + p.committed + (p.dead || 0), 0);
    assert.equal(pot, inPot.toLocaleString('pt-BR'), 'o pote exibido é a soma das apostas');
    await page.reload();
    await page.waitForSelector('.controles.ativo');
    const after = (await saves())[0];
    assert.deepEqual(after.hand, before.hand, 'a mão continua idêntica');
    assert.equal(await page.textContent('.pote-texto strong'), pot);
    await page.keyboard.press('Escape');
    await page.click('text=Salvar e ir ao menu');
    await page.click('text=Continuar cash game');
    await page.waitForSelector('.controles.ativo');
    assert.deepEqual((await saves())[0].hand, before.hand);
    await close();
  },

  async 'encerrar devolve as fichas ao saldo'() {
    const { page, read, saves, close } = await open({ width: 390, height: 844 });
    await sit(page, 'cash');
    assert.equal((await read('profile')).bankroll, 40000);
    await playUntil(page, async () => ((await read('hands'))?.length ?? 0) >= 2, { move: callAlong });
    await page.click('[aria-label^="Pausar"]');
    await page.click('text=Encerrar partida');
    await page.click('dialog >> text="Encerrar"');
    await page.waitForFunction(() => location.hash === '#resultado');
    const [record] = await read('sessions');
    assert.equal((await read('profile')).bankroll, 50000 + record.net);
    assert.equal((await saves()).length, 0);
    await noOverflow(page, 'resultado');
    await page.click('text=Rever as mãos');
    await page.click('.lista-item');
    await page.waitForSelector('text=Ações');
    await noOverflow(page, 'mão');
    await close();
  },

  async 'torneio até a classificação final'() {
    const { page, read, saves, close } = await open({ settings: { opponents: 4, stackBb: 20, animations: false } });
    await sit(page, 'tournament');
    await playUntil(page, () => onScreen(page, 'resultado'), { move: shove, seconds: 50 });
    const [record] = await read('sessions');
    assert.equal(record.entrants, 5);
    assert.ok(record.place >= 1 && record.place <= 5);
    await page.waitForSelector('text=Classificação final');
    await close();
  },

  async 'heads-up sem animações até o fim'() {
    const { page, read, saves, close } = await open({ width: 844, height: 390, settings: { animations: false, stackBb: 20 } });
    await sit(page, 'headsup');
    await playUntil(page, () => onScreen(page, 'resultado'), { move: shove, seconds: 45 });
    const [record] = await read('sessions');
    assert.ok([1, 2].includes(record.place));
    await close();
  },

  async 'treinamento mostra dicas e avalia decisões'() {
    const { page, read, saves, close } = await open({ width: 390, height: 844 });
    await sit(page, 'training');
    await page.waitForSelector('.controles.ativo');
    await page.waitForSelector('.dica-acao');
    assert.match(await page.textContent('.dica-numeros'), /Equidade/);
    await page.click('.controles.ativo .passar');
    await page.waitForFunction(() => document.querySelector('.leitura [data-nota]'));
    assert.equal((await read('profile')).bankroll, 50000, 'o treino não mexe no saldo');
    await close();
  },

  async 'tempo esgotado age sozinho'() {
    const { page, close } = await open({ settings: { clock: 15 } });
    await sit(page, 'cash');
    await page.waitForSelector('.controles.ativo');
    await page.waitForSelector('text=/Tempo esgotado/', { timeout: 17000 });
    await close();
  },

  async 'valor da aposta: atalhos, campo, limites e teclado'() {
    const { page, read, saves, close } = await open({ settings: { opponents: 2 } });
    await sit(page, 'cash');
    await page.waitForSelector('.controles.ativo .ajuste');
    const { hand } = (await saves())[0];
    await page.fill('#valor-aposta', '1');
    await page.dispatchEvent('#valor-aposta', 'change');
    assert.equal(await page.inputValue('#valor-aposta'), '200', 'valor abaixo do mínimo vira o raise mínimo');
    await page.fill('#valor-aposta', '99999999');
    await page.dispatchEvent('#valor-aposta', 'change');
    assert.match(await page.textContent('.apostar'), /All-in/);
    await page.click('[aria-label="Diminuir um big blind"]');
    const me = hand.players.find((p) => p.seat === 0);
    assert.equal(await page.inputValue('#valor-aposta'), (me.stack + me.bet - 100).toLocaleString('pt-BR'));
    await page.locator('#valor-aposta').blur();
    await page.keyboard.press('r');
    await page.waitForFunction(() => !document.querySelector('.controles.ativo'));
    const log = await page.evaluate(() => /** @type {any} */ (Object.values(JSON.parse(localStorage.getItem('veludo.saves')).data)[0])?.hand.actions ?? []);
    assert.ok(log.some((a) => a.seat === 0 && a.type === 'raise' && a.to === me.stack + me.bet - 100));
    await close();
  },

  async 'cópia de segurança e apagar tudo'() {
    const { page, read, saves, close } = await open({ profile: { name: 'Rui', bankroll: 4321 } });
    await page.click('text=Configurações');
    await page.click('text=Criar cópia');
    const text = await page.inputValue('textarea.copia');
    await page.click('dialog >> text=Fechar');
    await page.click('text=Apagar tudo');
    await page.click('dialog >> text="Apagar"');
    await page.waitForFunction(() => !/Rui/.test(localStorage.getItem('veludo.profile') || ''));
    await page.click('text=Restaurar cópia');
    await page.fill('textarea.copia', 'inválido');
    await page.click('dialog >> text="Restaurar"');
    await page.waitForSelector('text=/cópia válida/');
    await page.click('text=Restaurar cópia');
    await page.fill('textarea.copia', text);
    await page.click('dialog >> text="Restaurar"');
    await page.waitForFunction(() => /Rui/.test(localStorage.getItem('veludo.profile') || ''));
    assert.equal((await read('profile')).bankroll, 4321);
    await page.check('.amostra:has-text("Bordô") input >> nth=0', { force: true });
    assert.equal(await page.getAttribute('html', 'data-feltro'), 'bordo');
    await page.reload();
    assert.equal(await page.getAttribute('html', 'data-feltro'), 'bordo');
    await close();
  },

  async 'lições com mesa: mão guiada e posições'() {
    for (const [width, height] of [[1280, 800], [390, 844], [844, 390]]) {
      const { page, read, close } = await open({ width, height });
      const seatsApart = async () => {
        await page.waitForTimeout(250);
        const spots = await page.$$eval('.palco-licao .lugar', (list) => list.map((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; }));
        for (let a = 0; a < spots.length; a++) for (let b = 0; b < a; b++) assert.ok(Math.hypot(spots[a][0] - spots[b][0], spots[a][1] - spots[b][1]) > 60, `jogadores sobrepostos em ${width}px`);
      };
      await page.click('text=Tutorial');
      await page.click('text=Posições e blinds');
      await seatsApart();
      await page.click('main header button');
      await page.click('text=Sua primeira mão');
      await seatsApart();
      // Tenta cada opção até acertar, como faria quem está aprendendo.
      for (let i = 0; i < 40 && !(await page.$('text=Lição concluída')); i++) {
        await page.evaluate((k) => { const b = [...document.querySelectorAll('.licao-painel .opcoes button:not([disabled])')]; b[k % b.length]?.click(); }, i);
        await page.waitForTimeout(120);
      }
      await page.waitForSelector('text=Lição concluída');
      assert.ok((await read('profile')).lessons.includes('mao'));
      await close();
    }
  },

  async 'armazenamento bloqueado: joga e avisa'() {
    const context = await browser.newContext({ viewport: { width: 720, height: 900 }, locale: 'pt-BR' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const crashes = [];
    page.on('pageerror', (e) => crashes.push(e.message));
    // Um quadro com sandbox nega o localStorage, como alguns navegadores em modo restrito.
    await page.setContent('<iframe sandbox="allow-scripts" style="border:0;width:700px;height:860px"></iframe>');
    await page.$eval('iframe', (el, html) => { /** @type {HTMLIFrameElement} */ (el).srcdoc = html; }, await readFile(fileURLToPath(PAGE), 'utf8'));
    const frame = await (await page.waitForSelector('iframe')).contentFrame();
    await frame.waitForSelector('dialog >> text=/bloqueou o armazenamento/');
    await frame.click('text=Entrar no salão');
    await sit(frame, 'cash');
    await frame.click('.controles.ativo .passar');
    await context.close();
    assert.deepEqual(crashes, []);
  },
};

const failed = await runScenarios(SCENARIOS, 4);
if (potChecks) console.log(`pote conferido em ${potChecks} decisões`);
await browser.close();
process.exit(failed ? 1 : 0);

/** Ponto de entrada: monta o aplicativo e alterna entre as telas. */
import { AudioEngine } from './audio/audio.js';
import { ONLINE_SCREENS, startOnline } from './online/index.js';
import { App } from './state/app.js';
import { cardSymbols } from './ui/art/cards.js';
import { closeDialogs, dialog, toast } from './ui/components.js';
import { fill, h, svg } from './ui/dom.js';
import { historyScreen, handScreen } from './ui/screens/history.js';
import { menuScreen } from './ui/screens/menu.js';
import { newGameScreen, opponentsScreen } from './ui/screens/newGame.js';
import { rankingsScreen } from './ui/screens/rankings.js';
import { resultsScreen } from './ui/screens/results.js';
import { settingsScreen } from './ui/screens/settings.js';
import { statsScreen } from './ui/screens/stats.js';
import { lessonScreen, tutorialScreen } from './ui/screens/tutorial.js';
import { tableScreen } from './ui/table/tableScreen.js';

/**
 * Cada tela recebe (app, nav, params) e devolve { el, mounted?, destroy? }.
 * `needs` indica o parâmetro sem o qual a tela não abre (por exemplo, depois de recarregar a página) e
 * `ready` é a condição para abrir, no modo Online.
 * @type {Record<string, { hash: string, view: Function, needs?: string, ready?: (nav: any) => boolean }>}
 */
const SCREENS = {
  menu: { hash: 'menu', view: menuScreen },
  new: { hash: 'nova-partida', view: newGameScreen },
  opponents: { hash: 'adversarios', view: opponentsScreen },
  table: { hash: 'mesa', view: tableScreen, needs: 'session' },
  results: { hash: 'resultado', view: resultsScreen, needs: 'record' },
  stats: { hash: 'estatisticas', view: statsScreen },
  history: { hash: 'historico', view: historyScreen },
  hand: { hash: 'mao', view: handScreen, needs: 'hand' },
  tutorial: { hash: 'tutorial', view: tutorialScreen },
  lesson: { hash: 'licao', view: lessonScreen },
  rankings: { hash: 'ranking', view: rankingsScreen },
  settings: { hash: 'configuracoes', view: settingsScreen },
  ...ONLINE_SCREENS,
};

class Router {
  /** @param {App} app @param {AudioEngine} audio @param {Element} root */
  constructor(app, audio, root) {
    this.app = app;
    this.audio = audio;
    this.root = root;
    /** @type {any} */
    this.current = null;
    this.name = '';
    this.previous = 'menu';
    /** Ligação do modo Online, quando existe. @type {any} */
    this.online = null;
    /** Opção aberta no menu: solo ou online. */
    this.tab = 'solo';
    window.addEventListener('hashchange', () => {
      const name = this.fromHash();
      if (name && name !== this.name) this.go(name);
    });
  }

  fromHash() {
    const hash = location.hash.slice(1);
    return Object.keys(SCREENS).find((k) => SCREENS[k].hash === hash);
  }

  /** @param {string} name @param {Record<string, any>} [params] */
  go(name, params = {}) {
    let screen = SCREENS[name] || SCREENS.menu;
    if (name === 'table' && !params.session) params.session = this.app.openSessions()[0];
    if ((screen.needs && !params[screen.needs]) || (screen.ready && !screen.ready(this))) {
      if (screen.ready) this.tab = 'online';
      name = 'menu';
      screen = SCREENS.menu;
    }
    if (name === 'menu' && params.tab) this.tab = params.tab;
    if (this.current) {
      closeDialogs();
      this.current.destroy?.();
    }
    if (this.name && this.name !== name) this.previous = this.name;
    this.name = name;
    this.current = screen.view(this.app, this, { ...params, audio: this.audio });
    fill(this.root, this.current.el);
    document.body.dataset.tela = name;
    if (location.hash.slice(1) !== screen.hash) location.hash = screen.hash;
    this.current.el.scrollTop = 0;
    this.current.mounted?.();
  }

  /** Volta à tela anterior, sem reabrir a mesa por acidente. */
  back() {
    this.go(['stats', 'history', 'tutorial', 'new', 'menu'].includes(this.previous) ? this.previous : 'menu');
  }
}

function applyTheme(settings) {
  const d = document.documentElement.dataset;
  d.feltro = settings.felt;
  d.borda = settings.rail;
  d.verso = settings.cardBack;
  d.cores = settings.fourColor ? '4' : '2';
  d.animacoes = settings.animations ? 'sim' : 'nao';
}

function boot() {
  const root = document.getElementById('app');
  const app = new App();
  const audio = new AudioEngine();
  document.body.prepend(svg(cardSymbols()));
  applyTheme(app.settings);
  audio.configure(app.settings);
  app.on('settings', (s) => { applyTheme(s); audio.configure(s); });
  app.on('problem', (message) => toast(message));
  app.pendingProblems.splice(0).forEach((message) => toast(message));

  document.addEventListener('pointerdown', () => audio.unlock(), { capture: true });
  document.addEventListener('keydown', () => audio.unlock(), { capture: true });
  // Som de interface em qualquer botão comum; as ações da mesa têm sons próprios.
  document.addEventListener('click', (e) => {
    const target = /** @type {Element} */ (e.target).closest('button, .segmento, .chave input');
    if (target && !target.closest('.controles, .escolha, .opcoes')) audio.play('tap');
  });

  const nav = new Router(app, audio, root);
  window.addEventListener('pagehide', () => { if (nav.name === 'table') nav.current.pause?.(); });
  if (!startOnline(app, nav)) nav.go(nav.fromHash() || 'menu');
  if (!app.storage.persistent) toast('Armazenamento local bloqueado: o progresso não será guardado ao fechar.');
}

try {
  boot();
} catch (error) {
  console.error(error);
  // Dados salvos inconsistentes não podem impedir o jogo de abrir.
  dialog({
    title: 'Não foi possível abrir seus dados',
    body: h('p', 'Os dados salvos parecem danificados. Você pode tentar de novo ou começar do zero neste aparelho.'),
    actions: [{ label: 'Tentar de novo', value: 'retry', kind: 'ouro' }, { label: 'Apagar dados e recomeçar', value: 'reset', kind: 'perigo' }], dismiss: 'retry',
  }).then((choice) => {
    if (choice === 'reset') try { Object.keys(localStorage).filter((k) => k.startsWith('veludo.')).forEach((k) => localStorage.removeItem(k)); } catch { /* sem acesso */ }
    location.reload();
  });
}
